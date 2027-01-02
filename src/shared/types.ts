import type { Doing } from './doing'
import type { Look } from './paths'
import type { Snippet } from './snippets'

/** One entry of `claude agents --json`. Fields follow the Claude Code docs. */
export interface Session {
  /** The account it runs with. Missing for the one that Claude Code uses by itself. */
  account?: string
  cwd: string
  /** past: a conversation from before, which no process has open. */
  kind: 'interactive' | 'background' | 'past'
  startedAt: number
  id?: string
  sessionId?: string
  name?: string
  pid?: number
  status?: 'busy' | 'waiting' | 'idle'
  state?: 'working' | 'blocked' | 'done' | 'failed' | 'stopped'
  waitingFor?: string
  /** Its address on claude.ai while Remote Control is on, empty while it is off. Missing when Claude Code doesn't say. */
  remote?: string
  /** The person marked it as ended. Claude Code goes on calling such a chat done, also when its process is gone. */
  put?: boolean
  /** What it does right now, or what it waits for. */
  doing?: Doing
  /** It finished or failed, and nobody has looked at it since. */
  unread?: Unread
}

/** at: when it was over, in ms. text: how its answer begins, or what went wrong. */
export interface Unread { at: number; text: string; failed?: true }

export type Bucket = 'needs' | 'working' | 'ready' | 'ended'

/** Someone Claude gave a part of the work to. It can do the same in turn. */
export interface Subagent {
  id: string
  /** The subagent that started it, empty when the conversation itself did. */
  parent: string
  name: string
  type: string
  model: string
  working: boolean
  /** Last sign of life, in ms. */
  at: number
}

export interface SessionsUpdate {
  sessions: Session[]
  /** By sessionId. */
  subagents?: Record<string, Subagent[]>
  error?: string
}

export interface Change {
  path: string
  status: 'M' | 'A' | 'D' | '?'
  added: number
  removed: number
}

/** What the files are compared with: the last commit, how they were when the chat began, or the main branch. */
export type DiffMode = 'uncommitted' | 'chat' | 'branch'
/** Who changed a line last. Without a commit, it is not committed yet. */
export interface Blame { commit: string; who: string; you: boolean; at: number; what: string }

export interface GitInfo {
  isRepo: boolean
  branch: string
  base: string
  changes: Change[]
  /** What is committed already: since the chat began, or without one, since the main branch. */
  committed?: { commits: number; files: number }
}

export interface FileContent {
  text: string
  hash: string
}

/** Something to look at in a tab. Its address only works in this app, and leads to nothing else on this computer. */
export interface View {
  id: string
  look: Look
  url: string
  size: number
  /** Last change, in ms. */
  at: number
  /** Other computers a page wants to load from. That only happens once the person allows it. */
  hosts: string[]
  online: boolean
  /** It uses what only works on claude.ai. */
  cloud: boolean
  /** Of a Markdown file that is not in the project, so it can be read here and not changed. */
  text?: string
}

export interface DirEntry {
  name: string
  path: string
  dir: boolean
}

export type WriteResult = { ok: true; hash: string } | { ok: false; conflict: true }

/** A conversation Claude Code kept on this computer. */
export interface PastChat {
  sessionId: string
  account?: string
  cwd: string
  title: string
  /** Last change, in ms. */
  at: number
}

export interface NewAgent {
  prompt: string
  name: string
  model: string
  effort: string
  permissionMode: string
  /** Claude plans the work and shares it out over several agents. Undefined leaves it to Claude Code. */
  ultracode?: boolean
  /** Claude Code's Remote Control: follow and answer from claude.ai or a phone. Undefined leaves it to Claude Code. */
  remote?: boolean
}

/** account: which of the person's Claude accounts. Missing for the one that Claude Code uses by itself. */
export type PtyRequest =
  | { kind: 'attach'; agent: string; account?: string }
  | { kind: 'shell'; root: string }
  /** Runs, builds or tests a project. id is one of its tasks (stacks.ts). */
  | { kind: 'run'; root: string; id: string }
  /** Runs what is in an answer, here in the project or on a server that ssh knows. */
  | { kind: 'command'; root: string; runs: Snippet['runs']; text: string; server: string; account?: string }
  | { kind: 'claude'; root: string; what: 'session' | 'doctor'; account?: string }
  | { kind: 'login'; console: boolean; account?: string }
  /** Signs in to a service on the internet (services.ts). name: what Claude Code calls it. */
  | { kind: 'connect'; name: string; account?: string }
  /** Anthropic's own installer for Claude Code. */
  | { kind: 'install' }
  /** resume continues an earlier conversation. copy leaves the original alone, because it is open elsewhere. */
  | ({ kind: 'dispatch'; root: string; account?: string; resume?: { sessionId: string; copy: boolean } } & NewAgent)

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

/** For extensions: short names, which always mean the newest version. */
export const MODELS = ['', 'opus', 'sonnet', 'haiku', 'fable'] as const
export const EFFORTS = ['', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export const PERMISSION_MODES = ['', 'plan', 'manual', 'acceptEdits', 'auto'] as const
