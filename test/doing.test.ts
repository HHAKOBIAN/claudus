import { describe, expect, it } from 'vitest'
import { buildChat } from '../src/shared/chat'
import { bare, doingIn, outcomeOf, slim, waitingStep, type Doing, type Outcome } from '../src/shared/doing'
import { matchesIn, needleOf, textsOf, timesIn } from '../src/shared/find'
import { groupOf, needText, statusText } from '../src/shared/sessions'
import type { Session, Subagent } from '../src/shared/types'

/** Lines of a conversation, as Claude Code writes them. */
let n = 0
let last: string | null = null
const line = (type: string, content: unknown, more: object = {}): Record<string, unknown> => {
  const uuid = `u${++n}`
  const e = { type, uuid, parentUuid: last, timestamp: new Date(1_700_000_000_000 + n * 1000).toISOString(), message: { role: type, content }, ...more }
  last = uuid
  return e
}
const person = (text: string): Record<string, unknown> => { last = null; return line('user', text) }
const says = (text: string, more = {}): Record<string, unknown> => line('assistant', [{ type: 'text', text }], more)
const uses = (id: string, name: string, input: object, result?: unknown): Record<string, unknown>[] => [
  line('assistant', [{ type: 'tool_use', id, name, input }]),
  ...(result === undefined ? [] : [line('user', [{ type: 'tool_result', tool_use_id: id, content: result }])])
]
/** Through the same way as in the app, where only a part of each line is kept. */
const chat = (...all: Record<string, unknown>[]): ReturnType<typeof buildChat> => buildChat(all.map(slim))
const doing = (waits: boolean, ...all: Record<string, unknown>[]): Doing | undefined => doingIn(chat(...all), waits)
const over = (...all: Record<string, unknown>[]): Outcome => outcomeOf(chat(...all))

describe('what an agent does', () => {
  it('says the task it is at, with what Claude counted', () => {
    const tasks = [
      ...uses('a', 'TaskCreate', { subject: 'Read the code', metadata: { total: 3 } }, 'Task #1 created'),
      ...uses('b', 'TaskCreate', { subject: 'Test other currencies', metadata: { done: 0, total: 8 } }, 'Task #2 created'),
      ...uses('c', 'TaskUpdate', { taskId: '1', status: 'completed' }, 'ok'),
      ...uses('d', 'TaskUpdate', { taskId: '2', status: 'in_progress', metadata: { done: 5 } }, 'ok')
    ]
    expect(doing(false, person('Go'), ...tasks)).toEqual({ text: 'Test other currencies', done: 5, total: 8 })
    expect(doing(false, person('Go'), ...uses('t', 'TodoWrite', { todos: [{ content: 'Write it', status: 'in_progress' }] }, 'ok'))).toEqual({ text: 'Write it' })
  })
  it('says the last step when there are no tasks, and nothing of the turn before', () => {
    expect(doing(false, person('Go'), ...uses('a', 'Edit', { file_path: '/r/src/price.ts' }, 'ok'))).toEqual({ text: 'Edited price.ts' })
    expect(doing(false, person('Go'), ...uses('a', 'Edit', { file_path: '/r/src/price.ts' }))).toEqual({ text: 'Edit price.ts' })
    expect(doing(false, person('Go'), ...uses('a', 'Bash', { command: 'npm test', description: 'Run the tests' }))).toEqual({ text: 'Run the tests' })
    const before = [person('Go'), ...uses('a', 'Read', { file_path: '/r/a.ts' }, 'ok'), says('Done.')]
    expect(doing(false, ...before, line('user', 'And now the rest'))).toBeUndefined()
  })
  it('says what waits for a yes, or what is asked', () => {
    expect(doing(true, person('Go'), ...uses('a', 'Bash', { command: 'rm -rf dist\nls', description: 'Clean up' }))).toEqual({ text: 'Run: rm -rf dist' })
    expect(doing(true, person('Go'), ...uses('a', 'Write', { file_path: '/r/new.ts', content: 'x' }))).toEqual({ text: 'Write new.ts' })
    expect(doing(true, person('Go'), ...uses('q', 'AskUserQuestion', { questions: [{ question: 'Which  currency?', header: 'Currency', options: [{ label: 'EUR' }, { label: 'USD' }] }] }))).toEqual({ text: 'Which currency?' })
    // Two at once: nobody can tell which of them it is.
    expect(doing(true, person('Go'), ...uses('a', 'Read', { file_path: '/r/a.ts' }), ...uses('b', 'Read', { file_path: '/r/b.ts' }))).toBeUndefined()
    expect(doing(true, person('Go'), says('I found two ways.\n\n**Should I take the first one?**'))).toEqual({ text: 'Should I take the first one?' })
    expect(doing(true, person('Go'), says('I found two ways.'))).toBeUndefined()
  })
  it('finds the one step that waits', () => {
    const { items } = chat(person('Go'), ...uses('a', 'Read', { file_path: '/r/a.ts' }, 'ok'), ...uses('b', 'Bash', { command: 'ls' }))
    expect(waitingStep(items)?.target).toBe('ls')
  })
})

describe('how a turn ended', () => {
  it('gives the first line that says something', () => {
    expect(over(person('Go'), says('---\n\n## Done: `price.ts` takes a **currency**\n\nMore'))).toEqual({ how: 'answered', text: 'Done: price.ts takes a currency' })
    expect(over(person('Go'), says('```ts\nconst a = 1\n```\n| a | b |\n|---|---|\n- [x] See [the docs](https://example.com/x)'))).toEqual({ how: 'answered', text: 'See the docs' })
    expect(over(person('Go'), says('Working on it'), ...uses('a', 'Read', { file_path: '/r/a.ts' }, 'ok'))).toMatchObject({ text: 'Working on it' })
  })
  it('tells an error and a stop from an answer', () => {
    expect(over(person('Go'), says('API Error: 529 Overloaded', { isApiErrorMessage: true }))).toEqual({ how: 'failed', text: 'API Error: 529 Overloaded' })
    expect(over(person('Go'), says('First'), line('user', '[Request interrupted by user]'))).toEqual({ how: 'stopped', text: '' })
    expect(over(person('Go'))).toEqual({ how: 'answered', text: '' })
  })
  it('leaves names with underscores and stars alone', () => {
    expect(bare('Set MAX_FILE_SIZE and *run* 2 * 3 * 4')).toBe('Set MAX_FILE_SIZE and run 2 * 3 * 4')
  })
  it('keeps little of a long conversation', () => {
    const long = 'x'.repeat(100_000)
    const kept = JSON.stringify([line('user', [{ type: 'tool_result', tool_use_id: 'a', content: long }], { toolUseResult: { file: long } }), ...uses('b', 'Write', { file_path: '/r/a.ts', content: long })].map(slim))
    expect(kept.length).toBeLessThan(4000)
  })
})

describe('where the list shows a chat', () => {
  const s = (more: Partial<Session>): Session => ({ cwd: '/r', kind: 'background', startedAt: 0, id: 'a', state: 'done', status: 'idle', ...more })
  const sub = (working: boolean): Subagent => ({ id: 'x', parent: '', name: 'x', type: '', model: '', working, at: 0 })
  it('is at work while its subagents are', () => {
    expect(groupOf(s({}), [sub(false)])).toBe('ready')
    expect(groupOf(s({}), [sub(true), sub(true)])).toBe('working')
    expect(statusText(s({}), [sub(true), sub(true)])).toBe('2 subagents working')
    expect(statusText(s({ status: 'busy' }), [sub(true)])).toBe('Working')
    expect(groupOf(s({ status: undefined, state: 'stopped' }), [sub(true)])).toBe('ended')
  })
  it('keeps one that failed in sight until someone looked at it', () => {
    const failed = s({ status: undefined, state: 'failed' })
    expect(groupOf(failed)).toBe('ended')
    const seen = { ...failed, unread: { at: 1, text: 'Out of memory', failed: true as const } }
    expect(groupOf(seen)).toBe('needs')
    expect(needText(seen)).toBe('Stopped because of an error')
    expect(groupOf(s({ unread: { at: 1, text: 'Done' } }))).toBe('ready')
  })
})

describe('finding text in a chat', () => {
  const { items } = chat(person('Add a Currency'), says('The **cache** key has a [currency](https://currency.example) now, `currency` too.'), ...uses('a', 'Bash', { command: 'npm test -- currency', description: 'Run the tests' }, 'currency ok\ncurrency ok'), says('Fertig: Währung'))
  const found = (query: string): string[] => matchesIn(items, query).map((m) => `${items.findIndex((i) => i.id === m.id)}.${m.n}${m.inside ? ' inside' : ''}`)
  it('counts what can be seen, the newest first', () => {
    expect(found('currency')).toEqual(['2.2 inside', '2.1 inside', '2.0 inside', '1.1', '1.0', '0.0'])
    expect(found('cache key')).toEqual(['1.0'])
    expect(found('currency.example')).toEqual([])
    expect(found('run the TESTS')).toEqual(['2.0'])
  })
  it('does not mind accents, capitals and spaces', () => {
    expect(found('wahrung')).toEqual(['3.0'])
    expect(needleOf('  A \n b ')).toBe('a b')
    expect(found('   ')).toEqual([])
    expect(timesIn('aaaa', 'aa')).toBe(2)
  })
  it('leaves out what a card shows in another way', () => {
    expect(textsOf({ id: 'x', kind: 'note', text: 'Opus', context: {} as never })).toEqual(['', ''])
  })
})
