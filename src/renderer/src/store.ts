import { computed, reactive, ref, watch } from 'vue'
import { arrived, atWork, bucketOf, canAttach, displayName, groupOf, inFolder, isAsking, keyOf, projectOf } from '../../shared/sessions'
import { NO_REPO, type RepoStatus } from '../../shared/repo'
import type { Task } from '../../shared/stacks'
import type { Bucket, DiffMode, GitInfo, NewAgent, PastChat, PtyRequest, Session, Subagent } from '../../shared/types'

export type Overlay = 'commands' | 'files' | 'tune' | 'settings' | 'extensions' | 'help' | 'setup' | 'speech' | 'search' | 'spend' | null

export type SettingsTab = 'general' | 'look' | 'code' | 'chat' | 'start' | 'accounts' | 'shortcuts' | 'video' | 'updates'

/** A terminal shown in the middle (a conversation) or underneath (a shell). */
export interface Pane {
  id: string
  req: PtyRequest
  title: string
  /** Session key, for attached agents. */
  agent?: string
  root: string
  /** The person has typed something that is not sent yet. */
  draft: boolean
  /** Claude Code has drawn something, so it can take input. */
  ready: boolean
  /** Permission mode written on the screen of Claude Code. */
  mode: string
  /** Its screen says whether ultracode is on, now and then. */
  ultracode?: boolean
  /** The next message that Claude Code suggests on its prompt. */
  hint?: string
  /** A screen such as /usage is open, or a starting agent asks something, so the terminal is shown. */
  peek: boolean
  exit?: number
  /** For a chat that is being started: the agents that were in the list before it. */
  known?: Set<string>
  /** What this terminal runs, for one that was opened by a button. */
  task?: Task
  /** The address its server says it has. */
  url?: string
  /** The person asked it to end. */
  stopping?: boolean
  /** Shown in the setup guide, and not in the window behind it. */
  guide?: boolean
}

const NO_GIT: GitInfo = { isRepo: false, branch: '', base: '', changes: [] }

export const state = reactive({
  loaded: false,
  error: '',
  sessions: [] as Session[],
  /** By sessionId. */
  subagents: {} as Record<string, Subagent[]>,
  /** The subagent whose work is on screen, instead of the conversation it belongs to. */
  subagent: '',
  selected: null as string | null,
  folder: null as string | null,
  folders: [] as string[],
  /** The list has only the agents of the project on screen. */
  only: false,
  /** There was no other window when this one opened. */
  alone: true,
  /** The folder that was picked, while it is asked how to open it. */
  opening: '',
  /** Worktree picked by hand for a session, by session key. */
  rootFor: {} as Record<string, string>,
  worktrees: [] as string[],
  git: NO_GIT,
  diffMode: 'uncommitted' as DiffMode,
  panes: [] as Pane[],
  activeExtra: null as string | null,
  /** What is on top when a file opens in the chat's window. */
  front: 'chat' as 'chat' | 'file',
  shells: [] as Pane[],
  activeShell: null as string | null,
  showTerminal: false,
  showFiles: true,
  /** 'files', 'changes' or 'ext:<id>:<number>' for a panel of an extension. */
  sideTab: 'files',
  /** The panel of an extension covers the chat, until something is opened there. */
  large: false,
  /** An earlier conversation that was opened to read or continue. */
  past: null as Session | null,
  repo: NO_REPO as RepoStatus,
  repoError: '',
  /** The error is about a login that only a terminal can ask for. */
  repoLogin: false,
  checking: false,
  /** The git action that is running. */
  doing: '',
  overlay: null as Overlay,
  /** The page of the settings that is open, or was open last. */
  settingsTab: 'general' as SettingsTab,
  /** What all chats are searched for. It stays, to go on from there. */
  searchFor: '',
  /** The chat that the window about the usage opens with. */
  spendOf: '',
  /** What the list of shortcuts is searched for when it opens. */
  findKeys: '',
  /** The extension whose page opens with the extensions. */
  extension: '',
  /** The extensions open with the services. */
  toServices: false,
  /** 'terminal' for agents the person wants to see as Claude Code draws them. */
  view: {} as Record<string, 'chat' | 'terminal'>,
  toast: null as { text: string; action?: { label: string; run: () => void } } | null
})

export const selected = computed(() => state.sessions.find((s) => keyOf(s) === state.selected) ?? (state.past && keyOf(state.past) === state.selected ? state.past : null))
export const root = computed(() => {
  const s = selected.value
  return s ? (state.rootFor[keyOf(s)] ?? s.cwd) : state.folder
})
export const activePane = computed(() =>
  state.activeExtra
    ? state.panes.find((p) => p.id === state.activeExtra)
    : state.panes.find((p) => p.agent && p.agent === state.selected)
)

/** An agent that is being started. Its terminal stays hidden unless it asks something. */
export const starting = computed(() => {
  const p = activePane.value
  return p?.req.kind === 'dispatch' && p.exit === undefined && !p.peek ? { id: p.id, req: p.req } : null
})
/** Agents in the list whose start is not over yet, by the terminal that starts them. */
export const joined = computed(() => arrived(
  state.panes.flatMap((p) => (p.req.kind === 'dispatch' && p.known && !p.exit ? [{ id: p.id, root: p.root, name: p.req.name, known: p.known }] : [])),
  state.sessions, window.api.platform === 'win32'
))
export const within = (path: string, folder: string): boolean => inFolder(path, folder, window.api.platform === 'win32')
/** The project on screen. An agent in a subfolder of the open folder belongs to that folder. */
export const project = computed(() => {
  const cwd = selected.value?.cwd ?? state.folder
  const at = cwd && projectOf(cwd)
  return at && state.folder && within(at, state.folder) ? state.folder : at
})
/** Only a folder that was opened takes in its subfolders: an agent in your home folder would else own every project. */
export const inProject = (cwd: string): boolean => {
  const [at, open] = [projectOf(cwd), project.value]
  return !!open && within(at, open) && (open === state.folder || within(open, at))
}

/** Agents of other projects than the one on screen. */
export const elsewhere = computed(() => (project.value ? state.sessions.filter((s) => !inProject(s.cwd)) : []))
/** The agents that this window is about. */
export const listed = computed(() => (state.only && project.value ? state.sessions.filter((s) => inProject(s.cwd)) : state.sessions))
/** The chats in the list from top to bottom, without those that are folded away. */
export const listOrder = ref<string[]>([])
export const subsOf = (s: Session): Subagent[] => state.subagents[s.sessionId ?? ''] ?? []
/** Where the list shows a chat. */
export const groupIn = (s: Session): Bucket => groupOf(s, subsOf(s))
/** What is asked for is in the chat or the file, and the large panel would cover it. */
watch(() => [state.selected, state.subagent, state.front, state.activeExtra, state.folder, state.sideTab, state.showFiles], () => { state.large = false })
export const needsYou = computed(() => listed.value.filter((s) => groupIn(s) === 'needs'))
/** Finished, and nobody has looked at the answer yet. */
export const answers = computed(() => listed.value.filter((s) => s.unread && groupIn(s) === 'ready'))

let n = 0
const newId = (): string => `p${Date.now().toString(36)}-${++n}`
export const message = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function toast(text: string, action?: { label: string; run: () => void }): void {
  clearTimeout(toastTimer)
  state.toast = { text, action }
  toastTimer = setTimeout(() => (state.toast = null), action ? 9000 : 5000)
}
export const fail = (e: unknown): void => toast(message(e))

// ---- Sessions ----

function addPane(req: PtyRequest, title: string, paneRoot: string, agent?: string): Pane {
  state.panes.push({ id: newId(), req, title, root: paneRoot, agent, draft: false, ready: false, mode: '', peek: false })
  const pane = state.panes[state.panes.length - 1]
  // Each attached agent holds a process, so let go of the ones opened longest ago. They keep running.
  const attached = state.panes.filter((p) => p.agent && p.agent !== state.selected && !p.draft)
  if (attached.length > 7) closePane(attached[0].id)
  return pane
}

export function select(key: string): void {
  const s = state.sessions.find((x) => keyOf(x) === key)
  if (!s) return
  state.front = 'chat'
  state.large = false
  state.selected = key
  state.subagent = ''
  state.activeExtra = null
  readNow(s)
  // Opening an agent that ended would start it again. Its conversation can be read without that.
  if (canAttach(s) && (s.status || bucketOf(s) === 'needs' || state.view[key] === 'terminal')) attach(s)
}

function readNow(s: Session): void {
  if (!s.unread) return
  s.unread = undefined
  void window.api.chatRead(keyOf(s))
}
/** The answer came while this chat was on screen, in front of the person. */
function readShown(): void {
  if (document.hasFocus() && selected.value && !state.activeExtra) readNow(selected.value)
}
addEventListener('focus', readShown)

/** Shows what one subagent did. Only Claude writes to it, so there is nothing to send. */
export function openSubagent(key: string, id: string): void {
  select(key)
  if (state.selected !== key) return
  state.view[key] = 'chat'
  state.subagent = id
}
export const subagent = computed(() => (state.subagent ? (state.subagents[selected.value?.sessionId ?? ''] ?? []).find((a) => a.id === state.subagent) ?? null : null))

/** The live terminal of an agent. Messages go through it, also when only the chat is on screen. */
export function attach(s: Session): Pane {
  const key = keyOf(s)
  // It goes on, so it is not ended any more.
  if (put.delete(key)) {
    keepPut()
    s.put = undefined
  }
  const open = state.panes.find((p) => p.agent === key)
  if (open && open.exit === undefined) return open
  if (open) closePane(open.id)
  return addPane({ kind: 'attach', agent: s.id!, account: s.account }, displayName(s), s.cwd, key)
}

export function reattach(pane: Pane): void {
  const s = state.sessions.find((x) => keyOf(x) === pane.agent)
  if (s) attach(s)
}

export function closePane(id: string): void {
  state.panes = state.panes.filter((p) => p.id !== id)
  if (state.activeExtra === id) state.activeExtra = null
}

export async function pickFolder(): Promise<string | null> {
  const path = await window.api.pickFolder().catch((e) => (fail(e), null))
  if (path) openFolder(path)
  return path
}

export async function forgetFolder(path: string): Promise<void> {
  if (state.folder === path) state.folder = null
  await window.api.forgetFolder(path).catch(fail)
}

/** Goes to the next agent that waits for an answer, after the one on screen. Then to the answers that nobody has read. */
export function nextWaiting(): void {
  const waiting = needsYou.value.length ? needsYou.value : answers.value
  if (!waiting.length) return toast('No agent needs you right now, and there is no new answer.')
  const at = waiting.findIndex((s) => keyOf(s) === state.selected)
  select(keyOf(waiting[(at + 1) % waiting.length]))
}

/** With nothing new since the last commit, it is about what was committed. */
export function reviewChanges(): void {
  if (!state.git.changes.length && state.git.committed) seeCommitted()
  state.showFiles = true
  state.sideTab = 'changes'
}
/** When the chat on screen began. An earlier chat only says when it was last used. */
export const began = computed(() => (selected.value && selected.value.kind !== 'past' ? selected.value.startedAt : 0))
export const seeCommitted = (): void => void (state.diffMode = began.value ? 'chat' : 'branch')
/** What each chat or folder is compared with. Every one starts with the last commit. */
const modes = new Map<string, DiffMode>()
const looking = computed(() => state.selected ?? state.folder ?? '')
watch(looking, (now, before) => {
  modes.set(before, state.diffMode)
  state.diffMode = modes.get(now) ?? 'uncommitted'
}, { flush: 'sync' })

export function openSettings(tab: SettingsTab = state.settingsTab, find = ''): void {
  Object.assign(state, { settingsTab: tab, findKeys: find, overlay: 'settings' })
}
/** The page of one extension: what it added, its settings, and how to turn it off. */
export function openExtension(id: string): void {
  Object.assign(state, { extension: id, overlay: 'extensions' })
}

/** Gmail, Stripe and others that Claude can use. */
export function openServices(): void {
  Object.assign(state, { toServices: true, overlay: 'extensions' })
}

export function openFolder(path: string): void {
  state.front = 'chat'
  state.selected = null
  state.subagent = ''
  state.activeExtra = null
  state.folder = path
}

/** Opens an earlier conversation. Nothing runs until a message is sent. */
export function openPast(c: PastChat): void {
  state.past = { kind: 'past', sessionId: c.sessionId, cwd: c.cwd, name: c.title, startedAt: c.at, state: 'stopped', account: c.account }
  state.front = 'chat'
  state.selected = c.sessionId
  state.subagent = ''
  state.activeExtra = null
}

function showExtra(pane: Pane): void {
  state.front = 'chat'
  state.activeExtra = pane.id
}

/** Starts an agent with this account, or continues an earlier conversation as one. */
export function dispatch(at: string, agent: NewAgent, account = '', resume?: { sessionId: string; copy: boolean }): void {
  const pane = addPane({ kind: 'dispatch', root: at, account, ...agent, resume }, agent.name || 'Starting', at)
  if (state.loaded) pane.known = new Set(state.sessions.map(keyOf))
  showExtra(pane)
  void watchStart(pane)
}

/** Claude Code can ask something first, such as whether to trust the folder. Then its screen has to be seen. */
async function watchStart(pane: Pane): Promise<void> {
  for (let i = 0; pane.exit === undefined && state.panes.some((p) => p.id === pane.id); i++) {
    await new Promise((r) => setTimeout(r, 300))
    if (i < 60 && !/❯|\btrust\b|\[y\/n\]/i.test(screens.get(pane.id)?.() ?? '')) continue
    if (pane.exit === undefined) {
      pane.peek = true
      focusPane(pane.id)
    }
    return
  }
}
/** Set by the chat, which then shows the first message until it is in the conversation. */
export const hooks = {
  started: (_key: string, _text: string): void => {},
  /** The agent is off the list. */
  gone: (_key: string): void => {}
}

export function runDoctor(at: string, account: string): void {
  showExtra(addPane({ kind: 'claude', root: at, what: 'doctor', account }, 'Installation check', at))
}

let signedIn: { id: string; done: (ok: boolean, id: string) => void } | undefined
/** Runs Claude Code's own sign-in. Everything happens there and in the browser. */
export function login(console: boolean, done: (ok: boolean, id: string) => void, guide = false, account = ''): void {
  const old = state.panes.find((p) => p.req.kind === 'login' && p.exit === undefined)
  if (old) closePane(old.id)
  const pane = addPane({ kind: 'login', console, account }, 'Sign in', '')
  signedIn = { id: pane.id, done }
  if (guide) pane.guide = true
  else showExtra(pane)
}
/** Runs Anthropic's installer. Only the setup guide does. */
export function installClaude(): void {
  addPane({ kind: 'install' }, 'Install Claude Code', '').guide = true
}

export function openClaude(at: string, account = ''): void {
  showExtra(addPane({ kind: 'claude', root: at, what: 'session', account }, 'Claude Code', at))
}

export async function paneExited(pane: Pane, code: number, agent?: string): Promise<void> {
  pane.exit = code
  if (signedIn?.id === pane.id) signedIn.done(code === 0, pane.id)
  if (pane.req.kind !== 'dispatch' || code !== 0) return
  let s: Session | undefined
  for (let i = 0; i < 6 && !s; i++) {
    if (i) await new Promise((r) => setTimeout(r, 300))
    await window.api.refresh()
    s = state.sessions.find((x) => x.id === agent)
    if (!agent) break
  }
  const wasShown = state.activeExtra === pane.id
  // Whoever opened a file while the agent was starting goes on reading it.
  const { front } = state
  closePane(pane.id)
  if (!s) return toast('Started. It appears in the list in a moment.')
  hooks.started(keyOf(s), pane.req.prompt)
  if (wasShown) {
    select(keyOf(s))
    state.front = front
  }
}

export async function removeAgent(s: Session): Promise<void> {
  if (!s.id) return
  try {
    const key = keyOf(s)
    // Its project stays open. Its own worktree can be gone afterwards.
    const stay = project.value ?? projectOf(s.cwd)
    state.panes.filter((p) => p.agent === key).forEach((p) => closePane(p.id))
    await window.api.removeAgent(s.id, s.account ?? '')
    hooks.gone(key)
    if (state.selected === key) openFolder(stay)
    toast(`Removed ${displayName(s)} from the list.`)
    await window.api.refresh()
  } catch (e) {
    fail(e)
  }
}

export async function stopAgent(s: Session, ended = false): Promise<void> {
  if (!s.id) return
  try {
    await window.api.stopAgent(s.id, s.account ?? '')
    if (ended) {
      put.add(keyOf(s))
      keepPut()
    }
    toast(ended ? `${displayName(s)} is ended. The conversation is kept, and your next message starts it again.` : `Stopped ${displayName(s)}. Its conversation is kept.`)
    await window.api.refresh()
  } catch (e) {
    fail(e)
  }
}

/** Chats that the person is done with, until one goes on. Claude Code has no word for that: also without a process, they stay "done". */
const kept = (): string[] => { try { return JSON.parse(localStorage.getItem('put') ?? '[]') } catch { return [] } }
const put = new Set<string>(kept())
const keepPut = (): void => localStorage.setItem('put', JSON.stringify([...put]))
function markPut(all: Session[]): void {
  const before = put.size
  const open = new Map(all.map((s) => [keyOf(s), s]))
  for (const key of put) {
    const s = open.get(key)
    if (s && bucketOf(s) === 'ready') s.put = true
    else put.delete(key)
  }
  if (put.size !== before) keepPut()
}

// All windows have the same marks.
addEventListener('storage', (e) => {
  if (e.key !== 'put') return
  put.clear()
  kept().forEach((key) => put.add(key))
  state.sessions.forEach((s) => { s.put = (put.has(keyOf(s)) && bucketOf({ ...s, put: undefined }) === 'ready') || undefined })
})

/** For a chat that is ready and has nothing left to do. Those of a terminal or editor stay open there. sure: also when that stops its subagents. */
export async function endChat(s: Session, sure = false): Promise<void> {
  if (!canAttach(s)) {
    put.add(keyOf(s))
    keepPut()
    toast(`${displayName(s)} is under Ended now. It stays open where it runs.`, { label: 'Undo', run: () => { put.delete(keyOf(s)); keepPut(); void window.api.refresh() } })
    return void (await window.api.refresh())
  }
  const busy = atWork(subsOf(s))
  if (busy && !sure) return toast(`${busy === 1 ? 'A subagent still works' : `${busy} subagents still work`} for this chat. Ending it stops them too.`, { label: 'End it', run: () => void endChat(s, true) })
  await stopAgent(s, true)
}

// ---- Sending to Claude Code ----

/**
 * Types text into a terminal conversation. Agents shown as a chat use chat.ts.
 * Enter would answer an open permission prompt, so nothing is sent while Claude is waiting for a decision.
 */
export async function sendToClaude(text: string, enter: boolean, force = false): Promise<boolean> {
  const pane = activePane.value
  if (!pane || pane.exit !== undefined || pane.req.kind === 'dispatch' || pane.req.kind === 'login' || (pane.req.kind === 'claude' && pane.req.what === 'doctor')) {
    toast('Open an agent first. Commands go to the conversation on screen.')
    return false
  }
  if (!pane.ready) {
    toast('The conversation is still opening. Try again in a moment.')
    return false
  }
  if (pane.agent) {
    const update = await window.api.refresh()
    const s = update?.sessions.find((x) => keyOf(x) === pane.agent)
    if (!s) {
      toast(update?.error ? 'Could not check what this agent is doing, so nothing was sent.' : 'This agent is no longer running.')
      return false
    }
    if (isAsking(s)) {
      toast('This agent is waiting for your answer. Answer it in the conversation first, then try again.')
      return false
    }
  }
  if (activePane.value !== pane) return false
  if (enter && pane.draft && !force) {
    toast('There may be an unsent message in the conversation. The command would be added to it.', {
      label: 'Send anyway', run: () => void sendToClaude(text, true, true)
    })
    return false
  }
  await window.api.ptyInput(pane.id, text)
  if (enter) {
    // Give Claude Code time to read the text as typing, not as part of the Enter.
    await new Promise((r) => setTimeout(r, 150))
    await window.api.ptyInput(pane.id, '\r')
    pane.draft = false
  } else {
    pane.draft = true
  }
  focusPane(pane.id)
  return true
}

export const focusers = new Map<string, () => void>()
/** What is on the screen of each terminal, as text. */
export const screens = new Map<string, () => string>()
/** What is selected in a terminal, else the last lines it printed. */
export const outputs = new Map<string, (lines: number) => string>()
export const focusPane = (id: string): void => void requestAnimationFrame(() => focusers.get(id)?.())

// ---- Shells ----

export function newShell(): void {
  if (!root.value) return toast('Open an agent or a folder first.')
  addShell({ kind: 'shell', root: root.value }, folderName(root.value), root.value)
}
export const folderName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? 'Terminal'

/** Opens a terminal underneath, in the place of an earlier one if there is one. */
export function addShell(req: PtyRequest, title: string, at: string, task?: Task, before?: Pane): void {
  const pane: Pane = { id: newId(), req, title, root: at, task, draft: false, ready: false, mode: '', peek: false }
  const i = before ? state.shells.findIndex((p) => p.id === before.id) : -1
  if (i < 0) state.shells.push(pane)
  else state.shells.splice(i, 1, pane)
  showShell(pane.id)
}
export function showShell(id: string): void {
  state.activeShell = id
  state.showTerminal = true
  focusPane(id)
}

export function closeShell(id: string): void {
  state.shells = state.shells.filter((p) => p.id !== id)
  if (state.activeShell === id) state.activeShell = state.shells.at(-1)?.id ?? null
  if (!state.shells.length) state.showTerminal = false
}

export function toggleTerminal(): void {
  if (state.showTerminal) {
    state.showTerminal = false
    if (activePane.value) focusPane(activePane.value.id)
    return
  }
  const here = state.shells.filter((p) => p.root === root.value).at(-1)
  if (!here) return newShell()
  state.activeShell = here.id
  state.showTerminal = true
  focusPane(here.id)
}

// ---- Git ----

let gitBusy = false
export async function refreshGit(): Promise<void> {
  const at = root.value
  if (!at || gitBusy) return
  gitBusy = true
  const mode = state.diffMode
  const from = began.value
  const same = (): boolean => root.value === at && state.diffMode === mode && began.value === from
  try {
    const [info, repo] = await Promise.all([window.api.gitInfo(at, mode, from), window.api.repoStatus(at).catch(() => NO_REPO)])
    if (same() && JSON.stringify(info) !== JSON.stringify(state.git)) state.git = info
    if (root.value === at && !state.checking && !state.doing && JSON.stringify(repo) !== JSON.stringify(state.repo)) state.repo = repo
  } catch {
    if (root.value === at) state.git = NO_GIT
  } finally {
    gitBusy = false
    if (!same()) void refreshGit()
  }
}

/** Asks the remote what is new. Only on request, because it uses the network and the person's git login. */
export async function checkRepo(): Promise<void> {
  const at = root.value
  if (!at || state.checking) return
  state.checking = true
  state.repoError = ''
  try {
    const { status, error, login } = await window.api.repoCheck(at)
    if (root.value !== at) return
    state.repo = status
    state.repoError = error ?? ''
    state.repoLogin = !!login
  } catch (e) {
    if (root.value === at) state.repoError = message(e)
  } finally {
    state.checking = false
  }
}

watch([root, () => state.diffMode, began], async ([at], [before]) => {
  if (at !== before) {
    state.git = NO_GIT
    state.worktrees = []
    state.repo = NO_REPO
    state.repoError = ''
    if (at) {
      const list = await window.api.worktrees(at).catch(() => [])
      if (root.value === at) state.worktrees = list
    }
  }
  void refreshGit()
})
setInterval(() => { if (!document.hidden) void refreshGit() }, 2500)

// ---- Start ----

window.api.onSessions((u) => {
  state.loaded = true
  state.error = u.error ?? ''
  if (u.error) return
  markPut(u.sessions)
  state.sessions = u.sessions
  const next = u.subagents ?? {}
  if (JSON.stringify(next) !== JSON.stringify(state.subagents)) state.subagents = next
  readShown()
  if (first && u.sessions.some((s) => keyOf(s) === first)) {
    select(first)
    first = ''
  }
})
window.api.onSelect(select)
void window.api.folders().then((f) => (state.folders = f))
window.api.onFolders((all) => void (state.folders = all))

/** The agent this window was opened for. */
let first = ''
export async function begin(): Promise<void> {
  const { folder, only, agent, alone } = await window.api.begin()
  Object.assign(state, { folder: folder || null, only, alone })
  first = agent
  watch([project, () => state.only], ([at, only]) => {
    document.title = at ? `${folderName(at)} - Claudus` : 'Claudus'
    void window.api.shows(at ?? '', only)
  }, { immediate: true })
}
