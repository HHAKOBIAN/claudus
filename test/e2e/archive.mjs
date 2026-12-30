import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mac, open } from './world.mjs'

const w = await open('archive')
const { page, step, until, menu, shot, say, told, state, repo, at } = w
const DAY = 86400000
const search = page.getByRole('dialog', { name: 'Search in all chats' })
const input = search.getByRole('combobox', { name: 'Search for' })
const found = search.getByRole('listbox', { name: 'Found' })
const said = search.getByRole('region', { name: 'What was said' })
const news = search.getByRole('status')
const messages = page.getByRole('log')
const lines = () => found.getByRole('option').allInnerTexts().then((all) => all.map((t) => t.replace(/\s+/g, ' ')))
const marks = () => found.locator('mark').allTextContents()
const look = async (text) => {
  await input.fill(text)
  await until(`searched for ${text}`, async () => /messages? in|Nothing found in/.test(await news.textContent()))
  // The answer to what was typed, and not to what was there before.
  await page.waitForTimeout(250)
}

/** A chat that Claude Code wrote down before. used: its answers, each with a model, tokens and how many days ago. */
const id = (n) => `${String(n).padStart(8, '0')}-1111-4000-8000-000000000000`
function chat(n, cwd, texts, { days = 1, title, used = [], sub } = {}) {
  const folder = join(state, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), ...(sub ? [id(n), 'subagents'] : []))
  mkdirSync(folder, { recursive: true })
  const line = (i, type, message, ago = days) => JSON.stringify({ type, uuid: `${sub ?? 'x'}${n}-${i}`, parentUuid: i ? `${sub ?? 'x'}${n}-${i - 1}` : null, sessionId: id(n), cwd, isSidechain: !!sub, timestamp: new Date(Date.now() - ago * DAY + i).toISOString(), message: { role: type, ...message } })
  const all = texts.map((text, i) => line(i, i % 2 ? 'assistant' : 'user', { content: i % 2 ? [{ type: 'text', text }] : text }))
  used.forEach(([key, model, usage, ago], i) => all.push(line(texts.length + i, 'assistant', { id: key, model, usage, content: [{ type: 'text', text: 'Done.' }] }, ago)))
  if (title) all.push(JSON.stringify({ type: 'ai-title', aiTitle: title, sessionId: id(n) }))
  if (sub) writeFileSync(join(folder, `agent-${sub}.meta.json`), JSON.stringify({ agentType: 'Explore', description: title }))
  writeFileSync(join(folder, sub ? `agent-${sub}.jsonl` : `${id(n)}.jsonl`), all.join('\n') + '\n')
}
const M = 1_000_000
const other = at('café')
mkdirSync(other)
chat(11, other, ['Où est le Résumé des prix ?', 'Le résumé est dans **docs/prix.md**, à côté du menu.'], { title: 'Menu du café' })
chat(12, at('gone'), ['Paint the shed turquoise', 'The shed is turquoise now.'], { days: 400 })
chat(13, repo, Array.from({ length: 900 }, (_, i) => (i === 3 ? 'The pelican cache needs a new key' : `Message ${i}`)), { days: 3, title: 'A very long chat' })

await step('opens with a shortcut, and says how many chats there are', async () => {
  await w.agent('Price currency').waitFor()
  await page.keyboard.press(mac ? 'Shift+Meta+F' : 'Control+Shift+F')
  await search.waitFor()
  await until('read', async () => /^\d+ chats on this computer$/.test(await news.textContent()))
  assert.equal(await input.evaluate((e) => e === document.activeElement), true)
})
await step('finds what was said, with the words marked and what was said around them', async () => {
  await look('CACHE currency')
  assert.match((await lines())[0], /^Claude `formatPrice` now takes a currency|^Claude .*cache key/)
  assert.ok((await marks()).some((m) => m === 'cache'))
  await said.getByText('Prices are written the French way').waitFor()
  // Steps are not something that was said.
  await look('structuredPatch')
  assert.match(await news.textContent(), /^Nothing found in \d+ chats\.$/)
  await look('cache currency')
  await shot('search')
})
await step('ignores accents and capitals, and takes quotes as they are', async () => {
  await look('resume')
  assert.equal((await lines()).length, 2)
  assert.deepEqual([...new Set(await marks())].sort(), ['Résumé', 'résumé'])
  await found.getByText('café', { exact: true }).waitFor()
  assert.equal(await said.locator('strong').textContent(), 'docs/prix.md')
  await look('"des prix"')
  assert.equal((await lines()).length, 1)
  await look('"prix des"')
  assert.match(await news.textContent(), /^Nothing found/)
})
await step('goes from match to match, and through more of the chat', async () => {
  await look('message')
  await found.getByText('A very long chat').waitFor()
  assert.match(await news.textContent(), /^\d{3} messages in/)
  await look('"message 700"')
  await until('chosen', async () => (await said.locator('.msg.here').textContent()) === 'Message 700')
  const first = await said.locator('.msg').count()
  await said.getByRole('button', { name: 'Earlier messages' }).click()
  await until('more of it', async () => (await said.locator('.msg').count()) > first)
  assert.ok(await said.getByText('Message 660', { exact: true }).count())
  // What was on screen stayed there.
  assert.ok(await said.getByText('Message 692', { exact: true }).evaluate((e) => { const [a, b] = [e.getBoundingClientRect(), e.closest('.text').getBoundingClientRect()]; return a.top >= b.top && a.bottom <= b.bottom }))
  await look('"message 1"')
  await said.getByRole('button', { name: 'The match before' }).waitFor()
  assert.match(await said.innerText(), /^\d+ of \d+/)
})
await step('chooses with the arrow keys, and opens the chat at that message', async () => {
  await look('formatPrice')
  const before = await found.locator('[aria-selected="true"]').innerText()
  await input.press('ArrowDown')
  await until('the next one', async () => (await found.locator('[aria-selected="true"]').innerText()) !== before)
  await input.press('ArrowUp')
  await input.press('ArrowUp')
  await look('"cache key" currency')
  await input.press('Enter')
  await until('closed', async () => (await search.count()) === 0)
  const there = messages.locator('.claude', { hasText: 'Prices are written the French way' })
  await there.waitFor()
  await until('in sight', () => there.evaluate((e) => { const b = e.closest('.scroll').getBoundingClientRect(); return e.getBoundingClientRect().top < b.bottom && e.getBoundingClientRect().bottom > b.top }))
  await until('marked', () => page.evaluate(() => (CSS.highlights.get('goal')?.size ?? 0) > 1))
  // Only the messages moved, and nothing around them.
  assert.ok(await page.locator('main header.head').first().evaluate((e) => e.getBoundingClientRect().top >= document.querySelector('.agents').getBoundingClientRect().top))
  await shot('search-opened')
})
await step('finds a new message a moment after it was said', async () => {
  told('Is the banner turquoise?')
  say('The banner is turquoise, like the shed.')
  await menu('search')
  // The last search is still there, to go on from it.
  assert.equal(await input.inputValue(), '"cache key" currency')
  await look('turquoise')
  assert.equal((await lines()).length, 4)
})
await step('still shows a chat whose folder is gone, and says why it can\'t go on', async () => {
  await look('paint shed')
  await said.getByText('The shed is turquoise now.').waitFor()
  await said.getByRole('button', { name: 'Open this chat' }).click()
  await page.getByText('The folder of this chat is gone').waitFor()
  assert.ok(await search.isVisible())
})
await step('opens a chat that is in no list, and one that is too long to show it all', async () => {
  await look('Menu du')
  await found.getByText('Menu du café').waitFor()
  await input.press('Enter')
  await page.locator('.head').getByText('Menu du café').waitFor()
  await messages.getByText('à côté du menu').waitFor()
  await menu('search')
  await look('pelican')
  await said.getByText('The pelican cache').waitFor()
  await input.press('Enter')
  await page.locator('.head').getByText('A very long chat').waitFor()
  await page.getByText('That message is further back than this chat goes here.').waitFor()
})
await step('opens what is folded away behind an answer', async () => {
  await page.evaluate(() => window.api.setSettings({ detail: 'final' }))
  await page.reload()
  await page.locator('.agents').getByText('Price currency', { exact: true }).waitFor()
  await menu('search')
  await look('"where it is used first"')
  await input.press('Enter')
  await messages.getByText('check where it is used first').waitFor()
})
await step('searches only this project, or all of them', async () => {
  await menu('search')
  await look('turquoise')
  await search.getByRole('button', { name: 'shop-api' }).click()
  await until('only here', async () => (await lines()).length === 2)
  await look('resume prix')
  await search.getByText('Nothing found in the chats of this project.').waitFor()
  await search.getByRole('button', { name: 'Search in all projects' }).click()
  await until('there', async () => (await lines()).length === 2)
  await page.keyboard.press('Escape')
  await until('closed', async () => (await search.count()) === 0)
})
await step('takes over what was typed for the commands', async () => {
  await menu('commands')
  await page.getByRole('dialog', { name: 'Run a command' }).getByRole('textbox').fill('pelican')
  await page.getByText('What was said about “pelican”').click()
  await until('found', async () => (await lines().catch(() => [])).length === 1)
  assert.equal(await input.inputValue(), 'pelican')
  await page.keyboard.press('Escape')
})

// ---- What each chat used ----
const spend = page.getByRole('dialog', { name: 'What each chat used' })
const rows = () => spend.locator('.one').allInnerTexts().then((all) => all.map((t) => t.replace(/\s+/g, ' ')))
const sum = () => spend.getByRole('status').innerText()
await step('shows which chats used the most of the plan', async () => {
  const opus = 'claude-opus-5-6'
  chat(21, repo, ['Build the shop'], { title: 'Build the shop', used: [
    // An answer has several lines, and only the last one says all of it.
    ['a1', opus, { input_tokens: M, output_tokens: 5 }], ['a1', opus, { input_tokens: M, output_tokens: M }],
    ['a2', 'claude-sonnet-5-6', { cache_read_input_tokens: 10 * M }], ['a3', opus, { input_tokens: 10 * M }, 20]
  ] })
  chat(21, repo, ['Look for shops'], { title: 'Look for shops', sub: 'e1e1e1e1', used: [['b1', opus, { output_tokens: 0.75 * M }]] })
  // It was copied, so its first answer is in both files. It was only used once.
  await page.waitForTimeout(30)
  chat(22, other, ['Build the shop'], { title: 'The copy', used: [['a1', opus, { input_tokens: M, output_tokens: M }], ['c1', opus, { output_tokens: 0.5 * M }]] })
  await page.getByRole('button', { name: 'Account and usage' }).click()
  await page.getByRole('button', { name: 'See which chats used it' }).click()
  await spend.locator('.one').first().waitFor()
  assert.equal(await spend.getByRole('button', { pressed: true }).innerText(), 'This week')
  await spend.getByRole('meter', { name: 'Your plan, Week' }).waitFor()
  // 24 + 1 + 15 dollars, and 10 for what only the copy has.
  assert.match(await sum(), /^≈ \$50\.00 at API prices, 13\.3M tokens in 2 chats with Opus 5\.6 \(98%\), Sonnet 5\.6 \(2%\)$/)
  assert.deepEqual((await rows()).map((r) => r.replace(/ · \S+(?: \S+)? · /, ' · ')), ['Build the shop shop-api · 1 subagent 80% $40.00', (await rows())[1]])
  assert.match((await rows())[1], /^The copy café · .* 20% \$10\.00$/)
})
await step('says what it went into, and which subagents had a part in it', async () => {
  await spend.locator('.one').first().click()
  const parts = (await spend.locator('.part').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))
  assert.deepEqual(parts.map((p) => p.replace(/ (?:Claude reads|Your messages|What Claude).*?(?= \d)/, '')), [
    'The chat so far 3% $1.00', 'New text 10% $4.00', 'Answers 88% $35.00', 'Opus 5.6 98% $39.00', 'Sonnet 5.6 3% $1.00', 'Look for shops 38% $15.00'
  ])
  await shot('spend')
})
await step('counts another time', async () => {
  await spend.getByRole('button', { name: '30 days' }).click()
  await until('more', async () => /\$90\.00/.test(await sum()))
  await spend.getByRole('button', { name: 'These 5 hours' }).click()
  await spend.getByText('Claude Code was not used on this computer in this time.').waitFor()
  await page.keyboard.press('Escape')
})
await step('starts at the chat on screen, also when it is an old one', async () => {
  chat(23, repo, ['An old job'], { title: 'An old job', days: 90, used: [['d1', 'glm-5', { output_tokens: 700 }]] })
  await menu('search')
  await look('"an old job"')
  await input.press('Enter')
  await page.locator('.head').getByText('An old job').waitFor()
  await page.getByRole('button', { name: 'Context', exact: true }).click()
  await page.getByRole('button', { name: 'What this chat used' }).click()
  await until('open', async () => (await spend.locator('.row.open strong').first().innerText()) === 'An old job')
  assert.equal(await spend.getByRole('button', { pressed: true }).innerText(), 'All')
  await spend.getByText('700 tokens are from models without a known price.').waitFor()
  await spend.locator('.row.open').getByRole('button', { name: 'Open this chat' }).click()
  await until('closed', async () => (await spend.count()) === 0)
})
await w.close()
