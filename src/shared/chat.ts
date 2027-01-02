/**
 * Turns the conversation file Claude Code writes (one JSON object per line) into what the chat shows.
 * The format is not a stable interface, so anything unknown is skipped, and the terminal view is always there.
 */
import { withoutTag } from './ask'
import { mcp, parseContext, type ContextReport } from './context'
import { isPageTool, pageIn, type PageRef } from './pages'
import { stepsIn, worked, type Todo } from './progress'
import { serviceById } from './services'
import { clipsIn, type Clip } from './video'

export interface ToolUse {
  name: string
  /** "Read", "Edited"… */
  verb: string
  /** What it was done to: a file name, a command, a search. */
  target: string
  path?: string
  /** The full command or input, when it says more than the target. */
  detail?: string
  result?: string
  state: 'running' | 'done' | 'failed'
  added?: number
  removed?: number
  /** Lines of the edit, each starting with "+", "-" or a space. */
  diff?: string[]
  /** Files that Claude handed to the person. */
  files?: string[]
  /** The page on claude.ai that this made or changed. */
  page?: PageRef
  /** The subagent that got this message. */
  to?: string
}
export type ChatItem =
  /** answer: what the person chose when Claude asked. */
  | { id: string; kind: 'user'; text: string; images: number; clips?: Clip[]; at?: number; answer?: true }
  | { id: string; kind: 'claude'; text: string; at?: number }
  | { id: string; kind: 'thought'; text: string }
  | { id: string; kind: 'tool'; tool: ToolUse }
  /** stopped: the person ended the answer. */
  | { id: string; kind: 'note'; text: string; bad?: boolean; stopped?: true; context?: ContextReport }

/** One of the questions Claude asks at once, with the answers it suggests. */
export interface Question { question: string; header: string; multi: boolean; options: { label: string; about: string }[] }

export interface Chat {
  items: ChatItem[]
  todos: Todo[]
  /** The last sign of life, in ms. The times of the tasks go up to there. */
  at: number
  /** Tokens in the context at the last answer. */
  tokens: number
  model: string
  mode: string
  /** What the last command about it said, and which one that was. */
  ultracode?: { on: boolean; id: string }
  /** Asked, and not answered yet. */
  ask?: { id: string; questions: Question[] }
}
export interface ChatUpdate extends Omit<Chat, 'items'> {
  sessionId: string
  /** Set when this is the work of a subagent of that session. */
  subagent: string
  /** Replace everything from this position on. */
  from: number
  items: ChatItem[]
  /** Older messages were left out because the file is long. */
  cut: boolean
  /** There is no conversation file for this session. */
  missing: boolean
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const blocks = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : typeof v === 'string' ? [{ type: 'text', text: v }] : [])
const clip = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max)}\n… ${s.length - max} more characters` : s)
// eslint-disable-next-line no-control-regex
const plain = (s: string): string => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim()
const fileName = (p: string): string => p.split(/[\\/]/).pop() ?? p
const tag = (s: string, name: string): string | undefined => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(s)?.[1]

export function parseLines(text: string): Obj[] {
  const out: Obj[] = []
  for (const line of text.split('\n')) {
    if (!line) continue
    try {
      out.push(obj(JSON.parse(line)))
    } catch {
      // A line that is still being written.
    }
  }
  return out
}

const filesIn = (input: Obj): string[] => (Array.isArray(input.files) ? input.files.filter((f): f is string => typeof f === 'string') : [])

function describe(name: string, input: Obj): Pick<ToolUse, 'verb' | 'target' | 'path' | 'detail'> {
  const path = str(input.file_path) || str(input.notebook_path)
  switch (name) {
    case 'Read': return { verb: 'Read', target: fileName(path), path }
    case 'Edit': case 'MultiEdit': case 'NotebookEdit': return { verb: 'Edited', target: fileName(path), path }
    case 'Write': return { verb: 'Wrote', target: fileName(path), path }
    case 'Bash': case 'PowerShell': return { verb: 'Command', target: str(input.description) || str(input.command).split('\n')[0], detail: str(input.command) }
    case 'Grep': case 'Glob': return { verb: 'Searched for', target: str(input.pattern), detail: str(input.path) }
    case 'Task': case 'Agent': return { verb: 'Subagent', target: str(input.description), detail: str(input.prompt) }
    case 'SendMessage': return { verb: 'Message', target: str(input.summary) || str(input.message).split('\n')[0], detail: str(input.message) }
    case 'WebFetch': return { verb: 'Opened', target: str(input.url) }
    case 'WebSearch': return { verb: 'Searched the web for', target: str(input.query) }
    case 'Skill': return { verb: 'Used skill', target: str(input.skill) }
    case 'SendUserFile': return { verb: 'Sent you', target: filesIn(input).map(fileName).join(', '), detail: str(input.caption) }
    case 'AskUserQuestion': return { verb: 'Asked', target: str(obj((input.questions as unknown[] | undefined)?.[0]).question) }
  }
  if (isPageTool(name)) return { verb: input.slug ? 'Updated page' : 'Made page', target: str(input.title) || 'without a name' }
  const its = mcp(name)
  const detail = JSON.stringify(input, null, 2)
  const from = its?.from.replace(' (claude.ai)', '') ?? ''
  const step = its?.tool.replace(/[_-]+/g, ' ')
  // Some begin each step with their own name.
  return { verb: 'Used', target: step ? `${serviceById(from)?.name ?? from}: ${step.toLowerCase().startsWith(`${from} `) ? step.slice(from.length + 1) : step}` : name, detail: detail === '{}' ? undefined : detail }
}

function resultText(content: unknown): string {
  return plain(blocks(content).map((b) => (b.type === 'text' ? str(b.text) : b.type === 'image' ? '[image]' : '')).filter(Boolean).join('\n'))
}

function applyResult(t: ToolUse, block: Obj, extra: Obj): void {
  t.state = block.is_error ? 'failed' : 'done'
  const text = resultText(block.content)
  // The result of a read or an edit repeats the file. The file itself is one click away.
  if (text && (t.state === 'failed' || !t.path)) t.result = clip(text, 4000)
  const patch = Array.isArray(extra.structuredPatch) ? extra.structuredPatch.map(obj) : []
  const lines = patch.flatMap((h) => (Array.isArray(h.lines) ? h.lines.filter((l): l is string => typeof l === 'string') : []))
  if (lines.length) {
    t.added = lines.filter((l) => l[0] === '+').length
    t.removed = lines.filter((l) => l[0] === '-').length
    t.diff = lines.slice(0, 200)
  } else if (t.name === 'Write' && typeof extra.content === 'string') t.added = extra.content.split('\n').length
}

/** What was chosen, as one would write it: only the answer, or with several questions one line for each. */
function answersIn(result: Obj, questions: Question[]): string {
  const all = Object.entries(obj(result.answers)).flatMap(([q, a]) => (str(a).trim() ? [[q, str(a).trim().split(', ').map(withoutTag).join(', ')]] : []))
  if (all.length < 2) return all[0]?.[1] ?? ''
  return all.map(([q, a]) => `${questions.find((x) => x.question === q)?.header || q}: ${a}`).join('\n')
}

function questionsIn(input: Obj): Question[] {
  return (Array.isArray(input.questions) ? input.questions.map(obj) : []).map((q) => ({
    question: str(q.question), header: str(q.header), multi: q.multiSelect === true,
    options: (Array.isArray(q.options) ? q.options.map(obj) : []).map((o) => ({ label: str(o.label), about: str(o.description) })).filter((o) => o.label)
  })).filter((q) => q.question && q.options.length)
}

/**
 * Claude Code puts marks around text that was pasted, which is how Claudus hands over a message. They are for Claude.
 * The same code is in both marks, so what the person wrote about such marks stays.
 */
const unmarked = (s: string): string => s.replace(/<pasted_content id="([\w-]+)">\n?([\s\S]*?)\n?<\/pasted_content id="\1">/g, '$2')

/** What the person typed, without the markup Claude Code adds around commands and notices. */
export function userItem(id: string, raw: string, images: number): ChatItem | undefined {
  const command = tag(raw, 'command-name')
  if (command) return { id, kind: 'user', text: `${command} ${tag(raw, 'command-args') ?? ''}`.trim(), images: 0 }
  const shell = tag(raw, 'bash-input')
  if (shell) return { id, kind: 'user', text: `! ${shell}`, images: 0 }
  const output = tag(raw, 'local-command-stdout') ?? tag(raw, 'bash-stdout')
  if (output !== undefined) {
    const text = plain(output + (tag(raw, 'bash-stderr') ?? ''))
    const context = parseContext(text)
    if (context) return { id, kind: 'note', text: clip(text, 60000), context }
    return text ? { id, kind: 'note', text: clip(text, 4000) } : undefined
  }
  if (/^\[Request interrupted by user/.test(raw)) return { id, kind: 'note', text: 'You stopped Claude.', stopped: true }
  const { text, clips } = clipsIn(unmarked(raw.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')).trim())
  if (/^<(task-notification|local-command-caveat)>/.test(text) || (!text && !images && !clips.length)) return undefined
  return { id, kind: 'user', text, images, ...(clips.length ? { clips } : {}) }
}

/** The time before this was spent waiting for the person: for a message, or for an answer to a question. */
function byPerson(e: Obj, isAsk: (use: string) => boolean): boolean {
  const content = blocks(obj(e.message).content)
  const results = content.filter((b) => b.type === 'tool_result')
  if (results.length) return results.some((b) => isAsk(str(b.tool_use_id)))
  const from = str(obj(e.origin).kind)
  if (e.isMeta || e.isCompactSummary || (from && from !== 'human')) return false
  return userItem('', content.filter((b) => b.type === 'text').map((b) => str(b.text)).join('\n'), content.filter((b) => b.type === 'image').length)?.kind === 'user'
}

/** "/effort ultracode" and "/effort status" answer in these words. */
function ultracodeIn(id: string, raw: string): Chat['ultracode'] {
  const said = /<local-command-stdout>(?:[^<\n]*· )?Ultracode (on|off)\b/.exec(raw)
  return said ? { on: said[1] === 'on', id } : undefined
}

/** Rewinding leaves the abandoned messages in the file, so follow the links back from the last one. */
function current(entries: Obj[], side: boolean): Set<string> {
  const byId = new Map(entries.filter((e) => e.uuid && (side || !e.isSidechain)).map((e) => [str(e.uuid), e]))
  const last = entries.findLast((e) => (e.type === 'user' || e.type === 'assistant') && e.uuid && (side || !e.isSidechain))
  const keep = new Set<string>()
  for (let at = last; at && !keep.has(str(at.uuid)); at = byId.get(str(at.parentUuid) || str(at.logicalParentUuid))) keep.add(str(at.uuid))
  // Steps that run side by side are parts of one answer. The result of the first can come before the last one is written,
  // and then the way back from it leaves that one out, although it may be the one that waits for the person.
  const answers = new Set<string>()
  for (const [id, e] of byId) if (e.type === 'assistant' && keep.has(id) && obj(e.message).id) answers.add(str(obj(e.message).id))
  for (const [id, e] of byId) if (e.type === 'assistant' && answers.has(str(obj(e.message).id))) keep.add(id)
  return keep
}

/** The name of a conversation for a list: the one the person gave, Claude Code's own, or the first message. */
export function summarize(entries: Obj[]): { title: string; cwd: string } {
  let given = ''
  let made = ''
  let first = ''
  let cwd = ''
  for (const e of entries) {
    given = str(e.customTitle) || given
    made = str(e.aiTitle) || made
    if (e.type !== 'user' || e.isSidechain) continue
    cwd ||= str(e.cwd)
    const from = str(obj(e.origin).kind)
    if (first || e.isMeta || e.isCompactSummary || (from && from !== 'human')) continue
    const item = userItem('', blocks(obj(e.message).content).filter((b) => b.type === 'text').map((b) => str(b.text)).join('\n'), 0)
    if (item?.kind === 'user') first = item.text || (item.clips?.[0]?.name ?? '')
  }
  // Without a message from a person there is nothing to go back to.
  const title = first ? given || made || first : given
  return { title: title.replace(/\s+/g, ' ').trim().slice(0, 140), cwd }
}

/** A task while the conversation is read. from: where the clock stood when Claude took it up. */
type Work = Todo & { meta?: Obj; from?: number }

/** What has to be known of the lines before the first one that is kept: the list of tasks, and the time they took. */
export interface Before { tasks: Map<string, Work>; creating: Map<string, Work>; todos: Work[]; clock: number; at: number }

/** side: these are the lines of a subagent, which are marked as a side branch. */
export const buildChat = (entries: Obj[], side = false, before?: Before): Chat => read(entries, side, before).chat
/** Goes on with what is known already, so that these lines can be let go. */
export const pastOf = (entries: Obj[], side = false, before?: Before): Before => read(entries, side, before).past

function read(entries: Obj[], side: boolean, before?: Before): { chat: Chat; past: Before } {
  // It is changed below, and the next one starts from the same point.
  const past = structuredClone(before)
  const keep = current(entries, side)
  const items: ChatItem[] = []
  const tools = new Map<string, ToolUse>()
  const tasks = past?.tasks ?? new Map<string, Work>()
  const creating = past?.creating ?? new Map<string, Work>()
  const titles = new Map<string, string>()
  const plans = new Map<string, ChatItem & { kind: 'claude' }>()
  let edits: { answer: string; path: string; from: string; to: string }[] = []
  let todos: Work[] = past?.todos ?? []
  /** Time that Claude worked, in ms, without the time it waited for the person. */
  let clock = past?.clock ?? 0
  let at = past?.at ?? 0
  let tokens = 0
  let model = ''
  let mode = ''
  let ultracode: Chat['ultracode']
  let asks: { id: string; questions: Question[]; tool: ToolUse }[] = []
  const when = (e: Obj): { at?: number } => { const at = Date.parse(str(e.timestamp)); return at ? { at } : {} }
  const todoState = (v: unknown): Todo['state'] => (v === 'completed' || v === 'in_progress' ? v : 'pending')
  const pass = (e: Obj, waited = false): void => {
    const now = when(e).at ?? 0
    if (at && !waited) clock += worked(at, now)
    at = Math.max(at, now)
  }
  const turn = (t: Work, state: Todo['state']): void => {
    if (t.state === state && (state !== 'in_progress' || t.from !== undefined)) return
    if (t.from !== undefined) t.ms = (t.ms ?? 0) + clock - t.from
    t.from = state === 'in_progress' ? clock : undefined
    t.state = state
  }
  const list = (): Work[] => (tasks.size ? [...tasks.values()] : todos)

  for (const e of entries) {
    if (e.isSidechain && !side) continue
    const id = str(e.uuid)
    const message = obj(e.message)

    if (e.type === 'user') {
      pass(e, byPerson(e, (use) => plans.has(use) || tools.get(use)?.name === 'AskUserQuestion'))
      // Results of tools that ran side by side are on their own branches, so they are matched by id instead.
      for (const b of blocks(message.content)) {
        if (b.type !== 'tool_result') continue
        const use = str(b.tool_use_id)
        const tool = tools.get(use)
        if (tool) applyResult(tool, b, obj(e.toolUseResult))
        if (tool && isPageTool(tool.name) && tool.state === 'done') {
          const page = pageIn(use, resultText(b.content), tool.target)
          if (page) {
            tool.page = { ...page, title: page.title || titles.get(page.url) || 'Page' }
            tool.target = tool.page.title
            titles.set(page.url, tool.page.title)
          }
        }
        const said = tool?.name === 'AskUserQuestion' && keep.has(id) ? answersIn(obj(e.toolUseResult), asks.find((a) => a.id === use)?.questions ?? []) : ''
        if (said) items.push({ id: `${id}-answer`, kind: 'user', text: said, images: 0, answer: true, ...when(e) })
        // The plan as it was approved, which the person may have changed.
        const plan = plans.get(use)
        if (plan) plan.text = str(obj(e.toolUseResult).plan).trim() || plan.text
        const made = creating.get(use)
        const number = made && /#(\d+)/.exec(resultText(b.content))?.[1]
        if (made && number) tasks.set(number, made)
      }
      if (!keep.has(id)) continue
      if (typeof e.permissionMode === 'string') mode = e.permissionMode
      const from = str(obj(e.origin).kind)
      if (e.isMeta || (from && from !== 'human' && !side)) continue
      if (e.isCompactSummary) continue
      const content = blocks(message.content)
      const text = content.filter((b) => b.type === 'text').map((b) => str(b.text)).join('\n')
      ultracode = ultracodeIn(id, text) ?? ultracode
      const item = userItem(id, text, content.filter((b) => b.type === 'image').length)
      if (item) items.push(item.kind === 'user' ? { ...item, ...when(e) } : item)
      // Something was said after it, so nobody waits for that answer any more.
      if (item?.kind === 'user') asks = []
    } else if (e.type === 'assistant') {
      pass(e)
      if (!keep.has(id)) continue
      const usage = obj(message.usage)
      const n = (k: string): number => (typeof usage[k] === 'number' ? usage[k] : 0)
      const total = n('input_tokens') + n('cache_read_input_tokens') + n('cache_creation_input_tokens') + n('output_tokens')
      if (total) tokens = total
      if (str(message.model) && message.model !== '<synthetic>') model = str(message.model)
      blocks(message.content).forEach((b, i) => {
        const key = `${id}-${i}`
        if (b.type === 'text' && str(b.text).trim()) {
          items.push(e.isApiErrorMessage ? { id: key, kind: 'note', text: str(b.text), bad: true } : { id: key, kind: 'claude', text: str(b.text), ...when(e) })
        } else if (b.type === 'thinking' && str(b.thinking).trim()) {
          items.push({ id: key, kind: 'thought', text: str(b.thinking).trim() })
        } else if (b.type === 'tool_use') {
          const name = str(b.name)
          const input = obj(b.input)
          if (name === 'TodoWrite') {
            const before = todos
            todos = blocks(input.todos).map((t) => {
              const text = str(t.content)
              const one: Work = before.find((x) => x.text === text) ?? { text, state: 'pending' }
              turn(one, todoState(t.status))
              return one
            })
            return
          }
          if (name === 'TaskCreate') return void creating.set(str(b.id), { text: str(input.subject), state: 'pending', meta: obj(input.metadata) })
          if (name === 'TaskUpdate') {
            const task = tasks.get(str(input.taskId))
            if (!task) return
            if (input.status === 'deleted') return void tasks.delete(str(input.taskId))
            if (input.status) turn(task, todoState(input.status))
            task.text = str(input.subject) || task.text
            // Claude Code merges it the same way: null takes a key away.
            task.meta = Object.fromEntries(Object.entries({ ...task.meta, ...obj(input.metadata) }).filter(([, v]) => v !== null))
            return
          }
          if (name === 'TaskList' || name === 'TaskGet' || name === 'ToolSearch') return
          if (name === 'Edit') edits = [...edits.filter((x) => x.answer === message.id), { answer: str(message.id), path: str(input.file_path), from: str(input.old_string), to: str(input.new_string) }]
          if (name === 'ExitPlanMode' && str(input.plan)) {
            // Edited in the same answer, the plan is noted down as it was before that.
            const text = edits.filter((x) => x.answer && x.answer === message.id && x.path === input.planFilePath && x.from).reduce((t, x) => t.replace(x.from, () => x.to), str(input.plan))
            const plan = { id: key, kind: 'claude' as const, text }
            plans.set(str(b.id), plan)
            return void items.push(plan)
          }
          const tool: ToolUse = { name, ...describe(name, input), state: 'running' }
          if (tool.detail === tool.target) delete tool.detail
          tools.set(str(b.id), tool)
          if (name === 'SendUserFile') tool.files = filesIn(input)
          if (name === 'SendMessage') tool.to = str(input.to)
          const busy = list().filter((t) => t.state === 'in_progress')
          if (busy.length === 1) busy[0].uses = (busy[0].uses ?? 0) + 1
          if (name === 'AskUserQuestion') asks.push({ id: str(b.id), questions: questionsIn(input), tool })
          items.push({ id: key, kind: 'tool', tool })
        }
      })
    } else if (e.type === 'system' && keep.has(id)) {
      if (e.subtype === 'compact_boundary') items.push({ id, kind: 'note', text: 'Earlier messages were summarized to free up context.' })
      else if (e.subtype === 'local_command') {
        ultracode = ultracodeIn(id, str(e.content)) ?? ultracode
        const item = userItem(id, str(e.content), 0)
        if (item) items.push(item)
      }
    } else if (e.type === 'attachment') {
      // A message that was sent while Claude was working.
      const a = obj(e.attachment)
      const from = str(obj(a.origin).kind)
      if (a.type !== 'queued_command' || (a.commandMode && a.commandMode !== 'prompt') || (from && from !== 'human') || a.isMeta) continue
      const text = blocks(a.prompt).filter((b) => b.type === 'text').map((b) => str(b.text)).join('\n')
      const item = userItem(id, text, 0)
      if (item) items.push(item)
    }
  }
  const ask = asks.find((a) => a.tool.state === 'running' && a.questions.length)
  const all = list().map(({ meta, from, ...t }): Todo => ({ ...t, ...stepsIn(meta), ...(from !== undefined ? { ms: (t.ms ?? 0) + clock - from } : {}) }))
  return {
    chat: { items: items.map((i) => (i.kind === 'tool' ? { ...i, tool: { ...i.tool } } : i)), todos: all, at, tokens, model, mode, ultracode, ...(ask ? { ask: { id: ask.id, questions: ask.questions } } : {}) },
    past: { tasks, creating, todos, clock, at }
  }
}

/**
 * A line without what the chat never shows. Pictures are most of a long conversation, and they are written down as text.
 * Nothing for what is not a part of the conversation, such as the copies of requests that Claude Code keeps in the same file.
 */
export function light(e: Obj): Obj | undefined {
  if (!e.uuid) return undefined
  const link = { type: e.type, uuid: e.uuid, parentUuid: e.parentUuid, logicalParentUuid: e.logicalParentUuid, isSidechain: e.isSidechain }
  if (e.type === 'attachment') return obj(e.attachment).type === 'queued_command' ? e : link
  if (e.type === 'system' || e.type === 'assistant') return e
  if (e.type !== 'user') return link
  const message = obj(e.message)
  const bare = (b: Obj): Obj => (b.type === 'image' || b.type === 'document' ? { type: b.type } : b.type === 'tool_result' && Array.isArray(b.content) ? { ...b, content: b.content.map(obj).map(bare) } : b)
  const { structuredPatch, content, answers, plan } = obj(e.toolUseResult)
  return { ...e, message: { ...message, content: Array.isArray(message.content) ? message.content.map(obj).map(bare) : message.content }, toolUseResult: { structuredPatch, content: typeof content === 'string' ? content : undefined, answers, plan } }
}

/** "claude-opus-5-6-20261101" reads "Opus 5.6". */
export function modelName(id: string): string {
  const m = /^(?:.*\.)?claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:\D|$)/.exec(id)
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}` : id
}
export const tokenText = (n: number): string => (n >= 999_500_000 ? `${(n / 1e9).toFixed(1).replace('.0', '')}B` : n >= 999_500 ? `${(n / 1e6).toFixed(1).replace('.0', '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))
