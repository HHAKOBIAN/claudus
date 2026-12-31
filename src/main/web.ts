import { app, clipboard, dialog, Menu, session, WebContentsView, type MenuItemConstructorOptions, type Rectangle, type Session, type WebContents, type WebPreferences } from 'electron'
import { randomUUID } from 'node:crypto'
import { clean, isHere, nameOf, plain, whyNot, type WebTab } from '../shared/web'
import * as browsers from './browsers'
import { get as settings } from './settings'
import { hears, READER, remember, send, type Win } from './windows'

/**
 * Web pages in tabs. Each is a view of its own above the window, and not a part of it: it has no way to ask Claudus anything,
 * and what it stores is apart from what Claudus stores. The window only says where the view goes.
 */
interface Tab {
  id: string
  w: Win
  /** Not there for a page from the last start that nobody looked at yet. */
  view?: WebContentsView
  /** What the address bar says. */
  url: string
  /** What is really in the view. Another address can be on its way, and never arrive. */
  at: string
  title: string
  loading: boolean
  error: string
  /** It is in sight. */
  shown: boolean
  /** It was the last one in sight. */
  top: boolean
  /** When the person last clicked or typed in it. */
  used: number
  /** It made Claudus say something since then. Once is enough. */
  asked: boolean
  /** The tab that opened it, for when it closes itself, as the window of a sign-in does. */
  from?: string
  retry?: NodeJS.Timeout
  closing?: NodeJS.Timeout
}
const tabs = new Map<string, Tab>()
const of = (w: Win): Tab[] => [...tabs.values()].filter((t) => t.w === w)
const MOST = 40

/** No preload script, so there is nothing of Claudus in the page. */
const SAFE: WebPreferences = {
  sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: false, webviewTag: false, webSecurity: true,
  // It asks a server of Google for its word lists.
  spellcheck: false,
  safeDialogs: true, autoplayPolicy: 'document-user-activation-required',
  // A page that loads again by itself must not take the keyboard away from the message.
  focusOnNavigation: false
}

let own: Session | undefined
/** Where the pages keep their sign-ins. No other part of Claudus uses it. */
function apart(): Session {
  if (own) return own
  const s = (own = session.fromPartition('persist:web'))
  // Pages don't get to know that this is Claudus.
  s.setUserAgent(s.getUserAgent().split(' ').filter((p) => !p.toLowerCase().startsWith(`${app.getName().toLowerCase()}/`) && !p.startsWith('Electron/')).join(' '))
  // No camera, microphone, place, notifications, devices, files, other programs or other computers of the network.
  const may = (what: string): boolean => what === 'clipboard-sanitized-write'
  s.setPermissionRequestHandler((_page, what, done) => done(may(what)))
  s.setPermissionCheckHandler((_page, what) => may(what))
  s.setDevicePermissionHandler(() => false)
  s.on('will-download', (e, item, page) => {
    e.preventDefault()
    const t = [...tabs.values()].find((x) => x.view?.webContents === page)
    if (!t) return
    if (mayAsk(t)) send(t.w, 'web:download', item.getFilename().slice(0, 80), clean(item.getURL()) ?? '')
    // It was opened for the file alone.
    if (t.from && !t.at) setImmediate(() => { if (!page.isDestroyed()) page.close() })
  })
  return s
}

/** A page that nobody looks at or touches doesn't get to ask again and again. */
function mayAsk(t: Tab): boolean {
  if (t.asked || !(t.shown || t.from)) return false
  return (t.asked = true)
}

// ---- What the window knows ----

function told(t: Tab): WebTab {
  const past = t.view?.webContents.navigationHistory
  return { id: t.id, url: t.url, title: t.title, loading: t.loading, error: t.error, waits: !!t.error && isHere(t.url), top: t.top, back: !!past?.canGoBack(), forward: !!past?.canGoForward() }
}
/** front: the person wants to see it now. */
function tell(t: Tab, front = false): void {
  if (!tabs.has(t.id)) return
  send(t.w, 'web', told(t), front)
  keep(t.w)
}
let soon: NodeJS.Timeout | undefined
/** For the next start. */
function keep(w: Win): void {
  w.web = of(w).flatMap((t) => { const url = clean(t.url); return url ? [{ url, title: t.title.slice(0, 300), top: t.top }] : [] })
  soon ??= setTimeout(() => { soon = undefined; remember() }, 800)
}

// ---- Tabs ----

function add(w: Win, url: string, more: Partial<Tab> = {}): Tab {
  const t: Tab = { id: randomUUID(), w, url, at: '', title: '', loading: false, error: '', shown: false, top: false, used: 0, asked: false, ...more }
  tabs.set(t.id, t)
  return t
}
/** What was open at the last start. Each loads when it is looked at. */
export function restore(w: Win): void {
  for (const { url, title, top } of w.web) add(w, url, { title, top })
}
export const list = (w: Win): WebTab[] => of(w).map(told)

/** Opens a page in this window, or shows the tab that has it already. Without an address, an empty tab. */
export function open(w: Win, link: string): void {
  const url = link && clean(link) ? new URL(link).href : ''
  if (link && !url) return
  const there = of(w).find((t) => t.url === url)
  if (there) return tell(there, true)
  if (of(w).length >= MOST) return void send(w, 'web:full')
  const t = add(w, url)
  if (url) load(t, url)
  tell(t, true)
}
const find = (w: Win, id: string): Tab | undefined => { const t = tabs.get(id); return t?.w === w ? t : undefined }

function load(t: Tab, url: string, more?: Electron.LoadURLOptions): void {
  clearTimeout(t.retry)
  t.url = url
  const { webContents } = t.view ?? make(t)
  // What went wrong is told by an event.
  webContents.loadURL(url, more).catch(() => {})
}
export function go(w: Win, id: string, url: string): void {
  const t = find(w, id)
  if (!t || !clean(url)) return
  Object.assign(t, { error: '', asked: false })
  load(t, new URL(url).href)
  tell(t)
}
export function act(w: Win, id: string, what: 'back' | 'forward' | 'reload' | 'stop'): void {
  const t = find(w, id)
  if (!t) return
  if (!t.view) return void (t.url && load(t, t.url))
  const page = t.view.webContents
  if (what === 'stop') return page.stop()
  if (what === 'back') return page.navigationHistory.goBack()
  if (what === 'forward') return page.navigationHistory.goForward()
  if (t.error) load(t, t.url)
  else page.reload()
}

function gone(t: Tab): void {
  if (!tabs.delete(t.id)) return
  clearTimeout(t.retry)
  clearTimeout(t.closing)
  const { view, w } = t
  if (view && !w.win.isDestroyed()) {
    w.win.contentView.removeChildView(view)
    if (t.shown) giveBack(w)
  }
  send(w, 'web:gone', t.id)
  keep(w)
}
/** The page can ask first whether to leave. One that hangs can't. */
export function close(w: Win, id: string): void {
  const t = find(w, id)
  const page = t?.view?.webContents
  if (!t) return
  if (!page || page.isDestroyed() || t.error) {
    gone(t)
    return page?.close()
  }
  clearTimeout(t.closing)
  t.closing = setTimeout(() => { gone(t); page.close() }, 1500)
  page.close({ waitForBeforeUnload: true })
}
/** The window is gone, and its pages would go on without it. */
export function closeAll(w: Win): void {
  for (const t of of(w)) {
    tabs.delete(t.id)
    clearTimeout(t.retry)
    clearTimeout(t.closing)
    const page = t.view?.webContents as WebContents | undefined
    if (page && !page.isDestroyed()) page.close()
  }
  own?.cookies.flushStore().catch(() => {})
}

// ---- Where they are ----

/** The keyboard goes back to the window, which else would hear nothing. */
function giveBack(w: Win): void {
  if (w.win.isFocused()) w.win.webContents.focus()
}
function hide(t: Tab): void {
  if (!t.shown || !t.view) return
  const had = t.view.webContents.isFocused()
  t.shown = false
  t.view.setVisible(false)
  if (had) giveBack(t.w)
}
/** Puts this page there and hides the others. at: in the units of the window's own page, or null for none of them. */
export function place(w: Win, id: string, at: Rectangle | null): void {
  const t = at ? find(w, id) : undefined
  for (const x of of(w)) if (x !== t) hide(x)
  if (!t || !at) return
  // One from the last start.
  if (!t.view && t.url) load(t, t.url)
  if (!t.view) return
  const z = w.win.webContents.getZoomFactor()
  const [x, y] = [Math.round(at.x * z), Math.round(at.y * z)]
  t.view.setBounds({ x, y, width: Math.max(1, Math.round((at.x + at.width) * z) - x), height: Math.max(1, Math.round((at.y + at.height) * z) - y) })
  if (t.shown) return
  t.shown = true
  t.view.setVisible(true)
  if (t.top) return
  for (const o of of(w)) o.top = o === t
  keep(w)
}
export const hideAll = (w: Win): void => of(w).forEach(hide)
/** How it looks now, for the moment when something lies over it. Nothing in the window can be above the page itself. */
export async function picture(w: Win, id: string): Promise<string> {
  const t = find(w, id)
  if (!t?.view || !t.shown) return ''
  const image = await t.view.webContents.capturePage()
  return image.isEmpty() ? '' : `data:image/jpeg;base64,${image.toJPEG(88).toString('base64')}`
}
export function focus(w: Win, id: string): void {
  const t = find(w, id)
  if (t?.view && t.shown && w.win.isFocused()) t.view.webContents.focus()
}

// ---- Find in the page ----

export function search(w: Win, id: string, text: string, forward: boolean, fresh: boolean): void {
  const page = find(w, id)?.view?.webContents
  if (text) page?.findInPage(text, { forward, findNext: fresh })
  else page?.stopFindInPage('clearSelection')
}

// ---- One page ----

/** Where a page may go. Everything of Claudus has addresses of another kind. */
const mayGo = (url: string, top: boolean): boolean => /^(?:https?:\/\/|blob:https?:\/\/|about:blank)/i.test(url) || (!top && (/^(?:about|data|blob):/i.test(url) || url.startsWith(READER)))

/** given: a page that another one opened, and that can still talk to it. A sign-in in a window of its own needs that. */
function make(t: Tab, given?: WebContents): WebContentsView {
  const { w } = t
  const view = new WebContentsView(given ? { webContents: given } : { webPreferences: { ...SAFE, session: apart() } })
  t.view = view
  const page = view.webContents
  view.setBackgroundColor('#ffffff')
  view.setBorderRadius(8)
  view.setVisible(false)
  w.win.contentView.addChildView(view)

  // Not every address leads to a page. The one before it is still there then, and must not carry that name.
  const stayed = (): void => { if (!t.error && t.at) t.url = t.at }
  page.on('did-start-loading', () => { t.loading = true; tell(t) })
  // A page that is loaded again with the same title doesn't say it a second time.
  page.on('did-stop-loading', () => { Object.assign(t, { loading: false, title: t.error ? '' : page.getTitle() }); stayed(); tell(t) })
  page.on('did-navigate', (_e, url) => { Object.assign(t, { title: url === t.at ? t.title : '', url, at: url, error: '' }); tell(t) })
  page.on('did-navigate-in-page', (_e, url, top) => { if (top) { t.url = t.at = url; tell(t) } })
  page.on('page-title-updated', (_e, title) => { t.title = title; tell(t) })
  page.on('did-fail-load', (_e, code, said, url, top) => {
    // -3: something else was loaded meanwhile, or it was stopped.
    if (!top || code === -3) return
    fails(t, whyNot(code, said, url || t.url), url)
  })
  page.on('render-process-gone', (_e, { reason }) => { if (reason !== 'clean-exit') fails(t, 'This page stopped working.') })
  page.on('destroyed', () => {
    if (!tabs.has(t.id)) return
    const before = t.from && tabs.get(t.from)
    gone(t)
    // It closed itself, so its work is done there. The one that asked for it goes on.
    if (before && !t.closing) tell(before, true)
  })

  const stays = (e: { preventDefault(): void }, url: string, top: boolean): void => { if (!mayGo(url, top)) e.preventDefault() }
  page.on('will-frame-navigate', (e) => stays(e, e.url, e.isMainFrame))
  page.on('will-redirect', (e) => stays(e, e.url, e.isMainFrame))
  page.on('will-prevent-unload', (e) => {
    const asked = !!t.closing
    clearTimeout(t.closing)
    t.closing = undefined
    const leave = dialog.showMessageBoxSync(w.win, { type: 'question', buttons: ['Stay', 'Leave'], defaultId: 0, cancelId: 0, message: `Leave ${nameOf({ url: t.at, title: t.title })}?`, detail: 'What you typed there may be lost.' }) === 1
    if (!leave) return stayed(), tell(t)
    if (asked) t.closing = setTimeout(() => gone(t), 1500)
    e.preventDefault()
  })
  // Without this, the first certificate of the person would be shown to any website that asks for one.
  page.on('select-client-certificate', (e, _url, _list, done) => {
    e.preventDefault()
    ;(done as unknown as (none: null) => void)(null)
  })

  page.on('input-event', (_e, i) => { if (['mouseDown', 'mouseUp', 'keyDown', 'rawKeyDown', 'gestureTap', 'touchEnd'].includes(i.type)) Object.assign(t, { used: Date.now(), asked: false }) })
  page.setWindowOpenHandler(({ url, disposition, referrer, postBody }) => {
    // Only what the person did opens a tab, and only one.
    const wanted = Date.now() - t.used < 5000
    if (!mayGo(url || 'about:blank', true)) return { action: 'deny' }
    if (!wanted || of(w).length >= MOST) {
      const at = clean(url)
      if (at && mayAsk(t)) send(w, 'link', at)
      return { action: 'deny' }
    }
    t.used = 0
    return {
      action: 'allow', outlivesOpener: true, overrideBrowserWindowOptions: { webPreferences: SAFE },
      createWindow: (options) => {
        const given = (options as { webContents?: WebContents }).webContents
        // The one that opened it can write into it until the address has answered, so it doesn't have that name yet.
        const next = add(w, 'about:blank', { from: t.id })
        const made = make(next, given)
        if (!given) load(next, url, { httpReferrer: referrer, ...(postBody ? { postData: postBody.data as Electron.UploadRawData[], extraHeaders: `content-type: ${postBody.contentType}` } : {}) })
        tell(next, disposition !== 'background-tab')
        return made.webContents
      }
    }
  })

  hears(page, (chord) => {
    // As in every browser. Elsewhere in the window these keys can run the project.
    if (chord === 'F5' || chord === (process.platform === 'darwin' ? 'Cmd+R' : 'Ctrl+R')) return act(w, t.id, 'reload'), true
    if (!w.pageKeys.has(chord)) return false
    // What the shortcut opens needs the keyboard. If nothing does, the window gives it back.
    giveBack(w)
    send(w, 'key', chord, true)
    return true
  })
  page.on('found-in-page', (_e, r) => { if (r.finalUpdate) send(w, 'web:found', t.id, r.activeMatchOrdinal, r.matches) })
  page.on('context-menu', (_e, p) => {
    const { editFlags: may } = p
    const link = clean(p.linkURL) ? p.linkURL : ''
    const text = plain(p.selectionText).trim().slice(0, 20000)
    const line: MenuItemConstructorOptions = { type: 'separator' }
    Menu.buildFromTemplate([
      ...(link ? [
        { label: 'Open Link in a New Tab', click: () => open(w, link) }, { label: 'Open Link in Your Browser', click: () => outside(link) },
        { label: 'Copy Link', click: () => clipboard.writeText(link) }, line
      ] : []),
      ...(p.isEditable ? [{ label: 'Cut', enabled: may.canCut, click: () => page.cut() }, { label: 'Copy', enabled: may.canCopy, click: () => page.copy() }, { label: 'Paste', enabled: may.canPaste, click: () => page.paste() }, line]
        : text ? [{ label: 'Copy', click: () => page.copy() }, { label: 'Add to Message', click: () => send(w, 'web:text', t.id, text) }, line] : []),
      { label: 'Back', enabled: page.navigationHistory.canGoBack(), click: () => act(w, t.id, 'back') },
      { label: 'Forward', enabled: page.navigationHistory.canGoForward(), click: () => act(w, t.id, 'forward') },
      { label: 'Reload', click: () => act(w, t.id, 'reload') },
      line,
      { label: 'Open This Page in Your Browser', enabled: !!clean(t.url), click: () => outside(t.url) },
      { label: 'Inspect', click: () => page.inspectElement(p.x, p.y) }
    ] as MenuItemConstructorOptions[]).popup({ window: w.win })
  })
  return view
}

/** The reason goes in the place of the page. A server on this computer is often only not ready yet. */
function fails(t: Tab, why: string, url?: string): void {
  if (url) t.url = url
  Object.assign(t, { error: why, title: '', loading: false })
  hide(t)
  tell(t)
  clearTimeout(t.retry)
  if (isHere(t.url) && url) t.retry = setTimeout(() => { if (t.error && tabs.has(t.id)) load(t, t.url) }, 2500)
}

const outside = (url: string): void => void browsers.openLink(url, browsers.usual(settings().browser))

/** Signs out everywhere, and forgets everything else that websites kept here. */
export async function forget(w: Win): Promise<boolean> {
  const { response } = await dialog.showMessageBox(w.win, {
    type: 'question', buttons: ['Cancel', 'Forget'], defaultId: 0, cancelId: 0,
    message: 'Forget what websites stored in Claudus?', detail: 'You will be signed out of the websites in your tabs. Your browser keeps its own sign-ins.'
  })
  if (response !== 1) return false
  const s = apart()
  await Promise.all([s.clearStorageData(), s.clearCache(), s.clearAuthCache()])
  for (const t of tabs.values()) if (t.view && !t.error) t.view.webContents.reload()
  return true
}
