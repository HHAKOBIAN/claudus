import { spawn, type IPty } from 'node-pty'
import { isModel } from '../shared/models'
import { EFFORTS, PERMISSION_MODES, type NewAgent, type PtyExit, type PtyRequest } from '../shared/types'
import { dispatchedId } from '../shared/sessions'
import { homedir } from 'node:os'
import { agentSettings } from './claude'
import { claudePath, shellEnv } from './env'
import { checkRoot } from './roots'

const live = new Map<string, IPty>()
/** Told to end, and not gone yet. On Windows, a second call or a new size would touch memory that is already free. */
const ending = new WeakSet<IPty>()
const running = (id: string): IPty | undefined => {
  const p = live.get(id)
  return p && !ending.has(p) ? p : undefined
}
function end(p: IPty): void {
  if (ending.has(p)) return
  ending.add(p)
  p.kill()
}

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

async function commandFor(req: PtyRequest): Promise<{ file: string; args: string[]; cwd?: string }> {
  switch (req.kind) {
    case 'attach':
      if (!/^[0-9a-z-]{4,64}$/i.test(req.agent)) throw new Error('Unknown session')
      return { file: await claudePath(), args: ['attach', req.agent] }
    case 'dispatch':
      return { file: await claudePath(), args: ['--settings', await agentSettings(req), ...dispatchArgs(req, req.resume)], cwd: checkRoot(req.root) }
    case 'login':
      return { file: await claudePath(), args: ['auth', 'login', ...(req.console ? ['--console'] : [])], cwd: homedir() }
    case 'claude':
      return { file: await claudePath(), args: req.what === 'doctor' ? ['doctor'] : [], cwd: checkRoot(req.root) }
    case 'shell': {
      const env = await shellEnv()
      return process.platform === 'win32'
        ? { file: 'powershell.exe', args: [], cwd: checkRoot(req.root) }
        : { file: env.SHELL || '/bin/sh', args: ['-l'], cwd: checkRoot(req.root) }
    }
  }
}

export async function open(
  id: string, req: PtyRequest, cols: number, rows: number,
  onData: (data: string) => void, onExit: (e: PtyExit) => void
): Promise<void> {
  if (live.has(id)) throw new Error('That terminal is already open')
  const { file, args, cwd } = await commandFor(req)
  const env = { ...(await shellEnv()), TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'claudus' }
  const pty = spawn(file, args, { name: 'xterm-256color', cols, rows, cwd: cwd ?? process.cwd(), env })
  live.set(id, pty)
  let tail = ''
  pty.onData((data) => {
    if (req.kind === 'dispatch') tail = (tail + data).slice(-16000)
    onData(data)
  })
  pty.onExit(({ exitCode }) => {
    live.delete(id)
    onExit({ id, code: exitCode, agent: req.kind === 'dispatch' ? dispatchedId(tail) : undefined })
  })
}

export const input = (id: string, data: string): void => running(id)?.write(data)
export const resize = (id: string, cols: number, rows: number): void => {
  if (cols > 1 && rows > 1) running(id)?.resize(cols, rows)
}
export const close = (id: string): void => {
  const p = live.get(id)
  if (p) end(p)
}
export const closeAll = (): void => live.forEach(end)
export const anyOpen = (): boolean => live.size > 0

/** Ends every terminal and waits until they are gone. What does not react gets no choice. */
export async function endAll(): Promise<void> {
  const gone = async (ms: number): Promise<void> => {
    for (const end = Date.now() + ms; live.size && Date.now() < end;) await new Promise((r) => setTimeout(r, 20))
  }
  closeAll()
  await gone(1500)
  // Windows has no signals, and there the first call already ends the program.
  if (process.platform !== 'win32') live.forEach((p) => p.kill('SIGKILL'))
  await gone(500)
}
