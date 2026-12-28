/** What git knows about a folder. Counts against the remote are as of the last fetch. */
export interface RepoStatus {
  isRepo: boolean
  branch: string
  detached: boolean
  /** No commit has been made yet. */
  empty: boolean
  staged: number
  modified: number
  untracked: number
  conflicts: number
  stashes: number
  /** What the last stash was called, such as "On main: Set aside". */
  stash: string
  /** A merge, rebase… that was started and not finished. */
  unfinished: string
  /** Host or name of the remote, empty when there is none. */
  remote: string
  /** What git calls it, such as "origin". */
  remoteId: string
  upstream: string
  /** The branch it follows no longer exists on the remote. */
  upstreamGone: boolean
  ahead: number
  behind: number
  /** When the remote was last asked, in ms. */
  checkedAt: number
}

export interface RepoCheck {
  status: RepoStatus
  /** What went wrong, in words the person can use. */
  error?: string
  /** The remote refused the login, which can be fixed in a terminal. */
  login?: boolean
  /** The message of a commit that was undone. */
  message?: string
}

/** Everything the interface can ask git to change. */
export type GitAct =
  | { do: 'commit'; message: string; paths: string[] }
  | { do: 'pull'; how: 'forward' | 'merge' | 'rebase' }
  | { do: 'switch' | 'create'; branch: string }
  | { do: 'discard'; path: string }
  | { do: 'push' | 'stash' | 'unstash' | 'undo' | 'continue' | 'abort' | 'init' }

export interface Branch {
  name: string
  /** Only on the remote so far. */
  remote: boolean
  /** Open in another worktree, so it can't be opened here too. */
  elsewhere: boolean
}

export type Tone = 'good' | 'info' | 'warn' | 'bad'
/** Buttons next to a line. "ask" writes a message for Claude, "commit" goes to the changes. */
export type LineAct = 'commit' | 'push' | 'publish' | 'pull' | 'merge' | 'rebase' | 'continue' | 'abort' | 'create' | 'init' | 'unstash' | 'ask'
export interface Line { tone: Tone; text: string; hint?: string; acts?: LineAct[] }

export const NO_REPO: RepoStatus = {
  isRepo: false, branch: '', detached: false, empty: false, staged: 0, modified: 0, untracked: 0, conflicts: 0,
  stashes: 0, stash: '', unfinished: '', remote: '', remoteId: '', upstream: '', upstreamGone: false, ahead: 0, behind: 0, checkedAt: 0
}

/** Reads `git status --porcelain=v2 --branch --show-stash -z`. */
export function parseStatus(out: string): RepoStatus {
  const s: RepoStatus = { ...NO_REPO, isRepo: true }
  let counted = false
  const rows = out.split('\0')
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (row.startsWith('# branch.oid ')) s.empty = row.endsWith('(initial)')
    else if (row.startsWith('# branch.head ')) {
      s.detached = row.endsWith('(detached)')
      s.branch = s.detached ? '' : row.slice(14)
    } else if (row.startsWith('# branch.upstream ')) s.upstream = row.slice(18)
    else if (row.startsWith('# branch.ab ')) {
      const m = /\+(\d+) -(\d+)/.exec(row)
      counted = !!m
      s.ahead = Number(m?.[1] ?? 0)
      s.behind = Number(m?.[2] ?? 0)
    } else if (row.startsWith('# stash ')) s.stashes = Number(row.slice(8)) || 0
    else if (/^[12] /.test(row)) {
      if (row[2] !== '.') s.staged++
      if (row[3] !== '.') s.modified++
      // A renamed file is followed by its old name.
      if (row[0] === '2') i++
    } else if (row.startsWith('u ')) s.conflicts++
    // A folder here is another repository, such as an agent's worktree.
    else if (row.startsWith('? ') && !row.endsWith('/')) s.untracked++
  }
  s.upstreamGone = !!s.upstream && !counted && !s.empty
  return s
}

/** "git@gitlab.com:me/app.git" and "https://gitlab.com/me/app" both read "GitLab". */
export function remoteName(url: string): string {
  const host = /^[a-z+]+:\/\/(?:[^@/]*@)?([^/:]+)/i.exec(url)?.[1] ?? /^(?:[^@/]+@)?([^/:]+\.[^/:]+):/.exec(url)?.[1] ?? ''
  if (/(^|\.)gitlab\.com$/i.test(host)) return 'GitLab'
  if (/(^|\.)github\.com$/i.test(host)) return 'GitHub'
  if (/(^|\.)bitbucket\.org$/i.test(host)) return 'Bitbucket'
  return host || (url ? 'the remote' : '')
}

const n = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

/** An agent's branch often follows the branch it started from. It is only published once the remote has one of the same name. */
export const published = (s: RepoStatus): boolean => !!s.upstream && s.upstream === `${s.remoteId}/${s.branch}`

/** The state of the repository in plain words, the most urgent first, with what can be done about it. */
export function explain(s: RepoStatus): Line[] {
  if (!s.isRepo) return [{ tone: 'info', text: 'Not a git repository', hint: 'Changes here are not tracked and cannot be undone with git.', acts: ['init'] }]
  const lines: Line[] = []
  const add = (tone: Tone, text: string, hint?: string, ...acts: LineAct[]): void => void lines.push({ tone, text, hint, acts })

  if (s.conflicts) add('bad', `${n(s.conflicts, 'file')} in conflict`, 'Two versions of the same lines. Keep the right ones in each file, or let Claude do it.', 'ask')
  if (s.unfinished) add(s.conflicts ? 'info' : 'warn', `A ${s.unfinished} is not finished`, s.conflicts ? 'Continue when no file has a conflict.' : undefined, 'continue', 'abort')
  else if (s.conflicts) add('info', 'Tell git when they are solved', undefined, 'continue')
  if (s.detached && !s.unfinished) add('warn', 'Not on a branch', 'New commits here are easy to lose. Create a branch to keep them.', 'create')

  const changed = s.staged || s.modified || s.untracked
  if (changed) {
    const parts = [s.modified && `${s.modified} edited`, s.untracked && `${s.untracked} new`, s.staged && `${s.staged} staged`].filter(Boolean)
    add('info', 'Uncommitted changes', parts.join(', '), ...(s.unfinished || s.conflicts ? [] : ['commit' as const]))
  } else if (!s.conflicts) add('good', s.empty ? 'No commits yet' : 'Everything is committed')

  if (!s.detached && !s.empty && !s.unfinished) {
    if (!s.remote) add('info', 'Only on this computer', 'This repository has no remote, so there is no copy elsewhere.')
    else if (s.upstreamGone) add('warn', `Branch was deleted on ${s.remote}`, 'It may have been merged. Your commits are still here.', 'publish')
    else if (!published(s)) {
      add('info', `Branch not on ${s.remote}`, 'Only you have it so far.', 'publish')
      if (s.behind) add('info', `${n(s.behind, 'new commit')} on ${s.upstream}`, 'The branch this one started from has moved on.', 'merge')
    } else if (s.ahead && s.behind)
      add('warn', `Diverged from ${s.remote}`, `${n(s.ahead, 'commit')} only here, ${n(s.behind, 'commit')} only on ${s.remote}.`, 'merge', 'rebase')
    else if (s.behind) add('warn', `${n(s.behind, 'commit')} to pull`, changed ? 'Files you changed too have to be committed first.' : undefined, 'pull')
    else if (s.ahead) add('info', `${n(s.ahead, 'commit')} to push`, `${s.remote} does not have ${s.ahead === 1 ? 'it' : 'them'} yet.`, 'push')
    else add('good', `Same as ${s.remote}`)
  }
  if (s.stashes) add('info', `${n(s.stashes, 'stash', 'stashes')} set aside`, s.stash, ...(s.unfinished || s.conflicts ? [] : ['unstash' as const]))
  return lines
}

export function worst(lines: Line[]): Tone {
  return (['bad', 'warn', 'info', 'good'] as const).find((t) => lines.some((l) => l.tone === t)) ?? 'good'
}
