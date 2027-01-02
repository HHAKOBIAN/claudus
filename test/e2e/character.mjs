import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { changeList } from '../fake-list.mjs'
import { open } from './world.mjs'

// You have a character of your own in the office. It waits for an answer there, and takes breaks.
const w = await open('character')
const { page, step, until, agent, menu, shot, at, state, refresh } = w
const office = page.frameLocator('iframe[title^="Office"]')
const frame = () => page.frames().find((f) => f.url().startsWith('ext://little-office/'))
const tab = page.getByRole('tab', { name: 'Office' })
const button = (name) => office.getByRole('button', { name, exact: true })
// The button at the top with your name. In 3D you have a tag with your name too.
const top = office.locator('#me')
const named = (name) => top.filter({ hasText: new RegExp(`^${name}$`) }).waitFor()
const pick = (group, name) => office.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click()
const change = (name, to) => changeList(state, (all) => all.map((s) => (s.name === name ? { ...s, ...to } : s)))
const kept = () => { try { return JSON.parse(readFileSync(at('profile/extension-data/little-office.json'), 'utf8')) } catch { return {} } }
const look = (name) => office.getByRole('group', { name: 'How the office looks' }).getByRole('button', { name })
const world = () => frame().evaluate(() => world?.state() ?? null)
const you = async () => (await world())?.people.find((p) => p.kind === 'you')
/**
 * Writes down what happens in the office in 3D, picture by picture. On a busy computer a click can take seconds until it
 * is back here, and by then a walk or petting the cat is over. So the test reads this, and not only what is there when it looks.
 */
const watchYou = () => frame().evaluate(() => {
  const first = !window.did
  window.did = []
  const look = () => {
    const s = world?.state(), p = s?.people.find((x) => x.kind === 'you')
    if (p) {
      const is = { pose: p.pose, busy: p.busy, happy: s.happy, act: s.act, size: `${document.getElementById('world').clientWidth} ${s.room.w}`, others: s.people.filter((x) => x.with || x.away).map((x) => `${x.name} ${x.with || 'here'} ${x.pose}`).join() }
      if (JSON.stringify(did.at(-1)?.is) !== JSON.stringify(is)) did.push({ at: Math.round(performance.now()), time: +s.time.toFixed(1), frames: s.frames, takes: s.takes, level: s.level, x: p.x, z: p.z, is })
    }
    requestAnimationFrame(look)
  }
  if (first) look()
})
/** Says what happened when it fails. */
const step3D = (name, run) => step(name, async () => {
  try { await run() } catch (e) {
    console.log((await frame().evaluate(() => window.did ?? [])).slice(-60).map((d) => `      ${JSON.stringify(d)}`).join('\n'))
    throw e
  }
})
const saw = (what, it) => until(what, async () => (await frame().evaluate(() => did)).some(it))
const youPet = (what) => saw(what, (d) => d.is.pose === 'pet' && d.is.happy)
/** How many have a coffee together. */
const sips = (d) => d.is.act === 'coffee' ? d.is.others.split(',').filter((o) => o.endsWith(' coffee sip')).length : 0
const mine = () => frame().evaluate(() => ({ act: mine.act?.what ?? 'desk', crew: mine.crew.map((c) => c.name), walks: mine.walks }))

await step('asks about the empty chair, and only once', async () => {
  await agent('Price currency').click()
  // Nobody needs you for now, so there is time for a coffee.
  change('Fix flaky checkout test', { state: 'working', status: 'busy', waitingFor: undefined })
  await refresh()
  await tab.click()
  await office.getByText('Your chair is still empty.').waitFor()
  await shot('character-ask')
  await button('Not now').click()
  await office.getByText('Your chair is still empty.').waitFor({ state: 'hidden' })
  await until('it is kept', () => kept().asked === true)
  await page.reload()
  await tab.click()
  await office.locator('.desk').first().waitFor()
  await named('You')
  assert.equal(await office.getByText('Your chair is still empty.').isVisible(), false)
})
await step('lets you choose how you look', async () => {
  await top.click()
  await office.getByRole('textbox', { name: 'Name' }).fill('Ada')
  await pick('Hair', 'Bun')
  await pick('Color of it', 'Red')
  await pick('Skin', 'Brown')
  await pick('Shirt', 'Violet')
  await pick('Drink', 'Tea')
  await button('Glasses').click()
  const preview = () => frame().evaluate(() => { const c = document.getElementById('preview'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return new Set(Array.from({ length: d.length / 4 }, (_, i) => d.slice(i * 4, i * 4 + 4).join())).size })
  assert.ok(await preview() > 6)
  await shot('character-maker')
  await button('Take a seat').click()
  await named('Ada')
  await office.getByRole('heading', { name: "Ada's corner" }).waitFor()
  await until('it is kept', () => kept().you?.name === 'Ada')
  const { style, hair, skin, shirt, drink, glasses, beard } = kept().you
  assert.deepEqual([style, hair, skin, shirt, drink, glasses, beard], ['bun', '#b5482a', '#9a623f', 'violet', 'tea', true, false])
  // That was switched on below, and is a setting like any other.
  await until('the reminder', () => JSON.parse(readFileSync(at('profile/settings.json'), 'utf8')).breaks === 50)
  await page.waitForTimeout(300)
  await shot('character-corner')
})
await step('has a coffee with an agent that has an answer, until someone needs you', async () => {
  assert.equal((await mine()).act, 'desk')
  change('Upgrade to Node 24', { state: 'done', status: 'idle' })
  await until('the coffee', async () => { await refresh(); return (await mine()).act === 'coffee' })
  const { crew } = await mine()
  assert.ok(crew.length > 0)
  await office.getByText(new RegExp(`^With .*${crew[0]}`)).waitFor()
  await page.waitForTimeout(1500)
  await shot('character-coffee')
  change('Fix flaky checkout test', { state: 'blocked', status: 'waiting', waitingFor: 'permission prompt' })
  await until('back at the desk', async () => { await refresh(); return (await mine()).act === 'desk' })
  change('Fix flaky checkout test', { state: 'working', status: 'busy', waitingFor: undefined })
  await refresh()
})
await step('does what you click, and takes the break with you', async () => {
  await office.locator('#mine').getByRole('button', { name: /^Tea/ }).click()
  await until('the tea', async () => (await mine()).act === 'coffee')
  await top.click()
  const card = office.getByRole('region', { name: 'You' })
  assert.equal(await card.getByRole('combobox').inputValue(), '50')
  await shot('character-card')
  await card.getByRole('button', { name: 'Take a break' }).click()
  const { on } = await page.evaluate(() => window.api.breaks())
  await page.locator('.break').getByRole('button', { name: "I'm back" }).waitFor()
  await until('you do it', async () => { const { act } = await mine(); return act === on.does })
  await top.click()
  await card.getByRole('button', { name: "I'm back" }).click()
  await until('the end of it', async () => (await mine()).act === 'desk' && (await page.evaluate(() => window.api.breaks())).on === null)
  await menu('break')
  await until('the break from elsewhere', async () => (await mine()).act !== 'desk')
  await menu('break')
  await until('that is over too', async () => (await mine()).act === 'desk')
})
// A computer without a graphics card has no 3D, for example those of GitHub.
const can = await frame().evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
if (can) await step3D('sits in the 3D office too, and walks where you click', async () => {
  await look('3D').click()
  await watchYou()
  await until('you sit there', async () => { const p = await you(); return p?.name === 'Ada' && !p.busy })
  await page.getByRole('button', { name: 'Make the panel large' }).click()
  await until('it is large', async () => (await office.locator('#world').boundingBox()).width > 600)
  // Everyone can get another place then, and the view moves there. Without a graphics card that takes a while.
  let was = ''
  await until('the view stands still', async () => {
    await page.waitForTimeout(300)
    const is = await frame().evaluate(() => { const s = world.state(), b = document.getElementById('world'); return { frames: s.frames, view: JSON.stringify([b.clientWidth, b.clientHeight, s.room, s.at(0, 0), s.at(1, 1)]) } })
    const still = is.view === was.view && is.frames > was.frames + 2
    if (is.view !== was.view) was = is
    return still
  })
  const box = await office.locator('#world').boundingBox()
  const click = (p) => page.mouse.click(box.x + p.x, box.y + p.y)
  const before = await you()
  const there = await frame().evaluate(() => { const r = world.state().room; return world.state().at(r.w - 1, 0.9) })
  await watchYou()
  await click(there)
  await saw('you walk', (d) => d.is.busy > 0)
  await saw('you are there', (d) => !d.is.busy && Math.hypot(d.x - before.x, d.z - before.z) > 0.8)
  await watchYou()
  const thing = async (id) => (await world()).things.find((t) => t.id === id)
  // The cat walks about, so it can be gone before the click. Once it noticed you, it waits.
  await until('the cat waits for you', async () => { await click((await thing('cat')).on); await page.waitForTimeout(300); return (await frame().evaluate(() => did)).some((d) => d.is.happy) })
  await youPet('you pet the cat')
  await shot('character-cat')
  await click((await thing('coffee')).on)
  await saw('the coffee', (d) => sips(d) > 1)
  await page.waitForTimeout(700)
  await shot('character-3d')
})
if (can) await step3D('has a coffee there with whoever brings an answer', async () => {
  await top.click()
  await frame().evaluate(() => perform('desk'))
  await office.getByRole('region', { name: 'You' }).getByRole('button', { name: 'Close' }).click()
  await until('back at the desk', async () => { const p = await you(); return !p.busy && !p.with })
  await watchYou()
  change('Fix flaky checkout test', { state: 'done', status: 'idle' })
  const comes = (d) => d.is.act === 'coffee' && d.is.others.includes('Fix flaky checkout test coffee')
  await until('someone comes with it', async () => { await refresh(); return (await frame().evaluate(() => did)).some(comes) })
  await saw('you come along', (d) => comes(d) && d.is.pose === 'sip')
  await shot('character-3d-answer')
  await look('Flat').click()
})
if (can) await step3D('keeps the time of the clock where pictures are slow', async () => {
  // Without a graphics card, a picture is only there after a while.
  await frame().evaluate(() => {
    const gl = WebGL2RenderingContext.prototype, { fenceSync, getSyncParameter } = gl, at = new WeakMap()
    gl.fenceSync = function (...a) { const s = fenceSync.apply(this, a); at.set(s, performance.now()); return s }
    gl.getSyncParameter = function (s, what) { return performance.now() - at.get(s) < 600 ? this.UNSIGNALED : getSyncParameter.call(this, s, what) }
  })
  await look('3D').click()
  await until('you are there', async () => !!(await you()))
  const now = () => frame().evaluate(() => [world.state().time, performance.now() / 1000])
  await until('it goes on', async () => (await now())[0] > 1)
  const a = await now()
  await page.waitForTimeout(6000)
  const b = await now()
  assert.ok((b[0] - a[0]) / (b[1] - a[1]) > 0.5, `${b[0] - a[0]} of ${b[1] - a[1]} seconds`)
  // Even slower, more than four seconds go by from one picture to the next. Each of them still shows what someone does.
  await watchYou()
  await frame().evaluate(() => {
    const next = requestAnimationFrame
    let ahead = 0
    window.requestAnimationFrame = (draw) => next((now) => draw(now + (ahead += 4200)))
    perform('cat')
  })
  await youPet('you pet the cat there too')
  await look('Flat').click()
})
await step('looks the same later, and can change', async () => {
  await page.reload()
  await tab.click()
  await top.click()
  await button('Change how you look').click()
  assert.equal(await office.getByRole('textbox', { name: 'Name' }).inputValue(), 'Ada')
  assert.equal(await office.getByRole('group', { name: 'Hair', exact: true }).getByRole('button', { name: 'Bun' }).getAttribute('aria-pressed'), 'true')
  await pick('Hair', 'Cap')
  await page.keyboard.press('Escape')
  assert.equal(kept().you.style, 'bun')
  await top.click()
  await button('Change how you look').click()
  await office.getByRole('textbox', { name: 'Name' }).fill('')
  await pick('Hair', 'Cap')
  await button('Save').click()
  await until('it is kept', () => kept().you.style === 'cap')
  await named('You')
  // Whatever is in the file, someone comes of it.
  writeFileSync(at('profile/extension-data/little-office.json'), JSON.stringify({ you: { name: 5, style: 'x', hair: null, shirt: 'url(x)' } }))
  await page.reload()
  await tab.click()
  await office.getByRole('heading', { name: 'Your corner' }).waitFor()
})
await w.close()
