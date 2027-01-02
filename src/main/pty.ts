import { spawn, type IPty } from 'node-pty'
import { isModel } from '../shared/models'
import { EFFORTS, PERMISSION_MODES, type NewAgent, type PtyExit, type PtyRequest } from '../shared/types'
import { dispatchedId } from '../shared/sessions'
import { installCommand } from '../shared/setup'
import { homedir } from 'node:os'
import { envOf } from './accounts'
import { agentSettings, ownDir } from './claude'
import { claudePath, shellEnv } from './env'
import { commandOf } from './project'
import { checkRoot } from './roots'
import { get as settings } from './settings'
import { start } from './snippets'

const windows = process.platform === 'win32'
/** By window and id, so a window only reaches its own. */
const live = new Map<string, IPty>()
const keyOf = (owner: number, id: string): string => `${owner}/${id}`
/** Told to end, and not gone yet. On Windows, a second call or a new size would touch memory that is already free. */
const ending = new WeakSet<IPty>()
/** What node-pty knows about a terminal on Windows. innerPid is 0 until its program has started. */
interface Agent { exitCode?: number; innerPid: number; kill(): void }
const agentOf = (p: IPty): Agent | undefined => (p as unknown as { _agent?: Agent })._agent
/** Its program has ended. On Windows, the terminal only says so up to a second later, and refuses a new size until then. */
const gone = (p: IPty): boolean => agentOf(p)?.exitCode !== undefined
const running = (key: string): IPty | undefined => {
  const p = live.get(key)
  return p && !ending.has(p) && !(windows && gone(p)) ? p : undefined
}
const until = async (done: () => boolean, ms: number): Promise<void> => {
  for (const last = Date.now() + ms; !done() && Date.now() < last;) await new Promise((r) => setTimeout(r, 20))
}

/**
 * On Windows, node-pty has a thread for each terminal that waits for its program to end, and the terminal says it has
 * closed before that thread is done. An app that is gone too early makes it crash. So they end one after another here,
 * and count as gone once the thread has said so.
 */
const threads = new Set<IPty>()
const threadsLeft = (): boolean => {
  threads.forEach((p) => { if (gone(p)) threads.delete(p) })
  return threads.size > 0
}
let queue = Promise.resolve()

/**
 * For what is left when the app quits. node-pty puts off ending a terminal until it has shown something, and some
 * programs do not react. The app would then wait for that thread forever, with no window left.
 */
function force(p: IPty): void {
  const agent = agentOf(p)
  try {
    if (agent?.innerPid) return void process.kill(agent.innerPid)
    // Not started yet, so it has no thread. This keeps it from starting now.
    threads.delete(p)
    agent?.kill()
  } catch { /* It has just ended. */ }
}

function end(p: IPty): void {
  if (ending.has(p)) return
  ending.add(p)
  if (!windows) return p.kill()
  queue = queue.then(() => {
    if (!gone(p)) p.kill()
    return until(() => gone(p), 1000)
  }).catch(() => {})
}

/** Without this, Claude often ends its turn with a question in its text, and there is nothing to choose from. */
const ASK = 'The person follows this session in an app that shows the AskUserQuestion tool as buttons. When you need a decision or an answer from them before you can go on, ask with that tool instead of ending your turn with a question in plain text. Put the option you recommend first and end its label with "(Recommended)". Do not ask for what you can find out or safely decide yourself.'

/** Only Claude can tell whether a task splits up, and it knows best once it has looked at the project. */
const SUBAGENTS = 'Some big tasks have parts that do not depend on each other, so that subagents could do them at the same time and the work would be done clearly sooner. Before you start on such a task, ask the person once with the AskUserQuestion tool, with "Subagents" as its header, whether subagents should share the work. Offer "Use subagents", saying which parts they would do at the same time, that it is faster and that it uses more of their usage, and "Work alone", saying that it takes longer and uses less. Recommend what fits the task. Look at the project first if you need that to judge it. Do not ask this for a small task, for steps that build on each other, when the person already said how to work, or a second time in the same conversation.'
/** The app shows such files under the answer, with a button to save them elsewhere. */
const FILES = 'When you made or found a file that the person wants to have, such as a report, a picture or an export, write its full path as inline code in your last message.'

/** Claude Code has no field for this, but it keeps what Claude attaches to a task, and stepsIn (progress.ts) reads it. */
const PROGRESS = 'The person sees your task list with a progress bar for each task. For work with several parts, keep that list, and say how far a task in progress is through the metadata of the TaskUpdate tool: done and total as numbers, unit as a short plural word, and now as a few words about the current step, in the language of the person. For example {"done": 3, "total": 7, "unit": "branches", "now": "Joining the mail branch"}. Set it when you start the task and update it when a step is finished. Count real things, such as files, tests, branches or the steps you planned, and change total when there turns out to be more or less to do. If you cannot know how much there is, leave out done and total, and only give now. Send such an update in the same message as your next tool call, so that it takes no extra time, and do not mention it in your text.'

/** What new chats are told about the app they are in. One line, because a line break would end the command on Windows. */
export const told = (s: { choices: boolean; subagents: boolean; tasks: boolean }, ultracode?: boolean): string =>
  [s.choices && ASK, s.subagents && !ultracode && SUBAGENTS, s.tasks && PROGRESS, FILES].filter(Boolean).join(' ')

export function dispatchArgs(a: NewAgent, resume?: { sessionId: string; copy: boolean }): string[] {
  const prompt = a.prompt.trim()
  if (!prompt) throw new Error('Write what the agent should do')
  const oneOf = (value: string, list: readonly string[]): string => {
    if (!list.includes(value)) throw new Error(`Unknown option: ${value}`)
    return value
  }
  const args = ['--bg']
  if (resume) {
    if (!/^[0-9a-f-]{36}$/i.test(resume.sessionId)) throw new Error('Unknown conversation')
    args.push(`--resume=${resume.sessionId}`)
    if (resume.copy) args.push('--fork-session')
  }
  if (a.name.trim()) args.push(`--name=${a.name.trim()}`)
  if (a.model && !isModel(a.model)) throw new Error(`Unknown option: ${a.model}`)
  if (a.model) args.push(`--model=${a.model}`)
  if (oneOf(a.effort, EFFORTS)) args.push(`--effort=${a.effort}`)
  if (oneOf(a.permissionMode, PERMISSION_MODES)) args.push(`--permission-mode=${a.permissionMode}`)
  // A leading space keeps a prompt that starts with "-" from being read as a flag.
  args.push(prompt.startsWith('-') ? ` ${prompt}` : prompt)
  return args
}

async function commandFor(req: PtyRequest): Promise<{ file: string; args: string[] | string; cwd?: string }> {
  switch (req.kind) {
    case 'attach':
      if (!/^[0-9a-z-]{4,64}$/i.test(req.agent)) throw new Error('Unknown session')
      return { file: await claudePath(), args: ['attach', req.agent] }
    case 'dispatch':
      return { file: await claudePath(), args: ['--settings', await agentSettings(req, req.account), `--append-system-prompt=${told(settings(), req.ultracode)}`, ...dispatchArgs(req, req.resume)], cwd: checkRoot(req.root) }
    case 'login':
      return { file: await claudePath(), args: ['auth', 'login', ...(req.console ? ['--console'] : [])], cwd: homedir() }
    case 'connect':
      // Without a terminal, Claude Code refuses to wait for the browser.
      if (!req.name || req.name.startsWith('-')) throw new Error('Unknown service')
      return { file: await claudePath(), args: ['mcp', 'login', req.name, '--no-browser'], cwd: ownDir() }
    case 'install': {
      const command = process.env.CLAUDUS_INSTALL ?? installCommand(process.platform)
      return process.platform === 'win32'
        ? { file: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], cwd: homedir() }
        // Without pipefail, a download that fails would look like an installation that worked.
        : { file: '/bin/bash', args: ['-o', 'pipefail', '-c', command], cwd: homedir() }
    }
    case 'command':
      return { ...(await start(req)), cwd: checkRoot(req.root) }
    case 'claude':
      return { file: await claudePath(), args: req.what === 'doctor' ? ['doctor'] : [], cwd: checkRoot(req.root) }
    case 'shell': {
      const env = await shellEnv()
      return process.platform === 'win32'
        ? { file: 'powershell.exe', args: [], cwd: checkRoot(req.root) }
        : { file: env.SHELL || '/bin/sh', args: ['-l'], cwd: checkRoot(req.root) }
    }
    case 'run': {
      const { command, cwd } = await commandOf(req.root, req.id)
      // PowerShell refuses npm's script on a new computer, and its old version does not know "&&".
      return process.platform === 'win32'
        ? { file: 'cmd.exe', args: `/d /s /c "${command}"`, cwd }
        // As in a terminal of your own, so that what your shell sets up is there, such as JAVA_HOME.
        : { file: (await shellEnv()).SHELL || '/bin/sh', args: ['-ilc', command], cwd }
    }
  }
}

/** owner: the window that shows it. */
export async function open(
  owner: number, id: string, req: PtyRequest, cols: number, rows: number,
  onData: (data: string) => void, onExit: (e: PtyExit) => void
): Promise<void> {
  const key = keyOf(owner, id)
  if (live.has(key)) throw new Error('That terminal is already open')
  const { file, args, cwd } = await commandFor(req)
  // A terminal of the person is like any other on this computer. What Claude Code runs in has the account of the chat.
  const env = { ...(await envOf('account' in req ? req.account : '')), TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'claudus', BASH_SILENCE_DEPRECATION_WARNING: '1' }
  const pty = spawn(file, args, { name: 'xterm-256color', cols, rows, cwd: cwd ?? process.cwd(), env })
  live.set(key, pty)
  if (windows) threads.add(pty)
  let tail = ''
  pty.onData((data) => {
    if (req.kind === 'dispatch') tail = (tail + data).slice(-16000)
    onData(data)
  })
  pty.onExit(({ exitCode }) => {
    live.delete(key)
    onExit({ id, code: exitCode, agent: req.kind === 'dispatch' ? dispatchedId(tail) : undefined })
  })
}

export const input = (owner: number, id: string, data: string): void => running(keyOf(owner, id))?.write(data)
export const resize = (owner: number, id: string, cols: number, rows: number): void => {
  if (cols > 1 && rows > 1) running(keyOf(owner, id))?.resize(cols, rows)
}
export const close = (owner: number, id: string): void => {
  const p = live.get(keyOf(owner, id))
  if (p) end(p)
}
/** Those of one window, or of all. */
export const closeAll = (owner?: number): void => live.forEach((p, key) => { if (owner === undefined || key.startsWith(`${owner}/`)) end(p) })
export const anyOpen = (): boolean => live.size > 0 || threadsLeft()

/** Ends every terminal and waits until they are gone. What does not react gets no choice. */
export async function endAll(): Promise<void> {
  closeAll()
  if (windows) {
    await until(() => !threadsLeft(), 4000)
    threads.forEach(force)
    await until(() => !threadsLeft(), 2000)
    // The last thread has said it, and needs a moment to finish.
    return void (await new Promise((r) => setTimeout(r, 100)))
  }
  await until(() => !live.size, 1500)
  live.forEach((p) => p.kill('SIGKILL'))
  await until(() => !live.size, 500)
}
