import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { changeList } from '../fake-list.mjs'
import { open } from './world.mjs'

const w = await open('office')
const { app, page, step, until, agent, menu, shot, at, repo, state, refresh, write } = w
const NODE = '44444444-0000-4000-8000-000000000000'
const office = page.frameLocator('iframe[title^="Office"]')
const frame = () => page.frames().find((f) => f.url().startsWith('ext://little-office/'))
const desk = (name) => office.locator('.desk', { has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) })
const change = (name, to) => changeList(state, (all) => all.map((s) => (s.name === name ? { ...s, ...to } : s)))
const see = (what) => until(String(what), async () => { await refresh(); return what.isVisible() })
const add = async (name) => {
  await page.locator('dialog .card', { hasText: name }).click()
  await page.locator('dialog .detail').getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByText(`${name} is on.`).waitFor()
  await page.keyboard.press('Escape')
}

await step('says what it sees, and puts everyone at a desk', async () => {
  await agent('Price currency').click()
  await menu('extensions')
  await page.locator('dialog .card', { hasText: 'Little office' }).click()
  await page.getByText('See what each agent is doing right now, and its subagents').waitFor()
  await page.getByRole('button', { name: 'Back' }).click()
  await add('Little office')
  await page.getByRole('tab', { name: 'Office' }).click()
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
