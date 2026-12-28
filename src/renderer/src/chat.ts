import { computed, reactive, ref, shallowRef, watch } from 'vue'
import type { ChatItem, Todo } from '../../shared/chat'
import { bucketOf, canAttach, keyOf } from '../../shared/sessions'
import { attach, fail, focusPane, screens, selected, state, toast, type Pane } from './store'

export const items = shallowRef<ChatItem[]>([])
export const chat = reactive({ sessionId: '', todos: [] as Todo[], tokens: 0, model: '', mode: '', cut: false, missing: false, loaded: false })

export interface Draft { text: string; refs: string[]; images: string[] }
const drafts = reactive({} as Record<string, Draft>)
/** What is written for the agent on screen. Nothing gets in here unless the person adds it. */
export const draft = computed<Draft>(() => (drafts[state.selected ?? ''] ??= { text: '', refs: [], images: [] }))
/** Sent, but not in the conversation yet. */
export const pending = ref<{ key: string; text: string }[]>([])
export const waitingHere = computed(() => pending.value.filter((p) => p.key === state.selected))
export const sending = ref(false)

/** The agent on screen is shown as a chat, not as a terminal. */
export const chatting = computed(() => !!selected.value && !state.activeExtra && state.view[state.selected ?? ''] !== 'terminal')
export const working = computed(() => !!selected.value && bucketOf(selected.value) === 'working')
export const pane = computed<Pane | undefined>(() => state.panes.find((p) => p.agent && p.agent === state.selected))
export const mode = computed(() => pane.value?.mode || chat.mode)

watch(() => [selected.value?.sessionId, selected.value?.cwd] as const, ([id, cwd]) => {
  if (id === chat.sessionId) return
  Object.assign(chat, { sessionId: id ?? '', todos: [], tokens: 0, model: '', mode: '', cut: false, missing: !id, loaded: !id })
  items.value = []
  void (id && cwd ? window.api.followChat(id, cwd) : window.api.closeChat())
}, { immediate: true })

window.api.onChat(({ sessionId, from, items: changed, ...rest }) => {
  if (sessionId !== chat.sessionId) return
  items.value = [...items.value.slice(0, from), ...changed]
  Object.assign(chat, rest, { loaded: true })
  const said = changed.flatMap((i) => (i.kind === 'user' ? [i.text] : []))
  if (said.length) pending.value = pending.value.filter((p) => p.key !== state.selected || !said.some((t) => same(t, p.text)))
})
const same = (a: string, b: string): boolean => {
  const flat = (s: string): string => s.replace(/\s+/g, ' ').trim()
  return flat(a) === flat(b) || flat(a).endsWith(flat(b))
}

export const composer = { focus: (): void => {} }

/** Puts text at the end of the message without sending it. */
export function insert(text: string): void {
  const d = draft.value
  d.text = d.text && !/\s$/.test(d.text) ? `${d.text} ${text}` : d.text + text
  composer.focus()
}
export function addRef(ref: string): void {
  if (!draft.value.refs.includes(ref)) draft.value.refs.push(ref)
  composer.focus()
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const MODES: [RegExp, string][] = [
  [/manual mode on/i, 'default'], [/accept edits on/i, 'acceptEdits'], [/plan mode on/i, 'plan'], [/auto mode on/i, 'auto'],
  [/don.t ask on/i, 'dontAsk'], [/bypass permissions on/i, 'bypassPermissions']
]
/** Claude Code writes the mode under its prompt: "⏸ plan mode on". */
export const modeOn = (screen: string): string => MODES.find(([re]) => re.test(screen))?.[1] ?? ''

/** Waits until Claude Code shows its prompt. A stopped agent needs a few seconds to start again. */
async function promptReady(p: Pane): Promise<boolean> {
  for (let i = 0; i < 125 && p.exit === undefined; i++) {
    const screen = screens.get(p.id)?.() ?? ''
    if (modeOn(screen) || (i > 15 && /^\s*[❯>]\s/m.test(screen))) return true
    await wait(200)
  }
  return false
}

/** Sends a message, or a command, to the agent on screen. */
export async function submit(text: string, images: string[] = [], force = false): Promise<boolean> {
  const s = selected.value
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '').trim()
  if (!s || (!clean && !images.length) || sending.value) return false
  if (!canAttach(s)) {
    toast('This session is open in another terminal. Type /background there to continue it here.')
    return false
  }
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
    if (bucketOf(fresh) === 'needs' && fresh.waitingFor) {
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
        label: 'Send anyway', run: () => void submit(text, images, true)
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
      if (known) void showScreen(p)
    } else {
      const mine = { key, text: clean }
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
const promptGone = (p: Pane): boolean => !modeOn(screens.get(p.id)?.() ?? '')

/** Some commands put a screen, such as a list to choose from, in place of the prompt. Show it for as long as it is there. */
async function showScreen(p: Pane): Promise<void> {
  let seen = 0
  for (let i = 0; i < 30 && seen < 3; i++) {
    await wait(120)
    seen = promptGone(p) ? seen + 1 : 0
  }
  if (seen < 3) return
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
  if (bucketOf(s) === 'needs') return toast('Answer the question first. The same key would approve it.')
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

export function showTerminal(on: boolean): void {
  const s = selected.value
  if (!s) return
  state.view[keyOf(s)] = on ? 'terminal' : 'chat'
  if (on && canAttach(s)) return focusPane(attach(s).id)
  composer.focus()
  // A screen left open in the terminal would block every message, so keep it in view.
  if (pane.value?.mode && !pane.value.peek) void showScreen(pane.value)
}
