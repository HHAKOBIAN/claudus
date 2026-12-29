import { describe, expect, it } from 'vitest'
import { isOwn, isPlan, isQuestion, isRecommended, isReview, labelOf, questionOf, readAsk, sameText, withoutTag } from '../src/shared/ask'
import { buildChat } from '../src/shared/chat'

const RULE = '─'.repeat(90)
/** Screens of Claude Code 2.1.358, as they were. Only the names of folders are others. */
const QUESTION = `❯ Which database? 1. Look around
${RULE}
  Ask  Database ✔   Extras   Submit

  │ Which database should the app use? It has to be one that a small team can
  │ look after for some years.
  │
  │ \`npm run backup\` has to go on working.
    1. SQLite (Recommended)
       One file, nothing to install.
  ❯ 2. PostgreSQL ✔
       Better for many users at once.
    3. Type something else

  ↑/↓ to navigate · ←/→ to switch · enter to select · esc to cancel
${'─'.repeat(75)} Trial question ─`
const SEVERAL = `${RULE}
  Ask  Database ✔   Extras ✔   Submit

  Which extras do you want?
    1. [✔] Tests
           Automated.
    2. [ ] Docs
           Written.
    3. [✔] A CI job
           and a second line
  ❯    Next

  ↑/↓ to navigate · enter to confirm · esc to cancel
${'─'.repeat(75)} Trial two ─`
const PERMISSION = `⏺ Running 1 shell command…
  ⎿  $ mkdir -p /srv/shop/made && echo hello >
${RULE}
 Bash command
 Create test folder and write hello.txt

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 │ mkdir -p /srv/shop/made && echo hello >
 │  /srv/shop/made/hello.txt
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌

 Do you want to proceed?
 ❯ 1. Yes
   2. Yes, and don't ask again for mkdir -p /srv/shop/made and
      echo hello * commands in /srv/shop
   3. Yes, and switch to auto mode · auto mode handles these prompts for you
   4. No

 tab to amend · ctrl+x r to report unwanted prompt · esc to cancel
${'─'.repeat(75)} Trial permission ─`
const PLAN = `  ⎿  /plan to preview
${'▔'.repeat(90)}
   Ready to code?
  ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
   1. Add a line 'Hello' to the file plan.txt.
   2. Show it.
  ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌

  ${'─'.repeat(86)}
   Would you like to proceed?
   ❯ 1. Yes, and use auto mode
     2. Yes, manually approve edits
     3. Tell Claude what to change
        shift+tab to approve with this feedback

   ctrl+g to edit in Vim · …-snug-mitten.md · esc to cancel
${'─'.repeat(75)} Trial plan ─`
const FILE = `${RULE}
 Create file
 made/note.txt

 Do you want to create note.txt?
 ❯ 1. Yes
   2. Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session
      (shift+tab)
   3. No

 tab to amend · ctrl+x r to report unwanted prompt · esc
 to cancel
${'─'.repeat(75)} Trial edit ─`

describe('questions on the screen of Claude Code', () => {
  it('reads a question with its answers and where the cursor is', () => {
    const a = readAsk(QUESTION)!
    expect(a.title).toMatch(/^Ask/)
    expect(sameText(a.question, 'Which database should the app use? It has to be one that a small team can look after for some years.\n\n`npm run backup` has to go on working.')).toBe(true)
    expect(a.question).not.toContain('│')
    expect(a.choices.map((c) => [c.n, c.label, c.here, c.on])).toEqual([[1, 'SQLite (Recommended)', false, undefined], [2, 'PostgreSQL ✔', true, undefined], [3, 'Type something else', false, undefined]])
    expect(isOwn(a.choices[2].label)).toBe(true)
  })
  it('knows what is ticked, and when the cursor is under the answers', () => {
    const a = readAsk(SEVERAL)!
    expect(a.choices.map((c) => c.on)).toEqual([true, false, true])
    expect(a.choices[2]).toMatchObject({ label: 'A CI job', more: ['and a second line'] })
    expect(a.onward).toBe(true)
    expect(readAsk(QUESTION)!.onward).toBe(false)
  })
  it('reads a permission with what it is for', () => {
    const a = readAsk(PERMISSION)!
    expect(a).toMatchObject({ title: 'Bash command', question: 'Do you want to proceed?' })
    expect(a.about).toEqual(['Create test folder and write hello.txt', 'mkdir -p /srv/shop/made && echo hello >', ' /srv/shop/made/hello.txt'])
    expect(a.choices.map(labelOf)).toEqual(['Yes', "Yes, and don't ask again for mkdir -p /srv/shop/made and echo hello * commands in /srv/shop", 'Yes, and switch to auto mode · auto mode handles these prompts for you', 'No'])
    expect(labelOf(readAsk(FILE)!.choices[1])).toBe('Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session')
  })
  it('makes the question from the screen when the conversation does not have it yet', () => {
    const above = `❯ Tell me what you found.\n\n⏺ Prices are rounded wrongly, the search is slow and two tests are missing from the\n  web shop.\n\n  - Rounding\n  - Search\n\n`
    const a = readAsk(above + SEVERAL)!
    expect(a.before).toBe('Prices are rounded wrongly, the search is slow and two tests are missing from the web shop.\n\n- Rounding\n- Search')
    expect(questionOf(a)).toEqual({ question: 'Which extras do you want?', header: '', multi: true, options: [{ label: 'Tests', about: 'Automated.' }, { label: 'Docs', about: 'Written.' }] })
    expect(questionOf(readAsk(QUESTION)!)).toMatchObject({ multi: false, options: [{ label: 'SQLite (Recommended)' }, { label: 'PostgreSQL', about: 'Better for many users at once.' }] })
    expect([QUESTION, SEVERAL, PERMISSION, PLAN].map((s) => isQuestion(readAsk(s)!))).toEqual([true, true, false, false])
    expect([QUESTION, SEVERAL, PERMISSION, PLAN].map((s) => isPlan(readAsk(s)!))).toEqual([false, false, false, true])
    // A step is not something Claude said, and what stands above a message of the person is older.
    expect(readAsk(`⏺ I'll make the folder.\n\n${PERMISSION}`)!.before).toBe("I'll make the folder.")
    expect(readAsk(`⏺ Done.\n\n❯ Go on\n\n${SEVERAL}`)!.before).toBe('')
  })
  it('knows the page with all answers', () => {
    const a = readAsk(`${RULE}\n  Ask  Database ✔   Extras ✔   Submit\n\n  Database:  SQLite\n  Extras:    Tests, A CI job\n             on every push\n\n  ❯ 1. Submit answers\n    2. Cancel\n\n  ↑/↓ to navigate · enter to select · esc to cancel\n${RULE}`)!
    expect(isReview(a)).toBe(true)
    expect(a).toMatchObject({ question: '', about: ['Database:  SQLite', 'Extras:    Tests, A CI job', 'on every push'] })
  })
  it('shows what there is of a text that is too long for the screen', () => {
    const a = readAsk(PLAN.split('\n').slice(5).join('\n'))!
    expect(a).toMatchObject({ title: '', about: ['2. Show it.'], question: 'Would you like to proceed?' })
    expect(isPlan(a)).toBe(true)
  })
  it('does not take the steps of a plan for answers', () => {
    const a = readAsk(PLAN)!
    expect(a).toMatchObject({ title: 'Ready to code?', question: 'Would you like to proceed?' })
    expect(a.choices.map(labelOf)).toEqual(['Yes, and use auto mode', 'Yes, manually approve edits', 'Tell Claude what to change'])
  })
  it('reads the keys when a narrow window breaks them inside a word', () => {
    const narrow = SEVERAL.replace('enter to confirm · esc to cancel', 'enter to confirm · es\nc to cancel').replace('Trial two ─', 'Trial\n two ─')
    expect(readAsk(narrow)?.choices.length).toBe(3)
    expect(readAsk(FILE)?.choices.length).toBe(3)
  })
  it('sees no question where there is none', () => {
    const prompt = `${RULE}\n❯ yes, start\n${RULE}\n  ⏸ manual mode on · ? for shortcuts`
    expect(readAsk('')).toBeUndefined()
    expect(readAsk(prompt)).toBeUndefined()
    // An old question above the prompt, or one that Claude only writes about.
    expect(readAsk(`${PERMISSION}\n${prompt}`)).toBeUndefined()
    expect(readAsk(`⏺ Choose:\n  1. Yes\n  2. No\n\n✻ Working… (esc to interrupt)\n${prompt}`)).toBeUndefined()
    // Half drawn.
    expect(readAsk(PERMISSION.split('\n').slice(0, 14).join('\n'))).toBeUndefined()
    // The first answers do not fit, so the numbers say nothing.
    expect(readAsk('  ↑ 3. Three\n    4. Four\n\n  ↑/↓ to navigate · esc to cancel')).toBeUndefined()
  })
  it('finds what Claude recommends', () => {
    expect(isRecommended('SQLite (Recommended)')).toBe(true)
    expect(isRecommended('Recommended settings')).toBe(false)
    expect(withoutTag('SQLite (Recommended)')).toBe('SQLite')
    expect(withoutTag('SQLite (recommandé)')).toBe('SQLite')
  })
})
describe('questions in the conversation', () => {
  const questions = [{ question: 'Which one?', header: 'One', multiSelect: true, options: [{ label: 'A', description: 'First' }, { label: '' }] }, { question: '', options: [] }]
  const line = (n: number, type: string, content: unknown) => ({ type, uuid: `u${n}`, parentUuid: n ? `u${n - 1}` : null, message: { role: type, content } })
  const asked = line(0, 'assistant', [{ type: 'tool_use', id: 't1', name: 'AskUserQuestion', input: { questions } }])
  it('passes them on until they are answered', () => {
    expect(buildChat([asked]).ask).toEqual({ id: 't1', questions: [{ question: 'Which one?', header: 'One', multi: true, options: [{ label: 'A', about: 'First' }] }] })
    expect(buildChat([asked, line(1, 'user', [{ type: 'tool_result', tool_use_id: 't1', content: 'A' }])]).ask).toBeUndefined()
  })
  it('shows what was chosen as a message', () => {
    const two = [{ question: 'Which one?', header: 'One', multiSelect: true, options: [{ label: 'A (Recommended)' }, { label: 'B' }] }, { question: 'And then?', header: 'Then', options: [{ label: 'C' }] }]
    const result = (answers: object) => ({ ...line(1, 'user', [{ type: 'tool_result', tool_use_id: 't1', content: 'The user answered' }]), toolUseResult: { answers } })
    const said = (questions: object[], answers: object) => buildChat([line(0, 'assistant', [{ type: 'tool_use', id: 't1', name: 'AskUserQuestion', input: { questions } }]), result(answers)]).items.flatMap((i) => (i.kind === 'user' ? [i.text] : []))
    expect(said(two, { 'Which one?': 'A (Recommended), B', 'And then?': 'My own\nway' })).toEqual(['One: A, B\nThen: My own\nway'])
    expect(said(two.slice(1), { 'And then?': 'C' })).toEqual(['C'])
    expect(said(two, {})).toEqual([])
  })
  it('shows a plan as it is after an edit in the same answer', () => {
    // From a real conversation: the result of the edit came before the plan was written, and that has the old text.
    const part = (n: number, parent: number, type: string, content: unknown, more = {}) => ({ type, uuid: `u${n}`, parentUuid: parent < 0 ? null : `u${parent}`, message: { role: type, id: type === 'assistant' ? 'm1' : undefined, content }, ...more })
    const asks = [
      part(0, -1, 'user', 'Say Bonjour'),
      part(1, 0, 'assistant', [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/plans/a.md', old_string: 'Say Hello', new_string: 'Say Bonjour' } }]),
      part(2, 1, 'assistant', [{ type: 'tool_use', id: 't2', name: 'ExitPlanMode', input: { plan: '1. Say Hello', planFilePath: '/plans/a.md' } }]),
      part(3, 1, 'user', [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }])
    ]
    const said = (list: Record<string, unknown>[]) => buildChat(list).items.flatMap((i) => (i.kind === 'claude' ? [i.text] : []))
    expect(said(asks)).toEqual(['1. Say Bonjour'])
    expect(said([...asks, part(4, 2, 'user', [{ type: 'tool_result', tool_use_id: 't2', content: 'approved' }], { toolUseResult: { plan: '1. Say Bonjour twice' } })])).toEqual(['1. Say Bonjour twice'])
  })
  it('forgets one that nobody waits for any more', () => {
    expect(buildChat([asked, line(1, 'user', 'Do something else')]).ask).toBeUndefined()
    expect(buildChat([line(0, 'assistant', [{ type: 'tool_use', id: 't1', name: 'AskUserQuestion', input: { questions: 'broken' } }])]).ask).toBeUndefined()
  })
})
