import { powerMonitor } from 'electron'
import { ideaOf, LATER, pass, show, started, suggest, worked, type Before, type Breaks, type Clock } from '../shared/breaks'
import * as settings from './settings'
import { inUserData, readJson, writeJson } from './store'

/** One clock for all windows. It only asks the system how long ago the last key was pressed, and keeps nothing of it. */
let clock: Clock = started(Date.now())
let timer: NodeJS.Timeout | undefined
let tell: (b: Breaks) => void = () => {}
let notice: (title: string, body: string) => void = () => {}

const file = (): string => inUserData('breaks.json')
let before: Before | undefined
function next(not = ''): string {
  if (!before) {
    const kept = readJson(file())
    before = Object.fromEntries(Object.entries(kept && typeof kept === 'object' ? kept : {}).filter(([id, at]) => ideaOf(id) && typeof at === 'number')) as Before
  }
  const idea = suggest(new Date(), before, not)
  before[idea.id] = Date.now()
  try { writeJson(file(), before) } catch { /* Then the same one may come again. */ }
  return idea.id
}

export const now = (): Breaks => show(clock, settings.get().breaks)
function look(): void {
  const was = clock
  const { news, clock: is } = pass(was, Date.now(), powerMonitor.getSystemIdleTime() * 1000, settings.get().breaks, next)
  clock = is
  const { due } = now()
  if (news === 'due' && due) notice(`Time for a break: ${due.title.toLowerCase()}`, `${worked(clock.since, Date.now())} at the screen. ${due.text}`)
  if (news === 'over') notice('Your break is over', 'Take your time. The next one is suggested once you have worked for a while.')
  if (is.since !== was.since || is.due !== was.due || is.on !== was.on) changed()
}
function changed(): void {
  clearInterval(timer)
  // Without a reminder or a break there is nothing to look at.
  if (settings.get().breaks || clock.on) timer = setInterval(look, clock.on ? 5000 : 20_000)
  tell(now())
}
const set = (c: Partial<Clock>): void => { clock = { ...clock, seen: Date.now(), ...c }; changed() }

/** Starts one now, the suggested one if none is named. */
export function take(id: string): void {
  const idea = ideaOf(id) ?? ideaOf(clock.due) ?? ideaOf(next())!
  set({ on: idea.id, until: Date.now() + idea.minutes * 60_000, due: '', later: 0 })
}
/** Back at work, or the suggestion is not wanted this time. */
export const end = (): void => set(started(Date.now()))
export const later = (): void => set({ due: '', later: Date.now() + LATER * 60_000 })
export const other = (): void => { if (clock.due) set({ due: next(clock.due) }) }
/** The setting is another one, so the time starts now. */
export const restart = (): void => set(clock.on ? {} : started(Date.now()))

export function start(onChange: (b: Breaks) => void, notify: (title: string, body: string) => void): void {
  tell = onChange
  notice = notify
  for (const e of ['resume', 'unlock-screen'] as const) powerMonitor.on(e as 'resume', () => timer && look())
  changed()
}
export const stop = (): void => clearInterval(timer)
