import { CODE_KEYS, COLOR_KEYS, DARK, LIGHT, type Theme } from './theme'
import { EFFORTS, MODELS, PERMISSION_MODES } from './types'

/** What a panel may do, in the words shown before installing. */
export const PERMISSIONS = {
  agents: 'See your agents: their names, folders and status',
  activity: 'See what each agent is doing right now, and its subagents',
  files: 'Read the files and changes of the folder on screen',
  type: 'Write text for Claude, which you still send yourself',
  breaks: 'See when it is time for a break, start one, and set the reminder',
  network: 'Connect to the internet'
} as const
export type Permission = keyof typeof PERMISSIONS

export interface ExtCommand {
  title: string
  about: string
  text: string
  /** here: sent to the open conversation. type: typed but not sent. new-agent: opens a new chat, filled in. */
  run: 'here' | 'type' | 'new-agent'
}
export interface Template {
  title: string
  about: string
  prompt: string
  model: string
  effort: string
  permissionMode: string
}
export interface PanelDef { title: string; page: string }

export interface Manifest {
  id: string
  name: string
  version: string
  description: string
  author: string
  permissions: Permission[]
  themes: Theme[]
  commands: ExtCommand[]
  templates: Template[]
  panels: PanelDef[]
  /** A page to set it up, or empty. It opens from the page of the extension. */
  settings: string
}

export interface ExtensionInfo {
  id: string
  path: string
  manifest?: Manifest
  /** Why it can't be used, in words. */
  error?: string
  on: boolean
  /** Permissions it asks for that the user has not agreed to. */
  asks: Permission[]
  /** A part of Claudus: on from the start, and always the version of this Claudus. */
  builtIn: boolean
  /** The link it was installed from. */
  source?: string
  /** Different once its files change, so its open panels reload. */
  rev: string
}

/** An extension that was fetched but not installed yet. */
export interface Preview {
  token: string
  manifest: Manifest
  /** Version already installed under the same id. */
  replaces?: string
}
export type InstallFrom = { kind: 'link'; url: string } | { kind: 'folder' } | { kind: 'example'; id: string }
export type StarterKind = 'panel' | 'commands' | 'theme'

export const MANIFEST = 'claudus.json'
export const isExtensionId = (id: unknown): id is string => typeof id === 'string' && /^[a-z][a-z0-9-]{0,48}[a-z0-9]$/.test(id)

export function toId(name: string): string {
  const id = name.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '').slice(0, 40).replace(/-+$/, '')
  return isExtensionId(id) ? id : 'my-extension'
}

type Obj = Record<string, unknown>

/** Reads claudus.json. Errors name the field and say what it should be. */
export function parseManifest(json: string): Manifest {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch (e) {
    throw new Error(`${MANIFEST} is not valid JSON: ${(e as Error).message}`)
  }
  const bad = (where: string, what: string): never => { throw new Error(`${MANIFEST}: "${where}" ${what}`) }
  const object = (v: unknown, where: string): Obj =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : bad(where, 'must be an object')
  const text = (o: Obj, key: string, where: string, max: number, needed = false): string => {
    const v = o[key]
    if (v === undefined && !needed) return ''
    if (typeof v !== 'string' || (needed && !v.trim())) return bad(where + key, 'must be text')
    if (v.length > max) return bad(where + key, `must be at most ${max} characters`)
    // Only a prompt may have line breaks. Other control characters could press keys in a terminal.
    if (/[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(v) || (key !== 'prompt' && key !== 'text' && /[\n\t]/.test(v)))
      return bad(where + key, 'contains characters that are not allowed')
    return v.trim()
  }
  const oneOf = <T extends string>(o: Obj, key: string, where: string, list: readonly T[], fallback: T): T => {
    const v = o[key]
    if (v === undefined) return fallback
    return list.includes(v as T) ? (v as T) : bad(where + key, `must be one of: ${list.filter(Boolean).join(', ')}`)
  }
  const list = <T>(key: string, max: number, read: (o: Obj, where: string) => T): T[] => {
    const v = root[key]
    if (v === undefined) return []
    if (!Array.isArray(v)) return bad(key, 'must be a list')
    if (v.length > max) return bad(key, `can have at most ${max} entries`)
    return v.map((x, i) => read(object(x, `${key}[${i}]`), `${key}[${i}].`))
  }

  const page = (o: Obj, key: string, where: string, needed = false): string => {
    const v = text(o, key, where, 200, needed)
    if (v && (!/^[\w-][\w./-]*\.html$/.test(v) || v.includes('..'))) bad(where + key, 'must be an .html file in the extension folder')
    return v
  }

  const root = object(data, 'file')
  if (!isExtensionId(root.id)) bad('id', 'must be 2 to 50 lowercase letters, digits or dashes, starting with a letter')
  const permissions = root.permissions === undefined ? [] : root.permissions
  if (!Array.isArray(permissions) || permissions.some((p) => typeof p !== 'string' || !Object.hasOwn(PERMISSIONS, p)))
    bad('permissions', `can only list: ${Object.keys(PERMISSIONS).join(', ')}`)

  return {
    id: root.id as string,
    name: text(root, 'name', '', 60, true),
    version: text(root, 'version', '', 30, true),
    description: text(root, 'description', '', 300),
    author: text(root, 'author', '', 80),
    permissions: [...new Set(permissions as Permission[])],
    themes: list('themes', 60, (o, at) => {
      const type = oneOf(o, 'type', at, ['dark', 'light'] as const, 'dark')
      const colors = (key: string, names: readonly string[]): Record<string, string> => {
        const given = object(o[key] ?? {}, at + key)
        for (const [k, v] of Object.entries(given)) {
          if (!names.includes(k)) bad(`${at}${key}.${k}`, `is not a color. Use: ${names.join(', ')}`)
          if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) bad(`${at}${key}.${k}`, 'must be a color like #1a2b3c')
        }
        return given as Record<string, string>
      }
      const fits = o.for ?? []
      if (!Array.isArray(fits) || fits.length > 30 || fits.some((f) => typeof f !== 'string' || !f || f.length > 40)) bad(`${at}for`, 'must be a list of names, such as ["Vue", "Nuxt"]')
      return {
        name: text(o, 'name', at, 40, true), type, colors: { ...(type === 'light' ? LIGHT : DARK).colors, ...colors('colors', COLOR_KEYS) },
        ...(o.code === undefined ? {} : { code: colors('code', CODE_KEYS) }), ...(o.for === undefined ? {} : { for: fits as string[] })
      }
    }),
    commands: list('commands', 100, (o, at) => {
      const run = oneOf(o, 'run', at, ['here', 'type', 'new-agent'] as const, 'here')
      const value = text(o, 'text', at, 8000, true)
      if (run !== 'new-agent' && value.includes('\n')) bad(`${at}text`, 'must be one line, unless "run" is "new-agent"')
      return { title: text(o, 'title', at, 60, true), about: text(o, 'about', at, 160), text: value, run }
    }),
    templates: list('templates', 50, (o, at) => ({
      title: text(o, 'title', at, 60, true),
      about: text(o, 'about', at, 160),
      prompt: text(o, 'prompt', at, 8000, true),
      model: oneOf(o, 'model', at, MODELS, ''),
      effort: oneOf(o, 'effort', at, EFFORTS, ''),
      permissionMode: oneOf(o, 'permissionMode', at, PERMISSION_MODES, '')
    })),
    panels: list('panels', 5, (o, at) => ({ title: text(o, 'title', at, 24, true), page: page(o, 'page', at, true) })),
    settings: page(root, 'settings', '')
  }
}

/** Accepts "owner/repo", "github.com/owner/repo" or a full https address of a git repository. */
export function repoUrl(input: string): string {
  const s = input.trim()
  // GitHub names have no dots, so "owner/repo" can't be mistaken for a host.
  const full = /^[\w-]+\/[\w.-]+$/.test(s)
    ? `https://github.com/${s}`
    : /^[\w-]+(\.[\w-]+)+\//.test(s) ? `https://${s}` : s
  let url: URL
  try {
    url = new URL(full)
  } catch {
    throw new Error('That is not a link. Use something like github.com/owner/repo.')
  }
  if (url.protocol !== 'https:') throw new Error('Only https links can be installed.')
  if (url.username || url.password) throw new Error('Remove the user name and password from the link.')
  if (url.pathname.length < 2) throw new Error('That link does not point to a repository.')
  url.search = ''
  url.hash = ''
  return url.href.replace(/\/$/, '')
}

/** "1 panel, 2 commands", for lists. */
export function adds(m: Manifest): string {
  const n = (count: number, one: string): string => (count ? `${count} ${one}${count > 1 ? 's' : ''}` : '')
  return [n(m.panels.length, 'panel'), n(m.commands.length, 'command'), n(m.templates.length, 'chat template'), n(m.themes.length, 'theme')]
    .filter(Boolean).join(', ') || 'nothing yet'
}
