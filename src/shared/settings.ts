import { EVERY } from './breaks'
import { BROWSERS, type BrowserChoice } from './browsers'
import { isModel } from './models'
import { cleanKeys } from './shortcuts'
import { isLanguage, SPEECH_MODELS, type SpeechModelId, type SpeechUse } from './speech'
import { EFFORTS, PERMISSION_MODES } from './types'

/** final: only the answer. steps: also what Claude did, in short groups. all: every step by itself. */
export type Detail = 'final' | 'steps' | 'all'

/**
 * Where a file opens. tab: in the chat's window, which shows one of them at a time. beside: in a window of its own next
 * to the chat. split: both in one window, the file on top. over: like tab, and it also covers the list of agents.
 */
export type Place = 'tab' | 'beside' | 'split' | 'over'
export const PLACES: { key: Place; name: string; about: string }[] = [
  { key: 'tab', name: 'Tab', about: 'In the same window as the chat. Tabs switch between them.' },
  { key: 'split', name: 'Split', about: 'In the same window, with the file on top and the chat under it.' },
  { key: 'beside', name: 'Side by side', about: 'Next to the chat, each in a window of its own.' },
  { key: 'over', name: 'Large', about: 'Over the chat and the list of agents. The Chat tab brings them back.' }
]

/** formatted: with headings, tables and pictures. text: as it is written. */
export type Markdown = 'formatted' | 'text'

/** Where a folder opens when this window has a project already. */
export const OPEN_IN = { ask: 'Ask each time', here: 'In this window', new: 'In a new window' }
export type OpenIn = keyof typeof OPEN_IN

export interface Settings {
  /** 'system', 'dark', 'light', 'project' and 'project-light' for the one that fits each project, or the key of a theme from an extension. */
  theme: string
  /** Text size of code, conversations and terminals. */
  codeSize: number
  /** Show a system notification when an agent needs an answer. */
  notify: boolean
  /** The same when one has finished after a while, or failed. */
  finished: boolean
  /** Minutes of work until a break is suggested. 0: never. */
  breaks: number
  /** Window color of the last theme, so the next start doesn't flash another one. */
  background: string
  files: Place
  /** How a Markdown file opens: the way the last one was looked at. */
  markdown: Markdown
  openIn: OpenIn
  /** New windows list only the agents of their project. */
  only: boolean
  /** Opens links. Empty means the one this computer uses. */
  browser: BrowserChoice
  detail: Detail
  /** Claude's reasoning, as far as Claude Code gives a summary of it. */
  reasoning: boolean
  /** Edits are open in the chat. */
  edits: boolean
  /** Output of commands is open in the chat. */
  output: boolean
  tasks: boolean
  times: boolean
  /** Keep the newest message in view. */
  follow: boolean
  /** Otherwise Enter makes a new line, and Enter with Cmd or Ctrl sends. */
  enterSends: boolean
  /** What a new chat starts with. Empty means whatever Claude Code is set to. */
  model: string
  effort: string
  permissionMode: string
  /** New chats start with Claude Code's Remote Control on. */
  remote: boolean
  /** New chats are told to ask with answers to choose from. */
  choices: boolean
  /** What is said in a video goes to Claude as text. */
  speech: SpeechUse
  /** Spoken in the person's videos. Empty means that Whisper finds out. */
  languages: string[]
  /** Empty means the one that suits the languages. */
  speechModel: SpeechModelId | ''
  /** A file is formatted before it is saved, if the project has a tool for that. */
  formatOnSave: boolean
  /** What the tools of the project find is shown in the file, and in the list of changes. */
  problems: boolean
  /** Each pair of brackets has its own color. */
  brackets: boolean
  /** The function and the block on screen stay in view at the top. */
  sticky: boolean
  /** The whole file, small, at its right. */
  map: boolean
  /** TODO and FIXME stand out. */
  todos: boolean
  /** Who changed the line with the cursor last. */
  blame: boolean
  /** Before a big task, new chats ask whether subagents should share the work. */
  subagents: boolean
  /** Ask GitHub now and then whether there is a newer version. */
  updates: boolean
  /** Shortcuts the person changed, by action. Empty means that it has none. */
  keys: Record<string, string>
  /** The setup guide was finished or skipped. */
  guided: boolean
}

export const CODE_SIZES = { min: 10, max: 20 }
export const DEFAULTS: Settings = {
  theme: 'dark', codeSize: 13, notify: true, finished: true, breaks: 0, background: '#0c0d0f', files: 'tab', markdown: 'formatted', openIn: 'ask', only: false, browser: '',
  detail: 'steps', reasoning: false, edits: false, output: false, tasks: true, times: false, follow: true, enterSends: true,
  model: '', effort: '', permissionMode: '', remote: true, speech: 'ask', languages: [], speechModel: '', choices: true, subagents: true, updates: true,
  formatOnSave: false, problems: true, brackets: true, sticky: true, map: false, todos: true, blame: true, keys: {}, guided: false
}

/** The file can be edited by hand, so anything unusable falls back to the default. */
export function cleanSettings(value: unknown): Settings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof Settings, unknown>>
  type Switch = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]
  const yes = (k: Switch): boolean => (typeof v[k] === 'boolean' ? v[k] : DEFAULTS[k])
  const one = <T extends string>(x: unknown, list: readonly T[], other: T): T => (list.includes(x as T) ? (x as T) : other)
  return {
    theme: typeof v.theme === 'string' && v.theme.length < 200 ? v.theme : DEFAULTS.theme,
    codeSize: typeof v.codeSize === 'number' && Number.isFinite(v.codeSize)
      ? Math.round(Math.min(CODE_SIZES.max, Math.max(CODE_SIZES.min, v.codeSize)))
      : DEFAULTS.codeSize,
    background: typeof v.background === 'string' && /^#[0-9a-f]{6}$/i.test(v.background) ? v.background : DEFAULTS.background,
    files: one(v.files, PLACES.map((p) => p.key), DEFAULTS.files),
    markdown: one(v.markdown, ['formatted', 'text'], DEFAULTS.markdown),
    openIn: one(v.openIn, Object.keys(OPEN_IN) as OpenIn[], DEFAULTS.openIn),
    browser: one(v.browser, ['', 'claudus', ...BROWSERS.map((b) => b.id)], ''),
    speech: one(v.speech, ['ask', 'on', 'off'], DEFAULTS.speech),
    languages: Array.isArray(v.languages) ? [...new Set(v.languages.filter(isLanguage))].slice(0, 8) : [],
    speechModel: one(v.speechModel, SPEECH_MODELS.map((m) => m.id), ''),
    keys: cleanKeys(v.keys),
    detail: one(v.detail, ['final', 'steps', 'all'], DEFAULTS.detail),
    // Who wants no notifications gets no new kind of them.
    finished: typeof v.finished === 'boolean' ? v.finished : yes('notify'),
    breaks: EVERY.includes(v.breaks as number) ? (v.breaks as number) : DEFAULTS.breaks,
    only: yes('only'), notify: yes('notify'), reasoning: yes('reasoning'), edits: yes('edits'), output: yes('output'), tasks: yes('tasks'), times: yes('times'),
    follow: yes('follow'), enterSends: yes('enterSends'), remote: yes('remote'), choices: yes('choices'), subagents: yes('subagents'), updates: yes('updates'), guided: yes('guided'),
    formatOnSave: yes('formatOnSave'), problems: yes('problems'), brackets: yes('brackets'), sticky: yes('sticky'), map: yes('map'), todos: yes('todos'), blame: yes('blame'),
    model: isModel(v.model) ? v.model : '', effort: one(v.effort, EFFORTS, ''), permissionMode: one(v.permissionMode, PERMISSION_MODES, '')
  }
}
