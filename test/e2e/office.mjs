import assert from 'node:assert/strict'
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { changeList } from '../fake-list.mjs'
import { mac, open } from './world.mjs'

const ID = 'little-office'
// Someone added it with Claudus 0.1.22, when it was not a part of it yet. These are the files from then.
const w = await open('office', { env: (at) => { cpSync('test/little-office-0.1.22', at(`profile/extensions/${ID}`), { recursive: true }); return {} } })
const { app, page, step, until, agent, menu, shot, at, repo, state, refresh, write } = w
const own = (file = '') => at(`profile/extensions/${ID}/${file}`)
const NODE = '44444444-0000-4000-8000-000000000000'
const office = page.frameLocator('iframe[title^="Office"]')
const frame = () => page.frames().find((f) => f.url().startsWith('ext://little-office/'))
const desk = (name) => office.locator('.desk', { has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) })
const change = (name, to) => changeList(state, (all) => all.map((s) => (s.name === name ? { ...s, ...to } : s)))
const see = (what) => until(String(what), async () => { await refresh(); return what.isVisible() })
const tab = page.getByRole('tab', { name: 'Office' })
const detail = page.locator('dialog .detail')

await step('is there from the start, and puts everyone at a desk', async () => {
  await agent('Price currency').click()
  await tab.waitFor()
  // Nobody changed that copy, so the one of Claudus takes its place.
  assert.equal(existsSync(own()), false)
  await page.keyboard.press(mac ? 'Alt+Shift+Meta+d' : 'Alt+Shift+d')
  await office.getByRole('heading', { name: 'shop-api' }).waitFor()
  await desk('Fix flaky checkout test').getByText('Run: npm test -- checkout').waitFor()
  await desk('Notes').getByText('Ready').waitFor()
  await office.getByText('for Price currency').waitFor()
  // Chats that ended went home.
  assert.equal(await desk('Old task').count(), 0)
  assert.equal(await office.locator('.desk').count(), 5)
})
await step('draws them, and they move', async () => {
  const picture = () => frame().evaluate(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); let sum = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; seen.add(v); sum = (sum * 31 + v) >>> 0 } return { colors: seen.size, sum } })
  const first = await picture()
  assert.ok(first.colors > 25, `only ${first.colors} colors`)
  await until('it moved', async () => (await picture()).sum !== first.sum)
  await shot('office')
})
await step('leads to a chat, and to a subagent', async () => {
  await desk('Fix flaky checkout test').getByRole('button').click()
  await until('the chat', async () => (await page.locator('.agents .on .name').first().innerText()) === 'Fix flaky checkout test')
  await office.getByRole('button', { name: 'Find every caller, works for Price currency' }).click()
  await until('the subagent', async () => (await page.locator('.agents .tree .on').innerText()).includes('Find every caller'))
  await office.getByRole('button', { name: '1 needs you' }).click()
  await until('who needs you', async () => (await page.locator('.agents .on .name').first().innerText()) === 'Fix flaky checkout test')
})
await step('follows what happens', async () => {
  write(NODE, repo, [
    { type: 'user', content: 'Upgrade to Node 24' },
    { type: 'assistant', content: [{ type: 'tool_use', id: 'n1', name: 'Read', input: { file_path: join(repo, 'package.json') } }] },
    { type: 'user', content: [{ type: 'tool_result', tool_use_id: 'n1', content: '{}' }] }
  ])
  await see(desk('Upgrade to Node 24').getByText('Read package.json'))
  write(NODE, repo, [{ type: 'assistant', content: [{ type: 'text', text: 'Everything runs on Node 24.' }] }])
  change('Upgrade to Node 24', { state: 'done', status: 'idle' })
  await see(desk('Upgrade to Node 24').getByText('Has an answer for you'))
  await office.getByText('1 new answer').waitFor()
  await shot('office-answer')
})
await step('stays where it was scrolled to when someone comes or goes', async () => {
  const size = (h) => app.evaluate(({ BrowserWindow }, h) => { const b = BrowserWindow.getAllWindows()[0]; b.setMinimumSize(400, 300); b.setContentSize(b.getContentSize()[0], h) }, h)
  const [, high] = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentSize())
  await size(430)
  const y = () => frame().evaluate(() => Math.round(scrollY))
  await until('it is long enough', () => frame().evaluate(() => document.documentElement.scrollHeight > innerHeight + 150))
  await desk('Upgrade to Node 24').getByRole('button').focus()
  await frame().evaluate(() => scrollTo(0, 1e6))
  const at = await y()
  assert.ok(at > 140, `only ${at}`)
  // The oldest one sits at the first desk, so all others move on by one.
  for (const [to, n] of [[{ state: 'working', status: 'busy', pid: 6 }, 1], [{ state: 'stopped', status: undefined, pid: undefined }, 0]]) {
    change('Old task', to)
    await until('who is there', async () => { await refresh(); return (await desk('Old task').count()) === n })
    assert.ok((await y()) >= at - 2, `it went from ${at} to ${await y()}`)
    assert.match(await frame().evaluate(() => document.activeElement.textContent), /^Upgrade to Node 24/)
  }
  // The same after a look at the files. With scrollbars that take up room, the browser would put it back to its top.
  for (const ms of [0, 600]) {
    await page.getByRole('tab', { name: 'Files' }).click()
    await page.waitForTimeout(ms)
    await tab.click()
    await page.waitForTimeout(400)
    assert.ok((await y()) >= at - 2, `after ${ms} ms it was at ${await y()}, and not at ${at}`)
  }
  await size(high)
})
const scope = (name) => page.getByRole('group', { name: 'Agents in this list' }).getByRole('button', { name })
const rooms = async () => (await office.getByRole('heading').allInnerTexts()).join()
await step('has one room when only this project is on, and else all of them', async () => {
  mkdirSync(at('website'))
  changeList(state, (all) => [...all, { id: 'abcd7777', sessionId: '77777777-0000-4000-8000-000000000000', name: 'Redesign the menu', cwd: at('website'), kind: 'background', startedAt: Date.now() - 60000, state: 'working', status: 'busy', pid: 7 }])
  await until('both projects', async () => { await refresh(); return (await rooms()) === 'shop-api,website' })
  await scope('This project').click()
  await until('one room', async () => (await rooms()) === 'shop-api')
  assert.equal(await desk('Redesign the menu').count(), 0)
  await scope('All projects').click()
  await until('both again', async () => (await rooms()) === 'shop-api,website')
})
// A computer without a graphics card has no 3D, for example those of GitHub.
const can = await frame().evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
const look = (name) => office.getByRole('group', { name: 'How the office looks' }).getByRole('button', { name })
const world = () => frame().evaluate(() => world?.state() ?? null)
const someone = async (name) => (await world())?.people.find((p) => p.name === name)
if (!can) await step('stays flat where nothing can be drawn in 3D', async () => {
  await look('3D').click()
  await page.getByText('This computer can\'t draw the office in 3D.').waitFor()
  await until('it is flat', async () => (await look('Flat').getAttribute('aria-pressed')) === 'true')
  await desk('Notes').waitFor()
  await look('Flat').click()
})
else await step('is there in 3D too, where helpers come with a task and go with a result', async () => {
  await look('3D').click()
  await until('it is drawn', async () => (await world())?.calls > 20)
  assert.equal(await office.locator('.desk:visible').count(), 0)
  assert.deepEqual((await world()).rooms, ['shop-api', 'website'])
  // Who needs you stands in front of your desk, and nobody else.
  assert.deepEqual((await world()).people.filter((p) => p.away).map((p) => p.name), ['Fix flaky checkout test'])
  assert.deepEqual((await world()).people.filter((p) => p.helper).map((p) => p.name).sort(), ['Check the cart page', 'Find every caller'])
  await page.waitForTimeout(1200)
  await shot('office-3d')
  await scope('This project').click()
  await until('one room', async () => (await world()).rooms.join() === 'shop-api')

  const folder = join(w.transcript.replace(/\.jsonl$/, ''), 'subagents')
  const meta = (more = {}) => writeFileSync(join(folder, 'agent-d4d4d4d4.meta.json'), JSON.stringify({ agentType: 'Explore', spawnDepth: 1, description: 'Read the old tests', ...more }))
  writeFileSync(join(folder, 'agent-d4d4d4d4.jsonl'), JSON.stringify({ type: 'user', uuid: 'd4-0', parentUuid: null, isSidechain: true, agentId: 'd4d4d4d4', message: { role: 'user', content: 'Read them' } }) + '\n')
  meta()
  await until('someone comes in', async () => { await refresh(); return (await someone('Read the old tests'))?.busy > 0 })
  await until('they sit at the table', async () => (await someone('Read the old tests')).busy === 0)
  await until('the task was brought', async () => { const all = await world(); return !all.sheets && all.people.every((p) => !p.busy) })
  meta({ finished: true })
  await until('they are done', async () => { await refresh(); const p = await someone('Read the old tests'); return !p || p.gone })
  await until('they went home', async () => !(await someone('Read the old tests')))
})
if (can) await step('leads to a chat from there, and can be large', async () => {
  await page.getByRole('button', { name: 'Make the panel large' }).click()
  await until('it is large', async () => (await office.locator('#world').boundingBox()).width > 600)
  await page.waitForTimeout(800)
  await shot('office-3d-large')
  // On the person themselves, and not on their name.
  const box = await office.locator('#world').boundingBox(), { on } = await someone('Upgrade to Node 24')
  await page.mouse.click(box.x + on.x, box.y + on.y)
  await until('the chat', async () => (await page.locator('.agents .on .name').first().innerText()) === 'Upgrade to Node 24')
  // The chat is what they asked for, so the panel is small again.
  await until('it is small', async () => (await office.locator('#world').boundingBox()).width < 600)
  // It turns, and comes back.
  const canvas = office.locator('#world canvas')
  await canvas.focus()
  await page.keyboard.press('ArrowRight')
  await office.getByRole('button', { name: 'See it all' }).click()
  await until('as before', async () => !(await world()).view.moved)
})
if (can) await step('draws nothing while nobody can see it, and is still in 3D later', async () => {
  await page.getByRole('tab', { name: 'Files' }).click()
  await page.waitForTimeout(700)
  const { frames } = await world()
  await page.waitForTimeout(700)
  assert.equal((await world()).frames, frames)
  await tab.click()
  await until('it goes on', async () => (await world()).frames > frames)
  const { takes, level } = await world()
  console.log(`      ${takes} ms for a picture, look ${level}`)
  // On a slow computer it draws less, and leaves most of the time to everything else. Here each picture takes 150 ms.
  await frame().evaluate(() => {
    const all = WebGL2RenderingContext.prototype, { fenceSync, getSyncParameter } = all, since = new WeakMap()
    all.fenceSync = function (...a) { const s = fenceSync.apply(this, a); since.set(s, performance.now()); return s }
    all.getSyncParameter = function (s, what) { return performance.now() - since.get(s) < 150 ? this.UNSIGNALED : getSyncParameter.call(this, s, what) }
  })
  await until('a simpler picture', async () => (await world()).level === 0)
  const from = (await world()).frames
  await page.waitForTimeout(1500)
  assert.ok((await world()).frames - from <= 6, `${(await world()).frames - from} pictures in 1.5 seconds`)
  await page.reload()
  await tab.click()
  await until('3D again', async () => frame() && (await world().catch(() => null))?.calls > 20)
  await look('Flat').click()
  await desk('Notes').waitFor()
  assert.equal(await frame().evaluate(() => how), 'flat')
  await page.waitForTimeout(300)
  assert.equal(await frame().evaluate(() => how), 'flat')
})
await step('can be turned off, and changed in a copy', async () => {
  await scope('All projects').click()
  changeList(state, (all) => all.filter((s) => s.name !== 'Redesign the menu'))
  await page.getByRole('button', { name: 'Manage Little office' }).click()
  await detail.getByText('Part of Claudus').waitFor()
  assert.equal(await detail.getByRole('button', { name: 'Remove' }).count(), 0)
  await shot('office-manage')
  const power = page.getByRole('switch', { name: 'Turn Little office on or off' })
  await power.click()
  await until('its tab is gone', async () => (await tab.count()) === 0)
  assert.equal(JSON.parse(readFileSync(at('profile/extensions.json'), 'utf8'))[ID].enabled, false)
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('tab', { name: 'Yours' }).click()
  await page.locator('dialog').getByRole('heading', { name: 'Part of Claudus' }).waitFor()
  assert.equal(await page.locator('dialog').getByRole('heading', { name: 'For Claudus' }).count(), 0)
  await power.click()
  await tab.waitFor()
  await page.locator('dialog article', { hasText: 'Little office' }).getByRole('button').click()
  await detail.getByRole('button', { name: 'Edit a copy' }).click()
  await until('the copy', () => existsSync(own('claudus.json')))
  writeFileSync(own('claudus.json'), readFileSync(own('claudus.json'), 'utf8').replace('"Office"', '"Workshop"'))
  await page.getByRole('tab', { name: 'Workshop' }).click()
  await page.frameLocator('iframe[title^="Workshop"]').locator('.desk').first().waitFor()
  await page.getByRole('button', { name: 'Manage Little office' }).click()
  await detail.getByRole('button', { name: 'Remove' }).click()
  // Windows moves no folder while a file in it is open. A panel that still loads has one, and so can a virus scanner.
  const held = openSync(own('office.js'), 'r')
  if (process.platform === 'win32') {
    const folder = at(`profile/extensions/${ID}`)
    assert.throws(() => { renameSync(folder, at('moved')); renameSync(at('moved'), folder) }, undefined, 'an open file does not hold the folder any more, so this tests nothing')
  }
  setTimeout(() => closeSync(held), 1000)
  await detail.getByRole('button', { name: 'Remove', exact: true }).click()
  await page.getByText('Little office was moved to the trash. The one of Claudus is back.').waitFor()
  await page.keyboard.press('Escape')
  await tab.waitFor()
  await agent('Price currency').click()
})
await step('keeps what they do from a panel that did not ask for it', async () => {
  mkdirSync(at('plain'))
  writeFileSync(at('plain/claudus.json'), JSON.stringify({ id: 'plain', name: 'Plain', version: '1', permissions: ['agents'], panels: [{ title: 'Plain', page: 'p.html' }] }))
  writeFileSync(at('plain/p.html'), `<script src="/claudus.js"></script><pre id="out"></pre><script>
    claudus.agents().then(async (all) => { const wrong = await claudus.openAgent('nobody').then(() => 'opened', (e) => e.message); document.getElementById('out').textContent = JSON.stringify([Object.keys(all[0]).sort(), wrong]) })
  </script>`)
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, at('plain'))
  await menu('extensions')
  await page.getByRole('button', { name: 'Choose folder…' }).click()
  await page.locator('dialog .detail').getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByText('Plain is on').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Plain' }).click()
  const out = page.frameLocator('iframe[title^="Plain"]').locator('#out')
  await until('answered', async () => (await out.innerText()).length > 5)
  assert.deepEqual(JSON.parse(await out.innerText()), [['folder', 'group', 'id', 'name', 'shown', 'startedAt', 'waitingFor'], 'This agent is not there any more'])
})
await w.close()
