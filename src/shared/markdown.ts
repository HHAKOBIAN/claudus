/** What a Markdown file has that an answer of Claude doesn't: settings at its start, HTML, and links from its own folder. */

export const MARKDOWN = /\.(?:md|markdown|mdown|mkd)$/i

/** Skills, commands and many websites keep settings between two lines of "---" at the very start. from: the line the rest begins at. */
export function split(text: string): { head: string; body: string; from: number } {
  const m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  // Two lines across the page with a text between them look almost the same.
  if (!m || !/^(?:#.*\r?\n|\s*\r?\n)*[\w-]+[ \t]*:/.test(m[1])) return { head: '', body: text.replace(/^\uFEFF/, ''), from: 1 }
  return { head: m[1], body: text.slice(m[0].length), from: m[0].split('\n').length }
}

/** The name of a heading in links to it, as GitHub makes it. used: how often each one was there before. */
export function anchorOf(heading: string, used: Map<string, number>): string {
  const name = heading.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-')
  const n = used.get(name) ?? 0
  used.set(name, n + 1)
  return n ? `${name}-${n}` : name
}

/** The file a link or a picture stands for: from the project with "/", or a full path outside of it. Empty for everything else. */
export function fileAt(root: string, path: string, href: string): string {
  let to = href.trim().replace(/[?#].*$/s, '')
  try {
    to = decodeURIComponent(to)
  } catch {
    // A name with a plain % in it.
  }
  to = to.replace(/\\/g, '/')
  // An address, or another computer. The letter of a drive is neither.
  if (!to || to.startsWith('//') || /^[a-z][a-z\d+.-]+:/i.test(to) || /[\u0000-\u001f]/.test(to)) return ''
  const home = root.replace(/\\/g, '/').replace(/\/$/, '')
  const own = path.replace(/\\/g, '/')
  const outside = /^(?:\/|[A-Za-z]:\/)/.test(own)
  const start = outside ? own : `${home}/${own}`
  // "/docs" means the top of the project on every website that shows such files.
  const full = /^[A-Za-z]:\//.test(to) ? to : to.startsWith('/') ? (outside ? to : home + to) : `${start.slice(0, start.lastIndexOf('/'))}/${to}`
  const out: string[] = []
  for (const part of full.split('/')) {
    if (part === '..') { if (out.length > 1) out.pop() }
    else if (part !== '.' && (part || !out.length)) out.push(part)
  }
  const all = out.join('/')
  return all.startsWith(`${home}/`) ? all.slice(home.length + 1) : all === home ? '' : all
}

export type Part = { open: string; attrs: Record<string, string>; alone: boolean; raw: string } | { close: string; raw: string } | { text: string }
const TAG = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][a-z\d-]*)((?:\s+[\w:@.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/gi
const ALONE = new Set(['br', 'hr', 'img', 'source', 'wbr', 'input', 'meta', 'link', 'col'])
/** HTML in a file, cut into its tags and the text between them. Comments are left out. */
export function partsOf(html: string): Part[] {
  const out: Part[] = []
  let from = 0
  for (const m of html.matchAll(TAG)) {
    if (m.index > from) out.push({ text: html.slice(from, m.index) })
    from = m.index + m[0].length
    if (!m[2]) continue
    const tag = m[2].toLowerCase()
    if (m[1]) { out.push({ close: tag, raw: m[0] }); continue }
    const attrs: Record<string, string> = {}
    for (const a of m[3].matchAll(/([\w:@.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) attrs[a[1].toLowerCase()] ??= a[2] ?? a[3] ?? a[4] ?? ''
    out.push({ open: tag, attrs, alone: !!m[4] || ALONE.has(tag), raw: m[0] })
  }
  if (from < html.length) out.push({ text: html.slice(from) })
  return out
}
