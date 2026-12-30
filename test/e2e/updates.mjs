import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { open } from './world.mjs'

// Stands in for the releases on GitHub. test/update.mjs replaces a real installed app.
let newest = '99.0.0'
let answers = true
const asked = []
const server = createServer((req, res) => {
  asked.push({ url: req.url, id: req.headers['x-user-staging-id'] })
  if (!answers || !/\/latest[a-z0-9-]*\.yml/.test(req.url)) return void res.writeHead(404).end()
  res.end(`version: ${newest}\nfiles:\n  - url: Claudus.zip\n    sha512: AAAA\n    size: 1\npath: Claudus.zip\nsha512: AAAA\nreleaseDate: '2026-01-01T00:00:00.000Z'\n`)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

const w = await open('updates')
const { page, app, step, until, menu, shot, agent } = w
await app.evaluate(({ app }, url) => {
  const { autoUpdater } = process.getBuiltinModule('node:module').createRequire(`${app.getAppPath()}/`)('electron-updater')
  autoUpdater.forceDevUpdateConfig = true
  autoUpdater.setFeedURL({ provider: 'generic', url })
  globalThis.updating = { downloads: 0, installs: [], updater: autoUpdater }
  autoUpdater.downloadUpdate = async () => void globalThis.updating.downloads++
  autoUpdater.quitAndInstall = (...how) => void globalThis.updating.installs.push(how)
}, `http://127.0.0.1:${server.address().port}`)
// The page may have asked before this whether the app can update itself. It asks again.
await page.reload()
const seen = (what) => app.evaluate((_, k) => globalThis.updating[k], what)
const happens = (...event) => app.evaluate((_, e) => void globalThis.updating.updater.emit(...e), event)
const bar = page.locator('.bar')

await step('asks nobody while the setting is off', async () => {
  await agent('Price currency').waitFor()
  assert.deepEqual(asked, [])
  await w.settings('Updates')
  await page.getByText('Not checked yet.').waitFor()
  assert.equal(await page.getByRole('switch', { name: 'Look for updates' }).isChecked(), false)
})
await step('checks when the setting goes on, and only shows a button', async () => {
  await page.getByRole('switch', { name: 'Look for updates' }).click()
  await page.getByText('Claudus 99.0.0 is available.').waitFor()
  await shot('update-settings')
  await page.keyboard.press('Escape')
  await bar.getByRole('button', { name: 'Update to 99.0.0' }).waitFor()
  assert.equal(await seen('downloads'), 0, 'nothing is downloaded without a click')
  assert.equal(asked[0].id ?? '', '', 'nothing that identifies this computer')
  await shot('update-found')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(900, 560))
  await until('narrow', () => page.evaluate(() => innerWidth === 900))
  const edges = await page.locator('.bar > *').evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.right]))
  edges.forEach(([left], i) => assert.ok(!i || left >= edges[i - 1][1], 'nothing at the top overlaps'))
  assert.ok(edges.at(-1)[1] <= 900, 'everything at the top fits')
  await shot('update-narrow')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1480, 920))
})
await step('downloads after a click, and shows how far it is', async () => {
  await bar.getByRole('button', { name: 'Update to 99.0.0' }).click()
  await until('download', async () => (await seen('downloads')) === 1)
  await happens('download-progress', { percent: 41.7 })
  await bar.getByRole('button', { name: 'Downloading 41%' }).waitFor()
  await shot('update-loading')
})
await step('says why a download failed, and offers it again', async () => {
  await app.evaluate(() => void globalThis.updating.updater.emit('error', new Error('sha512 checksum mismatch, expected a, got b')))
  await page.getByText('not the file that was released').waitFor()
  await page.locator('.toast').getByRole('button', { name: 'Open the download page' }).waitFor()
  await bar.getByRole('button', { name: 'Update to 99.0.0' }).click()
  await until('second download', async () => (await seen('downloads')) === 2)
})
await step('restarts only after a click, and keeps unsaved files if you want', async () => {
  await happens('update-downloaded', { version: '99.0.0' })
  const restart = bar.getByRole('button', { name: 'Restart to update' })
  await restart.waitFor()
  await shot('update-ready')
  await page.evaluate(() => window.api.setUnsaved(1))
  await app.evaluate(({ dialog }) => { globalThis.updating.questions = 0; dialog.showMessageBoxSync = () => (globalThis.updating.questions++, 0) })
  await restart.click()
  await until('question', async () => (await seen('questions')) === 1)
  await page.waitForTimeout(400)
  assert.deepEqual(await seen('installs'), [])
  await page.evaluate(() => window.api.setUnsaved(0))
  await restart.click()
  await until('restart', async () => (await seen('installs')).length === 1)
  assert.deepEqual(await seen('installs'), [[true, true]], 'without an installer window, and opened again afterwards')
  await bar.getByRole('button', { name: 'Restarting…' }).waitFor()
})
await step('answers when you ask yourself, also without a newer version', async () => {
  await app.evaluate(() => void globalThis.updating.updater.emit('error', new Error('Command pkexec exited with code 126')))
  await page.getByText('Your password is needed').waitFor()
  newest = '0.0.1'
  await menu('updates')
  await page.getByText(/Claudus \d+\.\d+\.\d+ is the newest version\./).waitFor()
  assert.equal(await bar.getByRole('button', { name: /Update to/ }).count(), 0)
  answers = false
  await menu('updates')
  await page.getByText('GitHub has no update for this system right now.').waitFor()
})
server.close()
await w.close()
