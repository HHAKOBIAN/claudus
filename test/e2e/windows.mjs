// A window for each project: where a folder opens, whose agents a window lists, what windows share, and that they come back.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import { changeList } from '../fake-list.mjs'
import { helpers, mac, open } from './world.mjs'

const w = await open('windows')
const { app, page, step, until, agent, menu, refresh, at, state, repo, shot, shots, profile, how } = w
const shop = at('web-shop')
mkdirSync(shop)
const other = { id: 'cccc9999', sessionId: '99999999-0000-4000-8000-000000000000', name: 'Redesign the menu', cwd: shop, kind: 'background', startedAt: Date.now() - 6 * 60000, state: 'working', status: 'busy', pid: 9 }
helpers(state, other, shop)
changeList(state, (all) => [other, ...all])
await agent('Redesign the menu').waitFor()

const picks = (path) => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, path)
const count = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
const titles = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((x) => x.getTitle()).sort())
const list = (p) => p.locator('.agents')
const inList = (p, name) => list(p).getByText(name, { exact: true })
const question = page.getByRole('dialog', { name: 'Open web-shop' })
const scope = (p, name) => p.getByRole('group', { name: 'Agents in this list' }).getByRole('button', { name })
let second

await step('asks whose agents to list when the first folder opens, and nothing about windows', async () => {
  await picks(repo)
  await menu('open-folder')
  const ask = page.getByRole('dialog', { name: 'Open shop-api' })
  await ask.getByText('Only this project').waitFor()
  assert.equal(await ask.getByText('New window').count(), 0, 'there is nothing to replace yet')
  await shot('windows-first')
  await ask.getByText('Only this project').click()
  await ask.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('heading', { name: 'New chat in shop-api' }).waitFor()
  await agent('Price currency').waitFor()
  assert.equal(await agent('Redesign the menu').count(), 0)
  assert.equal(await page.getByRole('group', { name: 'Other projects' }).count(), 0)
  assert.equal(await count(), 1)
})
await step('switches between the agents of this project and all, subagents included', async () => {
  assert.equal(await scope(page, 'This project').getAttribute('aria-pressed'), 'true')
  await scope(page, 'All projects').click()
  await page.getByRole('group', { name: 'Other projects' }).getByRole('list', { name: 'Subagents of Redesign the menu' }).getByText('Check the cart page').waitFor()
  await shot('windows-all')
  await scope(page, 'This project').click()
  await until('only this project', async () => (await agent('Redesign the menu').count()) === 0 && (await list(page).getByText('Check the cart page').count()) <= 1)
})
await step('opens another project in a window of its own', async () => {
  await agent('Price currency').click()
  await page.getByRole('log').getByText('now takes a currency').waitFor()
  await page.getByLabel('Message', { exact: true }).fill('Half a message')
  await picks(shop)
  await page.getByRole('button', { name: 'Open folder…' }).click()
  await question.getByText('shop-api stays open in this one.').waitFor()
  await shot('windows-question')
  assert.ok(await question.getByRole('radio', { name: /New window/ }).isChecked())
  assert.ok(await question.getByRole('radio', { name: /Only this project/ }).isChecked(), 'as in this window')
  second = await w.another(() => question.getByRole('button', { name: 'Open', exact: true }).click())
  await second.getByRole('heading', { name: 'New chat in web-shop' }).waitFor()
  await inList(second, 'Redesign the menu').waitFor()
  assert.equal(await inList(second, 'Price currency').count(), 0)
  await second.screenshot({ path: join(shots, 'windows-second.png') })
  // The first one is as it was.
  assert.equal(await page.getByLabel('Message', { exact: true }).inputValue(), 'Half a message')
  await page.getByLabel('Message', { exact: true }).fill('')
  await until('titles', async () => (await titles()).join() === 'shop-api - Claudus,web-shop - Claudus')
  const [a, b] = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((x) => x.getBounds()))
  assert.ok(a.x !== b.x || a.y !== b.y, 'one does not hide the other')
})
await step('keeps conversations, terminals and dialogs apart', async () => {
  await inList(second, 'Find every caller').click()
  await second.getByRole('log').getByText('Looking at the cart first.').waitFor()
  w.say('This is for the first window.')
  await page.getByRole('log').getByText('This is for the first window.').waitFor()
  assert.equal(await second.getByText('This is for the first window.').count(), 0)
  await page.getByLabel('Message', { exact: true }).fill('From the first')
  await page.getByLabel('Message', { exact: true }).press('Enter')
  await until('sent', () => w.sent('aaaa1111').includes('From the first'))
  // A window cannot type into a terminal of another one, even with its id.
  // The words are typed in two halves, so only the answer has them whole. PowerShell draws what is typed letter by letter.
  const say = (text) => (process.platform === 'win32' ? `echo ('${text}'+'-heard')\r` : `echo ${text}''-heard\r`)
  const type = (p, text) => p.evaluate((t) => window.api.ptyInput('same', t), say(text))
  const open = (p, root) => p.evaluate(async (r) => {
    window.heard = ''
    window.api.onPtyData((id, d) => { if (id === 'same') window.heard += d })
    await window.api.ptyOpen('same', { kind: 'shell', root: r }, 80, 24)
  }, root)
  const heard = (p) => p.evaluate(() => window.heard)
  const hears = (what, fn) => until(what, fn).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify([await heard(page), await heard(second)])}`) })
  await Promise.all([open(page, repo), open(second, shop)])
  await Promise.all([type(page, 'one'), type(second, 'two')])
  await hears('both answered', async () => (await heard(page)).includes('one-heard') && (await heard(second)).includes('two-heard'))
  assert.ok(!(await heard(page)).includes('two-heard') && !(await heard(second)).includes('one-heard'))
  await second.evaluate(() => window.api.ptyClose('same'))
  await type(page, 'still')
  await hears('the other one goes on', async () => (await heard(page)).includes('still-heard'))
  await page.evaluate(() => window.api.ptyClose('same'))
})
await step('shares settings, folders and ended chats', async () => {
  await second.evaluate(() => window.api.setSettings({ codeSize: 16 }))
  await w.settings('Look')
  await page.getByText('16 px').waitFor()
  await page.keyboard.press('Escape')
  await list(second).getByRole('button', { name: 'Take shop-api off the list' }).click()
  await until('gone here too', async () => (await list(page).getByRole('button', { name: 'Take shop-api off the list' }).count()) === 0)
  await scope(second, 'All projects').click()
  await inList(second, 'Notes').waitFor()
  await agent('Notes').hover()
  await page.getByRole('button', { name: 'Mark Notes as ended' }).click()
  const ready = second.locator('.agents section', { has: second.getByRole('heading', { name: /^Ready/ }) })
  await until('ended there too', async () => (await ready.getByText('Notes', { exact: true }).count()) === 0)
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await ready.getByText('Notes', { exact: true }).waitFor()
  await scope(second, 'This project').click()
})
await step('shows the window that has a project instead of opening it twice', async () => {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.shownWindows = []
    BrowserWindow.getAllWindows().forEach((x) => { x.show = () => void globalThis.shownWindows.push(x.getTitle()) })
  })
  await list(page).getByRole('button', { name: 'Open web-shop in a new window' }).click()
  await until('shown', async () => (await app.evaluate(() => globalThis.shownWindows.join())) === 'web-shop - Claudus')
  // With an agent, that one is on screen there.
  await second.getByRole('button', { name: 'New chat', exact: true }).click()
  await scope(page, 'All projects').click()
  await agent('Redesign the menu').click({ button: 'right' })
  await page.getByRole('group', { name: 'This path' }).getByRole('button', { name: 'Open in a new window' }).click()
  await second.locator('.head').getByText('Redesign the menu').waitFor()
  await scope(page, 'This project').click()
  assert.equal(await count(), 2)
})
await step('points at agents that are not in the list, and counts only its own', async () => {
  const needs = page.locator('.bar .wait')
  await needs.getByText('1 agent needs you').waitFor()
  assert.equal(await second.locator('.bar .wait').count(), 0)
  await second.locator('.scope .dot.needs').waitFor()
  changeList(state, (all) => all.map((s) => (s.id === other.id ? { ...s, state: 'blocked', status: 'waiting', waitingFor: 'permission prompt' } : s)))
  await refresh()
  await second.locator('.bar .wait').getByText('1 agent needs you').waitFor()
  await needs.getByText('1 agent needs you').waitFor()
  await page.locator('.scope .dot.needs').waitFor()
  await shot('windows-elsewhere')
})
await step('asks about the unsaved files of the window that closes, and of all when the app quits', async () => {
  await app.evaluate(({ dialog }) => { globalThis.asked = []; dialog.showMessageBoxSync = (_w, o) => (globalThis.asked.push(o.message), 0) })
  const asked = () => app.evaluate(() => globalThis.asked)
  await page.evaluate(() => window.api.setUnsaved(1))
  await second.evaluate(() => window.api.setUnsaved(2))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x.getTitle().startsWith('web-shop')).close())
  await until('its own', async () => (await asked()).join() === '2 files have unsaved changes.')
  await app.evaluate(({ app }) => app.quit())
  await until('all', async () => (await asked()).at(-1) === '3 files have unsaved changes.')
  await page.waitForTimeout(300)
  assert.equal((await asked()).length, 2, 'one question for all windows')
  assert.equal(await count(), 2, 'both are still open')
  for (const p of [page, second]) await p.evaluate(() => window.api.setUnsaved(0))
})
await step('opens folders the way that was chosen for always', async () => {
  const third = at('docs-site')
  mkdirSync(third)
  await picks(third)
  await menu('open-folder')
  const ask = page.getByRole('dialog', { name: 'Open docs-site' })
  await ask.getByText('This window').click()
  await ask.getByText('All projects').click()
  await ask.getByText('Always open folders this way').click()
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'New chat in docs-site' }).waitFor()
  await picks(repo)
  await menu('open-folder')
  await page.getByRole('heading', { name: 'New chat in shop-api' }).waitFor()
  assert.equal(await page.locator('dialog').count(), 0)
  await w.settings('General')
  assert.equal(await page.getByLabel('Open a folder').inputValue(), 'here')
  await page.getByLabel('Open a folder').selectOption('new')
  await page.getByLabel('Open a folder').scrollIntoViewIfNeeded()
  assert.ok(await page.locator('dialog .content').evaluate((e) => e.scrollWidth <= e.clientWidth), 'nothing is too wide')
  await shot('windows-settings')
  await page.keyboard.press('Escape')
  await until('saved', () => JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8')).openIn === 'new')
})
await step('a new window starts empty, and closing one leaves the others alone', async () => {
  // As on a small screen, where one window takes all the room.
  const before = await app.evaluate(({ BrowserWindow, screen }) => BrowserWindow.getAllWindows().map((x) => {
    const was = x.getBounds()
    x.setBounds(screen.getDisplayMatching(was).workArea)
    return { id: x.id, was }
  }))
  const empty = await w.another(() => app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.find((i) => i.label === 'File').submenu.items.find((i) => i.label === 'New Window').click()))
  await empty.getByText('agents need you').first().waitFor()
  await until('three', async () => (await count()) === 3)
  const [now, ...others] = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id).map((x) => x.getBounds()))
  assert.ok(others.every((b) => now.x > b.x && now.y > b.y), `the full ones stay in sight: ${JSON.stringify([now, ...others])}`)
  await app.evaluate(({ BrowserWindow }, all) => all.forEach(({ id, was }) => BrowserWindow.fromId(id).setBounds(was)), before)
  await empty.evaluate(() => window.close())
  await until('two', async () => (await count()) === 2)
  await refresh()
  await agent('Price currency').click()
  await page.getByRole('log').getByText('now takes a currency').waitFor()
})
// A Mac brings the app to the front by itself, and starts no second one.
if (!mac) await step('opens a window here when the app is started a second time', async () => {
  let code
  const third = await w.another(() => { spawn(how.executablePath, how.args, { env: how.env, stdio: 'ignore' }).once('exit', (c) => (code = c)) })
  await third.locator('.agents').waitFor()
  await until('the second one is gone', () => code !== undefined)
  assert.equal(code, 0)
  await third.evaluate(() => window.close())
  await until('two', async () => (await count()) === 2)
})
// The first app is gone here, and with it the page that a step takes a picture of when it fails.
{
  await scope(page, 'All projects').click()
  assert.deepEqual(w.problems, [])
  const bounds = await app.evaluate(({ BrowserWindow }) => Object.fromEntries(BrowserWindow.getAllWindows().map((x) => [x.getTitle(), x.getNormalBounds()])))
  const ended = new Promise((r) => app.process().once('exit', r))
  app.close().catch(() => {})
  assert.equal(await ended, 0)
  const saved = JSON.parse(readFileSync(join(profile, 'windows.json'), 'utf8'))
  assert.deepEqual(saved.map((x) => [realpathSync(x.folder), x.only]).sort(), [[repo, false], [shop, true]].sort())
  const next = await _electron.launch(how)
  const again = next.process()
  try {
    await next.firstWindow()
    await until2(async () => next.windows().length === 2, 'two windows')
    const byTitle = {}
    for (const p of next.windows()) {
      await p.locator('.agents h2').first().waitFor()
      byTitle[await p.title()] = p
    }
    assert.deepEqual(Object.keys(byTitle).sort(), ['shop-api - Claudus', 'web-shop - Claudus'])
    await inList(byTitle['web-shop - Claudus'], 'Redesign the menu').waitFor()
    assert.equal(await inList(byTitle['web-shop - Claudus'], 'Price currency').count(), 0)
    await inList(byTitle['shop-api - Claudus'], 'Price currency').waitFor()
    assert.deepEqual(await next.evaluate(({ BrowserWindow }) => Object.fromEntries(BrowserWindow.getAllWindows().map((x) => [x.getTitle(), x.getNormalBounds()]))), bounds)
    console.log('ok    opens the same windows at the next start')
    // Playwright quits through the debugger, which can interrupt the app while a window is gone and not yet handled. That hung
    // on Windows now and then. Here it happens every time.
    assert.equal(await next.evaluate(({ app, BrowserWindow }) => new Promise((r) => {
      const x = BrowserWindow.getAllWindows().find((x) => x.getTitle().startsWith('web-shop'))
      x.prependListener('closed', () => {
        try { r(x.isDestroyed() && app.emit('before-quit', { preventDefault() {} }) ? 'fine' : 'not gone yet') } catch (e) { r(String(e)) }
      })
      x.close()
    })), 'fine')
    next.close().catch(() => {})
    assert.equal(await Promise.race([new Promise((r) => again.once('exit', r)), new Promise((r) => setTimeout(r, 15000, 'still open'))]), 0)
    assert.deepEqual(JSON.parse(readFileSync(join(profile, 'windows.json'), 'utf8')).map((x) => realpathSync(x.folder)), [repo])
    console.log('ok    quits while a window is closing')
  } finally {
    again.kill('SIGKILL')
  }
}
rmSync(w.base, { recursive: true, force: true, maxRetries: 3 })
console.log('windows: done')
process.exit(0)

async function until2(fn, what) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 80)) }
  throw new Error(`Timed out: ${what}`)
}
