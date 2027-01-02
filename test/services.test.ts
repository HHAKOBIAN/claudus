import { describe, expect, it } from 'vitest'
import { buildChat } from '../src/shared/chat'
import { connectionName, connectionOf, isSignedIn, nameFor, otherConnections, parseConnections, refusedAddress, serviceById, SERVICES, signInError, signInPage, type Connection } from '../src/shared/services'

const LIST = `Checking MCP server health…

claude.ai Gmail: https://gmailmcp.googleapis.com/mcp/v1 - ✔ Connected
claude.ai Google Calendar: https://calendarmcp.googleapis.com/mcp/v1 - ! Needs authentication
claude.ai Team wiki: https://wiki.example.com/mcp - ✔ Connected
plugin:stripe:stripe: https://mcp.stripe.com (HTTP) - ! Needs authentication
stripe-shop: https://mcp.stripe.com/?key=secret (HTTP) - ✔ Connected
figma: https://mcp.figma.com/mcp (HTTP) - ✘ Failed to connect
old: https://old.example.com/sse (SSE) - ⊘ Disabled for this project
later: https://later.example.com/mcp (HTTP) - ? Not checked
playwright: npx @playwright/mcp@latest - ✔ Connected
plugin:context7:context7: https://mcp.context7.com/mcp (HTTP) - ✔ Connected
`
const all = parseConnections(LIST)
const service = (id: string) => serviceById(id)!

describe('what Claude Code is connected to', () => {
  it('reads name, state and where it comes from', () => {
    expect(all.find((c) => c.name === 'claude.ai Gmail')).toEqual({ name: 'claude.ai Gmail', host: 'gmailmcp.googleapis.com', from: 'account', link: 'connected' })
    expect(all.find((c) => c.name === 'plugin:stripe:stripe')).toEqual({ name: 'plugin:stripe:stripe', host: 'mcp.stripe.com', from: 'plugin', link: 'sign-in' })
    expect(all.find((c) => c.name === 'figma')?.link).toBe('failed')
    expect(all.find((c) => c.name === 'old')?.link).toBe('off')
  })
  it('leaves out programs on this computer and what was not checked', () => {
    expect(all.map((c) => c.name)).not.toContain('playwright')
    expect(all.map((c) => c.name)).not.toContain('later')
    expect(parseConnections('No MCP servers configured. Use `claude mcp add` to add a server.')).toEqual([])
  })
  it('keeps no more of an address than the host, because it can hold a key', () => {
    expect(JSON.stringify(all)).not.toContain('secret')
  })
  it('takes the one that works, when a service is there more than once', () => {
    expect(connectionOf(all, service('stripe'))?.name).toBe('stripe-shop')
    expect(connectionOf(all.filter((c) => c.name !== 'stripe-shop'), service('stripe'))?.name).toBe('plugin:stripe:stripe')
    expect(connectionOf(all, service('notion'))).toBeUndefined()
  })
  it('knows a connector of the account by its name, also at a new address', () => {
    const moved: Connection = { name: 'claude.ai Google Drive', host: 'new.example.com', from: 'account', link: 'connected' }
    expect(connectionOf([moved], service('drive'))).toBe(moved)
  })
  it('shows the others, but not the tools that have a place of their own', () => {
    expect(otherConnections(all).map(connectionName)).toEqual(['Team wiki', 'old'])
  })
})

describe('the services of the list', () => {
  it('have one id, a safe address and a page about them', () => {
    expect(new Set(SERVICES.map((s) => s.id)).size).toBe(SERVICES.length)
    for (const s of SERVICES) {
      if (s.url) expect(refusedAddress(s.url)).toBe('')
      expect(s.docs).toMatch(/^https:\/\//)
      expect(s.hosts.length).toBeGreaterThan(0)
      expect(s.about.length, s.about).toBeLessThanOrEqual(30)
    }
  })
  it('are recognized when Claude Code lists them, also with a part that says to only read', () => {
    for (const s of SERVICES.filter((s) => s.url)) expect(connectionOf(parseConnections(`mine: ${s.url} (HTTP) - ✔ Connected`), s)?.link).toBe('connected')
    expect(connectionOf(parseConnections('supabase: https://mcp.supabase.com/mcp?read_only=true (HTTP) - ✔ Connected'), service('supabase'))?.link).toBe('connected')
  })
})

describe('an address of your own', () => {
  it('has to be safe', () => {
    for (const ok of ['https://mcp.example.com/mcp', 'http://localhost:3000/mcp', 'http://127.0.0.1:3000']) expect(refusedAddress(ok)).toBe('')
    for (const bad of ['mcp.example.com', 'http://mcp.example.com', 'http://localhost.example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'https://me:secret@mcp.example.com', '--help', '']) expect(refusedAddress(bad), bad).not.toBe('')
  })
  it('gives a name that Claude Code takes', () => {
    expect(nameFor('https://mcp.example.com/mcp')).toBe('example')
    expect(nameFor('https://ai.todoist.net/mcp')).toBe('todoist')
    expect(nameFor('https://shop.example.co.uk/mcp')).toBe('example')
    expect(nameFor('https://mcp.supabase.com/mcp?read_only=true')).toBe('supabase')
    expect(nameFor('not an address')).toBe('')
  })
})

describe('what Claude Code says while someone signs in', () => {
  const page = 'https://mcp.example.com/authorize?response_type=code&redirect_uri=http%3A%2F%2Flocalhost%3A6%2Fcallback'
  const said = `Starting authentication for "x"…\r\nVisit this URL to authorize:\r\n  \x1b]8;;${page}\x07\x1b[94m${page}\x1b[39m\x1b]8;;\x07\r\n\r\nWaiting for authorization… (^C to cancel)\r\n\x1b[1G\x1b[0JOr paste the redirect URL here: \x1b[33G`
  it('finds the page, once all of it is there', () => {
    expect(signInPage(said)).toBe(page)
    expect(signInPage(said.slice(0, said.lastIndexOf('redirect_uri')))).toBe('')
    expect(signInPage('Visit this URL to authorize:\r\n  http://mcp.example.com/authorize\r\n')).toBe('')
  })
  it('tells how it ended', () => {
    expect(isSignedIn(said)).toBe(false)
    expect(isSignedIn(`${said}\r\nAuthenticated with "x". Its tools are now available in Claude Code.\r\n`)).toBe(true)
    expect(signInError(`${said}\x1b[0m\x1b[31mCouldn't complete authentication for "x": OAuth error: access_denied\x1b[39m\r\n\r\n`)).toBe('Couldn\'t complete authentication for "x": OAuth error: access_denied')
  })
})

describe('what the chat says when Claude uses one', () => {
  const used = (name: string) => {
    const [item] = buildChat([{ type: 'assistant', uuid: 'a', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name, input: {} }] } }]).items
    return item?.kind === 'tool' ? `${item.tool.verb} ${item.tool.target}` : ''
  }
  it('names the service first, and the step in plain words', () => {
    expect(used('mcp__claude_ai_Gmail__search_threads')).toBe('Used Gmail: search threads')
    expect(used('mcp__claude_ai_Google_Calendar__list_events')).toBe('Used Google Calendar: list events')
    expect(used('mcp__plugin_stripe_stripe__search_stripe_documentation')).toBe('Used Stripe: search stripe documentation')
    expect(used('mcp__weather__forecast')).toBe('Used weather: forecast')
    expect(used('mcp__notion__notion-update-page')).toBe('Used Notion: update page')
  })
})
