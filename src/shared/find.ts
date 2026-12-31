/** Finds text in the chat on screen, as it reads there and not as it is written in the file. */
import { fold } from './archive'
import type { ChatItem } from './chat'

/** Without capitals and accents, and with every kind of space as one. As long as before. */
export const flat = (text: string): string => fold(text).replace(/\s/g, ' ')
export const needleOf = (query: string): string => flat(query.normalize('NFC')).replace(/ +/g, ' ').trim()

/** Markdown without its marks. Where a link leads is not on screen either. */
const drawn = (text: string): string => text
  .replace(/^\s*(?:```|~~~).*$/gm, '')
  .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
  .replace(/\*\*|__|~~|`/g, '')

/** What an item says at once, and what it says when it is opened. */
export function textsOf(i: ChatItem): [said: string, inside: string] {
  if (i.kind === 'user') return [[i.text, ...(i.clips ?? []).map((c) => c.name)].join('\n'), '']
  if (i.kind === 'claude') return [drawn(i.text), '']
  // The card about the context shows numbers, and not this text.
  if (i.kind === 'note') return [i.context ? '' : i.text, '']
  if (i.kind === 'thought') return [i.text, '']
  const { verb, target, detail, diff, result } = i.tool
  return [`${verb} ${target}`, [detail, diff?.join('\n'), result].filter(Boolean).join('\n')]
}

export function timesIn(text: string, needle: string): number {
  if (!needle) return 0
  const all = flat(text)
  let n = 0
  for (let at = all.indexOf(needle); at >= 0; at = all.indexOf(needle, at + needle.length)) n++
  return n
}

/** One place where it is. n: which one of this item. inside: only seen once the step is opened. */
export interface Match { id: string; n: number; inside: boolean }
/** The newest first, because a chat is read from its end. */
export function matchesIn(items: readonly ChatItem[], query: string): Match[] {
  const needle = needleOf(query)
  if (!needle) return []
  return items.flatMap((i) => {
    const [said, inside] = textsOf(i)
    const first = timesIn(said, needle)
    return Array.from({ length: first + timesIn(inside, needle) }, (_, n): Match => ({ id: i.id, n, inside: n >= first }))
  }).reverse()
}
