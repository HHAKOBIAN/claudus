// Opens chats, a terminal and a second window, and quits, again and again. For a fault that shows once in many hundred times.
// node test/quit-again.mjs <minutes>. SOON=1: always right after the second window has closed.
import { rmSync } from 'node:fs'
import { threads } from './e2e/threads.mjs'
import { open, sayHowItEnds } from './e2e/world.mjs'

const until = Date.now() + Number(process.argv[2] ?? 1) * 60000
let times = 0
let longest = 0
while (Date.now() < until) {
  if (process.env.SOON) times = Math.ceil(times / 4) * 4
  const w = await open(`again-${process.pid}`)
  const { app, page, agent } = w
  const electron = app.process()
  let said = ''
  electron.stderr.on('data', (d) => (said += d))
  for (const name of ['Price currency', 'Upgrade to Node 24', 'Fix flaky checkout test'].slice(times % 3)) {
    await agent(name).click()
    await page.waitForTimeout(150)
  }
  if (times % 2) await w.menu('terminal')
  if (times % 6 === 5) {
    // A program that does not react when its terminal closes. It ends by itself, in case it is left behind.
    await page.locator('.xterm-helper-textarea').last().focus()
    await page.keyboard.type(`node -e "process.on('SIGHUP', () => {}); setTimeout(() => {}, 30000)"`)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1500)
  }
  if (times % 4 < 3) {
    const second = await w.another(() => w.menu('new-window'))
    await second.locator('.agents').waitFor()
    await Promise.all([second.waitForEvent('close'), second.evaluate(() => setTimeout(() => window.close(), 0)).catch(() => {})])
  }
  // At different moments of what goes on in the background.
  if (times % 4) await page.waitForTimeout([0, 40, 200, 900][times % 4])
  if (process.env.SAY_END) await sayHowItEnds(app)
  const from = Date.now()
  const ended = new Promise((r) => electron.once('exit', (code, signal) => r(signal ?? code)))
  app.close().catch(() => {})
  const how = await Promise.race([ended, new Promise((r) => setTimeout(r, 40000, 'still open'))])
  times++
  longest = Math.max(longest, Date.now() - from)
  if (how !== 0 || w.broken.length) {
    console.log(`Time ${times}: ${how}\n${said}\n${how === 'still open' ? threads(electron.pid) : ''}`)
    electron.kill('SIGKILL')
    process.exit(1)
  }
  rmSync(w.base, { recursive: true, force: true, maxRetries: 3 })
}
console.log(`Quit ${times} times, the longest took ${longest} ms.`)
process.exit(0)
