import type { Bucket, Session, Subagent } from './types'

export const keyOf = (s: Session): string => s.id ?? s.sessionId ?? `pid-${s.pid ?? s.startedAt}`

export function bucketOf(s: Session): Bucket {
  if (s.status === 'waiting' || s.state === 'blocked') return 'needs'
  if (s.state === 'failed' || s.state === 'stopped') return 'ended'
  if (s.status === 'busy') return 'working'
  if (s.put) return 'ended'
  if (s.state === 'working' && s.status !== 'idle') return 'working'
  return 'ready'
}

export const atWork = (subs: readonly Subagent[] | undefined): number => (subs ?? []).filter((a) => a.working).length
/**
 * Where the list shows it. While its subagents work, a chat is not ready, also when its own turn is over: Claude goes on
 * once they are done. And one that failed needs a look before it goes under those that ended.
 */
export function groupOf(s: Session, subs?: readonly Subagent[]): Bucket {
  const bucket = bucketOf(s)
  if (bucket === 'ready' && atWork(subs)) return 'working'
  return s.unread?.failed && (bucket === 'ended' || bucket === 'ready') ? 'needs' : bucket
}

/**
 * Something is open that takes its keys, such as a question with answers to choose from. An agent that ended its turn
 * with a question in its text also needs you, but then the next message is the answer.
 */
export const isAsking = (s: Session): boolean => s.status === 'waiting' || !!s.waitingFor

/** Only background sessions have the short id that `claude attach` takes. */
export const canAttach = (s: Session): boolean => s.kind === 'background' && !!s.id

export function parseSessions(json: string): Session[] {
  const data: unknown = JSON.parse(json)
  if (!Array.isArray(data)) throw new Error('Claude Code returned an unexpected session list')
  return data.filter(
    (s): s is Session => !!s && typeof s === 'object' && typeof s.cwd === 'string' && typeof s.kind === 'string'
  )
}

/** Finds the short id in what `claude --bg` prints: "backgrounded · 7c5dcf5d · name". */
export function dispatchedId(output: string): string | undefined {
  // eslint-disable-next-line no-control-regex
  const plain = output.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
  return /backgrounded\s+·\s+([0-9a-z]{4,})/i.exec(plain)?.[1]
}

export function displayName(s: Session): string {
  return s.name || s.cwd.split(/[\\/]/).filter(Boolean).pop() || 'Session'
}

/** Claude Code's reason in words: "permission prompt" becomes "Asks for your permission". */
export function waitingText(s: Session): string {
  const why = s.waitingFor?.trim()
  if (!why) return 'Waiting for your answer'
  if (/permission/i.test(why)) return 'Asks for your permission'
  if (/dialog/i.test(why)) return 'Has a screen open'
  if (/question|input|elicit/i.test(why)) return 'Asked you a question'
  if (/plan/i.test(why)) return 'Wants you to approve its plan'
  return why[0].toUpperCase() + why.slice(1)
}

const FAILED = 'Stopped because of an error'
/** Why it is under "Needs you". */
export const needText = (s: Session): string => (s.unread?.failed ? FAILED : waitingText(s))
export const helpText = (n: number): string => (n === 1 ? '1 subagent working' : `${n} subagents working`)

export const statusText = (s: Session, subs?: readonly Subagent[]): string =>
  ({
    needs: needText(s),
    working: bucketOf(s) === 'ready' ? helpText(atWork(subs)) : 'Working',
    ready: s.kind === 'interactive' ? 'Open in a terminal or editor' : 'Ready for your next message',
    ended: s.kind === 'past' ? 'Earlier chat' : s.state === 'failed' ? FAILED : s.kind === 'interactive' ? 'Ended here, still open in a terminal or editor' : 'Ended'
  })[groupOf(s, subs)]

/** The project itself, also from inside a worktree of one of its agents. */
export const projectOf = (path: string): string => path.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, '')

/** Whether a path is this folder or lies in it. Windows takes both slashes and does not tell capitals apart. */
export function inFolder(path: string, folder: string, windows: boolean): boolean {
  const plain = (p: string): string => (windows ? p.replace(/\\/g, '/').toLowerCase() : p).replace(/\/+$/, '') + '/'
  return plain(path).startsWith(plain(folder))
}

/** A chat that is being started, and the agents that were in the list before it. */
export interface Start {
  id: string
  root: string
  name: string
  known: ReadonlySet<string>
}
/** The starting chats whose agent is in the list already, with its key. Claude Code lists an agent before it says which one it started. */
export function arrived(starts: Start[], sessions: Session[], windows: boolean): Map<string, string> {
  const found = new Map<string, string>()
  const taken = new Set<string>()
  // One without a name could be any new agent of the project, so those with a name choose first.
  for (const p of [...starts].sort((a, b) => Number(!a.name) - Number(!b.name))) {
    const s = sessions.find((x) => x.kind === 'background' && !p.known.has(keyOf(x)) && !taken.has(keyOf(x)) &&
      (!p.name || x.name === p.name) && inFolder(projectOf(x.cwd), projectOf(p.root), windows))
    if (!s) continue
    taken.add(keyOf(s))
    found.set(p.id, keyOf(s))
  }
  return found
}
