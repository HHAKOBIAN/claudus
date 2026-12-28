import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { open } from './world.mjs'

const w = await open('extensions')
const { page, app, step, until, agent, menu, sent, dispatched, shot, at, profile, git } = w
const folder = (id) => join(profile, 'extensions', id)
/** Opens the page of something in the list. */
const card = (name) => page.locator('dialog .card, dialog article .grow', { hasText: name })
const detail = page.locator('dialog .detail')
const back = () => page.getByRole('button', { name: 'Back' }).click()
const frame = (title) => page.frameLocator(`iframe[title^="${title}"]`)
/** A button on the page with the permissions. */
const agree = (name) => detail.getByRole('button', { name, exact: true })
const message = page.getByLabel('Message', { exact: true })

await step('shows what an extension may do before it is installed', async () => {
  await agent('Price currency').click()
  await message.waitFor()
  await menu('extensions')
  await card('Review checklist').click()
  await page.getByText('Read the files and changes of the folder on screen').waitFor()
  await page.getByText('Write text for Claude, which you still send yourself').waitFor()
  assert.ok(!existsSync(folder('review-checklist')))
  await shot('permissions')
  await agree('Add').click()
  await page.getByText('Review checklist is on').waitFor()
  await shot('extension-added')
})
await step('runs a panel that sees the changes and keeps what it saved', async () => {
  await detail.getByRole('button', { name: 'Review A panel next to Files and Changes' }).click()
  const panel = frame('Review')
  await panel.getByText('0 of 4 files reviewed').waitFor()
  await panel.getByRole('checkbox', { name: 'Reviewed src/price.ts' }).check()
  await panel.getByText('1 of 4 files reviewed').waitFor()
  await panel.getByRole('button', { name: 'src/price.ts' }).click()
  await until('opened', async () => (await w.editorText()).includes('Intl.NumberFormat'))
  await until('kept', () => existsSync(join(profile, 'extension-data/review-checklist.json')) && readFileSync(join(profile, 'extension-data/review-checklist.json'), 'utf8').includes('src/price.ts'))
  await shot('panel')
})
await step('closes a menu when a panel is clicked', async () => {
  await page.getByRole('button', { name: 'Account and usage' }).click()
  await page.locator('.menu:popover-open').waitFor()
  // The bottom of the panel: on a small screen the menu covers the top.
  const { x, y, height } = await page.locator('iframe[title^="Review"]').boundingBox()
  await page.mouse.click(x + 12, y + height - 12)
  await until('closed', async () => (await page.locator('.menu:popover-open').count()) === 0)
})
await step('lets a panel write a message, but not send it', async () => {
  await frame('Review').getByRole('button', { name: 'Ask about the files left' }).click()
  await until('written', async () => (await message.inputValue()).startsWith('Walk me through your changes in @'))
  await page.waitForTimeout(400)
  assert.deepEqual(sent('aaaa1111'), [])
  await message.fill('')
})
await step('adds themes, commands and templates, while open panels stay as they are', async () => {
  await frame('Review').locator('body').evaluate((b) => { b.dataset.mark = 'same page' })
  for (const name of ['Extra themes', 'Everyday prompts']) {
    await menu('extensions')
    await card(name).click()
    await agree('Add').click()
    await page.getByText(`${name} is on.`).waitFor()
    if (name !== 'Extra themes') await page.keyboard.press('Escape')
    else {
      await detail.getByRole('button', { name: /^Forest/ }).click()
      await detail.getByRole('button', { name: /^Forest.*In use/ }).waitFor()
      await shot('themes')
      await page.keyboard.press('Escape')
    }
  }
  await until('forest', () => page.evaluate(() => getComputedStyle(document.body).backgroundColor === 'rgb(10, 16, 13)'))
  await until('panel follows', async () => (await frame('Review').locator('body').evaluate((b) => getComputedStyle(b).backgroundColor)) === 'rgb(19, 27, 23)')
  assert.equal(await frame('Review').locator('body').getAttribute('data-mark'), 'same page')
  await menu('commands')
  await page.getByPlaceholder('Run a command').fill('Explain the open file')
  await page.keyboard.press('Enter')
  await until('command sent', () => sent('aaaa1111').length === 1)
  assert.match(sent('aaaa1111')[0], /^Explain @src\/price\.ts: what it does/)
  await menu('new-chat')
  await page.getByRole('button', { name: 'Review my changes' }).click()
  await page.locator('.fact', { hasText: /^Plan/ }).waitFor()
  assert.match(await page.getByLabel('Message', { exact: true }).inputValue(), /changes/)
  await page.getByLabel('Message', { exact: true }).fill('')
})
await step('starts what an extension added from its own page', async () => {
  await agent('Price currency').click()
  await menu('extensions')
  await page.getByRole('tab', { name: 'Yours' }).click()
  await card('Everyday prompts').click()
  await detail.getByRole('button', { name: /^Fix the open file/ }).click()
  await until('typed', async () => (await message.inputValue()).startsWith('In @src/price.ts, fix this:'))
  await message.fill('')
  await menu('extensions')
  await card('Everyday prompts').click()
  await detail.getByRole('button', { name: /^Update dependencies/ }).click()
  await until('new chat', async () => (await message.inputValue()).startsWith('Update the dependencies'))
  await message.fill('')
})
await step('makes a new one and reloads it when a file is saved', async () => {
  await menu('extensions')
  await page.getByRole('tab', { name: 'Make your own' }).click()
  await page.getByLabel('Name').fill('Team board')
  await shot('make')
  await page.getByRole('button', { name: 'Create and edit it myself' }).click()
  const readme = join(folder('team-board'), 'README.md')
  await until('files', () => existsSync(readme) && /# Make a Claudus extension/.test(readFileSync(readme, 'utf8')))
  await page.getByRole('tab', { name: 'Team board' }).click()
  await frame('Team board').getByText('Fix flaky checkout test (needs)').waitFor()
  const file = join(folder('team-board'), 'panel.html')
  writeFileSync(file, readFileSync(file, 'utf8').replace('<h2>Agents</h2>', '<h2>Everyone</h2>'))
  await frame('Team board').getByText('Everyone').waitFor()
})
await step('lets Claude build one', async () => {
  await menu('extensions')
  await page.getByRole('tab', { name: 'Make your own' }).click()
  await page.getByLabel('Name').fill('Todo finder')
  await page.getByLabel('What should it do?').fill('List the TODO comments')
  await page.getByRole('button', { name: 'Create and let Claude build it' }).click()
  await until('dispatched', () => dispatched().length === 1)
  assert.match(dispatched()[0].at(-1), /^Build this Claudus extension in the current folder: List the TODO comments/)
})
await step('keeps a panel inside its permissions', async () => {
  mkdirSync(at('nosy'))
  writeFileSync(at('nosy/claudus.json'), JSON.stringify({ id: 'nosy', name: 'Nosy', version: '1', permissions: [], panels: [{ title: 'Nosy', page: 'p.html' }] }))
  writeFileSync(at('nosy/p.html'), `<script src="/claudus.js"></script><pre id="out"></pre><script>
    const tries = {
      files: () => claudus.readFile('src/price.ts'),
      agents: () => claudus.agents(),
      type: () => claudus.type('x'),
      web: () => fetch('https://example.com'),
      other: () => fetch('ext://review-checklist/review.html').then((r) => { if (!r.ok) throw new Error('blocked') }),
      disk: () => fetch('/../../settings.json').then((r) => { if (!r.ok) throw new Error('blocked') }),
      app: async () => top.document.title,
      api: async () => { if (!parent.api) throw new Error('none') },
      node: async () => require('fs')
    }
    Promise.all(Object.entries(tries).map(([k, f]) => f().then(() => k + ':open', () => k + ':closed'))).then((r) => { document.getElementById('out').textContent = r.join(' ') + ' done' })
  </script>`)
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, at('nosy'))
  await menu('extensions')
  await page.getByRole('button', { name: 'Choose folder…' }).click()
  await page.getByText("It can't see your agents or files").waitFor()
  await agree('Add').click()
  await page.getByText('Nosy is on').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Nosy' }).click()
  await frame('Nosy').getByText('done').waitFor()
  const result = await frame('Nosy').locator('#out').innerText()
  assert.ok(!result.includes(':open'), result)
  assert.equal(result.split(':closed').length, 10, result)
  // The browser reports what it blocked. That is the point here.
  w.expected.push(/Content Security Policy/, /status of 404/)
})
await step('turns an extension off when it asks for more', async () => {
  const file = join(folder('nosy'), 'claudus.json')
  writeFileSync(file, readFileSync(file, 'utf8').replace('"permissions":[]', '"permissions":["files"]'))
  await until('off', async () => (await page.getByRole('tab', { name: 'Nosy' }).count()) === 0)
  await menu('extensions')
  await card('Nosy').getByText('Off until you allow').waitFor()
  await page.getByRole('switch', { name: 'Turn Nosy on or off' }).click()
  await detail.getByText('Read the files and changes of the folder on screen').waitFor()
  await agree('Allow and turn on').click()
  await until('on', async () => (await page.getByRole('tab', { name: 'Nosy' }).count()) === 1)
})
await step('explains a mistake in claudus.json', async () => {
  writeFileSync(join(folder('nosy'), 'claudus.json'), '{ "id": "nosy", "name": "Nosy", "version": "1", "commands": [{ "title": "x" }] }')
  await detail.getByText('"commands[0].text" must be text').waitFor()
  await back()
  await card('nosy').getByText('"commands[0].text" must be text').waitFor()
})
await step('moves a removed extension to the trash', async () => {
  await card('nosy').click()
  await agree('Remove').click()
  await page.getByText('Move it to the trash?').waitFor()
  await agree('Remove').click()
  await until('gone', () => !existsSync(folder('nosy')))
  await page.keyboard.press('Escape')
})
await step('installs from a link and updates', async () => {
  const src = at('published')
  mkdirSync(src)
  const publish = (version) => {
    writeFileSync(join(src, 'claudus.json'), JSON.stringify({ id: 'shared-tools', name: 'Shared tools', version, commands: [{ title: 'Say hi', text: 'Hi' }] }))
    git(src, 'add', '.'); git(src, 'commit', '-qm', version)
  }
  git(src, 'init', '-q')
  publish('1.0.0')
  // Stands in for a website: git reads this folder when the app asks for the address.
  appendFileSync(at('home/gitconfig'), `[url "${pathToFileURL(src).href}"]\n  insteadOf = https://git.example/ada/tools\n[protocol "file"]\n  allow = always\n`)
  await menu('extensions')
  const link = page.getByLabel('Link to a git repository')
  await link.fill('http://git.example/ada/tools')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByText('Only https links can be installed').waitFor()
  await link.fill('git.example/ada/tools')
  await page.getByRole('button', { name: 'Continue' }).click()
  await detail.getByText('Version 1.0.0').waitFor()
  await agree('Add').click()
  await page.getByText('Shared tools is on').waitFor()
  assert.ok(!existsSync(join(folder('shared-tools'), '.git')))
  publish('1.1.0')
  await agree('Update').click()
  await page.getByText('Version 1.1.0, replaces 1.0.0').waitFor()
  await agree('Update').click()
  await agree('Edit').waitFor()
  await detail.getByText('Version 1.1.0').waitFor()
  await back()
  await page.getByRole('tab', { name: 'Yours' }).click()
  await shot('yours')
})
await w.close()
