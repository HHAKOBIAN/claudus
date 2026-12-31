import { isFull } from '../../shared/paths'
import { addRef, asMention, blank, chatting, insert, newChat, submit } from './chat'
import { active, editorRef } from './docs'
import { activePane, fail, root, selected, sendToClaude, state, toast } from './store'

/** "src/price.ts#1-3" for the file in the editor, with the selected lines if there are any. */
export function currentRef(): string | null {
  const doc = active.value
  // A page on claude.ai is not a file, and a website neither.
  if (!doc || doc.page || doc.web) return null
  if (isFull(doc.path)) return doc.path
  const sel = editorRef.value?.getSelection()
  let lines = ''
  if (sel && !sel.isEmpty()) {
    const end = sel.endColumn === 1 && sel.endLineNumber > sel.startLineNumber ? sel.endLineNumber - 1 : sel.endLineNumber
    lines = `#${sel.startLineNumber}-${end}`
  }
  const at = activePane.value?.root ?? selected.value?.cwd ?? root.value
  return `${at === doc.root ? doc.path : `${doc.root}/${doc.path}`}${lines}`
}

/** Adds the open file, or its selected lines, to the message. Only ever because the person asked. */
export async function mention(): Promise<void> {
  const ref = currentRef()
  if (!ref) return toast('Open a file first.')
  if (chatting.value || blank.value) addRef(ref)
  else {
    state.front = 'chat'
    await sendToClaude(`${asMention(ref)} `, false)
  }
}

/** Runs a command, or types text, in whatever conversation is on screen. */
export async function toConversation(text: string, enter: boolean): Promise<boolean> {
  state.front = 'chat'
  if (!chatting.value && !blank.value) return sendToClaude(text, enter)
  if (enter) return submit(text)
  insert(text)
  return true
}

/** Writes this in the chat on screen, or in a new one. The person reads and sends it. */
export function propose(text: string): void {
  if (chatting.value || blank.value) toConversation(text, false).catch(fail)
  else newChat({ prompt: text, root: root.value ?? undefined })
}

/** These write a message about the selected lines. The person reads and sends it. */
export const ASKS = [
  ['explain', 'Ask Claude to Explain This', 'Explain what this does and why it is written this way. Change nothing.'],
  ['fix', 'Ask Claude to Fix This', 'Find what is wrong here and fix it.'],
  ['test', 'Ask Claude to Test This', 'Write tests for this and run them.']
] as const
/** Writes a request about the open file, or its selected lines. The person sends it. */
export function askAbout(what: string): void {
  const ref = currentRef()
  if (!ref) return void toast('Open a file first.')
  if (!chatting.value && !blank.value) {
    state.front = 'chat'
    return void sendToClaude(`${what} ${asMention(ref)} `, false)
  }
  insert(what)
  addRef(ref)
}
