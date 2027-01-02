/** When to take a break, and what for. Nothing here knows more than how long ago the last key was pressed. */

/** Minutes of work until a break is suggested. 0: never. */
export const EVERY = [0, 25, 45, 50, 60, 90]
/** Health authorities say 5 to 10 minutes after 50 to 60 minutes at a screen. */
export const USUAL = 50
/** Who was away for this long had a break. */
export const AWAY = 5 * 60_000
/** "Later" means in this many minutes. */
export const LATER = 10

/** does: what the person in the little office does meanwhile. */
export type Doing = 'coffee' | 'stretch' | 'walk' | 'eyes' | 'squats' | 'eat' | 'rest'
export interface Idea {
  id: string
  title: string
  text: string
  minutes: number
  does: Doing
  /** From this hour to that one, and then before the others. Without it, at any time of the day. */
  hours?: readonly [from: number, to: number]
}
export const IDEAS: readonly Idea[] = [
  { id: 'stretch', title: 'Stand up and stretch', text: 'Reach up, roll your shoulders, and loosen your neck and wrists.', minutes: 5, does: 'stretch' },
  { id: 'drink', title: 'Get something to drink', text: 'A glass of water, a tea or a coffee, away from the screen.', minutes: 5, does: 'coffee' },
  { id: 'walk', title: 'Go for a short walk', text: 'Once around the block, or up and down the stairs.', minutes: 10, does: 'walk' },
  { id: 'eyes', title: 'Look into the distance', text: 'Look out of a window for a while, so that your eyes can rest.', minutes: 5, does: 'eyes' },
  { id: 'move', title: 'Move a little', text: 'Ten squats, or anything else that gets you going.', minutes: 5, does: 'squats' },
  { id: 'lunch', title: 'Have lunch', text: 'It tastes better away from the screen. Your agents go on meanwhile.', minutes: 30, does: 'eat', hours: [11.75, 14] },
  { id: 'dinner', title: 'Have dinner', text: 'Your agents go on meanwhile, and their answers will wait.', minutes: 30, does: 'eat', hours: [18.5, 21] },
  { id: 'late', title: 'Call it a day', text: 'It is late. Your chats will still be here tomorrow.', minutes: 10, does: 'rest', hours: [22.5, 4] }
]
export const ideaOf = (id: string): Idea | undefined => IDEAS.find((i) => i.id === id)

/** What was suggested before, by id, and when. */
export type Before = Record<string, number>
const fits = (i: Idea, at: Date): boolean => {
  if (!i.hours) return true
  const hour = at.getHours() + at.getMinutes() / 60, [from, to] = i.hours
  return from < to ? hour >= from && hour < to : hour >= from || hour < to
}
/** What is worth doing now: a meal once at its time, else what was suggested the longest time ago. not: the one that was just turned down. */
export function suggest(at: Date, before: Before, not = ''): Idea {
  const all = IDEAS.filter((i) => i.id !== not && fits(i, at))
  const meal = all.find((i) => i.hours && at.getTime() - (before[i.id] ?? 0) > 4 * 3_600_000)
  return meal ?? all.filter((i) => !i.hours).reduce((a, b) => ((before[b.id] ?? 0) < (before[a.id] ?? 0) ? b : a))
}

export interface Clock {
  /** At work since. */
  since: number
  /** When this was last looked at. */
  seen: number
  /** No suggestion before this. */
  later: number
  /** The break that is suggested now. */
  due: string
  /** The one that is going on, and when it ends. */
  on: string
  until: number
}
export const started = (now: number): Clock => ({ since: now, seen: now, later: 0, due: '', on: '', until: 0 })

/** Looks at the clock again. idle: milliseconds since the last key or movement. every: minutes, 0 for never. */
export function pass(c: Clock, now: number, idle: number, every: number, next: () => string): { clock: Clock; news: '' | 'due' | 'over' } {
  // A computer that slept doesn't look at the clock.
  const away = Math.max(idle, now - c.seen) >= AWAY
  if (c.on) {
    if (now < c.until) return { clock: { ...c, seen: now }, news: '' }
    return { clock: started(now), news: 'over' }
  }
  if (away || !every) return { clock: started(now), news: '' }
  const clock = { ...c, seen: now }
  if (c.due || now < c.later || now - c.since < every * 60_000) return { clock, news: '' }
  return { clock: { ...clock, due: next() }, news: 'due' }
}

/** What the windows and the little office know about it. */
export interface Breaks {
  every: number
  since: number
  due: Idea | null
  on: Idea | null
  until: number
}
export const show = (c: Clock, every: number): Breaks => ({ every, since: c.since, due: ideaOf(c.due) ?? null, on: ideaOf(c.on) ?? null, until: c.until })
export const worked = (since: number, now: number): string => {
  const m = Math.max(1, Math.round((now - since) / 60_000)), h = Math.floor(m / 60)
  return m < 100 ? `${m} minute${m === 1 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}${m % 60 ? ` and ${m % 60} minute${m % 60 === 1 ? '' : 's'}` : ''}`
}
