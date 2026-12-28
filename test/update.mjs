// Lets an installed Claudus replace itself with a newer version, the way people do it: Update, then Restart.
//   CLAUDUS_APP=<its program> node test/update.mjs <folder with the newer version's files>
// It really replaces that app, so point it at a copy.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, join, resolve } from 'node:path'
import { open } from './e2e/world.mjs'

const program = resolve(process.env.CLAUDUS_APP)
const from = resolve(process.argv[2])
const patience = Number(process.env.E2E_PATIENCE ?? 1)
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const powershell = (script) => run('powershell', '-NoProfile', '-Command', script)
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const image = process.platform === 'linux' && !program.startsWith('/opt/')
const wanted = image ? hash(join(from, readdirSync(from).find((f) => f.endsWith('.AppImage')))) : '99.0.0'

/** What is installed now. While it is being replaced, there may be nothing. */
function installed() {
  try {
    if (image) return hash(program)
    if (process.platform === 'darwin') return run('plutil', '-extract', 'CFBundleShortVersionString', 'raw', join(program, '../../Info.plist'))
    if (process.platform === 'win32') return powershell(`(Get-Item '${program}').VersionInfo.ProductVersion`).split('.').slice(0, 3).join('.')
    return run('dpkg-query', '-W', '-f', '${Version}', 'claudus')
  } catch { return '' }
}
/** The app that opened by itself after the update. */
function running() {
  try {
    if (process.platform === 'win32') return powershell(`Get-Process | Where-Object Path -eq '${program}' | ForEach-Object Id`).split(/\s+/).filter(Boolean)
    // An AppImage runs its program from a folder it unpacked.
    return run('pgrep', '-f', image ? '/claudus( |$)' : `^${program}`).split('\n').filter((p) => p && Number(p) !== process.pid)
  } catch { return [] }
}

const server = createServer((req, res) => {
  const file = join(from, basename(decodeURIComponent(new URL(req.url, 'http://x').pathname)))
  const size = statSync(file, { throwIfNoEntry: false })?.size
  console.log('asked', req.url, size ?? 'missing')
  if (size === undefined) return void res.writeHead(404).end()
  res.writeHead(200, { 'content-length': size })
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

const before = installed()
assert.ok(before && before !== wanted, `an older version is installed, not ${before}`)
const w = await open('update')
const { app, page, step, until, menu } = w
await app.evaluate(({ app }, url) => {
  process.getBuiltinModule('node:module').createRequire(`${app.getAppPath()}/`)('electron-updater').autoUpdater.setFeedURL({ provider: 'generic', url })
}, `http://127.0.0.1:${server.address().port}`)

await step('finds and downloads the newer version', async () => {
  // With an agent open, there is also a terminal that has to end first.
  await w.agent('Price currency').click()
  await page.getByRole('log').getByText('now takes a currency').waitFor()
  await menu('updates')
  await page.locator('.bar').getByRole('button', { name: 'Update to 99.0.0' }).click()
  await page.locator('.bar').getByRole('button', { name: 'Restart to update' }).waitFor({ timeout: 60000 * patience })
})
await step('closes, replaces itself and opens again', async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const end = Date.now() + 60000 * patience
  // Playwright's own event also waits for the output to end, and a new version that the old one starts can hold on to that.
  const old = app.process()
  await page.locator('.bar').getByRole('button', { name: 'Restart to update' }).click()
  while (old.exitCode === null && old.signalCode === null) { assert.ok(Date.now() < end, 'it did not close'); await sleep(200) }
  while (installed() !== wanted) { assert.ok(Date.now() < end, `still ${installed()}`); await sleep(500) }
  while (!running().length) { assert.ok(Date.now() < end, 'it did not open again'); await sleep(500) }
  await sleep(4000)
  assert.ok(running().length, 'it opened, but did not stay open')
})
for (const pid of running()) { try { process.kill(Number(pid), 'SIGKILL') } catch { /* It ended with another one. */ } }
console.log(`Updated ${image ? 'the AppImage' : `from ${before} to ${installed()}`}`)
process.exit(0)
