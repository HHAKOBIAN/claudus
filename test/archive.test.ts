import { describe, expect, it } from 'vitest'
import { excerpt, fold, learn, marked, saidIn, search, snippet, titleOf, wordsIn, type Piece, type Talk } from '../src/shared/archive'
import { add, nothing, priceOf, shareText, usdText, usedIn, type Used } from '../src/shared/spend'

const at = '2026-12-30T10:00:00.000Z'
const user = (text: unknown, more: object = {}): Record<string, unknown> => ({ type: 'user', uuid: 'u', cwd: '/w/shop', timestamp: at, message: { role: 'user', content: text }, ...more })
const claude = (content: unknown, more: object = {}): Record<string, unknown> => ({ type: 'assistant', uuid: 'c', timestamp: at, message: { role: 'assistant', content }, ...more })
const shown = (p: Piece[]): string => p.map((x) => (x.hit ? `[${x.text}]` : x.text)).join('')
const talk = (...lines: Record<string, unknown>[]): Talk => {
  const t: Talk = { sessionId: 's', cwd: '', given: '', made: '', at: 0, said: [] }
  lines.forEach((l, i) => learn(t, { ...l, uuid: `${i}` }))
  return t
}

describe('what was said in a chat', () => {
  it('takes the messages of both, and nothing that Claude Code adds', () => {
    expect(saidIn(user('<system-reminder>secret</system-reminder>\nFix the cart'))).toEqual({ id: 'u', me: true, text: 'Fix the cart', at: Date.parse(at) })
    expect(saidIn(claude([{ type: 'thinking', thinking: 'hm' }, { type: 'text', text: 'Done.' }, { type: 'tool_use', name: 'Bash', input: { command: 'ls' } }]))).toMatchObject({ me: false, text: 'Done.' })
    expect(saidIn(claude([{ type: 'tool_use', name: 'ExitPlanMode', input: { plan: 'First the cache' } }]))?.text).toBe('First the cache')
    expect(saidIn({ type: 'attachment', timestamp: at, attachment: { type: 'queued_command', prompt: 'And the tests too' } })?.text).toBe('And the tests too')
    for (const no of [
      user('x', { isMeta: true }), user('x', { isSidechain: true }), user('x', { isCompactSummary: true }), user('x', { origin: { kind: 'agent' } }),
      user([{ type: 'tool_result', content: 'the output' }]), user('<local-command-stdout>out</local-command-stdout>'), claude([{ type: 'text', text: 'Error' }], { isApiErrorMessage: true }),
      { type: 'attachment', attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: 'x' } }, { type: 'system' }
    ]) expect(saidIn(no)).toBeUndefined()
  })
  it('names a chat like the other lists do', () => {
    expect(titleOf(talk(user('Fix  the\ncart')))).toBe('Fix the cart')
    expect(titleOf(talk(user('Fix the cart'), { type: 'ai-title', aiTitle: 'Cart fix' }))).toBe('Cart fix')
    expect(titleOf(talk({ type: 'custom-title', customTitle: 'Mine' }, user('Fix the cart'), { type: 'ai-title', aiTitle: 'Cart fix' }))).toBe('Mine')
    expect(titleOf(talk(claude('Hello')))).toBe('')
  })
})
describe('searching', () => {
  it('ignores capitals and accents, and keeps every sign in its place', () => {
    expect(fold('Été À L’ÉCOLE')).toBe('ete a l’ecole')
    expect(fold('ПРИВЕТ Ռուբեն')).toBe('привет ռուբեն')
    for (const t of ['İstanbul ß ﬁ 👍🏽 ñ', 'Ａ１ 한국어 é']) expect(fold(t)).toHaveLength(t.length)
    expect(shown(marked('Le café est là', wordsIn('CAFE la')))).toBe('Le [café] est [là]')
  })
  it('finds an accent that is written as a sign of its own', () =>
    expect(search(talk(user('Le cafe\u0301 est froid')), wordsIn('café'))?.count).toBe(1))
  it('reads words, and quotes as one', () => {
    expect(wordsIn('  Cache  "The  Key" cache ')).toEqual(['cache', 'the key'])
    expect(wordsIn('"open')).toEqual(['open'])
    expect(wordsIn('" "')).toEqual([])
  })
  it('wants all words in one message, and shows the newest first', () => {
    const t = talk(user('The cache is slow'), claude('The key is wrong'), claude('The cache key needs the currency'), user('Is the cache key fixed?'))
    expect(search(t, wordsIn('cache key'))).toMatchObject({ count: 2, lines: [{ id: '3', me: true }, { id: '2', me: false }] })
    expect(search(t, wordsIn('"key cache"'))).toBeUndefined()
    expect(search(t, wordsIn('cache'), 1)?.lines).toHaveLength(1)
  })
  it('finds a chat by its name too', () => {
    const hit = search(talk(user('Do it'), { type: 'ai-title', aiTitle: 'Speed up the search page' }), wordsIn('speed'))
    expect(hit).toMatchObject({ count: 0, lines: [] })
    expect(shown(hit!.title)).toBe('[Speed] up the search page')
  })
  it('cuts a long message to one line around the words', () => {
    const long = `${'before '.repeat(60)}the cache\nkey is here ${'after '.repeat(60)}`
    const line = shown(snippet(long, wordsIn('cache key')))
    expect(line).toMatch(/^…(before )+the \[cache\] \[key\] is here (after ?)+…$/)
    expect(line.length).toBeLessThan(190)
    expect(shown(snippet('short cache', ['cache']))).toBe('short [cache]')
    expect(shown(snippet('## Why\n- The **cache** `key`', ['cache']))).toBe('Why - The [cache] key')
    // Where both words are is worth more than where the first one is.
    expect(shown(snippet(`cache ${'x '.repeat(200)} cache and key`, wordsIn('cache key')))).toContain('[cache] and [key]')
    expect(shown(snippet('y'.repeat(900) + 'cache' + 'z'.repeat(900), ['cache']))).toContain('[cache]')
  })
  it('gives the messages around one, and where the others are', () => {
    const t = talk(...Array.from({ length: 30 }, (_, i) => user(`message ${i}${i % 10 ? '' : ' cache'}`)))
    expect(excerpt(t, ['cache'], '10', 2, 3)).toMatchObject({ from: 8, before: 8, after: 16, matches: ['0', '10', '20'], messages: [{ id: '8' }, { id: '9' }, { id: '10' }, { id: '11' }, { id: '12' }, { id: '13' }] })
    expect(excerpt(t, [], '', 1, 1)).toMatchObject({ from: 28, after: 0, matches: [] })
    expect(excerpt(talk(), [], '', 1, 1)).toEqual({ messages: [], from: 0, before: 0, after: 0, matches: [] })
  })
})
describe('what a chat used', () => {
  const line = (usage: object, model = 'claude-opus-5-6'): Record<string, unknown> => ({ type: 'assistant', timestamp: at, message: { id: 'm1', model, usage } })
  const used = (more: Partial<Used>, model = 'claude-opus-5-6'): Used => ({ ...usedIn(line({}, model))!, ...more })
  const M = 1_000_000
  const usd = (u: Used): number | undefined => { const p = priceOf(u); return p && Math.round((p.again + p.fresh + p.answers) * 1e6) / 1e6 }
  it('reads the tokens of an answer', () => {
    expect(usedIn(line({ input_tokens: 3, cache_creation_input_tokens: 100, cache_creation: { ephemeral_1h_input_tokens: 60, ephemeral_5m_input_tokens: 40 }, cache_read_input_tokens: 5000, output_tokens: 70, server_tool_use: { web_search_requests: 2 }, speed: 'fast', inference_geo: 'us' })))
      .toEqual({ id: 'm1', model: 'claude-opus-5-6', at: Date.parse(at), input: 3, short: 40, long: 60, again: 5000, output: 70, searches: 2, fast: true, us: true })
    expect(usedIn(line({ input_tokens: -5, output_tokens: 'x' }))).toMatchObject({ input: 0, output: 0 })
    expect(usedIn(line({}, '<synthetic>'))).toBeUndefined()
    expect(usedIn({ type: 'user', message: { id: 'x', model: 'y', usage: {} } })).toBeUndefined()
  })
  it('knows the price of each model', () => {
    expect(usd(used({ input: M, output: M, again: M }))).toBe(24.2)
    expect(usd(used({ short: M, long: M }))).toBe(13)
    expect(usd(used({ input: M, fast: true, us: true }))).toBe(8.8)
    expect(usd(used({ searches: 3 }))).toBe(0.03)
    expect(usd(used({ input: 100_000 }, 'claude-haiku-5-5'))).toBe(0.01)
    expect(usd(used({ input: 60_000, again: 50_000 }, 'claude-haiku-5-5-20261001'))).toBe(0.0325)
    expect(usd(used({ input: M }, 'claude-mythos-5-2'))).toBe(8)
    expect(usd(used({ input: M }, 'eu.anthropic.claude-sonnet-4-5-20250929-v1:0'))).toBe(3)
    // One that came out after this list.
    expect(usd(used({ input: M }, 'claude-opus-7'))).toBe(4)
    expect(usd(used({ input: M }, 'glm-5'))).toBeUndefined()
  })
  it('adds it up, and says what it went into', () => {
    const sum = nothing()
    add(sum, used({ input: M, again: 10 * M, output: M }))
    add(sum, used({ input: 500 }, 'glm-5'))
    expect(sum).toEqual({ usd: 26, tokens: 12 * M + 500, again: 2, fresh: 4, answers: 20, unknown: 500 })
  })
  it('writes shares and prices', () => {
    expect([shareText(1, 3), shareText(1, 900), shareText(0, 5), shareText(0, 0)]).toEqual(['33%', '<1%', '0%', '0%'])
    expect([0, 0.004, 1.234, 1234.5].map(usdText)).toEqual(['$0.00', '<$0.01', '$1.23', '$1,235'])
  })
})
