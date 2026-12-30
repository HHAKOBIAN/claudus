import { ref, shallowRef } from 'vue'
import { gap, hidden, type Snippet } from '../../shared/snippets'
import type { Task } from '../../shared/stacks'
import { current } from './accounts'
import { saved } from './paths'
import { addShell, fail, root, toast } from './store'

/** Servers that ssh on this computer has a name for. */
export const servers = ref<string[]>([])
export const loadServers = async (): Promise<void> => { servers.value = await window.api.servers().catch(() => []) }

/** The small panel that asks what to do with a command, and next to what it is. full: also with a button to copy. */
export const asking = shallowRef<{ snippet: Snippet; at: DOMRect; full: boolean } | null>(null)
export const ask = (snippet: Snippet, el: Element, full: boolean): void => { asking.value = { snippet, at: el.getBoundingClientRect(), full } }

export const copy = (text: string): void => void navigator.clipboard.writeText(text).then(() => toast('Copied.'), fail)
export const save = (s: Snippet): void => void window.api.saveSnippet(s.file, s.text).then(saved, fail)

let n = 0
/** Runs it in a terminal underneath, which stays open with what it printed. A "claude" in it means the account of this chat. */
export function run(s: Snippet, server = ''): void {
  const at = root.value
  if (!at) return toast('Open an agent or a folder first.')
  const line = s.kind === 'script' ? s.file : s.text.split('\n').find((l) => l.trim() && !l.trim().startsWith('#'))?.trim() ?? s.file
  const task: Task = { id: `command:${++n}`, role: 'more', name: line, command: s.text }
  addShell({ kind: 'command', root: at, runs: s.runs, text: s.text, server, account: current.value }, server ? `${server}: ${line}` : line, at, task)
}

/** The button on a block of commands: at once when there is nothing to ask. */
export async function runOrAsk(s: Snippet, el: Element): Promise<void> {
  await loadServers()
  if (servers.value.length || gap(s.text) || hidden(s.text)) ask(s, el, false)
  else run(s)
}
