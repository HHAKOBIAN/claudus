/**
 * Reads what "/context" prints: how full the context is, and with what. It is made for a terminal, so anything that
 * looks different from what is known here gives nothing, and the chat then shows the text itself.
 */
export type ContextGroup = 'chat' | 'tools' | 'rules' | 'other'
export interface ContextPart { name: string; tokens: number; group: ContextGroup; about: string }
/** One server, plugin or kind, with what it brings. */
export interface ContextEntry { name: string; tokens: number; items: string[] }
export interface ContextList {
  /** The same name as the part it belongs to. */
  part: string
  now: ContextEntry[]
  /** Claude knows these by name only and loads one when it needs it. */
  later: ContextEntry[]
}
export interface ContextReport {
  used: number
  size: number
  /** Kept free, so that Claude Code can still summarize the conversation. */
  buffer: number
  parts: ContextPart[]
  lists: ContextList[]
}

const PARTS: Record<string, [ContextGroup, string]> = {
  messages: ['chat', 'What you and Claude wrote, and the files and results Claude read.'],
  'system tools': ['tools', 'Built into Claude Code, such as reading and editing files.'],
  'mcp tools': ['tools', 'From servers, such as a browser or documentation.'],
  'mcp server instructions': ['tools', 'How those servers want to be used.'],
  'custom agents': ['tools', 'One line about each helper agent.'],
  skills: ['tools', 'One line about each skill. The rest is only read when one is used.'],
  'system prompt': ['rules', 'Claude Code\'s own rules. They are always there.'],
  'memory files': ['rules', 'Your CLAUDE.md files, and what Claude remembers.']
}
const amount = (n: string, unit = ''): number => Math.round(Number(n) * ({ k: 1e3, m: 1e6 }[unit.toLowerCase()] ?? 1))

/** "mcp__claude_ai_Figma__use_figma" is a tool of Figma that comes with the claude.ai account. */
export function mcp(name: string): { from: string; tool: string } | undefined {
  const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(name) ?? []
  if (!server) return undefined
  const [, account] = /^claude_ai_(.+)$/.exec(server) ?? []
  const [, plugin, own] = /^plugin_([^_]+)_(.+)$/.exec(server) ?? []
  return { from: account ? `${account.replaceAll('_', ' ')} (claude.ai)` : plugin ? (plugin === own ? plugin : `${plugin}: ${own}`) : server, tool }
}
const KINDS: Record<string, string> = { 'claude.ai sync': 'From your claude.ai account', 'built-in': 'Built into Claude Code', mcp: 'From servers', user: 'Yours', project: 'This project', plugin: 'From plugins' }
const kind = (name: string): string => KINDS[name.toLowerCase()] ?? name.replace(/^Plugin \((.+)\)$/, 'Plugin $1')

export function parseContext(text: string): ContextReport | undefined {
  const lines = text.split('\n')
  const total = /([\d.]+)([km]?)\s*\/\s*([\d.]+)([km]?) tokens \([\d.]+%\)/i.exec(text)
  const from = lines.findIndex((l) => /tokens by category/i.test(l))
  if (!total || from < 0) return undefined
  const parts: ContextPart[] = []
  let buffer = 0
  let at = from + 1
  // The picture on the left is in the same lines.
  for (; at < lines.length; at++) {
    const m = /(?:^|\s)\S\s+([A-Z][^:]*): ~?([\d.]+)([km]?)(?: tokens)? \([\d.]+%\)\s*$/i.exec(lines[at])
    if (!m) break
    const [name, tokens] = [m[1].trim(), amount(m[2], m[3])]
    if (/^free space/i.test(name) || /deferred|on-demand/i.test(name)) continue
    if (/buffer/i.test(name)) buffer = tokens
    else {
      const [group, about] = PARTS[name.toLowerCase()] ?? ['other', '']
      parts.push({ name, tokens, group, about })
    }
  }
  if (!parts.length) return undefined

  const lists: ContextList[] = []
  let list: ContextList | undefined
  let group = ''
  const add = (to: ContextEntry[], name: string, item: string, tokens: number): void => {
    let e = to.find((x) => x.name === name)
    if (!e) to.push((e = { name, tokens: 0, items: [] }))
    e.tokens += tokens
    e.items.push(item)
  }
  for (const line of lines.slice(at)) {
    const item = /^\s*[├└]\s*(.+?)(?:: ~?([\d.]+)([km]?) tokens)?\s*$/i.exec(line)
    if (item && list) {
      const tool = mcp(item[1])
      const name = tool?.from ?? (group ? kind(group) : item[1])
      add(item[2] ? list.now : list.later, name, tool?.tool ?? item[1], item[2] ? amount(item[2], item[3]) : 0)
    } else if (/ · /.test(line)) {
      list = { part: line.split(' · ')[0].trim(), now: [], later: [] }
      lists.push(list)
      group = ''
    } else if (line.trim()) group = line.trim()
  }
  for (const l of lists) l.now.sort((a, b) => b.tokens - a.tokens)
  return { used: amount(total[1], total[2]), size: amount(total[3], total[4]), buffer, parts, lists: lists.filter((l) => l.now.length || l.later.length) }
}
