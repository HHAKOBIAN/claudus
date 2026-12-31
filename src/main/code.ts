import { spawn } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, relative, sep } from 'node:path'
import {
  biomeProblems, editionOf, eslintProblems, formatError, isStyle, ruffProblems, TELLING, TOOLS, toolsFor, usedIn,
  type Changed, type Check, type Checked, type Folder, type Found, type Helper, type Helpers, type Problem, type ProjectTool, type ToolId, type Use
} from '../shared/linters'
import { projectOf } from '../shared/sessions'
import * as eslint from './eslint'
import { findProgram, shellEnv } from './env'
import * as files from './files'
import * as git from './git'
import { isInside, resolveIn } from './roots'
import { inUserData, readJson, writeJson } from './store'

const win = process.platform === 'win32'

// ---- Whether the tools of a project may run ----

/** Its settings can be code, so each project is asked about once. By the folder that all of its worktrees belong to. */
const trustFile = (): string => inUserData('tools.json')
let trusted: Record<string, boolean> | undefined
function allowed(top: string): boolean | undefined {
  trusted ??= { ...(readJson(trustFile()) as Record<string, boolean> | undefined) }
  return Object.hasOwn(trusted, top) ? trusted[top] === true : undefined
}
export async function allow(root: string, yes: boolean): Promise<void> {
  const top = await topOf(await resolveIn(root, ''))
  allowed(top)
  trusted = { ...trusted, [top]: yes }
  writeJson(trustFile(), trusted)
  if (!yes) eslint.closeAll()
}

// ---- What a project uses ----

const exists = (path: string): Promise<boolean> => stat(path).then(() => true, () => false)

/** The repository that a folder is in, or the folder itself. A worktree of an agent belongs to the project it is in. */
async function topOf(dir: string): Promise<string> {
  const main = projectOf(dir)
  for (let at = main; ; at = dirname(at)) {
    if (await exists(join(at, '.git'))) return at
    if (dirname(at) === at) return main
  }
}

interface Seen extends Folder { dir: string; uses: Use[]; home: boolean }
const seen = new Map<string, { at: number; value: Promise<Seen> }>()
async function readFolder(dir: string): Promise<Seen> {
  const names = await readdir(dir).catch((): string[] => [])
  const text: Record<string, string> = {}
  await Promise.all(names.filter((n) => TELLING.test(n)).map(async (n) => {
    const file = join(dir, n)
    if (((await stat(file).catch(() => null))?.size ?? Infinity) <= 1024 * 1024) text[n] = await readFile(file, 'utf8').catch(() => '')
  }))
  return { dir, names, text, uses: usedIn({ names, text }), home: names.includes('package.json') }
}
/** Asked about for every file and after every change, so an answer is good for a moment. */
function folder(dir: string): Promise<Seen> {
  const known = seen.get(dir)
  if (known && Date.now() - known.at < 1500) return known.value
  if (seen.size > 500) seen.clear()
  const value = readFolder(dir)
  seen.set(dir, { at: Date.now(), value })
  return value
}
/** This folder and those above it, up to the project, the nearest one first. */
async function above(dir: string, top: string): Promise<Seen[]> {
  const dirs = [dir]
  while (dirs.at(-1) !== top && isInside(top, dirname(dirs.at(-1)!))) dirs.push(dirname(dirs.at(-1)!))
  return Promise.all(dirs.map(folder))
}

interface Program { file: string; args: string[]; version: string; pack: string }
/** Looks where the project keeps it: in a folder above, because a worktree uses the packages of its project. */
async function program(id: ToolId, up: Seen[]): Promise<Program | Helper['missing']> {
  const t = TOOLS[id]
  if (t.from === 'npm') {
    const spot = up.find((f) => f.names.includes('node_modules')) && (await first(up.map((f) => join(f.dir, 'node_modules', t.pack!)), (p) => exists(join(p, 'package.json'))))
    if (!spot) return 'packages'
    const pkg = readJson(join(spot, 'package.json')) as { version?: string; bin?: string | Record<string, string> } | undefined
    const bin = typeof pkg?.bin === 'string' ? pkg.bin : pkg?.bin?.[id]
    const node = await findProgram('node')
    if (!node || !bin) return 'program'
    return { file: node, args: [join(spot, bin)], version: pkg?.version ?? '', pack: spot }
  }
  const name = win ? `${id}.exe` : id
  if (t.from === 'python') {
    const places = ['.venv', 'venv'].flatMap((v) => up.filter((f) => f.names.includes(v)).map((f) => join(f.dir, v, win ? 'Scripts' : 'bin', name)))
    const own = await first(places, exists)
    if (own) return { file: own, args: [], version: '', pack: own }
  }
  const file = await findProgram(id)
  return file ? { file, args: [], version: '', pack: file } : 'program'
}
async function first<T>(list: T[], is: (x: T) => Promise<boolean>): Promise<T | undefined> {
  for (const x of list) if (await is(x)) return x
  return undefined
}

interface Spot { full: string; top: string; up: Seen[]; format?: Found; lint: Found[] }
async function spotOf(root: string, path: string): Promise<Spot> {
  const full = await resolveIn(root, path)
  const top = await topOf(await resolveIn(root, ''))
  const up = await above(dirname(full), top)
  return { full, top, up, ...toolsFor(basename(full), up) }
}
async function helper(f: Found, up: Seen[]): Promise<Helper> {
  const { id, name, get } = TOOLS[f.use.id]
  const p = await program(id, up)
  return typeof p === 'object' ? { id, name, version: p.version, get } : { id, name, version: '', missing: p, get }
}

/** What there is for one file. Nothing of the project runs for this. fresh: someone waits for the answer, so it has to be true right now. */
export async function helpers(root: string, path: string, fresh = false): Promise<Helpers> {
  if (fresh) seen.clear()
  const s = await spotOf(root, path)
  const [format, lint, stamps] = await Promise.all([s.format && helper(s.format, s.up), Promise.all(s.lint.map((f) => helper(f, s.up))), Promise.all(s.lint.map(async (f) => {
    const p = await program(f.use.id, s.up)
    return typeof p === 'object' ? stampOf(f, p) : p
  }))])
  return { allowed: allowed(s.top), format, lint, stamp: stamps.join('|') }
}

/** The same for the whole project, by the files that say so. */
export async function project(root: string): Promise<{ allowed?: boolean; tools: ProjectTool[] }> {
  const base = await resolveIn(root, '')
  const top = await topOf(base)
  const names = await git.files(root)
  const telling = /^(?:package\.json|pyproject\.toml|requirements[\w.-]*\.txt|\.?biome\.jsonc?|Cargo\.toml|go\.mod|\.?ruff\.toml|\.prettierrc.*|prettier\.config\..*|\.eslintrc.*|eslint\.config\..*)$/
  const dirs = [...new Set(['', ...names.filter((n) => telling.test(n.split('/').pop()!)).map((n) => n.split('/').slice(0, -1).join('/'))])].slice(0, 60)
  const out = new Map<ToolId, ProjectTool>()
  for (const d of dirs) {
    const up = await above(join(base, d), top)
    // The folder that was opened can be a part of the project, and then the settings are above it.
    for (const { use, dir } of up.flatMap((f, i) => (i && d ? [] : f.uses.map((use) => ({ use, dir: f.dir }))))) {
      const known = out.get(use.id)
      // Above the folder that is open, it is about all of it.
      const at = isInside(base, dir) ? relative(base, dir).split(sep).join('/') : ''
      if (!known) out.set(use.id, { ...(await helper({ use, dir }, up)), format: use.format, lint: use.lint, dirs: [at] })
      else {
        known.format ||= use.format
        if (!known.dirs.includes(at)) known.dirs.push(at)
      }
    }
  }
  return { allowed: allowed(top), tools: [...out.values()] }
}

// ---- Running them ----

interface Said { code: number | null; out: string; err: string }
async function feed(p: Program, args: string[], cwd: string, input = '', limit = 20_000): Promise<Said> {
  const env = { ...(await shellEnv()), NO_COLOR: '1', FORCE_COLOR: undefined, RUSTUP_AUTO_INSTALL: '0' }
  return new Promise((done, no) => {
    const child = spawn(p.file, [...p.args, ...args], { cwd, env, windowsHide: true, stdio: 'pipe' })
    const out: Buffer[] = []
    const err: Buffer[] = []
    const timer = setTimeout(() => {
      child.kill()
      no(new Error(`it took longer than ${limit / 1000} seconds`))
    }, limit)
    child.stdout.on('data', (d: Buffer) => out.push(d))
    child.stderr.on('data', (d: Buffer) => err.push(d))
    child.on('error', (e) => { clearTimeout(timer); no(e) })
    child.on('close', (code) => {
      clearTimeout(timer)
      done({ code, out: Buffer.concat(out).toString('utf8'), err: Buffer.concat(err).toString('utf8') })
    })
    // It can end before it has read everything.
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}
async function ready(f: Found, up: Seen[]): Promise<Program> {
  const p = await program(f.use.id, up)
  if (typeof p === 'object') return p
  throw new Error(p === 'packages' ? 'its packages are not installed' : 'it was not found on this computer')
}
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e)).split('\n')[0]
/** Changes when the settings do, or the version. */
async function stampOf(f: Found, p: Program): Promise<string> {
  const times = await Promise.all([...f.use.config.map((c) => join(f.dir, c)), join(p.pack, 'package.json')].map((x) => stat(x).then((s) => s.mtimeMs, () => 0)))
  return [p.version, ...times].join(' ')
}
async function askEslint(f: Found, up: Seen[], full: string, text: string, fix: boolean): Promise<eslint.Answer> {
  const p = await ready(f, up)
  return eslint.ask({ node: p.file, pack: p.pack, cwd: f.dir, stamp: await stampOf(f, p), env: await shellEnv(), file: full, text, fix })
}
function parsed<T>(out: string, err: string): T {
  try {
    return JSON.parse(out) as T
  } catch {
    throw new Error((err || out).split('\n').map((l) => l.trim()).find((l) => /error|failed|invalid|×/i.test(l))?.replace(/^(?:error:|×)\s*/i, '') || 'it gave no answer')
  }
}
async function runRuff(f: Found, up: Seen[], args: string[], text = ''): Promise<Parameters<typeof ruffProblems>[0]> {
  const said = await feed(await ready(f, up), ['check', '--output-format', 'json', '--force-exclude', ...args], f.dir, text)
  if (said.code !== 0 && said.code !== 1) return parsed('', said.err)
  return parsed(said.out || '[]', said.err)
}
async function runBiome(f: Found, up: Seen[], paths: string[]): Promise<Parameters<typeof biomeProblems>[0]> {
  const said = await feed(await ready(f, up), ['lint', '--reporter=json', '--max-diagnostics=200', ...paths], f.dir)
  return parsed<{ diagnostics: Parameters<typeof biomeProblems>[0] }>(said.out, said.err).diagnostics
}

function permit(top: string): void {
  if (!allowed(top)) throw new Error('The tools of this project may not run yet')
}

/** Looks for problems in a file as it is in the editor. */
export async function lint(root: string, path: string, text: string): Promise<Checked[]> {
  const s = await spotOf(root, path)
  permit(s.top)
  const asked = s.lint.map(async (f): Promise<Checked | null> => {
    const by = { id: f.use.id, name: TOOLS[f.use.id].name }
    try {
      if (f.use.id === 'eslint') {
        const a = await askEslint(f, s.up, s.full, text, false)
        return { by, problems: eslintProblems(a.messages, text, a.urls), ...(a.rules?.some(isStyle) ? { styles: true } : {}) }
      }
      if (f.use.id === 'ruff') return { by, problems: ruffProblems(await runRuff(f, s.up, ['--stdin-filename', s.full, '-'], text), text) }
      if ((await readFile(s.full, 'utf8').catch(() => null)) !== text) return { by, problems: [], waits: true }
      return { by, problems: [...biomeProblems(await runBiome(f, s.up, [s.full]), () => text).values()].flat() }
    } catch (e) {
      // Without its packages there is nothing wrong with the file.
      if (typeof (await program(f.use.id, s.up)) !== 'object') return null
      return { by, problems: [], failed: message(e) }
    }
  })
  return (await Promise.all(asked)).filter((c) => c !== null)
}

/** Everything that the tools can solve by themselves. */
export async function fix(root: string, path: string, text: string): Promise<Changed> {
  const s = await spotOf(root, path)
  permit(s.top)
  return fixed(s, text)
}
async function fixed(s: Spot, text: string): Promise<Changed> {
  let now = text
  const by: string[] = []
  const wrong: string[] = []
  for (const f of s.lint) {
    const { name } = TOOLS[f.use.id]
    try {
      const p = await ready(f, s.up)
      if (f.use.id === 'eslint') now = (await askEslint(f, s.up, s.full, now, true)).output ?? now
      else if (f.use.id === 'ruff') {
        const said = await feed(p, ['check', '--fix', '--force-exclude', '--stdin-filename', s.full, '-'], f.dir, now)
        if (said.code !== 0 && said.code !== 1) parsed('', said.err)
        now = said.out || now
      } else {
        // It says with its code that problems are left, and gives the text all the same.
        now = (await feed(p, ['lint', '--write', `--stdin-file-path=${s.full}`], f.dir, now)).out || now
      }
      by.push(name)
    } catch (e) {
      wrong.push(`${name}: ${message(e)}`)
    }
  }
  return { text: now, by: by.join(' and '), ...(wrong.length ? { failed: wrong.join('. ') } : {}) }
}

/** Puts a file in the shape that the project wants. */
export async function format(root: string, path: string, text: string): Promise<Changed> {
  const s = await spotOf(root, path)
  permit(s.top)
  const f = s.format
  // ESLint does it where its rules are about that too.
  if (!f) return fixed({ ...s, lint: s.lint.filter((x) => x.use.id === 'eslint') }, text)
  const { id, name } = TOOLS[f.use.id]
  try {
    const p = await ready(f, s.up)
    const dir = dirname(s.full)
    // Prettier only sees the list of files to leave alone in the folder it works from.
    const cwd = id === 'prettier' ? (s.up.find((u) => u.names.includes('.prettierignore'))?.dir ?? f.dir) : id === 'rustfmt' || id === 'gofmt' ? dir : f.dir
    const args = {
      prettier: ['--stdin-filepath', s.full], biome: ['format', `--stdin-file-path=${s.full}`], black: ['-q', '--stdin-filename', s.full, '-'],
      ruff: ['format', '--force-exclude', '--stdin-filename', s.full, '-'], gofmt: [], eslint: [],
      rustfmt: ['--edition', editionOf(s.up.map((u) => u.text['Cargo.toml'] ?? ''))]
    }[id]
    const said = await feed(p, args, cwd, text)
    if (said.code !== 0) return { text, by: name, ...formatError(id, said.err) }
    // Nothing at all, for a file that has something in it, is no answer.
    return said.out || !text.trim() ? { text: said.out, by: name } : { text, by: name, failed: 'it gave no answer' }
  } catch (e) {
    return { text, by: name, failed: message(e) }
  }
}

// ---- Several files, as they are saved ----

const known = new Map<string, { stamp: string; problems: Problem[] }>()

/** Looks for problems in the files that changed. What did not change since the last time is not looked at again. */
export async function check(root: string, paths: string[]): Promise<Check> {
  const top = await topOf(await resolveIn(root, ''))
  permit(top)
  const found = new Map<string, Problem[]>()
  const by = new Set<string>()
  const failed = new Set<string>()
  const done = new Set<string>()
  const jobs = new Map<string, { f: Found; up: Seen[]; list: { path: string; full: string; text: string; key: string; stamp: string }[] }>()
  for (const path of paths.slice(0, 300)) {
    const s = await spotOf(root, path).catch(() => null)
    if (!s?.lint.length) continue
    const info = await stat(s.full).catch(() => null)
    if (!info?.isFile() || info.size > 1024 * 1024) continue
    for (const f of s.lint) {
      const p = await program(f.use.id, s.up)
      if (typeof p !== 'object') continue
      const key = `${f.use.id}\0${s.full}`
      const stamp = `${info.mtimeMs} ${info.size} ${await stampOf(f, p)}`
      by.add(TOOLS[f.use.id].name)
      done.add(path)
      const before = known.get(key)
      if (before?.stamp === stamp) {
        found.set(path, [...(found.get(path) ?? []), ...before.problems])
        continue
      }
      const job = `${f.use.id}\0${f.dir}`
      const text = await files.read(root, path).then((r) => r.text, () => null)
      if (text === null) continue
      if (!jobs.has(job)) jobs.set(job, { f, up: s.up, list: [] })
      jobs.get(job)!.list.push({ path, full: s.full, text, key, stamp })
    }
  }
  if (known.size > 5000) known.clear()
  await Promise.all([...jobs.values()].map(async ({ f, up, list }) => {
    const add = (x: (typeof list)[number], problems: Problem[]): void => {
      known.set(x.key, { stamp: x.stamp, problems })
      found.set(x.path, [...(found.get(x.path) ?? []), ...problems])
    }
    try {
      if (f.use.id === 'eslint') {
        for (const x of list) {
          const a = await askEslint(f, up, x.full, x.text, false)
          add(x, eslintProblems(a.messages, x.text, a.urls))
        }
        return
      }
      // A command can only be so long.
      for (let i = 0; i < list.length; i += 50) {
        const some = list.slice(i, i + 50)
        const names = some.map((x) => relative(f.dir, x.full))
        const same = (a: string, b: string): boolean => a.split(sep).join('/') === b.split(sep).join('/')
        if (f.use.id === 'ruff') {
          const all = await runRuff(f, up, ['--', ...names]) as (Parameters<typeof ruffProblems>[0][number] & { filename: string | null })[]
          for (const x of some) add(x, ruffProblems(all.filter((m) => m.filename && same(m.filename, x.full)), x.text))
        } else {
          const all = biomeProblems(await runBiome(f, up, names), (p) => some.find((_, n) => same(names[n], p))?.text ?? '')
          for (const [n, x] of some.entries()) add(x, [...all].filter(([p]) => same(p, names[n]) || same(p, x.full)).flatMap(([, v]) => v))
        }
      }
    } catch (e) {
      failed.add(`${TOOLS[f.use.id].name}: ${message(e)}`)
    }
  }))
  return { files: [...found].filter(([, p]) => p.length).map(([path, problems]) => ({ path, problems })), by: [...by], failed: [...failed], of: done.size }
}

/** Lets the tools solve what they can in these files. One that changes meanwhile stays as it is. */
export async function fixFiles(root: string, paths: string[]): Promise<{ changed: string[]; failed: string }> {
  const changed: string[] = []
  const failed = new Set<string>()
  for (const path of paths) {
    const s = await spotOf(root, path)
    permit(s.top)
    const { text, hash } = await files.read(root, path)
    const now = await fixed(s, text)
    if (now.failed) failed.add(now.failed)
    if (now.text !== text && (await files.write(root, path, now.text, hash)).ok) changed.push(path)
  }
  return { changed, failed: [...failed].join('. ') }
}

export const close = eslint.closeAll
