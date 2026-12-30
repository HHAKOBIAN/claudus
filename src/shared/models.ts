/** A model of this account and what it can do, as Claude Code lists it. */
export interface Model {
  /** What `--model` and `/model` take: a short name such as "opus", or a full one. */
  value: string
  id: string
  /** With its version: "Opus 5.6". */
  name: string
  about: string
  /** An earlier version, which is shown apart. */
  older: boolean
  /** The levels it supports, lowest first. Empty when it has none. */
  efforts: string[]
  /** Its level when none is picked. Empty when that is not known. */
  effort: string
  ultracode: boolean
}
export interface Models {
  list: Model[]
  /** What a chat gets when nothing is picked, from the person's own Claude Code settings. planner: that is PLANNER. */
  usual: { id: string; effort: string; ultracode: boolean; planner?: boolean }
}

/** Claude Code's name for Opus in plan mode and Sonnet for the rest. It only lists this when it is set to it already. */
export const PLANNER = 'opusplan'

export const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
const NAMES: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }
export const levelName = (level: string): string => NAMES[level] ?? level
const ABOUT: Record<string, string> = {
  low: 'Quick answers and small changes.', medium: 'Everyday work with a clear goal.', high: 'For bugs and careful checks.',
  xhigh: 'Thinks deeper, costs more.', max: 'For the hardest problems. Slow.'
}
export const levelAbout = (level: string): string => ABOUT[level] ?? ''

/** Until Claude Code has answered, or when it is too old to: the short names, which always mean the newest version. */
export const FALLBACK: Models = {
  list: ['opus', 'fable', 'sonnet', 'haiku'].map((value) => ({
    value, id: '', name: value[0].toUpperCase() + value.slice(1), about: '', older: false, efforts: LEVELS, effort: '', ultracode: false
  })),
  usual: { id: '', effort: '', ultracode: false }
}

/** It becomes an argument and a line typed in a terminal, so nothing but the characters that names have. */
export const isModel = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][\w.:/@[\]-]{0,199}$/i.test(v)

/** The same model with a longer context has "[1m]" behind its name. */
const base = (id: string): string => id.replace(/\[[^\]]*\]$/, '')
export const byId = (all: Models, id: string): Model | undefined =>
  id ? all.list.find((m) => m.id === id && m.value !== PLANNER) ?? all.list.find((m) => base(m.id) === base(id) && m.value !== PLANNER) : undefined
/** No value means what the person's Claude Code is set to. */
export const byValue = (all: Models, value: string): Model | undefined =>
  value ? all.list.find((m) => m.value === value) ?? byId(all, value) : (all.usual.planner && all.list.find((m) => m.value === PLANNER)) || byId(all, all.usual.id)

export interface Family { name: string; about: string; versions: { version: string; model: Model }[] }
/** "Opus 5.6" and "Opus 5.5" are two versions of Opus. The newest comes first, as Claude Code lists them. */
export function families(all: Models): Family[] {
  const found = new Map<string, Family>()
  for (const model of [...all.list.filter((m) => !m.older), ...all.list.filter((m) => m.older)]) {
    const [, name, version] = /^(.*\S)\s+(\d.*)$/.exec(model.name) ?? [, model.name, '']
    const f = found.get(name!) ?? { name: name!, about: model.about, versions: [] }
    found.set(name!, f)
    f.versions.push({ version: version || model.name, model })
  }
  return [...found.values()]
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** What applies to a session: its model, level and ultracode, from the answer to `get_settings`. */
export function applied(answer: unknown): { id: string; effort: string; ultracode: boolean; canUltracode: boolean; planner: boolean } {
  const a = obj(obj(answer).applied)
  return { id: str(a.model), effort: str(a.effort), ultracode: a.ultracode === true, canUltracode: a.ultracodeAvailable === true, planner: obj(obj(answer).effective).model === PLANNER }
}

/** Reads the list from the answer to `initialize`. */
export function parseModels(answer: unknown, usual: ReturnType<typeof applied>): Models | undefined {
  const rows = obj(answer).models
  if (!Array.isArray(rows)) return undefined
  const all = rows.map(obj).filter((r) => isModel(r.value) && r.value !== PLANNER).map((r): Model => {
    const value = str(r.value)
    const id = str(r.resolvedModel) || value
    const about = str(r.description)
    const efforts = r.supportsEffort === true && Array.isArray(r.supportedEffortLevels) ? LEVELS.filter((l) => (r.supportedEffortLevels as unknown[]).includes(l)) : []
    return {
      // "Default (recommended)" is described as "Opus 5.6 · For complex work".
      value, id, name: (value === 'default' && about.split(' · ')[0]) || str(r.displayName) || value, about, older: r.overflow === true,
      efforts, effort: base(id) === base(usual.id) ? usual.effort : '', ultracode: usual.canUltracode && efforts.includes('xhigh')
    }
  })
  // "default" is one of the others most of the time.
  const list = all.filter((m) => m.value !== 'default' || !all.some((o) => o !== m && base(o.id) === base(m.id)))
  const [opus, sonnet] = ['opus', 'sonnet'].map((v) => list.find((m) => m.value === v))
  // Its levels are those of the model that does the work.
  if (opus && sonnet) list.push({ ...sonnet, value: PLANNER, name: 'Opus + Sonnet', about: 'Opus writes the plan, Sonnet does the work' })
  return list.length ? { list, usual: { id: usual.id, effort: usual.effort, ultracode: usual.ultracode, ...(usual.planner ? { planner: true } : {}) } } : undefined
}
