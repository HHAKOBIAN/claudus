import { app, net, shell } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, watch as watchDir } from 'node:fs'
import { mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import guide from '../../docs/extensions.md?raw'
import apiCss from '../extension-api/claudus.css?raw'
import apiJs from '../extension-api/claudus.js?raw'
import {
  isExtensionId, MANIFEST, parseManifest, repoUrl, toId,
  type ExtensionInfo, type InstallFrom, type Manifest, type Permission, type Preview, type StarterKind
} from '../shared/extensions'
import type { Theme } from '../shared/theme'
import { run, shellEnv } from './env'
import { isInside } from './roots'
import { starter } from './starter'
import { inUserData, readJson, writeJson } from './store'

/** They come with Claudus and are on from the start. Someone who changed one has a copy of it, which goes first. */
const BUILT_IN = ['little-office']
const SKIP = new Set(['.git', 'node_modules', '.DS_Store'])

/** What the user agreed to. An extension that asks for more is off until they agree again. */
interface Entry { enabled: boolean; granted: Permission[]; source?: string }

export const dir = (): string => inUserData('extensions')
const staging = (): string => inUserData('extensions-staging')
const examplesDir = (): string => join(app.getAppPath(), 'examples', 'extensions')
const stateFile = (): string => inUserData('extensions.json')
const dataFile = (id: string): string => inUserData('extension-data', `${id}.json`)

function entries(): Record<string, Entry> {
  const v = readJson(stateFile())
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Entry>) : {}
}
function setEntry(id: string, entry: Entry | undefined): void {
  const all = entries()
  if (entry) all[id] = entry
  else delete all[id]
  writeJson(stateFile(), all)
}
const checkId = (id: unknown): string => {
  if (!isExtensionId(id)) throw new Error('Unknown extension')
  return id
}

async function readManifest(folder: string): Promise<Manifest> {
  const file = join(folder, MANIFEST)
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) throw new Error(`There is no ${MANIFEST} in this folder, so it is not a Claudus extension.`)
  if (info.size > 512 * 1024) throw new Error(`${MANIFEST} is too large.`)
  const m = parseManifest(await readFile(file, 'utf8'))
  for (const page of [...m.panels.map((p) => p.page), m.settings]) if (page && !existsSync(join(folder, page))) throw new Error(`${MANIFEST} names ${page}, but that file is missing.`)
  return m
}

// ---- What is installed ----

async function load(id: string): Promise<ExtensionInfo> {
  const builtIn = BUILT_IN.includes(id) && !existsSync(join(dir(), id))
  const path = join(builtIn ? examplesDir() : dir(), id)
  const entry = Object.hasOwn(entries(), id) ? entries()[id] : undefined
  const info: ExtensionInfo = { id, path, on: false, asks: [], builtIn, source: entry?.source, rev: '' }
  try {
    const manifest = await readManifest(path)
    if (manifest.id !== id) throw new Error(`The folder is named "${id}" but ${MANIFEST} says "${manifest.id}". They must match.`)
    const granted = Array.isArray(entry?.granted) ? entry.granted : []
    info.manifest = manifest
    info.asks = builtIn ? [] : manifest.permissions.filter((p) => !granted.includes(p))
    info.on = (entry?.enabled ?? builtIn) && !info.asks.length
  } catch (e) {
    info.error = (e as Error).message
  }
  return info
}

/** Name, time and size of each file. When these are the same, so is the extension. */
async function stamps(folder: string, depth = 0): Promise<string[]> {
  const found = (await readdir(folder, { withFileTypes: true }).catch(() => [])).filter((e) => !SKIP.has(e.name)).slice(0, 500)
  const all = await Promise.all(found.map(async (e) => {
    const path = join(folder, e.name)
    if (e.isDirectory()) return depth < 8 ? stamps(path, depth + 1) : []
    const s = await stat(path).catch(() => null)
    return s ? [`${path} ${s.mtimeMs} ${s.size}`] : []
  }))
  return all.flat().sort()
}

export async function list(): Promise<ExtensionInfo[]> {
  await merged
  const found = await readdir(dir(), { withFileTypes: true }).catch(() => [])
  const ids = new Set([...found.filter((d) => d.isDirectory() && isExtensionId(d.name)).map((d) => d.name), ...BUILT_IN])
  const all = await Promise.all([...ids].map(async (id) => {
    const info = await load(id)
    return { ...info, rev: createHash('sha1').update((await stamps(info.path)).join('\n')).digest('hex').slice(0, 12) }
  }))
  return all.sort((a, b) => (a.manifest?.name ?? a.id).localeCompare(b.manifest?.name ?? b.id))
}

export async function examples(): Promise<Manifest[]> {
  const names = await readdir(examplesDir()).catch(() => [])
  const all = await Promise.all(names.filter(isExtensionId).map((n) => readManifest(join(examplesDir(), n)).catch(() => null)))
  return all.filter((m): m is Manifest => !!m)
}

export async function enable(id: string, on: boolean): Promise<void> {
  const info = await load(checkId(id))
  if (on && !info.manifest) throw new Error(info.error)
  const entry = entries()[id]
  // Turning it on is the moment the user agrees to what it asks for now.
  setEntry(id, { ...entry, enabled: on, granted: on ? info.manifest!.permissions : (entry?.granted ?? []) })
  changed()
}

/**
 * On Windows, a folder can't move while a file in it is open, such as for a panel that still loads or for a virus scanner.
 * That is over in a moment, so it is tried again for up to three seconds.
 */
async function moved(move: () => Promise<void>): Promise<void> {
  for (let tries = 1; ; tries++) {
    try {
      return await move()
    } catch (e) {
      if (process.platform !== 'win32' || tries > 7) throw e
      await new Promise((r) => setTimeout(r, tries * 100))
    }
  }
}

export async function remove(id: string): Promise<void> {
  if ((await load(checkId(id))).builtIn) throw new Error('This is a part of Claudus. You can turn it off.')
  // The trash, because the user may have written this extension.
  await moved(() => shell.trashItem(join(dir(), id)))
  setEntry(id, undefined)
  await rm(dataFile(id), { force: true })
  changed()
}

// ---- Installing: fetch a copy, show what it asks for, then move it into place ----

const prepared = new Map<string, { folder: string; manifest: Manifest; source?: string }>()

/** Copies plain files only. A symlink could point at anything on this computer. */
async function copyTree(from: string, to: string, left = { files: 2000, bytes: 50 * 1024 * 1024 }): Promise<void> {
  await mkdir(to, { recursive: true })
  for (const e of await readdir(from, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue
    if (e.isDirectory()) await copyTree(join(from, e.name), join(to, e.name), left)
    else if (e.isFile()) {
      const { size } = await stat(join(from, e.name))
      if (--left.files < 0 || (left.bytes -= size) < 0) throw new Error('This folder is too large to be an extension (over 2000 files or 50 MB).')
      await writeFile(join(to, e.name), await readFile(join(from, e.name)))
    }
  }
}

async function clone(url: string, to: string): Promise<void> {
  const env = { ...(await shellEnv()), GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' }
  const safe = ['-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', '-c', 'core.hooksPath=/dev/null', '-c', 'core.symlinks=false']
  try {
    await run('git', [...safe, 'clone', '--quiet', '--depth', '1', '--no-tags', '--no-recurse-submodules', '--', url, to], { env, timeout: 60000 })
  } catch (e) {
    const why = /^(?:fatal|error): (.+)$/m.exec((e as { stderr?: string }).stderr ?? '')?.[1]
    throw new Error(`Could not download it. ${why || 'Check the link and your connection.'}`)
  }
}

export async function prepare(from: InstallFrom, folder?: string): Promise<Preview> {
  const token = randomUUID()
  const target = join(staging(), token)
  const cloned = join(staging(), `${token}-git`)
  let source: string | undefined
  try {
    if (from.kind === 'link') {
      source = repoUrl(from.url)
      await mkdir(staging(), { recursive: true })
      await clone(source, cloned)
      await copyTree(cloned, target)
    } else await copyTree(from.kind === 'example' ? join(examplesDir(), checkId(from.id)) : folder!, target)
    const manifest = await readManifest(target)
    prepared.set(token, { folder: target, manifest, source })
    const old = existsSync(join(dir(), manifest.id)) ? await load(manifest.id) : undefined
    return { token, manifest, replaces: old && (old.manifest?.version ?? 'a broken copy') }
  } catch (e) {
    await rm(target, { recursive: true, force: true })
    throw e
  } finally {
    await rm(cloned, { recursive: true, force: true })
  }
}

export async function install(token: string): Promise<string> {
  const p = prepared.get(token)
  if (!p) throw new Error('Start the installation again.')
  const target = join(dir(), p.manifest.id)
  await mkdir(dir(), { recursive: true })
  if (existsSync(target)) await moved(() => shell.trashItem(target))
  await moved(() => rename(p.folder, target))
  prepared.delete(token)
  setEntry(p.manifest.id, { enabled: true, granted: p.manifest.permissions, source: p.source })
  changed()
  return p.manifest.id
}

export async function cancel(token: string): Promise<void> {
  const p = prepared.get(token)
  prepared.delete(token)
  if (p) await rm(p.folder, { recursive: true, force: true })
}

export async function create(name: string, kind: StarterKind): Promise<string> {
  const title = name.trim().slice(0, 60)
  if (!title) throw new Error('Give the extension a name.')
  let id = toId(title)
  for (let i = 2; existsSync(join(dir(), id)); i++) id = `${toId(title).slice(0, 40)}-${i}`
  const files = starter(id, title, kind)
  const { permissions } = parseManifest(files[MANIFEST])
  await mkdir(join(dir(), id), { recursive: true })
  for (const [file, text] of Object.entries({ ...files, 'README.md': guide })) await writeFile(join(dir(), id, file), text)
  setEntry(id, { enabled: true, granted: permissions })
  changed()
  return join(dir(), id)
}

/** Keeps a theme from another editor. They are all in one extension, which people can change and share like any other. */
export async function keepTheme(theme: Theme): Promise<string> {
  const id = 'vscode-themes'
  const folder = join(dir(), id)
  const old = existsSync(join(folder, MANIFEST)) ? await readManifest(folder) : undefined
  const themes = [...(old?.themes.filter((t) => t.name !== theme.name) ?? []), theme]
  const about = { name: 'VS Code themes', version: '1.0.0', description: 'Themes you brought from VS Code or an editor made from it. They belong to the people who made them.' }
  const next = { ...about, ...old, id, themes }
  // Says what is wrong before anything is written, such as too many themes.
  parseManifest(JSON.stringify(next))
  writeJson(join(folder, MANIFEST), next)
  setEntry(id, { ...entries()[id], enabled: true, granted: entries()[id]?.granted ?? [] })
  changed()
  return `${id}/${theme.name}`
}

/** Where to edit it. One that belongs to Claudus gets a copy for that, which then takes its place. */
export async function edit(id: string): Promise<string> {
  const { path, builtIn, manifest, on } = await load(checkId(id))
  if (!builtIn) return path
  // Moved there once it is whole, because it counts from then on.
  const made = join(staging(), randomUUID())
  await copyTree(path, made)
  await moved(() => rename(made, join(dir(), id)))
  setEntry(id, { enabled: on, granted: manifest?.permissions ?? [] })
  changed()
  return join(dir(), id)
}

const sha1 = (text: string): string => createHash('sha1').update(text, 'latin1').digest('hex')
/** Every file with what is in it. Windows can end the lines in its own way. */
async function contents(folder: string, at = ''): Promise<string[]> {
  const all = await Promise.all((await readdir(join(folder, at), { withFileTypes: true })).filter((e) => !SKIP.has(e.name)).map(async (e) => {
    const name = at + e.name
    return e.isDirectory() ? contents(folder, `${name}/`) : [`${name} ${sha1((await readFile(join(folder, name), 'latin1')).replaceAll('\r\n', '\n'))}`]
  }))
  return all.flat().sort()
}
const signOf = async (folder: string): Promise<string> => sha1((await contents(folder)).join('\n'))
/** What they were in earlier versions: up to 0.1.23, in 0.1.24, in 0.1.26, and in 0.1.27. */
const EARLIER = new Set(['94124aa3ac4a38edd4e43f138aff6236edce031a', 'f545c4a6721a2002ed7c1cd6d1c4727746be6495', '5c7c50ffafb5ef06f7dd64b82616ea4ea2bcc3c2', 'f37a635c348ea4535fb083a09c10bfded3bff424'])
/** It was added by hand before it became a part of Claudus. As long as nobody changed that copy, it is not needed, and would never be updated. */
async function merge(): Promise<void> {
  for (const id of BUILT_IN) {
    const own = join(dir(), id)
    if (!existsSync(own)) continue
    const [mine, theirs] = await Promise.all([signOf(own), signOf(join(examplesDir(), id))])
    if (mine === theirs || EARLIER.has(mine)) await rm(own, { recursive: true, force: true })
  }
}
let merged: Promise<void> | undefined

// ---- Data kept by panels ----

export const loadData = (id: string): unknown => readJson(dataFile(checkId(id))) ?? null
export function saveData(id: string, value: unknown): void {
  if ((JSON.stringify(value) ?? '').length > 1024 * 1024) throw new Error('An extension can keep at most 1 MB.')
  writeJson(dataFile(checkId(id)), value ?? null)
}

// ---- Panels: served from ext://<id>/, each with rules that match its permissions ----

const NOT_FOUND = (): Response => new Response('Not found', { status: 404 })

export async function serve(req: Request): Promise<Response> {
  const url = new URL(req.url)
  if (!isExtensionId(url.hostname)) return NOT_FOUND()
  // The same for every extension, so a panel that is turned off while it loads still ends cleanly.
  const shared = (body: string, type: string): Response =>
    new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } })
  if (url.pathname === '/claudus.js') return shared(apiJs, 'text/javascript')
  if (url.pathname === '/claudus.css') return shared(apiCss, 'text/css')
  const info = await load(url.hostname)
  if (!info.on) return NOT_FOUND()
  const own = `ext://${info.id}`
  const web = info.manifest!.permissions.includes('network') ? ' https:' : ''
  const headers = (type: string): Record<string, string> => ({
    'Content-Type': type,
    'Cache-Control': 'no-store',
    // A sandboxed page has no origin of its own, so its modules and fetches need this.
    'Access-Control-Allow-Origin': '*',
    'Content-Security-Policy': [
      "default-src 'none'", `script-src ${own} 'unsafe-inline'`, `style-src ${own} 'unsafe-inline'`,
      `img-src ${own} data: blob:${web}`, `font-src ${own} data:`, `media-src ${own} data: blob:${web}`,
      `connect-src ${own}${web}`, "form-action 'none'", "base-uri 'none'", "frame-src 'none'"
    ].join('; ')
  })
  try {
    const base = await realpath(info.path)
    const file = await realpath(join(base, decodeURIComponent(url.pathname).split('/').join(sep)))
    if (!isInside(base, file)) return NOT_FOUND()
    const res = await net.fetch(pathToFileURL(file).toString())
    return new Response(res.body, { headers: headers(res.headers.get('content-type') ?? 'application/octet-stream') })
  } catch {
    return NOT_FOUND()
  }
}

// ---- Changes ----

let notify: (all: ExtensionInfo[]) => void = () => {}
let timer: NodeJS.Timeout | undefined

/** Saving a file of an extension shows its new version right away. */
function changed(): void {
  clearTimeout(timer)
  timer = setTimeout(() => void list().then(notify), 200)
}

export function start(onChange: (all: ExtensionInfo[]) => void): void {
  notify = onChange
  void rm(staging(), { recursive: true, force: true })
  mkdirSync(dir(), { recursive: true })
  merged = merge().catch(() => {})
  try {
    watchDir(dir(), { recursive: true }, changed).on('error', () => {})
  } catch {
    // Without a watcher, changes show after turning the extension off and on.
  }
}
