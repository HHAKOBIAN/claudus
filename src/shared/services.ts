import { serverItem } from './catalog'

/**
 * Services on the internet that Claude can use with the sign-in of the person: mail, calendar, payments and so on.
 * Claude Code connects to them and keeps the sign-in. Claudus only tells it which one, and opens the page to sign in.
 */
export interface Service {
  id: string
  name: string
  about: string
  /** Where Claude Code reaches it. Without one, its maker only lets in apps it knows, and it is connected on claude.ai. */
  url?: string
  hosts: string[]
  color: string
  docs: string
  /** What Claude can do there. */
  can: string
  tries: { title: string; prompt: string }[]
  note?: string
}

const direct = (id: string, url: string): Pick<Service, 'id' | 'url' | 'hosts'> => ({ id, url, hosts: [new URL(url).host] })

/** Each of them was looked up in the documentation of its maker, and its sign-in was tried with Claude Code. */
export const SERVICES: Service[] = [
  {
    id: 'gmail', name: 'Gmail', hosts: ['gmailmcp.googleapis.com', 'gmail.mcp.claude.com'], color: '#ea4335', docs: 'https://claude.com/docs/connectors/google/gmail',
    about: 'Find, read and write mail.',
    can: 'Search and read your mail, write drafts, send and answer, sort with labels, and move mails to the trash.',
    tries: [
      { title: 'See what needs an answer', prompt: 'Look through my mail of the last three days and list what still needs an answer from me, the most urgent first. Send and change nothing.' },
      { title: 'Write an answer', prompt: 'Find the mail I describe and write an answer as a draft. Do not send it.\n\nThe mail, and what to answer: ' }
    ],
    note: 'Mails are written by other people. One of them can contain text that tries to give Claude orders, so look at what Claude wants to do before you allow it.'
  },
  {
    id: 'calendar', name: 'Google Calendar', hosts: ['calendarmcp.googleapis.com', 'gcal.mcp.claude.com'], color: '#4285f4', docs: 'https://claude.com/docs/connectors/google/calendar',
    about: 'See and plan appointments.',
    can: 'See your appointments and free times, add, change and delete them, and answer invitations.',
    tries: [
      { title: 'See my week', prompt: 'Show me my appointments of the next seven days. Tell me where two are at the same time, and where I have at least two free hours to work. Change nothing.' },
      { title: 'Plan time for a task', prompt: 'Find free time in my calendar this week for the task I describe, and suggest when to do it. Ask me before you add anything.\n\nThe task and how long it takes: ' }
    ],
    note: 'Google can write to the guests of an appointment when it changes. Say so if nobody should get a mail.'
  },
  {
    id: 'drive', name: 'Google Drive', hosts: ['drivemcp.googleapis.com'], color: '#1fa463', docs: 'https://claude.com/docs/connectors/google/drive',
    about: 'Find and read documents.',
    can: 'Search and read your files, and create new ones. Files that Claude did not make can\'t be renamed, moved or deleted by it.',
    tries: [{ title: 'Work from a document', prompt: 'Find the document I describe in my Google Drive, read it, and compare it with what this project does. List what differs.\n\nThe document: ' }]
  },
  {
    id: 'slack', name: 'Slack', hosts: ['mcp.slack.com'], color: '#7c3085', docs: 'https://claude.com/docs/connectors/slack',
    about: 'Search messages and files.',
    can: 'Search and read the messages and files you can see. Where your workspace allows it, also write messages as you.',
    tries: [{ title: 'Catch up', prompt: 'Read the Slack channel I name since yesterday. Tell me what was decided, what is open, and what somebody wants from me. Write nothing there.\n\nThe channel: ' }],
    note: 'Claude lists it for the plans Team and Enterprise. An owner there has to switch it on, and Slack needs the app "Claude".'
  },
  {
    ...direct('stripe', 'https://mcp.stripe.com'), name: 'Stripe', color: '#635bff', docs: 'https://docs.stripe.com/mcp',
    about: 'See payments and customers.',
    can: 'Look up payments, customers, subscriptions and invoices, search Stripe\'s documentation, and create or change things, such as products and prices.',
    tries: [
      { title: 'Check my integration', prompt: 'Look at how this project uses Stripe, and compare it with Stripe\'s current documentation. List what is missing or outdated, the most important first. Change nothing yet.' },
      { title: 'Find out about a payment', prompt: 'Find this payment in Stripe and tell me what happened to it. Change nothing.\n\nThe customer, amount or date: ' }
    ],
    note: 'When you sign in, you choose the account and what Claude may do there. A sandbox is best to start with, because no real money moves. Stripe asks you to sign in again every 14 days.'
  },
  {
    ...direct('notion', 'https://mcp.notion.com/mcp'), name: 'Notion', color: '#8b8b8b', docs: 'https://developers.notion.com/guides/mcp/get-started-with-mcp',
    about: 'Read and write your pages.',
    can: 'Search and read what you can see in Notion, and create and change pages, databases and comments.',
    tries: [
      { title: 'Build from a page', prompt: 'Read the Notion page I name and make a plan for how to build it in this project. Ask me what is not clear.\n\nThe page: ' },
      { title: 'Write down what changed', prompt: 'Write a short Notion page about what changed in this project in the last week, for people who do not read code. Show me the text before you create the page.' }
    ]
  },
  {
    ...direct('linear', 'https://mcp.linear.app/mcp'), name: 'Linear', color: '#5e6ad2', docs: 'https://linear.app/docs/mcp',
    about: 'Work on your issues.',
    can: 'Find and read issues, projects and comments, and create and change them.',
    tries: [
      { title: 'Work on an issue', prompt: 'Read the Linear issue I name with its comments, and make a plan for it in this project. Start when I agree.\n\nThe issue: ' },
      { title: 'See what is next', prompt: 'List my open Linear issues, the most important first, and say which of them belong to this project. Change nothing.' }
    ]
  },
  {
    ...direct('atlassian', 'https://mcp.atlassian.com/v2/mcp'), name: 'Jira and Confluence', color: '#1868db', docs: 'https://support.atlassian.com/atlassian-ai-gateway/docs/get-started-with-the-atlassian-remote-mcp-server/',
    about: 'Work on tasks and pages.',
    can: 'Find and read tasks and pages you can see, and create and change them.',
    tries: [{ title: 'Work on a task', prompt: 'Read the Jira task I name with its comments, and make a plan for it in this project. Start when I agree.\n\nThe task: ' }],
    note: 'In a company, an administrator may have to allow it first.'
  },
  {
    ...direct('sentry', 'https://mcp.sentry.dev/mcp'), name: 'Sentry', color: '#8f61d6', docs: 'https://docs.sentry.io/product/sentry-mcp/',
    about: 'Find out why your app fails.',
    can: 'Read errors with everything Sentry knows about them, and change their state.',
    tries: [{ title: 'Fix the most frequent error', prompt: 'Look up in Sentry which error of this project happened most often in the last seven days. Find its cause in the code, explain it, and suggest a fix.' }]
  },
  {
    ...direct('figma', 'https://mcp.figma.com/mcp'), name: 'Figma', color: '#f24e1e', docs: 'https://developers.figma.com/docs/figma-mcp-server/',
    about: 'Build what is in a design.',
    can: 'Read designs with their sizes, colors and texts, and also create and change designs.',
    tries: [{ title: 'Build a design', prompt: 'Build this Figma design in this project, with the components and styles that are here already. Compare the result with the design.\n\nThe link to the design: ' }],
    note: 'How often Claude can ask depends on your Figma plan.'
  },
  {
    ...direct('vercel', 'https://mcp.vercel.com'), name: 'Vercel', color: '#8b8b8b', docs: 'https://vercel.com/docs/agent-resources/vercel-mcp',
    about: 'See why a deployment failed.',
    can: 'See projects, deployments and their logs, search Vercel\'s documentation, and change things if you allow it when you sign in.',
    tries: [{ title: 'Find out why it failed', prompt: 'Look at the last deployment of this project on Vercel. If it failed, find the cause in its log and fix it here. Do not deploy.' }]
  },
  {
    ...direct('supabase', 'https://mcp.supabase.com/mcp'), name: 'Supabase', color: '#2ba471', docs: 'https://supabase.com/docs/guides/ai-tools/mcp',
    about: 'Work with your database.',
    can: 'See projects, tables and logs, and run any SQL, which can also change and delete data.',
    tries: [{ title: 'Check my database', prompt: 'Look at the tables of the Supabase project I name. Tell me what is slow or not safe, such as tables without access rules. Change nothing.\n\nThe project: ' }],
    note: 'Use a project for tests. Supabase advises to connect one with real data only when a task needs it. To let Claude only read, connect https://mcp.supabase.com/mcp?read_only=true under "Another one" instead.'
  },
  {
    ...direct('cloudflare', 'https://mcp.cloudflare.com/mcp'), name: 'Cloudflare', color: '#f38020', docs: 'https://github.com/cloudflare/mcp',
    about: 'Manage domains and Workers.',
    can: 'Everything that you allow when you sign in, from reading DNS records to changing Workers.',
    tries: [{ title: 'Check a domain', prompt: 'Look at the DNS records and the security settings of this domain on Cloudflare. Tell me what is missing or risky. Change nothing.\n\nThe domain: ' }],
    note: 'Allow only what you need when you sign in. Reading is enough for most questions.'
  },
  {
    ...direct('airtable', 'https://mcp.airtable.com/mcp'), name: 'Airtable', color: '#fcb400', docs: 'https://support.airtable.com/articles/9897799762-using-the-airtable-mcp-server',
    about: 'Read and fill in your tables.',
    can: 'Read, create and change records, tables and comments in the bases you choose when you sign in.',
    tries: [{ title: 'Understand a base', prompt: 'Look at the Airtable base I name. Explain its tables and how they fit together, and tell me which records look wrong. Change nothing.\n\nThe base: ' }]
  },
  {
    ...direct('todoist', 'https://ai.todoist.net/mcp'), name: 'Todoist', color: '#e44332', docs: 'https://www.todoist.com/help/articles/using-todoist-mcp-with-claude-code-b1USJ4HB3',
    about: 'See your tasks and add some.',
    can: 'Read, create, change and complete tasks and projects.',
    tries: [{ title: 'Write down what is left', prompt: 'Look through this project for what is not finished, such as TODO comments. Show me the list, and add what I choose to Todoist.' }]
  }
]
export const serviceById = (id: string): Service | undefined => SERVICES.find((s) => s.id === id)

// ---- What Claude Code is connected to ----

export type Link = 'connected' | 'sign-in' | 'failed' | 'off'
/** Only this goes to the window. An address can hold a key, so there is no more of it than the host. */
export interface Connection {
  /** As Claude Code calls it, such as "claude.ai Gmail" or "plugin:stripe:stripe". */
  name: string
  host: string
  from: 'account' | 'plugin' | 'yours'
  link: Link
}
const linkOf = (says: string): Link | undefined =>
  /Needs authentication/i.test(says) ? 'sign-in' : /\bConnected\b/.test(says) ? 'connected' : /Disabled|Pending approval/i.test(says) ? 'off' : /Not checked/i.test(says) ? undefined : 'failed'

/** Reads what "claude mcp list" says. Programs on this computer are left out: those are tools, and not services. */
export function parseConnections(text: string): Connection[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const [, name, url, says] = /^(\S.*?): (https?:\/\/\S+)(?: \((?:HTTP|SSE)\))? - (.+)$/.exec(line) ?? []
    const link = says && linkOf(says)
    if (!link || !URL.canParse(url)) return []
    return [{ name, host: new URL(url).host, from: name.startsWith('claude.ai ') ? 'account' : name.startsWith('plugin:') ? 'plugin' : 'yours', link }]
  })
}

const LINKS: Link[] = ['connected', 'sign-in', 'failed', 'off']
const FROM: Connection['from'][] = ['yours', 'account', 'plugin']
const is = (c: Connection, s: Service): boolean => s.hosts.includes(c.host) || c.name === `claude.ai ${s.name}`
/** The same service can be there more than once, such as from the account and from a plugin. The one that works counts. */
export const connectionOf = (all: Connection[], s: Service): Connection | undefined =>
  all.filter((c) => is(c, s)).sort((a, b) => LINKS.indexOf(a.link) - LINKS.indexOf(b.link) || FROM.indexOf(a.from) - FROM.indexOf(b.from))[0]
/** What is connected and is not in the list above, nor one of the tools. */
export const otherConnections = (all: Connection[]): Connection[] =>
  all.filter((c) => !SERVICES.some((s) => is(c, s)) && !serverItem('', { url: `https://${c.host}` }))
export const connectionName = (c: Connection): string => (c.from === 'account' ? c.name.slice('claude.ai '.length) : c.from === 'plugin' ? c.name.split(':').pop()! : c.name)

// ---- Connecting ----

/** What someone wants to connect: one of the list, or an address of their own. */
export interface Own { name: string; url: string }
export type Wanted = { id: string } | Own

/** How a sign-in ended. browser: the rest happens on claude.ai, which does not tell when it is done. */
export type Ending = 'connected' | 'browser' | 'cancelled'

/** A name for the service at this address: "https://mcp.example.com/mcp" is "example". */
export function nameFor(url: string): string {
  const parts = URL.canParse(url) ? new URL(url).hostname.split('.').slice(0, -1).filter((p) => !/^(?:mcp|api|www|ai|app|server|co|com)$/.test(p)) : []
  return (parts.at(-1) ?? '').replace(/[^a-z\d-]/gi, '').slice(0, 40)
}
/** Why it can't be used, or nothing when it can. */
export function refusedAddress(url: string): string {
  if (!URL.canParse(url)) return 'This is not a full address. It starts with https://'
  const { protocol, hostname, username, password } = new URL(url)
  if (username || password) return 'Leave the password out of the address. You sign in with the browser.'
  return protocol === 'https:' || (protocol === 'http:' && isHere(hostname)) ? '' : 'Only addresses with https:// are safe enough for this.'
}
const isHere = (host: string): boolean => /^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(host)

// A terminal draws its text with these. Where it only jumps to another line, that line starts here too.
const plain = (said: string): string => said.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[\d;]*H/g, '\n').replace(/\x1b\[[\d;?]*[ -/]*[@-~]/g, '')
/** The page to sign in, as soon as Claude Code has said all of it. */
export function signInPage(said: string): string {
  const link = /(?:^|\s)(https?:\/\/\S+)[\r\n]/.exec(plain(said))?.[1] ?? ''
  return link && !refusedAddress(link) ? link : ''
}
/** What went wrong, in the words of Claude Code. */
export const signInError = (said: string): string =>
  plain(said).split(/[\r\n]+/).map((l) => l.replace(/^Or paste the redirect URL here:\s*/, '').trim()).findLast((l) => l && !/^https?:|^Waiting for/.test(l)) ?? ''
export const isSignedIn = (said: string): boolean => /\bAuthenticated with\b/.test(plain(said))
