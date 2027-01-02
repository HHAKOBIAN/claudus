import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Accounts } from '../shared/accounts'
import type { Excerpt, Results } from '../shared/archive'
import type { Breaks } from '../shared/breaks'
import type { Browser, BrowserId } from '../shared/browsers'
import type { Added, Found, Part } from '../shared/catalog'
import type { ChatUpdate } from '../shared/chat'
import type { EditorTheme } from '../shared/editor-theme'
import type { ExtensionInfo, InstallFrom, Manifest, Preview, StarterKind } from '../shared/extensions'
import type { Changed, Check, Checked, Helpers, ProjectTool } from '../shared/linters'
import type { Branch, GitAct, RepoCheck, RepoStatus } from '../shared/repo'
import type { Models } from '../shared/models'
import type { Found as Path } from '../shared/paths'
import type { Connection, Ending, Wanted } from '../shared/services'
import type { Settings } from '../shared/settings'
import type { Heard, Speech, SpeechModelId } from '../shared/speech'
import type { Spend } from '../shared/spend'
import type { Stack } from '../shared/stacks'
import type { Update } from '../shared/updates'
import type { WebTab } from '../shared/web'
import type { Account, Limit, SessionStats } from '../shared/usage'
import type { Blame, DiffMode, DirEntry, FileContent, GitInfo, PastChat, ProjectCommand, PtyExit, PtyRequest, SessionsUpdate, View, WriteResult } from '../shared/types'

const call = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args)
const on = <A extends unknown[]>(channel: string, fn: (...args: A) => void): void => {
  ipcRenderer.on(channel, (_e, ...args) => fn(...(args as A)))
}

const api = {
  platform: process.platform,
  refresh: () => call<SessionsUpdate | undefined>('sessions:refresh'),
  // account: which of the person's Claude accounts, empty for the one that Claude Code uses by itself.
  stopAgent: (id: string, account: string) => call<void>('sessions:stop', id, account),
  removeAgent: (id: string, account: string) => call<void>('sessions:remove', id, account),
  /** The chat is on screen, so its answer is not new any more. */
  chatRead: (key: string) => call<void>('sessions:read', key),
  followChat: (sessionId: string, cwd: string, subagent: string) => call<void>('chat:follow', sessionId, cwd, subagent),
  closeChat: () => call<void>('chat:close'),
  pastChats: (root: string) => call<PastChat[]>('chat:past', root),
  /** Finds what was said in any chat. n: a number of its own, for what comes before the answer. Null when something else was asked since. */
  search: (n: number, query: string, project: string) => call<Results | null>('archive:search', n, query, project),
  /** What each chat of this account used since then. */
  spend: (n: number, from: number, account: string) => call<Spend | null>('archive:spend', n, from, account),
  /** The messages around one of them. */
  readChat: (sessionId: string, query: string, id: string, before: number, after: number) => call<Excerpt | null>('archive:read', sessionId, query, id, before, after),
  /** A chat to open. Null when its folder is gone. */
  findChat: (sessionId: string) => call<PastChat | null>('archive:open', sessionId),
  pickImages: () => call<string[]>('chat:image'),
  pasteImage: (data: Uint8Array, type: string) => call<string>('chat:paste-image', data, type),
  /** Puts text in a file of its own, and says where. */
  keepText: (text: string) => call<string>('chat:keep-text', text),
  /** Where a file is that the person picked, dropped or pasted. Empty when it has no place of its own. */
  pathOf: (file: File) => webUtils.getPathForFile(file),
  speech: () => call<Speech>('speech:status'),
  speechGet: (id: SpeechModelId) => call<void>('speech:get', id),
  speechCancel: () => call<void>('speech:cancel'),
  speechRemove: (id: SpeechModelId) => call<void>('speech:remove', id),
  /** Writes down what is said in 16-bit sound of one channel. Null when it was stopped. job: a name for it, to stop it with. */
  listen: (job: string, data: Uint8Array, id: SpeechModelId, languages: string[]) => call<Heard | null>('speech:listen', job, data, id, languages),
  hush: (job: string) => call<void>('speech:hush', job),
  account: (account: string) => call<Account>('claude:account', account),
  usage: (account: string) => call<{ at: number; limits: Limit[] }>('claude:usage', account),
  models: (account: string, fresh: boolean) => call<Models | null>('claude:models', account, fresh),
  stats: () => call<SessionStats[]>('claude:stats'),
  signOut: (account: string) => call<Account>('claude:sign-out', account),
  accounts: () => call<Accounts>('accounts:list'),
  /** Accounts that are on this computer and not in the list, and whether the first one has instructions to share. */
  accountsLook: () => call<{ found: { id: string; dir: string }[]; instructions: boolean }>('accounts:look'),
  /** Makes the folder for one more account, and says its id. Signing in comes after that. */
  accountAdd: (name: string, instructions: boolean) => call<string>('accounts:add', name, instructions),
  accountUse: (id: string) => call<void>('accounts:use', id),
  accountRename: (id: string, name: string) => call<void>('accounts:rename', id, name),
  /** Takes it off the list. Its folder stays. */
  accountForget: (id: string) => call<void>('accounts:forget', id),
  folders: () => call<string[]>('folders:list'),
  pickFolder: () => call<string | null>('folders:pick'),
  forgetFolder: (path: string) => call<void>('folders:forget', path),
  settings: () => call<Settings>('settings:get'),
  setSettings: (change: Partial<Settings>) => call<Settings>('settings:set', change),
  breaks: () => call<Breaks>('breaks:get'),
  /** Starts a break, the suggested one if id is empty. */
  breakTake: (id: string) => call<void>('breaks:take', id),
  breakEnd: () => call<void>('breaks:end'),
  breakLater: () => call<void>('breaks:later'),
  /** Suggests something else. */
  breakOther: () => call<void>('breaks:other'),
  extensions: () => call<ExtensionInfo[]>('ext:list'),
  extExamples: () => call<Manifest[]>('ext:examples'),
  extPrepare: (from: InstallFrom) => call<Preview | null>('ext:prepare', from),
  extInstall: (token: string) => call<string>('ext:install', token),
  extCancel: (token: string) => call<void>('ext:cancel', token),
  extEnable: (id: string, on: boolean) => call<void>('ext:enable', id, on),
  extRemove: (id: string) => call<void>('ext:remove', id),
  extCreate: (name: string, kind: StarterKind) => call<string>('ext:create', name, kind),
  extEdit: (id: string) => call<string>('ext:edit', id),
  editorThemes: () => call<EditorTheme[]>('editors:themes'),
  /** Keeps one of them. Gives what the settings call it. */
  editorUse: (id: string) => call<string>('editors:use', id),
  extLoad: (id: string) => call<unknown>('ext:load', id),
  extSave: (id: string, value: unknown) => call<void>('ext:save', id, value),
  tools: (root: string, account: string) => call<{ added: Added[]; found: Found[] }>('tools:list', root, account),
  computer: () => call<Part[]>('tools:computer'),
  toolAdd: (id: string, account: string) => call<void>('tools:add', id, account),
  /** Adds what one account has from the list of Claudus to another one, and says how many. */
  toolsCopy: (from: string, to: string) => call<number>('tools:copy', from, to),
  toolEnable: (id: string, on: boolean, account: string) => call<void>('tools:enable', id, on, account),
  toolRemove: (id: string, account: string) => call<void>('tools:remove', id, account),
  /** Services on the internet that Claude Code is connected to, such as Gmail. */
  services: (account: string) => call<{ all: Connection[]; off: boolean }>('services:list', account),
  /** Adds one and waits for the person to sign in with the browser. */
  serviceConnect: (wanted: Wanted, account: string) => call<Ending>('services:connect', wanted, account),
  serviceSignIn: (name: string, account: string) => call<Ending>('services:sign-in', name, account),
  serviceCancel: () => call<void>('services:cancel'),
  /** Opens the page to sign in once more. */
  serviceAgain: () => call<void>('services:again'),
  serviceDisconnect: (name: string, account: string) => call<void>('services:disconnect', name, account),
  stacks: (root: string, fresh: boolean) => call<Stack[]>('project:stacks', root, fresh),
  list: (root: string, path: string) => call<DirEntry[]>('files:list', root, path),
  read: (root: string, path: string) => call<FileContent>('files:read', root, path),
  hash: (root: string, path: string) => call<string | null>('files:hash', root, path),
  write: (root: string, path: string, text: string, expected: string | null) =>
    call<WriteResult>('files:write', root, path, text, expected),
  /** What formats this file and what looks for problems in it. */
  codeHelpers: (root: string, path: string, fresh = false) => call<Helpers>('code:helpers', root, path, fresh),
  codeProject: (root: string) => call<{ allowed?: boolean; tools: ProjectTool[] }>('code:project', root),
  /** Whether the tools of this project may run. */
  codeAllow: (root: string, yes: boolean) => call<void>('code:allow', root, yes),
  codeLint: (root: string, path: string, text: string) => call<Checked[]>('code:lint', root, path, text),
  /** What the text is once everything is solved that they can solve by themselves. Nothing is saved. */
  codeFix: (root: string, path: string, text: string) => call<Changed>('code:fix', root, path, text),
  codeFormat: (root: string, path: string, text: string) => call<Changed>('code:format', root, path, text),
  /** Looks for problems in these files as they are saved. */
  codeCheck: (root: string, paths: string[]) => call<Check>('code:check', root, paths),
  /** Solves and saves, and says which files are different now. */
  codeFixFiles: (root: string, paths: string[]) => call<{ changed: string[]; failed: string }>('code:fix-files', root, paths),
  /** A picture, a PDF or a page, from this folder or by its full path. */
  view: (root: string, path: string) => call<View>('view:file', root, path),
  /** The page that a step of the conversation on screen made. */
  viewPage: (use: string) => call<View>('view:page', use),
  /** From now on this page may load from other computers. */
  viewOnline: (id: string) => call<void>('view:online', id),
  projectCommands: (root: string, account: string) => call<ProjectCommand[]>('files:commands', root, account),
  /** Which of these are really there. An empty root is for full paths only. */
  look: (root: string, names: string[]) => call<(Path | null)[]>('paths:look', root, names),
  /** Shows it in Finder, Explorer or the file manager. */
  showPath: (path: string) => call<void>('paths:show', path),
  /** Asks where, copies it there, and says where it went. Empty when nothing was saved. */
  savePath: (path: string) => call<string>('paths:save', path),
  /** from: when the chat on screen began, in ms, or 0. */
  gitInfo: (root: string, mode: DiffMode, from: number) => call<GitInfo>('git:info', root, mode, from),
  gitOriginal: (root: string, path: string, mode: DiffMode, from: number) => call<string>('git:original', root, path, mode, from),
  gitFiles: (root: string) => call<string[]>('git:files', root),
  blame: (root: string, path: string, line: number, text: string) => call<Blame | null>('git:blame', root, path, line, text),
  worktrees: (root: string) => call<string[]>('git:worktrees', root),
  repoStatus: (root: string) => call<RepoStatus>('git:status', root),
  repoCheck: (root: string) => call<RepoCheck>('git:check', root),
  branches: (root: string) => call<Branch[]>('git:branches', root),
  gitAct: (root: string, what: GitAct) => call<RepoCheck>('git:act', root, what),
  commitMessage: (root: string, paths: string[], account: string) => call<string>('git:message', root, paths, account),
  ptyOpen: (id: string, req: PtyRequest, cols: number, rows: number) => call<void>('pty:open', id, req, cols, rows),
  ptyInput: (id: string, data: string) => call<void>('pty:input', id, data),
  ptyResize: (id: string, cols: number, rows: number) => call<void>('pty:resize', id, cols, rows),
  ptyClose: (id: string) => call<void>('pty:close', id),
  update: () => call<Update>('updates:get'),
  updateCheck: () => call<Update>('updates:check'),
  updateDownload: () => call<void>('updates:download'),
  updateInstall: () => call<void>('updates:install'),
  setUnsaved: (n: number) => call<void>('app:unsaved', n),
  /** Opens it where the settings say. browser: in this one, or in the usual one if it is empty. */
  openLink: (url: string, browser?: BrowserId | '') => call<void>('app:open-link', url, browser),
  /** The web pages in the tabs of this window. */
  webList: () => call<WebTab[]>('web:list'),
  webOpen: (url: string) => call<void>('web:open', url),
  webGo: (id: string, url: string) => call<void>('web:go', id, url),
  webAct: (id: string, what: 'back' | 'forward' | 'reload' | 'stop') => call<void>('web:act', id, what),
  webClose: (id: string) => call<void>('web:close', id),
  /** Where this page goes, or null when none of them is in sight. */
  webPlace: (id: string, at: { x: number; y: number; width: number; height: number } | null) => call<void>('web:place', id, at),
  webPicture: (id: string) => call<string>('web:picture', id),
  webFocus: (id: string) => call<void>('web:focus', id),
  /** fresh: this text is new. Empty text ends it. */
  webSearch: (id: string, text: string, forward: boolean, fresh: boolean) => call<void>('web:search', id, text, forward, fresh),
  /** Asks, and says whether everything was forgotten. */
  webForget: () => call<boolean>('web:forget'),
  browsers: () => call<Browser[]>('app:browsers'),
  servers: () => call<string[]>('snippets:servers'),
  /** Asks where, and says where it went. Empty when nothing was saved. */
  saveSnippet: (name: string, text: string) => call<string>('snippets:save', name, text),
  /** What this window starts with. agent: goes on screen first. alone: there is no other window. */
  begin: () => call<{ folder: string; only: boolean; agent: string; alone: boolean }>('window:begin'),
  /** Tells what is on screen: which window a project has, and what opens at the next start. */
  shows: (folder: string, only: boolean) => call<void>('window:shows', folder, only),
  /** Opens a window for the project of this folder, or shows the one that has it. An empty folder: a new window. */
  openWindow: (folder: string, only: boolean, agent = '') => call<void>('window:open', folder, only, agent),
  onSessions: (fn: (u: SessionsUpdate) => void) => on('sessions', fn),
  onChat: (fn: (u: ChatUpdate) => void) => on('chat', fn),
  onArchive: (fn: (n: number, part: Results | { read: number; of: number }) => void) => on('archive', fn),
  onStats: (fn: (all: SessionStats[]) => void) => on('stats', fn),
  onModels: (fn: (account: string, all: Models) => void) => on('models', fn),
  onExtensions: (fn: (all: ExtensionInfo[]) => void) => on('extensions', fn),
  /** A page of this extension kept something, in another window. */
  onExtSaved: (fn: (id: string, value: unknown) => void) => on('ext:saved', fn),
  onUsage: (fn: (account: string, next: { at: number; limits: Limit[] }) => void) => on('usage', fn),
  onSpeech: (fn: (s: Speech) => void) => on('speech', fn),
  onHeard: (fn: (job: string, share: number) => void) => on('speech:heard', fn),
  /** Someone signed in or out in another window. */
  onAccount: (fn: (account: string) => void) => on('account', fn),
  /** One was added, renamed or taken off the list, or a project was used with another one. */
  onAccounts: (fn: (all: Accounts) => void) => on('accounts', fn),
  onSettings: (fn: (all: Settings) => void) => on('settings', fn),
  onBreaks: (fn: (b: Breaks) => void) => on('breaks', fn),
  /** Another window said whether the tools of a project may run. */
  onAllowed: (fn: () => void) => on('code:allowed', fn),
  onFolders: (fn: (all: string[]) => void) => on('folders', fn),
  onUpdate: (fn: (u: Update) => void) => on('update', fn),
  /** Something about a web page changed. front: the person wants to see it. */
  onWeb: (fn: (t: WebTab, front: boolean) => void) => on('web', fn),
  onWebGone: (fn: (id: string) => void) => on('web:gone', fn),
  onWebFound: (fn: (id: string, at: number, of: number) => void) => on('web:found', fn),
  /** The person chose this text in a page for the message. */
  onWebText: (fn: (id: string, text: string) => void) => on('web:text', fn),
  /** A page wanted to save a file. */
  onWebDownload: (fn: (name: string, url: string) => void) => on('web:download', fn),
  onWebFull: (fn: () => void) => on('web:full', fn),
  /** A page or a PDF wants to open this address. */
  onLink: (fn: (url: string) => void) => on('link', fn),
  onSelect: (fn: (key: string) => void) => on('select', fn),
  onMenu: (fn: (action: string) => void) => on('menu', fn),
  /** The shortcuts of now. The main process looks for them where this window hears no keys. */
  setKeys: (chords: string[], inPages: string[]) => call<void>('window:keys', chords, inPages),
  /** One of them was pressed in the panel of an extension, a page or a PDF. web: in a web page, which had the keyboard. */
  onKey: (fn: (chord: string, web?: boolean) => void) => on('key', fn),
  onPtyData: (fn: (id: string, data: string) => void) => on('pty:data', fn),
  onPtyExit: (fn: (e: PtyExit) => void) => on('pty:exit', fn)
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
