import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DirEntry, FileContent, ProjectCommand, WriteResult } from '../shared/types'
import { dirOf } from './accounts'
import { checkRoot, resolveIn } from './roots'
import { inUserData } from './store'

const MAX = 4 * 1024 * 1024
const hash = (b: Buffer): string => createHash('sha256').update(b).digest('hex')

export async function list(root: string, path: string): Promise<DirEntry[]> {
  const dir = await resolveIn(root, path)
  const entries = await readdir(dir, { withFileTypes: true })
  const out = await Promise.all(
    entries
      .filter((e) => e.name !== '.git' && e.name !== '.DS_Store')
      .map(async (e) => {
        const isDir = e.isSymbolicLink()
          ? await stat(join(dir, e.name)).then((s) => s.isDirectory(), () => false)
          : e.isDirectory()
        return { name: e.name, path: path ? `${path}/${e.name}` : e.name, dir: isDir }
      })
  )
  return out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true }))
}

export async function read(root: string, path: string): Promise<FileContent> {
  const file = await resolveIn(root, path)
  const info = await stat(file)
  if (!info.isFile()) throw new Error('Not a file')
  if (info.size > MAX) throw new Error('This file is over 4 MB, so it is not opened here')
  const buf = await readFile(file)
  if (buf.subarray(0, 8000).includes(0)) throw new Error('This is a binary file')
  const text = buf.toString('utf8')
  // Saving a file that is not UTF-8 would damage it.
  if (!Buffer.from(text, 'utf8').equals(buf)) throw new Error('This file is not UTF-8 text, so it is not opened here')
  return { text, hash: hash(buf) }
}

export async function hashOf(root: string, path: string): Promise<string | null> {
  try {
    return hash(await readFile(await resolveIn(root, path)))
  } catch {
    return null
  }
}

/** Saves only if the file is still the version the editor loaded, so an agent's edit is never lost. */
export async function write(root: string, path: string, text: string, expected: string | null): Promise<WriteResult> {
  if ((await hashOf(root, path)) !== expected) return { ok: false, conflict: true }
  const buf = Buffer.from(text, 'utf8')
  await writeFile(await resolveIn(root, path), buf)
  return { ok: true, hash: hash(buf) }
}

const IMAGES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

/** Claude Code takes images as files, so a pasted one is kept in the app's own folder. */
export async function keepImage(data: Uint8Array, type: string): Promise<string> {
  if (!Object.hasOwn(IMAGES, type)) throw new Error('Only PNG, JPEG, GIF and WebP images can be added')
  if (data.byteLength > 20 * 1024 * 1024) throw new Error('This image is over 20 MB')
  await mkdir(inUserData('pasted'), { recursive: true })
  const file = inUserData('pasted', `${randomUUID()}.${IMAGES[type]}`)
  await writeFile(file, data)
  return file
}

/** Text that is too long for a message goes along as a file, just as a pasted picture does. */
export async function keepText(text: string): Promise<string> {
  await mkdir(inUserData('pasted'), { recursive: true })
  const file = inUserData('pasted', `${randomUUID()}.txt`)
  await writeFile(file, text)
  return file
}

/** Reads the name and description of the user's own commands and skills: of the project, and of this account. */
export async function projectCommands(root: string, account: string): Promise<ProjectCommand[]> {
  const found = new Map<string, ProjectCommand>()
  for (const [base, source] of [[join(checkRoot(root), '.claude'), 'project'], [await dirOf(account), 'personal']] as const) {
    const names = (dir: string): Promise<string[]> => readdir(dir).catch(() => [])
    const add = async (name: string, file: string): Promise<void> => {
      const head = await readFile(file, 'utf8').then((t) => t.slice(0, 4000), () => null)
      if (head === null || !/^[\w:.-]+$/.test(name)) return
      const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(head)?.[1] ?? ''
      if (/^user-invocable:\s*false/m.test(front)) return
      const about = /^description:\s*(.+)$/m.exec(front)?.[1]?.replace(/^["']|["']$/g, '') ?? ''
      if (!found.has(name)) found.set(name, { name: `/${name}`, about: about.slice(0, 160), source })
    }
    const commands = join(base, 'commands')
    const skills = join(base, 'skills')
    for (const f of await names(commands)) if (f.endsWith('.md')) await add(f.slice(0, -3), join(commands, f))
    for (const d of await names(skills)) await add(d, join(skills, d, 'SKILL.md'))
  }
  return [...found.values()]
}
