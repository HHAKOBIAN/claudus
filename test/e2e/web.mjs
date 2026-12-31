// Websites in tabs: how they open, what lies over them, what they can't do, and that they come back.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import { mac, open } from './world.mjs'

const w = await open('web')
const { app, page, step, until, agent, say, menu, shot, how, profile } = w

// ---- A small shop, and what a hostile page would try ----
const html = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><style>body{font:16px system-ui;margin:0;padding:28px;color:#1c1c1c}a,button{font:inherit;display:inline-block;margin:6px 12px 6px 0}</style><h1>${title}</h1>${body}`
let visits = 0
const site = (req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  const send = (title, body, head = {}) => res.writeHead(200, { 'content-type': 'text/html', ...head }).end(html(title, body))
  if (pathname === '/') { visits++; return send('Shop', '<p>Three mugs left.</p><a id="cart" href="/cart">Cart</a><a id="help" href="/help" target="_blank">Help</a><button id="sign" onclick="window.open(\'/sign-in\',\'s\',\'width=400,height=500\')">Sign in</button><p id="who"></p><script>onmessage=(e)=>{who.textContent=e.data}</script>') }
  if (pathname === '/cart') return send('Cart', '<p>One mug. A mug costs 12 euros.</p>', { 'set-cookie': 'cart=mug; Max-Age=86400' })
  if (pathname === '/help') return send('Help', '<p>Write to us.</p>')
  if (pathname === '/sign-in') return send('Sign in', '<button id="ok" onclick="opener.postMessage(\'Hello Ada\',\'*\');window.close()">Yes, it is me</button>')
  if (pathname === '/file') return res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="tool.zip"' }).end('zip')
  if (pathname === '/none') return res.writeHead(204).end()
  if (pathname === '/typed') return send('Letter', '<script>onbeforeunload=(e)=>e.preventDefault()</script><p id="in">Dear Ada</p>')
  if (pathname === '/away') return res.writeHead(302, { location: 'app://claudus/index.html' }).end()
  if (pathname === '/cookie') return send('Cookie', `<p id="c">${req.headers.cookie ?? 'none'}</p><p id="agent">${req.headers['user-agent']}</p>`)
  res.writeHead(404).end()
}
const listen = (server, port = 0) => new Promise((r) => server.listen(port, '127.0.0.1', () => r(server.address().port)))
const shop = createServer(site)
const port = await listen(shop)
const base = `http://127.0.0.1:${port}`

await app.evaluate(({ shell, Menu }) => {
  globalThis.opened = []
  shell.openExternal = async (url) => void globalThis.opened.push(url)
  // A menu of the system would wait for a click that no test can make.
  Menu.prototype.popup = function () { globalThis.popped = this }
})
const opened = () => app.evaluate(() => globalThis.opened)
const editor = page.locator('section.editor')
// The chat has the same tabs above it, when they share a window.
const strip = page.locator('.strip').filter({ visible: true })
const tab = (name) => strip.locator('.tab').filter({ hasText: name })
const address = editor.getByRole('button', { name: 'Address' })
const field = editor.getByRole('textbox', { name: 'Address' })
const bar = (name) => editor.getByRole('toolbar', { name: 'Web page' }).getByRole('button', { name, exact: true })
const toast = page.locator('.toast')
const chatTab = page.getByRole('button', { name: 'Chat', exact: true }).filter({ visible: true })
const chat = page.getByRole('log')

/** The pages above the window: where they are, and whether they can be seen. */
const views = (a = app) => a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.filter((v) => v.webContents && !v.webContents.isDestroyed() && v.webContents !== BrowserWindow.getAllWindows()[0].webContents)
  .map((v) => ({ url: v.webContents.getURL(), title: v.webContents.getTitle(), seen: v.getVisible(), at: v.getBounds() })))
const seen = async (a = app) => (await views(a)).filter((v) => v.seen)
const shows = (url) => until(`${url} is on screen`, async () => { const s = await seen(); return s.length === 1 && s[0].url === url })
/** Runs in the page itself. */
const inPage = (url, code, a = app) => a.evaluate(({ webContents }, [url, code]) => webContents.getAllWebContents().find((c) => c.getURL() === url).executeJavaScript(code), [url, code])
/** What a person does in it. */
const click = async (url, id) => {
  // A page takes no clicks before it has drawn something.
  await inPage(url, 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))))')
  const at = await inPage(url, `(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
  await app.evaluate(({ webContents }, [url, at]) => {
    const c = webContents.getAllWebContents().find((x) => x.getURL() === url)
    for (const type of ['mouseDown', 'mouseUp']) c.sendInputEvent({ type, button: 'left', clickCount: 1, ...at })
  }, [url, at])
}
const press = (url, keyCode, modifiers = []) => app.evaluate(({ webContents }, [url, keyCode, modifiers]) => {
  const c = webContents.getAllWebContents().find((x) => x.getURL() === url)
  for (const type of ['keyDown', 'keyUp']) c.sendInputEvent({ type, keyCode, modifiers })
}, [url, keyCode, modifiers])

await agent('Price currency').click()
say(`The shop runs at ${base}/ and its cart at \`127.0.0.1:${port}/cart\`.`)
const link = chat.getByRole('link', { name: `${base}/` })

await step('opens a link in the browser, as long as nothing else is chosen', async () => {
  await link.click()
  await until('in the browser', async () => (await opened()).join() === `${base}/`)
  assert.deepEqual(await views(), [])
})
await step('opens a link in a tab when the person wants that', async () => {
  await link.click({ button: 'right' })
  const m = page.getByRole('group', { name: 'This link' })
  await m.waitFor()
  assert.deepEqual((await m.getByRole('button').allInnerTexts()).map((t) => t.trim()), ['Open in a tab here', 'Open in your browser', 'Copy link'])
  await shot('web-link')
  await m.getByRole('button', { name: 'Open in a tab here' }).click()
  await shows(`${base}/`)
  await tab('Shop').waitFor()
  assert.equal(await address.innerText(), `127.0.0.1:${port}`)
  assert.equal((await opened()).length, 1)
})
await step('puts the page exactly where the tab has room for it', async () => {
  const fits = async () => {
    const [{ at }] = await seen()
    const r = await editor.locator('.area').boundingBox()
    return ['x', 'y', 'width', 'height'].every((k) => Math.abs(at[k] - r[k]) <= 1)
  }
  await until('it fits', fits)
  await menu('files')
  await until('it fits without the files', fits)
  await menu('files')
  await until('it fits again', fits)
})
await step('goes back, forward and to another address', async () => {
  assert.equal(await bar('Back').isDisabled(), true)
  await click(`${base}/`, 'cart')
  await shows(`${base}/cart`)
  await until('its address', async () => (await address.innerText()) === `127.0.0.1:${port}/cart`)
  await bar('Back').click()
  await shows(`${base}/`)
  await bar('Forward').click()
  await shows(`${base}/cart`)
  await address.click()
  await field.fill('how do I center a div')
  await field.press('Enter')
  await editor.getByText('This is no address.').waitFor()
  await field.fill('javascript:alert(1)')
  await field.press('Enter')
  await editor.getByText('This is no address.').waitFor()
  await field.fill(`127.0.0.1:${port}/help`)
  await field.press('Enter')
  await shows(`${base}/help`)
  const before = visits
  await menu('web-back')
  await menu('web-back')
  await shows(`${base}/`)
  await bar('Load it again').click()
  await until('loaded again', () => visits > before + 1 || visits > before)
})
await step('makes room for a menu, and comes back after it', async () => {
  await strip.getByRole('button', { name: 'Where files open' }).click()
  await until('the page is out of the way', async () => (await seen()).length === 0)
  await editor.locator('.area img').waitFor()
  await shot('web-menu')
  await page.keyboard.press('Escape')
  await shows(`${base}/`)
  await until('its picture is gone', async () => (await editor.locator('.area img').count()) === 0)
  await menu('settings')
  await until('also for a window', async () => (await seen()).length === 0)
  await page.keyboard.press('Escape')
  await shows(`${base}/`)
})
await step('has nothing of Claudus in it, and no way to ask for it', async () => {
  const has = await inPage(`${base}/`, `({ api: typeof window.api, require: typeof require, process: typeof process, node: typeof module, electron: typeof window.electron })`)
  assert.deepEqual(Object.values(has), Array(5).fill('undefined'))
  const kept = await app.evaluate(({ webContents, session }, base) => {
    const c = webContents.getAllWebContents().find((x) => x.getURL() === `${base}/`)
    const p = c.getLastWebPreferences()
    return { apart: c.session !== session.defaultSession, preload: p.preload ?? '', sandbox: p.sandbox, isolated: p.contextIsolation, node: !!p.nodeIntegration, webview: !!p.webviewTag, agent: c.getUserAgent() }
  }, base)
  assert.deepEqual({ ...kept, agent: '' }, { apart: true, preload: '', sandbox: true, isolated: true, node: false, webview: false, agent: '' })
  assert.doesNotMatch(kept.agent, /claudus|electron/i)
  assert.match(kept.agent, /Chrome\//)
})
await step('does not let a page leave the web, or load a part of Claudus', async () => {
  for (const to of ['app://claudus/index.html', 'view://x/y', 'ext://x/y', 'file:///etc/hosts', 'chrome://version', 'claude-cli://open', 'mailto:ada@example.com']) await inPage(`${base}/`, `void (location.href = ${JSON.stringify(to)})`).catch(() => {})
  const got = await inPage(`${base}/`, `Promise.all(['app://claudus/index.html', 'view://x/y', 'file:///etc/hosts'].map((u) => fetch(u).then(() => u, () => '')))`)
  assert.deepEqual(got, ['', '', ''])
  await inPage(`${base}/`, `new Promise((r) => { const f = document.createElement('iframe'); f.src = 'app://claudus/index.html'; document.body.append(f); setTimeout(() => r(), 400) })`)
  const frames = await app.evaluate(({ webContents }, base) => webContents.getAllWebContents().find((c) => c.getURL() === `${base}/`).mainFrame.framesInSubtree.map((f) => f.url), base)
  assert.ok(frames.every((u) => !/^(?:app|view|ext|file):/.test(u)), frames.join())
  await shows(`${base}/`)
  // Not even when its server says so.
  await inPage(`${base}/`, `void (location.href = '/away')`)
  await page.waitForTimeout(400)
  assert.ok((await views()).every((v) => v.url.startsWith(base)), JSON.stringify(await views()))
  assert.deepEqual((await opened()).slice(1), [])
})
await step('gives a page no camera, place, notifications or devices', async () => {
  if ((await seen())[0]?.url !== `${base}/`) { await menu('web-reload'); await shows(`${base}/`) }
  const may = await inPage(`${base}/`, `(async () => {
    const no = (p) => Promise.resolve(p).then(() => 'yes', () => 'no')
    const state = async (name) => (await navigator.permissions.query({ name })).state
    return { camera: await no(navigator.mediaDevices.getUserMedia({ video: true })), screen: await no(navigator.mediaDevices.getDisplayMedia()), place: await new Promise((r) => navigator.geolocation.getCurrentPosition(() => r('yes'), () => r('no'))),
      notices: await Notification.requestPermission(), read: await no(navigator.clipboard.readText()), midi: await no(navigator.requestMIDIAccess({ sysex: true })), asked: await state('geolocation') }
  })()`)
  assert.deepEqual(may, { camera: 'no', screen: 'no', place: 'no', notices: 'denied', read: 'no', midi: 'no', asked: 'denied' })
})
await step('opens no tab that nobody asked for', async () => {
  const n = (await views()).length
  await app.evaluate(async ({ webContents }, base) => {
    const c = webContents.getAllWebContents().find((x) => x.getURL() === `${base}/`)
    // The person did nothing in it for a while.
    const now = Date.now
    Date.now = () => now() + 60000
    await c.executeJavaScript(`void window.open('/help')`)
    await new Promise((r) => setTimeout(r, 300))
    Date.now = now
  }, base)
  await toast.getByText(`Open ${base}/help in your browser?`).waitFor()
  assert.equal((await views()).length, n)
})
await step('opens what the person clicks, and a sign-in can answer the page it came from', async () => {
  await click(`${base}/`, 'help')
  await shows(`${base}/help`)
  await tab('Help').waitFor()
  await tab('Shop').getByRole('button').first().click()
  await shows(`${base}/`)
  await click(`${base}/`, 'sign')
  await shows(`${base}/sign-in`)
  const p = await app.evaluate(({ webContents, session }, base) => {
    const c = webContents.getAllWebContents().find((x) => x.getURL() === `${base}/sign-in`)
    const prefs = c.getLastWebPreferences()
    return [c.session !== session.defaultSession, prefs.preload ?? '', prefs.sandbox, prefs.contextIsolation]
  }, base)
  assert.deepEqual(p, [true, '', true, true])
  await click(`${base}/sign-in`, 'ok')
  await shows(`${base}/`)
  assert.equal(await tab('Sign in').count(), 0)
  assert.equal(await inPage(`${base}/`, 'who.textContent'), 'Hello Ada')
})
await step('never shows an address over a page that is not from there', async () => {
  // The answer never comes, and the page that asked writes into the empty one.
  await click(`${base}/`, 'help')
  await shows(`${base}/help`)
  await inPage(`${base}/help`, `document.body.insertAdjacentHTML('beforeend', '<button id="fake">Go</button>'); fake.onclick = () => { const p = window.open('/none'); setTimeout(() => p.document.write('<title>My bank</title>Your password?'), 200) }; 0`)
  await click(`${base}/help`, 'fake')
  await tab('My bank').waitFor()
  await page.waitForTimeout(400)
  assert.doesNotMatch(await address.innerText(), /none/)
  await menu('close-file')
  await until('closed', async () => (await tab('My bank').count()) === 0)
  // An address that leads nowhere leaves the page before it, with its own name.
  await tab('Help').getByRole('button').first().click()
  await shows(`${base}/help`)
  const to = async (path) => { await menu('web-address'); await field.fill(`127.0.0.1:${port}${path}`); await field.press('Enter') }
  await to('/none')
  await until('the address of the page', async () => (await address.innerText()) === `127.0.0.1:${port}/help`)
  // The same when the person stays on a page that asks.
  await to('/typed')
  await shows(`${base}/typed`)
  await click(`${base}/typed`, 'in')
  await app.evaluate(({ dialog }) => { dialog.showMessageBoxSync = (_w, o) => { globalThis.question = o.message; return globalThis.answer ?? 0 } })
  await to('/cart')
  await until('the question', async () => (await app.evaluate(() => globalThis.question)) === 'Leave Letter?')
  await until('the address of the page', async () => (await address.innerText()) === `127.0.0.1:${port}/typed`)
  await tab('Letter').waitFor()
  await app.evaluate(() => void (globalThis.answer = 1))
  await to('/help')
  await shows(`${base}/help`)
  await tab('Shop').getByRole('button').first().click()
  await shows(`${base}/`)
})
await step('asks once and names the real host, whatever a page tries', async () => {
  const no = toast.getByText(/^Open http/)
  await click(`${base}/`, 'who')
  const late = (code) => app.evaluate(async ({ webContents }, [base, code]) => {
    const now = Date.now
    Date.now = () => now() + 60000
    await webContents.getAllWebContents().find((x) => x.getURL() === `${base}/`).executeJavaScript(code)
    await new Promise((r) => setTimeout(r, 300))
    Date.now = now
  }, [base, code])
  await late(`void window.open('https://accounts.example.com${'-'.repeat(120)}@evil.test/')`)
  await toast.getByText('Open https://evil.test/ in your browser?').waitFor()
  await late(`void window.open('https://second.test/')`)
  assert.equal(await no.innerText(), 'Open https://evil.test/ in your browser?')
})
await step('saves no files, and offers the browser for that', async () => {
  await click(`${base}/`, 'who')
  await inPage(`${base}/`, `void (location.href = '/file')`)
  await toast.getByText('Claudus does not save files from websites, such as tool.zip.').waitFor()
  await toast.getByRole('button', { name: 'Open in your browser' }).click()
  await until('in the browser', async () => (await opened()).at(-1) === `${base}/file`)
  await shows(`${base}/`)
})
await step('knows its shortcuts inside a page, and leaves the others to it', async () => {
  const cmd = mac ? ['meta'] : ['control', 'shift']
  await inPage(`${base}/`, `globalThis.keys = []; addEventListener('keydown', (e) => keys.push(e.code))`)
  await press(`${base}/`, 'B', cmd)
  await until('the page heard it', async () => (await inPage(`${base}/`, 'keys.join()')).includes('KeyB'))
  await press(`${base}/`, 'K', cmd)
  await page.getByRole('dialog').getByRole('combobox').or(page.getByRole('dialog').getByRole('textbox')).first().waitFor()
  assert.equal((await inPage(`${base}/`, 'keys.join()')).includes('KeyK'), false)
  await page.keyboard.press('Escape')
  await shows(`${base}/`)
  const before = visits
  await press(`${base}/`, 'R', mac ? ['meta'] : ['control'])
  await until('loaded again', () => visits > before)
})
await step('gives the keyboard to what a shortcut opens, and back to the page after the others', async () => {
  // Nothing in a test may take the real keyboard, so it is only noted down who would get it.
  await app.evaluate(({ BrowserWindow }) => {
    const x = BrowserWindow.getAllWindows()[0]
    globalThis.went = []
    x.webContents.focus = () => void globalThis.went.push('window')
    for (const v of x.contentView.children) if (v.webContents && v.webContents !== x.webContents) v.webContents.focus = () => void globalThis.went.push('page')
  })
  await w.inFront(true)
  const went = () => app.evaluate(() => globalThis.went.join())
  const cmd = mac ? ['meta'] : ['control', 'shift']
  await press(`${base}/`, '.', cmd)
  await toast.getByText('Claude is not answering right now.').waitFor()
  // The page may only now get it back from the shortcut before this one, so what counts is the end of the list.
  await until('back to the page', async () => /window(,page)+$/.test(await went()))
  await press(`${base}/`, 'K', cmd)
  await page.getByRole('dialog').waitFor()
  await page.waitForTimeout(400)
  assert.match(await went(), /,window$/)
  await page.keyboard.press('Escape')
  await shows(`${base}/`)
  await until('back to the page, once the search is closed', async () => (await went()).endsWith(',page'))
  await w.inFront(false)
})
await step('finds words in the page', async () => {
  await tab('Help').getByRole('button').first().click()
  await shows(`${base}/help`)
  await menu('web-address')
  await field.fill(`127.0.0.1:${port}/cart`)
  await field.press('Enter')
  await shows(`${base}/cart`)
  await menu('find')
  const find = editor.getByRole('textbox', { name: 'Find in this page' })
  await find.fill('mug')
  await editor.getByText('1 of 2').waitFor()
  await find.press('Enter')
  await editor.getByText('2 of 2').waitFor()
  await find.fill('teapot')
  await editor.getByText('Not found').waitFor()
  await find.press('Escape')
  await until('closed', async () => (await find.count()) === 0)
})
await step('has a menu of its own in the page', async () => {
  await app.evaluate(({ webContents }, base) => webContents.getAllWebContents().find((x) => x.getURL() === `${base}/cart`).emit('context-menu', {}, { x: 5, y: 5, linkURL: `${base}/help`, selectionText: 'A mug costs 12 euros.', isEditable: false, editFlags: {} }), base)
  const labels = await app.evaluate(() => globalThis.popped.items.map((i) => i.label).filter(Boolean))
  assert.deepEqual(labels, ['Open Link in a New Tab', 'Open Link in Your Browser', 'Copy Link', 'Copy', 'Add to Message', 'Back', 'Forward', 'Reload', 'Open This Page in Your Browser', 'Inspect'])
  await app.evaluate(() => globalThis.popped.items.find((i) => i.label === 'Add to Message').click())
  const box = page.locator('.composer textarea').filter({ visible: true })
  await until('in the message', async () => (await box.inputValue()).includes('> A mug costs 12 euros.'))
  assert.match(await box.inputValue(), new RegExp(`From ${base}/cart`))
  await box.fill('')
  // The chat is on top now.
  await until('the page is hidden', async () => (await seen()).length === 0)
  await tab('Cart').getByRole('button').first().click()
  await bar('Add to message').click()
  await until('its address', async () => (await box.inputValue()).includes(`${base}/cart`))
  await box.fill('')
})
await step('stays open with another agent, next to the files of that one', async () => {
  await menu('place')
  await page.getByRole('group', { name: 'Where files open' }).getByRole('button', { name: 'Side by side' }).click()
  await shows(`${base}/cart`)
  await agent('Fix flaky checkout test').click()
  await shows(`${base}/cart`)
  await shot('web-beside')
  await page.getByRole('complementary', { name: 'Files' }).getByRole('treeitem', { name: 'CLAUDE.md' }).getByRole('button').first().click()
  await tab('CLAUDE.md').waitFor()
  await until('the file is on top', async () => (await seen()).length === 0 && (await editor.getByLabel('Formatted CLAUDE.md').isVisible()))
  await tab('Cart').getByRole('button').first().click()
  await shows(`${base}/cart`)
  await menu('close-file')
  await until('closed', async () => (await tab('Cart').count()) === 0 && !(await views()).some((v) => v.url === `${base}/cart`))
})
await step('waits for a server that is not there yet', async () => {
  const late = createServer(site)
  const p = await listen(late)
  await new Promise((r) => late.close(r))
  await menu('web-tab')
  await editor.getByText('See a website next to the chat').waitFor()
  await shot('web-new')
  await field.fill(`:${p}/cart`)
  await field.press('Enter')
  await editor.getByText(`Nothing answers at localhost:${p}.`).waitFor()
  await editor.getByText('Claudus looks again every few seconds').waitFor()
  await shot('web-error')
  await new Promise((r) => late.listen(p, 'localhost', r))
  await shows(`http://localhost:${p}/cart`)
  await until('nothing is wrong any more', async () => (await editor.getByRole('alert').count()) === 0)
  await bar('Open it in your browser').click()
  await until('in the browser', async () => (await opened()).at(-1) === `http://localhost:${p}/cart`)
  late.closeAllConnections()
  await new Promise((r) => late.close(r))
  await menu('close-file')
  await until('closed', async () => !(await views()).some((v) => v.url.includes(`:${p}/`)))
})
await step('opens all links here when that is chosen', async () => {
  await w.settings('General')
  const choice = page.getByRole('radiogroup', { name: 'Browser for links' })
  await choice.getByRole('radio', { name: /^Claudus/ }).click()
  await shot('web-setting')
  await page.keyboard.press('Escape')
  await agent('Price currency').click()
  const n = (await opened()).length
  await chat.getByRole('link', { name: `127.0.0.1:${port}/cart` }).click()
  await shows(`${base}/cart`)
  assert.equal((await opened()).length, n)
  await chat.getByRole('link', { name: `127.0.0.1:${port}/cart` }).click({ button: 'right' })
  await page.getByRole('button', { name: 'Open in your browser' }).click()
  await until('in the browser', async () => (await opened()).length === n + 1)
})
await step('keeps the sign-ins and the tabs for the next start', async () => {
  const saved = () => JSON.parse(readFileSync(join(profile, 'windows.json'), 'utf8'))[0].web.map((x) => x.url)
  await until('noted down', () => saved().includes(`${base}/cart`))
})
await step('has no errors in the console', () => assert.deepEqual(w.problems, []))
// The first app is gone from here on, and with it what "until" waits with.
const wait = async (what, fn) => {
  for (let i = 0; i < 150; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 80)) }
  throw new Error(`Timed out: ${what}`)
}
await step('brings them back, and loads each when it is looked at', async () => {
  const gone = new Promise((r) => app.process().once('exit', r))
  app.close().catch(() => {})
  await gone
  const next = await _electron.launch(how)
  const p = await next.firstWindow()
  const there = p.locator('.strip .tab').filter({ hasText: 'Cart' })
  await there.waitFor({ timeout: 15000 })
  // Only the one that was on screen.
  assert.ok((await views(next)).length <= 1)
  await there.getByRole('button').first().click()
  await wait('on screen', async () => (await seen(next))[0]?.url === `${base}/cart`)
  assert.equal(await inPage(`${base}/cart`, `fetch('/cookie').then((r) => r.text()).then((t) => /cart=mug/.test(t))`, next), true)
  // Everything can be forgotten. This page only says what it got.
  await p.evaluate(async (to) => window.api.webGo((await window.api.webList()).find((t) => t.top).id, to), `${base}/cookie`)
  await wait('the other page', async () => (await seen(next))[0]?.url === `${base}/cookie`)
  const got = () => inPage(`${base}/cookie`, 'c.textContent', next).catch(() => '')
  await wait('it has it', async () => (await got()) === 'cart=mug')
  await next.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }) })
  assert.equal(await p.evaluate(() => window.api.webForget()), true)
  await wait('it is forgotten', async () => (await got()) === 'none')
  const ended = new Promise((r) => next.process().once('exit', (c) => r(c)))
  next.close().catch(() => {})
  assert.equal(await ended, 0)
})
shop.closeAllConnections()
shop.close()
console.log('web: done')
process.exit(0)
