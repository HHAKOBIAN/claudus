import { app, dialog, ipcMain, Menu, Notification, net, powerMonitor, protocol, session, shell, systemPreferences, type BaseWindow, type BrowserWindow, type MenuItemConstructorOptions, type Rectangle } from 'electron'
import { writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { BrowserId } from '../shared/browsers'
import type { Outcome } from '../shared/doing'
import { displayName, keyOf, needText, projectOf } from '../shared/sessions'
import type { InstallFrom, StarterKind } from '../shared/extensions'
import type { Settings } from '../shared/settings'
import type { GitAct } from '../shared/repo'
import type { Wanted } from '../shared/services'
import { accelerator, assigned, SHORTCUTS } from '../shared/shortcuts'
import type { SpeechModelId } from '../shared/speech'
import type { DiffMode, PtyRequest, Session, SessionsUpdate } from '../shared/types'
import * as accounts from './accounts'
import * as archive from './archive'
import * as breaks from './breaks'
import * as browsers from './browsers'
import * as catalog from './catalog'
import * as claude from './claude'
import * as code from './code'
import * as editors from './editors'
import * as extensions from './extensions'
import * as files from './files'
import * as git from './git'
import * as history from './history'
import * as models from './models'
import * as paths from './paths'
import * as project from './project'
import * as pty from './pty'
import { allowRoot, checkRoot, isInside } from './roots'
import * as services from './services'
import * as sessions from './sessions'
import * as settings from './settings'
import * as snippets from './snippets'
import * as speech from './speech'
import * as transcript from './transcript'
import * as unread from './unread'
import * as updates from './updates'
import * as view from './view'
import * as web from './web'
import * as windows from './windows'
import { inUserData, readJson, writeJson } from './store'
import type { Win } from './windows'

const mac = process.platform === 'darwin'
const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const rendererDir = join(import.meta.dirname, '../renderer')
/** One list of agents for all windows. */
let watcher: ReturnType<typeof sessions.watch> | undefined
let latest: SessionsUpdate | undefined
/** Everything closes, and whoever has unsaved files agreed to that. */
let leaving = false

// A second start on Windows and Linux opens a window here, so all of them have the same settings. A Mac sees to that itself.
const first = mac || app.requestSingleInstanceLock()
if (!first) app.quit()

// After a crash, macOS asks whether to reopen the windows, and nothing opens until someone answers. Claudus opens them itself.
if (mac) systemPreferences.registerDefaults({ ApplePersistenceIgnoreState: true })

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'ext', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  { scheme: 'view', privileges: { standard: true, secure: true, stream: true } }
])

// ---- Folders the user opened, kept between runs ----
const foldersFile = (): string => inUserData('folders.json')
function folders(): string[] {
  const list = readJson(foldersFile())
  return Array.isArray(list) ? list.filter((f): f is string => typeof f === 'string') : []
}
function addFolder(path: string): void {
  allowRoot(path)
  setFolders([path, ...folders().filter((f) => f !== path)].slice(0, 12))
}
function setFolders(list: string[]): void {
  writeJson(foldersFile(), list)
  windows.sendAll('folders', list)
}

/** For what depends on the window that asks. */
function handleIn<A extends unknown[], R>(channel: string, fn: (w: Win, ...args: A) => R): void {
  ipcMain.handle(channel, (event, ...args) => {
    const from = event.senderFrame?.url ?? ''
    const w = windows.of(event.sender)
    if (!w || (!from.startsWith('app://claudus/') && !(devUrl && from.startsWith(devUrl)))) throw new Error('Blocked')
    return fn(w, ...(args as A))
  })
}
const handle = <A extends unknown[], R>(channel: string, fn: (...args: A) => R): void => handleIn(channel, (_w, ...args: A) => fn(...args))

handle('sessions:refresh', () => watcher?.refresh())
// account: which of the person's Claude accounts, empty for the one that Claude Code uses by itself.
handle('sessions:stop', (id: string, account: string) => sessions.stop(id, account))
handle('sessions:remove', (id: string, account: string) => sessions.remove(id, account))
/** The person has this chat on screen, so its answer is not new any more. In no window. */
handle('sessions:read', (key: string) => {
  if (!unread.read(key) || !latest) return
  latest = { ...latest, sessions: latest.sessions.map((s) => (keyOf(s) === key ? { ...s, unread: undefined } : s)) }
  windows.sendAll('sessions', latest)
})
handleIn('chat:follow', (w, sessionId: string, cwd: string, subagent: string) => transcript.follow(w.id, sessionId, cwd, subagent, (u) => windows.send(w, 'chat', u)))
handleIn('chat:close', (w) => transcript.close(w.id))
handle('chat:past', (root: string) => history.list(root))
/** n: the number of the question in the window that asked, for what comes before the answer. */
handleIn('archive:search', (w, n: number, query: string, project: string) => archive.search(w.id, query, project, (p) => windows.send(w, 'archive', n, p)))
handleIn('archive:spend', (w, n: number, from: number, account: string) => archive.spend(w.id, from, account, (p) => windows.send(w, 'archive', n, p)))
handleIn('archive:read', (w, sessionId: string, query: string, id: string, before: number, after: number) => archive.read(w.id, sessionId, query, id, before, after))
handleIn('archive:open', (w, sessionId: string) => archive.open(w.id, sessionId))
handleIn('chat:image', async (w) => {
  const r = await dialog.showOpenDialog(w.win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] })
  return r.canceled ? [] : r.filePaths
})
handle('chat:paste-image', (data: Uint8Array, type: string) => files.keepImage(data, type))
handle('chat:keep-text', (text: string) => files.keepText(text))
handle('speech:status', () => speech.status())
handle('speech:get', (id: SpeechModelId) => speech.get(id))
handle('speech:cancel', () => speech.cancel())
handle('speech:remove', (id: SpeechModelId) => speech.remove(id))
handleIn('speech:listen', (w, job: string, data: Uint8Array, id: SpeechModelId, languages: string[]) =>
  speech.listen(`${w.id} ${job}`, data, id, languages, (share) => windows.send(w, 'speech:heard', job, share)))
handleIn('speech:hush', (w, job: string) => speech.hush((j) => j === `${w.id} ${job}`))
handle('claude:account', (account: string) => claude.account(account))
/** Asking starts Claude Code for a few seconds, so all windows use one answer. */
const usage = new Map<string, ReturnType<typeof claude.usage>>()
handleIn('claude:usage', async (w, account: string) => {
  if (!usage.has(account)) usage.set(account, claude.usage(account).finally(() => usage.delete(account)))
  const now = await usage.get(account)!
  windows.sendOthers(w, 'usage', account, now)
  return now
})
handle('claude:models', (account: string, fresh: boolean) => (fresh ? models.ask(account, (all) => windows.sendAll('models', account, all)) : models.known(account)))
handle('claude:stats', () => claude.stats())
handleIn('claude:sign-out', async (w, account: string) => {
  const now = await claude.signOut(account)
  windows.sendOthers(w, 'account', account)
  return now
})
/** Every window has the same accounts, and the list of agents has those of all of them. */
function accountsChanged(): void {
  windows.sendAll('accounts', accounts.all())
  void watcher?.refresh()
}
handle('accounts:list', () => accounts.all())
handle('accounts:look', async () => ({ found: await accounts.found(), instructions: await accounts.shareable() }))
handle('accounts:add', async (name: string, instructions: boolean) => {
  const id = await accounts.add(name, instructions)
  accountsChanged()
  return id
})
handle('accounts:use', async (id: string) => {
  await accounts.use(id)
  accountsChanged()
})
handle('accounts:rename', (id: string, name: string) => {
  accounts.rename(id, name)
  accountsChanged()
})
handle('accounts:forget', (id: string) => {
  accounts.forget(id)
  accountsChanged()
})
handle('folders:list', () => folders())
handleIn('folders:pick', async (w) => {
  const r = await dialog.showOpenDialog(w.win, { properties: ['openDirectory', 'createDirectory'] })
  if (r.canceled || !r.filePaths[0]) return null
  addFolder(r.filePaths[0])
  return r.filePaths[0]
})
handle('folders:forget', (path: string) => setFolders(folders().filter((f) => f !== path)))
handle('settings:get', () => settings.get())
handleIn('settings:set', (w, change: Partial<Settings>) => {
  const all = settings.set(change)
  windows.sendOthers(w, 'settings', all)
  if (change.updates) void updates.check()
  if (change.keys) menu()
  if (change.breaks !== undefined) breaks.restart()
  return all
})
handle('breaks:get', () => breaks.now())
handle('breaks:take', (id: string) => breaks.take(id))
handle('breaks:end', () => breaks.end())
handle('breaks:later', () => breaks.later())
handle('breaks:other', () => breaks.other())
handle('updates:get', () => updates.get())
handle('updates:check', () => updates.check())
handle('updates:download', () => updates.download())
handle('updates:install', () => {
  if (!mayClose(windows.all())) return
  leave(true)
  updates.install()
})
handle('ext:list', () => extensions.list())
handle('ext:examples', () => extensions.examples())
handleIn('ext:prepare', async (w, from: InstallFrom) => {
  if (from.kind !== 'folder') return extensions.prepare(from)
  const r = await dialog.showOpenDialog(w.win, { properties: ['openDirectory'], message: 'Choose the folder that contains claudus.json' })
  return r.canceled || !r.filePaths[0] ? null : extensions.prepare(from, r.filePaths[0])
})
handle('ext:install', (token: string) => extensions.install(token))
handle('ext:cancel', (token: string) => extensions.cancel(token))
handle('ext:enable', (id: string, on: boolean) => extensions.enable(id, on))
handle('ext:remove', (id: string) => extensions.remove(id))
handle('ext:create', async (name: string, kind: StarterKind) => {
  const path = await extensions.create(name, kind)
  addFolder(path)
  return path
})
handle('ext:edit', async (id: string) => {
  const path = await extensions.edit(id)
  addFolder(path)
  return path
})
handle('editors:themes', () => editors.themes())
handle('editors:use', async (id: string) => {
  const found = (await editors.themes()).find((t) => t.id === id)
  if (!found) throw new Error('This theme is not on this computer any more.')
  return extensions.keepTheme(found.theme)
})
handle('ext:load', (id: string) => extensions.loadData(id))
handleIn('ext:save', (w, id: string, value: unknown) => {
  extensions.saveData(id, value)
  windows.sendOthers(w, 'ext:saved', id, value)
})
handle('tools:list', (root: string, account: string) => catalog.list(root, account))
handle('tools:computer', () => catalog.computer())
handle('tools:add', (id: string, account: string) => catalog.add(id, account))
handle('tools:copy', (from: string, to: string) => catalog.copy(from, to))
handle('tools:enable', (id: string, on: boolean, account: string) => catalog.enable(id, on, account))
handle('tools:remove', (id: string, account: string) => catalog.remove(id, account))
handle('services:list', (account: string) => services.list(account))
handleIn('services:connect', (w, wanted: Wanted, account: string) => services.connect(w.id, wanted, account))
handleIn('services:sign-in', (w, name: string, account: string) => services.signIn(w.id, name, account))
handleIn('services:cancel', (w) => services.cancel(w.id))
handleIn('services:again', (w) => services.again(w.id))
handle('services:disconnect', (name: string, account: string) => services.disconnect(name, account))
handle('project:stacks', (root: string, fresh: boolean) => project.stacks(root, fresh))
handle('files:list', files.list)
handle('files:read', files.read)
handle('files:hash', files.hashOf)
handle('files:write', files.write)
handle('files:commands', files.projectCommands)
handle('code:helpers', code.helpers)
handle('code:project', code.project)
handleIn('code:allow', async (w, root: string, yes: boolean) => {
  await code.allow(root, yes)
  windows.sendOthers(w, 'code:allowed')
})
handle('code:lint', code.lint)
handle('code:fix', code.fix)
handle('code:format', code.format)
handle('code:check', code.check)
handle('code:fix-files', code.fixFiles)
handle('view:file', view.file)
handleIn('view:page', (w, use: string) => view.page(transcript.entriesOf(w.id), use))
handle('view:online', view.allow)
handle('paths:look', paths.look)
handle('paths:show', paths.show)
/** Where the last copy went. The next one often belongs next to it. */
let copies = ''
handleIn('paths:save', async (w, path: string) => {
  await paths.checkFile(path)
  const r = await dialog.showSaveDialog(w.win, { defaultPath: join(copies || app.getPath('downloads'), basename(path)) })
  if (r.canceled || !r.filePath) return ''
  await paths.copyTo(path, r.filePath)
  copies = dirname(r.filePath)
  return r.filePath
})
handle('git:info', (root: string, mode: DiffMode, from: number) => git.info(root, mode, from))
handle('git:original', (root: string, path: string, mode: DiffMode, from: number) => git.original(root, path, mode, from))
handle('git:files', git.files)
handle('git:blame', git.blame)
handle('git:worktrees', git.worktrees)
handle('git:status', (root: string) => git.status(root))
handle('git:check', (root: string) => git.check(root))
handle('git:branches', (root: string) => git.branches(root))
handle('git:act', (root: string, what: GitAct) => git.act(root, what, (file) => shell.trashItem(file)))
handle('git:message', async (root: string, paths: string[], account: string) => claude.commitMessage(await git.patch(root, paths), account))
handleIn('pty:open', async (w, id: string, req: PtyRequest, cols: number, rows: number) => {
  await pty.open(w.id, id, req, cols, rows, (d) => windows.send(w, 'pty:data', id, d), (e) => {
    windows.send(w, 'pty:exit', e)
    if (req.kind === 'login') windows.sendOthers(w, 'account', req.account ?? '')
  })
  if (req.kind === 'dispatch' && !req.resume && accounts.remember(projectOf(req.root), req.account ?? '')) windows.sendAll('accounts', accounts.all())
})
handleIn('pty:input', (w, id: string, data: string) => pty.input(w.id, id, data))
handleIn('pty:resize', (w, id: string, cols: number, rows: number) => pty.resize(w.id, id, cols, rows))
handleIn('pty:close', (w, id: string) => pty.close(w.id, id))
handleIn('app:unsaved', (w, n: number) => void (w.unsaved = n))
handleIn('window:keys', (w, chords: string[], inPages: string[]) => void Object.assign(w, { keys: new Set(chords), pageKeys: new Set(inPages) }))
handleIn('window:begin', (w) => {
  const { folder, only, agent } = w
  w.agent = ''
  return { folder, only, agent, alone: windows.all().length === 1 }
})
handleIn('window:shows', (w, folder: string, only: boolean) => {
  Object.assign(w, { folder, only })
  windows.remember()
})
/** cwd: where the agent works, or a folder that is open. Without one, the window starts empty. */
handleIn('window:open', (w, cwd: string, only: boolean, agent: string) => {
  if (!cwd) return void createWindow({ only })
  const folder = projectOf(checkRoot(cwd))
  const there = windows.withFolder(folder, w)
  if (!there) return void createWindow({ folder, only, agent })
  windows.show(there)
  if (agent) windows.send(there, 'select', agent)
})
/** browser: this one, or the usual one if it is empty. Without it, the settings decide. */
handleIn('app:open-link', (w, url: string, browser?: BrowserId | '') => (browser === undefined && settings.get().browser === 'claudus' ? web.open(w, url) : browsers.openLink(url, browser)))
handleIn('web:list', (w) => web.list(w))
handleIn('web:open', (w, url: string) => web.open(w, url))
handleIn('web:go', (w, id: string, url: string) => web.go(w, id, url))
handleIn('web:act', (w, id: string, what: 'back' | 'forward' | 'reload' | 'stop') => web.act(w, id, what))
handleIn('web:close', (w, id: string) => web.close(w, id))
handleIn('web:place', (w, id: string, at: Rectangle | null) => web.place(w, id, at))
handleIn('web:picture', (w, id: string) => web.picture(w, id))
handleIn('web:focus', (w, id: string) => web.focus(w, id))
handleIn('web:search', (w, id: string, text: string, forward: boolean, fresh: boolean) => web.search(w, id, text, forward, fresh))
handleIn('web:forget', (w) => web.forget(w))
handle('app:browsers', () => browsers.list())
handle('snippets:servers', () => snippets.servers())
handleIn('snippets:save', async (w, name: string, text: string) => {
  const r = await dialog.showSaveDialog(w.win, { defaultPath: join(app.getPath('downloads'), basename(name)) })
  if (r.canceled || !r.filePath) return ''
  // A script says in its first line what runs it. Then the file can be started as it is.
  await writeFile(r.filePath, text.endsWith('\n') ? text : `${text}\n`, { mode: text.startsWith('#!') ? 0o755 : 0o644 })
  return r.filePath
})

/** Asks first if files in these windows have unsaved changes. */
function mayClose(which: readonly Win[]): boolean {
  const n = which.reduce((all, w) => all + w.unsaved, 0)
  if (!n || leaving) return true
  return dialog.showMessageBoxSync(which.find((w) => w.unsaved)!.win, {
    type: 'warning', buttons: ['Keep editing', 'Discard and close'], defaultId: 0, cancelId: 0,
    message: n === 1 ? '1 file has unsaved changes.' : `${n} files have unsaved changes.`
  }) === 1
}
/** From here on no window asks any more, and all of them open again at the next start. */
function leave(on: boolean): void {
  leaving = on
  windows.freeze(on)
}

/** The shortcuts are here to be seen. The window hears them itself, except for what it leaves to the menu. */
function menu(): void {
  const keys = assigned(SHORTCUTS, settings.get().keys, mac)
  const item = (label: string, action: string): MenuItemConstructorOptions => ({
    label, accelerator: accelerator(keys.get(action)), click: (_item, focused) => {
      const w = inFront(focused)
      if (w) windows.send(w, 'menu', action)
      else createWindow()
    }
  })
  const line: MenuItemConstructorOptions = { type: 'separator' }
  const newer = item('Check for Updates…', 'updates')
  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{
      label: 'Claudus',
      submenu: [
        { role: 'about' }, newer, line, item('Settings…', 'settings'), item('Shortcuts…', 'shortcuts'), item('Extensions…', 'extensions'), line,
        { role: 'services' }, line, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, line, { role: 'quit' }
      ]
    } as MenuItemConstructorOptions] : []),
    {
      label: 'File',
      submenu: [
        item('New Chat', 'new-chat'),
        item('New Window', 'new-window'),
        item('Open Folder…', 'open-folder'),
        item('Open Web Page…', 'web-tab'),
        line,
        item('Go to File…', 'go-to-file'),
        item('Save', 'save'),
        item('Close File', 'close-file'),
        { role: 'close', label: 'Close Window', accelerator: accelerator(keys.get('close-window')) },
        ...(mac ? [] : [line, item('Settings…', 'settings'), item('Shortcuts…', 'shortcuts'), item('Extensions…', 'extensions'), line, { role: 'quit' }] as MenuItemConstructorOptions[])
      ]
    },
    { role: 'editMenu' },
    {
      label: 'Claude Code',
      submenu: [
        item('Run a Command…', 'commands'),
        item('Tune Up…', 'tune-up'),
        item('Add Selection to Conversation', 'mention'),
        line,
        item('Choose the Model…', 'model'),
        item('Choose the Effort…', 'effort'),
        item('More Effort', 'effort-up'),
        item('Less Effort', 'effort-down'),
        item('Ultracode On or Off', 'ultracode'),
        item('When Claude Asks You…', 'mode'),
        item('Stop the Answer', 'stop'),
        line,
        item('Find in This Chat…', 'find'),
        item('Search in All Chats…', 'search'),
        item('What Each Chat Used…', 'spend'),
        line,
        item('Next Agent That Needs You, or New Answer', 'next'),
        item('Next Chat', 'next-chat'),
        item('Previous Chat', 'previous-chat'),
        item('Mark Chat as Ended', 'end-chat')
      ]
    },
    {
      label: 'Code',
      submenu: [
        item('Format File', 'format'),
        line,
        item('Next Problem', 'next-problem'),
        item('Previous Problem', 'previous-problem'),
        item('Problems in This File…', 'problems'),
        item('Fixes for This Problem…', 'quick-fix'),
        item('Fix What Can Be Fixed', 'fix-problems'),
        item('Ask Claude to Fix Them', 'ask-fix'),
        line,
        item('Who Changed a Line', 'blame'),
        item('Map of the File', 'map')
      ]
    },
    {
      label: 'Project',
      submenu: [item('Run', 'run'), item('Build', 'build'), item('Test', 'test'), item('Everything It Can Run…', 'tasks'), line, item('Stop', 'stop-run')]
    },
    {
      label: 'Git',
      submenu: [
        item('Review the Changes', 'changes'),
        line,
        item('Commit…', 'git-commit'),
        item('Pull', 'git-pull'),
        item('Push', 'git-push'),
        line,
        item('Switch Branch…', 'git-branch'),
        item('Check the Remote', 'git-check')
      ]
    },
    {
      label: 'View',
      submenu: [
        item('Toggle Terminal', 'terminal'),
        item('New Terminal', 'new-terminal'),
        item('Toggle Files', 'files'),
        item('Toggle Large Panel', 'large'),
        item('Next Tab', 'next-tab'),
        item('Previous Tab', 'previous-tab'),
        line,
        item('Back', 'web-back'),
        item('Forward', 'web-forward'),
        item('Load the Web Page Again', 'web-reload'),
        line,
        item('Take a Break', 'break'),
        line,
        item('Light or Dark', 'theme'),
        item('Larger Text', 'text-larger'),
        item('Smaller Text', 'text-smaller'),
        line,
        { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
        line,
        // Elsewhere it would be Ctrl+Shift+I, which chooses the model.
        { role: 'togglefullscreen' }, { role: 'toggleDevTools', ...(mac ? {} : { accelerator: 'F12' }) }
      ]
    },
    ...(mac ? [{ role: 'windowMenu' } as MenuItemConstructorOptions] : []),
    { role: 'help', submenu: [item('How Claudus Works', 'help'), item('Setup Guide…', 'setup'), ...(mac ? [] : [newer])] }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  app.dock?.setMenu(Menu.buildFromTemplate([{ label: 'New Window', click: () => void createWindow() }]))
}

const inFront = (focused?: BaseWindow): Win | undefined => windows.all().find((w) => w.win === (focused as BrowserWindow | undefined)) ?? windows.last()

/** Says something about an agent, unless a window in front of you already shows it. */
function notify(s: Session, title: string, body: string): void {
  const at = projectOf(s.cwd)
  if (!Notification.isSupported() || windows.all().some((w) => w.win.isFocused() && windows.lists(w, at))) return
  const n = new Notification({ title, body })
  n.on('click', () => {
    const w = windows.homeOf(at)
    if (!w) return void createWindow({ folder: at, agent: keyOf(s) })
    windows.show(w)
    windows.send(w, 'select', keyOf(s))
  })
  n.show()
}
function needs(s: Session): void {
  if (settings.get().notify) notify(s, `${displayName(s)} needs you`, s.doing ? `${needText(s)}: ${s.doing.text}` : needText(s))
}
/** Whoever waited a few seconds is still there. One that failed is worth a word at any time. */
function over(s: Session, { how, text }: Outcome, long: boolean): void {
  if (!settings.get().finished || (how === 'answered' && !long)) return
  if (how === 'failed') notify(s, `${displayName(s)} stopped because of an error`, text || 'Open it to see what happened.')
  else notify(s, `${displayName(s)} has finished`, text || 'Its answer is in the chat.')
}

function createWindow(start: windows.Start = {}): void {
  if (start.folder) allowRoot(start.folder)
  const made = windows.create(start, {
    url: devUrl ?? 'app://claudus/index.html',
    mayClose: (w) => mayClose([w]),
    loaded: (w) => {
      pty.closeAll(w.id)
      web.hideAll(w)
      speech.hush((job) => job.startsWith(`${w.id} `))
      if (latest) windows.send(w, 'sessions', latest)
      if (watcher) return void watcher.refresh()
      watcher = sessions.watch(
        () => windows.all().some((x) => x.win.isFocused()),
        { onUpdate: (u) => windows.sendAll('sessions', (latest = u)), onNeeds: needs, onOver: over }
      )
    },
    closed: (w) => {
      pty.closeAll(w.id)
      web.closeAll(w)
      speech.hush((job) => job.startsWith(`${w.id} `))
      transcript.close(w.id)
      if (windows.all().length) return
      watcher?.stop()
      watcher = latest = undefined
    }
  })
  web.restore(made)
}

if (first) void app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const url = new URL(req.url)
    const file = resolve(rendererDir, '.' + decodeURIComponent(url.pathname))
    if (url.host !== 'claudus' || !isInside(rendererDir, file)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
  protocol.handle('ext', extensions.serve)
  protocol.handle('view', view.serve)
  // Pages and panels stay in their frames (windows.ts). Should one get past that, nothing leaves this computer.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'], types: ['subFrame'] }, (_d, done) => done({ cancel: true }))
  claude.watchStats((all) => windows.sendAll('stats', all))
  extensions.start((all) => windows.sendAll('extensions', all))
  speech.start((s) => windows.sendAll('speech', s))
  // In a window in front of you there is a card about it.
  breaks.start((b) => windows.sendAll('breaks', b), (title, body) => {
    if (!Notification.isSupported() || windows.all().some((w) => w.win.isFocused())) return
    const n = new Notification({ title, body })
    n.on('click', () => { const w = windows.last(); if (w) windows.show(w) })
    n.show()
  })
  void catalog.refresh().catch(() => {})
  updates.start((u) => {
    if (leaving && u.phase !== 'restarting') {
      leave(false)
      if (!mac) app.requestSingleInstanceLock()
    }
    // The new version can start before this one is gone.
    if (u.phase === 'restarting') app.releaseSingleInstanceLock()
    windows.sendAll('update', u)
  })
  folders().forEach(allowRoot)
  menu()
  const before = windows.remembered()
  if (before.length) before.forEach(createWindow)
  else createWindow()
  // Holding up the quit would cancel the shutdown of the computer.
  powerMonitor.on('shutdown', () => { hurry = true })
  app.on('activate', () => { if (!windows.all().length) createWindow() })
  app.on('second-instance', () => createWindow())
})
// One question for all windows, before the first one closes.
app.on('before-quit', (e) => {
  if (mayClose(windows.all())) leave(true)
  else e.preventDefault()
})
app.on('window-all-closed', () => { if (!mac) app.quit() })
// A terminal that ends while the app is being taken down makes it crash, so they go first.
let hurry = false
app.on('will-quit', (e) => {
  // Whoever starts it again now gets a new one, and not this one that ends.
  app.releaseSingleInstanceLock()
  speech.hush(() => true)
  breaks.stop()
  code.close()
  if (hurry || !pty.anyOpen()) return
  e.preventDefault()
  void pty.endAll().then(() => {
    hurry = true
    app.quit()
  })
})
