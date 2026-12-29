import { app, BrowserWindow, dialog, ipcMain, Menu, Notification, net, powerMonitor, protocol, shell, systemPreferences, type MenuItemConstructorOptions } from 'electron'
import { writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { BrowserId } from '../shared/browsers'
import { displayName, keyOf, waitingText } from '../shared/sessions'
import type { InstallFrom, StarterKind } from '../shared/extensions'
import type { Settings } from '../shared/settings'
import type { GitAct } from '../shared/repo'
import type { DiffMode, PtyRequest } from '../shared/types'
import * as browsers from './browsers'
import * as catalog from './catalog'
import * as claude from './claude'
import * as extensions from './extensions'
import * as files from './files'
import * as git from './git'
import * as history from './history'
import * as models from './models'
import * as paths from './paths'
import * as project from './project'
import * as pty from './pty'
import { allowRoot, isInside } from './roots'
import * as sessions from './sessions'
import * as settings from './settings'
import * as snippets from './snippets'
import * as transcript from './transcript'
import * as updates from './updates'
import { inUserData, readJson, writeJson } from './store'

const mac = process.platform === 'darwin'
const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const rendererDir = join(import.meta.dirname, '../renderer')
let win: BrowserWindow | undefined
let watcher: ReturnType<typeof sessions.watch> | undefined
let unsaved = 0
/** Closes for an update, and whoever has unsaved files agreed to that. */
let leaving = false

// After a crash, macOS asks whether to reopen the windows, and nothing opens until someone answers. Claudus starts with one new window anyway.
if (mac) systemPreferences.registerDefaults({ ApplePersistenceIgnoreState: true })

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'ext', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
])

// ---- Folders the user opened, kept between runs ----
const foldersFile = (): string => inUserData('folders.json')
function folders(): string[] {
  const list = readJson(foldersFile())
  return Array.isArray(list) ? list.filter((f): f is string => typeof f === 'string') : []
}
function addFolder(path: string): void {
  allowRoot(path)
  writeJson(foldersFile(), [path, ...folders().filter((f) => f !== path)].slice(0, 12))
}

const send = (channel: string, ...args: unknown[]): void => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
}

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R): void {
  ipcMain.handle(channel, (event, ...args) => {
    const from = event.senderFrame?.url ?? ''
    if (!from.startsWith('app://claudus/') && !(devUrl && from.startsWith(devUrl))) throw new Error('Blocked')
    return fn(...(args as A))
  })
}

handle('sessions:refresh', () => watcher?.refresh())
handle('sessions:stop', (id: string) => sessions.stop(id))
handle('sessions:remove', (id: string) => sessions.remove(id))
handle('chat:follow', (sessionId: string, cwd: string, subagent: string) => transcript.follow(sessionId, cwd, subagent, (u) => send('chat', u)))
handle('chat:close', () => transcript.close())
handle('chat:past', (root: string) => history.list(root))
handle('chat:image', async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] })
  return r.canceled ? [] : r.filePaths
})
handle('chat:paste-image', (data: Uint8Array, type: string) => files.keepImage(data, type))
handle('claude:account', () => claude.account())
handle('claude:usage', () => claude.usage())
handle('claude:models', (fresh: boolean) => (fresh ? models.ask((all) => send('models', all)) : models.known()))
handle('claude:stats', () => claude.stats())
handle('claude:sign-out', () => claude.signOut())
handle('folders:list', () => folders())
handle('folders:pick', async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] })
  if (r.canceled || !r.filePaths[0]) return null
  addFolder(r.filePaths[0])
  return r.filePaths[0]
})
handle('folders:forget', (path: string) => writeJson(foldersFile(), folders().filter((f) => f !== path)))
handle('settings:get', () => settings.get())
handle('settings:set', (change: Partial<Settings>) => {
  const all = settings.set(change)
  if (change.updates) void updates.check()
  return all
})
handle('updates:get', () => updates.get())
handle('updates:check', () => updates.check())
handle('updates:download', () => updates.download())
handle('updates:install', () => {
  if (!mayClose()) return
  leaving = true
  updates.install()
})
handle('ext:list', () => extensions.list())
handle('ext:examples', () => extensions.examples())
handle('ext:prepare', async (from: InstallFrom) => {
  if (from.kind !== 'folder') return extensions.prepare(from)
  const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory'], message: 'Choose the folder that contains claudus.json' })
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
  const path = await extensions.pathOf(id)
  addFolder(path)
  return path
})
handle('ext:load', (id: string) => extensions.loadData(id))
handle('ext:save', (id: string, value: unknown) => extensions.saveData(id, value))
handle('tools:list', (root: string) => catalog.list(root))
handle('tools:computer', () => catalog.computer())
handle('tools:add', (id: string) => catalog.add(id))
handle('tools:enable', (id: string, on: boolean) => catalog.enable(id, on))
handle('tools:remove', (id: string) => catalog.remove(id))
handle('project:stacks', (root: string, fresh: boolean) => project.stacks(root, fresh))
handle('files:list', files.list)
handle('files:read', files.read)
handle('files:hash', files.hashOf)
handle('files:write', files.write)
handle('files:commands', files.projectCommands)
handle('paths:look', paths.look)
handle('paths:show', paths.show)
/** Where the last copy went. The next one often belongs next to it. */
let copies = ''
handle('paths:save', async (path: string) => {
  await paths.checkFile(path)
  const r = await dialog.showSaveDialog(win!, { defaultPath: join(copies || app.getPath('downloads'), basename(path)) })
  if (r.canceled || !r.filePath) return ''
  await paths.copyTo(path, r.filePath)
  copies = dirname(r.filePath)
  return r.filePath
})
handle('git:info', (root: string, mode: DiffMode) => git.info(root, mode))
handle('git:original', (root: string, path: string, mode: DiffMode) => git.original(root, path, mode))
handle('git:files', git.files)
handle('git:worktrees', git.worktrees)
handle('git:status', (root: string) => git.status(root))
handle('git:check', (root: string) => git.check(root))
handle('git:branches', (root: string) => git.branches(root))
handle('git:act', (root: string, what: GitAct) => git.act(root, what, (file) => shell.trashItem(file)))
handle('git:message', async (root: string, paths: string[]) => claude.commitMessage(await git.patch(root, paths)))
handle('pty:open', (id: string, req: PtyRequest, cols: number, rows: number) =>
  pty.open(id, req, cols, rows, (d) => send('pty:data', id, d), (e) => send('pty:exit', e)))
handle('pty:input', pty.input)
handle('pty:resize', pty.resize)
handle('pty:close', pty.close)
handle('app:unsaved', (n: number) => void (unsaved = n))
handle('app:open-link', (url: string, browser?: BrowserId) => browsers.openLink(url, browser))
handle('app:browsers', () => browsers.list())
handle('snippets:servers', () => snippets.servers())
handle('snippets:save', async (name: string, text: string) => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('downloads'), basename(name)) })
  if (r.canceled || !r.filePath) return ''
  // A script says in its first line what runs it. Then the file can be started as it is.
  await writeFile(r.filePath, text.endsWith('\n') ? text : `${text}\n`, { mode: text.startsWith('#!') ? 0o755 : 0o644 })
  return r.filePath
})

/** Asks first if files have unsaved changes. */
function mayClose(): boolean {
  if (!unsaved || leaving) return true
  return dialog.showMessageBoxSync(win!, {
    type: 'warning', buttons: ['Keep editing', 'Discard and close'], defaultId: 0, cancelId: 0,
    message: unsaved === 1 ? '1 file has unsaved changes.' : `${unsaved} files have unsaved changes.`
  }) === 1
}

function menu(): void {
  // Plain Ctrl+letter belongs to the terminal on Linux and Windows.
  const mod = mac ? 'Cmd' : 'Ctrl+Shift'
  const item = (label: string, action: string, accelerator?: string): MenuItemConstructorOptions => ({
    label, accelerator, click: () => send('menu', action)
  })
  const newer = item('Check for Updates…', 'updates')
  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{
      label: 'Claudus',
      submenu: [
        { role: 'about' }, newer, { type: 'separator' }, { role: 'services' }, { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }
      ]
    } as MenuItemConstructorOptions] : []),
    {
      label: 'File',
      submenu: [
        item('New Chat', 'new-chat', `${mod}+N`),
        item('Open Folder…', 'open-folder', `${mod}+O`),
        { type: 'separator' },
        item('Go to File…', 'go-to-file', `${mod}+P`),
        item('Save', 'save', mac ? 'Cmd+S' : undefined),
        item('Close File', 'close-file', `${mod}+W`),
        { type: 'separator' },
        item('Settings…', 'settings', `${mod}+,`),
        item('Extensions…', 'extensions', mac ? 'Cmd+Shift+X' : 'Ctrl+Shift+X'),
        ...(mac ? [] : [{ type: 'separator' }, { role: 'quit' }] as MenuItemConstructorOptions[])
      ]
    },
    { role: 'editMenu' },
    {
      label: 'Claude Code',
      submenu: [
        item('Run a Command…', 'commands', `${mod}+K`),
        item('Tune Up…', 'tune-up', `${mod}+U`),
        item('Add Selection to Conversation', 'mention', `${mod}+L`),
        { type: 'separator' },
        item('Next Agent That Needs You', 'next', `${mod}+J`),
        item('Mark Chat as Ended', 'end-chat')
      ]
    },
    {
      label: 'Project',
      submenu: [
        item('Run', 'run', `${mod}+R`),
        item('Build', 'build', `${mod}+B`),
        item('Test', 'test'),
        { type: 'separator' },
        item('Stop', 'stop-run')
      ]
    },
    {
      label: 'Git',
      submenu: [
        item('Commit…', 'git-commit', mac ? 'Cmd+Shift+K' : undefined),
        item('Pull', 'git-pull'),
        item('Push', 'git-push'),
        { type: 'separator' },
        item('Switch Branch…', 'git-branch'),
        item('Check the Remote', 'git-check')
      ]
    },
    {
      label: 'View',
      submenu: [
        item('Toggle Terminal', 'terminal', 'Ctrl+`'),
        item('Toggle Files', 'files', `${mod}+E`),
        item('Next Tab', 'next-tab', 'Ctrl+Tab'),
        item('Previous Tab', 'previous-tab', 'Ctrl+Shift+Tab'),
        { type: 'separator' },
        { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'togglefullscreen' }, { role: 'toggleDevTools' }
      ]
    },
    ...(mac ? [{ role: 'windowMenu' } as MenuItemConstructorOptions] : []),
    { role: 'help', submenu: [item('How Claudus Works', 'help', mac ? 'Cmd+/' : 'Ctrl+Shift+/'), item('Setup Guide…', 'setup'), ...(mac ? [] : [newer])] }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1480, height: 920, minWidth: 900, minHeight: 560,
    backgroundColor: settings.get().background,
    title: 'Claudus',
    titleBarStyle: mac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 15 },
    autoHideMenuBar: true,
    // The other systems take it from the installed app.
    ...(process.platform === 'linux' ? { icon: join(app.getAppPath(), 'build/icon.png') } : {}),
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, spellcheck: false }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void browsers.openLink(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  // A panel stays on its own pages. Going to a website could carry data out.
  win.webContents.on('will-frame-navigate', (e) => { if (!e.isMainFrame && !e.url.startsWith('ext://')) e.preventDefault() })
  win.webContents.session.setPermissionRequestHandler((_w, permission, done) => done(permission === 'clipboard-sanitized-write'))
  win.on('close', (e) => { if (!mayClose()) e.preventDefault() })
  win.on('closed', () => {
    win = undefined
    unsaved = 0
    pty.closeAll()
    transcript.close()
    watcher?.stop()
    watcher = undefined
  })
  win.webContents.on('did-finish-load', () => {
    watcher?.stop()
    pty.closeAll()
    watcher = sessions.watch(
      () => !!win?.isFocused(),
      (u) => send('sessions', u),
      (s) => {
        if (win?.isFocused() || !settings.get().notify || !Notification.isSupported()) return
        const n = new Notification({ title: `${displayName(s)} needs you`, body: waitingText(s) })
        n.on('click', () => { win?.show(); send('select', keyOf(s)) })
        n.show()
      }
    )
  })
  void win.loadURL(devUrl ?? 'app://claudus/index.html')
}

void app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const url = new URL(req.url)
    const file = resolve(rendererDir, '.' + decodeURIComponent(url.pathname))
    if (url.host !== 'claudus' || !isInside(rendererDir, file)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
  protocol.handle('ext', extensions.serve)
  claude.watchStats((all) => send('stats', all))
  extensions.start((all) => send('extensions', all))
  void catalog.refresh().catch(() => {})
  updates.start((u) => {
    if (u.phase !== 'restarting') leaving = false
    send('update', u)
  })
  folders().forEach(allowRoot)
  menu()
  createWindow()
  // Holding up the quit would cancel the shutdown of the computer.
  powerMonitor.on('shutdown', () => { hurry = true })
  app.on('activate', () => { if (!win) createWindow() })
})
app.on('window-all-closed', () => { if (!mac) app.quit() })
// A terminal that ends while the app is being taken down makes it crash, so they go first.
let hurry = false
app.on('will-quit', (e) => {
  if (hurry || !pty.anyOpen()) return
  e.preventDefault()
  void pty.endAll().then(() => {
    hurry = true
    app.quit()
  })
})
