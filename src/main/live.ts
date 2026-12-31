import { buildChat, type Before, type Chat } from '../shared/chat'
import { doingIn, outcomeOf, slim, type Doing, type Outcome } from '../shared/doing'
import { isAsking, keyOf } from '../shared/sessions'
import type { Session } from '../shared/types'
import { reader, type Line } from './lines'
import { locate } from './transcript'

/** The conversations of the agents at work, as far as the list needs them. */
interface Reading {
  read?: ReturnType<typeof reader>
  /** Looking for a file that isn't there goes through every project, so not each time. */
  next: number
  entries: Line[]
  past?: Before
  chat?: Chat
}
const readings = new Map<string, Reading>()

async function chatOf(s: Session): Promise<Chat | undefined> {
  if (!s.sessionId || !/^[0-9a-z-]{8,64}$/i.test(s.sessionId)) return undefined
  const key = `${keyOf(s)} ${s.sessionId}`
  let r = readings.get(key)
  if (!r) readings.set(key, (r = { next: 0, entries: [] }))
  if (!r.read) {
    if (Date.now() < r.next) return undefined
    const file = await locate(s.sessionId, s.cwd)
    r.next = Date.now() + 3000
    if (!file) return undefined
    r.read = reader(file)
  }
  try {
    const more = await r.read()
    if (more) {
      if (more.anew) { r.entries = []; r.past = undefined }
      if (more.earlier) {
        r.entries = more.lines.map(slim).concat(r.entries)
        r.past = more.earlier.past
      } else for (const e of more.lines) r.entries.push(slim(e))
      r.chat = buildChat(r.entries, false, r.past)
    }
  } catch {
    // The file moved or is gone. The next look finds out.
    readings.delete(key)
  }
  return r.chat
}

/** What this agent does, or what it waits for. Nothing for one that is at rest. */
export async function doing(s: Session, waits: boolean): Promise<Doing | undefined> {
  // Another screen of Claude Code is open. That has nothing to do with its last step.
  if (waits && /dialog/i.test(s.waitingFor ?? '')) return undefined
  const chat = await chatOf(s)
  if (!chat) return undefined
  // With a question to answer, what is asked counts. Its text may be one that was answered already.
  return doingIn(isAsking(s) && /permission|plan/i.test(s.waitingFor ?? '') ? { ...chat, ask: undefined } : chat, waits)
}

export async function outcome(s: Session): Promise<Outcome> {
  let chat = await chatOf(s).catch(() => undefined)
  // Claude Code says that it is done about half a second before the answer is in the file.
  for (let i = 0; i < 8 && chat && ['tool', 'thought', 'user'].includes(chat.items.at(-1)?.kind ?? ''); i++) {
    await new Promise((r) => setTimeout(r, 250))
    chat = await chatOf(s).catch(() => chat)
  }
  return chat ? outcomeOf(chat) : { text: '', how: 'answered' }
}

/** Lets go of what was read for agents that have no process any more. */
export function keepOnly(sessions: readonly Session[]): void {
  const alive = new Set(sessions.filter((s) => s.status).map((s) => `${keyOf(s)} ${s.sessionId}`))
  for (const key of readings.keys()) if (!alive.has(key)) readings.delete(key)
}
