// Pictures, PDFs and pages in a tab, and what a page there can't do.
import assert from 'node:assert/strict'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pdf, png } from './pictures.mjs'
import { open } from './world.mjs'

const w = await open('viewer')
const { app, page, step, until, agent, say, did, menu, shot, tree, at, editorText } = w
const chat = page.getByRole('log')
const files = page.getByRole('complementary', { name: 'Files' })
const editor = page.locator('section.editor')
const picture = (name) => editor.getByLabel(`Picture ${name}`)
const zoom = editor.getByRole('group', { name: 'Zoom' }).filter({ visible: true })
const cards = page.getByRole('list', { name: 'Files from Claude' })
const card = (name) => cards.getByRole('listitem').filter({ hasText: name })
const chatTab = page.getByRole('button', { name: 'Chat', exact: true }).filter({ visible: true })
const inTree = (name) => files.getByRole('treeitem', { name }).getByRole('button').first()
const frames = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.mainFrame.framesInSubtree.map((f) => f.url))
const inPage = (name) => page.frameLocator(`iframe[title="${name}"]`)
await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (url) => void globalThis.opened.push(url) })
const opened = () => app.evaluate(() => globalThis.opened)

mkdirSync(at('out')); mkdirSync(join(tree, 'site')); mkdirSync(join(tree, 'art'))
writeFileSync(join(tree, 'art/logo.png'), png(1600, 900))
writeFileSync(join(tree, 'art/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#d97757"/></svg>\n')
writeFileSync(join(tree, 'art/broken.png'), 'not a picture')
writeFileSync(join(tree, 'art/film.mp4'), Buffer.alloc(3000))
const report = at('out/Report.pdf')
writeFileSync(report, pdf('Sales went up', 'Second page'))

await step('shows a picture from the list of files, and not an error', async () => {
  await agent('Price currency').click()
  await inTree('art').click()
  await inTree('logo.png').click()
  await picture('logo.png').locator('img').waitFor()
  await zoom.getByText('1600 × 900').waitFor()
  await editor.getByText(/ KB$|bytes$/).waitFor()
  assert.equal(await editor.getByRole('button', { name: 'Show changes' }).count(), 0)
  await shot('picture')
})
await step('makes it larger and smaller, also with the keyboard', async () => {
  const width = async () => Math.round((await picture('logo.png').locator('img').boundingBox()).width)
  const fits = await width()
  assert.ok(fits < 1600 && fits <= (await picture('logo.png').boundingBox()).width)
  await until('the keyboard is there', () => page.evaluate(() => document.activeElement?.classList.contains('area')))
  await page.keyboard.press('1')
  await until('its own size', async () => (await width()) === 1600)
  await zoom.getByRole('button', { name: 'Larger' }).click()
  await until('larger', async () => (await width()) === 2400)
  await zoom.getByRole('button', { name: 'Fit' }).click()
  await until('all of it', async () => (await width()) === fits)
})
await step('shows the new version when Claude changes it, and says when it is damaged', async () => {
  writeFileSync(join(tree, 'art/logo.png'), png(320, 200))
  await zoom.getByText('320 × 200').waitFor()
  await inTree('broken.png').click()
  await editor.getByText("This picture can't be shown.").waitFor()
  writeFileSync(join(tree, 'art/broken.png'), png(64, 64))
  await zoom.getByText('64 × 64').waitFor()
  rmSync(join(tree, 'art/broken.png'))
  await until('its tab is gone', async () => (await page.locator('.strip').getByRole('button', { name: 'broken.png', exact: true }).count()) === 0)
})
await step('shows a drawing, and its code when wanted', async () => {
  await inTree('icon.svg').click()
  await picture('icon.svg').locator('img').waitFor()
  await editor.getByRole('radio', { name: 'Code' }).click()
  await until('its text', async () => (await editorText()).includes('<circle'))
  await editor.getByRole('radio', { name: 'Picture' }).click()
  await picture('icon.svg').locator('img').waitFor()
})
await step('offers the file manager for what it cannot show', async () => {
  await inTree('film.mp4').click()
  await page.locator('.toast').getByText('This is a binary file').waitFor()
  await page.locator('.toast').getByRole('button', { name: /^Show in/ }).click()
  await until('shown', async () => /film\.mp4$/.test((await w.shown()).at(-1)?.[1] ?? ''))
})
await step('opens a PDF from the chat', async () => {
  await chatTab.click()
  say(`Your report is ready: \`${report}\`.`)
  await card('Report.pdf').getByRole('button', { name: 'Open', exact: true }).click()
  await editor.locator('iframe[title="Report.pdf"]').waitFor()
  await until('the reader', async () => (await frames()).some((u) => u.startsWith('chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/')))
  await page.waitForTimeout(1200)
  await shot('pdf')
  await editor.getByRole('button', { name: 'Save a copy…' }).waitFor()
})

let asked = 0
const server = createServer((_, r) => { asked++; r.setHeader('access-control-allow-origin', '*'); r.end('x') }).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const out = `http://127.0.0.1:${server.address().port}/`
await step('shows a page with its own parts, and its code', async () => {
  writeFileSync(join(tree, 'site/style.css'), 'h1 { color: rgb(1, 2, 3) }\n')
  writeFileSync(join(tree, 'site/app.js'), "document.querySelector('p').textContent = 'The script ran'\n")
  writeFileSync(join(tree, 'site/index.html'), `<!doctype html><title>Shop</title><link rel="stylesheet" href="style.css"><h1>The shop</h1><p>No script</p><a href="https://example.com/away">Away</a> <a href="https://example.com/new" target="_blank">New</a>
<script src="https://cdn.example.com/x.js"></script><script src="app.js"></script>
<script>
  const tries = {
    secret: () => fetch('/CLAUDE.md'), other: () => fetch('view://0000/x'), net: () => fetch('${out}'), app: () => fetch('app://claudus/index.html'),
    top: () => window.top.document.title, api: () => window.top.api.settings(), store: () => (localStorage.setItem('a', '1'), Promise.reject(localStorage.getItem('a')))
  }
  window.got = {}
  for (const [k, f] of Object.entries(tries)) { try { Promise.resolve(f()).then((v) => (got[k] = 'got it'), (e) => (got[k] = 'no: ' + e)) } catch (e) { got[k] = 'no: ' + e.name } }
  new Image().src = '${out}'
</script>`)
  w.expected.push(/Content Security Policy|violates|Failed to load|Not allowed|net::ERR|URL scheme|CORS|SecurityError/)
  await inTree('site').click()
  await inTree('index.html').click()
  await until('its text', async () => (await editorText()).includes('The shop'))
  await editor.getByRole('radio', { name: 'Page' }).click()
  await inPage('index.html').getByText('The script ran').waitFor()
  assert.equal(await inPage('index.html').locator('h1').evaluate((e) => getComputedStyle(e).color), 'rgb(1, 2, 3)')
  await shot('page')
})
await step('keeps a page away from files, the app and the internet', async () => {
  const got = () => inPage('index.html').locator('h1').evaluate(() => window.got)
  await until('all tried', async () => Object.keys(await got()).length === 7)
  const all = await got()
  for (const k of ['secret', 'other', 'net', 'app', 'top', 'api']) assert.match(all[k], /^no/, `${k}: ${all[k]}`)
  assert.equal(all.store, 'no: 1', 'it can remember things')
  assert.equal(asked, 0, 'nothing left this computer')
  assert.equal(await inPage('index.html').locator('h1').evaluate(() => typeof window.api), 'undefined')
  await editor.getByText('This page wants to load parts from cdn.example.com.').waitFor()
})
await step('asks before a link of a page opens the browser', async () => {
  for (const [name, url] of [['Away', 'https://example.com/away'], ['New', 'https://example.com/new']]) {
    await inPage('index.html').getByRole('link', { name }).click()
    await page.locator('.toast').getByText(`Open ${url} in your browser?`).waitFor()
    assert.ok(!(await opened()).includes(url))
    await inPage('index.html').getByText('The shop').waitFor()
    await page.locator('.toast').getByRole('button', { name: 'Open', exact: true }).click()
    await until('opened', async () => (await opened()).includes(url))
  }
})
await step('never loads a website in a tab, even if a page gets around the question', async () => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.removeAllListeners('will-frame-navigate'))
  await page.evaluate((url) => { const f = document.createElement('iframe'); f.src = url; f.id = 'website'; document.body.append(f) }, out)
  await page.waitForTimeout(500)
  assert.equal(asked, 0)
  await page.evaluate(() => document.getElementById('website').remove())
})
await step('loads from elsewhere once that is allowed', async () => {
  const rules = () => inPage('index.html').locator('h1').evaluate(() => fetch('https://127.0.0.1:1/').then(() => '', (e) => String(e)))
  await editor.getByRole('button', { name: 'Load them' }).click()
  await editor.getByText('This page wants to load').waitFor({ state: 'detached' })
  await inPage('index.html').getByText('The script ran').waitFor()
  assert.match(await rules(), /Failed to fetch/)
})
await step('opens a page that Claude published in a tab, and its newer version in the same one', async () => {
  const url = 'https://claude.ai/artifact/0b1c2d3e-aaaa-4bbb-8ccc-123456789012'
  await chatTab.click()
  did('a1', 'mcp__claude-artifacts__publish_version', { title: 'Sales in 2026', content: '<!doctype html><title>x</title><h1>First version</h1>' }, JSON.stringify({ url, title: 'Sales in 2026' }))
  say(`The page is [here](${url}).`)
  await card('Sales in 2026').getByText('Page on claude.ai').waitFor()
  await card('Sales in 2026').scrollIntoViewIfNeeded()
  await shot('page-card')
  await card('Sales in 2026').getByRole('button', { name: 'Open', exact: true }).click()
  await inPage('Sales in 2026').getByText('First version').waitFor()
  await editor.getByRole('button', { name: 'Open on claude.ai' }).click()
  await until('in the browser', async () => (await opened()).at(-1) === url)
  await chatTab.click()
  did('a2', 'mcp__claude-artifacts__edit_version', { slug: 'x', edits: [{ old_text: 'First', new_text: 'Second' }] }, JSON.stringify({ url }))
  say(`I changed [the page](${url}).`)
  await chat.getByRole('link', { name: 'the page' }).click()
  await inPage('Sales in 2026').getByText('Second version').waitFor()
  assert.equal(await page.locator('.strip').filter({ visible: true }).getByRole('button', { name: 'Sales in 2026', exact: true }).count(), 1)
  await shot('published')
})
await step('never leaves a page empty, however fast someone goes back and forth while it loads', async () => {
  const url = 'https://claude.ai/artifact/0b1c2d3e-aaaa-4bbb-8ccc-123456789012'
  const cdp = await page.context().newCDPSession(page)
  // On a fast computer it is there before anybody can click.
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  for (const [n, clicks] of [0, 1, 2, 3].entries()) {
    await chatTab.click()
    did(`b${n}`, 'mcp__claude-artifacts__edit_version', { slug: 'x', edits: [{ old_text: n ? `Try ${n - 1} ` : 'Second ', new_text: `Try ${n} ` }] }, JSON.stringify({ url }))
    say(`Changed again: [try ${n}](${url}).`)
    await chat.getByRole('link', { name: `try ${n}`, exact: true }).click()
    await page.evaluate(async (clicks) => {
      for (let i = 0; i < clicks; i++) for (const name of ['Chat', 'Sales in 2026']) {
        [...document.querySelectorAll('.strip button')].find((b) => b.checkVisibility() && b.textContent.trim() === name)?.click()
        await new Promise((r) => setTimeout(r, 15))
      }
    }, clicks)
    await inPage('Sales in 2026').getByText(`Try ${n} version`).waitFor()
  }
  await cdp.detach()
})
await step('sends you to claude.ai for a page that is not on this computer', async () => {
  const url = 'https://claude.ai/artifact/ffffffff-aaaa-4bbb-8ccc-123456789012'
  await chatTab.click()
  did('a3', 'mcp__claude-artifacts__publish_files', { title: 'Old page', files: [{ as: 'index.html', path: at('gone.html') }] }, JSON.stringify({ url, title: 'Old page' }))
  say('That page is online.')
  await card('Old page').getByRole('button', { name: 'Open', exact: true }).click()
  await page.locator('.toast').getByText('only on claude.ai').waitFor()
  await page.locator('.toast').getByRole('button', { name: 'Open on claude.ai' }).click()
  await until('in the browser', async () => (await opened()).at(-1) === url)
})
await step('works next to the chat too, and closes like a file', async () => {
  await page.evaluate(() => window.api.setSettings({ files: 'beside' }))
  await menu('settings'); await page.keyboard.press('Escape')
  await page.reload()
  await agent('Price currency').click()
  await inTree('art').click()
  await inTree('logo.png').click()
  await picture('logo.png').locator('img').waitFor()
  await shot('picture-side')
  await page.getByRole('button', { name: 'Close logo.png' }).filter({ visible: true }).click()
  await picture('logo.png').waitFor({ state: 'detached' })
})
server.close()
await w.close()
