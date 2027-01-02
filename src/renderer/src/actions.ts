import { nextTick } from 'vue'
import { COMMANDS } from '../../shared/commands'
import { byValue, LEVELS, levelName, PLANNER } from '../../shared/models'
import { bucketOf, canAttach } from '../../shared/sessions'
import { account } from './account'
import { several } from './accounts'
import { toggleBreak } from './breaks'
import { blank, canRemote, chatting, composer, interrupt, newChat, options, pick, running as runs, setRemote, showTerminal, tune, working, type Tune } from './chat'
import { askToFix, fixProblems, flip, format, nextProblem, quickFix } from './code'
import { canSend, runCommand } from './commands'
import { active, closeDoc, cycle, editor, editorRef, inFront, save, seen, sharing, toggleDiff } from './docs'
import { finder } from './find'
import { openBranches, openCommit, perform, push } from './git'
import { fromPage, modelKeys } from './keys'
import { ASKS, askAbout, mention, toConversation } from './mention'
import { inSight, openMenu } from './menus'
import { models } from './models'
import { act as runTask, menu as runMenu, stopUsual } from './run'
import { change, inBrowser, otherTheme, resizeCode, running, settings } from './settings'
import { activePane, checkRepo, endChat, focusPane, listOrder, newShell, nextWaiting, openServices, openSettings, project, reviewChanges, select, selected, state, toast, toggleTerminal, type Overlay } from './store'
import { checkUpdates } from './updates'
import { addAddress, bar, focusPage, isWeb, newTab, onPage, onScreen, step } from './web'
import { openProject, openWindow } from './windows'
import { DETAIL } from './words'

/** These can hold something typed or half done, so another one doesn't replace them. */
export const busy = (): boolean => state.overlay === 'extensions' || state.overlay === 'setup' || !!state.opening
const show = (o: Overlay) => (): void => void (state.overlay = o)
const inRepo = (fn: () => unknown) => (): void => void (state.repo.isRepo ? fn() : toast('Open a folder with a git repository first.'))

// ---- Where the keyboard goes ----

function toMessage(): void {
  state.front = 'chat'
  state.large = false
  void nextTick(() => {
    const card = document.querySelector<HTMLElement>('.conv .card')
    if (card) card.focus()
    else if (chatting.value || blank.value) composer.focus()
    else if (activePane.value) focusPane(activePane.value.id)
  })
}
const PARTS: [string, (part: HTMLElement) => void][] = [
  ['.agents', (e) => (e.querySelector<HTMLElement>('.row.on .main') ?? e.querySelector<HTMLElement>('.main, .new'))?.focus()],
  ['.editor', (e) => (onScreen.value?.web.url ? focusPage() : editorRef.value ? editorRef.value.focus() : e.querySelector<HTMLElement>('[tabindex="0"], iframe, button')?.focus())],
  ['.conv', toMessage],
  ['.shells', () => state.activeShell && focusPane(state.activeShell)],
  ['.files', (e) => e.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()]
]
function goPart(by: number): void {
  const there = PARTS.map(([what, go]) => ({ el: document.querySelector<HTMLElement>(what), go })).filter((p) => inSight(p.el))
  const at = there.findIndex((p) => (fromPage.value ? p.el!.matches('.editor') : p.el!.contains(document.activeElement)))
  const next = there[at < 0 ? 0 : (at + by + there.length) % there.length]
  next?.go(next.el!)
}
/** In the chat, or in the file or website that is in front of it, or where the keyboard is. */
function findHere(): void {
  if (onScreen.value && (inFront.value || fromPage.value || document.activeElement?.closest('.editor'))) return bar.find()
  if (sharing.value && inFront.value && seen.value?.text && seen.value.code && editorRef.value) {
    editorRef.value.focus()
    return void editorRef.value.getAction('actions.find')?.run()
  }
  if (selected.value && !chatting.value) return toast('Go back to the chat first. Claude Code\'s own screen has no search.')
  state.front = 'chat'
  void nextTick(() => finder.open())
}
function goChat(by: number): void {
  const all = listOrder.value
  if (!all.length) return toast('There are no chats in the list.')
  const at = all.indexOf(state.selected ?? '')
  select(all[at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length])
}

// ---- Model and answers ----

/** Opens a menu of the chat, which can be behind a file. */
const chatMenu = (name: string, first?: string) => (): void => {
  state.front = 'chat'
  void nextTick(() => { if (!openMenu(name, first)) toast('Open a chat first.') })
}
/** Changes the chat on screen, or the new one that is being written. */
function set(to: Tune, says: string): void {
  if (blank.value) pick(to)
  else if (chatting.value && selected.value && canAttach(selected.value)) tune(to)
  else return toast('Open a chat first.')
  toast(says)
}
/** Why effort and ultracode can't be changed right now, whatever the model can do. */
const notNow = (): string => (blank.value ? '' : !chatting.value ? 'Open a chat first.' : runs.value.name ? '' : 'Claude Code has not said yet which model this chat has. Try again in a moment.')
const levels = (): { all: string[]; now: string } => {
  if (!blank.value) return { all: runs.value.levels, now: runs.value.effort || runs.value.model?.effort || '' }
  const m = byValue(models.value, options.value.model)
  return { all: m?.efforts ?? LEVELS, now: options.value.effort || m?.effort || '' }
}
function effort(by: number): void {
  if (notNow()) return toast(notNow())
  const { all, now } = levels()
  if (!all.length) return toast('This model has no effort levels.')
  const at = all.indexOf(now)
  const next = all[Math.max(0, Math.min(all.length - 1, at < 0 ? Math.floor(all.length / 2) : at + by))]
  if (next === now) return toast(`${levelName(next)} is the ${by > 0 ? 'highest' : 'lowest'} effort.`)
  set({ effort: next }, `Effort: ${levelName(next)}`)
}
function ultracode(): void {
  if (notNow()) return toast(notNow())
  const m = blank.value ? byValue(models.value, options.value.model) : runs.value.model
  const on = blank.value ? !!options.value.ultracode : runs.value.ultracode
  if (!on && !m?.ultracode) return toast('Ultracode is not available with this model.')
  set({ ultracode: !on }, on ? 'Ultracode is off.' : 'Ultracode is on.')
}
function remote(): void {
  if (!canRemote.value) return toast('Remote control needs a sign-in with a Claude account.')
  if (blank.value) {
    pick({ remote: !options.value.remote })
    toast(options.value.remote ? 'Remote control is on for this chat.' : 'Remote control is off for this chat.')
  } else if (selected.value && canAttach(selected.value) && selected.value.remote !== undefined) void setRemote(!selected.value.remote)
  else toast('Open a chat that is running first.')
}
function detail(): void {
  const next = DETAIL[(DETAIL.findIndex((d) => d.key === settings.detail) + 1) % DETAIL.length]
  void change({ detail: next.key })
  toast(`${next.name}: ${next.about}`)
}
function reasoning(): void {
  void change({ reasoning: !settings.reasoning })
  toast(settings.reasoning ? 'Reasoning is shown, in chats that start from now on.' : 'Reasoning is hidden.')
}

// ---- Files ----

const withFile = (fn: (d: NonNullable<typeof seen.value>) => unknown) => (): void => void (seen.value ? fn(seen.value) : toast('Open a file first.'))

const ACTIONS: Record<string, (n: number) => unknown> = {
  'new-chat': () => newChat(),
  next: nextWaiting,
  chat: (n) => { const key = listOrder.value[n - 1]; if (key) select(key); else toast(`There is no chat ${n} in the list.`) },
  'next-chat': () => goChat(1),
  'previous-chat': () => goChat(-1),
  find: findHere,
  search: show('search'),
  stop: () => (working.value ? interrupt() : toast('Claude is not answering right now.')),
  'end-chat': () => (selected.value && bucketOf(selected.value) === 'ready' ? endChat(selected.value) : toast('Only a chat that is ready can be marked as ended.')),
  scope: () => (project.value ? (state.only = !state.only) : toast('Open a project first.')),

  write: toMessage,
  add: chatMenu('add'),
  mention: () => (isWeb(active.value) ? addAddress(active.value) : mention()),
  ...Object.fromEntries(ASKS.map(([id, , text]) => [`ask-${id}`, () => (id === 'fix' ? askToFix() : askAbout(text))])),

  model: chatMenu('model'),
  effort: chatMenu('model', 'input[type="range"]'),
  'effort-up': () => effort(1),
  'effort-down': () => effort(-1),
  ultracode,
  mode: chatMenu('mode'),
  remote,
  context: chatMenu('context'),
  usage: () => openMenu('account') || toast(account.value ? 'Sign in to Claude Code first.' : 'Claude Code has not answered yet.'),
  account: () => {
    if (!several.value) return openSettings('accounts')
    if (!blank.value) newChat()
    state.front = 'chat'
    void nextTick(() => openMenu('who'))
  },
  spend: () => Object.assign(state, { spendOf: '', overlay: 'spend' }),
  'tune-up': show('tune'),
  detail,
  reasoning,
  screen: () => (selected.value && canAttach(selected.value) && !state.activeExtra ? showTerminal(chatting.value) : toast('Open a chat that is running first.')),

  'go-to-file': show('files'),
  save: () => seen.value && save(seen.value),
  'close-file': () => seen.value && closeDoc(seen.value),
  'next-tab': () => cycle(1),
  'previous-tab': () => cycle(-1),
  files: () => (state.showFiles = !state.showFiles),
  changes: reviewChanges,
  large: () => (state.showFiles && state.sideTab.startsWith('ext:') ? (state.large = !state.large) : toast('Open the panel of an extension first, such as Office.')),
  diff: withFile((d) => (d.text && !d.fixed && !d.gone ? toggleDiff(d) : toast('There are no changes to show for this file.'))),
  look: withFile((d) => (d.view && d.text ? editor.turn(!d.code) : toast('This file can only be seen in one way.'))),
  place: () => openMenu('place') || openSettings('look'),

  'web-tab': newTab,
  'web-address': () => (onScreen.value ? bar.address() : newTab()),
  'web-back': step('back'),
  'web-forward': step('forward'),
  'web-reload': step('reload'),
  'web-browser': () => onPage((d) => (d.web.url ? inBrowser(d.web.url) : toast('This tab has no address yet.'))),

  format,
  'next-problem': () => nextProblem(1),
  'previous-problem': () => nextProblem(-1),
  'quick-fix': quickFix,
  'fix-problems': fixProblems,
  problems: withFile(() => openMenu('problems') || toast('There are no problems in this file.')),
  blame: () => flip('blame', 'Behind a line you see who changed it last.', 'Who changed a line is hidden.'),
  map: () => flip('map', 'The map of a file is at its right side.', 'The map of the file is hidden.'),

  'open-folder': openProject,
  run: () => runTask('run'),
  build: () => runTask('build'),
  test: () => runTask('test'),
  tasks: () => (project.value ? runMenu.show() : toast('Open an agent or a folder first.')),
  'stop-run': stopUsual,
  terminal: toggleTerminal,
  'new-terminal': newShell,

  'git-commit': inRepo(openCommit),
  'git-push': inRepo(push),
  'git-pull': inRepo(() => perform('pull')),
  'git-branch': inRepo(openBranches),
  'git-check': inRepo(checkRepo),

  commands: show('commands'),
  'next-part': () => goPart(1),
  'previous-part': () => goPart(-1),
  'new-window': () => openWindow(),
  'close-window': () => window.close(),
  'text-larger': () => resizeCode(1),
  'text-smaller': () => resizeCode(-1),
  theme: () => change({ theme: otherTheme() }),
  break: toggleBreak,
  settings: () => openSettings(),
  shortcuts: () => openSettings('shortcuts'),
  extensions: show('extensions'),
  services: openServices,
  updates: checkUpdates,
  setup: show('setup'),
  help: show('help')
}
/** They change nothing that a window on top is about. */
const ANYWHERE = new Set(['new-window', 'close-window', 'text-larger', 'text-smaller', 'theme', 'break', 'save'])

/** The part behind the name of its kind: a model, a command, or something of an extension. */
function other(id: string): unknown {
  const m = modelKeys.value.find((x) => x.id === id)
  if (m) return set({ model: m.model.value }, `Model: ${m.model.name}${m.model.value === PLANNER && blank.value ? '. This chat starts in Plan mode.' : ''}`)
  if (id.startsWith('claude:')) {
    const c = COMMANDS.find((x) => id === `claude:${x.name}`)
    if (!c) return
    return canSend.value ? toConversation(c.args ? `${c.name} ` : c.name, !c.args) : toast(`Open a chat first. ${c.name} goes to the chat on screen.`)
  }
  const [, ext, kind, name] = /^ext:([^:]+):(panel|command|template|theme):(.+)$/s.exec(id) ?? []
  const has = running.value.find((e) => e.id === ext)?.manifest
  if (!has) return
  // Long names are cut in the settings.
  const is = (title: string): boolean => `ext:${ext}:${kind}:${title}`.slice(0, 200) === id
  if (kind === 'panel') return showPanel(ext, Number(name))
  if (kind === 'command') { const c = has.commands.find((x) => is(x.title)); return c && runCommand(c) }
  if (kind === 'theme') { const t = has.themes.find((x) => is(x.name)); return t && change({ theme: `${ext}/${t.name}` }) }
  const t = has.templates.find((x) => is(x.title))
  return t && newChat({ prompt: t.prompt, model: t.model, effort: t.effort, permissionMode: t.permissionMode })
}
export function showPanel(ext: string, i: number): void {
  state.showFiles = true
  state.sideTab = `ext:${ext}:${i}`
}

/** Does what a menu item, a shortcut or the search asks for. n: the digit, for the ones that have several. */
export function act(id: string, n = 0): void {
  if (state.overlay || state.opening) {
    if (!ANYWHERE.has(id)) {
      // The search in all chats has a field of its own.
      if (busy() || id === 'find') return
      state.overlay = null
      // These keys close what is on top, and that was not the file.
      if (id === 'close-file') return
    }
  }
  void (ACTIONS[id] ? ACTIONS[id](n) : other(id))
}
