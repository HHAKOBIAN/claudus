import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { reader } from '../src/main/lines'
import { buildChat, type Chat } from '../src/shared/chat'

const dir = mkdtempSync(join(tmpdir(), 'lines-'))
afterAll(() => rmSync(dir, { recursive: true }))

let files = 0
/** A conversation in a file, one entry per minute. */
function talk() {
  const file = join(dir, `${files++}.jsonl`)
  let n = 0
  let at = Date.parse('2026-12-01T10:00:00Z')
  const add = (type: string, content: unknown): string =>
    JSON.stringify({ parentUuid: n++ ? `u${n - 1}` : null, type, uuid: `u${n}`, timestamp: new Date(at += 60000).toISOString(), message: { role: type, content } }) + '\n'
  return {
    file,
    say: (text: string) => add('user', text),
    use: (id: string, name: string, input: unknown, result: unknown = 'ok') => add('assistant', [{ type: 'tool_use', id, name, input }]) + add('user', [{ type: 'tool_result', tool_use_id: id, content: result }])
  }
}
const image = (mb: number) => [{ type: 'text', text: 'Looked' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(mb * 1024 * 1024) } }]

/** What the window would show after each look. */
async function looks(file: string, times: number): Promise<{ chat: Chat; cut: boolean; anew: boolean }[]> {
  const read = reader(file)
  const all = []
  let lines: Parameters<typeof buildChat>[0] = []
  let past: Parameters<typeof buildChat>[2]
  for (let i = 0; i < times; i++) {
    const more = await read()
    if (!more) break
    if (more.earlier) { lines = more.lines.concat(lines); past = more.earlier.past } else lines = lines.concat(more.lines)
    all.push({ chat: buildChat(lines, false, past), cut: more.cut, anew: more.anew })
  }
  return all
}
const names = (c: Chat) => c.todos.map((t) => `${t.text}: ${t.state}${t.steps ? ` ${t.steps.done}/${t.steps.total}` : ''}`)

describe('reading a long conversation', () => {
  it('finds the tasks again that were made long before the end', async () => {
    const t = talk()
    writeFileSync(t.file, t.say('Make the film')
      + t.use('c1', 'TaskCreate', { subject: 'Draw' }, 'Task #1 created successfully: Draw') + t.use('c2', 'TaskCreate', { subject: 'Cut' }, 'Task #2 created successfully: Cut')
      + t.use('p1', 'TaskUpdate', { taskId: '1', status: 'in_progress', metadata: { done: 1, total: 9, unit: 'scenes' } })
      + JSON.stringify({ type: 'api-request-blob', message: { role: 'user', content: 'B'.repeat(3 * 1024 * 1024) } }) + '\n'
      + t.use('r1', 'Read', { file_path: '/r/1.png' }, image(5)) + t.say('How far are you?') + t.use('r2', 'Read', { file_path: '/r/2.png' }, image(4))
      + t.use('p2', 'TaskUpdate', { taskId: '1', metadata: { done: 4 } }))
    const [first, then, last] = await looks(t.file, 3)
    expect([first.cut, names(first.chat)]).toEqual([true, []])
    expect([then.cut, names(then.chat)]).toEqual([false, ['Draw: in_progress 4/9', 'Cut: pending']])
    expect(then.chat.items.flatMap((i) => (i.kind === 'user' ? [i.text] : i.kind === 'tool' ? [i.tool.target] : []))).toEqual(['Make the film', '1.png', 'How far are you?', '2.png'])
    // The minute before the person wrote does not count, every other one does.
    expect(then.chat.todos[0].ms).toBe(7 * 60000)
    expect(last).toBeUndefined()
  })
  it('goes on from there with what is added', async () => {
    const t = talk()
    writeFileSync(t.file, t.use('c1', 'TaskCreate', { subject: 'Draw' }, 'Task #1 created successfully: Draw') + t.use('r1', 'Read', { file_path: '/r/1.png' }, image(7)) + t.say('Go on'))
    const read = reader(t.file)
    // Two that ask at once don't get the same lines twice.
    const [a, b] = await Promise.all([read(), read()])
    expect([a!.lines.length, !!a!.earlier, b!.lines.length, !!b!.earlier]).toEqual([1, false, 4, true])
    appendFileSync(t.file, t.use('p1', 'TaskUpdate', { taskId: '1', status: 'completed' }))
    const c = await read()
    expect([c!.lines.length, c!.earlier, c!.cut]).toEqual([2, undefined, false])
    expect(names(buildChat([...b!.lines, ...a!.lines, ...c!.lines], false, b!.earlier!.past))).toEqual(['Draw: completed'])
  })
  it('keeps the tasks of lines that are too many to keep', async () => {
    const t = talk()
    let text = t.say('Do it') + t.use('c1', 'TaskCreate', { subject: 'Count' }, 'Task #1 created successfully: Count') + t.use('p1', 'TaskUpdate', { taskId: '1', status: 'in_progress', metadata: { done: 0, total: 9000 } })
    const long = 'x'.repeat(900)
    for (let i = 0; i < 9000; i++) text += t.use(`b${i}`, 'Bash', { command: 'ls', description: long })
    writeFileSync(t.file, text)
    const [, then] = await looks(t.file, 2)
    expect(then.cut).toBe(true)
    expect(names(then.chat)).toEqual(['Count: in_progress 0/9000'])
    expect([then.chat.todos[0].uses, then.chat.todos[0].ms]).toEqual([9000, 18001 * 60000])
  })
  it('reads a last line that is longer than what is read at first', async () => {
    const t = talk()
    writeFileSync(t.file, t.say('Look at this') + t.use('r1', 'Read', { file_path: '/r/1.png' }, image(14)))
    const [first, then] = await looks(t.file, 3)
    expect((then ?? first).chat.items.map((i) => i.kind)).toEqual(['user', 'tool'])
  })
  it('starts again when the file is another one', async () => {
    const t = talk()
    writeFileSync(t.file, t.say('One') + t.say('Two') + t.say('Three'))
    const read = reader(t.file)
    await read()
    writeFileSync(t.file, t.say('Four'))
    expect(await read()).toMatchObject({ anew: true, lines: [{ message: { content: 'Four' } }] })
  })
})
