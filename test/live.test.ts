import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'
import type { Session } from '../src/shared/types'

const dir = mkdtempSync(join(tmpdir(), 'live-'))
const file = join(dir, 'chat.jsonl')
vi.mock('../src/main/transcript', () => ({ locate: async () => file }))
afterAll(() => rmSync(dir, { recursive: true }))

let n = 0
const line = (type: string, content: unknown): string => {
  n++
  return JSON.stringify({ type, uuid: `u${n}`, parentUuid: n > 1 ? `u${n - 1}` : null, timestamp: '2026-12-31T10:00:00Z', message: { role: type, content } }) + '\n'
}
const agent = { id: 'aaaa1111', sessionId: 'aaaa1111-0000', cwd: '/r', kind: 'background', startedAt: 1, state: 'working', status: 'busy' } as Session

it('says what an agent does, and waits for an answer that is written late', async () => {
  const live = await import('../src/main/live')
  writeFileSync(file, line('user', 'Check the build') + line('assistant', [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm run build', description: 'Build it' } }]))
  expect(await live.doing(agent, false)).toEqual({ text: 'Build it' })
  expect(await live.doing({ ...agent, waitingFor: 'permission prompt' }, true)).toEqual({ text: 'Run: npm run build' })
  expect(await live.doing({ ...agent, waitingFor: 'dialog open' }, true)).toBeUndefined()
  appendFileSync(file, line('user', [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }]))
  const done = { ...agent, state: 'done', status: 'idle' } as Session
  setTimeout(() => appendFileSync(file, line('assistant', [{ type: 'text', text: 'The build **works**.' }])), 600)
  expect(await live.outcome(done)).toEqual({ text: 'The build works.', how: 'answered' })
})
it('does not wait for ever for an answer that never comes', async () => {
  const live = await import('../src/main/live')
  appendFileSync(file, line('user', 'And now?'))
  expect(await live.outcome(agent)).toEqual({ text: '', how: 'answered' })
})
