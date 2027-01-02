#!/usr/bin/env node
// Stands in for Claude Code in tests: same commands, files and output shapes, no account needed.
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { changeList, write as replace } from './fake-list.mjs'
import { questionScreen } from './fake-questions.mjs'

/** Where everything of one account is, like with the real one. The log is the same for all. */
const dir = process.env.CLAUDE_CONFIG_DIR ?? process.env.FAKE_CLAUDE_DIR
const first = dir === process.env.FAKE_CLAUDE_DIR
const args = process.argv.slice(2)
const at = (name) => join(dir, name)
/** What a folder has that nobody has used yet. */
const EMPTY = { 'sessions.json': [], 'account.json': { loggedIn: false, authMethod: 'none' } }
const read = (name) => (EMPTY[name] && !existsSync(at(name)) ? EMPTY[name] : JSON.parse(readFileSync(at(name), 'utf8')))
const write = (name, value) => replace(at(name), value)
const log = (x) => appendFileSync(join(process.env.FAKE_CLAUDE_DIR, 'log.jsonl'), JSON.stringify(first ? x : { ...x, account: basename(dir) }) + '\n')
process.on('uncaughtException', (e) => {
  log({ crashed: args, why: String(e.stack ?? e) })
  console.error(e)
  process.exit(1)
})
const patch = (id, change) => changeList(dir, (all) => all.map((s) => (s.id === id ? { ...s, ...change } : s)))
/** Every conversation that runs has a small file, which says where Remote Control has it. */
const live = (s, on) => {
  mkdirSync(at('sessions'), { recursive: true })
  write(`sessions/${s.id}.json`, { sessionId: s.sessionId, updatedAt: Date.now(), bridgeSessionId: on ? 'session_01Test' : null })
}
const dim = (t) => `\x1b[2m${t}\x1b[0m`
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)

/** The conversation file, one JSON object per line, each linked to the one before. */
function transcript(s) {
  const folder = join(dir, 'projects', s.cwd.replace(/[^a-zA-Z0-9]/g, '-'))
  const file = join(folder, `${s.sessionId}.jsonl`)
  mkdirSync(folder, { recursive: true })
  const lines = () => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
  return {
    add(type, content, more = {}) {
      appendFileSync(file, JSON.stringify({
        type, uuid: randomUUID(), parentUuid: lines().findLast((l) => l.uuid)?.uuid ?? null, sessionId: s.sessionId, cwd: s.cwd, timestamp: new Date().toISOString(), ...more,
        message: { role: type, content, ...(type === 'assistant' ? { model: 'claude-opus-5-6', usage: { input_tokens: 20, cache_read_input_tokens: 61000, output_tokens: 900 } } : {}) }
      }) + '\n')
    }
  }
}

/** What the real one prints, with fewer tools. */
const CONTEXT = ` \x1b[1mContext usage\x1b[22m
⛁ ⛁ ⛁ ⛁ ⛀ ⛁ ⛁ ⛁ ⛀ ⛁   Opus 5.6
⛁ ⛁ ⛁ ⛁ ⛁ ⛁ ⛁ ⛁ ⛁ ⛁   claude-opus-5-6
⛁ ⛁ ⛁ ⛁ ⛁ ⛁ ⛁ ⛁ ⛁ ⛁   235.1k/400k tokens (59%)
⛁ ⛁ ⛁ ⛁ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ 
⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶   \x1b[2mEstimated tokens by category\x1b[22m
⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶   ⛁ System prompt: 5.5k (1%)
⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶   ⛁ System tools: 14.5k (4%)
⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶   ⛁ MCP tools: 9.1k (2%)
⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶ ⛶   ⛁ MCP server instructions: 4k (1%)
⛶ ⛶ ⛝ ⛝ ⛝ ⛝ ⛝ ⛝ ⛝ ⛝   ⛁ Custom agents: 283 (0.1%)
                      ⛁ Memory files: 4.6k (1%)
                      ⛁ Skills: 10k (2%)
                      ⛁ Messages: 187.1k (47%)
                      ⛶ Free space: 131.9k (33%)
                      ⛝ Autocompact buffer: 33k (8%)

Auto-compact window:  auto (400k tokens)

MCP tools · /mcp (loaded on-demand)

Loaded
├ mcp__shop-files__list: 1.3k tokens
├ mcp__shop-files__read: 5.6k tokens
└ mcp__plugin_context7_context7__query-docs: 2.2k tokens

Available
├ mcp__claude_ai_Design_Kit__read
├ mcp__claude_ai_Design_Kit__write
└ mcp__plugin_playwright_playwright__browser_click

Custom agents · .claude/agents/

Plugin
└ feature-dev:code-reviewer: 283 tokens

Skills · /skills

claude.ai sync
├ docs: ~340 tokens
└ pdf: ~260 tokens

Plugin (stripe)
├ stripe:stripe-best-practices: ~310 tokens
└ stripe:test-cards: ~30 tokens

Built-in
├ dataviz: ~480 tokens
└ init: ~20 tokens`

const FIVE = ['low', 'medium', 'high', 'xhigh', 'max']
/** Name, usual level, levels, older. */
const MODELS = {
  opus: ['claude-opus-5-6', 'Opus 5.6', 'high', FIVE], fable: ['claude-fable-5-2', 'Fable 5.2', 'medium', FIVE],
  sonnet: ['claude-sonnet-5-6', 'Sonnet 5.6', 'medium', FIVE], haiku: ['claude-haiku-5-5', 'Haiku 5.5', 'medium', FIVE],
  'claude-opus-4-6': ['claude-opus-4-6', 'Opus 4.6', 'high', ['low', 'medium', 'high', 'max'], true],
  'claude-haiku-4-5-20251001': ['claude-haiku-4-5-20251001', 'Haiku 4.5', null, [], true]
}
/** "opusplan" is one of two, by the mode. The real one doesn't say that it is set to it, only which one is at work. */
const modelOf = (s) => MODELS[s.model === 'opusplan' ? (s.mode === 'plan' ? 'opus' : 'sonnet') : s.model ?? 'opus']
/** What Claude Code answers when a program asks it about models and settings. */
function answerRequests() {
  let model = 'opus'
  let rest = ''
  process.stdin.on('data', (d) => {
    const lines = (rest + d).split('\n')
    rest = lines.pop()
    for (const { request_id, request } of lines.filter(Boolean).map((l) => JSON.parse(l))) {
      const [id, , effort, levels] = modelOf({ model: request.model ?? model })
      let response = {}
      if (request.subtype === 'set_model') model = request.model
      else if (request.subtype === 'get_settings') response = { applied: { model: id, effort, ultracode: false, ultracodeAvailable: levels.includes('xhigh') } }
      else if (request.subtype === 'initialize') {
        const row = (value, [resolvedModel, displayName, , all, overflow]) => ({ value, resolvedModel, displayName, description: 'For tests', ...(all.length ? { supportsEffort: true, supportedEffortLevels: all } : {}), overflow })
        response = { models: [{ ...row('default', MODELS.opus), displayName: 'Default (recommended)', description: 'Opus 5.6 · For tests' }, ...Object.entries(MODELS).map(([k, m]) => row(k, m))] }
      }
      console.log(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id, response } }))
    }
  })
}

/** When the limits start again: the same moment in the status line and in words. */
const SESSION_ENDS = Math.ceil((Date.now() + 7_800_000) / 60_000) * 60_000
const inWords = (at, day) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]))
  return `${day ? `${p.month} ${p.day}, ${p.year} at ` : ''}${p.hour}${p.minute === '00' ? '' : `:${p.minute}`}${p.dayPeriod.toLowerCase()} (Europe/Paris)`
}
function statusLine(s, used) {
  if (!s.statusLine) return
  const model = modelOf(s)
  execSync(s.statusLine, {
    // On Windows, Claude Code uses the bash that comes with git.
    ...(process.platform === 'win32' ? { shell: 'C:\\Program Files\\Git\\bin\\bash.exe' } : {}),
    input: JSON.stringify({
      session_id: s.sessionId, version: '2.1.355', model: { id: model[0], display_name: model[1] }, ...(s.effort ?? model[2] ? { effort: { level: s.effort ?? model[2] } } : {}), cost: { total_cost_usd: 0.42 },
      context_window: { used_percentage: used, total_input_tokens: used * 10000, context_window_size: 1000000 },
      rate_limits: { five_hour: { used_percentage: 34, resets_at: SESSION_ENDS / 1000 } }
    })
  })
}

const MODES = [['⏸ manual mode on', 'default'], ['⏵⏵ accept edits on', 'acceptEdits'], ['⏸ plan mode on', 'plan'], ['⏵⏵ auto mode on', 'auto']]

/** A slow computer shows a screen late and in pieces: STANDIN_SLOW=600 */
const SLOW = Number(process.env.STANDIN_SLOW ?? 0)
let drawing
function show(text) {
  if (!SLOW) return void process.stdout.write(text)
  clearTimeout(drawing)
  const parts = text.match(/[\s\S]{1,200}/g)
  const next = () => {
    process.stdout.write(parts.shift())
    if (parts.length) drawing = setTimeout(next, SLOW / 20)
  }
  drawing = setTimeout(next, SLOW)
}

function attach(id) {
  const find = () => read('sessions.json').find((x) => x.id === id)
  const s = find()
  const file = transcript(s)
  let mode = MODES.findIndex(([, key]) => key === (s.mode ?? 'default'))
  let typed = ''
  let pasting = false
  let screen = s.status === 'waiting' ? 'ask' : 'prompt'
  const question = questionScreen(s.asks ?? 'permission')
  let remote = !!s.remote
  let choice = 1
  /** The level only shows for a while after it has changed. */
  let said = false
  /** The model that waits for a yes. */
  let asked = ''
  const draw = () => {
    const out = ['\x1b[2J\x1b[H' + dim(`[stand-in session: ${s.name ?? id}]`), '']
    if (screen === 'ask') out.push(...(s.words ? [`⏺ ${s.words}`, ''] : []), ...question.draw())
    else if (screen === 'usage') out.push('\x1b[1mUsage\x1b[0m', '  Current week  47% used', '', dim('Esc to close'))
    else if (screen === 'switch') out.push('\x1b[1mSwitch model?\x1b[0m', '  Your next response will be slower and use more tokens', '', `  ❯ 1. Yes, switch to ${modelOf({ model: asked, mode: MODES[mode][1] })[1]}`, '    2. No, go back', '', dim('enter to confirm · esc to cancel'))
    else if (screen === 'rc-on') out.push('Remote Control', '  Take this session with you.', '  ❯ 1. Enable Remote Control', '    2. Never mind', dim('enter to confirm · esc to cancel'))
    else if (screen === 'rc-off') out.push('Remote Control', '  This session is available in the Claude mobile app.', `  ${choice === 0 ? '❯' : ' '} Disconnect this session`, `  ${choice === 1 ? '❯' : ' '} Continue`, dim('enter to select · esc to close'))
    else out.push(dim('─'.repeat(40)), `❯ ${typed ? typed.replaceAll('\n', '\r\n  ') : dim(find()?.hint ?? '')}`, dim('─'.repeat(40)), `  ${MODES[mode][0]} ${dim('(shift+tab to cycle)')}${said ? `   ◐ ${find().effort ?? 'high'}${find().ultracode ? ' · ultracode' : ''} · /effort` : ''}`)
    show(out.join('\r\n'))
  }
  const enter = () => {
    const text = typed.trim()
    typed = ''
    if (!text) return
    log({ sent: id, text })
    if (text === '/usage') {
      screen = 'usage'
      if (find().status !== 'busy') patch(id, { status: 'waiting', waitingFor: 'dialog open' })
      return
    }
    if (text === '/remote-control') {
      screen = remote ? 'rc-off' : 'rc-on'
      choice = 1
      return
    }
    if (text.startsWith('/context')) {
      file.add('user', '<command-name>/context</command-name>')
      return file.add('user', `<local-command-stdout>${text.endsWith('all') ? CONTEXT : 'Context usage: 61k of 1M tokens'}</local-command-stdout>`)
    }
    if (text.startsWith('/model ')) {
      asked = text.slice(7)
      screen = 'switch'
      return
    }
    obey(text)
  }
  const obey = (text) => {
    const [, what, value, onOff] = /^\/(model|effort) (\S+)(?: (on|off))?$/.exec(text) ?? []
    if (what) {
      const answer = value === 'ultracode' ? `Ultracode ${onOff ?? 'on'}${onOff === 'off' ? '.' : ' (this session only):'} Effort stays high.` : `Set ${what} to ${value} and saved as your default for new sessions`
      patch(id, value === 'ultracode' ? { ultracode: onOff !== 'off' } : what === 'model' ? { model: value, effort: undefined } : { effort: value })
      said = value !== 'ultracode'
      // Not written down while Claude finishes an answer, and the screen doesn't say it either.
      if (value === 'ultracode') return
      file.add('user', `<command-name>/${what}</command-name><command-args>${text.split(' ').slice(1).join(' ')}</command-args>`)
      file.add('user', `<local-command-stdout>${answer}</local-command-stdout>`)
      return statusLine(find(), 12)
    }
    if (text.startsWith('/')) return file.add('user', `<command-name>${text.split(' ')[0]}</command-name><command-args>${text.split(' ').slice(1).join(' ')}</command-args>`)
    // The real one marks what was pasted, when it is long, and turns tabs into spaces.
    file.add('user', text.split('\n').length > 5 ? `\n\n<pasted_content id="6eb1">\n${text.replaceAll('\t', '    ')}\n</pasted_content id="6eb1">\n` : text, { permissionMode: MODES[mode][1] })
    patch(id, { status: 'busy', state: 'working' })
    setTimeout(() => {
      file.add('assistant', [{ type: 'text', text: `You said: ${text.split('\n')[0]}` }])
      patch(id, { status: 'idle', state: 'done' })
      statusLine(find(), 63)
    }, text.includes('slowly') ? 60000 : 700)
  }
  process.stdin.setRawMode(true)
  process.stdin.on('data', (b) => {
    const data = b.toString()
    log({ to: id, data })
    for (const part of data.split(/(\x1b\[200~|\x1b\[201~|\x1b\[Z|\x1b\[[A-D]|\x1b|\r|\x15|\x03)/).filter(Boolean)) {
      if (part === '\x1b[200~') pasting = true
      else if (part === '\x1b[201~') pasting = false
      else if (pasting && screen === 'ask') question.key(part.replaceAll('\r', '\n'), true)
      else if (pasting) typed += part.replaceAll('\r', '\n')
      else if (part === '\x03') process.exit(0)
      else if (screen === 'ask') {
        // Several keys can arrive at once.
        for (const k of part.startsWith('\x1b') ? [part] : part) {
          const answer = question.key(k)
          if (!answer) continue
          log({ answered: id, ...answer })
          screen = 'prompt'
          if (answer.chose === 'No') {
            file.add('user', [{ type: 'text', text: '[Request interrupted by user for tool use]' }])
            patch(id, { status: 'idle', state: 'done', waitingFor: undefined })
            break
          }
          patch(id, { status: 'busy', state: 'working', waitingFor: undefined })
          if (answer.answers) {
            // Sometimes the real one writes its question down only now.
            if (s.words) file.add('assistant', [{ type: 'text', text: s.words }, { type: 'tool_use', id: 'ask-1', name: 'AskUserQuestion', input: { questions: question.questions } }])
            const said = Object.entries(answer.answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')
            file.add('user', [{ type: 'tool_result', tool_use_id: 'ask-1', content: `The user answered: ${said}.` }], { toolUseResult: { answers: answer.answers } })
            setTimeout(() => {
              file.add('assistant', [{ type: 'text', text: 'Good choice.' }])
              patch(id, { status: 'idle', state: 'done' })
            }, 500)
          }
          break
        }
      } else if (screen === 'switch') {
        if (part !== '\r' && part !== '\x1b') continue
        screen = 'prompt'
        if (part === '\r') obey(`/model ${asked}`)
      } else if (screen.startsWith('rc-')) {
        if (part === '\x1b[A') choice = 0
        else if (part === '\r' || part === '\x1b') {
          if (part === '\r' && (screen === 'rc-on' || choice === 0)) {
            remote = screen === 'rc-on'
            log({ remote: id, on: remote })
            live(s, remote)
          }
          screen = 'prompt'
        }
      } else if (part === '\x1b') {
        if (screen === 'usage') {
          screen = 'prompt'
          if (find().status === 'waiting') patch(id, { status: 'idle', waitingFor: undefined })
        }
        else if (find().status === 'busy') {
          log({ interrupted: id })
          file.add('user', [{ type: 'text', text: '[Request interrupted by user]' }])
          patch(id, { status: 'idle', state: 'done' })
        }
      } else if (part === '\x1b[Z') {
        mode = (mode + 1) % MODES.length
        if (find().model !== 'opusplan') continue
        patch(id, { mode: MODES[mode][1] })
        statusLine(find(), 12)
      }
      else if (part === '\x15') typed = ''
      else if (part === '\r') enter()
      else if (!part.startsWith('\x1b')) typed += part
    }
    draw()
  })
  process.stdout.on('resize', draw)
  draw()
}

const command = args.includes('--bg') ? 'bg' : args[0]
if (command === 'agents') console.log(JSON.stringify(read('sessions.json').map(({ statusLine: _, mode: __, remote: ___, model: ____, effort: _____, ultracode: ______, asks: _______, hint: ________, ...s }) => s)))
else if (command === 'stop') {
  // One that has finished its work stays "done", only its process is gone.
  patch(args[1], { status: undefined, pid: undefined, state: read('sessions.json').find((s) => s.id === args[1])?.state === 'done' ? 'done' : 'stopped' })
  // Last, because a test goes on as soon as it reads this.
  log({ stopped: args[1] })
} else if (command === 'rm') {
  if (read('sessions.json').find((s) => s.id === args[1])?.name === 'Unmerged work') {
    console.error('This worktree has commits that are not merged. Nothing was removed.')
    process.exit(1)
  }
  changeList(dir, (all) => all.filter((s) => s.id !== args[1]))
} else if (command === 'doctor') console.log('Installation looks healthy.')
else if (command === '--version') console.log(`${existsSync(at('version')) ? readFileSync(at('version'), 'utf8') : '2.1.358'} (Claude Code)`)
else if (command === 'plugin') {
  // Reads the folder with the list like the real one does.
  const [, what, id = ''] = args
  const has = existsSync(at('plugins.json')) ? read('plugins.json') : { from: '', all: [{ id: 'stripe@other-list', version: '0.11.17', scope: 'user', enabled: true }, { id: 'cc-plugin-privacy@builtin', version: 'unknown', scope: 'user', enabled: true }] }
  const done = (all, more = {}) => {
    write('plugins.json', { ...has, ...more, all })
    log({ plugin: args.slice(1) })
    console.log(JSON.stringify({ command: what, outcome: 'ok' }))
  }
  const fail = (message) => {
    console.log(JSON.stringify({ command: what, outcome: 'failed', message }))
    console.error(`✘ ${message}`)
    process.exit(1)
  }
  if (what === 'list') {
    // A slow computer needs a while for this. A test says how long.
    if (existsSync(at('late'))) await new Promise((r) => setTimeout(r, Number(readFileSync(at('late'), 'utf8'))))
    console.log(JSON.stringify(has.all))
  }
  else if (what === 'marketplace') {
    JSON.parse(readFileSync(join(args[3], '.claude-plugin/marketplace.json'), 'utf8'))
    done(has.all, { from: args[3] })
  } else if (what === 'install') {
    const found = JSON.parse(readFileSync(join(has.from, '.claude-plugin/marketplace.json'), 'utf8')).plugins.find((p) => `${p.name}@claudus` === id)
    if (!found || !existsSync(join(has.from, found.source))) fail(`Plugin "${id}" not found in marketplace "claudus".`)
    if (existsSync(at('offline'))) fail('Could not write the settings file.')
    done([...has.all, { id, version: found.version, scope: 'user', enabled: true, mcpServers: found.mcpServers }])
  } else if (what === 'uninstall') done(has.all.filter((p) => p.id !== id))
  else done(has.all.map((p) => (p.id === id ? { ...p, enabled: what === 'enable' } : p)))
}
else if (command === 'mcp') {
  // Services on the internet: same words as the real one. A test says in mcp.json which there are, and in "browser" how a sign-in ends.
  const [, what, ...rest] = args
  const all = existsSync(at('mcp.json')) ? read('mcp.json') : []
  const WORDS = { connected: '✔ Connected', 'sign-in': '! Needs authentication', failed: '✘ Failed to connect' }
  const fail = (why) => { console.error(why); process.exit(1) }
  log({ mcp: args.slice(1) })
  if (existsSync(at('old'))) fail(`error: unknown command '${what}'`)
  if (what === 'list') console.log(['Checking MCP server health…', '', ...all.map((s) => `${s.name}: ${s.url}${s.name.startsWith('claude.ai ') || !/^http/.test(s.url) ? '' : ' (HTTP)'} - ${WORDS[s.link] ?? s.link}`)].join('\n'))
  else if (what === 'add') {
    const [name, url] = rest.slice(-2)
    if (all.some((s) => s.name === name)) fail(`MCP server ${name} already exists in user config`)
    write('mcp.json', [...all, { name, url, link: url.includes('open') ? 'connected' : url.includes('gone') ? 'failed' : 'sign-in' }])
    console.log(`Added HTTP MCP server ${name} with URL: ${url} to user config`)
  } else {
    const it = all.find((s) => s.name === rest[0])
    if (!it) fail(`No MCP server found with name: "${rest[0]}".`)
    const set = (link) => write('mcp.json', read('mcp.json').map((s) => (s === it || s.name === it.name ? { ...s, link } : s)))
    if (what === 'get') console.log(`${it.name}:\n  Scope: User config (available in all your projects)\n  Status: ${WORDS[it.link]}\n  Type: http\n  URL: ${it.url}`)
    else if (what === 'remove') write('mcp.json', all.filter((s) => s !== it))
    else if (what === 'logout') set('sign-in')
    else if (it.name.startsWith('claude.ai ')) console.log('Visit this URL to authorize:\n  https://claude.ai/api/organizations/me/mcp/start-auth/mcpsrv_1?product_surface=sdk-cli\n\nOnce authorized on claude.ai, the connector will be available the next time you start Claude Code.')
    else if (!process.stdin.isTTY) fail(`Couldn't complete authentication for "${it.name}": this isn't an interactive terminal. Re-run in one`)
    else {
      const page = `https://${new URL(it.url).host}/authorize?response_type=code&client_id=https%3A%2F%2Fclaude.ai%2Foauth%2Fclaude-code-client-metadata&state=${'x'.repeat(300)}&redirect_uri=http%3A%2F%2Flocalhost%3A60886%2Fcallback`
      process.stdout.write(`Starting authentication for "${it.name}"…\r\nVisit this URL to authorize:\r\n  \x1b]8;;${page}\x07\x1b[94m${page}\x1b[39m\x1b]8;;\x07\r\n\r\nWaiting for authorization… (^C to cancel)\r\n\x1b[1G\x1b[0JOr paste the redirect URL here: \x1b[33G`)
      while (!existsSync(at('browser'))) await new Promise((r) => setTimeout(r, 50))
      const yes = readFileSync(at('browser'), 'utf8') === 'yes'
      if (yes) set('connected')
      process.stdout.write(yes ? `\r\nAuthenticated with "${it.name}". Its tools are now available in Claude Code.\r\n` : `\x1b[0m\x1b[31m\x1b[31mCouldn't complete authentication for "${it.name}": OAuth error: access_denied\x1b[39m\x1b[0m\r\n\r\n`)
      process.exit(yes ? 0 : 1)
    }
  }
}
else if (command === 'auth') {
  log({ auth: args.slice(1) })
  const base = { projectsDirectory: at('projects'), configDirectory: dir }
  if (args[1] === 'status') {
    const a = read('account.json')
    if (args[2] === '--text') {
      console.log(`Login method: Claude account${a.earliest ? `\nSign-in ends: between ${a.earliest} and ${a.loginExpiresAt.slice(0, 10)} (${a.loginExpiresAt})` : ''}`)
      process.exit(a.loggedIn ? 0 : 1)
    }
    console.log(JSON.stringify({ ...base, ...a }))
    process.exit(a.loggedIn ? 0 : 1)
  } else if (args[1] === 'logout') write('account.json', { loggedIn: false, authMethod: 'none' })
  else {
    console.log('Opening your browser to sign in…')
    setTimeout(() => {
      // Whoever is on claude.ai in the browser. A test can say who that is.
      const browser = join(process.env.FAKE_CLAUDE_DIR, 'browser.json')
      write('account.json', { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', orgName: 'Example', ...(existsSync(browser) ? JSON.parse(readFileSync(browser, 'utf8')) : { email: 'grace@example.com', subscriptionType: 'pro' }) })
      console.log('Signed in.')
    }, 600)
  }
} else if (command === '-p' && args[1] === '/usage') {
  console.log(read('account.json').email === 'grace@example.com'
    ? `Current session: 5% used · resets ${inWords(SESSION_ENDS)}\nCurrent week (all models): 8% used · day 1 of 7 · resets ${inWords(SESSION_ENDS + 5 * 86_400_000, true)}`
    : `Current session: 21% used · resets ${inWords(SESSION_ENDS)}\nCurrent week (all models): 47% used · day 2 of 7 · resets ${inWords(SESSION_ENDS + 4 * 86_400_000, true)}\nCurrent week (Fable): 83% used · resets ${inWords(SESSION_ENDS + 4 * 86_400_000, true)}`)
} else if (command === '-p' && args.includes('--input-format')) answerRequests()
else if (command === '-p') {
  // Words a commit message.
  let input = ''
  process.stdin.on('data', (d) => (input += d))
  process.stdin.on('end', () => {
    log({ asked: args, input })
    console.log('Take a currency in formatPrice')
  })
} else if (command === 'bg') {
  const settings = args[args.indexOf('--settings') + 1]
  log({ dispatch: args.filter((a, i) => a !== '--settings' && args[i - 1] !== '--settings'), cwd: process.cwd(), settings: { ...JSON.parse(settings), statusLine: undefined } })
  if (args.at(-1).includes('not trusted')) {
    console.error('Workspace not trusted. Run claude in this folder first.')
    process.exit(1)
  }
  if (args.at(-1).includes('ask first')) {
    // The question whether to trust a folder, which needs a person.
    process.stdout.write('Do you trust the files in this folder?\r\n❯ 1. Yes, proceed\r\n  2. No, exit\r\n')
    process.stdin.setRawMode(true)
    await new Promise((r) => process.stdin.once('data', r))
    process.stdin.pause()
  }
  const id = randomUUID().slice(0, 8)
  const name = flag('name')
  const resume = flag('resume')
  if (resume && !args.includes('--fork-session')) changeList(dir, (all) => all.filter((x) => x.sessionId !== resume))
  const s = { id, sessionId: resume && !args.includes('--fork-session') ? resume : randomUUID(), name: name ?? (resume ? 'Continued' : undefined), remote: JSON.parse(settings).remoteControlAtStartup, cwd: process.cwd(), kind: 'background', startedAt: Date.now(), state: 'done', status: 'idle', pid: 9, mode: flag('permission-mode'), model: flag('model'), effort: flag('effort'), ultracode: JSON.parse(settings).ultracode, statusLine: JSON.parse(settings).statusLine.command }
  changeList(dir, (all) => [...all, s])
  live(s, s.remote)
  transcript(s).add('user', args.at(-1).trim())
  transcript(s).add('assistant', [{ type: 'text', text: 'On it.' }])
  statusLine(s, 12)
  // The list has it now, and Claude Code itself is not done yet. A test says when it is.
  if (args.at(-1).includes('no hurry')) while (!existsSync(at('hurry'))) await new Promise((r) => setTimeout(r, 50))
  console.log(`${dim('backgrounded')} · ${id}${name ? ` · ${name}` : ''}\n  claude attach ${id}    open in this terminal`)
} else if (command === 'attach') attach(args[1])
else {
  console.log('Claude Code, stand-in')
  process.stdin.resume()
}
