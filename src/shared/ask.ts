/**
 * Reads what Claude Code asks from its screen: a question with numbered answers at the bottom. Only the screen says
 * what a key would do right now, so an answer is never typed without looking at it first. What this does not
 * understand stays undefined, and then the person answers on that screen.
 */
import type { Question } from './chat'

export interface Choice {
  n: number
  label: string
  /** The lines under it: what it means, or the rest of a long label. */
  more: string[]
  /** Ticked. Only set in a list where several can be chosen. */
  on?: boolean
  /** The cursor is on it. */
  here: boolean
}
export interface Ask {
  /** "Bash command", "Ask · Colour". Empty when it does not fit on the screen. */
  title: string
  about: string[]
  question: string
  choices: Choice[]
  /** The cursor is on the line below the answers, which goes on. */
  onward: boolean
  /** What Claude wrote right before it. */
  before: string
}

const RULE = /^\s*[─━▔═]{12,}/
const THIN = /^\s*[╌┄]{12,}\s*$/
const CHOICE = /^\s*([❯>↑↓])?\s*(\d{1,2})\.\s+(?:\[\s*([ ✔✓√xX])\s*\]\s+)?(\S.*)$/
const ONWARD = /^\s*([❯>])?\s*(?:Next|Submit)\s*$/
/** The last lines say which keys work. */
const KEYS = /↑\/↓ to |\b(?:tab|enter|esc|space) to |\bctrl\+\w(?: \w)? to /

export function readAsk(screen: string): Ask | undefined {
  const lines = screen.split('\n').map((l) => l.trimEnd())
  const isRule = (l: string): boolean => RULE.test(l)
  const end = lines.findLastIndex((l) => KEYS.test(l))
  if (end < 0) return undefined
  const foot = lines.slice(end).filter((l) => l.trim() && !isRule(l)).map((l) => l.trim())
  // Under its normal prompt, Claude Code writes the mode and nothing about Esc.
  // A narrow window breaks them anywhere, also inside a word. The name of the session comes last.
  if (foot.length > 5 || !/esc(?:tocancel|toclose|toexit|togoback)(?!.*[❯⏸⏵])/i.test(flat(foot.join('')))) return undefined

  const first = lines.findLastIndex((l, i) => i < end && CHOICE.exec(l)?.[2] === '1')
  if (first < 0) return undefined
  const choices: Choice[] = []
  let onward = false
  let open = false
  for (const l of lines.slice(first, end)) {
    const m = CHOICE.exec(l)
    if (m && Number(m[2]) === choices.length + 1) {
      choices.push({ n: Number(m[2]), label: m[4], more: [], here: m[1] === '❯' || m[1] === '>', ...(m[3] ? { on: m[3] !== ' ' } : {}) })
      open = true
    } else if (ONWARD.test(l)) {
      onward = !!ONWARD.exec(l)![1]
      open = false
    } else if (!l.trim()) open = false
    else if (open && !/^\s*\+\d+ more\b/.test(l)) choices.at(-1)!.more.push(l.trim())
  }
  if (choices.length < 2) return undefined

  let at = first - 1
  while (at >= 0 && !lines[at].trim()) at--
  const question: string[] = []
  // A question of several lines has a bar in front of each, also of the empty ones.
  for (; at >= 0 && lines[at].trim() && !isRule(lines[at]) && !THIN.test(lines[at]); at--) question.unshift(lines[at].trim().replace(/^│\s*/, ''))
  /** What stands between here and the line above it. */
  const above = (from: number): { rule: number; body: string[] } => {
    const rule = lines.findLastIndex((l, i) => i <= from && isRule(l))
    return { rule, body: lines.slice(rule + 1, from + 1).filter((l) => l.trim() && !THIN.test(l)) }
  }
  let part = above(at)
  // A plan has a line of its own between the text and the question.
  if (part.rule > 0 && !part.body.length) part = above(part.rule - 1)
  // Without that line the top is cut off, so there is no title. What can be seen is still better than nothing.
  const [title = '', ...body] = part.rule < 0 ? ['', ...part.body] : part.body
  // The page after several questions shows all answers once more, and asks nothing.
  const review = /^Submit answers\b/.test(choices[0].label)
  if (review) body.push(...question.splice(0))
  const indent = Math.min(...body.map((l) => l.search(/\S/)))
  return { title: title.trim(), about: body.map((l) => l.slice(indent).replace(/^│ ?/, '')), question: question.filter(Boolean).join(' '), choices, onward, before: part.rule < 0 ? '' : lastWords(lines.slice(0, part.rule)) }
}

/** The last thing Claude wrote on the screen, when nobody said anything after it. Its steps are left out. */
function lastWords(lines: string[]): string {
  for (let to = lines.length, skipped = 0; skipped < 3; skipped++) {
    const from = lines.findLastIndex((l, i) => i < to && /^[⏺●❯>] /.test(l))
    if (from < 0 || /^[❯>]/.test(lines[from])) return ''
    const end = lines.findIndex((l, i) => i > from && (i >= to || /^\S/.test(l)))
    const part = lines.slice(from, end < 0 ? to : end)
    to = from
    if (part.some((l) => /^\s*⎿/.test(l))) continue
    // The screen breaks long lines. A list, or a line that is further in, starts a new one.
    return part.map((l) => l.slice(2)).join('\n').trim().replace(/([^\n])\n(?![\n\s]|[-•*] |\d+\. )/g, '$1 ')
  }
  return ''
}

/** A question of Claude's own, and not one of Claude Code about a step. */
export const isQuestion = (a: Ask): boolean => /^Ask\b/.test(a.title) || a.choices.some((c) => c.on !== undefined)
export const isReview = (a: Ask): boolean => /^Submit answers\b/.test(a.choices[0].label)
export const isPlan = (a: Ask): boolean => /^Ready to code/.test(a.title) || a.choices.some((c) => /^Tell Claude what to change\b/.test(c.label))
/** The same question as the conversation would have it. The last answer is the line for an own one. */
export const questionOf = (a: Ask): Question => ({
  question: a.question, header: /^Ask · (.+)$/.exec(a.title)?.[1] ?? '', multi: a.choices.some((c) => c.on !== undefined),
  options: a.choices.slice(0, -1).map((c) => ({ label: c.label.replace(/ ✔$/, ''), about: c.more.join(' ') }))
})
/** Only letters and digits, to find a text again that is written with other marks. */
export const letters = (s: string): string => s.replace(/[^\p{L}\p{N}]/gu, '')

/** Without spaces, because the screen breaks long lines. */
export const flat = (s: string): string => s.replace(/\s+/g, '')
export const sameText = (a: string, b: string): boolean => flat(a) === flat(b)

/** The line of a list where an own answer is typed. */
export const isOwn = (label: string): boolean => /^(?:Type something else|Tell Claude what to change)\b/.test(label)
/** "Yes, and use auto mode (shift+tab)" without the key, which means nothing on a button. */
export const labelOf = (c: Choice): string => [c.label, ...c.more.filter((l) => !/^shift\+tab to /.test(l))].join(' ').replace(/\s*\((?:shift\+tab|tab|esc)\)\s*$/, '')

const RECOMMENDED = /\s*[([](?:recommended|recommandée?|empfohlen|recomendad[oa]|consigliat[oa]|aanbevolen)[)\]]\s*$/i
export const isRecommended = (label: string): boolean => RECOMMENDED.test(label)
export const withoutTag = (label: string): string => label.replace(RECOMMENDED, '')
