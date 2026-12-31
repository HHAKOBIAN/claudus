// A small shop project with a git remote, agents in different states, and the built app running on it.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'
import { threads } from './threads.mjs'

export const mac = process.platform === 'darwin'
const mod = mac ? 'Meta' : 'Control'
export const keys = { save: `${mod}+s`, top: mac ? 'Meta+ArrowUp' : 'Control+Home', all: `${mod}+a`, undo: `${mod}+z` }

export const PRICE = `import type { Product } from './product'

const cache = new Map<string, string>()

/** Formats a price for display. */
export function formatPrice(product: Product): string {
  const key = \`\${product.id}:\${product.cents}\`
  const hit = cache.get(key)
  if (hit) return hit
  const text = (product.cents / 100).toFixed(2) + ' €'
  cache.set(key, text)
  return text
}
`
export const CHANGED = PRICE
  .replace('product: Product)', "product: Product, currency = 'EUR')")
  .replace('${product.cents}`', '${product.cents}:${currency}`')
  .replace("  const text = (product.cents / 100).toFixed(2) + ' €'", "  const format = new Intl.NumberFormat('fr-FR', { style: 'currency', currency })\n  const text = format.format(product.cents / 100)")

/** settings: null for a new install. env: more variables for the app, from the folder of this test. */
export async function open(part, { signedIn = true, settings = {}, sessions: some = true, env = () => ({}) } = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), `claudus-${part}-`)))
  const at = (...p) => join(base, ...p)
  const repo = at('shop-api')
  const state = at('state')
  const profile = at('profile')
  const shots = resolve(process.env.SHOTS ?? at('shots'))
  for (const d of [join(repo, 'src'), join(repo, '.claude/commands'), state, shots, profile, at('home')]) mkdirSync(d, { recursive: true })

  // Your own git settings must not change what the tests see.
  const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: at('home/gitconfig'), GIT_CONFIG_NOSYSTEM: '1' }
  writeFileSync(at('home/gitconfig'), '[user]\n  name = t\n  email = t@example.com\n[init]\n  defaultBranch = main\n')
  const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { env: gitEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

  const tree = join(repo, '.claude/worktrees/price-currency')
  writeFileSync(join(repo, 'src/price.ts'), PRICE)
  writeFileSync(join(repo, 'src/product.ts'), 'export interface Product {\n  id: string\n  name: string\n  cents: number\n}\n')
  writeFileSync(join(repo, 'src/old.ts'), 'export {}\n')
  writeFileSync(join(repo, 'CLAUDE.md'), '# Shop API\n\nRun `npm test` before you finish.\n')
  writeFileSync(join(repo, '.claude/commands/release.md'), '---\ndescription: Prepare a release\n---\nDo it\n')
  writeFileSync(at('secret.txt'), 'secret')
  git(repo, 'init', '-q'); git(repo, 'add', '.')
  // Before the chats began.
  execFileSync('git', ['-C', repo, 'commit', '-qm', 'start'], { env: { ...gitEnv, GIT_COMMITTER_DATE: new Date(Date.now() - 5 * 86400000).toISOString() }, stdio: 'pipe' })
  git(base, 'clone', '-q', '--bare', repo, at('remote.git'))
  git(repo, 'remote', 'add', 'origin', at('remote.git'))
  git(repo, 'fetch', '-q'); git(repo, 'branch', '-q', '-u', 'origin/main')
  git(repo, 'worktree', 'add', '-q', '-b', 'price-currency', tree)
  writeFileSync(join(tree, 'src/price.ts'), CHANGED)
  writeFileSync(join(tree, 'src/price.test.ts'), "import { formatPrice } from './price'\n")
  rmSync(join(tree, 'src/old.ts'))
  symlinkSync(at('secret.txt'), join(tree, 'link.txt'))

  const t = Date.now()
  const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`
  const sessions = [
    { id: 'aaaa1111', sessionId: id(1), name: 'Price currency', cwd: tree, kind: 'background', startedAt: t - 9 * 60000, state: 'done', status: 'idle', pid: 1 },
    { id: 'bbbb2222', sessionId: id(2), name: 'Fix flaky checkout test', cwd: repo, kind: 'background', startedAt: t - 24 * 60000, state: 'blocked', status: 'waiting', waitingFor: 'permission prompt', pid: 2 },
    { id: 'dddd4444', sessionId: id(4), name: 'Upgrade to Node 24', cwd: repo, kind: 'background', startedAt: t - 3 * 60000, state: 'working', status: 'busy', pid: 4 },
    { sessionId: id(3), name: 'Notes', cwd: repo, kind: 'interactive', startedAt: t - 200 * 60000, status: 'idle', pid: 3 },
    { id: 'eeee5555', sessionId: id(5), name: 'Unmerged work', cwd: repo, kind: 'background', startedAt: t - 3000 * 60000, state: 'stopped' },
    { id: 'ffff6666', sessionId: id(6), name: 'Old task', cwd: repo, kind: 'background', startedAt: t - 4000 * 60000, state: 'stopped' }
  ]
  writeFileSync(join(state, 'sessions.json'), JSON.stringify(some ? sessions : []))
  writeFileSync(join(state, 'log.jsonl'), '')
  writeFileSync(join(state, 'account.json'), JSON.stringify(signedIn
    ? { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email: 'ada@example.com', orgName: 'Example', subscriptionType: 'max', earliest: new Date(t + 7.5 * 86400000).toISOString().slice(0, 10), loginExpiresAt: new Date(t + 10.5 * 86400000).toISOString() }
    : { loggedIn: false, authMethod: 'none' }))
  if (settings) writeFileSync(join(profile, 'settings.json'), JSON.stringify({ updates: false, ...(process.env.THEME ? { theme: process.env.THEME } : {}), ...settings }))
  conversation(state, sessions[0], tree)
  conversation(state, sessions[1], repo, true)
  helpers(state, sessions[0], tree)
  const talk = join(state, 'projects', tree.replace(/[^a-zA-Z0-9]/g, '-'), `${sessions[0].sessionId}.jsonl`)
  // A chat from yesterday that no process has open any more.
  const old = { id: 'past', sessionId: id(7) }
  conversation(state, old, repo, true)
  appendFileSync(join(state, 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), `${old.sessionId}.jsonl`), JSON.stringify({ type: 'ai-title', aiTitle: 'Speed up the search page', sessionId: old.sessionId }) + '\n')

  // CLAUDUS_APP is the program of a finished build, to test that instead.
  const built = process.env.CLAUDUS_APP
  const how = {
    executablePath: built ? resolve(built) : electronPath,
    args: [...(process.getuid?.() === 0 || process.env.NO_SANDBOX ? ['--no-sandbox'] : []), `--user-data-dir=${profile}`, ...(built ? [] : [resolve('.')]),
      // For example "-AppleShowScrollBars Always", which is how a Mac with a mouse looks.
      ...(process.env.E2E_ARGS?.split(' ') ?? [])],
    env: {
      ...process.env, CLAUDUS_CLAUDE: resolve(process.env.FAKE_CLAUDE ?? 'test/fake-claude.mjs'), FAKE_CLAUDE_DIR: state, CLAUDE_CONFIG_DIR: state, SHELL: '/bin/bash',
      // Its browsers and its servers stay out of it too.
      CLAUDUS_HOME: at('home'), GIT_CONFIG_GLOBAL: at('home/gitconfig'), GIT_CONFIG_NOSYSTEM: '1', ...env(at)
    }
  }
  const app = await _electron.launch(how)
  const electron = app.process()
  let stderr = ''
  const broken = []
  electron.stderr?.on('data', (d) => {
    stderr = (stderr + d).slice(-3000)
    if (String(d).includes('[main error]')) broken.push(String(d))
  })
  electron.on('exit', (code, signal) => (stderr += `\n[the app ended: ${signal ?? code}]`))
  // An error nobody catches opens a box that holds up the whole app until someone clicks it away. Here it is only noted down.
  await app.evaluate(({ dialog }) => { dialog.showErrorBox = (title, text) => console.error(`[main error] ${title}: ${text}`) })
  const page = await app.firstWindow()
  // So does its file manager: what would open there is only noted down.
  await app.evaluate(({ shell }) => {
    globalThis.shown = []
    shell.showItemInFolder = (path) => void globalThis.shown.push(['show', path])
    shell.openPath = async (path) => (globalThis.shown.push(['open', path]), '')
  })
  // Notifications would come up on the screen of whoever sits here.
  await app.evaluate(({ Notification }) => {
    globalThis.notices = []
    Notification.isSupported = () => true
    Notification.prototype.show = function () { globalThis.notices.push(this) }
  })
  // The real trash of this computer stays out of it.
  mkdirSync(at('trash'), { recursive: true })
  await app.evaluate(({ shell }, trash) => {
    const { renameSync } = process.getBuiltinModule('node:fs')
    const { basename, join } = process.getBuiltinModule('node:path')
    shell.trashItem = async (path) => renameSync(path, join(trash, `${basename(path)}-${Date.now()}`))
  }, at('trash'))
  // Clicks and keys of whoever sits at this computer must not reach the test window.
  await app.evaluate(({ app, BrowserWindow }, size) => {
    const quiet = (w) => {
      w.setIgnoreMouseEvents(true)
      w.setFocusable(false)
      w.blur()
      // Windows sometimes gives it the focus all the same. Then nothing would be said about its agents.
      w.isFocused = () => globalThis.front === w.id
    }
    const all = BrowserWindow.getAllWindows()
    all.forEach(quiet)
    globalThis.firstWindow = all[0].id
    app.on('browser-window-created', (_e, w) => quiet(w))
    // The screen of a build machine can be small, and so can that of a person.
    if (size) all[0].setSize(...size.split('x').map(Number))
  }, process.env.WINDOW)
  const problems = []
  // A slow machine needs more time: E2E_PATIENCE=3
  const patience = Number(process.env.E2E_PATIENCE ?? 1)
  const follow = async (page) => {
    // Other tests open their windows at the same time. Losing the focus to one of them closes menus.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    page.setDefaultTimeout(8000 * patience)
    return page
  }
  await follow(page)

  const log = () => readFileSync(join(state, 'log.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const until = async (what, fn) => {
    for (let i = 0; i < 100 * patience; i++) { if (await fn()) return; await page.waitForTimeout(80) }
    throw new Error(`Timed out: ${what}`)
  }
  // An app that hangs answers nothing, and then the test would wait too, without a word about it.
  const soon = (asked, ms = 5000) => Promise.race([asked.catch(() => ''), new Promise((r) => setTimeout(r, ms, '(no answer)'))])
  const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) })
  const kill = () => electron.kill('SIGKILL')
  let steps = 0
  const write = (type, content, ago = 0) => {
    const last = readFileSync(talk, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).findLast((l) => l.uuid)
    const more = type === 'assistant' ? { model: 'claude-opus-5-6', usage: { input_tokens: 9, output_tokens: 90 } } : {}
    appendFileSync(talk, JSON.stringify({ type, uuid: randomUUID(), parentUuid: last.uuid, sessionId: sessions[0].sessionId, cwd: tree, timestamp: new Date(Date.now() - ago * 60000).toISOString(), message: { role: type, content, ...more } }) + '\n')
  }
  const w = {
    /** Errors a test causes on purpose. */
    expected: [],
    how, app, broken, page, base, repo, tree, state, profile, shots, git, gitEnv, problems, log, until, shot, at,
    /** The conversation of "Price currency", and one more answer in it. */
    transcript: talk,
    say: (text) => write('assistant', [{ type: 'text', text }]),
    /** What the person wrote. ago: that many minutes before now. */
    told: (text, ago = 0) => write('user', text, ago),
    /** Something Claude did there. Without a result it still runs. */
    did: (id, name, input, result, ago = 0) => {
      write('assistant', [{ type: 'tool_use', id, name, input }], ago)
      if (result !== undefined) write('user', [{ type: 'tool_result', tool_use_id: id, content: result }], ago)
    },
    /** Chooses something from the menu bar, once the window before it has closed. */
    async menu(a) {
      await until('no open window', async () => (await page.locator('dialog').count()) === 0)
      await app.evaluate(({ BrowserWindow }, x) => BrowserWindow.fromId(globalThis.firstWindow).webContents.send('menu', x), a)
    },
    /** Opens one page of the settings. */
    async settings(tab) {
      await w.menu('settings')
      await page.getByRole('dialog', { name: 'Settings' }).getByRole('tab', { name: tab, exact: true }).click()
    },
    /** The window that opens when this is done. */
    async another(fn) {
      const [next] = await Promise.all([app.waitForEvent('window', { timeout: 8000 * patience }), fn()])
      return follow(next)
    },
    typedInto: (agent) => log().filter((l) => l.to === agent).map((l) => l.data).join(''),
    sent: (agent) => log().filter((l) => l.sent === agent).map((l) => l.text),
    /** What new agents were started with. How they should ask is the same for all of them, and has its own test. */
    dispatched: () => log().filter((l) => l.dispatch).map((l) => l.dispatch.filter((a) => !a.startsWith('--append-system-prompt='))),
    /** What was shown in the file manager, or opened there. */
    shown: () => app.evaluate(() => globalThis.shown),
    /** Notifications of the system, as "title: text", and a click on one of them. */
    notices: () => app.evaluate(() => globalThis.notices.map((n) => `${n.title}: ${n.body}`)),
    /** The person looks at the first window, or at none. */
    inFront: (yes) => app.evaluate((_, yes) => void (globalThis.front = yes ? globalThis.firstWindow : 0), yes),
    clickNotice: (n) => app.evaluate((_, n) => void globalThis.notices[n].emit('click'), n),
    /** Adds lines to the conversation of an agent, which may have none yet. */
    write: (agent, cwd, lines) => {
      const folder = join(state, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))
      mkdirSync(folder, { recursive: true })
      const file = join(folder, `${agent}.jsonl`)
      let last = existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).findLast((l) => l.uuid)?.uuid ?? null : null
      for (const { type, content, ...more } of lines) {
        const uuid = randomUUID()
        appendFileSync(file, JSON.stringify({ type, uuid, parentUuid: last, sessionId: agent, cwd, timestamp: new Date().toISOString(), ...more, message: { role: type, content, ...(type === 'assistant' ? { model: 'claude-opus-5-6', usage: { input_tokens: 9, output_tokens: 90 } } : {}) } }) + '\n')
        last = uuid
      }
    },
    refresh: () => page.evaluate(() => window.api.refresh()),
    agent: (name) => page.locator('.agents').getByText(name, { exact: true }),
    editorText: () => page.evaluate(() => [...document.querySelectorAll('.editor .view-lines')].filter((e) => e.offsetParent).map((e) => e.textContent.replaceAll('\u00a0', ' ')).join('\n')),
    async step(name, fn) {
      try {
        await fn()
        steps++
        console.log('ok   ', name)
      } catch (e) {
        await soon(shot(`failure-${part}`), 25000)
        // The picture stays on the computer that made it, and often that is one nobody can look at.
        const texts = (what) => soon(page.locator(what).filter({ visible: true }).allInnerTexts().then((all) => all.map((t) => t.replace(/\s*\n\s*\n+/g, '\n').trim()).join('\n---\n')))
        let seen = await texts('.toast, .card, [role=alert]')
        // A question in the chat hides the screen it comes from.
        await soon(page.getByRole('button', { name: "Show Claude Code's screen" }).click({ timeout: 1000 }))
        await new Promise((r) => setTimeout(r, 600))
        seen += `\n--- screen\n${(await texts('.terms.dock .xterm-rows')).slice(-3000)}\n--- last keys\n${log().filter((l) => l.to).slice(-20).map((l) => JSON.stringify(l.data)).join(' ')}`
        console.error('FAIL ', name, `\n${e.stack ?? e}\n`, problems, `\nScreenshot: ${join(shots, `failure-${part}.png`)}\nOn screen: ${seen}\nApp: ${stderr}\nStand-in: ${log().filter((l) => l.crashed).map((l) => l.why).join('\n') || 'no crash'}`)
        // Closing it the normal way could wait forever on a question about unsaved changes.
        kill()
        process.exit(1)
      }
    },
    async close() {
      await w.step('has no errors in the console', () => assert.deepEqual(problems.filter((p) => !w.expected.some((e) => e.test(p))), []))
      // Asking the app anything right before it ends gives it a moment, and that can hide a fault.
      if (process.env.SAY_END) await sayHowItEnds(app)
      await w.step('quits cleanly, also with agents and terminals open', async () => {
        const ended = new Promise((r) => electron.once('exit', (code, signal) => r(signal ?? code)))
        app.close().catch(() => {})
        const how = await Promise.race([ended, new Promise((r) => setTimeout(() => r('still open'), 6000 * patience))])
        if (how === 'still open') console.error(threads(electron.pid))
        assert.equal(how, 0)
        assert.deepEqual(broken, [])
      })
      kill()
      rmSync(base, { recursive: true, force: true, maxRetries: 3 })
      console.log(`${part}: ${steps} steps passed`)
      process.exit(0)
    }
  }
  return w
}

/** When the app doesn't end, its last words say how far it came. */
export const sayHowItEnds = (app) => app.evaluate(({ app }) => {
  const from = Date.now()
  const say = (what) => console.error(`[end] ${what} after ${Date.now() - from} ms`)
  for (const e of ['before-quit', 'window-all-closed', 'will-quit', 'quit']) app.on(e, () => say(e))
  app.on('browser-window-created', () => say('a new window'))
  process.on('exit', () => say('exit'))
  if (process.platform !== 'win32') return
  // Ending a terminal is a call into Windows, on the thread that everything else waits for.
  const { createRequire } = process.getBuiltinModule('node:module')
  const { WindowsPtyAgent } = createRequire(`${app.getAppPath()}/package.json`)('node-pty/lib/windowsPtyAgent.js')
  const kill = WindowsPtyAgent.prototype.kill
  WindowsPtyAgent.prototype.kill = function () {
    say(`terminal ${this._innerPid}: ends, ${this._pendingPtyInfo ? 'not connected yet' : 'connected'}`)
    kill.call(this)
    say(`terminal ${this._innerPid}: told`)
  }
  const gone = WindowsPtyAgent.prototype._$onProcessExit
  WindowsPtyAgent.prototype._$onProcessExit = function (code) {
    say(`terminal ${this._innerPid}: gone with ${code}`)
    gone.call(this, code)
  }
})

/** Subagents of this agent: one still works and has one of its own, one is done. */
export function helpers(state, s, cwd) {
  const folder = join(state, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), s.sessionId, 'subagents')
  mkdirSync(folder, { recursive: true })
  const add = (id, meta, task, answer) => {
    writeFileSync(join(folder, `agent-${id}.meta.json`), JSON.stringify({ agentType: 'Explore', spawnDepth: 1, ...meta }))
    const line = (type, content, n) => JSON.stringify({ type, uuid: `${id}-${n}`, parentUuid: n ? `${id}-${n - 1}` : null, isSidechain: true, agentId: id, sessionId: s.sessionId, cwd, origin: { kind: 'agent' }, message: { role: type, content } })
    writeFileSync(join(folder, `agent-${id}.jsonl`), [line('user', task, 0), line('assistant', [{ type: 'text', text: answer }], 1)].join('\n') + '\n')
  }
  add('a1a1a1a1', { description: 'Find every caller' }, 'List the callers of formatPrice', 'Looking at the cart first.')
  add('b2b2b2b2', { description: 'Check the cart page', parentAgentId: 'a1a1a1a1', spawnDepth: 2 }, 'Read cart.ts', 'It calls formatPrice twice.')
  add('c3c3c3c3', { description: 'Read the currency docs', finished: true }, 'Read the docs', 'The docs say EUR is the default.')
}

/** What Claude Code would have written to disk for this agent. */
function conversation(state, s, cwd, waiting = false) {
  const folder = join(state, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))
  mkdirSync(folder, { recursive: true })
  const file = join(folder, `${s.sessionId}.jsonl`)
  let last = null
  let n = 0
  const add = (type, content, more = {}) => {
    const uuid = `${s.id}-${++n}`
    appendFileSync(file, JSON.stringify({
      type, uuid, parentUuid: last, sessionId: s.sessionId, cwd, timestamp: new Date(Date.now() - 86400000).toISOString(), ...more,
      message: { role: type, content, ...(type === 'assistant' ? { model: 'claude-opus-5-6', usage: { input_tokens: 12, cache_read_input_tokens: 58000, output_tokens: 700 } } : {}) }
    }) + '\n')
    last = uuid
  }
  const use = (id, name, input, result, toolUseResult) => {
    add('assistant', [{ type: 'tool_use', id, name, input }])
    if (result !== undefined) add('user', [{ type: 'tool_result', tool_use_id: id, content: result }], { toolUseResult })
  }
  if (waiting) {
    add('user', 'The checkout test fails about one time in five. Find out why.')
    add('assistant', [{ type: 'text', text: 'I\'ll run it a few times to see how it fails.' }])
    use('w1', 'Bash', { command: 'npm test -- checkout', description: 'Run the checkout test' })
    return
  }
  add('user', 'Add a currency argument to formatPrice', { permissionMode: 'acceptEdits' })
  add('assistant', [{ type: 'thinking', thinking: 'The cache key may need the currency too.', signature: 'x' }])
  add('assistant', [{ type: 'text', text: 'I\'ll check where it is used first.' }])
  use('t1', 'Grep', { pattern: 'formatPrice', path: 'src' }, 'src/price.ts\nsrc/price.test.ts')
  use('t2', 'Read', { file_path: join(cwd, 'src/price.ts') }, PRICE)
  use('t0', 'TodoWrite', { todos: [{ content: 'Add the argument', status: 'completed' }, { content: 'Add it to the cache key', status: 'completed' }, { content: 'Test other currencies', status: 'in_progress' }] }, 'ok')
  use('t3', 'Edit', { file_path: join(cwd, 'src/price.ts') }, 'done', {
    structuredPatch: [{ lines: [' /** Formats a price for display. */', '-export function formatPrice(product: Product): string {', "+export function formatPrice(product: Product, currency = 'EUR'): string {", '-  const key = `${product.id}:${product.cents}`', '+  const key = `${product.id}:${product.cents}:${currency}`'] }]
  })
  use('t4', 'Bash', { command: 'npm test', description: 'Run the tests' }, 'Test Files  4 passed (4)\n     Tests  31 passed (31)')
  add('assistant', [{ type: 'text', text: '`formatPrice` now takes a currency and defaults to `EUR`, so existing calls keep working.\n\n- The **cache key** includes the currency. Without that, a price in dollars could come back in euros.\n- Prices are written the French way: `1 234,50 €`.\n\n```ts\nformatPrice(product, \'USD\')\n```\n\nShould the amount follow the customer\'s language too?' }])
}
