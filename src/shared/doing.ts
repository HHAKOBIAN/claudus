/** What an agent does right now, and how its last turn ended: a few words for the list and for a notification. */
import type { Chat, ChatItem, ToolUse } from './chat'

export interface Doing {
  text: string
  /** What Claude has counted of it, such as 5 of 8. */
  done?: number
  total?: number
  /** The last message to one of its subagents in this turn. id tells two of them apart. */
  told?: { to: string; id: string }
}
/** How a turn ended. stopped: by the person. failed: Claude Code could not go on. */
export interface Outcome { text: string; how: 'answered' | 'failed' | 'stopped' }

const short = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 200)

/** What a line of Markdown says, without its marks. */
export const bare = (line: string): string => short(line
  .replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/(\*\*|__|~~|`+)/g, '')
  .replace(/(^|[\s(])[*_](\S(?:[^*_]*\S)?)[*_](?=$|[\s.,;:!?)])/g, '$1$2'))
/** The first line that says something. Rules, tables and code say nothing by themselves. */
function firstLine(text: string): string {
  let code = false
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { code = !code; continue }
    const said = code || /^\s*(\||[-*_=\s]+$)/.test(line) ? '' : bare(line)
    if (said) return said
  }
  return ''
}

const ORDER: Record<string, string> = { Edited: 'Edit', Wrote: 'Write', 'Searched for': 'Search for', 'Searched the web for': 'Search the web for', Opened: 'Open', 'Used skill': 'Use skill', Used: 'Use', Subagent: 'Subagent:', 'Made page': 'Make page', 'Updated page': 'Update page', 'Sent you': 'Send you' }
/** "Edited price.ts". A command says what it is for, and one that waits for a yes shows what it would do. */
function step(t: ToolUse, waits: boolean): string {
  if (t.verb === 'Command') return short(waits ? `Run: ${(t.detail ?? t.target).trim().split('\n')[0]}` : t.target)
  return short(`${waits || t.state === 'running' ? ORDER[t.verb] ?? t.verb : t.verb} ${t.target}`)
}

/** The step that waits for the person's yes. When several run side by side, nobody can tell which one it is. */
export function waitingStep(items: readonly ChatItem[]): ToolUse | undefined {
  const open = items.flatMap((i) => (i.kind === 'tool' && i.tool.state === 'running' ? [i.tool] : []))
  return open.length === 1 ? open[0] : undefined
}

/** waits: Claude has stopped to ask the person something. */
export function doingIn({ items, todos, ask }: Pick<Chat, 'items' | 'todos' | 'ask'>, waits: boolean): Doing | undefined {
  const from = items.findLastIndex((i) => i.kind === 'user' && !i.answer)
  const now = items.slice(from + 1)
  if (waits) {
    if (ask) return { text: short(ask.questions[0].question) }
    const open = waitingStep(now)
    if (open) return { text: step(open, true) }
    // It ended its turn with a question in its text.
    const said = now.at(-1)
    const line = said?.kind === 'claude' ? said.text.trim().split('\n').findLast((l) => /\?\W*$/.test(l)) : undefined
    return line ? { text: bare(line) } : undefined
  }
  const sent = now.findLast((i) => i.kind === 'tool' && i.tool.to)
  const told = sent?.kind === 'tool' ? { told: { to: sent.tool.to!, id: sent.id } } : {}
  const task = todos.find((t) => t.state === 'in_progress')
  if (task) return { text: short(task.text), ...(task.steps ? { done: task.steps.done, total: task.steps.total } : {}), ...told }
  const last = now.findLast((i) => i.kind === 'tool')
  return last?.kind === 'tool' ? { text: step(last.tool, false), ...told } : undefined
}

/** What there is to say about the turn that is over. */
export function outcomeOf({ items }: Pick<Chat, 'items'>): Outcome {
  const last = items.findLast((i) => i.kind !== 'tool' && i.kind !== 'thought')
  if (last?.kind === 'note' && last.stopped) return { text: '', how: 'stopped' }
  if (last?.kind === 'note' && last.bad) return { text: firstLine(last.text), how: 'failed' }
  return { text: last?.kind === 'claude' ? firstLine(last.text) : '', how: 'answered' }
}

/** Only what is needed to say all this. Conversations are long, and those of several agents are kept at once. */
export function slim(e: Record<string, unknown>): Record<string, unknown> {
  const cut = (v: unknown, max = 600): unknown => (typeof v === 'string' && v.length > max ? v.slice(0, max) : v)
  const link = { type: e.type, uuid: e.uuid, parentUuid: e.parentUuid, logicalParentUuid: e.logicalParentUuid, isSidechain: e.isSidechain }
  if (e.type === 'attachment') return (e.attachment as { type?: unknown } | undefined)?.type === 'queued_command' ? { ...link, attachment: e.attachment } : link
  if (e.type !== 'user' && e.type !== 'assistant') return link
  const m = (e.message ?? {}) as Record<string, unknown>
  const content = Array.isArray(m.content) ? (m.content as Record<string, unknown>[]).map((b) => {
    if (b?.type === 'text') return { type: 'text', text: cut(b.text, 20000) }
    if (b?.type === 'tool_result') return { type: b.type, tool_use_id: b.tool_use_id, is_error: b.is_error, content: Array.isArray(b.content) ? (b.content as Record<string, unknown>[]).flatMap((c) => (c?.type === 'text' ? [{ type: 'text', text: cut(c.text) }] : [])) : cut(b.content) }
    if (b?.type === 'tool_use') return { type: b.type, id: b.id, name: b.name, input: Object.fromEntries(Object.entries((b.input ?? {}) as object).map(([k, v]) => [k, cut(v)])) }
    return { type: b?.type }
  }) : cut(m.content, 20000)
  return { ...link, isMeta: e.isMeta, isCompactSummary: e.isCompactSummary, isApiErrorMessage: e.isApiErrorMessage, origin: e.origin, timestamp: e.timestamp, message: { id: m.id, content } }
}
