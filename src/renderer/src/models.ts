import { shallowRef } from 'vue'
import { byId, FALLBACK, type Models } from '../../shared/models'

export const models = shallowRef<Models>(FALLBACK)
let askedAt = 0
let asking = false
let again = false

/** Asks Claude Code which models there are, and what it is set to now. */
export async function refreshModels(): Promise<void> {
  again = asking
  if (asking) return
  asking = true
  askedAt = Date.now()
  const found = await window.api.models(true).catch(() => null)
  if (found) {
    // The levels of earlier versions come a little later. Until then, what was known before.
    for (const m of found.list) m.effort ||= byId(models.value, m.id)?.effort ?? ''
    models.value = found
  }
  asking = false
  if (again) void refreshModels()
}

export function startModels(): void {
  void window.api.models(false).then((m) => { if (m && models.value === FALLBACK) models.value = m }, () => {})
  window.api.onModels((all) => (models.value = all))
  void refreshModels()
  // Claude Code updates itself, and an update can bring a new model.
  addEventListener('focus', () => { if (Date.now() - askedAt > 30 * 60000) void refreshModels() })
}
