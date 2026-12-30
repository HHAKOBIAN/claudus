import { ref } from 'vue'
import { fold, marks, wordsIn, type Results } from '../../shared/archive'
import { keyOf } from '../../shared/sessions'
import { openPast, select, state, toast } from './store'

export type Part = Results | { read: number; of: number }
let n = 0
const waiting = new Map<number, (part: Part) => void>()
window.api.onArchive((id, part) => waiting.get(id)?.(part))
/** Asks the thread that reads the conversations. part: what it has so far. */
export async function ask<T>(question: (n: number) => Promise<T>, part: (p: Part) => void): Promise<T> {
  const id = ++n
  waiting.set(id, part)
  try {
    return await question(id)
  } finally {
    waiting.delete(id)
  }
}

/** The message that the chat on screen should show, once it is there. */
export const goal = ref<{ sessionId: string; id: string; query: string } | null>(null)

/** Opens a chat that was found, at this message. */
export async function openFound(sessionId: string, id = '', query = ''): Promise<boolean> {
  const s = state.sessions.find((x) => x.sessionId === sessionId)
  if (s) select(keyOf(s))
  else {
    const c = await window.api.findChat(sessionId).catch(() => null)
    if (!c) {
      toast('The folder of this chat is gone, so it can only be read in the search.')
      return false
    }
    openPast(c)
  }
  goal.value = id ? { sessionId, id, query } : null
  state.overlay = null
  return true
}

/** Marks the words in what is on screen, without changing it. name: of the marks, for the style. */
export function highlight(name: string, el: HTMLElement | null | undefined, query: string): void {
  CSS.highlights.delete(name)
  const words = wordsIn(query)
  if (!el || !words.length) return
  const found = new Highlight()
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let t = texts.nextNode(); t; t = texts.nextNode()) {
    for (const [from, to] of marks(fold((t as Text).data), words)) {
      const r = new Range()
      r.setStart(t, from)
      r.setEnd(t, to)
      found.add(r)
    }
  }
  if (found.size) CSS.highlights.set(name, found)
}

/**
 * Scrolls the list to this message, or to the first marks in it, because it can be longer than the list is high.
 * scrollIntoView would also move the parts of the window around it.
 */
export function scrollTo(list: HTMLElement, message: HTMLElement, name: string): void {
  const first = [...(CSS.highlights.get(name) ?? [])].find((r) => message.contains(r.startContainer)) as Range | undefined
  const room = list.getBoundingClientRect()
  list.scrollTop += (first ?? message).getBoundingClientRect().top - room.top - Math.min(110, room.height / 3)
}

/** "14:05", "Yesterday", "3 Dec", and with the year when it is another one. */
export function day(at: number): string {
  if (!at) return ''
  const d = new Date(at)
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000)
  if (days <= 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return days === 1 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
}
