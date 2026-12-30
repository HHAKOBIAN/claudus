import { ref } from 'vue'
import { missing, PARTS, type Added, type CatalogItem, type Found, type Part, type PartId } from '../../shared/catalog'
import { current } from './accounts'
import { newChat } from './chat'
import { message, project } from './store'

/** The account whose tools these are. Each one has its own. */
export const holder = ref('')
/** Tools and skills that Claude Code has. Empty until it has answered. */
export const added = ref<Added[]>([])
/** What it has from elsewhere, such as the claude.ai account. */
export const found = ref<Found[]>([])
export const parts = ref<Part[]>([])
/** Why Claude Code didn't say what it has. */
export const toolsError = ref('')

export async function loadTools(account = current.value): Promise<void> {
  if (holder.value !== account) added.value = found.value = []
  holder.value = account
  try {
    const all = await window.api.tools(project.value ?? '', account)
    if (holder.value !== account) return
    added.value = all.added
    found.value = all.found
    toolsError.value = ''
  } catch (e) {
    if (holder.value === account) toolsError.value = message(e)
  }
}
export async function loadParts(): Promise<void> {
  parts.value = await window.api.computer().catch(() => [])
}

/** The same skill can also come from another list. Ours goes first. */
export const addedAs = (id: string): Added | undefined => added.value.find((a) => a.id === `${id}@claudus`) ?? added.value.find((a) => a.name === id)

const SOURCE = {
  account: () => 'From your claude.ai account', yours: () => 'You added it to Claude Code yourself',
  plugin: (from: string) => `Part of the plugin "${from}"`, project: () => 'Only in this project'
}
const at = (id: string, inProject: boolean): string => {
  const f = found.value.find((x) => x.id === id && (x.where === 'project') === inProject)
  return f ? SOURCE[f.where](f.from) : ''
}
/** Where Claude has it from in every project, apart from what was added here. Empty when it hasn't. */
export const elsewhere = (id: string): string => at(id, false)
/** It is in the open project, and not in the others. */
export const onlyHere = (id: string): string => (addedAs(id) || elsewhere(id) ? '' : at(id, true))
/** For the lists: whether Claude has it in every project, and what to say about it. */
export function got(id: string): { label: string; from: string } | undefined {
  const mine = addedAs(id)
  const other = elsewhere(id)
  if (other && !mine?.on) return { label: 'You have this', from: other }
  if (!mine) return undefined
  return mine.from === 'claudus' ? { label: 'Added', from: '' } : { label: 'You have this', from: `From the list "${mine.from}"` }
}
export const lacks = (item: CatalogItem): PartId[] => missing(item, parts.value, window.api.platform)
export const partOf = (id: PartId): (typeof PARTS)[number] => PARTS.find((p) => p.id === id)!

/** Opens a chat about it. Claude asks before it installs anything, and the person sends the message. */
export function letClaudeInstall(id: PartId): void {
  const part = parts.value.find((p) => p.id === id)
  const { name } = partOf(id)
  newChat({ prompt: `${part?.version ? `Update ${name} (I have ${part.version})` : `Install ${name}`} on this computer. First look how programs are usually installed here. Then tell me the exact command and what it changes, and wait for my OK. Check afterwards that it works.` })
}
