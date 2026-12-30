import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { buildChat, parseLines, type ChatUpdate } from '../shared/chat'
import { projectsDirs } from './claude'
import { transcriptOf } from './subagents'

/** Long conversations are read from here to the end. */
const TAIL = 6 * 1024 * 1024
const SHOWN = 400

async function locate(sessionId: string, cwd: string): Promise<string | undefined> {
  const bases = (await projectsDirs()).map((b) => b.dir)
  const name = `${sessionId}.jsonl`
  const exists = (f: string): Promise<boolean> => stat(f).then((s) => s.isFile(), () => false)
  for (const base of bases) {
    const likely = join(base, cwd.replace(/[^a-zA-Z0-9]/g, '-'), name)
    if (await exists(likely)) return likely
  }
  // An agent that moved to a worktree can keep its file under the first folder.
  for (const base of bases) for (const d of await readdir(base).catch(() => [])) if (await exists(join(base, d, name))) return join(base, d, name)
  return undefined
}

const following = new Map<number, { stop: () => void; entries: () => ReturnType<typeof parseLines> }>()
export function close(owner: number): void {
  following.get(owner)?.stop()
  following.delete(owner)
}

/** What was read of the conversation on screen. */
export const entriesOf = (owner: number): ReturnType<typeof parseLines> => following.get(owner)?.entries() ?? []

/** Follows the conversation on screen, or one of its subagents. Only one is followed at a time in each window. */
export function follow(owner: number, sessionId: string, cwd: string, subagent: string, send: (u: ChatUpdate) => void): void {
  close(owner)
  if (!/^[0-9a-z-]{8,64}$/i.test(sessionId)) return
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  following.set(owner, { stop: () => { stopped = true; clearTimeout(timer) }, entries: () => entries })

  let file: string | undefined
  let at = 0
  let cut = false
  let rest = Buffer.alloc(0)
  let entries: ReturnType<typeof parseLines> = []
  let sent: string[] | undefined

  async function look(): Promise<void> {
    file ??= await (subagent ? transcriptOf(sessionId, cwd, subagent) : locate(sessionId, cwd))
    if (!file) {
      if (!sent) publish(true)
      return
    }
    const { size } = await stat(file)
    if (size < at) { at = 0; entries = []; rest = Buffer.alloc(0) }
    if (size === at && sent) return
    const start = at || Math.max(0, size - TAIL)
    const handle = await open(file)
    try {
      const chunk = Buffer.alloc(size - start)
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, start)
      let data = Buffer.concat([rest, chunk.subarray(0, bytesRead)])
      if (!at && start) {
        cut = true
        data = data.subarray(data.indexOf(10) + 1)
      }
      at = start + bytesRead
      const end = data.lastIndexOf(10) + 1
      rest = Buffer.from(data.subarray(end))
      entries.push(...parseLines(data.subarray(0, end).toString('utf8')))
    } finally {
      await handle.close()
    }
    publish(false)
  }

  function publish(missing: boolean): void {
    if (stopped) return
    const { items, ...more } = buildChat(entries, !!subagent)
    const shown = items.slice(-SHOWN)
    const now = shown.map((i) => JSON.stringify(i))
    // Send only what changed: almost always the last few items.
    let from = 0
    while (sent && from < now.length && now[from] === sent[from]) from++
    sent = now
    send({ sessionId, subagent, from, items: shown.slice(from), cut: cut || items.length > SHOWN, missing, ...more })
  }

  const loop = async (): Promise<void> => {
    await look().catch(() => { file = undefined })
    if (!stopped) timer = setTimeout(loop, 400)
  }
  void loop()
}
