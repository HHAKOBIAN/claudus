import { open, readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Session, Subagent } from '../shared/types'
import { parseLines } from '../shared/chat'
import { projectsDirs } from './claude'

/** A finished subagent never changes, so it is read once. */
const finished = new Map<string, Subagent>()
const folders = new Map<string, string>()
/** One that wrote nothing for this long has stopped, even if nobody wrote that down. */
const SILENT = 15 * 60000

const isDir = (d: string): Promise<boolean> => stat(d).then((s) => s.isDirectory(), () => false)

/** Claude Code keeps them next to the conversation, in a folder with the same name. account: when it is known whose it is. */
export async function folderOf(sessionId: string, cwd: string, account?: string): Promise<string | undefined> {
  const before = folders.get(sessionId)
  if (before) return before
  const bases = (await projectsDirs()).filter((b) => account === undefined || b.account === account).map((b) => b.dir)
  const places = [
    ...bases.map((b) => join(b, cwd.replace(/[^a-zA-Z0-9]/g, '-'))),
    ...(await Promise.all(bases.map(async (b) => (await readdir(b).catch(() => [])).map((d) => join(b, d))))).flat()
  ]
  for (const p of places) {
    const dir = join(p, sessionId, 'subagents')
    if (await isDir(dir)) {
      folders.set(sessionId, dir)
      return dir
    }
  }
  return undefined
}

async function filesIn(dir: string, depth = 0): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.isFile() && /^agent-[\w-]+\.meta\.json$/.test(e.name)) out.push(join(dir, e.name))
    // Those of a workflow are in a folder per run.
    else if (e.isDirectory() && depth < 3) out.push(...(await filesIn(join(dir, e.name), depth + 1)))
  }
  return out
}

/** What the end of their files said, by when they last changed. */
const ends = new Map<string, { at: number; over: boolean }>()
/**
 * Those of a workflow, and those that were stopped, are not marked as finished. Their last line tells: an answer that is
 * complete, one that was handed over in a given form, or that the person stopped it.
 */
async function isOver(file: string, at: number): Promise<boolean> {
  const known = ends.get(file)
  if (known?.at === at) return known.over
  const handle = await open(file)
  try {
    const { size } = await handle.stat()
    const chunk = Buffer.alloc(Math.min(size, 128 * 1024))
    await handle.read(chunk, 0, chunk.length, size - chunk.length)
    const over = endsIn(chunk.toString('utf8'))
    ends.set(file, { at, over })
    return over
  } finally {
    await handle.close()
  }
}
export function endsIn(text: string): boolean {
  const lines = parseLines(text).filter((e) => e.type === 'user' || e.type === 'assistant')
  const last = lines.at(-1)
  const message = (last?.message ?? {}) as { stop_reason?: unknown; content?: unknown }
  const content = (typeof message.content === 'string' ? [{ type: 'text', text: message.content }] : Array.isArray(message.content) ? message.content : []) as { type?: string; text?: string; tool_use_id?: string; is_error?: boolean }[]
  if (last?.type === 'assistant') return ['end_turn', 'stop_sequence', 'refusal'].includes(String(message.stop_reason))
  if (content.some((b) => b?.type === 'text' && b.text?.startsWith('[Request interrupted'))) return true
  const uses = content.flatMap((b) => (b?.type === 'tool_result' && !b.is_error ? [b.tool_use_id] : []))
  return uses.length > 0 && lines.some((e) => {
    const all = (e.message as { content?: unknown } | undefined)?.content
    return Array.isArray(all) && all.some((b: { type?: string; name?: string; id?: string }) => b?.type === 'tool_use' && b.name === 'StructuredOutput' && uses.includes(b.id))
  })
}

async function readOne(file: string, alive: boolean): Promise<Subagent | null> {
  const known = finished.get(file)
  if (known) return known
  const text = (v: unknown): string => (typeof v === 'string' ? v : '')
  const m = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
  const id = /agent-([\w-]+)\.meta\.json$/.exec(file)![1]
  const work = file.replace(/\.meta\.json$/, '.jsonl')
  const at = await stat(work).then((s) => s.mtimeMs, () => 0)
  const working = alive && m.finished !== true && Date.now() - at < SILENT && !(await isOver(work, at).catch(() => false))
  const one: Subagent = {
    id, parent: text(m.parentAgentId), name: (text(m.description) || text(m.workflowPhase) || text(m.agentType) || 'Subagent').slice(0, 160), type: text(m.agentType),
    model: text(m.model), working, at
  }
  if (m.finished === true) finished.set(file, one)
  return one
}

/** The subagents of one conversation, the newest first. */
export async function list(s: Session): Promise<Subagent[]> {
  if (!s.sessionId || !/^[0-9a-f-]{36}$/i.test(s.sessionId)) return []
  const dir = await folderOf(s.sessionId, s.cwd, s.account ?? '')
  if (!dir) return []
  const all = await Promise.all((await filesIn(dir)).map((f) => readOne(f, !!s.status).catch(() => null)))
  return all.filter((a) => !!a).sort((a, b) => b.at - a.at).slice(0, 300)
}

/** Where the work of one subagent is written down. */
export async function transcriptOf(sessionId: string, cwd: string, id: string): Promise<string | undefined> {
  if (!/^[\w-]{4,80}$/.test(id)) return undefined
  const dir = await folderOf(sessionId, cwd)
  return dir && (await filesIn(dir)).find((f) => f.endsWith(`agent-${id}.meta.json`))?.replace(/\.meta\.json$/, '.jsonl')
}
