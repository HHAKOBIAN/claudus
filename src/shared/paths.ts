/** Paths in an answer: which words can be one, and which files a person may want to have somewhere else. */
import { MARKDOWN } from './markdown'

/** Something that is really there. */
export interface Found {
  path: string
  /** From the folder on screen, with "/". Empty when it lies somewhere else. */
  inside: string
  dir: boolean
  size: number
  /** Last change, in ms. */
  at: number
  /** In a folder for temporary files, where Claude Code keeps what is not part of the project. */
  temp: boolean
}

const KNOWN = /^(?:Dockerfile|Containerfile|Makefile|Gemfile|Rakefile|Procfile|Brewfile|Jenkinsfile|Vagrantfile|Podfile|LICENSE|README|CHANGELOG|NOTICE)$/
/** Looking at one of these asks another computer, which on Windows also sends it the person's login. */
export const isRemote = (path: string): boolean => /^(?:[\\/]{2}|[\\/](?:net|Network)[\\/])/i.test(path)

/** A path as it is written in a text, without the line it points to: "src/price.ts:42" and "src/price.ts#L42". Empty when it can't be one. */
export function written(text: string): string {
  let s = text.trim().replace(/(?:#L?\d+(?:-L?\d+)?|(?::\d+){1,2}(?:-\d+)?)$/, '')
  if (/^file:\/\/\//i.test(s)) {
    try {
      s = decodeURIComponent(s.slice(7)).replace(/^\/(?=[A-Za-z]:)/, '')
    } catch {
      return ''
    }
  }
  // A colon is only right after the letter of a drive. Elsewhere it makes an address, a time or a label.
  if (!s || s.length > 500 || /[\u0000-\u001f<>|"*?`]/.test(s) || /:/.test(s.replace(/^[A-Za-z]:(?=[\\/])/, '')) || isRemote(s)) return ''
  if (/[\\/]/.test(s)) return /[^.~\\/]/.test(s) ? s : ''
  return /^[^\s].*\.[A-Za-z0-9]{1,10}$|^\.[\w-]+$/.test(s) || KNOWN.test(s) ? s : ''
}

const WORD = /[^\s"'`<>|*?(){}[\],;]+/g
/** In a sentence, only what looks like a path from start to end: "/tmp/x", "~/x", "./x", "C:\x" and "src/price.ts". */
const PLAIN = /^(?:(?:~|\.{1,2}|[A-Za-z]:)[\\/][^\\/:]|\/[^\\/:]+\/[^\\/:])[^:]*(?::\d+(?:[:-]\d+)?)?|^[\w.@-]+(?:\/[\w.@+-]+)*\/[\w.@+-]*\.\w{1,10}(?![\w/])(?::\d+(?:[:-]\d+)?)?/

/** Cuts a text at the paths in it: every second part may be one. */
export function atPaths(text: string): string[] {
  const out = ['']
  let from = 0
  for (const m of text.matchAll(WORD)) {
    const path = PLAIN.exec(m[0])?.[0].replace(/[.:!…]+$/, '')
    if (!path || !written(path)) continue
    out[out.length - 1] += text.slice(from, m.index)
    out.push(path, '')
    from = m.index + path.length
  }
  out[out.length - 1] += text.slice(from)
  return out
}

const WINDOWS = /(?:^|[\s("'])(?:[A-Za-z]:|~|\.{1,2})\\\S*$/
/** Markdown takes "\." for a dot. In "C:\shop\.env" the "\" belongs to the path. before: the text up to there. */
export function unescaped(before: string, raw: string): string {
  return /^\\[^\\/*?:"<>|`]$/.test(raw) && WINDOWS.test(`${before.slice(-500)}\\`) ? raw : raw.slice(1)
}
/** Where a link leads, with every "\" of a path on Windows. */
export const target = (raw: string, href: string): string => /\]\(<?([A-Za-z]:(?:\\[^\\<>"\n]+)+)>?\)$/.exec(raw)?.[1] ?? href

/** All that can be a path in an answer, as code, as a link or in a sentence. */
export function namesIn(markdown: string): string[] {
  const all = new Set<string>()
  const add = (s: string): string => {
    const name = written(s)
    if (name) all.add(name)
    return ' '
  }
  const rest = markdown
    .replace(/`([^`\n]+)`/g, (_, code: string) => add(code))
    .replace(/\]\(<?([^)>\n]{1,1000})>?\)/g, (_, to: string) => add(linked(to)))
  atPaths(rest).forEach((s, i) => { if (i % 2) add(s) })
  return [...all]
}
/** A link has signs for spaces and other letters. */
export function linked(href: string): string {
  try {
    return /^file:/i.test(href) ? href : decodeURIComponent(href)
  } catch {
    // A name with a plain % in it.
    return href
  }
}

const words = (s: string): Set<string> => new Set(s.split(' '))
/** Nobody has these in a project to work on them there, so they are made for a person. */
const DOCUMENTS = words('pdf doc docx odt rtf pages xls xlsx xlsm ods numbers csv tsv ppt pptx odp key epub zip tar gz tgz 7z rar dmg pkg exe msi deb rpm apk aab ipa ics vcf')
/** These can also be a part of the project, such as its logo. */
const MEDIA = words('png jpg jpeg gif webp avif heic svg mp4 mov webm mp3 wav m4a')
const BINARY = words('png jpg jpeg gif webp avif heic ico icns mp4 mov webm mp3 wav m4a woff woff2 ttf otf wasm so dylib dll node class jar sqlite db')
const ending = (path: string): string => /\.([A-Za-z0-9]+)$/.exec(path)?.[1].toLowerCase() ?? ''

/** A file from Claude to take along. since: when the person asked for it, in ms. */
export function isForPerson(f: Found, since: number): boolean {
  if (f.dir) return false
  return isDocument(f.path) || (f.temp && !f.inside) || (MEDIA.has(ending(f.path)) && f.at >= since)
}

/** What is shown as it looks, and not as text. */
export type Look = 'image' | 'pdf' | 'page' | 'markdown'
const PICTURES = words('png jpg jpeg gif webp avif svg ico bmp')
export function lookOf(path: string): Look | undefined {
  const end = ending(path)
  return PICTURES.has(end) ? 'image' : end === 'pdf' ? 'pdf' : end === 'html' || end === 'htm' ? 'page' : MARKDOWN.test(path) ? 'markdown' : undefined
}
/** Pages, drawings and Markdown are also text that can be edited. */
export const hasText = (path: string): boolean => !lookOf(path) || lookOf(path) === 'page' || lookOf(path) === 'markdown' || ending(path) === 'svg'
export const isFull = (path: string): boolean => /^(?:[\\/]|[A-Za-z]:[\\/])/.test(path)

export const isDocument = (name: string): boolean => DOCUMENTS.has(ending(name))

/** Pictures, PDFs, pages and Markdown open from everywhere, other text only from the folder on screen. */
export function opensHere(f: Found): boolean {
  const end = ending(f.path)
  if (!f.dir && lookOf(f.path)) return true
  return !f.dir && !!f.inside && f.size <= 4 * 1024 * 1024 && !BINARY.has(end) && (!DOCUMENTS.has(end) || end === 'csv' || end === 'tsv' || end === 'ics')
}

export function sizeText(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`
  const [n, unit] = bytes < 999_500 ? [bytes / 1e3, 'KB'] : bytes < 999_500_000 ? [bytes / 1e6, 'MB'] : [bytes / 1e9, 'GB']
  return `${n < 10 ? n.toFixed(1).replace('.0', '') : Math.round(n)} ${unit}`
}
