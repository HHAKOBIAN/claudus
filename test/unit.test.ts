import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('node-pty', () => ({ spawn: vi.fn() }))
vi.mock('electron', () => ({ app: { getPath: () => '/nowhere' } }))
import { parseChanges } from '../src/main/git'
import * as pty from '../src/main/pty'
import { isInside } from '../src/main/roots'
import { starter } from '../src/main/starter'
import { buildChat, modelName, parseLines, summarize, tokenText } from '../src/shared/chat'
import { usualId } from '../src/shared/browsers'
import { byName, CATALOG, marketplace, missing, outdated, parseAdded, parseOthers, serverItem } from '../src/shared/catalog'
import { COMMANDS } from '../src/shared/commands'
import { parseContext } from '../src/shared/context'
import { MANIFEST, parseManifest, repoUrl, toId } from '../src/shared/extensions'
import { rank } from '../src/shared/fuzzy'
import { beside, type Box } from '../src/shared/place'
import { explain, parseStatus, remoteName, worst } from '../src/shared/repo'
import { arrived, bucketOf, dispatchedId, inFolder, parseSessions, projectOf, waitingText } from '../src/shared/sessions'
import { cleanSettings, DEFAULTS } from '../src/shared/settings'
import { atCommands, commandLine, gap, hidden, isCommand, snippetOf, sshHosts } from '../src/shared/snippets'
import { codeColors, contrast, DARK, fitting, LIGHT, luminance, sister, type Theme } from '../src/shared/theme'
import type { Session } from '../src/shared/types'
import { applied, byId, byValue, FALLBACK, families, isModel, parseModels, PLANNER } from '../src/shared/models'
import { explainUpdate } from '../src/shared/updates'
import { contextLimit, endsText, mergeLimits, parseAccount, parseStats, parseUsage, resetText, resetTime } from '../src/shared/usage'

const s = (x: Partial<Session>): Session => ({ cwd: '/r', kind: 'background', startedAt: 0, ...x })
const agent = { prompt: 'x', name: '', model: '', effort: '', permissionMode: '' }

describe('sessions', () => {
  it('knows the project an agent works in', () => {
    expect(projectOf('/w/shop/.claude/worktrees/price')).toBe('/w/shop')
    expect(projectOf('C:\\w\\shop\\.claude\\worktrees\\price')).toBe('C:\\w\\shop')
    expect(inFolder('/w/shop/api', '/w/shop', false)).toBe(true)
    expect(inFolder('/w/shop', '/w/shop/', false)).toBe(true)
    expect(inFolder('/w/shop-api', '/w/shop', false)).toBe(false)
    expect(inFolder('/w/Shop', '/w/shop', false)).toBe(false)
    expect(inFolder('c:\\W\\shop\\api', 'C:\\w\\shop', true)).toBe(true)
  })
  it('puts each documented state in a group', () => {
    expect(bucketOf(s({ state: 'blocked' }))).toBe('needs')
    expect(bucketOf(s({ state: 'working', status: 'waiting' }))).toBe('needs')
    expect(bucketOf(s({ state: 'working', status: 'busy' }))).toBe('working')
    expect(bucketOf(s({ state: 'working' }))).toBe('working')
    expect(bucketOf(s({ state: 'done' }))).toBe('ready')
    expect(bucketOf(s({ state: 'failed' }))).toBe('ended')
    expect(bucketOf(s({ kind: 'interactive', status: 'idle', put: true }))).toBe('ended')
    expect(bucketOf(s({ state: 'done' }))).toBe('ready')
    expect(bucketOf(s({ state: 'done', put: true }))).toBe('ended')
    expect(bucketOf(s({ kind: 'interactive', status: 'busy', put: true }))).toBe('working')
    expect(bucketOf(s({ kind: 'interactive', status: 'idle' }))).toBe('ready')
  })
  it('reads the id printed by claude --bg', () => {
    expect(dispatchedId('Starting background service…\n\x1b[2mbackgrounded\x1b[0m · 7c5dcf5d · fix')).toBe('7c5dcf5d')
    expect(dispatchedId('Workspace not trusted')).toBeUndefined()
  })
  it('knows which agent in the list is the one that is being started', () => {
    const known = new Set(['old'])
    const start = (id: string, name = '', root = '/r'): Parameters<typeof arrived>[0][0] => ({ id, root, name, known })
    const found = (starts: Parameters<typeof arrived>[0], ...all: Partial<Session>[]): object => Object.fromEntries(arrived(starts, all.map(s), false))
    expect(found([start('p1')], { id: 'old' })).toEqual({})
    expect(found([start('p1')], { id: 'old' }, { id: 'new' })).toEqual({ p1: 'new' })
    expect(found([start('p1')], { id: 'new', cwd: '/r/.claude/worktrees/x' })).toEqual({ p1: 'new' })
    expect(found([start('p1')], { id: 'new', cwd: '/other' }, { id: 'mine', kind: 'interactive' })).toEqual({})
    expect(found([start('p1', 'Setup check')], { id: 'new', name: 'Something else' })).toEqual({})
    // Two at once: each agent belongs to one start, and a name tells which.
    expect(found([start('p1'), start('p2')], { id: 'a' })).toEqual({ p1: 'a' })
    expect(found([start('p1'), start('p2', 'Tests')], { id: 'a', name: 'Tests' }, { id: 'b' })).toEqual({ p1: 'b', p2: 'a' })
  })
  it('rejects output that is not a list', () => expect(() => parseSessions('{}')).toThrow())
  it('says in words why an agent waits', () => {
    expect(waitingText(s({ waitingFor: 'permission prompt' }))).toBe('Asks for your permission')
    expect(waitingText(s({ waitingFor: 'input needed' }))).toBe('Asked you a question')
    expect(waitingText(s({ waitingFor: 'dialog open' }))).toBe('Has a screen open')
    expect(waitingText(s({}))).toBe('Waiting for your answer')
  })
})
describe('dispatch', () => {
  it('refuses modes the app does not offer', () => {
    expect(() => pty.dispatchArgs({ ...agent, permissionMode: 'bypassPermissions' })).toThrow()
    expect(() => pty.dispatchArgs({ ...agent, prompt: '  ' })).toThrow()
  })
  it('tells new chats how to ask, in one line and only what is wanted', () => {
    const all = pty.told({ choices: true, subagents: true, tasks: true })
    expect(all).toContain('(Recommended)')
    expect(all).toContain('"Subagents" as its header')
    expect(all).toContain('full path as inline code')
    // The command would end there on Windows.
    expect(all).not.toMatch(/[\r\n]/)
    expect(pty.told({ choices: true, subagents: false, tasks: true })).not.toContain('Subagents')
    // It shares out the work without asking.
    expect(pty.told({ choices: true, subagents: true, tasks: true }, true)).not.toContain('Subagents')
    expect(pty.told({ choices: false, subagents: false, tasks: false })).not.toContain('AskUserQuestion')
  })
  it('keeps a leading dash out of the flags', () => expect(pty.dispatchArgs({ ...agent, prompt: '--help' })).toEqual(['--bg', ' --help']))
  it('continues a chat in place, or in a copy, and only by a real id', () => {
    const sessionId = '77777777-0000-4000-8000-000000000000'
    expect(pty.dispatchArgs(agent, { sessionId, copy: false })).toEqual(['--bg', `--resume=${sessionId}`, 'x'])
    expect(pty.dispatchArgs(agent, { sessionId, copy: true })).toEqual(['--bg', `--resume=${sessionId}`, '--fork-session', 'x'])
    expect(() => pty.dispatchArgs(agent, { sessionId: '--settings={}', copy: false })).toThrow()
  })
})
describe('paths', () => {
  it('knows what is inside a folder', () => {
    expect(isInside('/a/b', '/a/b/..c')).toBe(true)
    expect(isInside('/a/b', '/a/bc')).toBe(false)
    expect(isInside('/a/b', '/a')).toBe(false)
  })
})
describe('git changes', () => {
  it('reads names with spaces, binary files and deletions', () => {
    expect(parseChanges('M\0a b.ts\0D\0c.png\0', '3\t1\ta b.ts\0-\t-\tc.png\0', 'new.ts\0.claude/worktrees/x/\0')).toEqual([
      { path: 'a b.ts', status: 'M', added: 3, removed: 1 },
      { path: 'c.png', status: 'D', added: 0, removed: 0 },
      { path: 'new.ts', status: '?', added: 0, removed: 0 }
    ])
  })
  it('lists a file once, also when git names it twice', () => {
    expect(parseChanges('A\0new.ts\0D\0kept.env\0', '2\t0\tnew.ts\0', 'kept.env\0new.ts\0').map((c) => c.status + c.path)).toEqual(['Dkept.env', 'Anew.ts'])
  })
})
describe('git status', () => {
  const read = (...rows: string[]) => parseStatus([...rows, ''].join('\0'))
  const texts = (r: ReturnType<typeof read>, remote = 'GitLab'): string[] => explain({ ...r, remote, remoteId: 'origin' }).map((l) => l.text)
  const on = ['# branch.oid abc', '# branch.head main', '# branch.upstream origin/main']

  it('counts edited, new and staged files, and renames once', () => {
    const r = read(...on, '# branch.ab +0 -0', '1 .M N... 100644 100644 100644 a b a b.ts', '2 R. N... 100644 100644 100644 a b R100 new.ts', '? old name.ts', '? x.ts', '? .claude/worktrees/a/')
    expect(r).toMatchObject({ branch: 'main', modified: 1, staged: 1, untracked: 1, ahead: 0, behind: 0 })
  })
  it('tells apart what to pull, to push, and both', () => {
    expect(texts(read(...on, '# branch.ab +0 -0'))).toEqual(['Everything is committed', 'Same as GitLab'])
    expect(texts(read(...on, '# branch.ab +0 -2'))).toContain('2 commits to pull')
    expect(texts(read(...on, '# branch.ab +1 -0'))).toContain('1 commit to push')
    expect(texts(read(...on, '# branch.ab +1 -2'))).toContain('Diverged from GitLab')
  })
  it('notices the unusual cases', () => {
    expect(texts(read(...on))).toContain('Branch was deleted on GitLab')
    expect(texts(read('# branch.oid abc', '# branch.head topic'))).toContain('Branch not on GitLab')
    expect(texts(read('# branch.oid abc', '# branch.head topic'), '')).toContain('Only on this computer')
    expect(texts(read('# branch.oid abc', '# branch.head (detached)'))).toContain('Not on a branch')
    expect(texts(read('# branch.oid (initial)', '# branch.head main'))).toEqual(['No commits yet'])
    const conflict = explain(read(...on, '# branch.ab +0 -0', 'u UU N... 1 1 1 1 a b c f.ts'))
    expect(conflict[0].text).toBe('1 file in conflict')
    expect(worst(conflict)).toBe('bad')
  })
  it('does not take the branch an agent started from for a published one', () => {
    const own = read('# branch.oid abc', '# branch.head fix', '# branch.upstream origin/main', '# branch.ab +1 -3')
    expect(texts(own)).toEqual(['Everything is committed', 'Branch not on GitLab', '3 new commits on origin/main'])
  })
  it('offers what can be done, and no commit in the middle of a merge', () => {
    const acts = (r: ReturnType<typeof read>, more = {}): string[] => explain({ ...r, remote: 'GitLab', remoteId: 'origin', ...more }).flatMap((l) => l.acts ?? [])
    expect(acts(read(...on, '# branch.ab +1 -0', '1 .M N... 1 1 1 a b f.ts'))).toEqual(['commit', 'push'])
    expect(acts(read(...on, '# branch.ab +0 -1'))).toEqual(['pull'])
    expect(acts(read(...on, '# branch.ab +1 -1'))).toEqual(['merge', 'rebase'])
    expect(acts(read(...on, '# branch.ab +1 -1', 'u UU N... 1 1 1 1 a b c f.ts'), { unfinished: 'merge' })).toEqual(['ask', 'continue', 'abort'])
  })
  it('names the host, and never shows a password from the address', () => {
    expect(remoteName('git@gitlab.com:me/app.git')).toBe('GitLab')
    expect(remoteName('https://user:token@github.com/me/app')).toBe('GitHub')
    expect(remoteName('ssh://git@git.example.org:2222/app.git')).toBe('git.example.org')
    expect(remoteName('/srv/app.git')).toBe('the remote')
  })
})
describe('account and usage', () => {
  it('reads plan limits, with and without a 5 hour one', () => {
    const text = 'You are using your subscription\n\nCurrent session: 12% used · resets 6pm (Europe/Paris)\nCurrent week (all models): 47% used · day 2 of 7 · resets Jan 2, 2027 at 6pm (Europe/Paris)\nCurrent week (Fable): 3.5% used'
    const now = Date.parse('2026-12-29T10:00:00Z')
    expect(parseUsage(text, now)).toEqual([
      { key: 'session', label: '5 hours', used: 12, resets: '6pm', resetsAt: Date.parse('2026-12-29T17:00:00Z') },
      { key: 'week', label: 'Week', used: 47, resets: 'Jan 2, 2027 at 6pm', resetsAt: Date.parse('2027-01-02T17:00:00Z') },
      { key: 'week-Fable', label: 'Week, Fable', used: 3.5, resets: undefined, resetsAt: undefined }
    ])
    expect(parseUsage('Total cost: $0.10', now)).toEqual([])
  })
  it('understands when a limit starts again', () => {
    const at = (text: string, now: string) => { const t = resetTime(text, Date.parse(now)); return t && new Date(t).toISOString().slice(0, 16) }
    // The same clock in winter and in summer.
    expect(at('6:30pm (Europe/Paris)', '2026-12-29T10:00:00Z')).toBe('2026-12-29T17:30')
    expect(at('6:30pm (Europe/Paris)', '2026-07-01T10:00:00Z')).toBe('2026-07-01T16:30')
    expect(at('1am (Europe/Paris)', '2026-12-31T22:00:00Z')).toBe('2027-01-01T00:00')
    expect(at('12am (America/New_York)', '2026-12-29T10:00:00Z')).toBe('2026-12-30T05:00')
    expect(at('Jan 4 at 9am (Asia/Tokyo)', '2026-12-29T10:00:00Z')).toBe('2027-01-04T00:00')
    expect(at('Jan 4 at 9am (Nowhere/Town)', '2026-12-29T10:00:00Z')).toBeUndefined()
    expect(at('soon', '2026-12-29T10:00:00Z')).toBeUndefined()
  })
  it('does not take an unclear answer for signed out', () => {
    expect(parseAccount('')).toBeUndefined()
    expect(parseAccount('error: unknown command')).toBeUndefined()
    expect(parseAccount('{"loggedIn":false,"authMethod":"none"}')).toMatchObject({ signedIn: false })
    expect(parseAccount('{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"max"}')).toMatchObject({ signedIn: true, plan: 'max' })
    expect(parseAccount('{"loggedIn":true}')).not.toHaveProperty('ends')
  })
  it('says when the sign-in ends', () => {
    const json = '{"loggedIn":true,"loginExpiresAt":"2027-01-07T12:47:02.911Z"}'
    const ends = (text?: string) => parseAccount(json, text)!.ends!
    const range = ends('Login method: Claude account\nSign-in ends: between 2027-01-04 and 2027-01-07 (2027-01-07T12:47:02.911Z)\n')
    const at = (day: string): number => Date.parse(`${day}T00:00:00Z`)
    expect(endsText(range, at('2026-12-28'), 'en-US')).toEqual({ when: expect.stringMatching(/^January [34]\s–\s7$/), left: '7 days left at least.', soon: false })
    expect(endsText(range, at('2027-01-03'), 'en-US')).toMatchObject({ left: '1 day left at least.', soon: true })
    expect(endsText(range, at('2027-01-06'), 'en-US')).toMatchObject({ left: 'It can end at any moment.', soon: true })
    // Without the range, the one date there is.
    expect(endsText(ends(), at('2026-12-28'), 'en-US').when).toBe('January 7')
  })
  const stats = (used: number, resets: number) => JSON.stringify({ session_id: 'a', rate_limits: { five_hour: { used_percentage: used, resets_at: resets } }, pr: { number: 3, url: 'javascript:alert(1)' } })
  it('shows what Claude Code answers, unless a status line is newer and higher', () => {
    const now = Date.parse('2026-12-29T00:12:00Z')
    const resets = Date.parse('2026-12-29T03:00:00Z')
    const asked = (used: number, at = now - 5000) => ({ at, limits: parseUsage(`Current session: ${used}% used · resets 3am (UTC)`, at) })
    const line = (used: number, at: number, to = resets) => parseStats(stats(used, to / 1000), at)!
    const used = (...x: Parameters<typeof mergeLimits>) => mergeLimits(...x)[0]?.used
    // Seen on a real computer: an answer that had just come in said 48, and Claude Code itself 49.
    expect(used(asked(49), [line(48, now)], now)).toBe(49)
    expect(used(asked(49), [line(51, now)], now)).toBe(51)
    // A higher one from before: the limit was raised or started again early.
    expect(used(asked(20), [line(48, now - 60000)], now)).toBe(20)
    // The next window, which nobody has asked about yet.
    expect(used(asked(90), [line(2, now, resets + 5 * 3600000)], now)).toBe(2)
    expect(used(asked(3), [line(95, now, resets - 5 * 3600000)], now)).toBe(3)
    // Over: nothing is known until it is measured again.
    expect(mergeLimits(asked(90), [line(90, now)], resets + 1000)).toEqual([])
    const none = { at: 0, limits: [] }
    expect(used(none, [line(31, now - 9000), line(48, now - 60000), line(12, now)], now)).toBe(48)
    expect(mergeLimits(asked(12), [], now)).toMatchObject([{ resets: '3am', resetsAt: resets }])
    expect(resetText(mergeLimits(asked(12), [line(12, now)], now)[0], now)).toBe('Resets in 2 h 48 min')
  })
  it('knows how much fits before Claude Code summarizes', () => {
    const limit = (used: number, tokens: number, size = 1_000_000) => contextLimit({ used, tokens, size })
    expect(limit(76, 303317)).toBe(400_000)
    expect(limit(19, 74934)).toBe(400_000)
    expect(limit(5, 54255)).toBe(1_000_000)
    expect(limit(30, 60000, 200_000)).toBe(200_000)
    expect(limit(50, 75000, 200_000)).toBe(150_000)
    expect(limit(0, 1200)).toBeUndefined()
  })
  it('ignores half-written files and unsafe links', () => {
    expect(parseStats('{"session_id":', 0)).toBeUndefined()
    expect(parseStats(stats(1, 2), 0)?.pr).toBeUndefined()
  })
})
describe('models', () => {
  const row = (value: string, id: string, name: string, more: object = {}): object => ({ value, resolvedModel: id, displayName: name, description: 'For work', supportsEffort: true, supportedEffortLevels: ['low', 'high', 'xhigh', 'new'], ...more })
  const usual = applied({ applied: { model: 'claude-opus-5-6[1m]', effort: 'high', ultracode: false, ultracodeAvailable: true } })
  const all = parseModels({ models: [
    { ...row('default', 'claude-opus-5-6', 'Default (recommended)'), description: 'Opus 5.6 · For work' },
    row('opus', 'claude-opus-5-6', 'Opus 5.6'), row('claude-haiku-4-5', 'claude-haiku-4-5', 'Haiku 4.5', { supportsEffort: undefined, overflow: true }), row('--x', 'x', 'Bad')
  ] }, usual)!
  it('names each with its version, and knows what it can do', () => {
    expect(all.list.map((m) => [m.name, m.older, m.efforts, m.effort, m.ultracode])).toEqual([['Opus 5.6', false, ['low', 'high', 'xhigh'], 'high', true], ['Haiku 4.5', true, [], '', false]])
    expect(byValue(all, '')?.name).toBe('Opus 5.6')
    expect(byValue(all, 'claude-haiku-4-5')?.name).toBe('Haiku 4.5')
    expect(byId(all, 'gpt')).toBeUndefined()
  })
  it('keeps the default apart when it is none of the others', () =>
    expect(parseModels({ models: [{ ...row('default', 'a', 'Default'), description: 'Opus 5.6 · For work' }, row('haiku', 'b', 'Haiku 5.5')] }, usual)!.list[0].name).toBe('Opus 5.6'))
  it('puts the versions of a model together, the newest first', () => {
    const many = parseModels({ models: [row('opus', 'o56', 'Opus 5.6'), row('haiku', 'h55', 'Haiku 5.5'), row('o5', 'o5', 'Opus 5', { overflow: true }), row('mine', 'mine', 'my-model')] }, usual)!
    expect(families(many).map((f) => [f.name, f.versions.map((v) => v.version)])).toEqual([['Opus', ['5.6', '5']], ['Haiku', ['5.5']], ['my-model', ['my-model']]])
    expect(families(FALLBACK).map((f) => f.name)).toEqual(['Opus', 'Fable', 'Sonnet', 'Haiku'])
  })
  it('offers Opus for plans and Sonnet for the rest, which Claude Code itself lists only when it is set to it', () => {
    const rows = [row('default', 's', 'Default'), row('opus', 'o', 'Opus 5.6'), row('sonnet', 's', 'Sonnet 5.6', { supportedEffortLevels: ['low', 'high'] })]
    const plain = parseModels({ models: rows }, usual)!
    expect(plain.list.map((m) => [m.value, m.name, m.efforts])).toEqual([['opus', 'Opus 5.6', ['low', 'high', 'xhigh']], ['sonnet', 'Sonnet 5.6', ['low', 'high']], [PLANNER, 'Opus + Sonnet', ['low', 'high']]])
    expect(families(plain).at(-1)).toMatchObject({ name: 'Opus + Sonnet', versions: [{ model: { value: PLANNER } }] })
    // The model at work is one of the two, and never this choice.
    expect(byId(plain, 's')?.value).toBe('sonnet')
    const set = parseModels({ models: [...rows, row(PLANNER, 's', 'Opus Plan Mode')] }, applied({ applied: { model: 's' }, effective: { model: PLANNER } }))!
    expect(set.list.filter((m) => m.value === PLANNER)).toHaveLength(1)
    expect(byValue(set, '')?.name).toBe('Opus + Sonnet')
    expect(byValue(plain, '')?.value).not.toBe(PLANNER)
    expect(parseModels({ models: [rows[1]] }, usual)!.list).toHaveLength(1)
  })
  it('says so when Claude Code is too old to answer', () => expect(parseModels(undefined, applied(undefined))).toBeUndefined())
  it('refuses names that could be a flag or a second line', () => {
    for (const bad of ['', '--x', 'a b', 'a\nb', 'a;b', 3]) expect(isModel(bad)).toBe(false)
    for (const good of ['opus', 'claude-opus-5-6[1m]', 'eu.anthropic.claude-opus-5-6-v1:0']) expect(isModel(good)).toBe(true)
    expect(() => pty.dispatchArgs({ ...agent, model: 'a b' })).toThrow()
  })
})
describe('conversation', () => {
  let n = 0
  const line = (type: string, content: unknown, more: object = {}): object => ({ type, uuid: `u${++n}`, parentUuid: n > 1 ? `u${n - 1}` : null, message: { role: type, content }, ...more })
  const chat = (...entries: object[]) => buildChat(parseLines(entries.map((e) => JSON.stringify(e)).join('\n')))

  it('shows messages and steps, with the result of each step', () => {
    n = 0
    const c = chat(
      line('user', 'Fix it'),
      line('assistant', [{ type: 'text', text: 'Looking.' }, { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }]),
      line('user', [{ type: 'tool_result', tool_use_id: 't1', content: '\x1b[31mfailed\x1b[0m', is_error: true }])
    )
    expect(c.items.map((i) => i.kind)).toEqual(['user', 'claude', 'tool'])
    expect(c.items[2]).toMatchObject({ tool: { target: 'npm test', state: 'failed', result: 'failed' } })
  })
  it('shows a pasted message without the marks for Claude', () => {
    n = 0
    const said = (raw: string) => chat(line('user', raw)).items.map((i) => 'text' in i && i.text)
    expect(said('\n\n<pasted_content id="6eb1">\nSetting    Now\n\nwhy ?\n</pasted_content id="6eb1">\n')).toEqual(['Setting    Now\n\nwhy ?'])
    expect(said('See <pasted_content id="a1">\none\n</pasted_content id="a1"> and <pasted_content id="b2">\ntwo\n</pasted_content id="b2">')).toEqual(['See one and two'])
    expect(said('What does <pasted_content id="a1"> mean?')).toEqual(['What does <pasted_content id="a1"> mean?'])
  })
  it('leaves out messages that were rewound', () => {
    n = 0
    const first = line('user', 'one')
    const dropped = line('assistant', [{ type: 'text', text: 'dropped' }])
    const c = chat(first, dropped, { ...line('user', 'two'), parentUuid: 'u1' })
    expect(c.items.map((i) => 'text' in i && i.text)).toEqual(['one', 'two'])
  })
  it('hides what Claude Code adds and subagents say', () => {
    n = 0
    const c = chat(
      line('user', '<system-reminder>secret</system-reminder>Hello'),
      line('user', 'meta', { isMeta: true }),
      { ...line('assistant', [{ type: 'text', text: 'side' }]), isSidechain: true, uuid: 'side', parentUuid: 'x' },
      { ...line('user', '<command-name>/compact</command-name><command-args>keep notes</command-args>'), parentUuid: 'u2' }
    )
    expect(c.items.map((i) => 'text' in i && i.text)).toEqual(['Hello', '/compact keep notes'])
  })
  it('keeps reasoning apart, and shows the messages of a subagent only on request', () => {
    const lines = parseLines([
      { type: 'user', uuid: 'a', isSidechain: true, origin: { kind: 'agent' }, message: { content: 'Look for callers' } },
      { type: 'assistant', uuid: 'b', parentUuid: 'a', isSidechain: true, message: { content: [{ type: 'thinking', thinking: 'Maybe in the cart' }, { type: 'thinking', thinking: '' }, { type: 'text', text: 'Two callers' }] } }
    ].map((l) => JSON.stringify(l)).join('\n'))
    expect(buildChat(lines).items).toEqual([])
    expect(buildChat(lines, true).items.map((i) => i.kind)).toEqual(['user', 'thought', 'claude'])
  })
  it('names an earlier chat, and skips one without a message from a person', () => {
    const user = (content: string, more = {}): object => ({ type: 'user', cwd: '/r', message: { content }, ...more })
    expect(summarize([user('<command-name>/clear</command-name>', { isMeta: true }), user('Fix the\n cart')] as never)).toEqual({ title: 'Fix the cart', cwd: '/r' })
    expect(summarize([user('Fix the cart'), { type: 'ai-title', aiTitle: 'Cart fix' }] as never).title).toBe('Cart fix')
    expect(summarize([user('Fix the cart'), { type: 'custom-title', customTitle: 'Mine' }, { type: 'ai-title', aiTitle: 'Cart fix' }] as never).title).toBe('Mine')
    expect(summarize([user('Done', { origin: { kind: 'task' } }), { type: 'ai-title', aiTitle: 'Task' }] as never).title).toBe('')
  })
  it('knows whether ultracode is on from the last answer about it', () => {
    n = 0
    const says = (t: string): object => line('user', `<local-command-stdout>${t}</local-command-stdout>`)
    const on = [says('Ultracode on (this session only): dynamic workflows on every task. Effort stays medium.')]
    expect(buildChat(on as never).ultracode?.on).toBe(true)
    expect(buildChat([...on, line('user', 'Say "Ultracode off"')] as never).ultracode?.on).toBe(true)
    expect(buildChat([...on, says('Ultracode off. Effort stays medium.')] as never).ultracode?.on).toBe(false)
    expect(buildChat([says('Effort level: auto (currently medium) · Ultracode on')] as never).ultracode?.on).toBe(true)
    n = 0
    expect(buildChat([line('user', 'Hello')] as never).ultracode).toBeUndefined()
  })
  it('survives lines it does not know', () => {
    expect(buildChat(parseLines('nonsense\n{"type":"new-thing"}\n[]\n{"type":"user"')).items).toEqual([])
  })
  it('writes names and numbers for people', () => {
    expect(modelName('claude-opus-5-6-20261101')).toBe('Opus 5.6')
    expect(modelName('us.anthropic.claude-haiku-5-5')).toBe('Haiku 5.5')
    expect(modelName('my-model')).toBe('my-model')
    expect([tokenText(900), tokenText(58712), tokenText(1_200_000), tokenText(9_927_000_000)]).toEqual(['900', '59k', '1.2M', '9.9B'])
  })
})
describe('extensions', () => {
  const base = { id: 'my-ext', name: 'Mine', version: '1' }
  const read = (more: object) => parseManifest(JSON.stringify({ ...base, ...more }))
  it('fills in what is left out', () => {
    expect(read({ commands: [{ title: 'Hi', text: 'Hi' }] }).commands[0]).toEqual({ title: 'Hi', about: '', text: 'Hi', run: 'here' })
    expect(read({ themes: [{ name: 'T', type: 'light', colors: { accent: '#112233' } }] }).themes[0].colors).toEqual({ ...LIGHT.colors, accent: '#112233' })
    const [t] = read({ themes: [{ name: 'T', for: ['Vue'], code: { keyword: '#445566' } }] }).themes
    expect(t.for).toEqual(['Vue'])
    expect(codeColors(t)).toMatchObject({ keyword: '#445566', tag: '#445566', comment: DARK.colors.faint, string: DARK.colors.magenta })
  })
  it('names the field that is wrong', () => {
    expect(() => read({ id: '../x' })).toThrow('"id"')
    expect(() => read({ permissions: ['everything'] })).toThrow('"permissions"')
    expect(() => read({ themes: [{ name: 'T', colors: { panel: 'red; }' } }] })).toThrow('"themes[0].colors.panel"')
    expect(() => read({ themes: [{ name: 'T', code: { keyword: 'blue' } }] })).toThrow('"themes[0].code.keyword"')
    expect(() => read({ themes: [{ name: 'T', code: { loop: '#112233' } }] })).toThrow('"themes[0].code')
    expect(() => read({ themes: [{ name: 'T', for: 'Vue' }] })).toThrow('"themes[0].for"')
    expect(() => read({ panels: [{ title: 'P', page: '../../x.html' }] })).toThrow('"panels[0].page"')
    expect(() => read({ settings: 'https://example.com/x.html' })).toThrow('"settings"')
    expect(() => read({ settings: '../x.html' })).toThrow('"settings"')
    expect(read({ settings: 'pages/settings.html' }).settings).toBe('pages/settings.html')
    expect(read({}).settings).toBe('')
    expect(() => read({ templates: [{ title: 'T', prompt: 'x', permissionMode: 'bypassPermissions' }] })).toThrow('permissionMode')
  })
  it('refuses text that could press keys in a terminal', () => {
    expect(() => read({ commands: [{ title: 'x', text: 'a\rb' }] })).toThrow()
    expect(() => read({ commands: [{ title: 'x', text: 'a\x1b[Zb' }] })).toThrow()
    expect(() => read({ commands: [{ title: 'x', text: 'a\nb' }] })).toThrow('one line')
  })
  it('only takes https links without a login in them', () => {
    expect(repoUrl('ada/tools')).toBe('https://github.com/ada/tools')
    expect(repoUrl('gitlab.com/ada/tools')).toBe('https://gitlab.com/ada/tools')
    for (const bad of ['http://x.y/a', 'file:///etc', 'ext::sh -c x', 'https://a:b@x.y/z', '--upload-pack=x', 'git@github.com:a/b']) expect(() => repoUrl(bad)).toThrow()
  })
  it('makes a valid folder name from any title', () => {
    expect(toId('Équipe: tableau 2!')).toBe('equipe-tableau-2')
    expect(toId('123')).toBe('my-extension')
  })
  it('starts every new extension with a valid file', () => {
    for (const kind of ['panel', 'commands', 'theme'] as const) expect(parseManifest(starter('my-ext', 'Mine', kind)[MANIFEST]).id).toBe('my-ext')
  })
})
describe('included extensions and themes', () => {
  const dir = join(import.meta.dirname, '../examples/extensions')
  const all = readdirSync(dir).map((d) => ({ d, m: parseManifest(readFileSync(join(dir, d, MANIFEST), 'utf8')) }))
  it('are valid and in a folder with their id', () => all.forEach(({ d, m }) => expect(m.id).toBe(d)))
  // The well-known ones are softer. People choose them for the colors they know.
  const themes = [{ d: '', m: { themes: [DARK, LIGHT] } }, ...all].flatMap(({ d, m }) => m.themes.map((t): [string, Theme, boolean] => [t.name, t, d === 'well-known-themes']))
  it.each(themes)('%s is easy to read', (_, t, soft) => {
    const c = t.colors
    for (const back of [c.panel, c.raised, c.selected]) {
      expect(contrast(c.text, back)).toBeGreaterThan(soft ? 4.5 : 7)
      expect(contrast(c.dim, back)).toBeGreaterThan(soft ? 3.5 : 4)
    }
    for (const k of ['needs', 'red', 'green', 'accent'] as const) expect(contrast(c[k], c.panel)).toBeGreaterThan(soft ? 3 : 4.5)
    for (const [part, color] of Object.entries(codeColors(t))) expect(contrast(color, c.panel), part).toBeGreaterThan(part === 'comment' ? 2.8 : soft ? 3 : 4.5)
    expect(luminance(c.panel) > 0.5 ? 'light' : 'dark').toBe(t.type)
  })
  it('have a dark and a light one for each language and framework, with a name of its own', () => {
    for (const id of ['language-themes', 'framework-themes']) {
      const of = all.find((x) => x.d === id)!.m.themes.map((theme) => ({ from: id, theme }))
      expect(new Set(of.map((t) => t.theme.name)).size).toBe(of.length)
      for (const t of of) {
        expect(t.theme.for?.length, t.theme.name).toBeGreaterThan(0)
        const other = sister(of, t)!
        expect(other.theme.for, t.theme.name).toEqual(t.theme.for)
        expect(sister(of, other), t.theme.name).toBe(t)
      }
    }
  })
  it('fit a project by its framework, and else by its language', () => {
    const of = (...ids: string[]) => all.filter((x) => ids.includes(x.d)).flatMap((x) => x.m.themes.map((theme) => ({ theme })))
    const both = of('language-themes', 'framework-themes')
    const name = (...a: Parameters<typeof fitting>): string | undefined => fitting(...a)?.theme.name
    const nuxt = { name: 'Nuxt', language: 'TypeScript' }
    expect(name(both, [nuxt], 'dark')).toBe('Vue')
    expect(name(both, [nuxt], 'light')).toBe('Vue light')
    expect(name(of('language-themes'), [nuxt], 'dark')).toBe('TypeScript')
    expect(name(both, [{ name: 'FastAPI', language: 'Python' }, nuxt], 'dark')).toBe('Python')
    // The first part that has one, so a Makefile at the top does not take the colors away.
    expect(name(both, [{ name: 'Make' }, { name: 'Rust', language: 'Rust' }], 'dark')).toBe('Rust')
    expect(name(both, [{ name: 'Make' }], 'dark')).toBeUndefined()
    expect(name([], [nuxt], 'dark')).toBeUndefined()
  })
  it('only leads to a sister of the same family', () => {
    const known = all.find((x) => x.d === 'well-known-themes')!.m.themes.map((theme) => ({ from: 'well-known-themes', theme }))
    const other = (n: string): string | undefined => sister(known, known.find((t) => t.theme.name === n)!)?.theme.name
    expect(other('Solarized dark')).toBe('Solarized light')
    expect(other('Catppuccin Latte')).toBe('Catppuccin Mocha')
    expect(other('Dracula')).toBeUndefined()
  })
})
describe('settings', () => {
  it('replaces anything invalid with the default', () => {
    expect(cleanSettings('x')).toEqual(DEFAULTS)
    expect(cleanSettings({ codeSize: 900, notify: 'yes' }).notify).toBe(DEFAULTS.notify)
    expect(cleanSettings({ codeSize: 900 }).codeSize).toBeLessThan(40)
    expect(cleanSettings({ detail: 'none', permissionMode: 'bypassPermissions', model: '--x' })).toEqual(DEFAULTS)
    expect(cleanSettings({ detail: 'final', remote: false })).toEqual({ ...DEFAULTS, detail: 'final', remote: false })
    expect(cleanSettings({ files: 'split', guided: true })).toEqual({ ...DEFAULTS, files: 'split', guided: true })
    expect(cleanSettings({ files: 'window', guided: 1 })).toEqual(DEFAULTS)
    expect(cleanSettings({ openIn: 'new', only: true })).toEqual({ ...DEFAULTS, openIn: 'new', only: true })
    expect(cleanSettings({ openIn: 'there', only: 'yes' })).toEqual(DEFAULTS)
  })
})
describe('the context report', () => {
  const said = readFileSync('test/fake-claude.mjs', 'utf8').split('const CONTEXT = `')[1].split('`')[0].replace(/\\x1b\[\d+m/g, '')
  it('reads what fills it, and with what', () => {
    const r = parseContext(said)!
    expect(r).toMatchObject({ used: 235100, size: 400000, buffer: 33000 })
    expect(r.parts.map((p) => [p.name, p.tokens, p.group])).toEqual([
      ['System prompt', 5500, 'rules'], ['System tools', 14500, 'tools'], ['MCP tools', 9100, 'tools'], ['MCP server instructions', 4000, 'tools'],
      ['Custom agents', 283, 'tools'], ['Memory files', 4600, 'rules'], ['Skills', 10000, 'tools'], ['Messages', 187100, 'chat']
    ])
    expect(r.parts.every((p) => p.about)).toBe(true)
    expect(r.lists[0]).toEqual({
      part: 'MCP tools', now: [{ name: 'shop-files', tokens: 6900, items: ['list', 'read'] }, { name: 'context7', tokens: 2200, items: ['query-docs'] }],
      later: [{ name: 'Design Kit (claude.ai)', tokens: 0, items: ['read', 'write'] }, { name: 'playwright', tokens: 0, items: ['browser_click'] }]
    })
    expect(r.lists[2].now.map((e) => [e.name, e.tokens])).toEqual([['From your claude.ai account', 600], ['Built into Claude Code', 500], ['Plugin stripe', 340]])
  })
  it('keeps what it does not know, and leaves other texts alone', () => {
    const r = parseContext(said.replace('Memory files', 'Dreams').split('MCP tools ·')[0])!
    expect(r.parts.find((p) => p.name === 'Dreams')).toEqual({ name: 'Dreams', tokens: 4600, group: 'other', about: '' })
    expect(r.lists).toEqual([])
    for (const no of ['', 'Context usage: 61k of 1M tokens', '61k/1M tokens (6%)', 'Estimated tokens by category']) expect(parseContext(no)).toBeUndefined()
  })
})

describe('commands and scripts in an answer', () => {
  it('tells a command from a name', () => {
    for (const yes of ['npm run dev', '$ git status', 'PORT=3000 npm start', './deploy.sh', 'sudo apt install git', 'cd app && npm i']) expect(isCommand(yes), yes).toBe(true)
    for (const no of ['git', 'price.ts', 'EUR', '1 234,50 €', 'npm', 'const x = 1', 'cd app', 'a\nnpm i', '--force', 'src/app.ts and more']) expect(isCommand(no), no).toBe(false)
  })
  it('reads blocks for a terminal, and leaves the others alone', () => {
    expect(snippetOf('npm i\nnpm test\n', 'bash')).toEqual({ kind: 'commands', runs: 'sh', text: 'npm i\nnpm test', file: 'commands.sh' })
    expect(snippetOf('npm i\nnpm test', '')?.runs).toBe('sh')
    expect(snippetOf('Get-ChildItem', 'powershell')?.runs).toBe('powershell')
    for (const [code, lang] of [['const a = 1', 'ts'], ['print(1)', 'python'], ['PASS 3 tests', ''], ['npm i\nadded 3 packages', ''], ['', 'bash'], ['# only a remark', 'bash'], ['dir', 'bat']]) expect(snippetOf(code, lang), code).toBeUndefined()
  })
  it('knows the "!" that Claude Code wants in front of a command', () => {
    for (const yes of ['! aws login', '!npm test', '! hcloud context create shop', '! PORT=3000 npm start']) expect(isCommand(yes), yes).toBe(true)
    for (const no of ['!', '! ', '!important', '!isReady && go', '! Done', '!!']) expect(isCommand(no), no).toBe(false)
    expect(snippetOf('! aws login', 'sh')?.text).toBe('aws login')
    expect(snippetOf('! npm i\n! npm test', '')?.text).toBe('npm i\nnpm test')
    // Here it is a part of the script.
    expect(snippetOf('cd app\n! grep -q x y.txt && npm i', 'sh')?.text).toBe('cd app\n! grep -q x y.txt && npm i')
  })
  it('finds such a command in a sentence, and where it ends', () => {
    const found = (s: string, goesOn = false): string[] => atCommands(s, goesOn).filter((_, i) => i % 2)
    // As Claude wrote it in a question, without marks for code.
    expect(found('I could not check it. Can you run  ! aws login  and sign in?')).toEqual(['! aws login'])
    for (const [s, command] of [
      ['Can you run ! aws login and sign in?', '! aws login'],
      ['Please type ! gcloud auth login --no-launch-browser, then tell me.', '! gcloud auth login --no-launch-browser'],
      ['Run ! git commit -m "fix this and that" now', '! git commit -m "fix this and that"'],
      ['! npm run build && npm test', '! npm run build && npm test'],
      ['Run ! docker build . in the folder', '! docker build .'],
      ['Run ! ls ..', '! ls ..'],
      ['You can do it yourself (! npm login).', '! npm login'],
      ['Type "! aws sso login" yourself', '! aws sso login'],
      ['Pouvez-vous lancer ! aws login puis vous connecter ?', '! aws login'],
      ['Sign in first: ! stripe login.', '! stripe login'],
      ['Run ! npm install again?', '! npm install'],
      ['Run ! npm i so I can go on', '! npm i'],
      ['Run ! which node and tell me', '! which node'],
      ['Run ! gh auth login --web (it opens your browser)', '! gh auth login --web']
    ]) expect(found(s), s).toEqual([command])
    for (const s of ['Super ! npm test est passé.', 'It works! npm test passed.', 'Great ! git is ready.', 'a != b', 'Run ! now', 'Use !important here', 'Run ! cd app and wait', 'What a day ! we did it']) expect(found(s), s).toEqual([])
    expect(found('Run ! curl -fsSL ', true)).toEqual([])
    expect(found('Run ! npm test and ', true)).toEqual(['! npm test'])
    expect(found('Run ! npm i or ! pnpm i')).toEqual(['! npm i', '! pnpm i'])
    const s = 'First  ! aws login  and then ! npm test, please.'
    expect(atCommands(s).join('')).toBe(s)
  })
  it('leaves out what an example prints', () => {
    expect(snippetOf('$ git status\nnothing to commit\n$ docker run \\\n  -it alpine\n/ #', 'console')?.text).toBe('git status\ndocker run \\\n  -it alpine')
    expect(snippetOf('PS C:\\work> npm i\nadded 1 package', 'powershell')?.text).toBe('npm i')
  })
  it('knows scripts, and what they are called', () => {
    expect(snippetOf('#!/usr/bin/env python3\nprint(1)', 'python')).toMatchObject({ kind: 'script', runs: 'python3', file: 'script.py' })
    expect(snippetOf('#!/bin/bash\n# scripts/deploy.sh\necho hi', '')).toMatchObject({ kind: 'script', runs: 'bash', file: 'deploy.sh' })
    expect(snippetOf('import sys\n\nif __name__ == "__main__":\n    print(1)', 'python')).toMatchObject({ kind: 'script', runs: 'python3' })
    expect(snippetOf('for f in *; do\n  echo $f\ndone', 'sh')?.kind).toBe('script')
    expect(snippetOf('#!/usr/bin/lua\nprint(1)', 'lua')).toBeUndefined()
  })
  it('gives it to a shell as one word', () => {
    expect(commandLine({ runs: 'sh', text: "echo 'a b' $HOME\n" })).toBe("bash -lc 'echo '\\''a b'\\'' $HOME\n'")
    expect(commandLine({ runs: 'python3', text: 'print(1)' })).toBe("python3 -c 'print(1)'")
  })
  it('notices letters that cannot be seen, and gaps to fill in', () => {
    expect(['npm i', 'echo "é ü 日本 →"\n\tls'].map(hidden)).toEqual([false, false])
    expect(['a\u202eb', 'a\u200bb', 'a\x1b[2Kb', 'a\rb'].map(hidden)).toEqual([true, true, true, true])
    expect(['git clone <your link>', 'export KEY=YOUR_API_KEY', 'sort < in > out', 'echo $HOME'].map(gap)).toEqual(['<your link>', 'YOUR_API_KEY', '', ''])
  })
  it('finds the servers that ssh knows', () => {
    expect(sshHosts('Host github.com gitlab.com\n  User git\nHost web db-1\n  HostName 192.0.2.1\n\nHost *\n  Port 22\nHost work\n  Hostname=gitlab.com\nHost code\n User git\nhost = last\nMatch host x\n  User y')).toEqual(['web', 'db-1', 'last'])
    expect(sshHosts('Host -oProxyCommand=x ok !no a?b\n')).toEqual(['ok'])
  })
  it('knows the usual browser by the name each system gives it', () => {
    expect(['Google Chrome', 'Brave Browser', 'brave-browser.desktop', 'firefox_firefox.desktop', 'Microsoft Edge', 'Safari', 'chromium.desktop', '', 'Orion'].map(usualId))
      .toEqual(['chrome', 'brave', 'brave', 'firefox', 'edge', 'safari', 'chromium', undefined, undefined])
  })
})

describe('commands', () => {
  it('has no duplicates', () => expect(new Set(COMMANDS.map((c) => c.name)).size).toBe(COMMANDS.length))
  it('finds the prompt audit by its everyday name', () => {
    for (const q of ['prompt audit', 'doctor prompt'])
      expect(rank(q, COMMANDS, (c) => `${c.name} ${c.about}`)[0].name).toBe('/doctor prompt-audit')
  })
})

describe('the place of a new window', () => {
  const least = { width: 900, height: 560 }
  const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
  it('is a little further down, in the same size, while there is room', () => {
    expect(beside(box(100, 50, 1480, 920), box(0, 25, 2560, 1415), least)).toEqual(box(128, 78, 1480, 920))
    expect(beside(box(1060, 50, 1480, 920), box(0, 25, 2560, 1415), least)).toEqual(box(0, 78, 1480, 920))
  })
  it('gets smaller next to a window that fills the screen', () => {
    expect(beside(box(0, 0, 1024, 768), box(0, 0, 1024, 728), least)).toEqual(box(28, 28, 996, 700))
    expect(beside(box(-228, -76, 1480, 920), box(0, 0, 1024, 768), least)).toEqual(box(28, 28, 996, 740))
  })
  it.each([[1024, 768], [1280, 720], [1366, 728], [1440, 875], [1920, 1040]])('never covers the last window or leaves a screen of %i×%i', (width, height) => {
    const area = box(1440, 25, width, height)
    let last = box(1440, 25, Math.min(1480, width), Math.min(920, height))
    for (let n = 0; n < 40; n++) {
      const now = beside(last, area, least)
      const inside = (a: Box, b: Box): boolean => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height
      expect(inside(last, now)).toBe(false)
      expect(inside(now, area)).toBe(true)
      expect(now.width >= least.width && now.height >= least.height).toBe(true)
      last = now
    }
  })
})
describe('updates', () => {
  it('says what went wrong and what to do', () => {
    expect(explainUpdate('net::ERR_INTERNET_DISCONNECTED')).toMatch(/no connection/)
    expect(explainUpdate('Cannot update while running on a read-only volume. The application is on a read-only volume.')).toMatch(/Applications folder/)
    expect(explainUpdate('sha512 checksum mismatch, expected a, got b')).toMatch(/not the file that was released/)
    expect(explainUpdate('Code signature at URL file:///x did not pass validation')).toMatch(/not signed like this one/)
    expect(explainUpdate('Command pkexec exited with code 126')).toMatch(/password/)
    expect(explainUpdate('Cannot find latest-mac.yml in the latest release artifacts: HttpError: 404 Not Found\nHeaders: {"keep-alive": "timeout=5"}')).toMatch(/no update for this system/)
    expect(explainUpdate('Something else\n  at line 3')).toBe('The update did not work: Something else')
  })
})

describe.each(['darwin', 'win32'])('terminals on %s', (platform) => {
  const own = process.platform
  const real = (value: string): void => void Object.defineProperty(process, 'platform', { value })
  afterEach(() => real(own))
  /** agent is what node-pty keeps to itself on Windows. The exit code gets in there once its thread is done. */
  const fake = () => ({ onData: vi.fn(), onExit: vi.fn(), kill: vi.fn(), write: vi.fn(), resize: vi.fn(), _agent: {} as { exitCode?: number } })
  async function start(...all: ReturnType<typeof fake>[]) {
    real(platform)
    vi.resetModules()
    const [{ spawn }, { allowRoot }, pty] = await Promise.all([import('node-pty'), import('../src/main/roots'), import('../src/main/pty')])
    allowRoot(process.cwd())
    for (const [i, f] of all.entries()) {
      vi.mocked(spawn).mockReturnValueOnce(f as never)
      await pty.open(1, `t${i}`, { kind: 'shell', root: process.cwd() }, 80, 24, () => {}, () => {})
    }
    return pty
  }
  const ends = (f: ReturnType<typeof fake>): void => { f._agent.exitCode = 0; f.onExit.mock.calls[0][0]({ exitCode: 0 }) }

  it('are told to end only once, and get nothing after that', async () => {
    const f = fake()
    const pty = await start(f)
    pty.input(1, 't0', 'x')
    pty.close(1, 't0')
    pty.closeAll()
    pty.closeAll()
    pty.input(1, 't0', 'y')
    pty.resize(1, 't0', 90, 30)
    await vi.waitFor(() => expect(f.kill).toHaveBeenCalled())
    ends(f)
    await pty.endAll()
    expect(f.kill).toHaveBeenCalledTimes(1)
    expect(f.write).toHaveBeenCalledTimes(1)
    expect(f.resize).not.toHaveBeenCalled()
    expect(pty.anyOpen()).toBe(false)
  })
  it('belong to the window that opened them', async () => {
    const [a, b] = [fake(), fake()]
    const pty = await start(a, b)
    const c = fake()
    vi.mocked((await import('node-pty')).spawn).mockReturnValueOnce(c as never)
    await pty.open(2, 't0', { kind: 'shell', root: process.cwd() }, 80, 24, () => {}, () => {})
    pty.input(2, 't0', 'x')
    pty.input(2, 't1', 'x')
    pty.close(2, 't1')
    expect([a, b, c].map((f) => f.write.mock.calls.length)).toEqual([0, 0, 1])
    pty.closeAll(2)
    await vi.waitFor(() => expect(c.kill).toHaveBeenCalled())
    expect(a.kill).not.toHaveBeenCalled()
    expect(b.kill).not.toHaveBeenCalled()
    ends(c)
    // On Windows they go one after another.
    pty.closeAll()
    await vi.waitFor(() => expect(a.kill).toHaveBeenCalled())
    ends(a)
    await vi.waitFor(() => expect(b.kill).toHaveBeenCalled())
    ends(b)
    await pty.endAll()
    expect(pty.anyOpen()).toBe(false)
  })
  if (platform === 'win32') it('get nothing between their end and the news of it', async () => {
    const f = fake()
    f.resize.mockImplementation(() => { if (f._agent.exitCode !== undefined) throw new Error('Cannot resize a pty that has already exited') })
    const pty = await start(f)
    pty.resize(1, 't0', 90, 30)
    f._agent.exitCode = 0
    pty.resize(1, 't0', 100, 30)
    pty.input(1, 't0', 'x')
    expect(f.resize).toHaveBeenCalledTimes(1)
    expect(f.write).not.toHaveBeenCalled()
    ends(f)
  })
  if (platform === 'win32') it('end one after another, and count until their thread is done', async () => {
    const [a, b, c] = [fake(), fake(), fake()]
    const pty = await start(a, b, c)
    let quit = false
    void pty.endAll().then(() => { quit = true })
    await vi.waitFor(() => expect(a.kill).toHaveBeenCalled())
    // It says it has closed. That is too early for the next one.
    a.onExit.mock.calls[0][0]({ exitCode: 0 })
    await new Promise((r) => setTimeout(r, 60))
    expect(b.kill).not.toHaveBeenCalled()
    a._agent.exitCode = 0
    await vi.waitFor(() => expect(b.kill).toHaveBeenCalled())
    // This one ended by itself meanwhile, so there is nothing left to end.
    ends(c)
    b.onExit.mock.calls[0][0]({ exitCode: 0 })
    await new Promise((r) => setTimeout(r, 60))
    expect([pty.anyOpen(), quit]).toEqual([true, false])
    b._agent.exitCode = 0
    await vi.waitFor(() => expect(quit).toBe(true))
    expect(c.kill).not.toHaveBeenCalled()
    expect(pty.anyOpen()).toBe(false)
  })
})

describe('the environment of programs on Windows', () => {
  const own = process.platform
  afterEach(() => { Object.defineProperty(process, 'platform', { value: own }); vi.unstubAllEnvs() })
  it('leaves out where the PowerShell that started the app keeps its commands', async () => {
    Object.defineProperty(process, 'platform', { value: 'win32' })
    vi.stubEnv('PSModulePath', 'C:\\Program Files\\PowerShell\\7\\Modules')
    vi.resetModules()
    const env = await (await import('../src/main/env')).shellEnv()
    expect(Object.keys(env).filter((k) => /^psmodulepath$/i.test(k))).toEqual([])
    expect(env.PATH).toContain('.local')
  })
})

describe('tools and skills', () => {
  // Someone read these files before they got in. A new number here means: read them again.
  const READ: Record<string, string> = {
    'feature-dev': 'b9e0f743a90800d2', 'frontend-design': '922e07160b1acc5f', playground: '8aa7e0310d352f41', pdf: '6ec70fad9f92c1ec', xlsx: '991f1310b5ea1ba6'
  }
  it.each(CATALOG.filter((c) => !c.server))('offers $name exactly as it was read', ({ id, version, runs }) => {
    const dir = join('catalog', id)
    const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => statSync(join(dir, f)).isFile()).map((f) => f.replaceAll('\\', '/')).sort()
    const sum = createHash('sha256')
    for (const f of files) sum.update(`${f}\0`).update(readFileSync(join(dir, f)))
    expect(sum.digest('hex').slice(0, 16)).toBe(READ[id])
    // Those from the other list are a skill alone, without this file.
    const own = files.includes('.claude-plugin/plugin.json') ? JSON.parse(readFileSync(join(dir, '.claude-plugin/plugin.json'), 'utf8')) : { name: id }
    expect(own.name).toBe(id)
    if (own.version) expect(own.version).toBe(version)
    // These could run something without being asked.
    expect(files.filter((f) => /hooks|\.mcp\.json|\.lsp\.json|settings\.json|\.(?:sh|js|mjs|ts|exe)$/.test(f))).toEqual([])
    // What comes with programs says so.
    expect(files.some((f) => f.endsWith('.py'))).toBe(/Python programs/.test(runs))
    expect(Object.keys(own).filter((k) => ['hooks', 'mcpServers', 'lspServers'].includes(k))).toEqual([])
    expect(files.some((f) => /LICENSE/.test(f))).toBe(true)
  })
  it('has nothing in the folder that is not in the list', () => {
    expect(readdirSync('catalog').sort()).toEqual(CATALOG.filter((c) => !c.server).map((c) => c.id).sort())
  })
  it('takes no name that Claude Code keeps for Anthropic', () => {
    for (const c of CATALOG) expect(c.id).not.toMatch(/^(?:claude|anthropic|cc-plugin)/)
  })
  it('fixes the version of every program', () => {
    for (const c of CATALOG) if (c.server && 'command' in c.server) expect(c.server.args[1]).toMatch(new RegExp(`^[@\\w/-]+@${c.version.replaceAll('.', '\\.')}$`))
  })
  it('starts programs in the way of each system', () => {
    const start = (platform: string, chrome: boolean) => (marketplace(platform, chrome) as { plugins: { name: string; mcpServers: Record<string, { command: string; args: string[] }> }[] }).plugins.find((p) => p.name === 'playwright')!.mcpServers.playwright
    expect(start('darwin', false)).toEqual({ command: 'npx', args: ['-y', '@playwright/mcp@0.0.88', '--isolated'] })
    expect(start('win32', true)).toEqual({ command: 'cmd', args: ['/c', 'npx', '-y', '@playwright/mcp@0.0.88', '--isolated'] })
    expect(start('win32', false).args.slice(-2)).toEqual(['--browser', 'msedge'])
  })
  it('reads what Claude Code has', () => {
    const list = parseAdded(JSON.stringify([
      { id: 'playwright@claudus', version: '0.0.88', scope: 'user', enabled: true },
      { id: 'x@other', version: 'unknown', scope: 'user', enabled: false, errors: ['Marketplace other failed to load'] },
      { id: 'cc-plugin-privacy@builtin', scope: 'user', enabled: true }, { id: 'y@other', scope: 'project', enabled: true }, { id: '--help' }, null
    ]))
    expect(list.map((a) => [a.id, a.version, a.on, a.error])).toEqual([['playwright@claudus', '0.0.88', true, undefined], ['x@other', '', false, 'Marketplace other failed to load']])
    expect(() => parseAdded('error: unknown option')).toThrow('did not say')
  })
  it('recognises a tool that was added in another way', () => {
    expect(serverItem('playwright', {})).toBe('playwright')
    expect(serverItem('browser', { command: 'npx', args: ['@playwright/mcp@latest'] })).toBe('playwright')
    expect(serverItem('browser', { command: 'cmd', args: ['/c', 'npx -y @playwright/mcp'] })).toBe('playwright')
    expect(serverItem('b', { command: 'node', args: ['C:\\x\\node_modules\\@playwright\\mcp\\cli.js'] })).toBe('playwright')
    expect(serverItem('speed', { command: 'npx', args: ['chrome-devtools-mcp@1.0.0'] })).toBe('chrome-devtools')
    expect(serverItem('docs', { type: 'http', url: 'https://mcp.context7.com/mcp/oauth' })).toBe('context7')
    expect(serverItem('docs', { command: 'npx', args: ['-y', '@upstash/context7-mcp', '--api-key', 'x'] })).toBe('context7')
    expect(serverItem('docs', { type: 'http', url: 'https://mcp.context7.com.example.org/mcp' })).toBeUndefined()
    expect(serverItem('x', { command: 'npx', args: ['my-chrome-devtools-mcp'] })).toBeUndefined()
    expect(serverItem('x', { command: 5, args: 'no', url: null })).toBeUndefined()
    expect(serverItem('x', null)).toBeUndefined()
  })
  it('finds what other plugins bring, here and everywhere', () => {
    const list = JSON.stringify([
      { id: 'playwright@claudus', scope: 'user', enabled: true, mcpServers: { playwright: { command: 'npx', args: ['@playwright/mcp'] } } },
      { id: 'web-kit@other', scope: 'user', enabled: true, installPath: '/p/web', mcpServers: { b: { command: 'npx', args: ['@playwright/mcp'], env: { KEY: 'secret' } } } },
      { id: 'off@other', scope: 'user', enabled: false, mcpServers: { context7: {} } },
      { id: 'context7@official', scope: 'project', enabled: false, projectEnabled: true, projectPath: '/work/shop' },
      { id: 'feature-dev@official', scope: 'local', enabled: true, projectEnabled: true, projectPath: '/work/other' },
      { id: 'playground@company', scope: 'managed', enabled: true }
    ])
    const found = parseOthers(list, (path) => path === '/work/shop')
    expect(found.filter((f) => f.items.length)).toEqual([
      { name: 'web-kit', list: 'other', where: 'plugin', path: '/p/web', items: ['playwright'] },
      { name: 'context7', list: 'official', where: 'project', path: '', items: ['context7'] },
      { name: 'playground', list: 'company', where: 'plugin', path: '', items: ['playground'] }
    ])
    expect(JSON.stringify(found)).not.toContain('secret')
  })
  it('knows what is missing on this computer', () => {
    const parts = [{ id: 'node' as const, version: '20.1.0' }, { id: 'chrome' as const, version: '' }]
    expect(missing(byName('playwright')!, parts, 'darwin')).toEqual(['node', 'chrome'])
    expect(missing(byName('playwright')!, parts, 'win32')).toEqual(['node'])
    expect(missing(byName('context7')!, parts, 'linux')).toEqual([])
    expect(['24.1.0', '22.12.0', '22.11.9', '18.0.0', ''].map((version) => outdated({ id: 'node', version }))).toEqual([false, false, true, true, false])
    expect(['3.15.3', '3.9.6'].map((version) => outdated({ id: 'python', version }))).toEqual([false, true])
    expect(outdated({ id: 'git', version: '1.0' })).toBe(false)
  })
})
