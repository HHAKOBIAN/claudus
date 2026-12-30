/** Finds what was said in any chat, from the files in which Claude Code keeps them. */
import { userItem } from './chat'

/** One message of the person or of Claude, without the steps between them. id: that of its line in the file. */
export interface Said { id: string; me: boolean; text: string; at: number }
/** A part of a text. hit: it is what was searched for. */
export interface Piece { text: string; hit: boolean }
export interface Line { id: string; me: boolean; at: number; pieces: Piece[] }
/** A chat in which something was found. */
export interface Hit {
  sessionId: string
  /** Missing for the account that Claude Code uses by itself. */
  account?: string
  cwd: string
  title: Piece[]
  at: number
  /** How many of its messages match, and the last few of them. */
  count: number
  lines: Line[]
}
/** read and of: how many of the chats were searched so far. more: other chats that match and are not in the list. */
export interface Results { hits: Hit[]; more: number; read: number; of: number }
/** Some messages of a chat. from: the place of the first one. before and after: how many there are around them. */
export interface Excerpt { messages: Said[]; from: number; before: number; after: number; matches: string[] }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const blocks = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : typeof v === 'string' ? [{ type: 'text', text: v }] : [])
const textIn = (v: unknown): string => blocks(v).filter((b) => b.type === 'text').map((b) => str(b.text)).join('\n')

/** What this line of a conversation says. Most lines are steps, and say nothing. */
export function saidIn(e: Obj): Said | undefined {
  if (e.isSidechain || e.isMeta || e.isCompactSummary || e.isApiErrorMessage) return undefined
  const out = (me: boolean, text: string): Said | undefined =>
    // An accent can be a sign of its own behind its letter. As one sign, it is found however it was typed.
    (text.trim() ? { id: str(e.uuid), me, text: text.trim().normalize('NFC'), at: Date.parse(str(e.timestamp)) || 0 } : undefined)
  const message = obj(e.message)
  if (e.type === 'assistant') {
    const plans = blocks(message.content).filter((b) => b.type === 'tool_use' && b.name === 'ExitPlanMode').map((b) => str(obj(b.input).plan))
    return out(false, [textIn(message.content), ...plans].filter(Boolean).join('\n\n'))
  }
  const queued = obj(e.attachment)
  if (e.type !== 'user' && (e.type !== 'attachment' || queued.type !== 'queued_command' || queued.isMeta || (queued.commandMode && queued.commandMode !== 'prompt'))) return undefined
  const from = str(obj(e.type === 'user' ? e.origin : queued.origin).kind)
  if (from && from !== 'human') return undefined
  const item = userItem('', textIn(e.type === 'user' ? message.content : queued.prompt), 0)
  return item?.kind === 'user' ? out(true, [item.text, ...(item.clips ?? []).map((c) => c.name)].filter(Boolean).join('\n')) : undefined
}

/** Without capitals and accents, and as long as before, so that a place in it is the same place in the text. */
export function fold(text: string): string {
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(text)) return text.toLowerCase()
  // eslint-disable-next-line no-control-regex
  return text.replace(/[A-Z]+|[^\x00-\x7f]/g, (c) => {
    const f = c.length > 1 || c <= 'Z' ? c.toLowerCase() : c.normalize('NFD')[0].toLowerCase()
    return f.length === c.length ? f : c
  })
}

/** What to look for: each word, and what is in quotes as a whole. */
export function wordsIn(query: string): string[] {
  const parts = [...query.normalize('NFC').matchAll(/"([^"]+)"?|(\S+)/g)].map((m) => fold(m[1] ?? m[2]).replace(/\s+/g, ' ').trim())
  return [...new Set(parts)].filter(Boolean).slice(0, 12)
}
/** Every word is in it. */
export const has = (folded: string, words: readonly string[]): boolean => words.every((w) => folded.includes(w))

/** Where the words are, in order and without overlaps. */
export function marks(folded: string, words: readonly string[], most = 200): [from: number, to: number][] {
  const all: [number, number][] = []
  for (const w of words) for (let at = folded.indexOf(w); at >= 0 && all.length < most; at = folded.indexOf(w, at + w.length)) all.push([at, at + w.length])
  const out: [number, number][] = []
  for (const [from, to] of all.sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1]
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else out.push([from, to])
  }
  return out
}

function pieces(text: string, at: [number, number][], from = 0, to = text.length): Piece[] {
  const out: Piece[] = []
  let done = from
  for (const [a, b] of at) {
    if (a < from || b > to) continue
    if (a > done) out.push({ text: text.slice(done, a), hit: false })
    out.push({ text: text.slice(a, b), hit: true })
    done = b
  }
  if (done < to) out.push({ text: text.slice(done, to), hit: false })
  return out
}
export const marked = (text: string, words: readonly string[]): Piece[] => pieces(text, marks(fold(text), words))

/** One line around the place where most of the words are together, without the signs that only format it. */
export function snippet(text: string, words: readonly string[], length = 170): Piece[] {
  const flat = text.replace(/\*\*|`+|^#+ /gm, '').replace(/\s+/g, ' ')
  const at = marks(fold(flat), words)
  let best = 0
  let most = 0
  at.forEach(([a], i) => {
    const n = new Set(at.slice(i).filter(([, b]) => b <= a + length - 30).map(([x, y]) => fold(flat.slice(x, y)))).size
    if (n > most) [most, best] = [n, a]
  })
  let from = Math.max(0, best - 30)
  let to = Math.min(flat.length, from + length)
  // Whole words at both ends, unless one is as long as the line.
  if (from) from = Math.min(best, flat.indexOf(' ', from) + 1 || best)
  if (to < flat.length) { const end = flat.lastIndexOf(' ', to); if (end > from + length / 2) to = end }
  const out = pieces(flat, at, from, to)
  if (from) out.unshift({ text: '…', hit: false })
  if (to < flat.length) out.push({ text: '…', hit: false })
  return out
}

/** What is known of one conversation file. */
export interface Talk { sessionId: string; cwd: string; given: string; made: string; at: number; said: Said[] }
/** Like in the other lists: the name the person gave, Claude Code's own, or the first message. */
export const titleOf = (t: Pick<Talk, 'given' | 'made' | 'said'>): string => {
  const first = t.said.find((m) => m.me)?.text
  return (first ? t.given || t.made || first : t.given).replace(/\s+/g, ' ').trim().slice(0, 140)
}
/** Takes one line into it. */
export function learn(t: Talk, e: Obj): void {
  t.given = str(e.customTitle) || t.given
  t.made = str(e.aiTitle) || t.made
  if (e.type === 'user' && !e.isSidechain) t.cwd ||= str(e.cwd)
  const said = saidIn(e)
  if (!said) return
  t.said.push(said)
  t.at = Math.max(t.at, said.at)
}

export function search(t: Talk, words: readonly string[], lines = 3): Hit | undefined {
  const title = titleOf(t)
  const found = t.said.filter((m) => has(fold(m.text), words))
  if (!found.length && !has(fold(title), words)) return undefined
  return {
    sessionId: t.sessionId, cwd: t.cwd, title: marked(title, words), at: t.at, count: found.length,
    lines: found.slice(-lines).reverse().map((m) => ({ id: m.id, me: m.me, at: m.at, pieces: snippet(m.text, words) }))
  }
}

const LONGEST = 12000
/** The messages around one of them, or the end of the chat. */
export function excerpt(t: Talk, words: readonly string[], id: string, before: number, after: number): Excerpt {
  const found = t.said.findIndex((m) => m.id === id)
  const at = found < 0 ? t.said.length - 1 : found
  const from = Math.max(0, at - before)
  const to = Math.min(t.said.length, at + after + 1)
  return {
    messages: t.said.slice(from, to).map((m) => (m.text.length > LONGEST ? { ...m, text: `${m.text.slice(0, LONGEST)}\n…` } : m)),
    from, before: from, after: t.said.length - to,
    matches: words.length ? t.said.filter((m) => has(fold(m.text), words)).map((m) => m.id) : []
  }
}
