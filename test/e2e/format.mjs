// The tools of a project format its files: the real Prettier, and rustfmt where there is one. Without any, the editor does what it can.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { linted } from './linted.mjs'
import { keys, open } from './world.mjs'

const w = await open('format')
const { page, step, until, agent, menu, settings, sent, shot, repo, tree } = w
const { cart, lines, question, change, tab, toast, composer, takeBack } = linted(w)
const saved = () => readFileSync(cart, 'utf8')
const firstLine = page.locator('.editor .monaco-editor:visible .view-line').first()
const format = page.getByRole('button', { name: 'Format', exact: true })

await step('asks before it formats with what the project has', async () => {
  await agent('Price currency').click()
  await page.getByRole('tab', { name: /Changes/ }).click()
  await change('cart.js').click()
  await question.waitFor()
  await format.click()
  // The answer to that goes on with what was asked for.
  await page.locator('.toast', { hasText: 'needs your OK first' }).getByRole('button', { name: 'Use it' }).click()
  await toast('Formatted with Prettier.')
  await until('formatted', async () => (await lines()).includes("  const label = 'Total: ' + sum"))
  assert.equal(await question.count(), 0)
})
await step('takes that back in one step', async () => {
  await page.getByRole('button', { name: 'Show changes' }).click()
  await firstLine.click()
  await page.keyboard.press(keys.undo)
  await until('as before', async () => (await lines()).includes('  const label = "Total: " + sum'))
  assert.ok((await lines()).some((l) => l.startsWith('    if (item.count == 0) { continue }')))
})
await step('changes nothing about a file that is only saved', async () => {
  await page.keyboard.press(keys.top)
  await page.keyboard.type('// Mine\n')
  await page.keyboard.press(keys.save)
  await until('saved', () => saved().startsWith('// Mine\n'))
  assert.ok(saved().includes('"Total: "'))
})
await step('formats on save once that is on, and never holds up a save', async () => {
  await settings('Code')
  await page.getByRole('switch', { name: 'Format when I save' }).click()
  await page.keyboard.press('Escape')
  await firstLine.click()
  await page.keyboard.press(keys.top)
  await page.keyboard.type('// Checked\n')
  await page.keyboard.press(keys.save)
  await until('formatted and saved', () => saved().startsWith('// Checked\n') && saved().includes("'Total: '") && saved().includes('    if (item.count == 0) {\n      continue\n    }\n'))
  await until('clean', async () => (await page.getByRole('button', { name: 'Save', exact: true }).count()) === 0)
  await page.keyboard.press(keys.top)
  await page.keyboard.type('const {\n')
  await page.keyboard.press(keys.save)
  await until('saved as it is', () => saved().startsWith('const {\n') && saved().includes('// Checked'))
  await takeBack('// Checked')
  await page.keyboard.press(keys.save)
  await until('whole again', () => saved().startsWith('// Checked'))
})
await step('keeps the line endings of a file', async () => {
  writeFileSync(join(tree, 'src/win.js'), "const a = 1;\r\nexport { a }\r\n")
  await w.refresh()
  await change('win.js').click()
  await until('open', async () => (await lines()).includes('const a = 1;'))
  await format.click()
  await until('formatted', async () => (await lines()).includes('const a = 1'))
  await page.keyboard.press(keys.save)
  await until('saved', () => readFileSync(join(tree, 'src/win.js'), 'utf8') === 'const a = 1\r\nexport { a }\r\n')
  await format.click()
  await toast('Prettier finds nothing to change.')
})
let rust = ''
try { rust = execFileSync('rustfmt', ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { /* Not on this computer. */ }
if (rust) await step('formats Rust with the edition of the project', async () => {
  mkdirSync(join(tree, 'engine/src'), { recursive: true })
  writeFileSync(join(tree, 'engine/Cargo.toml'), '[package]\nname = "engine"\nedition = "2021"\n')
  writeFileSync(join(tree, 'engine/src/lib.rs'), 'pub async fn go(a:i32)->i32{a+1}\n')
  await w.refresh()
  await change('lib.rs').click()
  await until('open', async () => (await lines()).some((l) => l.includes('async fn go')))
  await format.click()
  await toast('Formatted with rustfmt.')
  await until('formatted', async () => (await lines()).includes('pub async fn go(a: i32) -> i32 {'))
  await page.keyboard.press(keys.save)
  await until('saved', () => readFileSync(join(tree, 'engine/src/lib.rs'), 'utf8') === 'pub async fn go(a: i32) -> i32 {\n    a + 1\n}\n')
})
await step('says what is missing, and offers to install it', async () => {
  rmSync(join(repo, 'node_modules'))
  await tab('cart.js').click()
  await format.click()
  await toast('This project uses Prettier, but its packages are not installed.')
  assert.equal(await page.locator('.toast').getByRole('button', { name: 'Install them' }).count(), 1)
})
await step('formats the way of the editor in a project without a formatter, and lets Claude add one', async () => {
  writeFileSync(join(tree, 'src/tax.js'), 'export function tax(cents){\nreturn cents*0.2\n}\n')
  await w.refresh()
  await change('tax.js').click()
  await until('open', async () => (await lines()).some((l) => l.includes('return cents*0.2')))
  // What Claudus knew a moment ago does not count once someone clicks.
  await page.evaluate((at) => window.api.codeHelpers(at, 'src/tax.js'), tree)
  for (const f of ['.prettierrc', 'eslint.config.mjs']) for (const dir of [repo, tree]) rmSync(join(dir, f))
  for (const dir of [repo, tree]) writeFileSync(join(dir, 'package.json'), '{ "name": "shop-api" }\n')
  await format.click()
  await toast('Formatted the way of this editor, because the project has no formatter.')
  await until('formatted', async () => (await lines()).some((l) => /^ +return cents \* 0\.2$/.test(l)))
  await page.getByRole('button', { name: 'Let Claude add Prettier' }).click()
  await until('the message', async () => (await composer.inputValue()).startsWith('Add Prettier to this project.'))
  assert.deepEqual(sent('aaaa1111'), [])
  await composer.fill('')
  rmSync(join(tree, 'engine'), { recursive: true, force: true })
  await settings('Code')
  await page.getByText('Nothing here formats or checks the code yet.').waitFor()
  await shot('format-none')
  await page.getByRole('button', { name: 'Let Claude add them' }).click()
  await until('the message', async () => (await composer.inputValue()).startsWith('Add a formatter and a linter to this project'))
})

// Closing would ask about the text that is not saved.
await tab('tax.js').click()
await page.keyboard.press(keys.save)
await w.step('saves the rest', async () => {
  await until('saved', () => /^ +return cents \* 0\.2$/m.test(readFileSync(join(tree, 'src/tax.js'), 'utf8')))
  // It is on the disk a moment before the window knows, and until then closing would ask.
  await until('clean', async () => (await page.getByRole('button', { name: 'Save', exact: true }).count()) === 0)
})
await w.close()
