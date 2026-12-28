import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { NO_REPO, parseStatus, remoteName, type RepoCheck, type RepoStatus } from '../shared/repo'
import type { Change, DiffMode, GitInfo } from '../shared/types'
import { run, shellEnv } from './env'
import { allowRoot, checkRoot, resolveIn } from './roots'

async function git(root: string, ...args: string[]): Promise<string> {
  const env = { ...(await shellEnv()), GIT_OPTIONAL_LOCKS: '0' }
  // fsmonitor can run a program named in the repo's config, and polling doesn't need it.
  const { stdout } = await run('git', ['-C', checkRoot(root), '-c', 'core.fsmonitor=false', ...args], {
    env, maxBuffer: 64 * 1024 * 1024, timeout: 20000
  })
  return stdout
}
const quiet = (root: string, ...args: string[]): Promise<string> => git(root, ...args).then((s) => s.trim(), () => '')

async function baseOf(root: string, mode: DiffMode): Promise<{ ref: string; label: string }> {
  if (mode === 'branch') {
    const remote = await quiet(root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD')
    for (const name of [remote, 'main', 'master']) {
      const ref = name && (await quiet(root, 'merge-base', 'HEAD', name))
      if (ref) return { ref, label: name }
    }
  }
  return { ref: await quiet(root, 'rev-parse', '--verify', '-q', 'HEAD'), label: 'last commit' }
}

export function parseChanges(nameStatus: string, numstat: string, untracked: string): Change[] {
  const counts = new Map<string, [number, number]>()
  for (const row of numstat.split('\0')) {
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(row)
    if (m) counts.set(m[3], [Number(m[1]) || 0, Number(m[2]) || 0])
  }
  const out: Change[] = []
  const parts = nameStatus.split('\0')
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const path = parts[i + 1]
    const [added, removed] = counts.get(path) ?? [0, 0]
    const s = parts[i][0]
    out.push({ path, status: s === 'A' || s === 'D' ? s : 'M', added, removed })
  }
  // git lists a nested repository, such as another agent's worktree, as a folder with a trailing slash.
  for (const path of untracked.split('\0')) if (path && !path.endsWith('/')) out.push({ path, status: '?', added: 0, removed: 0 })
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

export async function info(root: string, mode: DiffMode): Promise<GitInfo> {
  if ((await quiet(root, 'rev-parse', '--is-inside-work-tree')) !== 'true')
    return { isRepo: false, branch: '', base: '', changes: [] }
  const [branch, base] = await Promise.all([quiet(root, 'branch', '--show-current'), baseOf(root, mode)])
  const flags = ['--no-renames', '--no-ext-diff', '--relative', '-z']
  const [names, nums, untracked] = await Promise.all([
    base.ref ? git(root, 'diff', '--name-status', ...flags, base.ref) : '',
    base.ref ? git(root, 'diff', '--numstat', ...flags, base.ref) : '',
    git(root, 'ls-files', '-z', '--exclude-standard', ...(base.ref ? ['-o'] : ['-c', '-o']))
  ])
  return { isRepo: true, branch: branch || 'detached', base: base.label, changes: parseChanges(names, nums, untracked) }
}

/** The file as it was at the comparison point, or empty if it did not exist. */
export async function original(root: string, path: string, mode: DiffMode): Promise<string> {
  await resolveIn(root, path)
  const { ref } = await baseOf(root, mode)
  if (!ref) return ''
  return git(root, 'show', '--no-textconv', `${ref}:./${path}`).catch(() => '')
}

export async function files(root: string): Promise<string[]> {
  const out = await git(root, 'ls-files', '-z', '-c', '-o', '--exclude-standard').catch(() => '')
  return [...new Set(out.split('\0').filter(Boolean))].slice(0, 50000)
}

/** Agents move into their own worktree before editing, so offer every worktree of the repo. */
export async function worktrees(root: string): Promise<string[]> {
  const out = await quiet(root, 'worktree', 'list', '--porcelain')
  const list = [...out.matchAll(/^worktree (.+)$/gm)].map((m) => m[1])
  list.forEach(allowRoot)
  return list
}

const UNFINISHED: [string, string][] = [
  ['MERGE_HEAD', 'merge'], ['rebase-merge', 'rebase'], ['rebase-apply', 'rebase'],
  ['CHERRY_PICK_HEAD', 'cherry-pick'], ['REVERT_HEAD', 'revert']
]

/** Where this folder stands: commits, changes and the remote, without asking the remote. */
export async function status(root: string): Promise<RepoStatus> {
  if ((await quiet(root, 'rev-parse', '--is-inside-work-tree')) !== 'true') return NO_REPO
  const [out, dirs, remotes] = await Promise.all([
    git(root, 'status', '--porcelain=v2', '--branch', '--show-stash', '--untracked-files=all', '-z'),
    quiet(root, 'rev-parse', '--git-dir', '--git-common-dir'),
    quiet(root, 'remote')
  ])
  const s = parseStatus(out)
  const [own, shared] = dirs.split('\n').map((d) => (isAbsolute(d) ? d : resolve(root, d)))
  s.unfinished = UNFINISHED.find(([file]) => existsSync(join(own, file)))?.[1] ?? ''
  const names = remotes.split('\n').filter(Boolean)
  const name = names.find((n) => s.upstream.startsWith(`${n}/`)) ?? (names.includes('origin') ? 'origin' : names[0])
  if (name) s.remote = remoteName(await quiet(root, 'remote', 'get-url', name)) || name
  const fetched = await Promise.all([own, shared].map((d) => stat(join(d, 'FETCH_HEAD')).then((f) => f.mtimeMs, () => 0)))
  s.checkedAt = Math.max(...fetched)
  return s
}

/** Asks the remote what is new. This only downloads: no file, branch or commit here changes. */
export async function check(root: string): Promise<RepoCheck> {
  const before = await status(root)
  if (!before.remote) return { status: before }
  const env: NodeJS.ProcessEnv = { ...(await shellEnv()), GIT_TERMINAL_PROMPT: '0' }
  // Fail instead of waiting for a password nobody can type, but keep an ssh command the user chose.
  if (!env.GIT_SSH_COMMAND && !(await quiet(root, 'config', 'core.sshCommand'))) env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes -o ConnectTimeout=8'
  try {
    await run('git', ['-C', checkRoot(root), '-c', 'core.fsmonitor=false', 'fetch', '--all', '--prune', '--quiet', '--no-recurse-submodules'], { env, timeout: 30000 })
    return { status: await status(root) }
  } catch (e) {
    const err = e as { stderr?: string; killed?: boolean }
    const why = err.killed ? 'It took more than 30 seconds.' : err.stderr?.trim().split('\n').find((l) => /^(fatal|error|ssh|ERROR)/.test(l))?.replace(/^(fatal|error): /, '')
    return { status: await status(root), error: `Could not reach ${before.remote}. ${why ?? ''}`.trim().slice(0, 300) }
  }
}
