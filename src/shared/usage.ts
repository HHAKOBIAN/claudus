/** Who is signed in to Claude Code, from `claude auth status`. */
export interface Account {
  signedIn: boolean
  /** claude.ai, api_key, third_party… */
  method: string
  provider: string
  email: string
  org: string
  plan: string
  /** When the sign-in ends: some time from one to the other. */
  ends?: { from: number; to: number }
}

export interface Limit {
  key: 'session' | 'week' | string
  label: string
  used: number
  /** When it starts again, in words or as a time in ms. */
  resets?: string
  resetsAt?: number
}

/** What Claude Code reports to a status line. Any field can be missing. */
export interface SessionStats {
  sessionId: string
  account?: string
  at: number
  model: string
  modelId: string
  effort: string
  /** It was started with ultracode, or with the choice that has Opus for plans and Sonnet for the rest. */
  ultracode: boolean
  planner: boolean
  context?: { used: number; tokens: number; size: number }
  cost: number
  pr?: { number: number; url: string; state: string; kind: 'PR' | 'MR' }
  version: string
  limits: Limit[]
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/**
 * Undefined when Claude Code gave no clear answer, for example because it is too old for this question.
 * text: the same answer in words. Only that one says how early the sign-in can end.
 */
export function parseAccount(json: string, text = ''): Account | undefined {
  let a: Obj
  try {
    a = obj(JSON.parse(json))
  } catch {
    return undefined
  }
  if (typeof a.loggedIn !== 'boolean') return undefined
  const to = Date.parse(str(a.loginExpiresAt))
  const from = Date.parse(/^Sign-in ends: between (\d{4}-\d\d-\d\d) and /m.exec(text)?.[1] ?? '')
  return {
    signedIn: a.loggedIn, method: str(a.authMethod), provider: str(a.apiProvider),
    email: str(a.email), org: str(a.orgName), plan: str(a.subscriptionType),
    ...(a.loggedIn && to ? { ends: { from: from < to ? from : to, to } } : {})
  }
}

const DAY = 86400000
/** "January 4 – 7", how long that is from now, and whether it is time to do something. */
export function endsText({ from, to }: NonNullable<Account['ends']>, now: number, locale?: string): { when: string; left: string; soon: boolean } {
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' })
  const days = Math.floor((from - now) / DAY)
  return {
    when: to - from < DAY ? date.format(to) : date.formatRange(from, to),
    left: days < 1 ? 'It can end at any moment.' : `${days === 1 ? '1 day' : `${days} days`} left at least.`,
    soon: days < 3
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Jan 2, 2027 at 6pm (Europe/Paris)", or only "6:30pm (Europe/Paris)" for the next time it is that late. */
export function resetTime(text: string, now: number): number | undefined {
  const m = /^(?:([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))? at )?(\d{1,2})(?::(\d\d))?\s?([ap])m(?: \(([\w/+-]+)\))?$/i.exec(text.trim())
  if (!m) return undefined
  try {
    const clock = new Intl.DateTimeFormat('en-US', { timeZone: m[7], hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    /** What a clock on the wall there shows, as if it were in UTC. */
    const wall = (t: number): number => {
      const p = Object.fromEntries(clock.formatToParts(t).map((x) => [x.type, Number(x.value)]))
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
    }
    const today = new Date(wall(now))
    const month = m[1] ? MONTHS.indexOf(m[1]) : today.getUTCMonth()
    if (month < 0) return undefined
    const at = (year: number, day: number): number => {
      const t = Date.UTC(year, month, day, (Number(m[4]) % 12) + (m[6].toLowerCase() === 'p' ? 12 : 0), Number(m[5] ?? 0))
      return t - (wall(t) - t)
    }
    const year = Number(m[3] ?? today.getUTCFullYear())
    const day = Number(m[2] ?? today.getUTCDate())
    const time = at(year, day)
    // Without a year, a day in January that is read in December is in the next one.
    return time > now - 60000 || m[3] ? time : m[1] ? at(year + 1, day) : at(year, day + 1)
  } catch {
    return undefined
  }
}

/** Reads the plan limits from what `claude -p /usage` prints. Accounts without a limit have no line for it. */
export function parseUsage(text: string, now: number): Limit[] {
  const out: Limit[] = []
  for (const line of text.split('\n')) {
    const m = /^\s*Current (session|week(?: \(([^)]+)\))?): (\d+(?:\.\d+)?)% used(?:.*?\bresets (.+))?$/i.exec(line)
    if (!m) continue
    const model = m[2] && !/^all models$/i.test(m[2]) ? m[2] : ''
    const session = /^session/i.test(m[1])
    out.push({
      key: session ? 'session' : model ? `week-${model}` : 'week',
      label: session ? '5 hours' : model ? `Week, ${model}` : 'Week',
      used: Number(m[3]),
      resets: m[4]?.replace(/\s*\([^)]*\)\s*$/, ''),
      resetsAt: m[4] ? resetTime(m[4], now) : undefined
    })
  }
  return out
}

export function parseStats(json: string, at: number): SessionStats | undefined {
  let s: Obj
  try {
    s = obj(JSON.parse(json))
  } catch {
    return undefined
  }
  if (!str(s.session_id)) return undefined
  const w = obj(s.context_window)
  const used = num(w.used_percentage)
  const limits: Limit[] = []
  for (const [field, key, label] of [['five_hour', 'session', '5 hours'], ['seven_day', 'week', 'Week'], ['spend_limit', 'spend', 'Spend limit']]) {
    const l = obj(obj(s.rate_limits)[field])
    const percent = num(l.used_percentage)
    const resets = num(l.resets_at)
    if (percent !== undefined) limits.push({ key, label, used: percent, resetsAt: resets && resets * 1000 })
  }
  const pr = obj(s.pr)
  const url = str(pr.url)
  return {
    sessionId: str(s.session_id), at,
    model: str(obj(s.model).display_name), modelId: str(obj(s.model).id), effort: str(obj(s.effort).level), ultracode: false, planner: false,
    context: used === undefined ? undefined : { used, tokens: num(w.total_input_tokens) ?? 0, size: num(w.context_window_size) ?? 0 },
    cost: num(obj(s.cost).total_cost_usd) ?? 0,
    pr: num(pr.number) !== undefined && /^https?:\/\//.test(url)
      ? { number: num(pr.number)!, url, state: str(pr.review_state).replace('_', ' '), kind: pr.kind === 'mr' ? 'MR' : 'PR' }
      : undefined,
    version: str(s.version), limits
  }
}

const NEW_WINDOW = 30 * 60000
/**
 * The best figure for each limit. What Claude Code answers when it is asked is what it shows itself. Its status line
 * rounds down and can be up to a point lower, also right after an answer, and an agent that waits repeats an old one.
 * Within one window the use only grows, so a status line only counts when it is newer and higher.
 */
export function mergeLimits(asked: { at: number; limits: Limit[] }, stats: SessionStats[], now: number): Limit[] {
  const best = new Map<string, Limit>()
  const over = (l: Limit): boolean => !!l.resetsAt && l.resetsAt <= now
  for (const l of asked.limits) if (!over(l)) best.set(l.key, l)
  const known = new Set(best.keys())
  for (const { at, limits } of stats)
    for (const l of limits) {
      if (over(l)) continue
      const old = best.get(l.key)
      const moved = old?.resetsAt && l.resetsAt ? l.resetsAt - old.resetsAt : 0
      if (!old || moved > NEW_WINDOW) best.set(l.key, l)
      else if (moved > -NEW_WINDOW) {
        const higher = l.used > old.used && (at > asked.at || !known.has(l.key))
        best.set(l.key, { ...old, used: higher ? l.used : old.used, resetsAt: old.resetsAt ?? l.resetsAt })
      }
    }
  const order = (k: string): number => (k === 'session' ? 0 : k === 'week' ? 1 : 2)
  return [...best.values()].sort((a, b) => order(a.key) - order(b.key))
}

/**
 * How many tokens fit before Claude Code summarizes the older messages. Its percentage counts up to there, and on a
 * model that can hold a million tokens that is about 400k. It doesn't say the number, so it is worked out from the two.
 */
export function contextLimit({ used, tokens, size }: NonNullable<SessionStats['context']>): number | undefined {
  if (used <= 0 || !tokens) return undefined
  const from = tokens / ((used + 0.5) / 100)
  const to = tokens / ((used - 0.5) / 100)
  if (size >= from && size <= to) return size
  for (const step of [100_000, 50_000, 10_000]) {
    const near = Math.round(tokens / (used / 100) / step) * step
    if (near >= from && near <= to) return near
  }
  return Math.round(tokens / (used / 100) / 1000) * 1000
}

export function resetText(l: Limit, now: number): string {
  if (!l.resetsAt) return l.resets ? `Resets ${/^\d/.test(l.resets) ? 'at ' : ''}${l.resets}` : ''
  const min = Math.max(1, Math.round((l.resetsAt - now) / 60000))
  const wait = min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`
  return `Resets in ${wait}`
}
