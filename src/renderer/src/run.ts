import { computed, reactive, ref, watch } from 'vue'
import { usual, type Role, type Stack, type Task } from '../../shared/stacks'
import { composer, newChat } from './chat'
import { propose } from './mention'
import { inBrowser, madeWith } from './settings'
import { addShell, outputs, project, root, showShell, state, toast, type Pane } from './store'

/** What the folder on screen is made with, and what can be done with it. */
export const stacks = ref<Stack[]>([])
export const taskList = computed(() => stacks.value.flatMap((s) => s.tasks))
const stackOf = (t: Task): Stack | undefined => stacks.value.find((s) => s.tasks.some((x) => x.id === t.id))

export async function look(fresh = false): Promise<void> {
  const at = root.value
  const found = at ? await window.api.stacks(at, fresh).catch(() => null) : []
  if (at && found) madeWith(at, found)
  if (found && root.value === at && JSON.stringify(found) !== JSON.stringify(stacks.value)) stacks.value = found
}
watch(root, () => { stacks.value = [] })
// Claude may just have written the file that says how it starts.
watch([root, () => state.git], () => void look(), { immediate: true })
addEventListener('focus', () => void look())

/** By project, so every worktree of it starts the same thing. */
const chosen = reactive<Record<string, string>>({})
const load = (): void => {
  try {
    Object.assign(chosen, JSON.parse(localStorage.getItem('run') ?? '{}'))
  } catch { /* Nothing was chosen yet. */ }
}
load()
// Another window did.
addEventListener('storage', (e) => { if (e.key === 'run') load() })

export const main = computed(() => usual(stacks.value, 'run', chosen[project.value ?? '']))
const here = computed(() => state.shells.filter((p) => p.task && p.root === root.value))
export const runningAs = (t?: Task): Pane | undefined => here.value.find((p) => p.task!.id === t?.id && p.exit === undefined)
export const active = computed(() => runningAs(main.value))

const several = computed(() => stacks.value.length > 1)
/** Says which part of the project it is for, when there are several. */
export function labelOf(t: Task): string {
  const s = stackOf(t)
  const name = t.role === 'more' && !t.name.includes(' ') ? `Run ${t.name}` : t.name
  return several.value && s ? `${name} · ${s.dir || s.name}` : name
}

export function start(t: Task): void {
  const at = root.value
  if (!at) return
  const open = here.value.find((p) => p.task!.id === t.id)
  if (open && open.exit === undefined) return showShell(open.id)
  const missing = stackOf(t)?.missing
  if (missing) return toast(`${missing.name} is needed for this, and was not found on this computer.`, { label: `Get ${missing.name}`, run: () => inBrowser(missing.get) })
  if (t.role === 'run' && project.value) {
    chosen[project.value] = t.id
    localStorage.setItem('run', JSON.stringify(chosen))
  }
  addShell({ kind: 'run', root: at, id: t.id }, labelOf(t), at, JSON.parse(JSON.stringify(t)), open)
}
export const again = (p: Pane): void => addShell(p.req, p.title, p.root, p.task, p)

/** Asks it to end the way Ctrl+C does. What does not listen, or a second click, ends it at once. */
export function stop(p: Pane): void {
  const end = (): void => { if (p.exit === undefined) void window.api.ptyClose(p.id) }
  if (p.stopping) return end()
  p.stopping = true
  void window.api.ptyInput(p.id, '\x03')
  // On Windows, npm then asks whether to end it.
  setTimeout(end, window.api.platform === 'win32' ? 1200 : 10000)
}

/** Opens the menu of the button, for when it is not clear which one is meant. */
export const menu = { show: (): void => {} }
export function act(role: Role): void {
  if (!root.value) return void toast('Open an agent or a folder first.')
  const t = role === 'run' ? main.value : usual(stacks.value, role)
  if (t) return start(t)
  if (taskList.value.some((x) => x.role === role) || role === 'run') return menu.show()
  toast(role === 'build' ? 'This project has nothing to build, as far as Claudus can see.' : 'No tests were found in this project.')
}
export function stopUsual(): void {
  const p = active.value ?? here.value.find((x) => x.exit === undefined)
  if (p) stop(p)
  else toast('Nothing is running here.')
}

/** Puts what it printed into the message. The person reads it and sends it. */
export function askClaude(p: Pane): void {
  const text = outputs.get(p.id)?.(60).trim()
  if (!text) return void toast('It has not printed anything yet.')
  const failed = p.exit !== undefined && p.exit !== 0 && !p.stopping
  // Longer than any fence in the output itself.
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)))
  const { command } = p.task!
  const place = p.req.kind === 'command' && p.req.server ? ` on ${p.req.server}` : ''
  const said = `${failed ? `This failed${place} with code ${p.exit}` : `This is what it printed${place}`}: \`${command.includes('\n') ? p.task!.name : command}\`\n\n${fence}\n${text}\n${fence}\n\n${failed ? 'Find out why and fix it.' : ''}`.trimEnd()
  if (p.root === root.value && composer.answer?.(said)) state.front = 'chat'
  else if (p.root === root.value) propose(`${said}\n`)
  else newChat({ prompt: said, root: p.root })
}

/** The task that gets the packages of this project. */
export const installer = computed(() => taskList.value.find((t) => t.role === 'install'))

export function letClaudeFind(): void {
  newChat({ prompt: 'Find out how this project is started, built and tested. Tell me what is missing for that and install it if I agree. Then start it, check that it works, and write the commands down in the README.', root: root.value ?? undefined })
}
