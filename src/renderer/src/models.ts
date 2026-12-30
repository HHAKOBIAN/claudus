import { computed, shallowReactive, watch } from 'vue'
import { byId, FALLBACK, type Models } from '../../shared/models'
import { current } from './accounts'

/** By account, because each has its own models and settings. */
const all = shallowReactive({} as Record<string, Models>)
/** Until an account has answered, those of the first one are the best guess. */
export const models = computed<Models>(() => all[current.value] ?? all[''] ?? FALLBACK)
const askedAt = new Map<string, number>()
/** true: ask once more afterwards. */
const asking = new Map<string, boolean>()

/** Asks Claude Code which models there are, and what it is set to now. */
export async function refreshModels(id = current.value): Promise<void> {
  if (asking.has(id)) return void asking.set(id, true)
  asking.set(id, false)
  askedAt.set(id, Date.now())
  const found = await window.api.models(id, true).catch(() => null)
  if (found) {
    const before = all[id] ?? all[''] ?? FALLBACK
    // The levels of earlier versions come a little later. Until then, what was known before.
    for (const m of found.list) m.effort ||= byId(before, m.id)?.effort ?? ''
    all[id] = found
  }
  const again = asking.get(id)
  asking.delete(id)
  if (again) void refreshModels(id)
}

export function startModels(): void {
  window.api.onModels((id, next) => void (all[id] = next))
  watch(current, (id) => {
    if (all[id]) return
    void window.api.models(id, false).then((m) => { if (m) all[id] ??= m }, () => {})
    void refreshModels(id)
  }, { immediate: true })
  // Claude Code updates itself, and an update can bring a new model.
  addEventListener('focus', () => { if (Date.now() - (askedAt.get(current.value) ?? 0) > 30 * 60000) void refreshModels() })
}
