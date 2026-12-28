import { ref } from 'vue'
import { missing, PARTS, type Added, type CatalogItem, type Part, type PartId } from '../../shared/catalog'
import { newChat } from './chat'
import { message } from './store'

/** Tools and skills that Claude Code has. Empty until it has answered. */
export const added = ref<Added[]>([])
export const parts = ref<Part[]>([])
/** Why Claude Code didn't say what it has. */
export const toolsError = ref('')

export async function loadTools(): Promise<void> {
  try {
    added.value = await window.api.tools()
    toolsError.value = ''
  } catch (e) {
    toolsError.value = message(e)
  }
}
export async function loadParts(): Promise<void> {
  parts.value = await window.api.computer().catch(() => [])
}

/** The same skill can also come from another list. Ours goes first. */
export const addedAs = (id: string): Added | undefined => added.value.find((a) => a.id === `${id}@claudus`) ?? added.value.find((a) => a.name === id)
export const lacks = (item: CatalogItem): PartId[] => missing(item, parts.value, window.api.platform)
export const partOf = (id: PartId): (typeof PARTS)[number] => PARTS.find((p) => p.id === id)!

/** Opens a chat about it. Claude asks before it installs anything, and the person sends the message. */
export function letClaudeInstall(id: PartId): void {
  const part = parts.value.find((p) => p.id === id)
  const { name } = partOf(id)
  newChat({ prompt: `${part?.version ? `Update ${name} (I have ${part.version})` : `Install ${name}`} on this computer. First look how programs are usually installed here. Then tell me the exact command and what it changes, and wait for my OK. Check afterwards that it works.` })
}
