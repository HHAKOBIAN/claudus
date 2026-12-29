/** How far Claude is with the tasks of its own list. */

export interface Todo {
  text: string
  state: 'pending' | 'in_progress' | 'completed'
  /** What Claude has counted, such as 5 of 7 branches. */
  steps?: { done: number; total: number; unit: string }
  /** What it does right now, in a few words. */
  now?: string
  /** Time Claude worked on it, in ms, without the time it waited for the person. */
  ms?: number
  /** What it did since it took this task up. Only known while it is the only one. */
  uses?: number
}

const whole = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && /^\d{1,9}$/.test(v) ? Number(v) : v
  return typeof n === 'number' && n >= 0 && n < 1e9 ? Math.floor(n) : undefined
}
const words = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Claude attaches this to a task. Anything that can't be a count is left out, so a bar never shows what nobody said. */
export function stepsIn(meta: Record<string, unknown> = {}): Pick<Todo, 'steps' | 'now'> {
  const done = whole(meta.done)
  const total = whole(meta.total)
  const now = words(meta.now, 120)
  return {
    ...(done !== undefined && total ? { steps: { done: Math.min(done, total), total, unit: words(meta.unit, 24) } } : {}),
    ...(now ? { now } : {})
  }
}

/** From 0 to 1. Without a count there is nothing to show before the end. */
export const share = (t: Todo): number => (t.state === 'completed' ? 1 : t.steps ? t.steps.done / t.steps.total : 0)

const several = (n: number, one: string): string => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`
/** "5 of 7 branches", or how much Claude did when it can't say how much there is. */
export function countText(t: Todo): string {
  if (t.steps) return `${t.steps.done.toLocaleString('en')} of ${t.steps.total.toLocaleString('en')} ${t.steps.unit || 'steps'}`
  return t.uses ? `${several(t.uses, 'step')} so far` : ''
}

/** Work between two signs of life, in ms. Nothing Claude does is silent for that long, so the computer was asleep or the chat was closed. */
export const worked = (from: number, to: number): number => (to > from && to - from < 2 * 3600000 ? to - from : 0)

export function timeText(ms: number): string {
  const min = Math.floor(ms / 60000)
  if (min < 1) return 'under 1 min'
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
}
