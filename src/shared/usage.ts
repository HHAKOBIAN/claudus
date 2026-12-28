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
  at: number
  model: string
  modelId: string
  effort: string
  /** It was started with ultracode. */
  ultracode: boolean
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

/** Undefined when Claude Code gave no clear answer, for example because it is too old for this question. */
/** text: the same answer in words. Only that one says how early the sign-in can end. */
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

/** Reads the plan limits from what `claude -p /usage` prints. Accounts without a limit have no line for it. */
export function parseUsage(text: string): Limit[] {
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
      resets: m[4]?.replace(/\s*\([^)]*\)\s*$/, '')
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
    model: str(obj(s.model).display_name), modelId: str(obj(s.model).id), effort: str(obj(s.effort).level), ultracode: false,
    context: used === undefined ? undefined : { used, tokens: num(w.total_input_tokens) ?? 0, size: num(w.context_window_size) ?? 0 },
    cost: num(obj(s.cost).total_cost_usd) ?? 0,
    pr: num(pr.number) !== undefined && /^https?:\/\//.test(url)
      ? { number: num(pr.number)!, url, state: str(pr.review_state).replace('_', ' '), kind: pr.kind === 'mr' ? 'MR' : 'PR' }
      : undefined,
    version: str(s.version), limits
  }
}

/** The newest figure for each limit. A window that has started again is left out until it is measured. */
export function mergeLimits(asked: { at: number; limits: Limit[] }, stats: SessionStats[], now: number): Limit[] {
  const best = new Map<string, { at: number; limit: Limit }>()
  for (const { at, limits } of [asked, ...stats])
    for (const limit of limits) {
      if (limit.resetsAt && limit.resetsAt <= now) continue
      const old = best.get(limit.key)
      if (!old || at > old.at) best.set(limit.key, { at, limit: { ...limit, resets: limit.resets ?? old?.limit.resets } })
    }
  const order = (k: string): number => (k === 'session' ? 0 : k === 'week' ? 1 : 2)
  return [...best.values()].map((b) => b.limit).sort((a, b) => order(a.key) - order(b.key))
}

export function resetText(l: Limit, now: number): string {
  if (!l.resetsAt) return l.resets ? `Resets ${/^\d/.test(l.resets) ? 'at ' : ''}${l.resets}` : ''
  const min = Math.max(1, Math.round((l.resetsAt - now) / 60000))
  const wait = min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`
  return `Resets in ${wait}`
}
