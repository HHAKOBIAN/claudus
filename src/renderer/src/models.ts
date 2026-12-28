import { shallowRef } from 'vue'
import { FALLBACK, type Models } from '../../shared/models'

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
  if (found) models.value = found
  asking = false
  if (again) void refreshModels()
}

export function startModels(): void {
  void window.api.models(false).then((m) => { if (m && models.value === FALLBACK) models.value = m }, () => {})
  void refreshModels()
  // Claude Code updates itself, and an update can bring a new model.
  addEventListener('focus', () => { if (Date.now() - askedAt > 30 * 60000) void refreshModels() })
}
