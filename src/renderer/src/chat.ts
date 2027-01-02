import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { modelName, type Chat, type ChatItem } from '../../shared/chat'
import { pageAddress, type PageRef } from '../../shared/pages'
import type { Todo } from '../../shared/progress'
import { byId, byValue, LEVELS, PLANNER } from '../../shared/models'
import { bucketOf, canAttach, isAsking, keyOf, projectOf } from '../../shared/sessions'
import type { NewAgent, Session } from '../../shared/types'
import { clipsIn, describe, isVideo, type Clip, type Said } from '../../shared/video'
import { account, stats } from './account'
import { current, pickAccount } from './accounts'
import { keepAll, strings } from './keep'
import { models, refreshModels } from './models'
import { settings } from './settings'
import { attach, closePane, dispatch, fail, focusPane, hooks, openFolder, pickFolder, root, screens, selected, state, subagent, toast, type Pane } from './store'
import { ready, hear } from './speech'
import { readVideo, type Seen } from './video'

export const items = shallowRef<ChatItem[]>([])
export const chat = reactive({ sessionId: '', subagent: '', todos: [] as Todo[], at: 0, tokens: 0, model: '', mode: '', ultracode: undefined as Chat['ultracode'], ask: undefined as Chat['ask'], cut: false, missing: false, loaded: false })

/** The newest version of each page that Claude made in this chat, by its address. */
export const pages = computed(() => new Map(items.value.flatMap((i) => (i.kind === 'tool' && i.tool.page ? [[i.tool.page.url, i.tool.page] as [string, PageRef]] : []))))
export const pageAt = (link: string): PageRef | undefined => pages.value.get(pageAddress(link))

/**
 * share: how much of the current step is done, 0 to 1: first looking at it, then listening. It can be sent once there is a
 * result of both. alone: the person wants only the pictures of this one to go along.
 */
export interface Video { id: number; name: string; path: string; file: File; share: number; seen: Seen | null; said: Said | null; stopped: boolean; alone: boolean }
export const isRead = (v: Video): boolean => !!v.seen && !!v.said
export interface Draft { text: string; refs: string[]; images: string[]; videos: Video[] }
const nothing = (): Draft => ({ text: '', refs: [], images: [], videos: [] })
const drafts = reactive({} as Record<string, Draft>)
keepAll<Draft>('draft:', drafts, ({ text, refs, images, videos }) => (text.trim() || refs.length || images.length || videos.length ? { text, refs, images, videos: videos.map((v) => v.name) } : undefined), (kept, now) => {
  // The window only has a video for as long as it is open.
  const lost = now ? [] : strings(kept.videos)
  if (lost.length) toast(`Your unsent message is still here. Please add ${lost.join(', ')} to it again.`)
  return Object.assign(now ?? nothing(), { text: typeof kept.text === 'string' ? kept.text : '', refs: strings(kept.refs), images: strings(kept.images) })
})
/** There is something in its message box that was not sent. */
export const unsent = (key: string): boolean => { const d = drafts[key]; return !!d && !!(d.text.trim() || d.refs.length || d.images.length || d.videos.length) }
hooks.gone = (key) => { if (drafts[key]) drafts[key] = nothing() }
/** What is written for the agent on screen. Nothing gets in here unless the person adds it. */
const draftFor = (key: string): Draft => {
  drafts[key] ??= nothing()
  // Read again, because "??=" gives back the plain object, and the window does not follow changes of that one.
  return drafts[key]
}
const newKey = (folder: string | null): string => `new:${folder ?? ''}`
export const draft = computed<Draft>(() => draftFor(state.selected ?? newKey(state.folder)))
/** Sent, but not in the conversation yet. */
export const pending = ref<{ key: string; text: string; clips: Clip[]; at: number }[]>([])
export const waitingHere = computed(() => (state.subagent ? [] : pending.value.filter((p) => p.key === state.selected)))
export const sending = ref(false)

/** The agent on screen is shown as a chat, not as a terminal. */
export const chatting = computed(() => !!selected.value && !state.activeExtra && state.view[state.selected ?? ''] !== 'terminal')
/** A folder is open and no agent, so the next message starts a chat there. */
export const blank = computed(() => !selected.value && !state.activeExtra && !!state.folder)
export const working = computed(() => !!selected.value && (state.subagent ? !!subagent.value?.working : bucketOf(selected.value) === 'working'))
export const pane = computed<Pane | undefined>(() => state.panes.find((p) => p.agent && p.agent === state.selected))
export const mode = computed(() => pane.value?.mode || chat.mode)
/** What Claude Code offers as the next message. It writes that in grey on its prompt. */
export const suggestion = computed(() => (chatting.value && !state.subagent && !working.value && pane.value && !pane.value.draft ? pane.value.hint ?? '' : ''))

watch(() => [selected.value?.sessionId, selected.value?.cwd, state.subagent] as const, ([id, cwd, sub]) => {
  if (id === chat.sessionId && sub === chat.subagent) return
  Object.assign(chat, { sessionId: id ?? '', subagent: sub, todos: [], at: 0, tokens: 0, model: '', mode: '', ultracode: undefined, ask: undefined, cut: false, missing: !id, loaded: !id })
  items.value = []
  void (id && cwd ? window.api.followChat(id, cwd, sub) : window.api.closeChat())
}, { immediate: true })

window.api.onChat(({ sessionId, subagent: sub, from, items: changed, ...rest }) => {
  if (sessionId !== chat.sessionId || sub !== chat.subagent) return
  items.value = [...items.value.slice(0, from), ...changed]
  // Newer than what the screen said before.
  if (chat.loaded && pane.value && rest.ultracode && rest.ultracode.id !== chat.ultracode?.id) pane.value.ultracode = rest.ultracode.on
  Object.assign(chat, { ultracode: undefined, ask: undefined }, rest, { loaded: true })
  const said = changed.flatMap((i) => (i.kind === 'user' && !i.answer ? [i] : []))
  if (said.length) pending.value = pending.value.filter((p) => p.key !== state.selected || !said.some((i) => same(whole(i), whole(p))))
  tidy()
})
/** Claude Code can store a message in another form. Once Claude has answered and is ready again, it was read all the same. */
function tidy(): void {
  const answered = items.value.findLast((i) => i.kind === 'claude')?.at ?? 0
  if (!working.value && pending.value.some((p) => p.key === state.selected && p.at < answered)) pending.value = pending.value.filter((p) => p.key !== state.selected || p.at >= answered)
}
watch(working, tidy)
const whole = (m: { text: string; clips?: Clip[] }): string => [m.text, ...(m.clips ?? []).map((c) => c.name)].join(' ')
const same = (a: string, b: string): boolean => {
  const flat = (s: string): string => s.replace(/\s+/g, ' ').trim()
  return flat(a) === flat(b) || flat(a).endsWith(flat(b))
}

/** answer: puts text into the own answer, while Claude asks something and there is no message box. */
export const composer: { focus(): void; answer?: (text: string) => boolean } = { focus: () => {} }

/** Puts text at the end of the message without sending it. */
const add = (d: Draft, text: string): void => { d.text = d.text && !/\s$/.test(d.text) ? `${d.text} ${text}` : d.text + text }
/** Puts text into the message box of an agent, which may not be the one on screen. */
export const keepFor = (key: string, text: string): void => add(draftFor(key), text)
export function insert(text: string): void {
  add(draft.value, text)
  state.front = 'chat'
  composer.focus()
}
export function addRef(ref: string): void {
  if (!draft.value.refs.includes(ref)) draft.value.refs.push(ref)
  state.front = 'chat'
  composer.focus()
}

/** The place of a file as Claude would write it: short when it is in the project. */
const short = (path: string): string => {
  const at = selected.value?.cwd ?? state.folder ?? ''
  return at && /[\\/]/.test(path[at.length] ?? '') && path.startsWith(at) ? path.slice(at.length + 1).replaceAll('\\', '/') : path
}
/** What Claude Code takes as an image. Another picture goes along as a file. */
const IMAGE = /^image\/(?:png|jpeg|gif|webp)$/
/** Here it is gone in a moment, for example when it is dragged from the preview of a new screenshot. */
const PASSING = /[\\/]TemporaryItems[\\/]|[\\/]AppData[\\/]Local[\\/]Temp[\\/]/i
/** Files that the person picked, dropped or pasted. */
export async function addFiles(files: File[]): Promise<void> {
  const d = draft.value
  state.front = 'chat'
  composer.focus()
  for (const f of files) {
    try {
      const path = window.api.pathOf(f)
      if (isVideo(f.name, f.type)) addVideo(d, f, path)
      else if (IMAGE.test(f.type)) {
        const at = path && !PASSING.test(path) ? path : (await window.api.pasteImage(new Uint8Array(await f.arrayBuffer()), f.type))
        if (!d.images.includes(at)) d.images.push(at)
      } else if (!path) toast(`${f.name || 'This'} is not a file on this computer yet. Save it first, then add it.`)
      else if (!d.refs.includes(short(path))) d.refs.push(short(path))
    } catch (e) {
      fail(e)
    }
  }
}

let videos = 0
/** One after the other, because each one takes all the attention of the computer for a moment. */
let reading: Promise<unknown> = Promise.resolve()
function addVideo(d: Draft, file: File, path: string): void {
  if (path && d.videos.some((v) => v.path === path)) return
  const id = ++videos
  d.videos.push({ id, name: file.name, path, file, share: 0, seen: null, said: null, stopped: false, alone: false })
  // Read again, because only the one in the list is followed by the window.
  const v = d.videos.find((x) => x.id === id)!
  reading = reading.then(async () => {
    try {
      v.seen = v.stopped ? null : await readVideo(file, (share) => (v.share = share), () => v.stopped)
      if (v.seen) await listen(v)
    } catch (e) {
      dropVideo(v)
      fail(e)
    }
  })
}
async function listen(v: Video): Promise<void> {
  v.share = 0
  v.said = v.stopped ? null : await hear(`${v.id}`, v.file, (share) => (v.share = share), () => v.stopped || v.alone)
}
/** Only the pictures go along, also when it is still being listened to. */
export function leaveSpeech(v: Video): void {
  v.alone = true
  if (v.said) v.said = 'off'
  else if (v.seen) void window.api.hush(`${v.id}`)
}
// Whoever sets this up because of a video wants to have it for that video.
watch(ready, (yes) => {
  if (!yes) return
  for (const v of Object.values(drafts).flatMap((d) => d.videos)) {
    if (v.said !== 'off' || v.alone) continue
    v.said = null
    reading = reading.then(() => listen(v))
  }
})
export function dropVideo(v: Video): void {
  v.stopped = true
  if (v.seen && !v.said) void window.api.hush(`${v.id}`)
  for (const d of Object.values(drafts)) d.videos = d.videos.filter((x) => x.id !== v.id)
}
/** What went to Claude, to get the videos back from it when a chat could not start. */
const told = new Map<string, Video>()
export const asVideo = (v: Video): string => {
  const text = describe({ ...v.seen!, said: v.said!, name: v.name, path: v.path }, asMention)
  told.set(text, v)
  return text
}
/** Puts a message back that was not sent. */
function putBack(text: string): void {
  const back = [...told].filter(([t]) => text.includes(t))
  for (const [t] of back) text = text.replace(t, () => '').trim()
  const d = draft.value
  d.text = d.text.trim() ? `${d.text.trimEnd()}\n\n${text}` : text
  d.videos.push(...back.map(([, v]) => v).filter((v) => !d.videos.some((x) => x.id === v.id)))
}

// ---- New chats ----

type Options = Omit<NewAgent, 'prompt'>
/** It goes through claude.ai, so it needs a login there. */
export const canRemote = computed(() => account.value?.method === 'claude.ai')
/** Picked for the next new chat only. What isn't picked comes from the settings. */
const picked = reactive({} as Partial<Options>)
export const options = computed<Options>(() => {
  const o = { name: '', model: settings.model, effort: settings.effort, permissionMode: settings.permissionMode, remote: canRemote.value ? settings.remote : undefined, ultracode: models.value.usual.ultracode, ...picked }
  const m = byValue(models.value, o.model)
  // Opus only writes the plan in Plan mode, so a chat with this choice starts there, unless another mode is picked after it.
  if (o.model === PLANNER && !('permissionMode' in picked)) o.permissionMode = 'plan'
  // Not every model has every level, and not every model can use ultracode.
  return { ...o, effort: !m || m.efforts.includes(o.effort) ? o.effort : '', ultracode: !!m?.ultracode && o.ultracode }
})
export function pick(change: Partial<Options>): void {
  if (change.model === PLANNER) delete picked.permissionMode
  Object.assign(picked, change)
}
function forgetPicks(): void {
  for (const k of Object.keys(picked) as (keyof Options)[]) delete picked[k]
  pickAccount()
}

/** Opens an empty chat. With a prompt, that text waits in the message for the person to send it. */
export function newChat({ prompt, root: from, account: who, ...rest }: Partial<NewAgent> & { root?: string; account?: string } = {}): void {
  const at = projectOf(from ?? root.value ?? state.folders[0] ?? state.sessions[0]?.cwd ?? '')
  if (!at) return void pickFolder()
  openFolder(at)
  state.large = false
  forgetPicks()
  pickAccount(who)
  pick(Object.fromEntries(Object.entries(rest).filter(([, v]) => v)))
  if (prompt) putBack(prompt)
  composer.focus()
}

/** Goes to another project and takes the unsent message along. */
export function moveChat(to: string): void {
  const from = draft.value
  const next = draftFor(newKey(to))
  if (!next.text.trim()) next.text = from.text
  next.images.push(...from.images.filter((i) => !next.images.includes(i)))
  next.videos.push(...from.videos)
  drafts[newKey(state.folder)] = nothing()
  state.folder = to
  composer.focus()
}

export const asMention = (ref: string): string => (/\s/.test(ref) ? `@"${ref}"` : `@${ref}`)

/** The first message starts the agent. For an earlier chat, or one that is open elsewhere, it goes on from there. */
function start(text: string, images: string[]): boolean {
  const s = selected.value
  const at = s ? s.cwd : state.folder
  if (!at) return false
  if (s && !s.sessionId) {
    toast('Claude Code has not said yet which conversation this is. Try again in a moment.')
    return false
  }
  const prompt = [...images.map(asMention), text].filter(Boolean).join(' ')
  if (s) dispatch(at, { prompt, name: '', model: '', effort: '', permissionMode: '', remote: canRemote.value ? settings.remote : undefined }, s.account, { sessionId: s.sessionId!, copy: s.kind !== 'past' })
  else {
    const { ultracode, ...rest } = options.value
    // Only said when it differs from what Claude Code would do by itself.
    dispatch(at, { ...rest, ...(ultracode || models.value.usual.ultracode ? { ultracode } : {}), prompt }, current.value)
    forgetPicks()
  }
  return true
}
hooks.started = (key, text) => {
  // The chat opens a moment before Claude Code has written the message down.
  const mine = { key, ...clipsIn(text), at: Date.now() }
  pending.value.push(mine)
  setTimeout(() => (pending.value = pending.value.filter((x) => x !== mine)), 60000)
}

/** Puts the text of a chat that could not start back in the message. */
export function retry(p: Pane): void {
  if (p.req.kind !== 'dispatch') return
  const { prompt, resume, root: at, account: who, name, model, effort, permissionMode, ultracode } = p.req
  closePane(p.id)
  if (!resume) return newChat({ root: at, account: who, prompt, name, model, effort, permissionMode, ultracode })
  state.activeExtra = null
  draft.value.text = ''
  putBack(prompt)
  composer.focus()
}

export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const MODES: [RegExp, string][] = [
  [/manual mode on/i, 'default'], [/accept edits on/i, 'acceptEdits'], [/plan mode on/i, 'plan'], [/auto mode on/i, 'auto'],
  [/don.t ask on/i, 'dontAsk'], [/bypass permissions on/i, 'bypassPermissions']
]
/** Claude Code writes the mode under its prompt: "⏸ plan mode on". */
export const modeOn = (screen: string): string => MODES.find(([re]) => re.test(screen))?.[1] ?? ''

/** Now and then it also writes the effort there: "◐ medium · ultracode · /effort". */
export function ultracodeOn(screen: string): boolean | undefined {
  const m = /\b(?:low|medium|high|xhigh|max)( · ultracode)? · \/effort\s*$/m.exec(screen)
  return m ? !!m[1] : undefined
}

/** Waits until Claude Code shows its prompt. A stopped agent needs a few seconds to start again. */
async function promptReady(p: Pane): Promise<boolean> {
  for (let i = 0; i < 125 && p.exit === undefined; i++) {
    const screen = screens.get(p.id)?.() ?? ''
    if (modeOn(screen) || (i > 15 && /^\s*[❯>]\s/m.test(screen))) return true
    await wait(200)
  }
  return false
}

/**
 * Sends a message, or a command, to an agent: the one on screen, unless another is given.
 * yes: the question that the person has answered already by choosing this command.
 */
export async function submit(text: string, images: string[] = [], force = false, s: Session | null = selected.value, yes?: RegExp): Promise<boolean> {
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '').trim()
  if ((!clean && !images.length) || sending.value) return false
  if (!s || !canAttach(s)) return start(clean, images)
  const key = keyOf(s)
  sending.value = true
  try {
    const update = await window.api.refresh()
    const fresh = update?.sessions.find((x) => keyOf(x) === key)
    if (!fresh) {
      toast(update?.error ? 'Could not check what this agent is doing, so nothing was sent.' : 'This agent is no longer in the list.')
      return false
    }
    // Enter would pick an answer, so nothing is typed while a question is open.
    if (isAsking(fresh)) {
      toast('This agent is waiting for your answer. Answer it first, then send this.')
      return false
    }
    const p = attach(fresh)
    if (!(await promptReady(p))) {
      toast('Claude Code is not showing its prompt, so nothing was sent.', { label: 'Open the terminal', run: () => (state.view[key] = 'terminal') })
      return false
    }
    if (p.draft && !force) {
      toast('There is unsent text in the terminal of this agent. This message would be added to it.', {
        label: 'Send anyway', run: () => void submit(text, images, true, s)
      })
      return false
    }
    const paste = (t: string): Promise<void> => window.api.ptyInput(p.id, `\x1b[200~${t}\x1b[201~`)
    for (const path of images) {
      await paste(path)
      await wait(400)
    }
    const command = /^[/!]\S/.test(clean) && !clean.includes('\n')
    const known = !!modeOn(screens.get(p.id)?.() ?? '')
    // A name after "@" at the very end would open a list of files, and Enter would choose from it.
    const body = /(^|\s)@\S+$/.test(clean) ? `${clean} ` : clean
    if (command) await window.api.ptyInput(p.id, body)
    else if (body) await paste(body)
    await wait(command ? 150 : 250)
    await window.api.ptyInput(p.id, '\r')
    p.draft = false
    if (command) {
      if (known) void showScreen(p, yes)
    } else {
      const mine = { key, ...clipsIn(clean), at: Date.now() }
      pending.value.push(mine)
      // Never leave a message hanging if Claude Code stored it in another form.
      setTimeout(() => (pending.value = pending.value.filter((x) => x !== mine)), 10 * 60000)
    }
    return true
  } catch (e) {
    fail(e)
    return false
  } finally {
    sending.value = false
  }
}

/** Claude Code shows something else in place of its prompt. */
export const promptGone = (p: Pane): boolean => !modeOn(screens.get(p.id)?.() ?? '')

/** Some commands put a screen, such as a list to choose from, in place of the prompt. Show it for as long as it is there. */
async function showScreen(p: Pane, yes?: RegExp): Promise<void> {
  // With a question to answer, first give it the time to be drawn.
  const enough = yes ? 8 : 3
  let seen = 0
  for (let i = 0; i < 30 && seen < enough; i++) {
    await wait(120)
    seen = promptGone(p) ? seen + 1 : 0
    if (!yes?.test(screens.get(p.id)?.() ?? '')) continue
    await window.api.ptyInput(p.id, '\r')
    yes = undefined
    i = seen = 0
  }
  if (seen < enough) return
  p.peek = true
  for (seen = 0; seen < 3 && p.peek && p.exit === undefined;) {
    await wait(200)
    seen = promptGone(p) ? 0 : seen + 1
  }
  p.peek = false
}

/** Stops the answer, like Esc in Claude Code. The agent stays open. */
export async function interrupt(): Promise<void> {
  if (pane.value && working.value) await window.api.ptyInput(pane.value.id, '\x1b')
}

/** Leaves a screen such as /usage and goes back to the chat. */
export async function closeScreen(p: Pane): Promise<void> {
  // Without a screen, Esc would stop Claude's answer instead.
  if (promptGone(p)) await window.api.ptyInput(p.id, '\x1b')
  for (let i = 0; i < 20 && promptGone(p) && p.exit === undefined; i++) await wait(100)
  void window.api.refresh()
  // Still there: Esc went one step back, or a question was waiting behind it. Hiding it would block every message.
  if (promptGone(p) && p.exit === undefined) return
  p.peek = false
  composer.focus()
}

/** Claude Code has one key for this, which goes to the next mode. Press it until the right one shows. */
export async function setMode(target: string): Promise<void> {
  const s = selected.value
  if (!s || !canAttach(s)) return
  if (isAsking(s)) return toast('Answer the question first. The same key would approve it.')
  const p = attach(s)
  if (!(await promptReady(p))) return toast('Claude Code is not ready yet. Try again in a moment.')
  for (let i = 0; i < 6; i++) {
    const at = modeOn(screens.get(p.id)?.() ?? '')
    p.mode = at || p.mode
    if (at === target) return
    await window.api.ptyInput(p.id, '\x1b[Z')
    for (let w = 0; w < 12 && modeOn(screens.get(p.id)?.() ?? '') === at; w++) await wait(100)
  }
  p.mode = modeOn(screens.get(p.id)?.() ?? '') || p.mode
  if (p.mode !== target) toast('This mode is not available in this conversation.')
}

// ---- Model, effort and ultracode of a chat that runs ----

export interface Tune { model?: string; effort?: string; ultracode?: boolean }
const COMMANDS = [
  ['model', (v: unknown) => `/model ${v}`],
  ['effort', (v: unknown) => `/effort ${v}`],
  ['ultracode', (v: unknown) => `/effort ultracode ${v ? 'on' : 'off'}`]
] as const
/** Once a chat has started, Claude Code warns that the new model has to read all of it. The menu says so before the choice. */
const SWITCH = /Switch model\?[\s\S]*[❯>]\s*1\.\s*Yes, switch to/
/** What the person picked, for each agent, until Claude Code reports it. */
const tunes = reactive({} as Record<string, { want: Tune; left: (keyof Tune)[] }>)
/** Whether an agent has Opus for plans and Sonnet for the rest. Claude Code only reports the one at work. */
const planners = reactive({} as Record<string, boolean>)

/** What the chat on screen runs with: what was just picked, or else what Claude Code reports. */
export const running = computed(() => {
  const want = tunes[state.selected ?? '']?.want ?? {}
  const id = stats.value?.modelId || chat.model
  // Another model can also be chosen on Claude Code's own screen.
  const planner = want.model ? want.model === PLANNER : (planners[state.selected ?? ''] ?? !!stats.value?.planner) && /^(?:Opus|Sonnet) /.test(modelName(id))
  const model = want.model ? byValue(models.value, want.model) : (planner && byValue(models.value, PLANNER)) || byId(models.value, id)
  return {
    model, planner,
    name: ((want.model || planner) && model?.name) || stats.value?.model || modelName(chat.model),
    // Another model has a level of its own, which it reports in a moment.
    effort: want.effort ?? (want.model ? '' : stats.value?.effort ?? ''),
    levels: model?.efforts ?? (stats.value?.effort ? LEVELS : []),
    ultracode: want.ultracode ?? pane.value?.ultracode ?? chat.ultracode?.on ?? stats.value?.ultracode ?? false
  }
})

/** Changes the agent on screen with Claude Code's own commands, one after the other. */
export function tune(change: Tune): void {
  const s = selected.value
  if (!s || !canAttach(s)) return
  const key = keyOf(s)
  const busy = key in tunes
  const t = (tunes[key] ??= { want: {}, left: [] })
  if (change.model) {
    delete t.want.effort
    t.left = t.left.filter((k) => k !== 'effort')
  }
  Object.assign(t.want, change)
  t.left = COMMANDS.map(([k]) => k).filter((k) => k in change || t.left.includes(k))
  if (!busy) void tell(s, key)
}

async function tell(s: Session, key: string): Promise<void> {
  const t = tunes[key]
  let usual = false
  try {
    // Afterwards, wait a little for Claude Code to report the change.
    for (let quiet = 0; quiet < 15; quiet++) {
      // With the arrow keys the slider passes several levels. Only the last one counts.
      await wait(400)
      const next = t.left[0]
      if (!next) continue
      while (sending.value) await wait(100)
      quiet = 0
      t.left = t.left.filter((k) => k !== next)
      if (!(await submit(COMMANDS.find(([k]) => k === next)![1](t.want[next]), [], false, s, next === 'model' ? SWITCH : undefined))) return
      if (next === 'model') {
        planners[key] = t.want.model === PLANNER
        // Time for that question, before the next command is typed.
        await wait(1500)
        if (planners[key] && state.selected === key && mode.value !== 'plan') toast('Opus writes the plan in Plan mode. In the other modes, Sonnet does the work.', { label: 'Switch to Plan', run: () => void setMode('plan') })
      }
      usual ||= next !== 'ultracode'
    }
    // Model and effort are reported at once. Ultracode is not while Claude finishes an answer, so what was sent counts.
    const p = state.panes.find((x) => x.agent === key)
    if (p && t.want.ultracode !== undefined) p.ultracode = t.want.ultracode
  } finally {
    delete tunes[key]
    // Claude Code keeps the model and the level for the next chats too.
    if (usual) void refreshModels()
  }
}

export const switching = ref(false)
/**
 * Turns Remote Control on or off for the conversation on screen, with Claude Code's own command.
 * Each key is only pressed when the choice it confirms is on the screen.
 */
export async function setRemote(on: boolean): Promise<void> {
  const s = selected.value
  if (!s || !canAttach(s) || switching.value) return
  if (isAsking(s)) return toast('Answer the question first. Then you can switch Remote Control.')
  const p = attach(s)
  switching.value = true
  try {
    if (!(await promptReady(p))) return toast('Claude Code is not ready yet. Try again in a moment.')
    if (p.draft) return toast('There is unsent text in the terminal of this chat. Send or delete it first.')
    const seen = (re: RegExp): boolean => re.test(screens.get(p.id)?.() ?? '')
    const until = async (re: RegExp, tries = 40): Promise<boolean> => {
      for (let i = 0; i < tries && !seen(re); i++) await wait(100)
      return seen(re)
    }
    const press = (key: string): Promise<void> => window.api.ptyInput(p.id, key)
    await press('/remote-control')
    await wait(200)
    await press('\r')
    const ASK = /[❯>]\s*(1\.\s*)?Enable Remote Control/
    const OPEN = /Disconnect this session/
    await until(new RegExp(`${ASK.source}|${OPEN.source}`))
    if (on && seen(ASK)) await press('\r')
    else if (!on && seen(OPEN)) {
      for (let i = 0; i < 3 && !seen(/[❯>]\s*Disconnect this session/); i++) {
        await press('\x1b[A')
        await wait(200)
      }
      if (seen(/[❯>]\s*Disconnect this session/)) await press('\r')
    } else if (seen(ASK) || seen(OPEN)) await press('\x1b')
    const is = async (): Promise<boolean> => {
      await window.api.refresh()
      return !!state.sessions.find((x) => x.id === s.id)?.remote === on
    }
    for (let i = 0; i < 12 && (promptGone(p) || !(await is())); i++) await wait(400)
    // Something else is on screen, such as the reason why it can't be turned on.
    if (promptGone(p)) void showScreen(p)
    else if (!(await is())) toast(on ? 'Remote Control is still connecting, or not available for this account.' : 'Remote Control is still on. Try again in a moment.')
  } catch (e) {
    fail(e)
  } finally {
    switching.value = false
  }
}

export function showTerminal(on: boolean): void {
  const s = selected.value
  if (!s) return
  state.view[keyOf(s)] = on ? 'terminal' : 'chat'
  if (on && canAttach(s)) return focusPane(attach(s).id)
  composer.focus()
  // A screen left open in the terminal would block every message, so keep it in view.
  if (pane.value?.mode && !pane.value.peek) void showScreen(pane.value)
}
