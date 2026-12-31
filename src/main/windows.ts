import { app, BrowserWindow, screen, type Rectangle, type WebContents } from 'electron'
import { statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { beside } from '../shared/place'
import { chordsOf } from '../shared/shortcuts'
import { clean, type Kept } from '../shared/web'
import { isInside } from './roots'
import { get as settings } from './settings'
import { inUserData, readJson, writeJson } from './store'

/** One window. Each has its own project, terminals, open files and conversation on screen. */
export interface Win {
  id: number
  win: BrowserWindow
  /** The project on screen, empty while there is none. */
  folder: string
  /** Its list has only the agents of that project. */
  only: boolean
  /** Goes on screen as soon as the list of agents is there. */
  agent: string
  /** Files with unsaved changes. */
  unsaved: number
  /** Its shortcuts, for keys that are pressed in a frame. */
  keys: ReadonlySet<string>
  /** Those that also work in a web page. The page keeps the others, such as the one that makes a text bold there. */
  pageKeys: ReadonlySet<string>
  /** The web pages in its tabs, for the next start. */
  web: Kept[]
}
export type Start = Partial<Pick<Win, 'folder' | 'only' | 'agent' | 'web'>> & { bounds?: Rectangle; maximized?: boolean }

const mac = process.platform === 'darwin'
/** The one that was used last comes first. */
let open: Win[] = []
/**
 * A window is gone just before "closed" is handled. The debugger of the tests can get in between and quit the app there. Asking
 * that window anything is an error then, and the box it opens holds up the whole app.
 */
const here = (): Win[] => open.filter((w) => !w.win.isDestroyed())
export const all = (): readonly Win[] => here()
export const last = (): Win | undefined => here()[0]
export const of = (contents: WebContents): Win | undefined => here().find((w) => w.id === contents.id)

/** The page of a window can be gone a moment before the window itself. */
export function send(w: Win, channel: string, ...args: unknown[]): void {
  const page = w.win.isDestroyed() ? undefined : (w.win.webContents as WebContents | undefined)
  if (page && !page.isDestroyed()) page.send(channel, ...args)
}
export const sendAll = (channel: string, ...args: unknown[]): void => open.forEach((w) => send(w, channel, ...args))
export const sendOthers = (but: Win, channel: string, ...args: unknown[]): void => open.forEach((w) => { if (w !== but) send(w, channel, ...args) })

export function show(w: Win): void {
  if (w.win.isMinimized()) w.win.restore()
  w.win.show()
  w.win.focus()
}

// ---- Which window has what ----

export const withFolder = (folder: string, but?: Win): Win | undefined => here().find((w) => w !== but && !!w.folder && relative(w.folder, folder) === '')
/** Whether an agent that works there is in the list of this window. */
export const lists = (w: Win, folder: string): boolean => !w.only || !w.folder || isInside(w.folder, folder)
/** The window that such an agent belongs to: that of its project, else one that lists the agents of all projects. */
export const homeOf = (folder: string): Win | undefined =>
  here().filter((w) => w.folder && isInside(w.folder, folder)).sort((a, b) => b.folder.length - a.folder.length)[0] ?? here().find((w) => lists(w, folder))

// ---- The same windows at the next start ----

const file = (): string => inUserData('windows.json')
/** While the app closes, its windows go one by one. The file keeps all of them then. */
let frozen = false
export function remember(): void {
  const list = here()
  if (frozen || !list.length) return
  writeJson(file(), list.reverse().map(({ win, folder, only, web }) => ({ folder, only, web, bounds: win.getNormalBounds(), maximized: win.isMaximized() })))
}
export function freeze(on: boolean): void {
  if (on) remember()
  frozen = on
}
export function remembered(): Start[] {
  const saved = readJson(file())
  const list = (Array.isArray(saved) ? saved : []).slice(-12).map((x: unknown): Start => {
    const v = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const b = (v.bounds ?? {}) as Rectangle
    return {
      folder: typeof v.folder === 'string' && v.folder && statSync(v.folder, { throwIfNoEntry: false })?.isDirectory() ? v.folder : '',
      only: v.only === true,
      maximized: v.maximized === true,
      web: (Array.isArray(v.web) ? v.web : []).flatMap((x: unknown) => {
        const { url, title, top } = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
        const at = typeof url === 'string' && clean(url)
        return at ? [{ url: at, title: typeof title === 'string' ? title.slice(0, 300) : '', top: top === true }] : []
      }).slice(0, 40),
      bounds: [b.x, b.y, b.width, b.height].every(Number.isInteger) ? { x: b.x, y: b.y, width: b.width, height: b.height } : undefined
    }
  })
  const used = list.filter((w) => w.folder || w.web?.length)
  return used.length ? used : list.slice(-1)
}

/** The PDF reader that is a part of Chromium. */
export const READER = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/'
/** Whether a frame may go there. What it shows now decides that, and an empty one was just made by Claudus. */
export function staysIn(from: string, to: string): boolean {
  const host = (url: string): string => /^view:\/\/([^/]+)\//.exec(url)?.[1] ?? ''
  if (from.startsWith('view://')) return to.startsWith(READER) || (!!host(to) && host(to) === host(from))
  if (from.startsWith('ext://')) return to.startsWith('ext://')
  return to.startsWith('ext://') || to.startsWith('view://') || to.startsWith(READER)
}

const LEAST = { width: 900, height: 560 }
/** Where it was, unless that screen is gone. Otherwise next to the last window, which else would be hidden. */
function placeFor(bounds?: Rectangle): Partial<Rectangle> {
  if (bounds) {
    const { workArea: a } = screen.getDisplayMatching(bounds)
    const seen = (from: number, size: number, start: number, room: number): number => Math.min(from + size, start + room) - Math.max(from, start)
    if (seen(bounds.x, bounds.width, a.x, a.width) > 200 && seen(bounds.y, bounds.height, a.y, a.height) > 200) return bounds
  }
  const before = last()?.win.getNormalBounds()
  if (!before) return { width: 1480, height: 920 }
  return beside(before, screen.getDisplayMatching(before).workArea, LEAST)
}

/** Asks take about each shortcut that is pressed there. It says whether it was one, and then nobody else gets it. */
export function hears(there: WebContents, take: (chord: string) => boolean): void {
  let alt = false
  there.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') {
      // Letting go of Alt would show the menu.
      if (i.key === 'Alt' && alt) e.preventDefault()
      return
    }
    const taken = chordsOf({ key: i.key, code: i.code, ctrl: i.control, alt: i.alt, shift: i.shift, cmd: i.meta }).some(take)
    alt = taken && i.alt
    if (taken) e.preventDefault()
  })
}

export interface Hooks {
  url: string
  /** Its page is there, for the first time or again. */
  loaded: (w: Win) => void
  mayClose: (w: Win) => boolean
  closed: (w: Win) => void
}
export function create({ folder = '', only = settings().only, agent = '', web = [], bounds, maximized }: Start, hooks: Hooks): Win {
  const win = new BrowserWindow({
    ...placeFor(bounds), minWidth: LEAST.width, minHeight: LEAST.height,
    backgroundColor: settings().background,
    title: 'Claudus',
    titleBarStyle: mac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 15 },
    autoHideMenuBar: true,
    // The other systems take it from the installed app.
    ...(process.platform === 'linux' ? { icon: join(app.getAppPath(), 'build/icon.png') } : {}),
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, spellcheck: false }
  })
  const w: Win = { id: win.webContents.id, win, folder, only, agent, unsaved: 0, keys: new Set(), pageKeys: new Set(), web }
  open.unshift(w)
  if (maximized) win.maximize()
  // Claudus itself opens nothing this way. It is a page or a PDF in a tab, so the person decides whether to go there.
  win.webContents.setWindowOpenHandler(({ url }) => {
    const to = clean(url)
    if (to) send(w, 'link', to)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  // A panel or a page in a tab stays where it is. Going to a website could carry data out.
  win.webContents.on('will-frame-navigate', (e) => {
    if (e.isMainFrame || staysIn(e.frame?.url ?? '', e.url)) return
    e.preventDefault()
    const to = clean(e.url)
    if (to && /^view:/.test(e.frame?.url ?? '')) send(w, 'link', to)
  })
  // The window hears its own keys, but none that are pressed in the panel of an extension, a page or a PDF.
  hears(win.webContents, (chord) => {
    const frame = win.webContents.focusedFrame
    if (!frame || frame === win.webContents.mainFrame || !w.keys.has(chord)) return false
    send(w, 'key', chord)
    return true
  })
  win.webContents.session.setPermissionRequestHandler((_w, permission, done) => done(permission === 'clipboard-sanitized-write'))
  win.webContents.on('did-finish-load', () => hooks.loaded(w))
  win.on('focus', () => { open = [w, ...open.filter((x) => x !== w)] })
  win.on('close', (e) => {
    if (!hooks.mayClose(w)) return e.preventDefault()
    remember()
  })
  win.on('closed', () => {
    open = open.filter((x) => x !== w)
    remember()
    hooks.closed(w)
  })
  // Windows ends the session without saying that the app quits.
  win.on('session-end', () => freeze(true))
  void win.loadURL(hooks.url)
  return w
}
