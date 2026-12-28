import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { open } from './world.mjs'

const w = await open('run')
const { app, page, step, until, menu, shot, agent, tree } = w
const shells = page.locator('.shells')
const bar = page.locator('.bar')
const list = page.locator('.menu:popover-open')
const openMenu = () => bar.getByRole('button', { name: 'Run, build and test' }).click()
const answers = (url) => fetch(url).then((r) => r.text(), () => 'nothing')
await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (url) => void globalThis.opened.push(url) })

await step('offers Claude when it does not know the project', async () => {
  assert.equal(await bar.getByRole('button', { name: 'Run', exact: true }).count(), 0, 'nothing to run without a folder')
  await agent('Price currency').click()
  await bar.getByRole('button', { name: 'Run', exact: true }).click()
  await list.getByText('does not recognise').waitFor()
  await list.getByRole('button', { name: 'Let Claude get it running' }).waitFor()
  await page.keyboard.press('Escape')
})
await step('notices a project that Claude just made', async () => {
  writeFileSync(join(tree, 'server.js'), "const s = require('node:http').createServer((_, r) => r.end('shop'))\ns.listen(0, '127.0.0.1', () => console.log(`Shop on http://127.0.0.1:${s.address().port}/`))\n")
  writeFileSync(join(tree, 'fails.js'), "console.log('checking the prices')\nconsole.error('Error: expected 12 but got ``` 13')\nprocess.exit(3)\n")
  writeFileSync(join(tree, 'package.json'), JSON.stringify({ name: 'shop', scripts: { dev: 'node server.js', build: 'node -e "console.log(6 * 7)"', test: 'node fails.js', 'db:seed': 'node -v' } }))
  mkdirSync(join(tree, 'worker'))
  writeFileSync(join(tree, 'worker/go.mod'), 'module worker\n')
  writeFileSync(join(tree, 'worker/main.go'), 'package main\n\nfunc main() {}\n')
  await until('recognised', async () => /npm run dev/.test(await bar.getByRole('button', { name: 'Run', exact: true }).getAttribute('title')))
})
await step('shows what each button runs, and what is missing', async () => {
  await openMenu()
  await list.getByText('npm run build', { exact: true }).waitFor()
  await list.getByRole('heading', { name: 'Go worker' }).waitFor()
  const go = spawnSync('go', ['version']).status === 0
  await until('looked for Go', async () => (await list.getByText('Go was not found').count()) === (go ? 0 : 1))
  assert.equal(await list.getByRole('button', { name: 'go run .' }).isDisabled(), !go)
  assert.equal(await list.getByText('npm run db:seed').isVisible(), false)
  await list.getByText('1 more').click()
  await list.getByText('npm run db:seed').waitFor()
  await shot('run-menu')
  await page.keyboard.press('Escape')
})
let url = ''
await step('starts the project, and opens it in the browser', async () => {
  await bar.getByRole('button', { name: 'Run', exact: true }).click()
  const link = shells.getByRole('button', { name: /^127\.0\.0\.1:\d+$/ })
  await link.waitFor()
  await shot('running')
  await link.click()
  await until('opened', async () => (url = (await app.evaluate(() => globalThis.opened))[0]))
  assert.equal(await answers(url), 'shop')
  // A second start would only fail on the port.
  await menu('run')
  await page.waitForTimeout(300)
  assert.equal(await shells.locator('.tab').count(), 1)
})
await step('stops it, and starts it again in the same place', async () => {
  await bar.getByRole('button', { name: 'Stop', exact: true }).click()
  await shells.getByRole('status').getByText('Stopped').waitFor()
  assert.equal(await answers(url), 'nothing')
  await shells.locator('.xterm-rows').getByText('Shop on').waitFor()
  await shells.getByRole('button', { name: 'Again' }).click()
  await shells.getByRole('button', { name: /^127\.0\.0\.1:\d+$/ }).waitFor()
  assert.equal(await shells.locator('.tab').count(), 1)
})
await step('builds next to it, and says when it is done', async () => {
  await menu('build')
  await shells.getByRole('status').getByText('Done').waitFor()
  await shells.locator('.xterm-rows').getByText('42', { exact: true }).waitFor()
  assert.equal(await shells.locator('.tab').count(), 2)
  await bar.getByRole('button', { name: 'Stop', exact: true }).waitFor()
})
await step('gives a failure to Claude, for the person to send', async () => {
  await menu('test')
  await shells.getByRole('status').getByText('Failed with code 3').waitFor()
  await shot('run-failed')
  await shells.getByRole('button', { name: 'Ask Claude to fix it' }).click()
  const box = page.getByRole('textbox', { name: 'Message' })
  await until('in the message', async () => /failed with code 3[\s\S]*expected 12 but got/.test(await box.inputValue()))
  const text = await box.inputValue()
  assert.match(text, /`npm run test`/)
  assert.equal(text.match(/^````$/gm).length, 2, 'the output cannot end its own block')
  assert.deepEqual(w.sent('aaaa1111'), [])
  assert.ok(await box.evaluate((e) => e.offsetHeight) > 100, 'several lines of it can be read')
  await shot('run-asked')
})
await step('refuses what is not in the project', async () => {
  const run = (root, id) => page.evaluate(([r, i]) => window.api.ptyOpen('x1', { kind: 'run', root: r, id: i }, 80, 24).then(() => 'ran', (e) => e.message), [root, id])
  assert.match(await run(tree, '|node|run|rm -rf'), /no longer in it/)
  assert.match(await run('/etc', '|node|run|Run'), /not open/)
})
await step('fits in a small window', async () => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(900, 560))
  await until('narrow', () => page.evaluate(() => innerWidth === 900))
  for (const row of ['.app > .bar', '.shells header']) {
    const edges = await page.locator(`${row} > *`).evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.right]))
    edges.forEach(([left], i) => assert.ok(!i || left >= edges[i - 1][1] - 1, `nothing in ${row} overlaps: ${JSON.stringify(edges)}`))
    assert.ok(edges.at(-1)[1] <= 900, `${row} fits`)
  }
  assert.ok(await page.getByRole('textbox', { name: 'Message' }).evaluate((e) => e.offsetHeight) > 60, 'the message can still be read')
  await shot('run-narrow')
})
await w.close()
