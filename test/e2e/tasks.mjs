// The list of tasks that Claude keeps, with a bar for each one it works on.
import assert from 'node:assert/strict'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { changeList } from '../fake-list.mjs'
import { open } from './world.mjs'

const w = await open('tasks')
const { page, step, until, agent, menu, shot, state, did, told, log } = w
const box = page.getByRole('region', { name: 'Tasks' })
const head = box.getByRole('button', { name: /done/ })
const bar = (name) => box.getByRole('progressbar', { name, exact: true })
const row = (name) => box.getByRole('listitem').filter({ hasText: name })
const works = (on) => changeList(state, (all) => all.map((s) => (s.name === 'Price currency' ? { ...s, state: on ? 'working' : 'done', status: on ? 'busy' : 'idle' } : s)))
const wide = async (l) => (await l.boundingBox()).width
const TASKS = ['Record the answers in the plan', 'Join every branch into the release', 'Run the last passes and all whole suites', 'iPhone app: HTTPS through the networking of the system itself', 'Apply the findings of the first review', 'Write the notes']

await step('shows the task Claude works on, as before', async () => {
  await agent('Price currency').click()
  await head.getByText('2 of 3 done').waitFor()
  await bar('Test other currencies').waitFor()
  assert.equal(await bar('Test other currencies').getAttribute('aria-valuenow'), null, 'nobody said how much there is')
  await row('Test other currencies').getByText('2 steps so far').waitFor()
})
await step('fills a bar for each task from what Claude counted', async () => {
  works(true)
  told('Finish the release', 30)
  for (const [i, subject] of TASKS.entries()) did(`c${i}`, 'TaskCreate', { subject, description: 'x' }, `Task #${i + 1} created successfully: ${subject}`, 30)
  did('p1', 'TaskUpdate', { taskId: '1', status: 'completed' }, 'Updated', 30)
  did('p2', 'TaskUpdate', { taskId: '2', status: 'in_progress', metadata: { done: 5, total: 7, unit: 'branches', now: 'Joining the mail branch' } }, 'Updated', 20.5)
  did('p3', 'TaskUpdate', { taskId: '3', status: 'in_progress', metadata: { done: 1240, total: 3283, unit: 'tests' } }, 'Updated', 10.5)
  did('p4', 'TaskUpdate', { taskId: '4', status: 'in_progress' }, 'Updated', 1)
  await head.getByText('1 of 6 done').waitFor()
  assert.equal(await box.getByRole('listitem').count(), 3, 'only what it works on')
  await row('Join every branch').getByText('5 of 7 branches · 20 min').waitFor()
  await row('Join every branch').getByText('Joining the mail branch').waitFor()
  await row('Run the last passes').getByText('1,240 of 3,283 tests · 10 min').waitFor()
  assert.equal(await bar(TASKS[1]).getAttribute('aria-valuenow'), '71')
  assert.equal(await box.getByRole('progressbar', { name: 'All tasks' }).getAttribute('aria-valuenow'), '35')
  await page.waitForTimeout(700)
  const share = (await wide(bar(TASKS[1]).locator('b'))) / (await wide(bar(TASKS[1])))
  assert.ok(Math.abs(share - 5 / 7) < 0.01, `the bar is ${share} full`)
  await shot('tasks')
})
await step('moves on with the count, also back when there is more to do', async () => {
  did('p5', 'TaskUpdate', { taskId: '2', metadata: { done: 6, now: 'Joining the payments branch' } }, 'Updated')
  await row('Join every branch').getByText('6 of 7 branches').waitFor()
  await row('Join every branch').getByText('Joining the payments branch').waitFor()
  did('p6', 'TaskUpdate', { taskId: '2', metadata: { total: 12 } }, 'Updated')
  await until('smaller', async () => (await bar(TASKS[1]).getAttribute('aria-valuenow')) === '50')
})
await step('shows all tasks when asked, and keeps it that way', async () => {
  await head.click()
  assert.equal(await box.getByRole('listitem').count(), 6)
  await shot('tasks-all')
  assert.ok(await page.getByLabel('Message', { exact: true }).isVisible())
  assert.ok(await box.evaluate((e) => [...e.querySelectorAll('*')].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).textOverflow === 'ellipsis' || getComputedStyle(x).overflow === 'hidden')), 'nothing is too wide')
  await page.reload()
  await agent('Price currency').click()
  await until('still all', async () => (await box.getByRole('listitem').count()) === 6)
  await head.click()
  assert.equal(await box.getByRole('listitem').count(), 3)
})
await step('rests while Claude does not work', async () => {
  const moves = () => bar(TASKS[3]).locator('b').evaluate((e) => getComputedStyle(e).animationName !== 'none')
  await until('moves', moves)
  works(false)
  // Claude has answered, and its subagents go on with these tasks.
  await page.locator('.head').getByText('2 subagents working').waitFor()
  await page.waitForTimeout(300)
  assert.ok(await moves())
  const folder = join(w.transcript.replace(/\.jsonl$/, ''), 'subagents')
  for (const sub of ['a1a1a1a1', 'b2b2b2b2']) appendFileSync(join(folder, `agent-${sub}.jsonl`), JSON.stringify({ type: 'assistant', uuid: `${sub}-9`, parentUuid: `${sub}-1`, isSidechain: true, message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] } }) + '\n')
  await until('rests', async () => !(await moves()))
  assert.equal(await bar(TASKS[3]).locator('b').isVisible(), false, 'an unknown share does not look like one')
  assert.ok(await bar(TASKS[1]).locator('b').isVisible())
})
await step('still knows the tasks when they were made long before the end of the conversation', async () => {
  // Pictures make a conversation long, and then Claudus opens it from its end.
  const text = readFileSync(w.transcript, 'utf8')
  for (const n of [1, 2]) did(`big${n}`, 'Read', { file_path: `/shots/${n}.png` }, [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(4 * 1024 * 1024) } }])
  told('How far are you?')
  w.say('Half of it is done.')
  await page.getByText('Half of it is done.').waitFor()
  await head.getByText('1 of 6 done').waitFor()
  await agent('Fix flaky checkout test').click()
  await box.waitFor({ state: 'detached' })
  await agent('Price currency').click()
  await head.getByText('1 of 6 done').waitFor()
  await row('Join every branch').getByText(/^6 of 12 branches/).waitFor()
  await page.getByText('Add a currency argument to formatPrice').waitFor()
  assert.equal(await page.getByText('Earlier messages are not shown here').count(), 0)
  await shot('tasks-long')
  // The next steps read it often.
  writeFileSync(w.transcript, text)
})
await step('names the next task between two, and goes away at the end', async () => {
  for (const n of [2, 3, 4]) did(`e${n}`, 'TaskUpdate', { taskId: String(n), status: 'completed' }, 'Updated')
  await box.getByText('Next: Apply the findings of the first review').waitFor()
  for (const n of [5, 6]) did(`e${n}`, 'TaskUpdate', { taskId: String(n), status: 'completed' }, 'Updated')
  await box.waitFor({ state: 'detached' })
})
await step('tells new chats to count, unless the list is off', async () => {
  const start = async (text) => {
    const before = log().filter((l) => l.dispatch).length
    await menu('new-chat')
    await page.getByLabel('Message', { exact: true }).fill(text)
    await page.getByLabel('Message', { exact: true }).press('Enter')
    await until('started', () => log().filter((l) => l.dispatch).length > before)
    return log().filter((l) => l.dispatch).at(-1).dispatch.find((a) => a.startsWith('--append-system-prompt=')) ?? ''
  }
  assert.match(await start('Build it'), /progress bar for each task/)
  await page.evaluate(() => window.api.setSettings({ tasks: false }))
  await until('off', () => page.evaluate(async () => (await window.api.settings()).tasks === false))
  assert.doesNotMatch(await start('Build it again'), /progress bar/)
})
await w.close()
