/**
 * Reads the conversations of Claude Code in a thread of its own, so that no window waits for it. They can be gigabytes, and
 * what was said and used in them is a small part of that. It stays in memory for as long as this thread lives, and nothing
 * is written down: there is no second copy of anybody's conversations.
 */
import { createReadStream } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, sep } from 'node:path'
import { parentPort } from 'node:worker_threads'
import { excerpt, learn, search, titleOf, wordsIn, type Excerpt, type Hit, type Results, type Talk } from '../shared/archive'
import { modelName } from '../shared/chat'
import { inFolder, projectOf } from '../shared/sessions'
import { add, nothing, usedIn, type ChatSpend, type Spend, type Spent, type Used } from '../shared/spend'

/** bases: where the conversations of each account are. own: the folder of Claudus itself, which is none of the person's projects. */
export type Ask = { n: number; owner: number; bases: { account: string; dir: string }[]; own: string } & (
  | { kind: 'search'; query: string; project: string }
  | { kind: 'spend'; from: number; account: string }
  | { kind: 'read'; sessionId: string; query: string; id: string; before: number; after: number }
  | { kind: 'where'; sessionId: string }
)
export type Part = Results | { read: number; of: number }
export type Answer = { n: number } & ({ part: Part } | { done: Results | Spend | Excerpt | Pick<Talk, 'cwd' | 'at'> & { title: string; account?: string } | null } | { error: string })

/** At the most this many chats in one list. */
const HITS = 100
const SUBS = 12
const AT_ONCE = 4

const ASSISTANT = Buffer.from('"type":"assistant"')
const USER = Buffer.from('"type":"user"')
const RESULT = Buffer.from('"tool_result"')
const OTHERS = ['"queued_command"', '"type":"ai-title"', '"type":"custom-title"'].map((s) => Buffer.from(s))

/** size and at: what the file was like when it was read. talk: only for a conversation, not for the work of a subagent. */
interface File { size: number; at: number; born: number; rest: Buffer; talk: Talk; used: Map<string, Used> }
interface Place { path: string; account: string; sessionId: string; sub: boolean; at: number; size: number; born: number }
const files = new Map<string, File>()
const reading = new Map<string, Promise<File>>()

/** Only these lines are worth the time to take them apart. Most of a conversation is what the steps gave back. */
const matters = (line: Buffer, sub: boolean): boolean =>
  line.includes(ASSISTANT) || (!sub && (line.includes(USER) ? !line.includes(RESULT) : OTHERS.some((o) => line.includes(o))))

async function bring(p: Place): Promise<File> {
  const busy = reading.get(p.path)
  if (busy) return busy
  const before = files.get(p.path)
  if (before?.size === p.size && before.at === p.at) return before
  const work = read(p, before && before.size <= p.size ? before : undefined).finally(() => reading.delete(p.path))
  reading.set(p.path, work)
  return work
}

/** before: the same file when it was shorter. Then only what is new is read. */
async function read(p: Place, before?: File): Promise<File> {
  const f: File = before ?? { size: 0, at: 0, born: p.born, rest: Buffer.alloc(0), talk: { sessionId: p.sessionId, cwd: '', given: '', made: '', at: 0, said: [] }, used: new Map() }
  let parts = f.rest.length ? [f.rest] : []
  let size = f.size
  if (p.size > size) {
    for await (const chunk of createReadStream(p.path, { start: size, end: p.size - 1, highWaterMark: 1 << 20 }) as AsyncIterable<Buffer>) {
      size += chunk.length
      let from = 0
      for (let end = chunk.indexOf(10); end >= 0; end = chunk.indexOf(10, from)) {
        const line = parts.length ? Buffer.concat([...parts, chunk.subarray(from, end)]) : chunk.subarray(from, end)
        parts = []
        from = end + 1
        if (!matters(line, p.sub)) continue
        try {
          const e = JSON.parse(line.toString('utf8')) as Record<string, unknown>
          if (!p.sub) learn(f.talk, e)
          const u = usedIn(e)
          if (u) f.used.set(u.id, u)
        } catch { /* Not a whole line. */ }
      }
      // A copy, because the rest of this chunk is not needed any more.
      if (from < chunk.length) parts.push(Buffer.from(chunk.subarray(from)))
    }
  }
  Object.assign(f, { size, at: p.at, rest: Buffer.concat(parts) })
  files.set(p.path, f)
  return f
}

async function look(path: string, account: string, sessionId: string, sub: boolean): Promise<Place | null> {
  const s = await stat(path).catch(() => null)
  return s?.isFile() ? { path, account, sessionId, sub, at: s.mtimeMs, size: s.size, born: s.birthtimeMs || s.ctimeMs } : null
}
async function under(dir: string, depth = 0): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.isFile() && /^agent-[\w-]+\.jsonl$/.test(e.name)) out.push(join(dir, e.name))
    // Those of a workflow are in a folder per run.
    else if (e.isDirectory() && depth < 3) out.push(...(await under(join(dir, e.name), depth + 1)))
  }
  return out
}
/** Every conversation, the newest first. subs: with what their subagents did. */
async function places({ bases, own }: Ask, subs = false): Promise<Place[]> {
  const mine = own.replace(/[^a-zA-Z0-9]/g, '-')
  const all = await Promise.all(bases.map(async ({ account, dir }) => Promise.all((await readdir(dir).catch(() => [])).filter((d) => d !== mine).map(async (d) => {
    const names = (await readdir(join(dir, d)).catch(() => [])).filter((f) => /^[0-9a-f-]{36}\.jsonl$/i.test(f))
    return Promise.all(names.map(async (f) => {
      const id = f.slice(0, -6)
      const more = subs ? await under(join(dir, d, id, 'subagents')) : []
      return Promise.all([look(join(dir, d, f), account, id, false), ...more.map((m) => look(m, account, id, true))])
    }))
  }))))
  return all.flat(3).filter((p) => !!p).sort((a, b) => b.at - a.at)
}

/** Only the last question of each window counts. */
const newest = new Map<string, number>()
const post = (a: Answer): void => parentPort!.postMessage(a)

/** Goes through them, some at once, and says now and then how far it is. Stops when nobody waits for it any more. */
async function through(ask: Ask, list: Place[], each: (p: Place, f: File) => void, part: (read: number) => Part): Promise<boolean> {
  const wanted = (): boolean => newest.get(`${ask.owner} ${ask.kind}`) === ask.n
  let next = 0
  let done = 0
  let said = Date.now()
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < list.length && wanted()) {
      const p = list[next++]
      const f = await bring(p).catch(() => null)
      if (f) each(p, f)
      done++
      if (Date.now() - said < 200 || !wanted()) continue
      said = Date.now()
      post({ n: ask.n, part: part(done) })
    }
  }))
  return wanted()
}

async function find(ask: Ask & { kind: 'search' }): Promise<Results | null> {
  const words = wordsIn(ask.query)
  const list = await places(ask)
  const hits: Hit[] = []
  const win = process.platform === 'win32'
  const results = (read: number): Results => ({ hits: hits.sort((a, b) => b.at - a.at).slice(0, HITS), more: Math.max(0, hits.length - HITS), read, of: list.length })
  const all = await through(ask, list, ({ account }, { talk }) => {
    // Without a message from a person there is nothing to go back to.
    if (!words.length || !titleOf(talk) || (ask.project && !inFolder(projectOf(talk.cwd), ask.project, win))) return
    const hit = search(talk, words)
    if (hit) hits.push(account ? { ...hit, account } : hit)
  }, results)
  return all ? results(list.length) : null
}

async function nameOf(path: string): Promise<string> {
  const m = await readFile(path.replace(/\.jsonl$/, '.meta.json'), 'utf8').then((t) => JSON.parse(t) as Record<string, unknown>).catch(() => ({}) as Record<string, unknown>)
  return ([m.description, m.workflowPhase, m.agentType].find((v) => typeof v === 'string' && v) as string | undefined ?? 'Subagent').slice(0, 160)
}

async function spend(ask: Ask & { kind: 'spend' }): Promise<Spend | null> {
  // Each account has limits of its own, so what the others used is another matter.
  const every = await places({ ...ask, bases: ask.bases.filter((b) => b.account === ask.account) }, true)
  // What was not touched since then has nothing from that time in it.
  const list = every.filter((p) => p.at >= ask.from)
  const found: { p: Place; f: File }[] = []
  if (!(await through(ask, list, (p, f) => found.push({ p, f }), (read) => ({ read, of: list.length })))) return null
  const total: Spend = { ...nothing(), chats: [], models: [] }
  const chats = new Map<string, { chat: ChatSpend; models: Map<string, Spent>; subs: Map<string, Spent> }>()
  const models = new Map<string, Spent>()
  const into = (all: Map<string, Spent>, key: string, name: string): Spent => all.get(key) ?? all.set(key, { ...nothing(), name }).get(key)!
  // A copy of a chat has the same answers in it. They were used once, by the first one.
  const counted = new Set<string>()
  for (const { p, f } of found.sort((a, b) => a.f.born - b.f.born)) {
    for (const u of f.used.values()) {
      if (u.at < ask.from || counted.has(u.id)) continue
      counted.add(u.id)
      const c = chats.get(p.sessionId) ?? chats.set(p.sessionId, {
        chat: { ...nothing(), sessionId: p.sessionId, title: '', cwd: '', at: 0, models: [], subs: [], helpers: 0, helped: nothing() }, models: new Map(), subs: new Map()
      }).get(p.sessionId)!
      const name = modelName(u.model)
      for (const sum of [total, into(models, name, name), c.chat, into(c.models, name, name), ...(p.sub ? [c.chat.helped, into(c.subs, p.path, '')] : [])]) add(sum, u)
      c.chat.at = Math.max(c.chat.at, u.at)
    }
  }
  const most = (all: Iterable<Spent>): Spent[] => [...all].sort((a, b) => b.usd - a.usd || b.tokens - a.tokens)
  for (const [sessionId, { chat, models: own, subs }] of chats) {
    const main = every.find((p) => p.sessionId === sessionId && !p.sub)
    const talk = main && (await bring(main).catch(() => null))?.talk
    Object.assign(chat, { title: (talk && titleOf(talk)) || '', cwd: talk?.cwd ?? '', models: most(own.values()), helpers: subs.size })
    chat.subs = await Promise.all([...subs].sort((a, b) => b[1].usd - a[1].usd || b[1].tokens - a[1].tokens).slice(0, SUBS).map(async ([path, s]) => ({ ...s, name: await nameOf(path) })))
  }
  total.models = most(models.values())
  total.chats = [...chats.values()].map((c) => c.chat).sort((a, b) => b.usd - a.usd || b.tokens - a.tokens)
  return total
}

/** One conversation, by its id. It is most likely known already. */
async function one(ask: Ask & { sessionId: string }): Promise<{ talk: Talk; account: string } | null> {
  const known = [...files.keys()].find((path) => basename(path) === `${ask.sessionId}.jsonl`)
  for (const { account, dir } of ask.bases) {
    if (known && !known.startsWith(dir + sep)) continue
    const dirs = known ? [dirname(known)] : (await readdir(dir).catch(() => [])).map((d) => join(dir, d))
    for (const d of dirs) {
      const p = await look(join(d, `${ask.sessionId}.jsonl`), account, ask.sessionId, false)
      if (p) return { talk: (await bring(p)).talk, account }
    }
  }
  return null
}

parentPort!.on('message', async (ask: Ask) => {
  newest.set(`${ask.owner} ${ask.kind}`, ask.n)
  try {
    if (ask.kind === 'search') return post({ n: ask.n, done: await find(ask) })
    if (ask.kind === 'spend') return post({ n: ask.n, done: await spend(ask) })
    const found = await one(ask)
    if (!found) return post({ n: ask.n, done: null })
    const { talk, account } = found
    post({ n: ask.n, done: ask.kind === 'read' ? excerpt(talk, wordsIn(ask.query), ask.id, ask.before, ask.after) : { cwd: talk.cwd, at: talk.at, title: titleOf(talk), ...(account ? { account } : {}) } })
  } catch (e) {
    post({ n: ask.n, error: e instanceof Error ? e.message : String(e) })
  }
})
