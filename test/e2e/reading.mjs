// What makes code easier to read: brackets, the function at the top, the map, marks, and who changed a line.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { keys, open } from './world.mjs'

const w = await open('reading')
const { page, step, until, agent, menu, settings, shot, repo, profile } = w
const editor = page.locator('.editor .monaco-editor:visible').first()
const who = page.locator('.editor .beside.who').filter({ visible: true })
const saved = () => JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8'))
const text = async (l) => (await l.first().innerText()).replaceAll('\u00a0', ' ').trim()
const toast = (says) => page.locator('.toast', { hasText: says }).waitFor()

const long = `// TODO: round to the cent
export function invoice(lines: number[]) {
  // The word TODO below is only text.
  const TODO = 'TODO later'
${Array.from({ length: 90 }, (_, i) => `  if (lines[${i}] > ${i}) { console.log([${i}, TODO]) }`).join('\n')}
}
`
writeFileSync(join(repo, 'src/invoice.ts'), long)
w.git(repo, 'add', 'src')
w.git(repo, '-c', 'user.name=Ada', '-c', 'user.email=ada@example.com', 'commit', '-qm', 'Add invoices')
/** Where a line is. While the editor draws it anew, it is nowhere. */
async function line(n) {
  let box
  await until(`line ${n}`, async () => (box = await editor.locator('.view-line').evaluateAll((all, n) => all.map((l) => l.getBoundingClientRect().toJSON()).filter((b) => b.height).sort((a, b) => a.top - b.top)[n - 1], n)))
  return box
}
const click = async (n) => { const b = await line(n); await page.mouse.click(b.x + 60, b.y + b.height / 2) }

await step('marks what is left to do, and colors brackets by pairs', async () => {
  await agent('Fix flaky checkout test').click()
  await page.getByRole('tab', { name: 'Files', exact: true }).click()
  await page.getByRole('complementary', { name: 'Files' }).getByText('src', { exact: true }).click()
  await page.getByRole('complementary', { name: 'Files' }).getByText('invoice.ts', { exact: true }).click()
  await until('one mark', async () => (await editor.locator('.todo').count()) === 2)
  assert.deepEqual(await editor.locator('.todo').allInnerTexts(), ['TODO', 'TODO'])
  await page.getByRole('button', { name: 'Format', exact: true }).waitFor()
  await until('brackets', async () => (await editor.locator('.bracket-highlighting-1').count()) > 0)
})
await step('says who changed a line, once the cursor rests on it', async () => {
  await click(4)
  await who.waitFor()
  assert.equal(await text(who), 'Ada, just now · Add invoices')
  await shot('reading')
  await click(2)
  await until('at that line', async () => (await who.count()) === 1 && Math.abs((await who.boundingBox()).y - (await line(2)).y) < 8)
  await page.keyboard.press('End')
  await page.keyboard.type(' //')
  await until('mine now', async () => (await who.count()) === 1 && (await text(who)) === 'Not committed yet')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
  await menu('blame')
  await toast('Who changed a line is hidden.')
  await until('gone', async () => (await who.count()) === 0)
  await menu('blame')
  await who.waitFor()
})
await step('keeps the function at the top while it scrolls', async () => {
  const box = await editor.boundingBox()
  await page.mouse.move(box.x + 200, box.y + 200)
  await page.mouse.wheel(0, 900)
  await editor.locator('.sticky-widget').getByText('invoice', { exact: true }).waitFor()
  await shot('reading-sticky')
})
await step('shows a small map once that is on', async () => {
  const map = editor.locator('.minimap')
  assert.equal(await map.evaluate((e) => e.getBoundingClientRect().width), 0)
  await menu('map')
  await until('the map', async () => (await map.evaluate((e) => e.getBoundingClientRect().width)) > 20)
  await until('kept', () => saved().map === true)
  await shot('reading-map')
})
await step('has a switch for each of them', async () => {
  await settings('Code')
  for (const name of ['Colored brackets', 'Keep the function in view', 'Mark TODO and FIXME', 'Who changed a line', 'Small map of the file']) {
    const s = page.getByRole('switch', { name })
    assert.equal(await s.isChecked(), true, name)
    await s.click()
  }
  await until('kept', () => ['brackets', 'sticky', 'todos', 'blame', 'map'].every((k) => saved()[k] === false))
  await page.keyboard.press('Escape')
  await until('no marks', async () => (await editor.locator('.todo').count()) === 0)
  await until('plain brackets', async () => (await editor.locator('.bracket-highlighting-1').count()) === 0)
  await until('no map', async () => (await editor.locator('.minimap').evaluate((e) => e.getBoundingClientRect().width)) === 0)
  await until('nothing at the top', async () => (await editor.locator('.sticky-widget').filter({ visible: true }).getByText('invoice', { exact: true }).count()) === 0)
  await page.keyboard.press(keys.top)
  await page.waitForTimeout(600)
  assert.equal(await who.count(), 0)
})

// Closing would ask about it.
await page.keyboard.press(keys.save)
await w.step('saves the rest', () => until('saved', async () => (await page.getByRole('button', { name: 'Save', exact: true }).count()) === 0))
await w.close()
