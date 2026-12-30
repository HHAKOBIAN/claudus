import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { open } from './world.mjs'

const w = await open('quit')
const { how, step, repo } = w
const windows = process.platform === 'win32'

/** Starts the app without a debugger, because one that is connected changes how the app ends. Then opens terminals and quits. */
async function quitWith(waits, { first = '', rest = windows ? 2500 : 500, exits = windows } = {}) {
  const app = spawn(how.executablePath, ['--remote-debugging-port=0', ...how.args], { env: how.env, stdio: ['ignore', 'ignore', 'pipe'] })
  const ended = new Promise((r) => app.once('exit', (code, signal) => r(signal ?? code)))
  const late = new Promise((r) => setTimeout(() => r('still open'), 30000 * Number(process.env.E2E_PATIENCE ?? 1)).unref())
  try {
    let said = ''
    const port = await Promise.race([late, ended, new Promise((r) => app.stderr.on('data', (d) => {
      said += d
      const m = /ws:\/\/127\.0\.0\.1:(\d+)/.exec(said)
      if (m) r(Number(m[1]))
    }))])
    assert.ok(port > 1000, `the app did not start: ${port}\n${said}`)
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
    let page
    while (!(page = browser.contexts()[0]?.pages().find((p) => p.url().startsWith('app://')))) await new Promise((r) => setTimeout(r, 50))
    await page.getByText('Price currency', { exact: true }).waitFor()
    await page.evaluate(async ([root, waits]) => {
      for (const [i, wait] of waits.entries()) {
        await window.api.ptyOpen(`q${i}`, { kind: 'shell', root }, 80, 24)
        if (window.api.platform !== 'win32') await window.api.ptyInput(`q${i}`, `trap 'sleep ${wait}; exit' HUP; while :; do sleep 0.01; done\r`)
      }
    }, [repo, waits])
    if (first) {
      await page.waitForTimeout(2500)
      await page.evaluate((text) => window.api.ptyInput('q0', `${text}\r`), first)
    }
    await page.waitForTimeout(rest)
    // Windows has no signal that asks a program to end. There, some terminals end by themselves while the window closes.
    if (windows) await page.evaluate(([n, exits]) => {
      for (let i = 0; exits && i < n; i += 2) void window.api.ptyInput(`q${i}`, 'exit\r')
      setTimeout(() => window.close(), 30 * n)
    }, [waits.length, exits]).catch(() => {})
    else app.kill('SIGTERM')
    return await Promise.race([ended, late])
  } finally { app.kill('SIGKILL') }
}

await new Promise((r) => { w.app.process().once('exit', r); w.app.close().catch(() => {}) })
if (windows) {
  await step('quits while several terminals end at the same time', async () => {
    for (let i = 0; i < 6; i++) assert.equal(await quitWith(Array(2 + i).fill(0)), 0)
  })
  await step('quits when its terminals have only just been opened', async () => {
    for (let i = 0; i < 3; i++) assert.equal(await quitWith([0, 0, 0], { rest: 60 * i, exits: false }), 0)
  })
  await step('quits when a program in a terminal does not want to end', async () => {
    const first = `node -e "process.on('SIGHUP', () => {}); process.on('SIGINT', () => {}); setTimeout(() => {}, 60000)"`
    assert.equal(await quitWith([0, 0], { first, exits: false }), 0)
  })
} else {
  await step('quits while programs in its terminals are still ending', async () => {
    for (let i = 0; i < 3; i++) assert.equal(await quitWith([0, 0.02, 0.05, 0.1, 0.2, 0.4]), 0)
  })
  await step('quits when a program in a terminal does not want to end', async () => {
    assert.equal(await quitWith([0, 60]), 0)
  })
}
rmSync(w.base, { recursive: true, force: true, maxRetries: 3 })
console.log('quit: done')
process.exit(0)
