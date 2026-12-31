import { keyOf } from '../shared/sessions'
import type { Session, Unread } from '../shared/types'
import { inUserData, readJson, writeJson } from './store'

/** Answers that nobody has looked at yet, and the agents that were at work when the list was last seen. */
const file = (): string => inUserData('unread.json')
let marks = new Map<string, Unread>()
let busy: string[] = []
let loaded = false

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
function load(): void {
  if (loaded) return
  loaded = true
  const saved = obj(readJson(file()))
  marks = new Map(Object.entries(obj(saved.marks)).flatMap(([key, v]) => {
    const { at, text, failed } = obj(v)
    return typeof at === 'number' && typeof text === 'string' ? [[key, { at, text, ...(failed === true ? { failed } : {}) }] as [string, Unread]] : []
  }))
  busy = Array.isArray(saved.busy) ? saved.busy.filter((k): k is string => typeof k === 'string') : []
}
function save(): void {
  try {
    writeJson(file(), { marks: Object.fromEntries(marks), busy })
  } catch { /* A full disk must not stop the list of agents. The marks are kept until Claudus closes. */ }
}

/** Who worked when Claudus was closed. What they finished since then is new too. */
export function wasBusy(): string[] {
  load()
  return busy
}
export function add(key: string, mark: Unread): void {
  load()
  marks.set(key, mark)
  save()
}
/** True when there was something to take away. */
export function read(key: string): boolean {
  load()
  if (!marks.delete(key)) return false
  save()
  return true
}
const DAY = 86400000
/** Puts the marks on the list. One that goes on has nothing left to read. One that is missing may only be late to answer. */
export function apply(sessions: Session[], working: readonly string[], isOver: (s: Session) => boolean): void {
  load()
  const all = new Map(sessions.map((s) => [keyOf(s), s]))
  let changed = working.join() !== busy.join()
  busy = [...working]
  for (const [key, mark] of marks) {
    const s = all.get(key)
    if (s && isOver(s)) s.unread = mark
    else if (s || Date.now() - mark.at > DAY) changed = marks.delete(key) || changed
  }
  if (changed) save()
}
