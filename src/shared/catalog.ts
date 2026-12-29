/**
 * Tools and skills for Claude that this project has looked at. Each one is fixed to the version that was read:
 * a skill is a copy in catalog/, a tool is a version number. How that works: docs/catalog.md.
 */
export type PartId = 'claude' | 'git' | 'node' | 'chrome' | 'python' | 'gh'
/** A program on this computer. No version: it isn't there. */
export interface Part { id: PartId; version: string }

/** oldest: the first version that everything here works with. */
export const PARTS: { id: PartId; name: string; about: string; get: string; needed?: boolean; oldest?: [number, number] }[] = [
  { id: 'claude', name: 'Claude Code', about: 'Does the work in every chat', get: 'https://code.claude.com/docs', needed: true },
  { id: 'git', name: 'Git', about: 'Keeps every version of your files, so any change can be undone', get: 'https://git-scm.com/downloads', needed: true },
  { id: 'node', name: 'Node.js', about: 'Runs tools such as Playwright', get: 'https://nodejs.org/en/download', needed: true, oldest: [22, 12] },
  { id: 'chrome', name: 'Google Chrome', about: 'The browser that Claude opens to look at a page', get: 'https://www.google.com/chrome/' },
  { id: 'python', name: 'Python', about: 'Lets Claude work with PDF and Excel files', get: 'https://www.python.org/downloads/', oldest: [3, 10] },
  { id: 'gh', name: 'GitHub CLI', about: 'Lets Claude open pull requests and read issues on GitHub', get: 'https://cli.github.com' }
]

type Server = { command: string; args: string[] } | { type: 'http'; url: string }
export interface CatalogItem {
  id: string
  name: string
  /** What you get from it, in one line. */
  about: string
  maker: string
  source: string
  version: string
  /** When it was read. */
  read: string
  /** Set for a tool: how Claude Code starts or reaches it. A skill is text. */
  server?: Server
  /** Another program for the same tool, which people add by hand. */
  also?: string
  /** How it is used. */
  use: string
  /** Messages to start with. */
  tries: { title: string; prompt: string }[]
  runs: string
  sends: string
  needs: PartId[]
  note?: string
}

const npx = (...args: string[]): Server => ({ command: 'npx', args: ['-y', ...args] })

/** Copied without changes from two lists of Anthropic. */
const PLUGINS = 'https://github.com/anthropics/claude-plugins-official/tree/c9308d8f85c0dd11919e9c9620743e5246980241/plugins'
const SKILLS = 'https://github.com/anthropics/skills/tree/719bc4d770751e89b8937629f83a2f87bcdef070/skills'
const anthropic = (id: string, version: string, from = PLUGINS): Pick<CatalogItem, 'id' | 'maker' | 'version' | 'read' | 'source' | 'runs' | 'sends' | 'needs'> => ({
  id, maker: 'Anthropic', version, read: '2026-12-28',
  source: `${from}/${id}`,
  runs: 'Nothing. It is text that Claude reads. Claude still asks you as usual before it runs something.',
  sends: 'Nothing.', needs: []
})

export const CATALOG: CatalogItem[] = [
  {
    id: 'playwright', name: 'Playwright', maker: 'Microsoft', version: '0.0.88', read: '2026-12-28',
    source: 'https://github.com/microsoft/playwright-mcp',
    about: 'A browser for Claude. It opens your site, clicks, fills in forms and looks at the result.',
    server: npx('@playwright/mcp@0.0.88', '--isolated'),
    use: 'Ask for it in a message. A browser window opens, and you can watch.',
    tries: [
      { title: 'Try out my site', prompt: 'Start this project, open it in the browser and go through its main pages like a visitor would. Tell me what is broken, unclear or ugly. Change nothing yet.' },
      { title: 'Check it on a phone', prompt: 'Open this project in the browser at the size of a phone. Take a screenshot of each main page and fix what does not fit.' },
      { title: 'Find why a page fails', prompt: 'Open this page in the browser, do what I describe, and find out why it fails. Then fix it and check it in the browser again.\n\nThe page and the problem: ' }
    ],
    runs: 'A program from Microsoft on this computer, started by Claude Code. The first start downloads it. It keeps what it saw in the folder .playwright-mcp of your project, which git ignores.',
    sends: 'Nothing by itself. The browser visits the pages Claude opens. It starts empty each time, without your sign-ins.',
    needs: ['node', 'chrome']
  },
  {
    id: 'chrome-devtools', name: 'Chrome DevTools', maker: 'Google', version: '1.17.0', read: '2026-12-28',
    source: 'https://github.com/ChromeDevTools/chrome-devtools-mcp',
    about: 'Shows Claude why a page is slow or fails: loading times, network requests and errors.',
    server: npx('chrome-devtools-mcp@1.17.0', '--isolated', '--no-usage-statistics', '--no-performance-crux'),
    use: 'Ask about speed or errors of a page. A Chrome window opens, and you can watch.',
    tries: [
      { title: 'Make my site faster', prompt: 'Start this project, open it in Chrome and record how its start page loads. Tell me what makes it slow, the biggest problem first, and what you would change.' },
      { title: 'Find failing requests', prompt: 'Start this project and open its main pages in Chrome. List every error in the console and every request that fails, and say where each one comes from.' }
    ],
    runs: 'A program from Google on this computer, started by Claude Code. The first start downloads it.',
    sends: 'It asks npm now and then whether there is a newer version. Google\'s usage statistics are switched off here.',
    needs: ['node', 'chrome'],
    note: 'Playwright is the better first choice. Add this one when you work on speed.'
  },
  {
    id: 'context7', name: 'Context7', maker: 'Upstash', version: '1.0.0', read: '2026-12-28',
    source: 'https://github.com/upstash/context7',
    about: 'Current documentation of thousands of libraries, so Claude doesn\'t rely on what it remembers.',
    server: { type: 'http', url: 'https://mcp.context7.com/mcp' }, also: '@upstash/context7-mcp',
    use: 'Claude looks things up by itself when it writes code with a library.',
    tries: [
      { title: 'Check my code against the docs', prompt: 'Look up the current documentation of the main libraries this project uses, in the versions it uses. Tell me where our code does something outdated or discouraged. Change nothing yet.' }
    ],
    runs: 'Nothing on this computer. It is a website that Claude Code asks.',
    sends: 'The questions Claude writes, such as "Next.js: how do I cache a page", go to Upstash. They ask Claude to leave out private code and passwords, but nothing checks that.',
    needs: [],
    note: 'Its answers come live from their website, so nobody can check them in advance.'
  },
  {
    ...anthropic('frontend-design', '1.1.1'), name: 'Frontend design',
    about: 'Pages with a look of their own, instead of the one every AI makes.',
    use: 'Claude uses it by itself when it designs a page or a part of one.',
    tries: [
      { title: 'Give my site a new look', prompt: 'Look at the start page of this project and give it a new design that fits what it is about. Keep the content and everything that works. Show me your idea first.' },
      { title: 'Design a new page', prompt: 'Design and build this page, in the style of the project: ' }
    ]
  },
  {
    ...anthropic('feature-dev', '1.0.1'), name: 'Feature development',
    about: 'Larger features, step by step: understand the code, ask you, plan, build, check.',
    use: 'Start your message with /feature-dev:feature-dev and say what you want.',
    tries: [{ title: 'Build a feature', prompt: '/feature-dev:feature-dev ' }],
    needs: ['git'],
    note: 'It starts 7 to 9 helper agents for each feature, so it uses much more of your plan than a normal message.'
  },
  {
    ...anthropic('playground', 'c9308d8'), name: 'Playground',
    about: 'A small page with sliders and buttons to try out ideas, which then writes the message for Claude.',
    use: 'Ask for a playground about something.',
    tries: [
      { title: 'Try out a design', prompt: 'Make a playground for the main button of this project, so I can try colors, sizes and corners and copy the result.' },
      { title: 'See how my code fits together', prompt: 'Make a playground with a map of this project: its main parts and how they connect.' }
    ],
    runs: 'Nothing of its own. Claude writes one page and opens it in your browser.'
  },
  {
    ...anthropic('pdf', '719bc4d', SKILLS), name: 'PDF files',
    about: 'Reads, joins, splits, fills in and makes PDF files.',
    use: 'Claude uses it by itself when a PDF is involved. Type @ in a message to choose the file.',
    tries: [
      { title: 'Get the numbers out of a PDF', prompt: 'Read the tables in this PDF and save them as a CSV file: ' },
      { title: 'Fill in a form', prompt: 'Look at this PDF form and tell me what it asks for. Then fill in a copy with what I tell you: ' }
    ],
    runs: 'Small Python programs that come with it. Claude may also want to install free Python packages, and asks you first.',
    sends: 'Nothing. Packages come from the Python package site.', needs: ['python'],
    note: 'Scanned PDFs need more programs. Claude says which.'
  },
  {
    ...anthropic('xlsx', '719bc4d', SKILLS), name: 'Excel files',
    about: 'Reads, cleans up, changes and makes Excel and CSV files, with formulas.',
    use: 'Claude uses it by itself when a table is involved. Type @ in a message to choose the file.',
    tries: [
      { title: 'Understand a table', prompt: 'Tell me what is in this file, what stands out, and what looks wrong. Change nothing: ' },
      { title: 'Clean up a table', prompt: 'Make a clean copy of this table: the same format in each column, no empty or double rows. Keep the original as it is and list what you changed: ' }
    ],
    runs: 'Small Python programs that come with it. To calculate formulas they start LibreOffice, if you have it. Claude may also want to install free Python packages, and asks you first.',
    sends: 'Nothing. Packages come from the Python package site.', needs: ['python'],
    note: 'Keep a copy of a file that matters, because it can be changed in place. Calculating formulas needs LibreOffice and does not work on Windows. Excel does it when you open the file.'
  }
]

export const byName = (id: string): CatalogItem | undefined => CATALOG.find((c) => c.id === id)

// ---- What Claude Code has ----

export interface Added {
  /** "playwright@claudus": the name and the list it came from. */
  id: string
  name: string
  from: string
  version: string
  on: boolean
  error?: string
}
export const isPluginId = (id: unknown): id is string => typeof id === 'string' && /^\w[\w.-]*@\w[\w.-]*$/.test(id)

interface Row { id: string; name: string; from: string; scope: string; on: boolean; at: string; path: string; servers: Record<string, unknown>; version: string; error?: string }
/** Reads the answer of "claude plugin list --json". Parts of Claude Code itself are left out. */
function rows(json: string): Row[] {
  let all: unknown
  try {
    all = JSON.parse(json)
  } catch {
    all = undefined
  }
  if (!Array.isArray(all)) throw new Error('Claude Code did not say which tools it has.')
  return all.flatMap((p) => {
    if (!isPluginId(p?.id)) return []
    const [name, from] = p.id.split('@')
    if (from === 'builtin') return []
    const text = (v: unknown): string => (typeof v === 'string' ? v : '')
    return [{
      id: p.id, name, from, scope: text(p.scope), at: text(p.projectPath), path: text(p.installPath), servers: record(p.mcpServers),
      // Asked from outside the project, "enabled" says no for what is on in it.
      on: (p.projectPath ? (p.projectEnabled ?? p.enabled) : p.enabled) === true,
      version: p.version === 'unknown' ? '' : text(p.version), error: Array.isArray(p.errors) ? text(p.errors[0]) || undefined : undefined
    }]
  })
}
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** What was added for every project. This window can turn it off and remove it. */
export const parseAdded = (json: string): Added[] =>
  rows(json).flatMap(({ id, name, from, scope, version, on, error }) => (scope === 'user' ? [{ id, name, from, version, on, error }] : []))

// ---- What Claude has from elsewhere ----

/**
 * Something from this list that Claude has without this window. Only that, and where it is: its settings can hold a password.
 * account: from claude.ai. yours: added by hand. plugin: part of one with another name. project: only in the open project.
 */
export interface Found { id: string; where: 'account' | 'yours' | 'plugin' | 'project'; from: string }

const packageOf = (s: Server): string => ('args' in s ? s.args.find((a) => !a.startsWith('-'))!.replace(/(?<=.)@.*$/, '') : '')
const hostOf = (url: unknown): string => {
  try {
    return new URL(String(url)).host
  } catch {
    return ''
  }
}
/** The tool that a server is, whoever added it: by its name, by the program it starts, or by its address. */
export function serverItem(name: string, config: unknown): string | undefined {
  const { command, args, url } = record(config)
  const line = [command, ...(Array.isArray(args) ? args : [])].filter((w) => typeof w === 'string').join(' ').replaceAll('\\', '/')
  const starts = (program: string): boolean => line.split(/\s+/).some((w) => new RegExp(`(?:^|/)${program}(?:[@/]|$)`).test(w))
  return CATALOG.find((c) => c.server && (
    c.id === name.toLowerCase() || [packageOf(c.server), c.also ?? ''].some((p) => p && starts(p)) || ('url' in c.server && hostOf(url) === hostOf(c.server.url))
  ))?.id
}
export const serverItems = (servers: unknown, off: string[] = []): string[] =>
  Object.entries(record(servers)).flatMap(([name, config]) => (off.includes(name) ? [] : (serverItem(name, config) ?? [])))

/** Plugins that are on and can bring something from this list, except for what "parseAdded" says already. path: where their files are. */
export function parseOthers(json: string, isHere: (path: string) => boolean): { name: string; list: string; where: 'plugin' | 'project'; path: string; items: string[] }[] {
  return rows(json).flatMap(({ name, from, scope, on, at, path, servers }) => {
    if (!on || (at && !isHere(at))) return []
    const own = scope === 'user' ? [] : CATALOG.filter((c) => c.id === name).map((c) => c.id)
    const items = [...new Set([...own, ...serverItems(servers)])].filter((id) => scope !== 'user' || id !== name)
    return [{ name, list: from, where: at ? 'project' as const : 'plugin' as const, path, items }]
  })
}

/** The list in the form Claude Code reads. */
export function marketplace(platform: string, hasChrome: boolean): object {
  const start = (id: string, s: Server): Server => {
    if (!('command' in s) || platform !== 'win32') return s
    // npx is a script there, which only cmd can start. And every Windows has Edge.
    return { command: 'cmd', args: ['/c', s.command, ...s.args, ...(id === 'playwright' && !hasChrome ? ['--browser', 'msedge'] : [])] }
  }
  return {
    name: 'claudus',
    description: 'Tools and skills from the Extensions window of Claudus',
    owner: { name: 'Claudus' },
    plugins: CATALOG.map((c) => ({
      name: c.id, description: c.about, version: c.version, author: { name: c.maker }, homepage: c.source, source: `./${c.id}`,
      ...(c.server ? { strict: false, mcpServers: { [c.id]: start(c.id, c.server) } } : {})
    }))
  }
}

/** What an item needs and this computer doesn't have. */
export function missing(item: CatalogItem, parts: Part[], platform: string): PartId[] {
  return item.needs.filter((id) => {
    if (id === 'chrome' && item.id === 'playwright' && platform === 'win32') return false
    const part = parts.find((p) => p.id === id)
    return part && (!part.version || outdated(part))
  })
}
export function outdated({ id, version }: Part): boolean {
  const oldest = PARTS.find((p) => p.id === id)?.oldest
  const [major, minor = 0] = version.split('.').map(Number)
  return !!oldest && !!version && (major < oldest[0] || (major === oldest[0] && minor < oldest[1]))
}
