import { net } from 'electron'
import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { parseLines } from '../shared/chat'
import { edited, filesOf, hostsIn, needsClaude, type PageFile } from '../shared/pages'
import { isRemote, lookOf, type Look } from '../shared/paths'
import type { View } from '../shared/types'
import { checkRoot, isInside } from './roots'

/**
 * Pictures, PDFs and pages in a tab, served from view://<id>/. Only what the person opened has an id, and each page has an
 * origin of its own: it can't reach the app, another page, or a file that is not one of its parts.
 */
interface Shown {
  look: Look
  /** Its name in the address. */
  name: string
  /** The one file, and for a page the folder that its parts may come from. */
  path?: string
  base?: string
  /** A page from the conversation, by the names of its files. */
  files?: Map<string, PageFile>
  online: boolean
}
const shown = new Map<string, Shown>()

const MB = 1024 * 1024
const MOST: Record<Look, number> = { image: 100 * MB, pdf: 300 * MB, page: 25 * MB, markdown: 4 * MB }
/** What a page can be made of. Data files are not in it: a page opened from a disk can't read them in a browser either. */
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  pdf: 'application/pdf', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm'
}
const typeOf = (name: string): string | undefined => TYPES[/\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '']
const idOf = (what: string): string => createHash('sha256').update(what).digest('hex').slice(0, 40)
const urlOf = (id: string, name: string, at: number): string => `view://${id}/${name.split('/').map(encodeURIComponent).join('/')}?v=${Math.round(at)}`

/** What a page needs, by the last change of its file. */
const known = new Map<string, { at: number; hosts: string[]; cloud: boolean }>()

export async function file(root: string, path: string): Promise<View> {
  if (typeof path !== 'string' || !path || path.includes('\0')) throw new Error('That is not a path')
  const full = isAbsolute(path) ? path : join(checkRoot(root), path)
  // Asking for a file on another computer would send it the person's login on Windows.
  if (isRemote(full)) throw new Error('That is not a path on this computer')
  const real = await realpath(full).catch(() => { throw new Error('It is not there any more') })
  const look = lookOf(real)
  const info = await stat(real)
  if (!look || isRemote(real) || !info.isFile()) throw new Error("This file can't be shown here")
  if (info.size > MOST[look]) throw new Error(`This file is over ${MOST[look] / MB} MB, so it is not opened here`)
  const id = idOf(real)
  const project = root && (await realpath(checkRoot(root)))
  const inside = !!project && isInside(project, real)
  // The app draws Markdown itself. A file of the project is read like every other text there.
  if (look === 'markdown') return { id, look, url: '', size: info.size, at: info.mtimeMs, hosts: [], online: false, cloud: false, ...(inside ? {} : { text: await textOf(real) }) }
  const base = inside ? project : dirname(real)
  const name = look === 'page' ? relative(base, real).split(sep).join('/') : basename(real)
  let needs = known.get(id)
  if (look === 'page' && needs?.at !== info.mtimeMs) {
    const html = await readFile(real, 'utf8')
    known.set(id, (needs = { at: info.mtimeMs, hosts: hostsIn(html), cloud: needsClaude(html) }))
  }
  const online = shown.get(id)?.online ?? false
  shown.set(id, { look, name, path: real, base, online })
  return { id, look, url: urlOf(id, name, info.mtimeMs), size: info.size, at: info.mtimeMs, hosts: needs?.hosts ?? [], online, cloud: needs?.cloud ?? false }
}

async function textOf(real: string): Promise<string> {
  const data = await readFile(real)
  if (data.subarray(0, 8000).includes(0)) throw new Error('This is a binary file')
  return data.toString('utf8')
}

async function content(f: PageFile): Promise<Buffer> {
  if (f.text !== undefined) return Buffer.from(f.text)
  if (!f.path || !isAbsolute(f.path) || isRemote(f.path)) throw new Error('Not here')
  const real = await realpath(f.path)
  if (isRemote(real) || (await stat(real)).size > MOST.page) throw new Error('Not here')
  const data = await readFile(real)
  return f.edits?.length ? Buffer.from(edited(data.toString('utf8'), f.edits)) : data
}

/** A page that Claude published, as it is in the conversation and on this computer. */
export async function page(entries: ReturnType<typeof parseLines>, use: string): Promise<View> {
  const { url, files } = filesOf(entries, use)
  const start = files.get('index.html')
  const html = start && (await content(start).catch(() => undefined))
  if (!html) throw new Error('This page is only on claude.ai. Its files are not on this computer any more.')
  const text = html.toString('utf8')
  // Every version of it has the same id, so what the page remembers stays with it.
  const id = idOf(url)
  const at = Date.now()
  const online = shown.get(id)?.online ?? false
  shown.set(id, { look: 'page', name: 'index.html', files, online })
  return { id, look: 'page', url: urlOf(id, 'index.html', at), size: html.length, at, hosts: hostsIn(text), online, cloud: needsClaude(text) }
}

export function allow(id: string): void {
  const s = shown.get(id)
  if (s?.look === 'page') s.online = true
}

function rules(id: string, online: boolean): string {
  const own = `view://${id}`
  const web = online ? ' https:' : ''
  return [
    "default-src 'none'", `script-src ${own} 'unsafe-inline' 'unsafe-eval' blob:${web}`, `style-src ${own} 'unsafe-inline'${web}`,
    `img-src ${own} data: blob:${web}`, `font-src ${own} data:${web}`, `media-src ${own} data: blob:${web}`, 'worker-src blob:',
    `connect-src data: blob:${online ? ' https: wss:' : ''}`, "form-action 'none'", "base-uri 'none'", "frame-src 'none'", "object-src 'none'"
  ].join('; ')
}

const NOT_FOUND = (): Response => new Response('Not found', { status: 404 })
/** Hidden files and folders are no part of a page, unless the page itself is in there. */
function isPart(s: Shown, name: string): boolean {
  const own = dirname(s.name) === '.' ? '' : `${dirname(s.name)}/`
  const rest = own && name.startsWith(own) ? name.slice(own.length) : name
  return !rest.split('/').some((x) => x.startsWith('.'))
}

export async function serve(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url)
    const s = shown.get(url.hostname)
    const name = decodeURIComponent(url.pathname.slice(1))
    const type = typeOf(name)
    if (!s || !type || (s.look !== 'page' && name !== s.name)) return NOT_FOUND()
    const headers: Record<string, string> = {
      'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      // The PDF reader brings its own rules.
      ...(s.look === 'pdf' ? {} : { 'Content-Security-Policy': s.look === 'page' ? rules(url.hostname, s.online) : "default-src 'none'; style-src 'unsafe-inline'; img-src data:" })
    }
    if (s.files) {
      const f = s.files.get(name)
      return f ? new Response(new Uint8Array(await content(f)), { headers }) : NOT_FOUND()
    }
    let real = s.path!
    if (name !== s.name) {
      real = await realpath(join(s.base!, name.split('/').join(sep)))
      if (!isPart(s, name) || !isInside(s.base!, real) || !typeOf(real)) return NOT_FOUND()
    }
    const res = await net.fetch(pathToFileURL(real).toString())
    return new Response(res.body, { headers })
  } catch {
    return NOT_FOUND()
  }
}
