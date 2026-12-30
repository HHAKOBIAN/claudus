// Markdown files: with headings and pictures or as they are written, and what is in them can't do any harm.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { png } from './pictures.mjs'
import { keys, open } from './world.mjs'

const w = await open('markdown')
const { app, page, step, until, agent, say, shot, tree, at, state, editorText, profile } = w
const files = page.getByRole('complementary', { name: 'Files' })
const editor = page.locator('section.editor')
const paper = editor.locator('.paper').filter({ visible: true })
const way = (name) => editor.getByRole('radiogroup', { name: 'What to show' }).getByRole('radio', { name })
const inTree = (name) => files.getByRole('treeitem', { name, exact: true }).getByRole('button').first()
const tab = (name) => page.locator('.strip').filter({ visible: true }).getByRole('button', { name, exact: true })
const chatTab = page.getByRole('button', { name: 'Chat', exact: true }).filter({ visible: true })
const saved = () => JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8'))
await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (url) => void globalThis.opened.push(url) })
const opened = () => app.evaluate(() => globalThis.opened)
const asked = []
page.on('request', (r) => asked.push(r.url()))

mkdirSync(join(tree, 'docs/pics'), { recursive: true }); mkdirSync(at('out'))
writeFileSync(join(tree, 'docs/pics/shop.png'), png(600, 200))
writeFileSync(join(tree, 'docs/setup.md'), '# Set it up\n\n![The shop](pics/shop.png)\n\nBack to [the start](../GUIDE.md) or to [the code](/src/price.ts).\n')
const GUIDE = `---
name: guide
description: How the shop works
---

<h1 align="center">The shop</h1>

<p align="center">
  <img src="docs/pics/shop.png" width="300" alt="Our shop">
  <br>
  <a href="https://example.com/shop">Website</a> &nbsp;&middot;&nbsp; <b>Version 2</b>
</p>

[![Build](https://img.example.com/build.svg)](https://ci.example.com) ![Stars](https://img.example.com/stars.svg)

- [Prices](#prices--taxes)
- [Setup](docs/setup.md)

<!-- a note that nobody sees -->
<script>window.hacked = 1</script>
<img src="x" onerror="window.hacked = 2">
<a href="javascript:window.hacked=3">Odd link</a>

Press <kbd>Enter</kbd>, H<sub>2</sub>O, and use \`<Button>\`. A <Price> stays as it is.

| Product | Price |
|:--------|------:|
| Shoes   |    49 |
| Hat     |    19 |

- [x] Prices
- [ ] Taxes

> A quote under a list.

\`\`\`bash
npm install
\`\`\`

<details>
<summary>More about taxes</summary>

They are **included**. See \`src/price.ts\`.

</details>

${Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1} of the long part.\n`).join('\n')}
## Prices & taxes

This is far down.

${Array.from({ length: 30 }, (_, i) => `Later paragraph ${i + 1}.\n`).join('\n')}`
writeFileSync(join(tree, 'GUIDE.md'), GUIDE)

await step('opens a Markdown file formatted, with what files have and messages do not', async () => {
  await agent('Price currency').click()
  await inTree('GUIDE.md').click()
  await paper.getByRole('heading', { name: 'The shop', level: 1 }).waitFor()
  assert.equal(await way('Formatted').getAttribute('aria-checked'), 'true')
  await paper.getByText('description: How the shop works').waitFor()
  assert.equal(await paper.getByRole('heading', { name: /name: guide/ }).count(), 0)
  const image = paper.getByRole('img', { name: 'Our shop' })
  await until('the picture', () => image.evaluate((i) => i.complete && i.naturalWidth === 600))
  assert.equal(Math.round((await image.boundingBox()).width), 300)
  await paper.getByText('Website').waitFor()
  assert.ok((await paper.innerText()).includes('Website \u00a0·\u00a0 Version 2'))
  assert.equal(await paper.getByRole('heading', { name: 'The shop' }).evaluate((e) => getComputedStyle(e).textAlign), 'center')
  assert.equal(await paper.locator('kbd').innerText(), 'Enter')
  assert.equal(await paper.locator('sub').innerText(), '2')
  await paper.getByText('A <Price> stays as it is.').waitFor()
  assert.equal(await paper.getByRole('cell', { name: '49' }).evaluate((e) => getComputedStyle(e).textAlign), 'right')
  await paper.locator('.code').getByRole('button', { name: 'Run' }).waitFor({ state: 'attached' })
  assert.equal(await paper.getByText('They are included.').isVisible(), false)
  await paper.getByText('More about taxes').click()
  await paper.getByText('They are included.').waitFor()
  await shot('markdown')
  // Everything keeps its distance, also what stands under a list.
  const gap = await paper.locator('blockquote').evaluate((e) => e.getBoundingClientRect().top - e.previousElementSibling.getBoundingClientRect().bottom)
  assert.ok(gap > 8, `${gap} px between a list and a quote`)
})
await step('runs nothing, and loads nothing from the internet', async () => {
  assert.equal(await page.evaluate(() => window.hacked), undefined)
  assert.ok(!(await paper.innerText()).match(/hacked|a note that nobody sees/))
  assert.equal(await paper.locator('script, [onerror]').count(), 0)
  await paper.getByText('Odd link').click()
  assert.equal(await page.evaluate(() => window.hacked), undefined)
  assert.deepEqual(asked.filter((u) => /example\.com/.test(u)), [])
  await paper.getByRole('link', { name: 'Stars' }).click()
  await until('the browser', async () => (await opened()).includes('https://img.example.com/stars.svg'))
  await paper.getByRole('link', { name: 'Build' }).click()
  await until('the browser', async () => (await opened()).includes('https://ci.example.com/'))
})
await step('follows its links: a heading, another file, a file from the top of the project', async () => {
  await paper.getByRole('link', { name: 'Prices' }).click()
  await until('the heading', () => paper.evaluate((p) => { const h = [...p.querySelectorAll('h2')].at(-1).getBoundingClientRect().top - p.getBoundingClientRect().top; return h >= 0 && h < 60 }))
  await paper.evaluate((p) => { p.scrollTop = 0 })
  await paper.getByRole('link', { name: 'Setup' }).click()
  await paper.getByRole('heading', { name: 'Set it up' }).waitFor()
  await until('its picture', () => paper.getByRole('img', { name: 'The shop' }).evaluate((i) => i.naturalWidth === 600))
  await paper.getByRole('link', { name: 'the code' }).click()
  await until('the code', async () => (await editorText()).includes('formatPrice'))
  await tab('setup.md').click()
  await paper.getByRole('link', { name: 'the start' }).click()
  await paper.getByRole('heading', { name: 'The shop', level: 1 }).waitFor()
  assert.equal(await tab('GUIDE.md').count(), 1)
})
await step('switches to the text and back, at the same place', async () => {
  await paper.getByRole('link', { name: 'Prices' }).click()
  await page.waitForTimeout(200)
  await way('Text').click()
  await until('the text', async () => (await editorText()).includes('## Prices & taxes'))
  assert.ok(!(await editorText()).includes('name: guide'))
  await shot('markdown-text')
  await way('Formatted').click()
  await until('the same place', () => paper.evaluate((p) => { const h = [...p.querySelectorAll('h2')].at(-1).getBoundingClientRect().top - p.getBoundingClientRect().top; return h > -40 && h < 120 }))
})
await step('shows what was just written, before it is saved', async () => {
  await way('Text').click()
  await editor.locator('.monaco-editor').first().click()
  await page.keyboard.press(keys.top)
  await page.keyboard.press(keys.all)
  await page.keyboard.type('# New title')
  await way('Formatted').click()
  await paper.getByRole('heading', { name: 'New title' }).waitFor()
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  await until('saved', () => readFileSync(join(tree, 'GUIDE.md'), 'utf8').startsWith('# New title'))
})
await step('follows Claude while it writes', async () => {
  writeFileSync(join(tree, 'GUIDE.md'), '# From Claude\n\nMore to come\n')
  await paper.getByRole('heading', { name: 'From Claude' }).waitFor()
  writeFileSync(join(tree, 'GUIDE.md'), '')
  await paper.getByText('This file is empty.').waitFor()
})
await step('opens the next one the way the last one was looked at', async () => {
  await inTree('CLAUDE.md').click()
  await paper.getByRole('heading', { name: 'Shop API' }).waitFor()
  await way('Text').click()
  await until('kept', () => saved().markdown === 'text')
  await page.getByRole('button', { name: 'Close setup.md' }).filter({ visible: true }).click()
  await inTree('docs').click()
  await inTree('setup.md').click()
  await until('as text', async () => (await editorText()).includes('# Set it up'))
  await way('Formatted').click()
  await paper.getByRole('heading', { name: 'Set it up' }).waitFor()
  await until('kept', () => saved().markdown === 'formatted')
})
await step('compares it with the last commit as text', async () => {
  await tab('CLAUDE.md').click()
  await way('Text').click()
  await editor.getByRole('button', { name: 'Show changes' }).click()
  assert.equal(await way('Text').getAttribute('aria-checked'), 'true')
  await way('Formatted').click()
  await paper.getByRole('heading', { name: 'Shop API' }).waitFor()
  // The last commit takes a while to come. What was clicked meanwhile counts.
  await way('Text').click()
  const changes = editor.locator('.monaco-diff-editor')
  if (await changes.isVisible()) await editor.getByRole('button', { name: 'Show changes' }).click()
  await changes.waitFor({ state: 'hidden' })
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('git:original')
    ipcMain.handle('git:original', () => new Promise((done) => { globalThis.answer = () => done('# Shop\n') }))
  })
  await editor.getByRole('button', { name: 'Show changes' }).click()
  await until('asked', () => app.evaluate(() => !!globalThis.answer))
  await way('Formatted').click()
  await app.evaluate(() => globalThis.answer())
  await page.waitForTimeout(300)
  assert.equal(await way('Formatted').getAttribute('aria-checked'), 'true')
  await way('Text').click()
  await changes.waitFor()
  await way('Formatted').click()
})
await step('reads one that Claude wrote outside the project, and does not change it', async () => {
  const plan = at('out/plan.md')
  writeFileSync(plan, '# The plan\n\n1. Prices\n2. Taxes\n')
  await chatTab.click()
  say(`The plan is in ${plan}.`)
  const card = page.getByRole('list', { name: 'Files from Claude' }).getByRole('listitem').filter({ hasText: 'plan.md' })
  await card.getByRole('button', { name: 'Open', exact: true }).click()
  await paper.getByRole('heading', { name: 'The plan' }).waitFor()
  await shot('markdown-outside')
  await editor.getByRole('button', { name: 'Save a copy…' }).waitFor()
  await way('Text').click()
  await until('its text', async () => (await editorText()).includes('1. Prices'))
  assert.equal(await editor.getByRole('button', { name: 'Show changes' }).count(), 0)
  await editor.locator('.monaco-editor').first().click()
  await page.keyboard.type('x')
  assert.equal(await editor.getByRole('button', { name: 'Save', exact: true }).count(), 0)
  await way('Formatted').click()
  writeFileSync(plan, '# A better plan\n')
  await paper.getByRole('heading', { name: 'A better plan' }).waitFor()
  assert.equal(await editor.getByRole('button', { name: 'Save', exact: true }).count(), 0, 'nothing to save')
})
await w.close()
