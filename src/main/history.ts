import { existsSync } from 'node:fs'
import { open, readdir, realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { parseLines, summarize } from '../shared/chat'
import type { PastChat } from '../shared/types'
import { ownDir, projectsDirs } from './claude'
import { worktrees } from './git'
import { allowRoot, checkRoot } from './roots'

/** Titles are near the start or the end of a file, and a long conversation can be hundreds of megabytes. */
const PART = 96 * 1024
const NEWEST = 80

const known = new Map<string, { at: number; size: number; chat: PastChat | null }>()

async function read(file: string, sessionId: string, at: number, size: number): Promise<PastChat | null> {
  const before = known.get(file)
  if (before?.at === at && before.size === size) return before.chat
  const handle = await open(file)
  let text = ''
  try {
    const part = async (from: number): Promise<string> => {
      const b = Buffer.alloc(Math.min(PART, size - from))
      const { bytesRead } = await handle.read(b, 0, b.length, from)
      return b.subarray(0, bytesRead).toString('utf8')
    }
    text = await part(0)
    // The first line of the last part is cut, and the parser skips what is not a whole line.
    if (size > PART) text += `\n${await part(Math.max(PART, size - PART))}`
  } finally {
    await handle.close()
  }
  const { title, cwd } = summarize(parseLines(text))
  const chat = title && cwd ? { sessionId, cwd, title, at } : null
  known.set(file, { at, size, chat })
  return chat
}

/** Earlier conversations of this project and its worktrees with any account, the newest first. */
export async function list(root: string): Promise<PastChat[]> {
  const places = [checkRoot(root), ...(await worktrees(root))]
  const real = await Promise.all(places.map((p) => realpath(p).catch(() => p)))
  const folders = [...new Set([...places, ...real].map((p) => p.replace(/[^a-zA-Z0-9]/g, '-')))]
  const own = ownDir()
  const files = (await Promise.all((await projectsDirs()).flatMap(({ account, dir }) => folders.map(async (d) => {
    const names = (await readdir(join(dir, d)).catch(() => [])).filter((f) => /^[0-9a-f-]{36}\.jsonl$/i.test(f))
    return Promise.all(names.map(async (f) => {
      const file = join(dir, d, f)
      const s = await stat(file).catch(() => null)
      return s?.isFile() ? { file, account, sessionId: f.slice(0, -6), at: s.mtimeMs, size: s.size } : null
    }))
  })))).flat().filter((f) => !!f).sort((a, b) => b.at - a.at).slice(0, NEWEST)
  const chats = await Promise.all(files.map(async (f) => {
    const chat = await read(f.file, f.sessionId, f.at, f.size).catch(() => null)
    return chat && (f.account ? { ...chat, account: f.account } : chat)
  }))
  return chats.filter((c) => !!c).filter((c) => c.cwd !== own).map((c) => {
    // The worktree it was in can be gone. It then goes on in the project itself.
    const cwd = existsSync(c.cwd) ? c.cwd : root
    allowRoot(cwd)
    return { ...c, cwd }
  })
}
