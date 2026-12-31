/** A web page in a tab. The page itself belongs to the main process. This is what the window knows about it. */
export interface WebTab {
  id: string
  /** Empty while the person has not said where to go. */
  url: string
  title: string
  loading: boolean
  back: boolean
  forward: boolean
  /** Why it can't be shown. */
  error: string
  /** It is looked for again and again, because a server on this computer often starts a moment later. */
  waits: boolean
  /** The one of them that was looked at last. */
  top: boolean
}
/** What is kept of it for the next start. */
export type Kept = Pick<WebTab, 'url' | 'title' | 'top'>

const LOOPBACK = /^(?:localhost|.+\.localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\])$/i
const NEAR = /^(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|[^.]+|.+\.(?:local|lan|internal|test|home\.arpa))$/i
/** On this computer. */
export const isHere = (url: string): boolean => URL.canParse(url) && LOOPBACK.test(new URL(url).hostname)
/** Others on the way can read and change what a page like this says. */
export const isOpen = (url: string): boolean => /^http:/i.test(url) && !isHere(url)

/** A web address, whole and without a name or password in it. Undefined for everything else. */
export function clean(url: string): string | undefined {
  if (!/^https?:\/\//i.test(url) || url.length > 8000 || !URL.canParse(url)) return undefined
  const u = new URL(url)
  u.username = u.password = ''
  return u.href
}

/** What someone typed as an address, such as "localhost:3000" or "example.com/docs". Undefined when it is none. */
export function toAddress(typed: string): string | undefined {
  const s = typed.trim()
  if (!s || /\s/.test(s) || s.length > 8000) return undefined
  if (/^https?:\/\//i.test(s)) return URL.canParse(s) ? new URL(s).href : undefined
  // A port alone is one on this computer.
  const at = /^:\d{2,5}(?:[/?#]|$)/.test(s) ? `localhost${s}` : s
  // "javascript:", "file:" and the like are no websites. "localhost:3000" only looks like one of those.
  if (/^[a-z][a-z\d+.-]*:(?!\d{1,5}(?:[/?#]|$))/i.test(at) || !/^(?:\[[\da-f:.]+\]|[^\s/?#:@[\]]+)(?::\d{1,5})?(?:[/?#]|$)/i.test(at)) return undefined
  if (/^\.|\.\./.test(at.split(/[/?#]/)[0]) || !URL.canParse(`http://${at}`)) return undefined
  const u = new URL(`http://${at}`)
  const here = LOOPBACK.test(u.hostname)
  // One word is something to search for, unless more of it looks like an address.
  if (!here && !u.hostname.includes('.') && !u.hostname.startsWith('[') && !/[:/]/.test(at)) return undefined
  if (!here && !NEAR.test(u.hostname)) u.protocol = 'https:'
  return u.href
}

/** The part that says whose page it is, and the rest. */
export function partsOf(url: string): [host: string, rest: string] {
  if (!URL.canParse(url)) return ['', url]
  const u = new URL(url)
  if (!u.host) return ['', url]
  const rest = u.pathname + u.search + u.hash
  return [u.host, rest === '/' ? '' : rest]
}
/** An address in a question. The end of its host says whose it is, so that stays in sight, however long someone made the rest. */
export function brief(url: string): string {
  if (!URL.canParse(url)) return url.slice(0, 90)
  const u = new URL(url)
  const host = u.host.length > 60 ? `…${u.host.slice(-59)}` : u.host
  const rest = u.pathname + u.search + u.hash
  const room = 84 - host.length
  return `${u.protocol}//${host}${rest.length > room ? `${rest.slice(0, room)}…` : rest}`
}
/** Text from a page as someone reads it: without keys for a terminal, and without signs that can't be seen but that Claude would read. */
export const plain = (text: string): string => text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e007f}]/gu, '')
export const nameOf = (t: Pick<WebTab, 'url' | 'title'>): string => t.title.trim() || partsOf(t.url)[0] || t.url || 'New page'

/** code: a number of Chromium, all of them are below zero. */
export function whyNot(code: number, said: string, url: string): string {
  const host = partsOf(url)[0] || url
  if (code === -102) return isHere(url) ? `Nothing answers at ${host}. Is its server running?` : `${host} does not answer.`
  if (code === -105 || code === -137) return `There is no ${host}, or this computer is offline.`
  if (code === -106 || code === -21) return 'This computer is not connected to the internet.'
  if (code === -7 || code === -118) return `${host} takes too long to answer.`
  if (code === -107 || code === -113) return `${host} has no secure connection. If it is one of your own, start its address with http://.`
  if (code <= -200 && code > -300) return `Nobody can vouch for ${host}: its certificate is not valid here. So the page is not shown.`
  if (code === -310) return `${host} leads from one address to the next without an end.`
  if (code === -100 || code === -101 || code === -324) return `${host} ended the connection without an answer.`
  return `${host} can't be shown${said ? ` (${said.replace(/^ERR_/, '').replaceAll('_', ' ').toLowerCase()})` : ''}.`
}
