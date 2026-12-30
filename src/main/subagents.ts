import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Session, Subagent } from '../shared/types'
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

async function readOne(file: string, alive: boolean): Promise<Subagent | null> {
  const known = finished.get(file)
  if (known) return known
  const text = (v: unknown): string => (typeof v === 'string' ? v : '')
  const m = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
  const id = /agent-([\w-]+)\.meta\.json$/.exec(file)![1]
  const at = await stat(file.replace(/\.meta\.json$/, '.jsonl')).then((s) => s.mtimeMs, () => 0)
  const one: Subagent = {
    id, parent: text(m.parentAgentId), name: (text(m.description) || text(m.workflowPhase) || text(m.agentType) || 'Subagent').slice(0, 160), type: text(m.agentType),
    model: text(m.model), working: alive && m.finished !== true && Date.now() - at < SILENT, at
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
