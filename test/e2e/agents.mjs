import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { helpers, open } from './world.mjs'

const w = await open('agents')
const { page, app, step, until, agent, menu, sent, dispatched, log, shot, repo, state, refresh, at } = w
const palette = page.getByPlaceholder('Run a command, open a file')
const messages = page.getByRole('log')

await step("shows the open project's agents first, and those of other projects under them", async () => {
  const list = join(state, 'sessions.json')
  const other = { id: 'cccc9999', sessionId: '99999999-0000-4000-8000-000000000000', name: 'Redesign the menu', cwd: at('web-shop'), kind: 'background', startedAt: Date.now() - 6 * 60000, state: 'working', status: 'busy', pid: 9 }
  mkdirSync(other.cwd)
  helpers(state, other, other.cwd)
  writeFileSync(list, JSON.stringify([other, ...JSON.parse(readFileSync(list, 'utf8'))]))
  await refresh()
  const [here, others] = [page.getByRole('group', { name: 'shop-api' }), page.getByRole('group', { name: 'Other projects' })]
  await agent('Redesign the menu').waitFor()
  assert.equal(await others.count(), 0, 'one list while no project is open')

  await agent('Price currency').click()
  for (const name of ['Price currency', 'Fix flaky checkout test', 'Upgrade to Node 24', 'Notes']) await here.getByText(name, { exact: true }).waitFor()
  await others.getByText('Redesign the menu').waitFor()
  assert.equal(await others.locator('.row').count(), 1)
  assert.ok((await here.boundingBox()).y < (await others.boundingBox()).y, 'the open project is on top')
  await others.getByRole('list', { name: 'Subagents of Redesign the menu' }).getByText('Check the cart page').waitFor()
  await shot('projects')

  // A subagent of another project opens like any other, and brings its project to the top.
  await others.getByText('Find every caller').click()
  await messages.getByText('Looking at the cart first.').waitFor()
  await page.getByRole('group', { name: 'web-shop' }).getByText('Redesign the menu').waitFor()
  await others.getByText('Price currency', { exact: true }).waitFor()
  assert.equal(await page.locator('.tree .on').count(), 1, 'only the subagent on screen is marked')
  await others.locator('.row', { hasText: 'Fix flaky checkout test' }).getByText('shop-api', { exact: true }).waitFor()
  await shot('projects-switched')
  writeFileSync(list, JSON.stringify(JSON.parse(readFileSync(list, 'utf8')).filter((s) => s.id !== other.id)))
  await refresh()
  await until('gone', async () => (await agent('Redesign the menu').count()) === 0)
})
await step('runs a command from the list', async () => {
  await agent('Price currency').click()
  await messages.getByText('now takes a currency').waitFor()
  await menu('commands')
  await palette.fill('/compact keep the API notes')
  await palette.press('Enter')
  await until('command', () => sent('aaaa1111').includes('/compact keep the API notes'))
})
await step("lists the project's own commands and files", async () => {
  await menu('commands')
  await palette.fill('release')
  await page.getByText('Prepare a release').waitFor()
  await palette.fill('product.ts')
  await page.locator('.palette').getByText('src/product.ts').click()
  await page.locator('.editor').getByRole('tab', { name: /product\.ts/ }).or(page.locator('.editor header').getByText('product.ts')).first().waitFor()
})
await step('starts the prompt audit as a new agent', async () => {
  await menu('tune-up')
  await page.locator('dialog li', { hasText: 'prompt-audit' }).getByRole('button', { name: 'New chat' }).click()
  await agent('Prompt audit').waitFor()
  await messages.getByText('On it.').waitFor()
  assert.deepEqual(dispatched()[0], ['--bg', '--name=Prompt audit', '/doctor prompt-audit'])
})
await step('shows context, model and limits that the agent reports', async () => {
  await until('context', async () => (await page.getByRole('meter', { name: 'Context' }).getAttribute('aria-valuenow').catch(() => '')) === '12')
  await until('5 hours', async () => (await page.getByRole('meter', { name: '5 h' }).getAttribute('aria-valuenow')) === '34')
  assert.match(await page.getByRole('button', { name: 'Model and effort' }).textContent(), /Opus 5\.6\s*High/)
})
await step('stops an agent and keeps its conversation', async () => {
  await agent('Price currency').click()
  await page.getByRole('button', { name: 'Stop agent' }).click()
  await until('stopped', () => log().some((l) => l.stopped === 'aaaa1111'))
  await messages.getByText('now takes a currency').waitFor()
  await page.locator('.head').getByText('Stopped').waitFor()
})
await step('starts a stopped agent again with the next message', async () => {
  const before = log().filter((l) => l.to === 'aaaa1111').length
  await page.getByLabel('Message', { exact: true }).fill('Go on')
  await page.getByLabel('Message', { exact: true }).press('Enter')
  await until('sent', () => sent('aaaa1111').at(-1) === 'Go on')
  assert.ok(log().filter((l) => l.to === 'aaaa1111').length > before)
  await messages.getByText('You said: Go on').waitFor()
})
await step('removes an ended agent, unless work would be lost', async () => {
  const ended = page.getByRole('button', { name: /^Ended/ })
  await until('the restarted agent has left the group', async () => (await ended.getAttribute('aria-expanded')) === 'false')
  await ended.click()
  await agent('Old task').click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await until('removed', async () => (await agent('Old task').count()) === 0)
  await page.getByRole('heading', { name: 'New chat in shop-api' }).waitFor()
  await page.getByRole('group', { name: 'shop-api' }).waitFor()
  await agent('Unmerged work').click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await page.getByText('commits that are not merged').waitFor()
  assert.equal(await agent('Unmerged work').count(), 1)
})
await step('opens and forgets a folder', async () => {
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, repo)
  await page.getByRole('button', { name: 'Open folder…' }).click()
  await page.getByRole('heading', { name: 'New chat in shop-api' }).waitFor()
  await page.getByRole('group', { name: 'shop-api' }).getByText('Price currency', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Take shop-api off the list' }).click()
  await page.getByText('One agent needs you').waitFor()
})
await step('changes theme and text size, and keeps them', async () => {
  await menu('settings')
  await page.getByRole('radio', { name: 'Light' }).click()
  await until('light', () => page.evaluate(() => getComputedStyle(document.body).backgroundColor === 'rgb(230, 232, 236)'))
  await page.getByRole('button', { name: 'Larger text' }).click()
  await page.getByText('14 px').waitFor()
  await shot('light')
  await page.reload()
  await agent('Upgrade to Node 24').waitFor()
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(230, 232, 236)')
})
await step('explains itself', async () => {
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByText('An open file is never sent by itself').waitFor()
  await page.keyboard.press('Escape')
  await until('closed', async () => (await page.locator('dialog').count()) === 0)
})
await w.close()
