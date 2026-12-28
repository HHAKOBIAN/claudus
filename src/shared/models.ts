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
  /** What a chat gets when nothing is picked, from the person's own Claude Code settings. */
  usual: { id: string; effort: string; ultracode: boolean }
}

export const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
const NAMES: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }
export const levelName = (level: string): string => NAMES[level] ?? level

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
  id ? all.list.find((m) => m.id === id) ?? all.list.find((m) => base(m.id) === base(id)) : undefined
/** No value means what the person's Claude Code is set to. */
export const byValue = (all: Models, value: string): Model | undefined =>
  value ? all.list.find((m) => m.value === value) ?? byId(all, value) : byId(all, all.usual.id)

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** What applies to a session: its model, level and ultracode, from the answer to `get_settings`. */
export function applied(answer: unknown): { id: string; effort: string; ultracode: boolean; canUltracode: boolean } {
  const a = obj(obj(answer).applied)
  return { id: str(a.model), effort: str(a.effort), ultracode: a.ultracode === true, canUltracode: a.ultracodeAvailable === true }
}

/** Reads the list from the answer to `initialize`. */
export function parseModels(answer: unknown, usual: ReturnType<typeof applied>): Models | undefined {
  const rows = obj(answer).models
  if (!Array.isArray(rows)) return undefined
  const all = rows.map(obj).filter((r) => isModel(r.value)).map((r): Model => {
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
  return list.length ? { list, usual: { id: usual.id, effort: usual.effort, ultracode: usual.ultracode } } : undefined
}
