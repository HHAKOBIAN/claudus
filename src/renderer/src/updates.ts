import { computed, reactive } from 'vue'
import { RELEASES, type Update } from '../../shared/updates'
import { inBrowser } from './settings'
import { message, toast } from './store'

export const update = reactive<Update>({ phase: 'none', current: '', version: '', percent: 0, at: 0, error: '', able: false })
export const releases = (): void => inBrowser(RELEASES)
const page = { label: 'Open the download page', run: releases }

/** One button for whatever comes next, or nothing. */
export const nextStep = computed(() => ({
  found: { label: `Update to ${update.version}`, about: 'Downloads it. You choose when to restart.', run: () => void window.api.updateDownload() },
  loading: { label: `Downloading ${update.percent}%`, about: `Claudus ${update.version}`, run: undefined },
  ready: { label: 'Restart to update', about: `Opens Claudus ${update.version}. Your agents keep working, open terminals close.`, run: () => void window.api.updateInstall() },
  restarting: { label: 'Restarting…', about: '', run: undefined },
  checking: update.version ? { label: `Update to ${update.version}`, about: '', run: undefined } : null,
  none: null
})[update.phase])

/** Someone asked, so there is always an answer. */
export async function checkUpdates(): Promise<void> {
  if (update.phase === 'loading' || update.phase === 'restarting') return
  const u = await window.api.updateCheck().catch((e) => void toast(message(e)))
  if (!u) return
  if (!u.able) return toast('This copy of Claudus cannot update itself.', page)
  if (u.error) return toast(u.error, page)
  if (u.phase === 'none') toast(`Claudus ${u.current} is the newest version.`)
}

export function startUpdates(): void {
  window.api.onUpdate((u) => {
    // A download or a restart that failed. When a check by itself fails, that is no reason to interrupt anyone.
    const broke = u.error && !update.error && ['loading', 'ready', 'restarting'].includes(update.phase)
    Object.assign(update, u)
    if (broke) toast(u.error, page)
  })
  void window.api.update().then((u) => Object.assign(update, u), () => {})
}
