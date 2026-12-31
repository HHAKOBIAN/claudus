import { expect, it, vi } from 'vitest'
import type { Session, Unread } from '../src/shared/types'

/** What Claude Code says about its agents, and what stands at the end of their conversations. */
let list: Partial<Session>[] = []
const ends = new Map<string, { how: 'answered' | 'failed' | 'stopped'; text: string }>()
let file: { marks?: Record<string, Unread>; busy?: string[] } | undefined
vi.mock('electron', () => ({ app: { getPath: () => '/nowhere' } }))
vi.mock('../src/main/claude', () => ({ configDir: async () => '/nowhere', ownDir: () => '/own', projectsDir: async () => '/nowhere' }))
vi.mock('../src/main/env', () => ({ claudePath: async () => 'claude', shellEnv: async () => ({}), run: async () => ({ stdout: JSON.stringify(list) }) }))
vi.mock('../src/main/store', () => ({ inUserData: () => 'unread.json', readJson: () => file, writeJson: (_: string, v: typeof file) => void (file = JSON.parse(JSON.stringify(v))) }))
vi.mock('../src/main/live', () => ({ keepOnly: () => {}, doing: async () => undefined, outcome: async (s: Session) => ({ ...(ends.get(s.id!) ?? { how: 'answered', text: 'Done.' }) }) }))
let subs: string[] = []
vi.mock('../src/main/subagents', () => ({ list: async (s: Session) => (subs.includes(s.id!) ? [{ id: 'x', parent: '', name: 'x', type: '', model: '', working: true, at: 0 }] : []) }))

const agent = (id: string, state: Session['state'], status?: Session['status'], more: Partial<Session> = {}): Partial<Session> => ({ id, sessionId: id, cwd: '/r', kind: 'background', startedAt: 1, state, status, ...more })
async function start() {
  vi.resetModules()
  const { watch } = await import('../src/main/sessions')
  const unread = await import('../src/main/unread')
  const said: string[] = []
  const w = watch(() => true, { onUpdate: () => {}, onNeeds: (s) => void said.push(`${s.id} needs you`), onOver: (s, o, long) => void said.push(`${s.id} ${o.how}${long ? ' after long' : ''}: ${o.text}`) })
  await w.refresh()
  return {
    said, unread, stop: w.stop,
    /** The next look at the list. Gives what is marked as unread then. */
    look: async (...now: Partial<Session>[]) => { list = now; return (await w.refresh()).sessions.filter((s) => s.unread).map((s) => s.id) }
  }
}
const busy = (id: string): Partial<Session> => agent(id, 'working', 'busy')
const done = (id: string): Partial<Session> => agent(id, 'done', 'idle')

it('says when an agent has finished, and marks its answer until someone reads it', async () => {
  list = [busy('a'), done('b')]
  file = undefined
  const w = await start()
  expect(await w.look(done('a'), done('b'))).toEqual(['a'])
  // It was at work before the first look, so nobody knows since when.
  expect(w.said).toEqual(['a answered after long: Done.'])
  expect(await w.look(done('a'), done('b'))).toEqual(['a'])
  expect(w.unread.read('a')).toBe(true)
  expect(w.unread.read('a')).toBe(false)
  expect(await w.look(done('a'), done('b'))).toEqual([])
  // A short turn, which nobody goes away for.
  await w.look(done('a'), busy('b'))
  expect(await w.look(done('a'), done('b'))).toEqual(['b'])
  expect(w.said.at(-1)).toBe('b answered: Done.')
  // It goes on, so there will be another answer.
  expect(await w.look(done('a'), busy('b'))).toEqual([])
  w.stop()
})
it('waits for subagents and for the next round of a loop', async () => {
  list = [busy('a')]
  file = undefined
  const w = await start()
  subs = ['a']
  expect(await w.look(done('a'))).toEqual([])
  subs = []
  expect(await w.look(agent('a', 'working', 'idle'))).toEqual([])
  expect(w.said).toEqual([])
  expect(await w.look(done('a'))).toEqual(['a'])
  w.stop()
})
it('says when one failed, and nothing when the person stopped it', async () => {
  list = [busy('a'), busy('b'), busy('c'), busy('d'), { ...busy('e'), kind: 'interactive' }]
  file = undefined
  ends.set('a', { how: 'answered', text: 'Half of it' }).set('b', { how: 'stopped', text: '' }).set('d', { how: 'failed', text: 'API Error: 529' })
  const w = await start()
  const marked = await w.look(agent('a', 'failed'), done('b'), agent('c', 'stopped'), done('d'), { ...agent('e', undefined, 'idle'), kind: 'interactive' })
  expect(marked).toEqual(['a', 'd'])
  expect(w.said).toEqual(['a failed after long: ', 'd failed after long: API Error: 529'])
  ends.clear()
  // A question is something else, and it is asked only once.
  await w.look(agent('a', 'blocked', 'waiting'))
  await w.look(agent('a', 'blocked', 'waiting'))
  expect(w.said.slice(2)).toEqual(['a needs you'])
  w.stop()
})
it('finds what was finished while Claudus was closed', async () => {
  list = [busy('a'), busy('b')]
  file = undefined
  const w = await start()
  await w.look(busy('a'), done('b'))
  w.stop()
  expect(file).toMatchObject({ busy: ['a'], marks: { b: { text: 'Done.' } } })
  list = [done('a'), done('b'), done('c')]
  const again = await start()
  expect(again.said).toEqual(['a answered after long: Done.'])
  expect(await again.look(...list)).toEqual(['a', 'b'])
  // An account that did not answer in time must not cost its marks. An agent that stays away has no answer any more.
  expect(await again.look(done('c'))).toEqual([])
  expect(await again.look(...list, done('a'))).toEqual(['a'])
  again.stop()
  file!.marks!.a.at = 1
  list = [done('c')]
  const last = await start()
  expect(Object.keys(file!.marks!)).toEqual(['b'])
  last.stop()
})
