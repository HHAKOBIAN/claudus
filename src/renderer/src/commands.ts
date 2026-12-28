import { computed } from 'vue'
import type { ExtCommand } from '../../shared/extensions'
import { canAttach } from '../../shared/sessions'
import { blank, chatting, newChat } from './chat'
import { currentRef, toConversation } from './mention'
import { activePane, selected, toast } from './store'

/** Commands need a conversation to go to. */
export const canSend = computed(() => blank.value || (chatting.value
  ? !!selected.value && canAttach(selected.value)
  : activePane.value?.req.kind === 'attach' || (activePane.value?.req.kind === 'claude' && activePane.value.req.what === 'session')))

/** Runs a command of an extension. */
export function runCommand(c: ExtCommand): unknown {
  if (c.run !== 'new-agent' && !canSend.value) return toast('Open a chat first. This command goes to the chat on screen.')
  const ref = c.text.includes('{file}') ? currentRef() : ''
  if (ref === null) return toast(`Open a file first. ${c.title} is about the file in the editor.`)
  const text = c.text.replaceAll('{file}', ref)
  if (c.run !== 'new-agent') return toConversation(c.run === 'type' ? `${text} ` : text, c.run === 'here')
  newChat({ prompt: text })
}
