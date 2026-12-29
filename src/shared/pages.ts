/** Pages that Claude made: what they consist of, and what they need from elsewhere. */

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : [])

/** use: the step that made this version of it. */
export interface PageRef { use: string; title: string; url: string }

/** Claude Code's own tool, and those of the connector for the same pages. */
export const isPageTool = (name: string): boolean => /^(?:Artifact|mcp__(?:\w+[-_])?artifacts?__(?:publish_files|publish_version|edit_version))$/i.test(name)
const ADDRESS = /https:\/\/claude\.ai\/(?:code\/)?artifact\/[\w-]+/
/** The address of a page on claude.ai, without what may follow it. */
export const pageAddress = (link: string): string => new RegExp(`^${ADDRESS.source}`).exec(link)?.[0] ?? ''

export function pageIn(use: string, result: string, asked: string): PageRef | undefined {
  const url = ADDRESS.exec(result)?.[0]
  if (!url) return undefined
  let title = ''
  try {
    title = str(JSON.parse(/"title":\s*("(?:[^"\\]|\\.)*")/.exec(result)?.[1] ?? '""'))
  } catch { /* Then it is the one Claude asked for. */ }
  return { use, title: (title || (asked === 'without a name' ? '' : asked)).slice(0, 120), url }
}

/** A file of a page: on this computer, or as text in the conversation. edits: made on claude.ai, so a file here may lack them. */
export interface PageFile { path?: string; text?: string; edits?: { from: string; to: string }[] }
export type PageFiles = Map<string, PageFile>

/** Puts text in place of text, where that is there exactly once. */
export function edited(text: string, edits: PageFile['edits'] = []): string {
  return edits.reduce((t, { from, to }) => {
    const at = from ? t.indexOf(from) : -1
    return at < 0 || t.includes(from, at + 1) ? t : t.slice(0, at) + to + t.slice(at + from.length)
  }, text)
}

/** Goes through the conversation up to that step, and puts together what the page consisted of then. */
export function filesOf(entries: Obj[], use: string): { url: string; files: PageFiles } {
  const results = new Map<string, string>()
  const steps: { id: string; input: Obj }[] = []
  for (const e of entries) {
    const content = list(obj(e.message).content)
    for (const b of content) {
      if (b.type === 'tool_use' && isPageTool(str(b.name))) steps.push({ id: str(b.id), input: obj(b.input) })
      if (b.type === 'tool_result' && !b.is_error) results.set(str(b.tool_use_id), typeof b.content === 'string' ? b.content : list(b.content).map((x) => str(x.text)).join('\n'))
    }
  }
  const addressOf = (id: string): string => ADDRESS.exec(results.get(id) ?? '')?.[0] ?? ''
  const url = addressOf(use)
  let files: PageFiles = new Map()
  if (!url) return { url, files }
  for (const { id, input } of steps) {
    if (addressOf(id) !== url) continue
    const own = str(input.file_path) || str(input.path)
    if (typeof input.content === 'string') files = new Map([['index.html', { text: input.content }]])
    else if (Array.isArray(input.edits)) {
      const name = str(input.path) || 'index.html'
      const edits = list(input.edits).map((x) => ({ from: str(x.old_text), to: str(x.new_text) }))
      const f = files.get(name)
      if (f) files.set(name, f.text === undefined ? { ...f, edits: [...(f.edits ?? []), ...edits] } : { text: edited(f.text, edits) })
    } else if (Array.isArray(input.files)) {
      if (input.mode === 'replace') files = new Map()
      if (Array.isArray(input.remove)) input.remove.forEach((name) => files.delete(str(name)))
      for (const f of list(input.files)) if (str(f.as) && str(f.path)) files.set(str(f.as), { path: str(f.path) })
    } else if (own) files = new Map([['index.html', { path: own }]])
    if (id === use) break
  }
  return { url, files }
}

/** Other computers a page loads something from by itself. A link that has to be clicked is not one of them. */
export function hostsIn(html: string): string[] {
  const found = new Set<string>()
  const HOST = 'https:\\/\\/([a-z0-9.-]+\\.[a-z]{2,})'
  const all = [
    `<(?:script|img|iframe|source|video|audio|embed)\\b[^>]*?\\ssrc(?:set)?\\s*=\\s*["']?${HOST}`,
    `<link\\b(?![^>]*\\brel\\s*=\\s*["']?(?:canonical|alternate|author|license|help)\\b)[^>]*?\\shref\\s*=\\s*["']?${HOST}`,
    `(?:url\\(|@import)\\s*["']?${HOST}`,
    `\\b(?:from|import)\\s*\\(?\\s*["'\`]${HOST}`,
    `\\bfetch\\(\\s*["'\`]${HOST}`
  ]
  for (const one of all) for (const m of html.matchAll(new RegExp(one, 'gi'))) found.add(m[1].toLowerCase())
  return [...found].slice(0, 20)
}
/** Saved data, answers of Claude and the like only work where the page is published. */
export const needsClaude = (html: string): boolean => /\bwindow\.claude\b/.test(html)
