/**
 * Everything that has a shortcut, and the keys it starts with. Each person can change them in the settings.
 *
 * A shortcut is written as "Ctrl+Alt+Shift+Cmd+K", always in this order. "1-9" at the end stands for each of these digits.
 */
export interface Shortcut {
  id: string
  name: string
  group: string
  /** On a Mac, and on Linux and Windows. Empty means none. */
  keys: readonly [mac: string, other: string]
  /** The code editor uses these keys too, and keeps them while it has the keyboard. */
  editor?: boolean
}

type Row = [id: string, name: string, mac: string, other: string, editor?: true]
const group = (name: string, rows: Row[]): Shortcut[] => rows.map(([id, what, mac, other, editor]) => ({ id, name: what, group: name, keys: [mac, other], editor }))

/**
 * Where Claude's own desktop app has a key for the same thing, it is the same here. Plain Ctrl and a letter belongs to the
 * terminal on Linux and Windows, so there it is Ctrl+Shift, or Alt.
 */
export const SHORTCUTS: Shortcut[] = [
  ...group('Chats', [
    ['new-chat', 'New chat', 'Cmd+N', 'Ctrl+Shift+N'],
    ['next', 'Next agent that needs you, or new answer', 'Cmd+J', 'Ctrl+Shift+J'],
    ['chat', 'Chat 1 to 9 of the list', 'Cmd+1-9', 'Ctrl+1-9'],
    ['next-chat', 'Next chat', 'Alt+Cmd+Right', 'Ctrl+PageDown'],
    ['previous-chat', 'Previous chat', 'Alt+Cmd+Left', 'Ctrl+PageUp'],
    ['find', 'Find in this chat', 'Cmd+F', 'Ctrl+F', true],
    ['search', 'Search in all chats', 'Shift+Cmd+F', 'Ctrl+Shift+F'],
    ['stop', 'Stop the answer', 'Cmd+.', 'Ctrl+Shift+.'],
    ['end-chat', 'Mark the chat as ended', 'Shift+Cmd+Backspace', 'Ctrl+Shift+Backspace'],
    ['scope', 'Agents of this project, or of all', 'Shift+Cmd+L', 'Alt+L', true]
  ]),
  ...group('Message', [
    ['write', 'Go to the message', 'Cmd+Escape', 'Alt+M'],
    ['add', 'Add a file, picture, video or command', 'Shift+Cmd+A', 'Ctrl+Shift+A'],
    ['mention', 'Add the open file, or the selected lines', 'Cmd+L', 'Ctrl+Shift+L'],
    ['ask-explain', 'Ask Claude to explain the open file or lines', 'Alt+Cmd+E', 'Alt+E'],
    ['ask-fix', 'Ask Claude to fix them', 'Alt+Cmd+X', 'Alt+X'],
    ['ask-test', 'Ask Claude to test them', 'Alt+Cmd+T', 'Alt+T']
  ]),
  ...group('Model and answers', [
    ['model', 'Choose the model', 'Shift+Cmd+I', 'Ctrl+Shift+I'],
    ['effort', 'Choose the effort', 'Shift+Cmd+E', 'Alt+Shift+E'],
    ['effort-up', 'More effort', 'Alt+Cmd+Up', 'Alt+Up', true],
    ['effort-down', 'Less effort', 'Alt+Cmd+Down', 'Alt+Down', true],
    ['ultracode', 'Ultracode on or off', 'Alt+Cmd+U', 'Alt+U'],
    ['mode', 'Choose when Claude asks you', 'Shift+Cmd+M', 'Ctrl+Shift+M'],
    ['remote', 'Remote control on or off', 'Shift+Cmd+R', 'Alt+R'],
    ['context', 'See how full the context is', 'Alt+Cmd+C', 'Alt+C'],
    ['usage', 'See your usage and account', 'Shift+Cmd+U', 'Alt+Shift+U'],
    ['account', 'Choose the account for a new chat', 'Alt+Cmd+A', 'Alt+A'],
    ['spend', 'See what each chat used', 'Alt+Shift+Cmd+U', 'Alt+Shift+S'],
    ['tune-up', 'Tune up', 'Cmd+U', 'Ctrl+Shift+U'],
    ['detail', 'Final answers, short steps or everything', 'Shift+Cmd+O', 'Alt+O'],
    ['reasoning', 'Show or hide the reasoning', 'Alt+Cmd+R', 'Alt+Shift+R'],
    ['screen', 'Claude Code\'s own screen, and back', 'Shift+Cmd+Y', 'Ctrl+Shift+Y']
  ]),
  ...group('Files', [
    ['go-to-file', 'Go to a file', 'Cmd+P', 'Ctrl+Shift+P'],
    ['save', 'Save', 'Cmd+S', 'Ctrl+S'],
    ['close-file', 'Close the file', 'Cmd+W', 'Ctrl+Shift+W'],
    ['next-tab', 'Next tab', 'Ctrl+Tab', 'Ctrl+Tab'],
    ['previous-tab', 'Previous tab', 'Ctrl+Shift+Tab', 'Ctrl+Shift+Tab'],
    ['files', 'Show or hide the file panel', 'Cmd+E', 'Ctrl+Shift+E'],
    ['changes', 'Review the changes', 'Shift+Cmd+D', 'Ctrl+Shift+D'],
    ['large', 'Make the panel of an extension large, or small again', 'Alt+Shift+Cmd+E', 'Alt+Z'],
    ['diff', 'Show the changes in the open file', 'Shift+Cmd+C', 'Alt+D'],
    ['look', 'Formatted, or as text', 'Shift+Cmd+V', 'Alt+V'],
    ['place', 'Choose where files open', 'Alt+Cmd+P', 'Alt+P']
  ]),
  ...group('Web pages', [
    ['web-tab', 'Open a web page in a tab', 'Cmd+T', 'Alt+I'],
    ['web-address', 'Go to its address', 'Alt+Shift+Cmd+G', 'Alt+Shift+G'],
    ['web-back', 'Back', 'Cmd+[', 'Alt+Left', true],
    ['web-forward', 'Forward', 'Cmd+]', 'Alt+Right', true],
    ['web-reload', 'Load it again', 'Alt+Shift+Cmd+R', 'F5'],
    ['web-browser', 'Open it in your browser', 'Alt+Shift+Cmd+O', 'Alt+Shift+I']
  ]),
  ...group('Code', [
    ['format', 'Format the open file', 'Alt+Shift+Cmd+F', 'Alt+Shift+F'],
    ['next-problem', 'Go to the next problem in the file', 'F8', 'F8'],
    ['previous-problem', 'Go to the problem before', 'Shift+F8', 'Shift+F8'],
    ['quick-fix', 'See how the problem at the cursor can be fixed', 'Alt+Cmd+.', 'Alt+.'],
    ['fix-problems', 'Fix what can be fixed in the file', 'Alt+Shift+Cmd+X', 'Alt+Shift+X'],
    ['problems', 'List the problems in the file', 'Alt+Shift+Cmd+M', 'Alt+Shift+M'],
    ['blame', 'Show or hide who changed a line last', 'Alt+Cmd+G', 'Alt+G'],
    ['map', 'Show or hide the small map of the file', 'Alt+Cmd+O', 'Alt+Shift+O']
  ]),
  ...group('Project and terminal', [
    ['open-folder', 'Open a folder', 'Cmd+O', 'Ctrl+Shift+O'],
    ['run', 'Run the project', 'Cmd+R', 'Ctrl+Shift+R'],
    ['build', 'Build it', 'Cmd+B', 'Ctrl+Shift+B'],
    ['test', 'Test it', 'Shift+Cmd+T', 'Ctrl+Shift+T'],
    ['tasks', 'Everything it can run', 'Shift+Cmd+B', 'Alt+B'],
    ['stop-run', 'Stop what is running', 'Shift+Cmd+.', 'Alt+Shift+.'],
    ['terminal', 'Show or hide the terminal', 'Ctrl+`', 'Ctrl+`'],
    ['new-terminal', 'New terminal', 'Ctrl+Shift+`', 'Ctrl+Shift+`']
  ]),
  ...group('Git', [
    ['git-commit', 'Commit', 'Shift+Cmd+K', 'Alt+K', true],
    ['git-push', 'Push', 'Alt+Shift+Cmd+P', 'Alt+Shift+P'],
    ['git-pull', 'Pull', 'Alt+Shift+Cmd+L', 'Alt+Shift+L'],
    ['git-branch', 'Switch or create a branch', 'Alt+Shift+Cmd+B', 'Alt+Shift+B'],
    ['git-check', 'Check the remote', 'Alt+Shift+Cmd+C', 'Alt+Shift+C']
  ]),
  ...group('Window', [
    ['commands', 'Commands, files and settings', 'Cmd+K', 'Ctrl+Shift+K'],
    ['next-part', 'Go to the next part of the window', 'F6', 'F6'],
    ['previous-part', 'Go to the part before', 'Shift+F6', 'Shift+F6'],
    ['new-window', 'New window', 'Shift+Cmd+N', 'Alt+N'],
    ['close-window', 'Close the window', 'Shift+Cmd+W', 'Alt+W'],
    ['text-larger', 'Larger text', 'Alt+Cmd+=', 'Alt+='],
    ['text-smaller', 'Smaller text', 'Alt+Cmd+-', 'Alt+-'],
    ['theme', 'Light or dark', 'Alt+Cmd+L', 'Alt+Shift+T'],
    ['break', 'Take a break, or end it', 'Alt+Cmd+B', 'Alt+Shift+K'],
    ['settings', 'Settings', 'Cmd+,', 'Ctrl+Shift+,'],
    ['shortcuts', 'Shortcuts', 'Alt+Cmd+,', 'Alt+,'],
    ['extensions', 'Extensions', 'Shift+Cmd+X', 'Ctrl+Shift+X'],
    ['services', 'Connect a service, such as Gmail or Stripe', 'Alt+Cmd+S', 'Alt+S'],
    ['updates', 'Check for updates', 'Shift+Cmd+,', 'Alt+Shift+,'],
    ['setup', 'Setup guide', 'Alt+Cmd+/', 'Alt+/'],
    ['help', 'How Claudus works', 'Cmd+/', 'Ctrl+Shift+/', true]
  ])
]

/** These do not change, because every app has them, or because they only mean something in one place. */
export const FIXED: [what: string, mac: string, other: string][] = [
  ['Send the message', 'Enter', 'Enter'],
  ['New line in it', 'Shift+Enter', 'Shift+Enter'],
  ['Your earlier messages', 'Up', 'Up'],
  ['Load a web page again, from inside it', 'Cmd+R', 'Ctrl+R'],
  ['Take what Claude Code suggests', 'Tab', 'Tab'],
  ['Stop the answer, from the message', 'Escape', 'Escape'],
  ['Choose in an open menu, or answer a question', '1-9', '1-9'],
  ['Larger or smaller window', 'Cmd+Plus', 'Ctrl+Plus']
]

// ---- Which keys were pressed ----

const NAMES: Record<string, string> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', NumpadEnter: 'Enter', NumpadAdd: 'Plus', NumpadSubtract: '-',
  ...Object.fromEntries(['Tab', 'Enter', 'Escape', 'Space', 'Backspace', 'Delete', 'Home', 'End', 'PageUp', 'PageDown'].map((k) => [k, k]))
}
/** On a keyboard from the US, for when nothing better is known. */
const SIGNS: Record<string, string> = {
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`', Minus: '-', Equal: '='
}
export interface Press { key: string; code: string; ctrl: boolean; alt: boolean; shift: boolean; cmd: boolean }
const plain = (c: string | undefined): c is string => !!c && /^[!-~]$/.test(c)

/**
 * The shortcuts that this press can mean, the best one first. layout: what is written on each key of this keyboard. With it,
 * a letter is the one on the key, also on a French keyboard or while Russian is typed.
 */
export function chordsOf(p: Press, layout?: { get(code: string): string | undefined }): string[] {
  if (/^(Control|Alt|AltGraph|Shift|Meta|OS|CapsLock|Fn|Unidentified)$/.test(p.key)) return []
  const write = (key: string, alt = p.alt, shift = p.shift): string =>
    [p.ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', p.cmd && 'Cmd', key === '+' ? 'Plus' : key.toUpperCase().length === 1 ? key.toUpperCase() : key].filter(Boolean).join('+')
  const named = NAMES[p.code] ?? (/^F\d{1,2}$/.test(p.code) ? p.code : undefined) ?? /^Numpad(\d)$/.exec(p.code)?.[1]
  if (named) return [write(named)]
  // With Alt or Shift, the key says what it types and not what is written on it.
  const typed = plain(p.key) && !p.alt && (!p.shift || /[a-z]/i.test(p.key)) ? p.key : undefined
  const known = layout?.get(p.code)
  // On a French keyboard these keys type a digit only with Shift. As a shortcut they are the digit.
  const base = /^Digit(\d)$/.exec(p.code)?.[1] ?? (plain(known) ? known : undefined) ?? typed ?? /^Key([A-Z])$/.exec(p.code)?.[1] ?? SIGNS[p.code] ?? (plain(p.key) ? p.key : '')
  if (!base) return []
  const all = [write(base)]
  // Where "/" needs Shift, Cmd+/ is typed with Shift too. Alt can be a part of the shortcut, or what makes the sign.
  if ((p.shift || p.alt) && plain(p.key) && /[^a-z\d]/i.test(p.key) && p.key !== base) {
    if (p.shift) all.push(write(p.key, p.alt, false))
    if (p.alt) all.push(write(p.key, false, false))
  }
  return all
}

const KEY = /^(?:[A-Z\d]|1-9|F\d{1,2}|Plus|[!-*,\-./:-@[-`{-~]|Up|Down|Left|Right|Tab|Enter|Escape|Space|Backspace|Delete|Home|End|PageUp|PageDown)$/
const split = (chord: string): [mods: string, key: string] => {
  const m = /^((?:(?:Ctrl|Alt|Shift|Cmd)\+)*)(.+)$/.exec(chord)
  return m ? [m[1], m[2]] : ['', '']
}
export const isChord = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length > 40) return false
  const [mods, key] = split(v)
  return /^(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(?:Cmd\+)?$/.test(mods) && KEY.test(key)
}

// ---- As people know them ----

const SYMBOLS: Record<string, string> = { Up: '↑', Down: '↓', Left: '←', Right: '→', Enter: '↩', Backspace: '⌫', Delete: '⌦', Escape: 'Esc', Plus: '+', PageUp: 'Page Up', PageDown: 'Page Down', '1-9': '1–9' }
const WORDS: Record<string, string> = { ...SYMBOLS, Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete' }
export function chordText(chord: string, mac: boolean): string {
  const [mods, key] = split(chord)
  if (!mac) return mods + (WORDS[key] ?? key)
  return mods.replace(/Ctrl\+/, '⌃').replace(/Alt\+/, '⌥').replace(/Shift\+/, '⇧').replace(/Cmd\+/, '⌘') + (SYMBOLS[key] ?? key)
}
/** For a menu of the system, which does not know every key. */
export const accelerator = (chord: string | undefined): string | undefined => (chord && !chord.endsWith('1-9') ? chord : undefined)

// ---- Which action has which keys ----

/** What each action has now. What someone chose comes first, so a new default never takes keys away from it. */
export function assigned(all: readonly Shortcut[], own: Readonly<Record<string, string>>, mac: boolean): Map<string, string> {
  const out = new Map<string, string>()
  const taken: string[] = []
  const give = (id: string, chord: string): void => {
    if (!chord || taken.some((t) => clash(t, chord))) return
    taken.push(chord)
    out.set(id, chord)
  }
  for (const s of all) if (Object.hasOwn(own, s.id)) give(s.id, own[s.id])
  for (const s of all) if (!Object.hasOwn(own, s.id)) give(s.id, s.keys[mac ? 0 : 1])
  return out
}
/** Both would answer to the same keys. */
export const clash = (a: string, b: string): boolean => {
  if (a === b) return true
  const [[am, ak], [bm, bk]] = [split(a), split(b)]
  return am === bm && ((ak === '1-9' && /^[1-9]$/.test(bk)) || (bk === '1-9' && /^[1-9]$/.test(ak)))
}
/** The action of these keys. n: the digit, for one that has all of them. */
export function find(keys: ReadonlyMap<string, string>, pressed: readonly string[]): { id: string; chord: string; n: number } | undefined {
  for (const chord of pressed) {
    for (const [id, has] of keys) if (clash(has, chord)) return { id, chord, n: has.endsWith('1-9') ? Number(chord.at(-1)) : 0 }
  }
  return undefined
}

const every = (what: string, chords: string): [string, string][] => chords.split(' ').map((c) => [c, what])
const RESERVED: [mac: Map<string, string>, other: Map<string, string>] = [
  new Map([
    ...every('copying, pasting and undoing', 'Cmd+C Cmd+V Cmd+X Cmd+A Cmd+Z Shift+Cmd+Z'),
    ...every('macOS', 'Cmd+Q Cmd+H Alt+Cmd+H Cmd+M Cmd+Tab Shift+Cmd+Tab Cmd+Space Cmd+` Shift+Cmd+Q Shift+Cmd+3 Shift+Cmd+4 Shift+Cmd+5 Ctrl+Cmd+F Ctrl+Cmd+Q Alt+Cmd+D Alt+Cmd+Escape Ctrl+Up Ctrl+Down Ctrl+Left Ctrl+Right'),
    ...every('the size of the window', 'Cmd+Plus Shift+Cmd+= Cmd+= Cmd+- Cmd+0'),
    ...every('moving in a text', 'Cmd+Up Cmd+Down Cmd+Left Cmd+Right Shift+Cmd+Up Shift+Cmd+Down Shift+Cmd+Left Shift+Cmd+Right Cmd+Backspace'),
    ...every('sending', 'Cmd+Enter Ctrl+Enter'),
    ...every('stopping a program in the terminal', 'Ctrl+C')
  ]),
  new Map([
    ...every('copying, pasting and undoing', 'Ctrl+C Ctrl+V Ctrl+X Ctrl+A Ctrl+Z Ctrl+Y Ctrl+Shift+Z Ctrl+Shift+C Ctrl+Shift+V'),
    ...every('your computer', 'Alt+F4 Alt+Tab Alt+Shift+Tab Alt+Space Alt+Escape Ctrl+Escape Ctrl+Shift+Escape Ctrl+Alt+Delete F11'),
    ...every('the size of the window', 'Ctrl+Plus Ctrl+Shift+= Ctrl+= Ctrl+- Ctrl+0'),
    ...every('moving in a text', 'Ctrl+Left Ctrl+Right Ctrl+Up Ctrl+Down Ctrl+Shift+Left Ctrl+Shift+Right Ctrl+Home Ctrl+End Ctrl+Backspace'),
    ...every('sending', 'Ctrl+Enter')
  ])
]
/** Why these keys can't be a shortcut, or nothing when they can. */
export function refused(chord: string, mac: boolean): string {
  const [mods, key] = split(chord)
  const says = chordText(chord, mac)
  const f = /^F\d/.test(key)
  if (!f && !/Ctrl|Alt|Cmd/.test(mods)) return `${says} alone is for typing. Hold ${mac ? '⌘, ⌃ or ⌥' : 'Ctrl or Alt'} with it.`
  if (!mac && mods.includes('Cmd')) return 'Shortcuts with this key belong to your computer.'
  if (mac && !f && /^Alt\+(Shift\+)?$/.test(mods)) return `${says} types a special character. Add ⌘ or ⌃.`
  const digits = key === '1-9' ? [...'123456789'].map((d) => mods + d) : [chord]
  const what = digits.map((c) => RESERVED[mac ? 0 : 1].get(c)).find(Boolean)
  return what ? `${says} is for ${what}.` : ''
}

/**
 * These work from inside a web page too. The page keeps the keys of all others, which can mean something else there, such as
 * bold text. What it does not use goes to the menu.
 */
export const IN_PAGES = new Set([
  'web-tab', 'web-address', 'web-back', 'web-forward', 'web-reload', 'web-browser', 'close-file', 'next-tab', 'previous-tab', 'next-part', 'previous-part', 'write', 'mention',
  'commands', 'go-to-file', 'find', 'search', 'next', 'chat', 'new-chat', 'next-chat', 'previous-chat', 'stop', 'terminal', 'files', 'settings', 'new-window', 'close-window'
])

/** What a terminal needs itself on Linux and Windows. */
export const forTerminal = (chord: string, mac: boolean): boolean => !mac && /^(?:Alt\+|Ctrl\+[A-Z]$)/.test(chord)

/** What someone chose. The file can be edited by hand. */
export function cleanKeys(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  return Object.fromEntries(Object.entries(v).filter(([id, chord]) => id.length <= 200 && id !== '__proto__' && (chord === '' || isChord(chord))).slice(0, 500)) as Record<string, string>
}
