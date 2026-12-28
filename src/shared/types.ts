/** One entry of `claude agents --json`. Fields follow the Claude Code docs. */
export interface Session {
  cwd: string
  kind: 'interactive' | 'background'
  startedAt: number
  id?: string
  sessionId?: string
  name?: string
  pid?: number
  status?: 'busy' | 'waiting' | 'idle'
  state?: 'working' | 'blocked' | 'done' | 'failed' | 'stopped'
  waitingFor?: string
}

export type Bucket = 'needs' | 'working' | 'ready' | 'ended'

export interface SessionsUpdate {
  sessions: Session[]
  error?: string
}

export interface Change {
  path: string
  status: 'M' | 'A' | 'D' | '?'
  added: number
  removed: number
}

export type DiffMode = 'uncommitted' | 'branch'

export interface GitInfo {
  isRepo: boolean
  branch: string
  base: string
  changes: Change[]
}

export interface FileContent {
  text: string
  hash: string
}

export interface DirEntry {
  name: string
  path: string
  dir: boolean
}

export type WriteResult = { ok: true; hash: string } | { ok: false; conflict: true }

export interface NewAgent {
  prompt: string
  name: string
  model: string
  effort: string
  permissionMode: string
}

export type PtyRequest =
  | { kind: 'attach'; agent: string }
  | { kind: 'shell'; root: string }
  | { kind: 'claude'; root: string; what: 'session' | 'doctor' }
  | { kind: 'login'; console: boolean }
  | ({ kind: 'dispatch'; root: string } & NewAgent)

export interface PtyExit {
  id: string
  code: number
  /** Set when a `dispatch` pty started a background session. */
  agent?: string
}

export interface ProjectCommand {
  name: string
  about: string
  source: 'project' | 'personal'
}

export const MODELS = ['', 'opus', 'sonnet', 'haiku', 'fable'] as const
export const EFFORTS = ['', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export const PERMISSION_MODES = ['', 'plan', 'manual', 'acceptEdits', 'auto'] as const
