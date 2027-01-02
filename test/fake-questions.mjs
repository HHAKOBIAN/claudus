// Draws the questions of Claude Code 2.1.358 and reacts to the same keys, as seen in the real one.
const SHOP = '/srv/shop-api'
const option = (label, description) => ({ label, description })
export const ASKS = {
  permission: {
    title: 'Bash command', about: ['Run the checkout test', '', '│ npm test -- checkout'], question: 'Do you want to proceed?',
    choices: ['Yes', "Yes, and don't ask again for npm test -- checkout --reporter=verbose --run commands in", 'Yes, and switch to auto mode · auto mode handles these prompts for you', 'No'],
    rest: { 2: [SHOP] }, foot: 'tab to amend · ctrl+x r to report unwanted prompt · esc to cancel'
  },
  plan: {
    title: 'Ready to code?', about: ['1. Add the argument', '2. Test other currencies'], question: 'Would you like to proceed?', wall: true,
    choices: ['Yes, and use auto mode', 'Yes, manually approve edits', 'Tell Claude what to change'], own: 3, rest: { 3: ['shift+tab to approve with this feedback'] },
    foot: 'ctrl+g to edit in Vim · …-snug-mitten.md · esc to cancel'
  },
  single: [{ question: 'Which colour should the button have?', header: 'Colour', multiSelect: false, options: [option('Blue (Recommended)', 'Fits the logo.'), option('Green', 'Stands out more.')] }],
  two: [
    { question: 'Which database should the app use?\n\nIt has to be one that a small team without a server of its own can look after for some years, and `npm run backup` in `package.json` has to go on working with it as it does today.', header: 'Database', multiSelect: false, options: [option('SQLite (Recommended)', 'One file, nothing to install.'), option('PostgreSQL', 'Better for many users at once.')] },
    { question: 'Which extras do you want?', header: 'Extras', multiSelect: true, options: [option('Tests', 'Automated tests for the app.'), option('Docs', 'Written documentation.'), option('Linting', 'Style and error checks.')] }
  ],
  subagents: [{ question: 'This splits into four parts that do not depend on each other: the API, the shop pages, the e-mails and the tests. Should subagents share the work?', header: 'Subagents', multiSelect: false, options: [option('Use subagents (Recommended)', 'Four of them work at the same time, one on each part. Clearly faster, and it uses more of your plan.'), option('Work alone', 'One part after the other. Takes longer and uses less.')] }],
  /** With a command as Claude Code wants it from a person, and names of files and pages in the answers. */
  hands: [
    { question: 'The login on this computer has expired, so I could not check it. Can you run  ! node -p "6 * 7"  and look at `src/price.ts`?', header: 'Login', multiSelect: false, options: [option('Done, check it (Recommended)', 'I run `node -p "1 + 1"` and read src/price.ts again. The steps are on https://example.com/steps.'), option('Skip the check', 'I trust you.')] },
    { question: 'Which file should I change?', header: 'File', multiSelect: false, options: [option('`src/price.ts`', 'The prices.'), option('None', 'Only run ! node missing.js and tell me.')] }
  ],
  /** Something nobody has seen before. */
  strange: { odd: true }
}

/** One screen: draw() gives its lines, key() takes one key and returns the answer once there is one. */
export function questionScreen(kind) {
  const what = ASKS[kind]
  const wide = () => Math.max(20, process.stdout.columns ?? 80)
  const rule = (c = '─') => c.repeat(wide())
  const wrap = (text, indent) => {
    const out = ['']
    for (const word of text.split(' ')) {
      if (out.at(-1).length + word.length + 1 > wide() - indent - 2) out.push('')
      out[out.length - 1] += (out.at(-1) ? ' ' : '') + word
    }
    return out.map((l) => ' '.repeat(indent) + l)
  }
  /** A question that needs more than one line gets a bar at its side. */
  const ask = (text) => {
    const lines = text.split('\n').flatMap((l) => wrap(l, 4))
    return lines.length > 1 ? lines.map((l) => `  \x1b[2m│\x1b[0m ${l.slice(4)}`) : wrap(text, 2)
  }
  const grey = (t) => `\x1b[2m${t}\x1b[0m`
  /** The lines after the first one start under it. */
  const hang = (text, indent) => wrap(text, indent).join('\r\n').trimStart()
  if (what.odd) return { draw: () => ['', 'Pick a colour with the mouse', '', '  ■ ■ ■', ''], key: (k) => (k === '\r' ? { chose: 'odd' } : undefined) }

  if (!Array.isArray(what)) {
    let at = 1
    let text = ''
    const take = (n) => { if (n !== what.own) return { chose: what.choices[n - 1] }; if (text) return { own: text } }
    return {
      draw: () => [
        rule(what.wall ? '▔' : '─'), ` ${what.title}`, ...(what.wall ? [' ' + '╌'.repeat(wide() - 2)] : []), ...what.about.map((l) => ` ${l}`), ...(what.wall ? ['', ' ' + '─'.repeat(wide() - 2)] : ['']),
        ` ${what.question}`,
        ...what.choices.flatMap((c, i) => {
          const n = i + 1
          const own = n === what.own ? text || (at === n ? grey(c) : c) : c
          return [` ${at === n ? '❯' : ' '} ${n}. ${n === what.own ? own.split('\n').join('\r\n      ') : hang(own, 6)}`, ...(what.rest?.[n] ?? []).map((l) => `      ${l}`)]
        }),
        '', ...wrap(what.foot, 1).map(grey), `${'─'.repeat(wide() - 14)} Stand-in ─`
      ],
      key(k, pasted) {
        if (at === what.own && (pasted || !/^[\x00-\x1f]/.test(k))) { text += k; return }
        if (k === '\x1b[A') at = Math.max(1, at - 1)
        else if (k === '\x1b[B') at = Math.min(what.choices.length, at + 1)
        else if (k === '\r') return take(at)
        else if (k === '\x1b') return { chose: 'No' }
        else if (/^[1-9]$/.test(k) && Number(k) <= what.choices.length) { at = Number(k); if (at !== what.own) return take(at) }
      }
    }
  }

  let part = 0
  let at = 1
  const state = what.map(() => ({ picks: new Set(), own: '', ownOn: false }))
  const done = (i) => state[i].picks.size > 0 || !!state[i].own
  const text = (i) => [...[...state[i].picks].sort().map((n) => what[i].options[n - 1].label), ...(state[i].own && (state[i].ownOn || !what[i].multiSelect) ? [state[i].own] : [])].join(', ')
  const answers = () => ({ answers: Object.fromEntries(what.map((q, i) => [q.question, text(i)])) })
  const onward = () => {
    part++
    at = 1
    if (part === what.length && what.length === 1) return answers()
  }
  return {
    questions: what,
    draw() {
      const tabs = what.length > 1 ? `  Ask  ${what.map((q, i) => `${q.header}${done(i) ? ' ✔' : ''}`).join('   ')}   Submit` : `  Ask · ${what[0].header}`
      const foot = (t) => ['', ...wrap(`↑/↓ to navigate · ${what.length > 1 ? '←/→ to switch · ' : ''}${t} · esc to cancel`, 2).map(grey), `${'─'.repeat(wide() - 14)} Stand-in ─`]
      if (part === what.length) return [rule(), tabs, '', ...what.map((q, i) => `  ${q.header}:  ${text(i).split('\n').join('\r\n             ')}`), '', `  ${at === 1 ? '❯' : ' '} 1. Submit answers`, `  ${at === 2 ? '❯' : ' '} 2. Cancel`, ...foot('enter to select')]
      const q = what[part]
      const s = state[part]
      const last = q.options.length + 1
      const box = (on) => (q.multiSelect ? `[${on ? '✔' : ' '}] ` : '')
      const pad = q.multiSelect ? 11 : 7
      return [
        rule(), tabs, '', ...ask(q.question),
        ...q.options.flatMap((o, i) => [`  ${at === i + 1 ? '❯' : ' '} ${i + 1}. ${box(s.picks.has(i + 1))}${o.label}${!q.multiSelect && s.picks.has(i + 1) ? ' ✔' : ''}`, ' '.repeat(pad) + o.description]),
        `  ${at === last ? '❯' : ' '} ${last}. ${box(s.ownOn)}${s.own ? s.own.split('\n').join('\r\n' + ' '.repeat(pad)) : at === last ? grey('Type something else') : 'Type something else'}`,
        ...(q.multiSelect ? [`  ${at === last + 1 ? '❯' : ' '}    ${what.length > 1 ? 'Next' : 'Submit'}`] : []),
        ...foot(q.multiSelect ? 'space to toggle' : 'enter to select')
      ]
    },
    key(k, pasted) {
      if (part === what.length) {
        if (k === '\x1b[A' || k === '\x1b[B') at = 3 - at
        else if (k === '\x1b[D') { part--; at = 1 } else if (k === '1' || (k === '\r' && at === 1)) return answers()
        return
      }
      const q = what[part]
      const s = state[part]
      const last = q.options.length + 1
      const rows = last + (q.multiSelect ? 1 : 0)
      if (at === last || (q.multiSelect && s.ownOn && !s.own && (pasted || /^[^\x00-\x1f\d]/.test(k)))) {
        if (pasted || !/^[\x00-\x1f]/.test(k)) { at = last; s.own += k; s.ownOn = true; return }
      }
      if (k === '\x1b[A') at = Math.max(1, at - 1)
      else if (k === '\x1b[B') at = Math.min(rows, at + 1)
      else if (at !== last && k === '\x1b[D') { part = Math.max(0, part - 1); at = 1 } else if (at !== last && k === '\x1b[C') { if (part < what.length - 1) { part++; at = 1 } } else if (k === '\x1b') return { chose: 'No' }
      else if (/^[1-9]$/.test(k) && Number(k) <= last) {
        const n = Number(k)
        if (q.multiSelect) {
          if (n === last) s.ownOn = !s.ownOn
          else if (!s.picks.delete(n)) s.picks.add(n)
        } else if (n === last) at = last
        else { s.picks = new Set([n]); s.own = ''; return onward() }
      } else if (k === '\r') {
        if (q.multiSelect) { if (at === last) at = rows; else if (at === rows) return onward() } else if (at < last) { s.picks = new Set([at]); return onward() } else if (s.own) { s.picks.clear(); return onward() }
      }
    }
  }
}
