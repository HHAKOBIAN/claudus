import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { flat, isOwn, isPlan, isQuestion, isReview, letters, questionOf, readAsk, sameText, type Ask, type Choice } from '../../shared/ask'
import type { Question } from '../../shared/chat'
import { canAttach, displayName, isAsking, keyOf } from '../../shared/sessions'
import { chat, chatting, items, keepFor, pane, promptGone, submit, wait } from './chat'
import { attach, fail, screens, selected, state, toast, type Pane } from './store'

/** The agent on screen waits for an answer, and its keys go to that. */
const asking = computed(() => {
  const s = selected.value
  return s && canAttach(s) && isAsking(s) && s.waitingFor !== 'dialog open' ? s : null
})
/** What it asks, read from its screen. */
export const ask = shallowRef<Ask>()
/**
 * Claude's own questions, from the conversation: all of them at once, and nothing is cut off. Claude Code can be late to
 * write them there, sometimes until they are answered. Then they come one by one from its screen.
 */
export const questions = computed<{ id: string; questions: Question[]; single?: boolean } | undefined>(() => {
  if (!asking.value || /permission|plan/i.test(asking.value.waitingFor ?? '')) return undefined
  if (chat.ask) return chat.ask
  const a = ask.value
  return a && isQuestion(a) && !isReview(a) ? { id: `screen ${a.question}`, questions: [questionOf(a)], single: true } : undefined
})
/** What only the screen shows so far: the words before a question, or a plan. Nobody should answer without them. */
export const unsaved = computed(() => {
  const a = asking.value && ask.value
  if (!a || chat.ask) return ''
  const said = items.value.slice(-20).flatMap((i) => (i.kind === 'claude' ? [letters(i.text)] : []))
  const saved = items.value.some((i) => i.kind === 'tool' && i.tool.state === 'running')
  const plan = isPlan(a) ? a.about.filter((l, i) => i || !/^Here is Claude's plan:$/.test(l.trim())).join('\n').trim() : ''
  return [saved ? '' : a.before, plan].filter((t) => t && !said.some((s) => s.includes(letters(t)))).join('\n\n')
})
/** Agents whose answer is on its way. Meanwhile, the others can be answered. */
const onTheWay = reactive(new Set<string>())
export const answering = computed(() => !!state.selected && onTheWay.has(state.selected))
/** The person would rather answer on Claude Code's own screen, or has to. */
const own = reactive(new Set<string>())
/** Its screen shows nothing that can be made into buttons. */
const unclear = ref(false)

/** The question is part of the chat. Otherwise, Claude Code's screen is shown under it. */
export const inChat = computed(() => !!asking.value && !own.has(state.selected!) && (answering.value || !!questions.value || !unclear.value))
export function useScreen(on: boolean): void {
  if (!state.selected) return
  if (on) own.add(state.selected)
  else own.delete(state.selected)
}
/** Claude Code's screen is open by choice, and there is something to go back to. */
export const canReturn = computed(() => !!asking.value && !inChat.value && !!(questions.value || ask.value))

const read = (p: Pane | undefined): Ask | undefined => (p ? readAsk(screens.get(p.id)?.() ?? '') : undefined)
let timer: ReturnType<typeof setInterval> | undefined
watch(() => (asking.value && chatting.value ? state.selected : null), (key, before) => {
  clearInterval(timer)
  if (before) own.delete(before)
  ask.value = undefined
  unclear.value = false
  if (!key) return
  let since = 0
  let asked = 0
  let blank = 0
  timer = setInterval(() => {
    let now = read(pane.value)
    // While Claude Code draws, its screen is empty for a moment. The question is still the same then.
    if (!now && ask.value && !answering.value) {
      blank ||= Date.now()
      if (Date.now() - blank < 3000) return
    } else blank = 0
    if (now && isQuestion(now)) {
      // The conversation usually has this one too, a moment later.
      asked ||= Date.now()
      if (Date.now() - asked < 1500) now = undefined
    }
    if (JSON.stringify(now) !== JSON.stringify(ask.value)) ask.value = now
    // An agent that was only being read needs a few seconds before it draws anything.
    if (pane.value?.ready) since ||= Date.now()
    unclear.value = !now && (pane.value?.exit !== undefined || (!!since && Date.now() - since > 2500))
  }, 150)
}, { immediate: true })

// ---- Answering. Every key is only pressed when the screen shows what it is for. ----

const ENTER = '\r'
const DOWN = '\x1b[B'
const LEFT = '\x1b[D'
const RIGHT = '\x1b[C'
class Lost extends Error {}
const press = (p: Pane, keys: string): Promise<void> => window.api.ptyInput(p.id, keys)

async function until<T>(p: Pane, get: () => T | undefined | false, ms = 5000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end && p.exit === undefined; await wait(50)) {
    const got = get()
    if (got) return got
  }
  throw new Lost()
}
/** While Claude Code draws, its screen is empty for a moment. So it only counts when it stays like that. */
async function gone(p: Pane, there: () => unknown, ms = 8000): Promise<void> {
  let seen = 0
  await until(p, () => { seen = there() ? 0 : seen + 1; return seen > 3 }, ms)
}

/** Presses a key and waits until the screen shows what it did. False when nothing changes, as at the end of a list. */
async function move(p: Pane, keys: string, get: () => Ask | undefined): Promise<boolean> {
  const before = JSON.stringify(await until(p, get))
  await press(p, keys)
  try {
    await until(p, () => { const now = get(); return now && JSON.stringify(now) !== before }, 4000)
    return true
  } catch (e) {
    if (e instanceof Lost && p.exit === undefined) return false
    throw e
  }
}

export interface Answer { picks: number[]; own: string }

/** Types an own answer into the line for it, which must be empty. */
async function typeOwn(p: Pane, find: () => Choice | undefined, text: string): Promise<void> {
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '').trim()
  const line = await until(p, find)
  if (!isOwn(line.label)) throw new Lost()
  await press(p, `\x1b[200~${clean}\x1b[201~`)
  await until(p, () => {
    const now = find()
    const shown = now && flat([now.label, ...now.more].join(''))
    // A very long text is only named there.
    return shown && !isOwn(now.label) && (shown.startsWith(flat(clean).slice(0, 40)) || /^\[Pasted/.test(now.label))
  })
}

async function answerOne(p: Pane, list: Question[], q: Question, a: Answer): Promise<void> {
  const here = (): Ask | undefined => {
    const now = read(p)
    return now && sameText(now.question, q.question) ? now : undefined
  }
  await until(p, () => read(p), 25000)
  // Someone may have gone to another question on Claude Code's own screen. Among other things there is nothing to look for.
  for (const way of [LEFT, RIGHT]) {
    for (let i = 0; i < list.length && !here(); i++) {
      await until(p, () => { const now = read(p); return now && (isReview(now) || list.some((x) => sameText(now.question, x.question))) }, 1500)
      if (!(await move(p, way, () => read(p)))) break
    }
  }
  const start = await until(p, here, 2000)
  const last = q.options.length + 1
  // Another number of lines means another kind of list, where the numbers could mean something else.
  if (start.choices.length !== last) throw new Lost()
  const ownLine = (): Choice | undefined => here()?.choices[last - 1]

  if (!q.multi) {
    if (a.own) {
      await press(p, String(last))
      await until(p, () => ownLine()?.here)
      await typeOwn(p, ownLine, a.own)
      await press(p, ENTER)
    } else await press(p, String(a.picks[0] + 1))
    return gone(p, here)
  }
  const set = async (n: number, on: boolean): Promise<void> => {
    // On a half drawn screen nobody knows, and then the key could take the tick away.
    if ((await until(p, here)).choices[n].on === on) return
    await press(p, String(n + 1))
    await until(p, () => here()?.choices[n].on === on)
  }
  for (let n = 0; n < q.options.length; n++) await set(n, a.picks.includes(n))
  if (a.own) {
    await set(last - 1, true)
    await typeOwn(p, ownLine, a.own)
    await move(p, ENTER, here)
  } else await set(last - 1, false)
  for (let i = 0; i < last + 2 && !(await until(p, here)).onward; i++) await move(p, DOWN, here)
  await until(p, () => here()?.onward)
  await press(p, ENTER)
  await gone(p, here)
}

/** Runs one answer to its end, and shows Claude Code's own screen when that does not go as expected. */
async function carefully(work: (p: Pane, waits: () => boolean) => Promise<void>): Promise<boolean> {
  const s = asking.value
  if (!s || answering.value) return false
  const key = keyOf(s)
  onTheWay.add(key)
  try {
    const p = attach(s)
    await work(p, () => state.sessions.some((x) => keyOf(x) === key && isAsking(x)))
    // Until Claude Code's list says so too, the card would come back for a moment.
    for (let i = 0; i < 12; i++) {
      const update = await window.api.refresh()
      const now = update?.sessions.find((x) => keyOf(x) === key)
      if (!now || !isAsking(now)) break
      await wait(250)
      if (read(p)) break
    }
    // The next question can be there already. Showing it a second time would start its card again.
    const now = read(p)
    if (state.selected === key && now?.question !== ask.value?.question) ask.value = now
    return true
  } catch (e) {
    own.add(key)
    if (!(e instanceof Lost)) fail(e)
    else if (state.selected === key) toast('This answer did not arrive. Please answer on the screen of Claude Code.')
    else toast(`The answer to “${displayName(s)}” did not arrive. Please open that agent and answer again.`)
    return false
  } finally {
    onTheWay.delete(key)
  }
}

/** single: there can be more questions, which come after this one. */
export const answer = (list: Question[], answers: Answer[], single = false): Promise<boolean> => carefully(async (p, waits) => {
  for (const [i, q] of list.entries()) await answerOne(p, list, q, answers[i])
  if (single) return
  // With several questions, Claude Code shows all answers once more.
  const review = (): Ask | undefined => { const now = read(p); return now && isReview(now) ? now : undefined }
  let seen = 0
  const end = await until(p, () => review() ?? ((list.length === 1 ? ++seen > 4 : !waits()) && 'done'), 10000)
  if (end === 'done') return
  await until(p, () => review()?.choices[0].here)
  await press(p, ENTER)
  await gone(p, review)
})

const same = (a: Ask, b: Ask | undefined): boolean => !!b && a.question === b.question && a.choices.length === b.choices.length && a.choices.every((c, i) => c.label === b.choices[i].label)
/** Chooses an answer of the list that was on the screen when the person clicked. */
export const choose = (from: Ask, n: number): Promise<boolean> => carefully(async (p) => {
  await until(p, () => same(from, read(p)))
  await press(p, String(n))
  await gone(p, () => same(from, read(p)))
})

/** "No", for a list that has no line for an own answer. What to do instead then follows as a message. */
export const refusal = (a: Ask): Choice | undefined => a.choices.findLast((c) => /^No\b/.test(c.label))
export async function reply(from: Ask, text: string): Promise<boolean> {
  const line = from.choices.find((c) => isOwn(c.label))
  if (line) {
    return carefully(async (p) => {
      const at = (): Choice | undefined => { const now = read(p); return now?.question === from.question ? now.choices[line.n - 1] : undefined }
      await until(p, () => same(from, read(p)))
      await press(p, String(line.n))
      await until(p, () => at()?.here)
      await typeOwn(p, at, text)
      await press(p, ENTER)
      await gone(p, at)
    })
  }
  const no = refusal(from)
  const key = state.selected
  if (!no || !key || !(await choose(from, no.n))) return false
  // The person may have gone on to another agent by now. The words are still for this one.
  const s = state.sessions.find((x) => keyOf(x) === key)
  const p = s && attach(s)
  for (let i = 0; i < 40 && p && promptGone(p); i++) await wait(100)
  // What can't be sent waits in the message box.
  if (!s || !(await submit(text, [], false, s))) keepFor(key, text)
  return true
}
