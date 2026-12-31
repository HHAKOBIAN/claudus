// What the list says about agents that nobody is looking at.
import assert from 'node:assert/strict'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { changeList } from '../fake-list.mjs'
import { open } from './world.mjs'

const w = await open('follow', { env: () => ({ CLAUDUS_LONG_TURN: '0' }) })
const { page, step, until, agent, menu, shot, repo, tree, state, refresh, write, notices, say } = w
const messages = page.getByRole('log')
const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`
const change = (name, to) => changeList(state, (all) => all.map((s) => (s.name === name ? { ...s, ...to } : s)))
const group = (name) => page.locator('.agents section', { has: page.getByRole('heading', { name: new RegExp(`^${name}`) }) })
const row = (name) => page.locator('.agents .row', { has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) })
const use = (id, name, input, result) => [
  { type: 'assistant', content: [{ type: 'tool_use', id, name, input }] },
  ...(result === undefined ? [] : [{ type: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: result }] }])
]
const NODE = id(4)
/** The window asks for the list every few seconds. Here it does so at once. */
const see = (what) => until(String(what), async () => { await refresh(); return what.isVisible() })

await step('shows what each agent does, with how far it is', async () => {
  await agent('Upgrade to Node 24').waitFor()
  write(NODE, repo, [{ type: 'user', content: 'Upgrade to Node 24' }, ...use('n1', 'Read', { file_path: join(repo, 'package.json') }, '{}')])
  await see(row('Upgrade to Node 24').getByText('Read package.json'))
  write(NODE, repo, [
    ...use('n2', 'TaskCreate', { subject: 'Test each package', metadata: { done: 0, total: 8, unit: 'packages' } }, 'Task #1 created successfully'),
    ...use('n3', 'TaskUpdate', { taskId: '1', status: 'in_progress', metadata: { done: 5 } }, 'ok')
  ])
  await see(row('Upgrade to Node 24').getByText('Test each package'))
  await see(row('Upgrade to Node 24').getByText('5 of 8', { exact: true }))
})
await step('shows what an agent asks', async () => {
  await see(group('Needs you').getByText('Run: npm test -- checkout'))
  assert.match(await row('Fix flaky checkout test').locator('.main').getAttribute('title'), /Asks for your permission/)
})
await step('does not call a chat ready while its subagents work', async () => {
  await see(group('Working').getByText('Price currency', { exact: true }))
  await see(row('Price currency').getByRole('button', { name: /^3 subagents ?, 2 working$/ }))
  await agent('Price currency').click()
  await see(page.locator('.head').getByText('2 subagents working'))
  await shot('doing')
  // They are done, also when nobody wrote that down: the last line of their work says so.
  const folder = join(state, 'projects', tree.replace(/[^a-zA-Z0-9]/g, '-'), id(1), 'subagents')
  for (const sub of ['a1a1a1a1', 'b2b2b2b2']) appendFileSync(join(folder, `agent-${sub}.jsonl`), JSON.stringify({ type: 'assistant', uuid: `${sub}-9`, parentUuid: `${sub}-1`, isSidechain: true, message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'That is all of them.' }] } }) + '\n')
  await see(group('Ready').getByText('Price currency', { exact: true }))
  await page.locator('.head').getByText('Ready for your next message').waitFor()
  // It was on screen when it finished, so its answer is not new.
  assert.equal(await row('Price currency').locator('.fresh').count(), 0)
})
await step('says when an agent has finished, and marks its answer until it is read', async () => {
  const before = (await notices()).length
  write(NODE, repo, [{ type: 'assistant', content: [{ type: 'text', text: '## Everything runs on **Node 24**\n\nTwo packages needed a newer version.' }] }])
  change('Upgrade to Node 24', { status: 'idle', state: 'done' })
  await see(group('Ready').getByText('Upgrade to Node 24', { exact: true }))
  await see(row('Upgrade to Node 24').getByText('Everything runs on Node 24'))
  assert.deepEqual((await notices()).slice(before), ['Upgrade to Node 24 has finished: Everything runs on Node 24'])
  // It is above those that were read, although it started later or earlier.
  assert.equal(await group('Ready').locator('.name').first().innerText(), 'Upgrade to Node 24')
  await shot('finished')
  // Also after a new start of the window.
  await page.reload()
  await see(row('Upgrade to Node 24').locator('.fresh'))
  // The agent that waits comes first, then the new answer.
  await menu('next')
  await messages.getByText("I'll run it a few times").waitFor()
  change('Fix flaky checkout test', { status: 'busy', state: 'working', waitingFor: undefined })
  await see(page.getByRole('button', { name: '1 new answer' }))
  await shot('new-answer')
  await page.getByRole('button', { name: '1 new answer' }).click()
  await messages.getByText('Two packages needed a newer version.').waitFor()
  await until('read', async () => (await page.locator('.fresh').count()) === 0)
  assert.equal(await page.getByRole('button', { name: /new answer/ }).count(), 0)
  await refresh()
  assert.equal(await page.locator('.fresh').count(), 0)
})
await step('keeps an agent that failed in sight, and opens it from the notification', async () => {
  const before = (await notices()).length
  write(id(2), repo, [{ type: 'assistant', content: [{ type: 'text', text: 'API Error: 529 Overloaded' }], isApiErrorMessage: true }])
  change('Fix flaky checkout test', { status: undefined, state: 'failed', pid: undefined })
  await see(group('Needs you').getByText('Fix flaky checkout test', { exact: true }))
  await see(row('Fix flaky checkout test').getByText('API Error: 529 Overloaded'))
  assert.deepEqual((await notices()).slice(before), ['Fix flaky checkout test stopped because of an error: API Error: 529 Overloaded'])
  await shot('failed')
  await w.clickNotice(before)
  await page.locator('.head').getByText('Stopped because of an error').waitFor()
  await until('moved', async () => (await group('Needs you').count()) === 0)
})
await step('says nothing about one that the person stopped or looks at, or when that is turned off', async () => {
  const before = (await notices()).length
  change('Upgrade to Node 24', { status: 'busy', state: 'working' })
  await see(group('Working').getByText('Upgrade to Node 24', { exact: true }))
  write(NODE, repo, [{ type: 'user', content: '[Request interrupted by user]' }])
  change('Upgrade to Node 24', { status: 'idle', state: 'done' })
  await see(group('Ready').getByText('Upgrade to Node 24', { exact: true }))
  assert.equal(await page.locator('.fresh').count(), 0)
  // The list is in front of the person, and says it already.
  await w.inFront(true)
  change('Upgrade to Node 24', { status: 'busy', state: 'working' })
  await see(group('Working').getByText('Upgrade to Node 24', { exact: true }))
  write(NODE, repo, [{ type: 'user', content: 'Try again' }, { type: 'assistant', content: [{ type: 'text', text: 'It works this time.' }] }])
  change('Upgrade to Node 24', { status: 'idle', state: 'done' })
  await see(row('Upgrade to Node 24').getByText('It works this time.'))
  await w.inFront(false)
  await w.settings('General')
  await page.getByRole('switch', { name: /Notify me when an agent has finished/ }).click()
  await page.keyboard.press('Escape')
  change('Upgrade to Node 24', { status: 'busy', state: 'working' })
  await see(group('Working').getByText('Upgrade to Node 24', { exact: true }))
  write(NODE, repo, [{ type: 'user', content: 'Go on' }, { type: 'assistant', content: [{ type: 'text', text: 'Now it is done.' }] }])
  change('Upgrade to Node 24', { status: 'idle', state: 'done' })
  await see(row('Upgrade to Node 24').getByText('Now it is done.'))
  assert.equal((await notices()).length, before)
})
await step('marks the step that waits for a yes', async () => {
  await agent('Price currency').click()
  await messages.getByText('now takes a currency').waitFor()
  w.told('Now build it')
  w.did('w9', 'Bash', { command: 'npm run build', description: 'Build it' })
  await messages.getByLabel('Running').waitFor()
  change('Price currency', { status: 'waiting', state: 'blocked', waitingFor: 'permission prompt' })
  await see(messages.getByText('waits for you'))
  assert.equal(await messages.getByLabel('Running').count(), 0)
  await see(row('Price currency').getByText('Run: npm run build'))
  await shot('waits')
  change('Price currency', { status: 'idle', state: 'done', waitingFor: undefined })
  say('Built.')
  await until('no longer', async () => (await messages.getByText('waits for you').count()) === 0)
})
await w.close()
