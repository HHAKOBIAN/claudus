import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mac, open } from './world.mjs'

const w = await open('breaks')
const { app, page, step, until, agent, menu, shot, at, inFront, notices } = w
const card = page.getByRole('region', { name: 'Break' }).or(page.getByRole('status', { name: 'Break' }))
const settings = page.getByRole('dialog', { name: 'Settings' })
const now = () => page.evaluate(() => window.api.breaks())
const button = (name) => card.getByRole('button', { name, exact: true })

// The clock of the app goes on by these minutes, and nobody was away meanwhile. Waking up makes it look at the clock.
await app.evaluate(({ powerMonitor }) => {
  const real = Date.now
  globalThis.ahead = 0
  globalThis.idle = 0
  Date.now = () => real() + globalThis.ahead
  powerMonitor.getSystemIdleTime = () => globalThis.idle
})
// The window has a clock of its own.
await page.evaluate(() => { const real = Date.now; window.ahead = 0; Date.now = () => real() + window.ahead })
const ahead = (minutes) => page.evaluate((m) => { window.ahead += m * 60_000 }, minutes)
const work = (minutes) => ahead(minutes).then(() => app.evaluate(({ powerMonitor }, minutes) => {
  for (let m = 0; m < minutes; m += 2) { globalThis.ahead += Math.min(2, minutes - m) * 60_000; powerMonitor.emit('resume') }
}, minutes))
const away = (minutes) => ahead(minutes).then(() => app.evaluate(({ powerMonitor }, minutes) => {
  globalThis.ahead += minutes * 60_000
  globalThis.idle = minutes * 60
  powerMonitor.emit('resume')
  globalThis.idle = 0
}, minutes))

await step('says nothing about breaks until you ask for it', async () => {
  await agent('Price currency').click()
  assert.equal((await now()).every, 0)
  await work(120)
  assert.equal((await now()).due, null)
  assert.equal(await card.count(), 0)
  await w.settings('General')
  const every = settings.getByRole('combobox', { name: /^Remind me to take a break/ })
  assert.equal(await every.inputValue(), '0')
  await every.selectOption('45')
  await until('it is kept', () => JSON.parse(readFileSync(at('profile/settings.json'), 'utf8')).breaks === 45)
  await shot('breaks-setting')
  await page.keyboard.press('Escape')
})
await step('suggests one after so many minutes of work, and not after a pause', async () => {
  await work(30)
  await away(6)
  await work(44)
  assert.equal((await now()).due, null)
  await inFront(false)
  await work(2)
  await card.waitFor()
  const { due, since } = await now()
  assert.ok(due.title && since)
  await card.getByText(due.title, { exact: true }).waitFor()
  await card.getByText(/^4\d minutes at the screen\./).waitFor()
  // No window is in front, so the system says it, and only once.
  await work(4)
  const said = await notices()
  assert.equal(said.length, 1, said.join('\n'))
  assert.ok(said[0].startsWith(`Time for a break: ${due.title.toLowerCase()}: 4`), said[0])
  await shot('breaks-due')
})
await step('can suggest something else, and asks again later', async () => {
  const first = (await now()).due.id
  await button('Other').click()
  await until('another one', async () => { const { due } = await now(); return due && due.id !== first })
  await button('Later').click()
  await until('it is gone', async () => (await card.count()) === 0)
  await work(8)
  assert.equal((await now()).due, null)
  await inFront(true)
  await work(4)
  await card.waitFor()
  // The card is in front of you this time.
  assert.equal((await notices()).length, 1)
})
await step('counts down while you are away, and starts again after it', async () => {
  const { due } = await now()
  await button(`Take ${due.minutes} min`).click()
  const left = card.getByRole('timer')
  await left.waitFor()
  assert.match(await left.innerText(), due.minutes === 30 ? /^(30|29):\d\d$/ : /^\d+:\d\d$/)
  const { on, until: ends } = await now()
  assert.equal(on.id, due.id)
  assert.ok(ends > 0)
  await shot('breaks-on')
  await inFront(false)
  await away(due.minutes + 1)
  await until('it is over', async () => (await now()).on === null && (await card.count()) === 0)
  assert.match((await notices()).at(-1), /^Your break is over: /)
  await work(40)
  assert.equal((await now()).due, null)
  await work(6)
  await card.waitFor()
  await button('Skip this break').click()
  await until('skipped', async () => (await card.count()) === 0 && (await now()).due === null)
})
await step('starts and ends with keys, from the menu and from the list of everything', async () => {
  const keys = mac ? 'Alt+Meta+b' : 'Alt+Shift+k'
  await page.keyboard.press(keys)
  await button("I'm back").waitFor()
  await page.keyboard.press(keys)
  await until('ended', async () => (await card.count()) === 0)
  await menu('break')
  await button("I'm back").click()
  await until('ended again', async () => (await now()).on === null)
  await menu('commands')
  await page.getByPlaceholder('Run a command, open a file').fill('break')
  await page.locator('.palette').getByText('Take a break', { exact: true }).click()
  await card.getByRole('timer').waitFor()
})
await step('is there on top of a file that covers the list', async () => {
  await agent('Price currency').click()
  await page.getByRole('tab', { name: /Changes/ }).click()
  await page.locator('.change', { hasText: 'price.ts' }).first().click()
  await until('the file', async () => (await w.editorText()).includes('Intl.NumberFormat'))
  await page.getByRole('button', { name: 'Where files open' }).filter({ visible: true }).click()
  await page.locator('.menu:popover-open .entry').filter({ has: page.getByText('Large', { exact: true }) }).click()
  await until('the list is covered', async () => !(await agent('Price currency').isVisible()))
  await card.filter({ visible: true }).getByRole('timer').waitFor()
  await shot('breaks-file')
  await button("I'm back").filter({ visible: true }).click()
  await until('ended', async () => (await card.count()) === 0)
})
await w.close()
