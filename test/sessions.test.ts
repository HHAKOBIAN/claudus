import { expect, it, vi } from 'vitest'

/** What Claude Code answers, in the order it was asked. Each answer waits until the test gives it. */
const asked: ((ids: string[]) => void)[] = []
vi.mock('electron', () => ({ app: { getPath: () => '/nowhere' } }))
vi.mock('../src/main/claude', () => ({ configDir: async () => '/nowhere', ownDir: () => '/own', projectsDir: async () => '/nowhere' }))
vi.mock('../src/main/env', () => ({
  claudePath: async () => 'claude', shellEnv: async () => ({}),
  run: () => new Promise((done) => asked.push((ids) => done({ stdout: JSON.stringify(ids.map((id) => ({ id, sessionId: id, cwd: '/r', kind: 'background', startedAt: 1, state: 'done' }))) })))
}))
import { watch } from '../src/main/sessions'

const until = (n: number): Promise<void> => vi.waitFor(() => expect(asked).toHaveLength(n))

it('never answers a refresh with a list that was asked for earlier', async () => {
  const w = watch(() => true, { onUpdate: () => {}, onNeeds: () => {}, onOver: () => {} })
  await until(1)
  // An agent starts while the first list is on its way. Two callers want to see it, and one question is enough.
  const both = [w.refresh(), w.refresh()]
  asked[0](['old'])
  await until(2)
  asked[1](['old', 'new'])
  for (const u of await Promise.all(both)) expect(u.sessions.map((s) => s.id)).toEqual(['old', 'new'])
  expect(asked).toHaveLength(2)
  w.stop()
})
