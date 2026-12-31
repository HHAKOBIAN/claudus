/** The tools that format code or find problems in it: which of them a project uses, and what they answer. */

export type ToolId = 'eslint' | 'biome' | 'prettier' | 'ruff' | 'black' | 'rustfmt' | 'gofmt'
export interface Tool {
  id: ToolId
  name: string
  files: RegExp
  /** Where it comes from: the packages of the project, its Python, or this computer. */
  from: 'npm' | 'python' | 'computer'
  /** The name of the package. */
  pack?: string
  get: string
}
const WEB = 'c?js|mjs|jsx|c?ts|mts|tsx|vue|svelte|astro|json|jsonc|css|graphql|gql|html'
export const TOOLS: Record<ToolId, Tool> = {
  // It says itself which of these its settings are about.
  eslint: { id: 'eslint', name: 'ESLint', files: /\.(?:c?js|mjs|jsx|c?ts|mts|tsx|vue|svelte|astro|json[c5]?|md|css|html?|ya?ml|graphql|gql|toml)$/i, from: 'npm', pack: 'eslint', get: 'https://eslint.org/docs/latest/use/getting-started' },
  biome: { id: 'biome', name: 'Biome', files: new RegExp(`\\.(?:${WEB})$`, 'i'), from: 'npm', pack: '@biomejs/biome', get: 'https://biomejs.dev/guides/getting-started/' },
  prettier: { id: 'prettier', name: 'Prettier', files: new RegExp(`\\.(?:${WEB}|json5|scss|less|mdx?|markdown|ya?ml|hbs|php|pug|toml|prisma)$|^\\.(?:prettier|babel|eslint|stylelint|swc)rc$`, 'i'), from: 'npm', pack: 'prettier', get: 'https://prettier.io/docs/install' },
  ruff: { id: 'ruff', name: 'Ruff', files: /\.pyi?$/i, from: 'python', get: 'https://docs.astral.sh/ruff/installation/' },
  black: { id: 'black', name: 'Black', files: /\.pyi?$/i, from: 'python', get: 'https://black.readthedocs.io/en/stable/getting_started.html' },
  rustfmt: { id: 'rustfmt', name: 'rustfmt', files: /\.rs$/i, from: 'computer', get: 'https://www.rust-lang.org/tools/install' },
  gofmt: { id: 'gofmt', name: 'gofmt', files: /\.go$/i, from: 'computer', get: 'https://go.dev/doc/install' }
}

// ---- Which of them a folder uses ----

/** One folder: what is in it, and the text of the files that say something about these tools. */
export interface Folder { names: string[]; text: Record<string, string> }
/** Worth reading in every folder. */
export const TELLING = /^(?:package\.json|pyproject\.toml|requirements[\w.-]*\.txt|\.?biome\.jsonc?|Cargo\.toml)$/

export interface Use {
  id: ToolId
  format: boolean
  lint: boolean
  /** Its settings in this folder. Without any, it is only in the list of packages. */
  config: string[]
}

const FLAT = /^eslint\.config\.[cm]?[jt]s$/
const OLD = /^\.eslintrc(?:\.(?:[cm]?js|json|ya?ml))?$/
const PRETTY = /^(?:\.prettierrc(?:\.(?:json5?|ya?ml|toml|[cm]?[jt]s))?|prettier\.config\.[cm]?[jt]s)$/

const parse = (text: string | undefined): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(text ?? '')
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}
/** JSON as people write it, with comments and a comma too many. */
export function parseLoose(text: string | undefined): Record<string, unknown> {
  // Text in quotes stays as it is, also when it looks like a comment.
  const bare = (text ?? '').replace(/("(?:[^"\\\n]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, said?: string) => said ?? '')
  return parse(bare.replace(/("(?:[^"\\\n]|\\.)*")|,(?=\s*[}\]])/g, (_, said?: string) => said ?? ''))
}
const off = (v: unknown): boolean => !!v && typeof v === 'object' && (v as { enabled?: unknown }).enabled === false
/** In a list of Python packages, as "ruff>=0.5", ruff = "^0.5", or on a line of its own. */
const listed = (name: string, text: string): boolean => new RegExp(`(?:^|["'])\\s*${name}\\s*(?:\\[[^\\]]*\\]\\s*)?(?:[<>=~!;"',@]|$)`, 'm').test(text)

export function usedIn({ names, text }: Folder): Use[] {
  const pkg = parse(text['package.json'])
  const has = (name: string): boolean => ['dependencies', 'devDependencies'].some((k) => !!pkg[k] && typeof pkg[k] === 'object' && Object.hasOwn(pkg[k], name))
  const out: Use[] = []
  const add = (id: ToolId, format: boolean, lint: boolean, config: string[]): void => void ((format || lint) && out.push({ id, format, lint, config }))

  const eslint = names.filter((n) => FLAT.test(n))
  if (!eslint.length) eslint.push(...names.filter((n) => OLD.test(n)))
  if (!eslint.length && pkg.eslintConfig) eslint.push('package.json')
  if (eslint.length) add('eslint', false, true, eslint)

  const biome = names.filter((n) => /^\.?biome\.jsonc?$/.test(n))
  if (biome.length) {
    const says = parseLoose(text[biome[0]])
    add('biome', !off(says.formatter), !off(says.linter), biome)
  }

  const pretty = names.filter((n) => PRETTY.test(n))
  if (pretty.length || pkg.prettier || has('prettier')) add('prettier', true, false, pretty.length ? pretty : pkg.prettier ? ['package.json'] : [])

  const project = text['pyproject.toml'] ?? ''
  const python = [project, ...names.filter((n) => n.endsWith('.txt')).map((n) => text[n] ?? '')].join('\n')
  const section = (name: string): boolean => new RegExp(`^\\s*\\[tool\\.${name}[\\].]`, 'm').test(project)
  const ruff = names.filter((n) => /^\.?ruff\.toml$/.test(n))
  if (!ruff.length && section('ruff')) ruff.push('pyproject.toml')
  const black = section('black') || listed('black', python)
  // Both can format. The one with settings for it does.
  if (ruff.length || listed('ruff', python)) add('ruff', !black || /^\s*\[tool\.ruff\.format\]/m.test(project), true, ruff)
  if (black) add('black', !out.some((u) => u.id === 'ruff' && u.format), false, section('black') ? ['pyproject.toml'] : [])

  if (names.includes('Cargo.toml')) add('rustfmt', true, false, names.filter((n) => /^\.?rustfmt\.toml$/.test(n)))
  if (names.includes('go.mod')) add('gofmt', true, false, [])
  return out
}
/** One tool, for one file. dir: the folder it works from. */
export interface Found { use: Use; dir: string }
/**
 * What is used for a file. above: its folder and all folders above it that belong to the project, the nearest one first.
 * home: it has packages of its own.
 */
export function toolsFor(file: string, above: { dir: string; uses: Use[]; home: boolean }[]): { format?: Found; lint: Found[] } {
  const near = new Map<ToolId, Found>()
  const small = new Set<ToolId>()
  for (const { dir, uses, home } of above) for (const use of uses) {
    if (near.has(use.id) && !(small.has(use.id) && home)) continue
    near.set(use.id, { use, dir })
    // Up to version 8 of ESLint, a folder can add a few rules to those of the package it is in. The work starts from the package.
    if (use.id === 'eslint' && !home && use.config.some((n) => OLD.test(n))) small.add(use.id)
    else small.delete(use.id)
  }
  const all = [...near.values()].filter((f) => TOOLS[f.use.id].files.test(file))
  const depth = (f: Found): number => above.findIndex((a) => a.dir === f.dir)
  // Two formatters: the nearer one, or else the one that also has settings.
  const format = all.filter((f) => f.use.format).sort((a, b) => depth(a) - depth(b) || Number(!a.use.config.length) - Number(!b.use.config.length))[0]
  return { format, lint: all.filter((f) => f.use.lint) }
}

/** The language version that rustfmt has to be told. A part of a workspace can leave it to the whole. */
export function editionOf(cargo: string[]): string {
  for (const text of cargo) {
    const own = /^\s*edition\s*=\s*"(\d{4})"/m.exec(text)?.[1]
    if (own) return own
  }
  return '2021'
}

// ---- What they answer ----

export type Level = 'error' | 'warning' | 'info'
/** Lines and columns start at 1 and count the way the editor does. */
export interface Span { line: number; column: number; endLine: number; endColumn: number }
export interface Edit extends Span { text: string }
export interface Problem extends Span {
  level: Level
  message: string
  rule?: string
  url?: string
  /** The tool can solve it by itself, and is sure that the code does the same afterwards. */
  fix?: Edit[]
  /** What it offers when it is not sure. */
  ways?: { title: string; edits: Edit[] }[]
}

/** What the window knows about the tools for one file, or for the whole project. */
export interface Helper {
  id: ToolId
  name: string
  version: string
  /** The project wants it, but it is not there: packages that were not installed, or a program. */
  missing?: 'packages' | 'program'
  get: string
}
export interface Helpers {
  /** Not said yet: undefined. */
  allowed?: boolean
  format?: Helper
  lint: Helper[]
  /** Another one when the settings or versions of those that look for problems changed. */
  stamp: string
}
/** One of them in the whole project. dirs: the folders with its settings, inside the open one. */
export interface ProjectTool extends Helper { format: boolean; lint: boolean; dirs: string[] }
/** The files that changed, looked at together. */
export interface Check {
  /** Only those with problems. */
  files: { path: string; problems: Problem[] }[]
  by: string[]
  failed: string[]
  /** How many were looked at. */
  of: number
}
export interface Checked {
  by: { id: ToolId; name: string }
  problems: Problem[]
  /** It could not check anything, and why. */
  failed?: string
  /** It only reads files, so it waits until this one is saved. */
  waits?: true
  /** Its rules are also about how code looks, so it can do the work of a formatter. */
  styles?: true
}
export interface Changed { text: string; by: string; failed?: string; /** Something in the file can't be read. */ broken?: true }

const starts = (text: string): number[] => {
  const at = [0]
  for (const m of text.matchAll(/\r\n|\n|\r/g)) at.push(m.index + m[0].length)
  return at
}
/** Turns a place that counts from the start of the text into a line and a column. */
export function places(text: string): (offset: number) => [line: number, column: number] {
  const at = starts(text)
  return (offset) => {
    let lo = 0
    let hi = at.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (at[mid] <= offset) lo = mid
      else hi = mid - 1
    }
    return [lo + 1, Math.max(0, offset) - at[lo] + 1]
  }
}
/** Some count an emoji as one sign, and the editor counts two. */
function signs(text: string): (line: number, column: number) => number {
  const at = starts(text)
  return (line, column) => {
    const row = text.slice(at[line - 1] ?? text.length, at[line] ?? text.length)
    let n = 1
    let out = 1
    for (const c of row) {
      if (n >= column) break
      n++
      out += c.length
    }
    return out + Math.max(0, column - n)
  }
}

export interface EslintMessage {
  ruleId: string | null
  severity: number
  message: string
  line?: number
  column?: number
  endLine?: number
  endColumn?: number
  fix?: { range: [number, number]; text: string }
  suggestions?: { desc: string; fix: { range: [number, number]; text: string } }[]
}
export function eslintProblems(messages: EslintMessage[], text: string, urls: Record<string, string> = {}): Problem[] {
  const place = places(text)
  const edit = (f: { range: [number, number]; text: string }): Edit[] => {
    const [[line, column], [endLine, endColumn]] = [place(f.range[0]), place(f.range[1])]
    return [{ line, column, endLine, endColumn, text: f.text }]
  }
  return messages.filter((m) => m.ruleId || !m.message.startsWith('File ignored')).map((m) => {
    // Where it can't read on, some count from 0.
    const [line, column] = [m.line || 1, m.column || 1]
    return {
      line, column, endLine: m.endLine || line, endColumn: m.endColumn || column, level: m.severity === 2 ? 'error' : 'warning',
      message: m.message.replace(/^Parsing error: /, ''), rule: m.ruleId ?? undefined, url: m.ruleId ? urls[m.ruleId] : undefined,
      fix: m.fix && edit(m.fix), ways: m.suggestions?.length ? m.suggestions.map((s) => ({ title: s.desc, edits: edit(s.fix) })) : undefined
    }
  })
}

interface RuffPlace { row: number; column: number }
interface RuffMessage {
  code: string | null
  message: string
  location: RuffPlace | null
  end_location: RuffPlace | null
  url?: string | null
  fix?: { applicability: string; message?: string | null; edits: { content: string; location: RuffPlace; end_location: RuffPlace }[] } | null
}
export function ruffProblems(list: RuffMessage[], text: string): Problem[] {
  const column = signs(text)
  const span = (a: RuffPlace | null, b: RuffPlace | null): Span => {
    const from = a ?? { row: 1, column: 1 }
    const to = b ?? from
    return { line: from.row, column: column(from.row, from.column), endLine: to.row, endColumn: column(to.row, to.column) }
  }
  return list.map((m) => {
    const edits = m.fix?.edits.map((e) => ({ ...span(e.location, e.end_location), text: e.content }))
    const sure = m.fix?.applicability === 'safe'
    return {
      ...span(m.location, m.end_location), message: m.message, url: m.url ?? undefined,
      rule: m.code && m.code !== 'invalid-syntax' ? m.code : undefined,
      // Ruff calls everything an error. Only these stop a program.
      level: !m.code || /^(?:invalid-syntax|E9|F82)/.test(m.code) ? 'error' : 'warning',
      fix: sure ? edits : undefined,
      ways: !sure && m.fix && edits?.length && m.fix.applicability !== 'display' ? [{ title: `${m.fix.message || 'Fix it'} (can change what the code does)`, edits }] : undefined
    }
  })
}

interface BiomePlace { line: number; column: number }
interface BiomeMessage {
  severity: string
  category: string | null
  /** The text, or in versions before 2.4 parts of it. */
  message: unknown
  description?: string
  location: { path: string | { file: string } | null; start?: BiomePlace; end?: BiomePlace; span?: [number, number] | null }
}
/** By the file they are about. text: what is in that file. */
export function biomeProblems(list: BiomeMessage[], text: (path: string) => string): Map<string, Problem[]> {
  const out = new Map<string, Problem[]>()
  for (const m of list) {
    const path = typeof m.location.path === 'string' ? m.location.path : m.location.path?.file
    if (!path) continue
    const src = text(path)
    let span: Span = { line: 1, column: 1, endLine: 1, endColumn: 1 }
    if (m.location.start) {
      const { start: a, end: b = a } = m.location
      const column = signs(src)
      span = { line: a.line, column: column(a.line, a.column), endLine: b.line, endColumn: column(b.line, b.column) }
    } else if (m.location.span) {
      // These count bytes.
      const bytes = new TextEncoder().encode(src)
      const [[line, column], [endLine, endColumn]] = m.location.span.map((n) => places(src)(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(0, n)).length))
      span = { line, column, endLine, endColumn }
    }
    const rule = /^lint\/(.+)$/.exec(m.category ?? '')?.[1]
    out.set(path, [...(out.get(path) ?? []), {
      ...span, message: typeof m.message === 'string' ? m.message : m.description ?? 'Something is wrong here.', rule,
      level: /^(?:error|fatal)$/.test(m.severity) ? 'error' : m.severity === 'warning' ? 'warning' : 'info',
      url: rule && `https://biomejs.dev/linter/rules/${rule.split('/').pop()!.replace(/[A-Z]+/g, (c) => `-${c.toLowerCase()}`)}/`
    }])
  }
  return out
}

/** Why a formatter did not format, in one line. broken: the code itself can't be read. */
export function formatError(id: ToolId, err: string): { failed: string; broken?: true } {
  const lines = err.split('\n').map((l) => l.trim()).filter(Boolean)
  const clean = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
  if (id === 'prettier') {
    const said = lines.find((l) => /SyntaxError: /.test(l))
    if (said) return { failed: clean(said.replace(/^.*?SyntaxError: /, '')), broken: true }
    return { failed: (lines[0] ?? '').replace(/^\[error\] /, '') || 'Prettier did not say why.' }
  }
  if (id === 'biome') {
    const at = /:(\d+:\d+) parse ━/.exec(err)?.[1]
    const said = /^\s*×\s*(.+)$/m.exec(err)?.[1] ?? lines[0] ?? 'Biome did not say why.'
    return at ? { failed: `${said} (${at})`, broken: true } : { failed: said }
  }
  if (id === 'rustfmt') {
    const at = /--> <stdin>:(\d+:\d+)/.exec(err)?.[1]
    const said = (lines.find((l) => /^error/.test(l)) ?? lines[0] ?? 'rustfmt did not say why.').replace(/^error(?:\[\w+\])?: /, '')
    return at ? { failed: `${clean(said)} (${at})`, broken: true } : { failed: said }
  }
  if (id === 'gofmt') {
    const m = /^<standard input>:(\d+:\d+): (.+)$/m.exec(err)
    return m ? { failed: `${clean(m[2])} (${m[1]})`, broken: true } : { failed: lines[0] ?? 'gofmt did not say why.' }
  }
  const m = /(?:Failed to parse|cannot parse:?|Cannot parse[^:]*:) ?[^\n]*?:?(\d+:\d+):? ?([^\n]*)/i.exec(err)
  if (m) return { failed: `${clean(m[2] || 'This can not be read')} (${m[1]})`, broken: true }
  return { failed: (lines.find((l) => /^error/i.test(l)) ?? lines[0] ?? `${TOOLS[id].name} did not say why.`).replace(/^error: /i, '') }
}

/** The rules of ESLint that are about how code looks. Some projects have those instead of a formatter. */
export const isStyle = (rule: string): boolean => /^(?:indent|quotes|semi|comma-dangle)$|^(?:@stylistic|style)\/|^prettier\/prettier$|^format\//.test(rule)

/** One line about a problem, for a message to Claude. */
export const inWords = (p: Problem): string => `line ${p.line}: ${p.message.replace(/\s+/g, ' ')}${p.rule ? ` (${p.rule})` : ''}`
