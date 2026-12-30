import { shell } from 'electron'
import { existsSync } from 'node:fs'
import { copyFile, realpath, stat } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { isRemote, type Found } from '../shared/paths'
import { files } from './git'
import { dirOf, ids } from './accounts'
import { checkRoot, isInside } from './roots'

const win = process.platform === 'win32'
const real = (path: string): Promise<string> => realpath(path).catch(() => path)

/** Where each file name of a project is, for "price.ts" without a folder. Empty when there are several. */
const names = new Map<string, { at: number; all: Promise<Map<string, string>> }>()
function byName(root: string): Promise<Map<string, string>> {
  const known = names.get(root)
  if (known && Date.now() - known.at < 5000) return known.all
  const all = files(root).then((list) => {
    const out = new Map<string, string>()
    for (const f of list) {
      const name = f.slice(f.lastIndexOf('/') + 1)
      out.set(name, out.has(name) ? '' : f)
    }
    return out
  })
  names.set(root, { at: Date.now(), all })
  return all
}

let temporary: { of: string; all: Promise<string[]> } | undefined
/** Each account has a folder for this, so a new one counts at once. */
function temp(): Promise<string[]> {
  const of = ids().join()
  if (temporary?.of !== of) {
    const jobs = Promise.all(ids().map(async (id) => join(await dirOf(id), 'jobs')))
    temporary = { of, all: jobs.then((dirs) => Promise.all([tmpdir(), ...(win ? [] : ['/tmp']), ...dirs].map(real))) }
  }
  return temporary.all
}

async function find(root: string, name: string): Promise<Found | null> {
  if (typeof name !== 'string' || !name || name.length > 1000 || name.includes('\0')) return null
  let path = name.replace(/^~(?=[\\/])/, homedir())
  // Git Bash, which Claude Code uses on Windows, writes C:\ as /c/.
  if (win) path = path.replace(/^\/([a-z])\//i, '$1:/')
  if (!isAbsolute(path) && !root) return null
  path = resolve(root, path)
  if (isRemote(name) || isRemote(path)) return null
  let info = await stat(path).catch(() => null)
  if (!info && root && !/[\\/]/.test(name)) {
    const only = (await byName(root)).get(name)
    if (!only) return null
    path = join(root, only)
    info = await stat(path).catch(() => null)
  }
  if (!info || (!info.isFile() && !info.isDirectory())) return null
  const full = await real(path)
  const base = root && (await real(root))
  return {
    path, dir: info.isDirectory(), size: info.size, at: info.mtimeMs,
    inside: base && isInside(base, full) ? relative(base, full).split(sep).join('/') : '',
    temp: (await temp()).some((t) => isInside(t, full))
  }
}

let queue: Promise<unknown> = Promise.resolve()
/** Which of these are really there. One after another: a disk that does not answer then only holds up this. */
export function look(root: string, list: string[]): Promise<(Found | null)[]> {
  const job = queue.then(async () => {
    const at = root && checkRoot(root)
    const out: (Found | null)[] = []
    for (const name of list.slice(0, 200)) out.push(await find(at, name))
    return out
  })
  queue = job.catch(() => {})
  return job
}

async function there(path: string): Promise<{ dir: boolean }> {
  if (typeof path !== 'string' || !isAbsolute(path) || isRemote(path)) throw new Error('That is not a path on this computer')
  const info = await stat(path).catch(() => null)
  if (!info) throw new Error('It is not there any more')
  return { dir: info.isDirectory() }
}

/**
 * Shows it in the file manager. Nothing is opened with its own program: a name in an answer must not start anything.
 * On a Mac, an app is a folder too, so only a plain folder is opened itself.
 */
export async function show(path: string): Promise<void> {
  const { dir } = await there(path)
  if (!dir || (process.platform === 'darwin' && (extname(path) || existsSync(join(path, 'Contents'))))) return shell.showItemInFolder(resolve(path))
  // With the slash, Windows can't mistake it for a program of the same name next to it.
  const problem = await shell.openPath(resolve(path) + sep)
  if (problem) throw new Error(problem)
}

export async function checkFile(path: string): Promise<void> {
  if ((await there(path)).dir) throw new Error('This is a folder. Open it and copy what you need.')
}

/** Whoever chose the place was asked already whether to replace a file there. */
export async function copyTo(from: string, to: string): Promise<void> {
  if ((await real(from)) !== (await real(to))) await copyFile(from, to)
}
