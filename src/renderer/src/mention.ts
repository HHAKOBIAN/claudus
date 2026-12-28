import { chatting, addRef, submit, insert } from './chat'
import { active, editorRef } from './docs'
import { activePane, root, selected, sendToClaude, toast } from './store'

/** "src/price.ts#1-3" for the file in the editor, with the selected lines if there are any. */
export function currentRef(): string | null {
  const doc = active.value
  if (!doc) return null
  const sel = editorRef.value?.getSelection()
  let lines = ''
  if (sel && !sel.isEmpty()) {
    const end = sel.endColumn === 1 && sel.endLineNumber > sel.startLineNumber ? sel.endLineNumber - 1 : sel.endLineNumber
    lines = `#${sel.startLineNumber}-${end}`
  }
  const at = activePane.value?.root ?? selected.value?.cwd ?? root.value
  return `${at === doc.root ? doc.path : `${doc.root}/${doc.path}`}${lines}`
}
export const asMention = (ref: string): string => (/\s/.test(ref) ? `@"${ref}"` : `@${ref}`)

/** Adds the open file, or its selected lines, to the message. Only ever because the person asked. */
export async function mention(): Promise<void> {
  const ref = currentRef()
  if (!ref) return toast('Open a file first.')
  if (chatting.value) addRef(ref)
  else await sendToClaude(`${asMention(ref)} `, false)
}

/** Runs a command, or types text, in whatever conversation is on screen. */
export async function toConversation(text: string, enter: boolean): Promise<boolean> {
  if (!chatting.value) return sendToClaude(text, enter)
  if (enter) return submit(text)
  insert(text)
  return true
}
