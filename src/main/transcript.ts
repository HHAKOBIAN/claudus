import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { buildChat, parseLines, type Before, type ChatUpdate } from '../shared/chat'
import { projectsDirs } from './claude'
import { reader } from './lines'
import { transcriptOf } from './subagents'

const SHOWN = 400

export async function locate(sessionId: string, cwd: string): Promise<string | undefined> {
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

  let read: ReturnType<typeof reader> | undefined
  let cut = false
  let entries: ReturnType<typeof parseLines> = []
  let past: Before | undefined
  let sent: string[] | undefined

  async function look(): Promise<void> {
    if (!read) {
      const file = await (subagent ? transcriptOf(sessionId, cwd, subagent) : locate(sessionId, cwd))
      if (!file) {
        if (!sent) publish(true)
        return
      }
      read = reader(file, !!subagent)
      entries = []
      past = undefined
    }
    const more = await read()
    if (!more) return
    if (more.anew) { entries = []; past = undefined }
    cut = more.cut
    if (more.earlier) {
      entries = more.lines.concat(entries)
      past = more.earlier.past
    // Not all at once: a long conversation has more lines than a call may have arguments.
    } else for (const e of more.lines) entries.push(e)
    publish(false)
  }

  function publish(missing: boolean): void {
    if (stopped) return
    const { items, ...more } = buildChat(entries, !!subagent, past)
    const shown = items.slice(-SHOWN)
    const now = shown.map((i) => JSON.stringify(i))
    // Send only what changed: almost always the last few items.
    let from = 0
    while (sent && from < now.length && now[from] === sent[from]) from++
    sent = now
    send({ sessionId, subagent, from, items: shown.slice(from), cut: cut || items.length > SHOWN, missing, ...more })
  }

  const loop = async (): Promise<void> => {
    await look().catch(() => { read = undefined })
    if (!stopped) timer = setTimeout(loop, 400)
  }
  void loop()
}
