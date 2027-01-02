import { describe, expect, it } from 'vitest'
import { AWAY, EVERY, IDEAS, pass, show, started, suggest, USUAL, worked, type Clock } from '../src/shared/breaks'
import { cleanSettings } from '../src/shared/settings'

const MIN = 60_000
const at = (hour: number, minute = 0): Date => new Date(2027, 0, 5, hour, minute)
/** Works on for so many minutes, with a look at the clock each minute. */
function work(c: Clock, minutes: number, every = 50, idle = 0): { clock: Clock; news: string[] } {
  const news: string[] = []
  for (let i = 0; i < minutes; i++) {
    const r = pass(c, c.seen + MIN, idle, every, () => 'stretch')
    c = r.clock
    if (r.news) news.push(r.news)
  }
  return { clock: c, news }
}

describe('breaks', () => {
  it('suggests one after that long, and only once', () => {
    const before = work(started(0), 49)
    expect(before.news).toEqual([])
    const { clock, news } = work(before.clock, 30)
    expect(news).toEqual(['due'])
    expect(show(clock, 50).due?.title).toBe('Stand up and stretch')
    expect(clock.since).toBe(0)
  })
  it('is silent when it is turned off', () => expect(work(started(0), 300, 0).news).toEqual([]))
  it('takes five minutes away for a break', () => {
    const { clock } = work(started(0), 45)
    const back = pass(clock, clock.seen + MIN, AWAY, 50, () => 'stretch')
    expect(back.clock.since).toBe(46 * MIN)
    // A suggestion that is still open is answered with that.
    const due = work(started(0), 50).clock
    expect(due.due).toBe('stretch')
    expect(pass(due, due.seen + MIN, AWAY, 50, () => 'stretch').clock.due).toBe('')
  })
  it('takes the sleep of the computer for a break too', () => {
    const { clock } = work(started(0), 45)
    expect(pass(clock, clock.seen + 20 * MIN, 0, 50, () => 'stretch')).toEqual({ clock: started(65 * MIN), news: '' })
  })
  it('asks again later', () => {
    const c = { ...work(started(0), 50).clock, due: '', later: 60 * MIN }
    expect(work(c, 9).news).toEqual([])
    expect(work(c, 10).news).toEqual(['due'])
  })
  it('ends a break when its time is over, whether someone is there or not', () => {
    const on: Clock = { ...started(0), on: 'walk', until: 10 * MIN }
    expect(work(on, 9, 50, AWAY)).toMatchObject({ news: [], clock: { on: 'walk' } })
    expect(work(on, 10, 50, AWAY)).toMatchObject({ news: ['over'], clock: { on: '', since: 10 * MIN } })
    // Also one that was started without a reminder.
    expect(work(on, 10, 0).news).toEqual(['over'])
  })
  it('fits the time of the day', () => {
    expect(suggest(at(12, 30), {}).id).toBe('lunch')
    expect(suggest(at(12, 30), { lunch: at(12).getTime() }).id).toBe('stretch')
    expect(suggest(at(19), { lunch: at(12).getTime() }).id).toBe('dinner')
    expect(suggest(at(23), {}).id).toBe('late')
    expect(suggest(at(2), {}).id).toBe('late')
    expect(suggest(at(10), {}).hours).toBeUndefined()
  })
  it('goes through all of them before one comes again', () => {
    const before: Record<string, number> = {}
    const seen = Array.from({ length: 10 }, (_, i) => { const { id } = suggest(at(9, i), before); before[id] = at(9, i).getTime(); return id })
    expect(new Set(seen.slice(0, 5)).size).toBe(5)
    expect(seen.slice(5)).toEqual(seen.slice(0, 5))
  })
  it('has something else when one is turned down', () => {
    for (const i of IDEAS) expect(suggest(at(12, 30), {}, i.id).id).not.toBe(i.id)
  })
  it('says how long it was', () => {
    expect([worked(0, MIN), worked(0, 50 * MIN), worked(0, 120 * MIN), worked(0, 181 * MIN)]).toEqual(['1 minute', '50 minutes', '2 hours', '3 hours and 1 minute'])
  })
  it('keeps only times that can be chosen', () => {
    expect(EVERY).toContain(USUAL)
    expect([45, 0, 46, '45', undefined].map((breaks) => cleanSettings({ breaks }).breaks)).toEqual([45, 0, 0, 0, 0])
  })
})
