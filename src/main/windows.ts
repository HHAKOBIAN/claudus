import { app, BrowserWindow, screen, type Rectangle, type WebContents } from 'electron'
import { statSync } from 'node:fs'
import { join, relative } from 'node:path'
import * as browsers from './browsers'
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
}
export type Start = Partial<Pick<Win, 'folder' | 'only' | 'agent'>> & { bounds?: Rectangle; maximized?: boolean }

const mac = process.platform === 'darwin'
/** The one that was used last comes first. */
let open: Win[] = []
export const all = (): readonly Win[] => open
export const last = (): Win | undefined => open[0]
export const of = (contents: WebContents): Win | undefined => open.find((w) => w.id === contents.id)

export function send(w: Win, channel: string, ...args: unknown[]): void {
  if (!w.win.isDestroyed()) w.win.webContents.send(channel, ...args)
}
export const sendAll = (channel: string, ...args: unknown[]): void => open.forEach((w) => send(w, channel, ...args))
export const sendOthers = (but: Win, channel: string, ...args: unknown[]): void => open.forEach((w) => { if (w !== but) send(w, channel, ...args) })

export function show(w: Win): void {
  if (w.win.isMinimized()) w.win.restore()
  w.win.show()
  w.win.focus()
}

// ---- Which window has what ----

export const withFolder = (folder: string, but?: Win): Win | undefined => open.find((w) => w !== but && !!w.folder && relative(w.folder, folder) === '')
/** Whether an agent that works there is in the list of this window. */
export const lists = (w: Win, folder: string): boolean => !w.only || !w.folder || isInside(w.folder, folder)
/** The window that such an agent belongs to: that of its project, else one that lists the agents of all projects. */
export const homeOf = (folder: string): Win | undefined =>
  open.filter((w) => w.folder && isInside(w.folder, folder)).sort((a, b) => b.folder.length - a.folder.length)[0] ?? open.find((w) => lists(w, folder))

// ---- The same windows at the next start ----

const file = (): string => inUserData('windows.json')
/** While the app closes, its windows go one by one. The file keeps all of them then. */
let frozen = false
export function remember(): void {
  if (frozen || !open.length) return
  writeJson(file(), [...open].reverse().map(({ win, folder, only }) => ({ folder, only, bounds: win.getNormalBounds(), maximized: win.isMaximized() })))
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
      bounds: [b.x, b.y, b.width, b.height].every(Number.isInteger) ? { x: b.x, y: b.y, width: b.width, height: b.height } : undefined
    }
  })
  const projects = list.filter((w) => w.folder)
  return projects.length ? projects : list.slice(-1)
}

/** Where it was, unless that screen is gone. Otherwise a little below the last window, which else would be hidden. */
function placeFor(bounds?: Rectangle): Partial<Rectangle> {
  if (bounds) {
    const { workArea: a } = screen.getDisplayMatching(bounds)
    const seen = (from: number, size: number, start: number, room: number): number => Math.min(from + size, start + room) - Math.max(from, start)
    if (seen(bounds.x, bounds.width, a.x, a.width) > 200 && seen(bounds.y, bounds.height, a.y, a.height) > 200) return bounds
  }
  const before = last()?.win.getNormalBounds()
  if (!before) return { width: 1480, height: 920 }
  const { workArea: a } = screen.getDisplayMatching(before)
  const step = (from: number, size: number, start: number, room: number): number => (from + 28 + size > start + room ? start : from + 28)
  return { ...before, x: step(before.x, before.width, a.x, a.width), y: step(before.y, before.height, a.y, a.height) }
}

export interface Hooks {
  url: string
  /** Its page is there, for the first time or again. */
  loaded: (w: Win) => void
  mayClose: (w: Win) => boolean
  closed: (w: Win) => void
}
export function create({ folder = '', only = settings().only, agent = '', bounds, maximized }: Start, hooks: Hooks): Win {
  const win = new BrowserWindow({
    ...placeFor(bounds), minWidth: 900, minHeight: 560,
    backgroundColor: settings().background,
    title: 'Claudus',
    titleBarStyle: mac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 15 },
    autoHideMenuBar: true,
    // The other systems take it from the installed app.
    ...(process.platform === 'linux' ? { icon: join(app.getAppPath(), 'build/icon.png') } : {}),
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, spellcheck: false }
  })
  const w: Win = { id: win.webContents.id, win, folder, only, agent, unsaved: 0 }
  open.unshift(w)
  if (maximized) win.maximize()
  win.webContents.setWindowOpenHandler(({ url }) => {
    void browsers.openLink(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  // A panel stays on its own pages. Going to a website could carry data out.
  win.webContents.on('will-frame-navigate', (e) => { if (!e.isMainFrame && !e.url.startsWith('ext://')) e.preventDefault() })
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
