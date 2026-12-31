import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { NO_REPO, parseStatus, published, remoteName, type Branch, type GitAct, type RepoCheck, type RepoStatus } from '../shared/repo'
import type { Blame, Change, DiffMode, GitInfo } from '../shared/types'
import { run, shellEnv } from './env'
import { allowRoot, checkRoot, isInside, resolveIn } from './roots'

async function git(root: string, ...args: string[]): Promise<string> {
  const env = { ...(await shellEnv()), GIT_OPTIONAL_LOCKS: '0' }
  // fsmonitor can run a program named in the repo's config, and polling doesn't need it.
  const { stdout } = await run('git', ['-C', checkRoot(root), '-c', 'core.fsmonitor=false', ...args], {
    env, maxBuffer: 64 * 1024 * 1024, timeout: 20000
  })
  return stdout
}
const quiet = (root: string, ...args: string[]): Promise<string> => git(root, ...args).then((s) => s.trim(), () => '')

/** from: when the chat began, in ms. */
async function baseOf(root: string, mode: DiffMode, from: number): Promise<{ ref: string; label: string }> {
  // Without a commit before the chat, everything is new since then.
  if (mode === 'chat' && from > 0) return { ref: await quiet(root, 'rev-list', '-1', `--min-age=${Math.floor(from / 1000)}`, 'HEAD'), label: 'this chat began' }
  if (mode !== 'uncommitted') {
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
  // Both lists have a file that was only taken out of git, or that is committed right between the two questions.
  const known = new Set(out.map((c) => c.path))
  // git lists a nested repository, such as another agent's worktree, as a folder with a trailing slash.
  for (const path of untracked.split('\0')) if (path && !path.endsWith('/') && !known.has(path)) out.push({ path, status: '?', added: 0, removed: 0 })
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

const counted = new Map<string, { at: number; value: GitInfo['committed'] }>()
/** The window asks every few seconds, and the answer only changes with a commit. The main branch can move too, but rarely. */
async function committed(root: string, from: number): Promise<GitInfo['committed']> {
  const head = await quiet(root, 'rev-parse', '--verify', '-q', 'HEAD')
  if (!head) return undefined
  const key = `${root}\0${head}\0${from}`
  const known = counted.get(key)
  if (known && Date.now() - known.at < 20000) return known.value
  const { ref } = await baseOf(root, from ? 'chat' : 'branch', from)
  const [commits, names] = ref === head ? ['0', ''] : await Promise.all([
    quiet(root, 'rev-list', '--count', ref ? `${ref}..HEAD` : 'HEAD'),
    ref ? git(root, 'diff', '--name-only', '--no-renames', '--no-ext-diff', '--relative', '-z', ref, 'HEAD') : git(root, 'ls-tree', '-r', '--name-only', '-z', 'HEAD')
  ])
  const files = names.split('\0').filter(Boolean).length
  const value = files ? { commits: Number(commits), files } : undefined
  if (counted.size > 200) counted.clear()
  counted.set(key, { at: Date.now(), value })
  return value
}

export async function info(root: string, mode: DiffMode, from = 0): Promise<GitInfo> {
  if ((await quiet(root, 'rev-parse', '--is-inside-work-tree')) !== 'true')
    return { isRepo: false, branch: '', base: '', changes: [] }
  const [branch, base, before] = await Promise.all([quiet(root, 'branch', '--show-current'), baseOf(root, mode, from), committed(root, from).catch(() => undefined)])
  const flags = ['--no-renames', '--no-ext-diff', '--relative', '-z']
  const [names, nums, untracked] = await Promise.all([
    base.ref ? git(root, 'diff', '--name-status', ...flags, base.ref) : '',
    base.ref ? git(root, 'diff', '--numstat', ...flags, base.ref) : '',
    git(root, 'ls-files', '-z', '--exclude-standard', ...(base.ref ? ['-o'] : ['-c', '-o']))
  ])
  return { isRepo: true, branch: branch || 'detached', base: base.label, changes: parseChanges(names, nums, untracked), ...(before ? { committed: before } : {}) }
}

/** The file as it was at the comparison point, or empty if it did not exist. */
export async function original(root: string, path: string, mode: DiffMode, from = 0): Promise<string> {
  await resolveIn(root, path)
  const { ref } = await baseOf(root, mode, from)
  if (!ref) return ''
  return git(root, 'show', '--no-textconv', `${ref}:./${path}`).catch(() => '')
}

/** Who changed a line last. text: the file as it is in the editor, so the line is the right one before it is saved too. */
export async function blame(root: string, path: string, line: number, text: string): Promise<Blame | null> {
  await resolveIn(root, path)
  const env = { ...(await shellEnv()), GIT_OPTIONAL_LOCKS: '0' }
  const asked = run('git', ['-C', checkRoot(root), '-c', 'core.fsmonitor=false', 'blame', '--porcelain', '-L', `${line},${line}`, '--contents', '-', '--', path], { env, timeout: 20000, windowsHide: true })
  asked.child.stdin?.on('error', () => {})
  asked.child.stdin?.end(text)
  // A new file has no history, and neither has a folder without git.
  const out = await asked.then((r) => r.stdout, () => '')
  const says = (key: string): string => new RegExp(`^${key} (.*)$`, 'm').exec(out)?.[1] ?? ''
  const commit = /^[0-9a-f]{40,64}/.exec(out)?.[0]
  if (!commit) return null
  if (/^0+$/.test(commit)) return { commit: '', who: '', you: true, at: 0, what: '' }
  return {
    commit: commit.slice(0, 8), who: says('author'), you: says('author-mail') === `<${await quiet(root, 'config', 'user.email')}>`,
    at: Number(says('author-time')) * 1000, what: says('summary')
  }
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
  if (name) {
    s.remote = remoteName(await quiet(root, 'remote', 'get-url', name)) || name
    s.remoteId = name
  }
  if (s.stashes) s.stash = await quiet(root, 'stash', 'list', '-1', '--format=%gs')
  const fetched = await Promise.all([own, shared].map((d) => stat(join(d, 'FETCH_HEAD')).then((f) => f.mtimeMs, () => 0)))
  s.checkedAt = Math.max(...fetched)
  return s
}

const MINUTE = 60000

/** For commands that write or use the network. Nobody can type a password here, so git fails instead of waiting for one. */
async function change(root: string, args: string[], { input, timeout = MINUTE }: { input?: string[]; timeout?: number } = {}): Promise<string> {
  const env: NodeJS.ProcessEnv = { ...(await shellEnv()), GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' }
  // A file can be called ":(top)*". Stash needs its own patterns, so this is only for commands that get paths.
  if (input || args.includes('--')) env.GIT_LITERAL_PATHSPECS = '1'
  // Keep an ssh command the user chose.
  if (!env.GIT_SSH_COMMAND && !(await quiet(root, 'config', 'core.sshCommand'))) env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes -o ConnectTimeout=8'
  const going = run('git', ['-C', checkRoot(root), '-c', 'core.fsmonitor=false', ...args], { env, timeout, maxBuffer: 16 * 1024 * 1024 })
  // A command that ends early closes its input, which is not an error of its own.
  going.child.stdin?.on('error', () => {})
  going.child.stdin?.end(input?.join('\0'))
  return (await going).stdout
}
const FROM_INPUT = ['--pathspec-from-file=-', '--pathspec-file-nul']

/** What git or a hook said, without its advice about commands to type. */
function why(e: unknown): string {
  const err = e as { stderr?: string; stdout?: string; killed?: boolean; message?: string }
  if (err.killed) return 'It took too long and was stopped.'
  const said = `${err.stdout ?? ''}\n${err.stderr ?? ''}`.split('\n').filter((l) => l.trim() && !/^hint:/.test(l))
  const text = said.slice(-14).join('\n').replace(/^(fatal|error): /gm, '')
  return (text || err.message || 'Git did not say why.').slice(0, 1500)
}
const LOGIN = /Permission denied|Authentication failed|could not read (Username|Password)|terminal prompts disabled|Invalid username|HTTP Basic|access denied/i

const fetchAll = (root: string): Promise<string> => change(root, ['fetch', '--all', '--prune', '--quiet', '--no-recurse-submodules'], { timeout: MINUTE / 2 })

/** Asks the remote what is new. This only downloads: no file, branch or commit here changes. */
export async function check(root: string): Promise<RepoCheck> {
  const before = await status(root)
  if (!before.remote) return { status: before }
  try {
    await fetchAll(root)
    return { status: await status(root) }
  } catch (e) {
    return { status: await status(root), error: `Could not reach ${before.remote}. ${why(e)}`.slice(0, 600), login: LOGIN.test(why(e)) }
  }
}

export async function branches(root: string): Promise<Branch[]> {
  const out = await quiet(root, 'for-each-ref', '--sort=-committerdate', '--format=%(refname)%09%(worktreepath)', 'refs/heads', 'refs/remotes')
  const rows = out.split('\n').filter(Boolean).map((l) => l.split('\t'))
  const here = rows.filter(([ref]) => ref.startsWith('refs/heads/')).map(([ref, tree]) => ({ name: ref.slice(11), remote: false, elsewhere: !!tree }))
  const known = new Set(here.map((b) => b.name))
  const there = rows.filter(([ref]) => ref.startsWith('refs/remotes/')).map(([ref]) => ref.split('/').slice(3).join('/'))
  return [...here, ...[...new Set(there)].filter((b) => b !== 'HEAD' && !known.has(b)).map((name) => ({ name, remote: true, elsewhere: false }))].slice(0, 400)
}

async function branchName(root: string, name: string): Promise<string> {
  const clean = name.trim()
  if (!clean || clean.startsWith('-') || clean.startsWith('@') || !(await quiet(root, 'check-ref-format', '--branch', clean))) throw new Error('A branch name has no spaces and none of these: ~ ^ : ? * [ \\')
  return clean
}

async function commit(root: string, message: string, wanted: string[]): Promise<void> {
  if (!message.trim()) throw new Error('Write what changed first')
  if (!wanted.length) throw new Error('Choose at least one file')
  const base = checkRoot(root)
  if (wanted.some((p) => !p || !isInside(base, resolve(base, p)))) throw new Error('That path is outside the folder')
  const list = async (...args: string[]): Promise<Set<string>> => new Set((await git(root, ...args)).split('\0'))
  const head = await quiet(root, 'rev-parse', '--verify', '-q', 'HEAD')
  const [loose, known] = await Promise.all([
    list('ls-files', '-z', '-o', '--exclude-standard'),
    head ? list('diff', '--name-only', '--no-renames', '--relative', '-z', 'HEAD') : list('ls-files', '-z')
  ])
  // An agent may have changed files since the list was drawn. Git refuses the whole commit for one path that is gone.
  const paths = [...new Set(wanted)].filter((p) => loose.has(p) || known.has(p))
  if (!paths.length) throw new Error('The chosen files have no changes any more')
  // Git only commits by path what it knows, so new files are announced first, and taken back if the commit fails.
  const fresh = paths.filter((p) => loose.has(p))
  if (fresh.length) await change(root, ['add', '--intent-to-add', ...FROM_INPUT], { input: fresh })
  try {
    // --only leaves alone what is staged but was not chosen here. Hooks of the project can take a while.
    await change(root, ['commit', '--quiet', '--only', `--message=${message.trim()}`, ...FROM_INPUT], { input: paths, timeout: 10 * MINUTE })
  } catch (e) {
    if (fresh.length) await change(root, ['reset', '--quiet', ...FROM_INPUT], { input: fresh }).catch(() => {})
    throw e
  }
}

async function goOn(root: string, op: string): Promise<void> {
  const files = (await git(root, 'diff', '--name-only', '--relative', '--diff-filter=U', '-z')).split('\0').filter(Boolean)
  const open: string[] = []
  for (const f of files) {
    const text = await readFile(join(checkRoot(root), f), 'utf8').catch(() => '')
    if (/^(<{7}|>{7}) /m.test(text)) open.push(f)
  }
  if (open.length) throw new Error(`Still in conflict: ${open.slice(0, 8).join(', ')}${open.length > 8 ? '…' : ''}. Look for the lines that start with <<<<<<<.`)
  if (files.length) await change(root, ['add', '--all', ...FROM_INPUT], { input: files })
  if (op) await change(root, op === 'merge' ? ['commit', '--no-edit'] : [op, '--continue'], { timeout: 10 * MINUTE })
}

/** Takes back the last commit and keeps its changes, as long as nobody else can have it yet. */
async function undo(root: string): Promise<string> {
  if (!(await quiet(root, 'rev-parse', '--verify', '-q', 'HEAD^'))) throw new Error('There is no commit to take back')
  if (await quiet(root, 'rev-parse', '--verify', '-q', 'HEAD^2')) throw new Error('The last commit is a merge, which this can\'t take back')
  if (await quiet(root, 'branch', '--remotes', '--contains', 'HEAD')) throw new Error('The last commit is already pushed, so others may have it')
  const message = await quiet(root, 'log', '-1', '--format=%B')
  await change(root, ['reset', '--soft', 'HEAD^'])
  return message
}

/** Puts a file back as it was at the last commit. The version that is thrown away goes to the trash. */
async function discard(root: string, path: string, trash: (file: string) => Promise<void>): Promise<void> {
  const base = checkRoot(root)
  const file = resolve(base, path)
  if (!path || file === base || !isInside(base, file)) throw new Error('That path is outside the folder')
  const committed = await quiet(root, 'cat-file', '-t', `HEAD:./${path}`)
  if (existsSync(file)) await trash(file)
  if (committed) await change(root, ['restore', '--source=HEAD', '--staged', '--worktree', '--', path])
  else if (await quiet(root, 'ls-files', '--', path)) await change(root, ['rm', '--quiet', '--cached', '--force', '--', path])
}

async function perform(root: string, act: GitAct, now: RepoStatus, trash: (file: string) => Promise<void>): Promise<string | void> {
  if (act.do === 'init') {
    if (now.isRepo) throw new Error('This is a git repository already')
    return void (await change(root, ['init', '--quiet']))
  }
  if (!now.isRepo) throw new Error('This is not a git repository')
  switch (act.do) {
    case 'commit': return commit(root, act.message, act.paths)
    case 'push':
      if (!now.branch) throw new Error('Create a branch first')
      if (!now.remoteId) throw new Error('This repository has no remote to push to')
      return void (await change(root, published(now) && !now.upstreamGone ? ['push', '--quiet'] : ['push', '--quiet', '--set-upstream', now.remoteId, 'HEAD'], { timeout: 5 * MINUTE }))
    case 'pull': {
      const how = { forward: ['--ff-only'], merge: ['--no-rebase', '--no-edit'], rebase: ['--rebase'] }[act.how]
      if (!how) throw new Error('Unknown way to pull')
      return void (await change(root, ['pull', '--quiet', '--no-recurse-submodules', ...how], { timeout: 5 * MINUTE }))
    }
    case 'switch': return void (await change(root, ['switch', '--quiet', await branchName(root, act.branch)]))
    case 'create': return void (await change(root, ['switch', '--quiet', '--create', await branchName(root, act.branch)]))
    case 'stash': return void (await change(root, ['stash', 'push', '--quiet', '--include-untracked', '--message', 'Set aside in Claudus']))
    case 'unstash': return void (await change(root, ['stash', 'pop', '--quiet']))
    case 'undo': return undo(root)
    case 'continue': return goOn(root, now.unfinished)
    case 'abort':
      if (!now.unfinished) throw new Error('There is nothing to cancel')
      return void (await change(root, [now.unfinished, '--abort']))
    case 'discard': return discard(root, act.path, trash)
    default: throw new Error('Unknown git action')
  }
}

const going = new Set<string>()

/** Runs one action at a time in a folder, and says afterwards where the folder stands. */
export async function act(root: string, what: GitAct, trash: (file: string) => Promise<void>): Promise<RepoCheck> {
  const at = checkRoot(root)
  if (going.has(at)) throw new Error('Git is still busy here. Try again in a moment.')
  going.add(at)
  try {
    const before = await status(root)
    try {
      const message = await perform(root, what, before, trash)
      return { status: await status(root), message: message || undefined }
    } catch (e) {
      const text = why(e)
      // Say how far behind this branch is, so the next step is clear.
      const refused = what.do === 'push' && /\[?rejected|fetch first|non-fast-forward/.test(text)
      if (refused) await fetchAll(root).catch(() => {})
      const now = await status(root)
      // The panel already says that there are conflicts, and what to do.
      if (now.conflicts && !before.conflicts) return { status: now }
      if (refused && now.behind) return { status: now, error: `${now.remote} has commits you don't have yet. Pull them first, then push.` }
      if (/index\.lock/.test(text)) return { status: now, error: 'Another git command is running here, perhaps from an agent. Try again in a moment.' }
      if (/tell me who you are|empty ident/i.test(text)) return { status: now, error: 'Git does not know your name yet. Run these once in the terminal:\ngit config --global user.name "Your name"\ngit config --global user.email "you@example.com"' }
      if (LOGIN.test(text)) return { status: now, error: `${now.remote} did not accept your login. Run the same step once in the terminal, where git can ask you for it.\n${text}`, login: true }
      return { status: now, error: text }
    }
  } finally {
    going.delete(at)
  }
}

/** The chosen changes as text, for a commit message. */
export async function patch(root: string, paths: string[]): Promise<string> {
  const base = checkRoot(root)
  const mine = paths.filter((p) => p && isInside(base, resolve(base, p))).slice(0, 400)
  const head = await quiet(root, 'rev-parse', '--verify', '-q', 'HEAD')
  const [log, diff] = await Promise.all([
    quiet(root, 'log', '-8', '--format=%s'),
    head ? git(root, '--literal-pathspecs', 'diff', '--no-ext-diff', '--no-textconv', '--relative', 'HEAD', '--', ...mine).catch(() => '') : ''
  ])
  return `Files:\n${mine.join('\n')}\n\nEarlier commit messages:\n${log}\n\nChanges:\n${diff.slice(0, 60000)}`
}
