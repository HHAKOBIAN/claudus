import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({
  app: { getPath: () => '/nowhere', isPackaged: false }, screen: {}, BrowserWindow: class {},
  net: { fetch: async (url: string) => new Response(new Uint8Array(readFileSync(fileURLToPath(url)))) }
}))
import { allowRoot } from '../src/main/roots'
import * as view from '../src/main/view'
import { staysIn } from '../src/main/windows'
import { buildChat } from '../src/shared/chat'
import { edited, filesOf, hostsIn, isPageTool, needsClaude, pageAddress, pageIn } from '../src/shared/pages'
import { hasText, isFull, lookOf } from '../src/shared/paths'
import { countText, share, stepsIn, timeText } from '../src/shared/progress'

type Entry = Record<string, unknown>
/** A conversation, one entry per minute unless it says otherwise. */
function talk(): { entries: Entry[]; say: (text: string, minutes?: number) => void; use: (id: string, name: string, input: unknown, result?: string, minutes?: number) => void } {
  const entries: Entry[] = []
  let at = Date.parse('2026-12-01T10:00:00Z')
  const add = (type: string, content: unknown, minutes: number): void => {
    at += minutes * 60000
    entries.push({ type, uuid: `u${entries.length}`, parentUuid: entries.length ? `u${entries.length - 1}` : null, timestamp: new Date(at).toISOString(), message: { role: type, content } })
  }
  return {
    entries,
    say: (text, minutes = 1) => add('user', text, minutes),
    use: (id, name, input, result = 'ok', minutes = 1) => {
      add('assistant', [{ type: 'tool_use', id, name, input }], minutes)
      add('user', [{ type: 'tool_result', tool_use_id: id, content: result }], 0)
    }
  }
}

describe('the progress of a task', () => {
  it('takes only what can be a count', () => {
    expect(stepsIn({ done: 3, total: 7, unit: 'branches', now: ' Joining  the mail\nbranch ' })).toEqual({ steps: { done: 3, total: 7, unit: 'branches' }, now: 'Joining the mail branch' })
    expect(stepsIn({ done: '3', total: '7' }).steps).toEqual({ done: 3, total: 7, unit: '' })
    expect(stepsIn({ done: 9, total: 7 }).steps).toEqual({ done: 7, total: 7, unit: '' })
    for (const meta of [{}, { done: 3 }, { total: 7 }, { done: 0, total: 0 }, { done: -1, total: 7 }, { done: 'half', total: 7 }, { done: NaN, total: 7 }, { done: 1, total: Infinity }, { done: {}, total: [] }]) expect(stepsIn(meta).steps).toBeUndefined()
  })
  it('says it in words', () => {
    expect(countText({ text: '', state: 'in_progress', steps: { done: 1240, total: 3283, unit: 'tests' } })).toBe('1,240 of 3,283 tests')
    expect(countText({ text: '', state: 'in_progress', uses: 1 })).toBe('1 step so far')
    expect(countText({ text: '', state: 'in_progress' })).toBe('')
    expect([0, 59_000, 60_000, 59 * 60_000, 60 * 60_000, 125 * 60_000].map(timeText)).toEqual(['under 1 min', 'under 1 min', '1 min', '59 min', '1 h', '2 h 5 min'])
    expect(share({ text: '', state: 'in_progress', steps: { done: 1, total: 4, unit: '' } })).toBe(0.25)
    expect(share({ text: '', state: 'completed', steps: { done: 1, total: 4, unit: '' } })).toBe(1)
    expect(share({ text: '', state: 'in_progress', uses: 40 })).toBe(0)
  })
  it('follows a task from the list of Claude', () => {
    const t = talk()
    t.say('Do it', 0)
    t.use('c1', 'TaskCreate', { subject: 'Join the branches', description: 'x' }, 'Task #1 created successfully: Join the branches')
    t.use('c2', 'TaskCreate', { subject: 'Run the tests', description: 'x' }, 'Task #2 created successfully: Run the tests')
    t.use('p1', 'TaskUpdate', { taskId: '1', status: 'in_progress', metadata: { done: 0, total: 7, unit: 'branches', now: 'Reading' } })
    t.use('b1', 'Bash', { command: 'git merge a' }, 'done', 5)
    t.use('p2', 'TaskUpdate', { taskId: '1', metadata: { done: 1, now: 'Joining mail' } })
    // The person takes an hour to answer, which is not work.
    t.use('q1', 'AskUserQuestion', { questions: [{ question: 'Which one?', header: 'x', options: [{ label: 'a', description: '' }] }] }, 'a', 0)
    const { todos } = buildChat(t.entries)
    expect(todos).toEqual([
      { text: 'Join the branches', state: 'in_progress', steps: { done: 1, total: 7, unit: 'branches' }, now: 'Joining mail', uses: 2, ms: 6 * 60000 },
      { text: 'Run the tests', state: 'pending' }
    ])
  })
  it('leaves out the time it waited for the person', () => {
    const t = talk()
    t.say('Do it', 0)
    t.use('w1', 'TodoWrite', { todos: [{ content: 'Look', status: 'in_progress' }, { content: 'Build', status: 'pending' }] })
    t.use('b1', 'Bash', { command: 'ls' }, 'x', 2)
    t.say('Go on', 60)
    t.use('b2', 'Bash', { command: 'ls' }, 'x', 3)
    // The computer slept in the middle of the work.
    t.use('b3', 'Bash', { command: 'ls' }, 'x', 9 * 60)
    t.use('w2', 'TodoWrite', { todos: [{ content: 'Look', status: 'completed' }, { content: 'Build', status: 'in_progress' }] })
    const [look, build] = buildChat(t.entries).todos
    expect([look.state, timeText(look.ms!), build.state, build.ms]).toEqual(['completed', '6 min', 'in_progress', 0])
  })
  it('does not guess which of two tasks a step belongs to', () => {
    const t = talk()
    t.use('w1', 'TodoWrite', { todos: [{ content: 'A', status: 'in_progress' }, { content: 'B', status: 'in_progress' }] })
    t.use('b1', 'Bash', { command: 'ls' })
    expect(buildChat(t.entries).todos.map((x) => x.uses)).toEqual([undefined, undefined])
  })
  it('lets Claude take a count back, rename a task and delete one', () => {
    const t = talk()
    for (const n of [1, 2]) t.use(`c${n}`, 'TaskCreate', { subject: `Task ${n}` }, `Task #${n} created successfully`)
    t.use('p1', 'TaskUpdate', { taskId: '1', status: 'in_progress', subject: 'Find the bug', metadata: { done: 1, total: 2 } })
    t.use('p2', 'TaskUpdate', { taskId: '1', metadata: { done: null, total: null, now: 'Looking' } })
    t.use('p3', 'TaskUpdate', { taskId: '2', status: 'deleted' })
    expect(buildChat(t.entries).todos).toEqual([expect.objectContaining({ text: 'Find the bug', now: 'Looking' })])
    expect(buildChat(t.entries).todos[0].steps).toBeUndefined()
  })
})

const PAGE = 'https://claude.ai/artifact/0b1c2d3e-aaaa-4bbb-8ccc-123456789012'
describe('pages that Claude made', () => {
  it('knows its tools and addresses', () => {
    for (const name of ['Artifact', 'mcp__claude-artifacts__publish_files', 'mcp__claude-artifacts__publish_version', 'mcp__claude-artifacts__edit_version']) expect(isPageTool(name)).toBe(true)
    for (const name of ['ArtifactComments', 'mcp__claude-artifacts__read_artifact', 'mcp__other__publish_files', 'Write']) expect(isPageTool(name)).toBe(false)
    expect(pageAddress(`${PAGE}?x=1#y`)).toBe(PAGE)
    for (const url of ['https://claude.ai/code/x', `https://example.com/?u=${PAGE}`, `http://claude.ai/artifact/x`, '']) expect(pageAddress(url)).toBe('')
    expect(pageIn('u', `{"title": "Sales \\"26\\"", "url": "${PAGE}"}`, 'x')).toEqual({ use: 'u', title: 'Sales "26"', url: PAGE })
    expect(pageIn('u', `Published at ${PAGE}`, 'without a name')).toEqual({ use: 'u', title: '', url: PAGE })
    expect(pageIn('u', 'It failed', 'x')).toBeUndefined()
  })
  it('puts a version together from what the conversation says', () => {
    const t = talk()
    t.use('a', 'mcp__claude-artifacts__publish_version', { title: 'Sales', content: '<h1>One</h1><p>x</p>' }, `{"url":"${PAGE}"}`)
    t.use('b', 'mcp__claude-artifacts__edit_version', { slug: 's', edits: [{ old_text: 'One', new_text: 'Two $&' }] }, `{"url":"${PAGE}"}`)
    t.use('z', 'mcp__claude-artifacts__publish_version', { title: 'Other', content: 'Other' }, '{"url":"https://claude.ai/artifact/other"}')
    t.use('c', 'mcp__claude-artifacts__publish_files', { slug: 's', files: [{ as: 'css/a.css', path: '/p/a.css' }] }, `{"url":"${PAGE}"}`)
    t.use('d', 'mcp__claude-artifacts__publish_files', { slug: 's', mode: 'replace', files: [{ as: 'index.html', path: '/p/i.html' }] }, `{"url":"${PAGE}"}`)
    const at = (use: string): unknown => Object.fromEntries(filesOf(t.entries, use).files)
    expect(at('a')).toEqual({ 'index.html': { text: '<h1>One</h1><p>x</p>' } })
    expect(at('b')).toEqual({ 'index.html': { text: '<h1>Two $&</h1><p>x</p>' } })
    expect(at('c')).toEqual({ 'index.html': { text: '<h1>Two $&</h1><p>x</p>' }, 'css/a.css': { path: '/p/a.css' } })
    expect(at('d')).toEqual({ 'index.html': { path: '/p/i.html' } })
    expect(at('nothing')).toEqual({})
    const pages = buildChat(t.entries).items.flatMap((i) => (i.kind === 'tool' && i.tool.page ? [`${i.tool.verb} ${i.tool.page.title}`] : []))
    expect(pages).toEqual(['Made page Sales', 'Updated page Sales', 'Made page Other', 'Updated page Sales', 'Updated page Sales'])
    expect(edited('a a', [{ from: 'a', to: 'b' }])).toBe('a a')
  })
  it('sees where a page loads from, and leaves links alone', () => {
    expect(hostsIn(`<script src="https://cdn.example.com/x.js"></script><link rel=stylesheet href='https://fonts.example.com/a'><a href="https://shop.example.com">x</a>
      <link rel="canonical" href="https://me.example.com/"><style>a{background:url(https://img.example.com/a.png)}</style><script type=module>import x from "https://esm.example.com/x"; fetch('https://api.example.com/')</script>`))
      .toEqual(['cdn.example.com', 'fonts.example.com', 'img.example.com', 'esm.example.com', 'api.example.com'])
    expect([needsClaude('window.claude.complete()'), needsClaude('<p>claude</p>')]).toEqual([true, false])
  })
})

describe('what a tab shows', () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'claudus-view-')))
  const root = join(base, 'shop')
  for (const d of ['shop/docs', 'shop/.git', 'shop/.cache/out', 'other']) mkdirSync(join(base, d), { recursive: true })
  const put = (name: string, text = 'x'): string => (writeFileSync(join(base, name), text), join(base, name))
  put('shop/docs/index.html', '<script src="app.js"></script><img src="https://img.example.com/a.png">')
  for (const f of ['shop/docs/app.js', 'shop/docs/data.json', 'shop/logo.png', 'shop/.env', 'shop/.git/config.js', 'shop/.cache/x.js', 'shop/.cache/out/a.html', 'shop/.cache/out/a.css', 'other/secret.js', 'other/report.pdf', 'other/photo.png', 'other/page.html', 'other/key.pem']) put(f)
  symlinkSync(join(base, 'other/secret.js'), join(root, 'docs/link.js'))
  symlinkSync(join(base, 'other/key.pem'), join(root, 'docs/key.png'))
  allowRoot(root)
  const get = async (url: string): Promise<number> => (await view.serve(new Request(url))).status
  const beside = (url: string, name: string): string => new URL(name, url.split('?')[0]).href

  it('knows what can be shown, and what is text as well', () => {
    expect(['a.PNG', 'b.pdf', 'c.html', 'd.svg', 'e.ts', 'f.heic', 'png'].map(lookOf)).toEqual(['image', 'pdf', 'page', 'image', undefined, undefined, undefined])
    expect(['a.png', 'b.pdf', 'c.html', 'd.svg', 'e.ts'].map(hasText)).toEqual([false, false, true, true, true])
    expect(['/a', 'C:\\a', 'c:/a', 'a/b', './a', '~/a'].map(isFull)).toEqual([true, true, true, false, false, false])
  })
  it('gives a picture and a PDF, and nothing around them', async () => {
    const photo = await view.file('', join(base, 'other/photo.png'))
    expect(photo).toMatchObject({ look: 'image', size: 1, hosts: [], online: false })
    const res = await view.serve(new Request(photo.url))
    expect([res.status, res.headers.get('content-type'), res.headers.get('x-content-type-options')]).toEqual([200, 'image/png', 'nosniff'])
    for (const name of ['report.pdf', 'secret.js', 'key.pem', '../shop/logo.png', '..%2fshop%2flogo.png']) expect(await get(beside(photo.url, name))).toBe(404)
    expect(await get((await view.file('', join(base, 'other/report.pdf'))).url)).toBe(200)
  })
  it('gives a page the parts of its own folder only', async () => {
    const page = await view.file(root, 'docs/index.html')
    expect(page.hosts).toEqual(['img.example.com'])
    expect(await get(page.url)).toBe(200)
    expect(await get(beside(page.url, 'app.js'))).toBe(200)
    expect(await get(beside(page.url, '../logo.png'))).toBe(200)
    // Data, hidden files, links that lead out, and everything above the folder.
    for (const name of ['data.json', '../.env', '../.git/config.js', '../.cache/x.js', 'link.js', 'key.png', '../../other/secret.js', '..%2f..%2fother%2fsecret.js', '..%5c..%5cother%5csecret.js', '%00.js', 'app.js%00.png']) expect(await get(beside(page.url, name)), name).toBe(404)
  })
  it('gives a page in a hidden folder its neighbours', async () => {
    const page = await view.file(root, '.cache/out/a.html')
    expect(await get(beside(page.url, 'a.css'))).toBe(200)
    expect(await get(beside(page.url, '../x.js'))).toBe(404)
  })
  it('lets a page load from elsewhere only once that was allowed', async () => {
    const page = await view.file(root, 'docs/index.html')
    const rules = async (): Promise<string> => (await view.serve(new Request(page.url))).headers.get('content-security-policy') ?? ''
    expect(await rules()).not.toMatch(/https:|wss:/)
    expect(await rules()).toContain("frame-src 'none'")
    view.allow(page.id)
    expect(await rules()).toContain('https:')
    expect((await view.file(root, 'docs/index.html')).online).toBe(true)
    expect((await view.file('', join(base, 'other/page.html'))).online).toBe(false)
  })
  it('refuses what it should not open', async () => {
    await expect(view.file(root, '.env')).rejects.toThrow("can't be shown")
    await expect(view.file(root, 'docs/key.png')).rejects.toThrow("can't be shown")
    await expect(view.file(root, 'none.png')).rejects.toThrow('not there')
    await expect(view.file(base, 'other/photo.png')).rejects.toThrow('not open in Claudus')
    await expect(view.file('', '//server/share/a.png')).rejects.toThrow('on this computer')
    await expect(view.file('', 'a\0.png')).rejects.toThrow('not a path')
    expect(await get('view://0000/index.html')).toBe(404)
  })
  it('shows a published page from the conversation, or says that it is not here', async () => {
    const t = talk()
    t.use('a', 'mcp__claude-artifacts__publish_files', { files: [{ as: 'index.html', path: join(root, 'docs/index.html') }, { as: 'js/app.js', path: join(root, 'docs/app.js') }] }, `{"title":"Shop","url":"${PAGE}"}`)
    t.use('b', 'mcp__claude-artifacts__publish_version', { content: '<h1>Two</h1>' }, `{"title":"Shop","url":"${PAGE}"}`)
    t.use('c', 'mcp__claude-artifacts__publish_files', { files: [{ as: 'index.html', path: join(base, 'gone.html') }] }, '{"url":"https://claude.ai/artifact/gone"}')
    const one = await view.page(t.entries, 'a')
    expect(await get(beside(one.url, 'js/app.js'))).toBe(200)
    expect(await get(beside(one.url, 'data.json'))).toBe(404)
    const two = await view.page(t.entries, 'b')
    expect(two.id).toBe(one.id)
    expect(await (await view.serve(new Request(two.url))).text()).toBe('<h1>Two</h1>')
    expect(await get(beside(two.url, 'js/app.js'))).toBe(404)
    await expect(view.page(t.entries, 'c')).rejects.toThrow('only on claude.ai')
    await expect(view.page([], 'a')).rejects.toThrow('only on claude.ai')
  })
  it('keeps a frame where it is', () => {
    const reader = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html'
    for (const [from, to] of [['', 'view://a/x.html'], ['about:blank', 'ext://b/p.html'], ['view://a/x.html', 'view://a/y.html#z'], ['view://a/x.pdf', reader], ['ext://b/p.html', 'ext://b/q.html']]) expect(staysIn(from, to), `${from} ${to}`).toBe(true)
    for (const [from, to] of [['view://a/x.html', 'view://b/x.html'], ['view://a/x.html', 'https://example.com'], ['view://a/x.html', 'ext://b/p.html'], ['view://a/x.html', 'app://claudus/index.html'], ['ext://b/p.html', 'view://a/x.html'], ['ext://b/p.html', 'https://example.com'], ['', 'https://example.com'], ['', 'file:///etc/passwd'], ['view://a/x', 'chrome-extension://other/x']]) expect(staysIn(from, to), `${from} ${to}`).toBe(false)
  })
})
