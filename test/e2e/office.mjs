import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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
await step('can be turned off, and changed in a copy', async () => {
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
  assert.deepEqual(JSON.parse(await out.innerText()), [['folder', 'group', 'id', 'name', 'startedAt', 'waitingFor'], 'This agent is not there any more'])
})
await w.close()
