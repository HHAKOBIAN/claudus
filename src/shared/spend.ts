/**
 * How much of Claude each chat used, and what that is worth. Claude Code writes down the tokens of every answer.
 * What each of them costs is from Anthropic's price list, as of December 2026.
 */
import { modelName } from './chat'

/** The tokens of one answer. */
export interface Used {
  id: string
  model: string
  at: number
  /** New text that Claude read: not kept, kept for five minutes, and kept for an hour. */
  input: number
  short: number
  long: number
  /** The conversation so far, which is read again for each answer. */
  again: number
  output: number
  searches: number
  fast: boolean
  /** It had to run in the United States, which costs a tenth more. */
  us: boolean
}

/** Dollars for a million tokens: new text, answers, and text that is read again. */
type Price = [input: number, output: number, again: number]
const PRICES: Record<string, Price> = {
  'Fable 5.2': [8, 40, 0.2], 'Fable 5.1': [10, 50, 0.25], 'Fable 5': [10, 50, 1],
  'Opus 5.6': [4, 20, 0.2], 'Opus 5.5': [4, 20, 0.2], 'Opus 5': [5, 25, 0.5], 'Opus 4.8': [5, 25, 0.5], 'Opus 4.7': [5, 25, 0.5], 'Opus 4.6': [5, 25, 0.5], 'Opus 4.5': [5, 25, 0.5],
  'Opus 4.1': [15, 75, 1.5], 'Opus 4': [15, 75, 1.5],
  'Sonnet 5.6': [2, 10, 0.1], 'Sonnet 5.5': [2, 10, 0.1], 'Sonnet 5': [2, 10, 0.2], 'Sonnet 4.6': [3, 15, 0.3], 'Sonnet 4.5': [3, 15, 0.3], 'Sonnet 4': [3, 15, 0.3],
  'Haiku 5.5': [0.1, 0.5, 0.01], 'Haiku 4.5': [1, 5, 0.1]
}
/** A long prompt costs more with this model. */
const LONG: Record<string, { over: number; price: Price }> = { 'Haiku 5.5': { over: 100_000, price: [0.5, 2.5, 0.05] } }
const FAST: Record<string, Price> = { 'Fable 5.2': [16, 80, 0.4], 'Opus 5.6': [8, 40, 0.4], 'Opus 5.5': [8, 40, 0.4], 'Opus 5': [10, 50, 1] }
const SEARCH = 0.01

/** Mythos costs the same as Fable. A version that is newer than this list counts like the newest one that is in it. */
function priceName(model: string): string | undefined {
  const name = modelName(model).replace('Mythos', 'Fable')
  return name in PRICES ? name : Object.keys(PRICES).find((k) => k.split(' ')[0] === name.split(' ')[0])
}

/** In dollars: the conversation read again, new text, and answers. Undefined for a model that is not from Anthropic's list. */
export function priceOf(u: Used): { again: number; fresh: number; answers: number } | undefined {
  const name = priceName(u.model)
  if (!name) return undefined
  const long = LONG[name]
  const [input, output, again] = (u.fast && FAST[name]) || (long && u.input + u.short + u.long + u.again > long.over ? long.price : PRICES[name])
  const token = (u.us ? 1.1 : 1) / 1e6
  return { again: u.again * again * token, fresh: (u.input + u.short * 1.25 + u.long * 2) * input * token + u.searches * SEARCH, answers: u.output * output * token }
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const num = (v: unknown): number => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : 0)

/** From a line of a conversation. An answer has several lines, and the last one has all of its tokens. */
export function usedIn(e: Obj): Used | undefined {
  const m = obj(e.message)
  if (e.type !== 'assistant' || typeof m.id !== 'string' || typeof m.model !== 'string' || m.model === '<synthetic>' || !m.usage) return undefined
  const u = obj(m.usage)
  const kept = num(u.cache_creation_input_tokens)
  const long = Math.min(kept, num(obj(u.cache_creation).ephemeral_1h_input_tokens))
  return {
    id: m.id, model: m.model, at: Date.parse(String(e.timestamp)) || 0,
    input: num(u.input_tokens), short: kept - long, long, again: num(u.cache_read_input_tokens), output: num(u.output_tokens),
    searches: num(obj(u.server_tool_use).web_search_requests), fast: u.speed === 'fast', us: u.inference_geo === 'us'
  }
}

/** What a chat, a subagent or a model used. In dollars, and in tokens. */
export interface Sum {
  usd: number
  tokens: number
  /** The three things it goes into, in dollars: the conversation read again, new text, and answers. */
  again: number
  fresh: number
  answers: number
  /** Tokens of models without a known price. They are in no other figure but the tokens. */
  unknown: number
}
export const nothing = (): Sum => ({ usd: 0, tokens: 0, again: 0, fresh: 0, answers: 0, unknown: 0 })
export function add(sum: Sum, u: Used): void {
  const tokens = u.input + u.short + u.long + u.again + u.output
  const price = priceOf(u)
  sum.tokens += tokens
  if (!price) return void (sum.unknown += tokens)
  sum.usd += price.again + price.fresh + price.answers
  for (const k of ['again', 'fresh', 'answers'] as const) sum[k] += price[k]
}

export interface Spent extends Sum { name: string }
/** What one chat used in some time, with its subagents. */
export interface ChatSpend extends Sum {
  sessionId: string
  title: string
  cwd: string
  /** Its last answer in that time. */
  at: number
  models: Spent[]
  /** Those that used the most, and how many there were. */
  subs: Spent[]
  helpers: number
  /** All subagents together. */
  helped: Sum
}
export interface Spend extends Sum { chats: ChatSpend[]; models: Spent[] }

/** "less than 1 %", "12 %". */
export const shareText = (part: number, all: number): string => {
  const p = all > 0 ? (part / all) * 100 : 0
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`
}
export const usdText = (usd: number): string => (usd > 0 && usd < 0.01 ? '<$0.01' : usd >= 100 ? `$${Math.round(usd).toLocaleString('en-US')}` : `$${usd.toFixed(2)}`)
