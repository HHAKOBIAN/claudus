import { existsSync } from 'node:fs'
import type { Worker } from 'node:worker_threads'
import type { Excerpt, Results } from '../shared/archive'
import { projectOf } from '../shared/sessions'
import type { Spend } from '../shared/spend'
import type { PastChat } from '../shared/types'
import type { Answer, Ask, Part } from './archive.worker'
import createWorker from './archive.worker?nodeWorker'
import { ownDir, projectsDirs } from './claude'
import { allowRoot } from './roots'

/** After this long without a question, what was read is let go of. */
const REST = 10 * 60000
let worker: Worker | undefined
let rest: NodeJS.Timeout | undefined
let n = 0
const waiting = new Map<number, { done: (v: unknown) => void; fail: (e: Error) => void; part?: (p: Part) => void }>()

function stop(why = 'The search ended'): void {
  clearTimeout(rest)
  void worker?.terminate()
  worker = undefined
  for (const w of waiting.values()) w.fail(new Error(why))
  waiting.clear()
}
function start(): Worker {
  const w = createWorker({ resourceLimits: { maxOldGenerationSizeMb: 2048 } })
  w.on('message', (a: Answer) => {
    const one = waiting.get(a.n)
    if (!one) return
    if ('part' in a) return one.part?.(a.part)
    waiting.delete(a.n)
    if ('error' in a) one.fail(new Error(a.error))
    else one.done(a.done)
  })
  w.on('error', (e: unknown) => { if (w === worker) stop(e instanceof Error ? e.message : undefined) })
  w.unref()
  return w
}

type Question = Ask extends infer A ? (A extends Ask ? Omit<A, 'n' | 'bases' | 'own'> : never) : never
async function ask<T>(q: Question, part?: (p: Part) => void): Promise<T> {
  const bases = await projectsDirs()
  worker ??= start()
  clearTimeout(rest)
  rest = setTimeout(() => { if (!waiting.size) stop() }, REST)
  rest.unref()
  const id = ++n
  return new Promise<T>((done, fail) => {
    waiting.set(id, { done: done as (v: unknown) => void, fail, part })
    worker!.postMessage({ ...q, n: id, bases, own: ownDir() } as Ask)
  })
}

const text = (v: unknown, most: number): string => (typeof v === 'string' ? v.slice(0, most) : '')
const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

/** project: only chats of this folder. Null when the same window asked for something else in the meantime. */
export const search = (owner: number, query: string, project: string, part: (p: Part) => void): Promise<Results | null> =>
  ask({ kind: 'search', owner, query: text(query, 400), project: text(project, 4000) }, part)
/** What each chat of this account used since then. */
export const spend = (owner: number, from: number, account: string, part: (p: Part) => void): Promise<Spend | null> =>
  ask({ kind: 'spend', owner, from: Number(from) || 0, account: text(account, 80) }, part)
export async function read(owner: number, sessionId: string, query: string, id: string, before: number, after: number): Promise<Excerpt | null> {
  const some = (v: number): number => Math.max(0, Math.min(400, Math.floor(Number(v)) || 0))
  return isId(sessionId) ? ask({ kind: 'read', owner, sessionId, query: text(query, 400), id: text(id, 80), before: some(before), after: some(after) }) : null
}
/** A chat to open, from its id alone. Null when its folder is gone, because Claude Code can only go on in there. */
export async function open(owner: number, sessionId: string): Promise<PastChat | null> {
  const t = isId(sessionId) ? await ask<{ cwd: string; at: number; title: string; account?: string } | null>({ kind: 'where', owner, sessionId }) : null
  // The worktree it was in can be gone. It then goes on in the project itself.
  const cwd = t?.cwd && [t.cwd, projectOf(t.cwd)].find((d) => existsSync(d))
  if (!t || !cwd) return null
  allowRoot(cwd)
  return { sessionId, cwd, title: t.title, at: t.at, ...(t.account ? { account: t.account } : {}) }
}
