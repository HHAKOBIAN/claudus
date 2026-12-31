import { computed, reactive, ref, watch } from 'vue'
import type { ExtensionInfo } from '../../shared/extensions'
import { CODE_SIZES, DEFAULTS, type Settings } from '../../shared/settings'
import type { Stack } from '../../shared/stacks'
import { cssVars, DARK, fitting, LIGHT, sister, type Theme } from '../../shared/theme'
import { fail, project, root } from './store'

export const settings = reactive<Settings>({ ...DEFAULTS })
export const extensions = ref<ExtensionInfo[]>([])

/**
 * In the browser of the person, also when links open in a tab here. For what has to be downloaded, which a tab does not do,
 * and for pages where the person is signed in with the browser.
 */
export const inBrowser = (url: string): void => void window.api.openLink(url, settings.browser === 'claudus' ? '' : settings.browser).catch(fail)

/** Installed, turned on and working. */
export const running = computed(() =>
  extensions.value.flatMap((e) => (e.on && e.manifest ? [{ ...e, manifest: e.manifest }] : []))
)

export interface ThemeChoice { key: string; from: string; theme: Theme }
export const themeChoices = computed<ThemeChoice[]>(() => [
  { key: 'dark', from: '', theme: DARK },
  { key: 'light', from: '', theme: LIGHT },
  ...running.value.flatMap((e) => e.manifest.themes.map((theme) => ({ key: `${e.id}/${theme.name}`, from: e.manifest.name, theme })))
])

const systemLight = matchMedia('(prefers-color-scheme: light)')
const light = ref(systemLight.matches)
systemLight.addEventListener('change', () => (light.value = systemLight.matches))

/** What each folder is made with. Kept, so that a window starts in the colors of its project, before anyone looked at its files. */
const made = reactive<Record<string, Pick<Stack, 'name' | 'language'>[]>>({})
try { Object.assign(made, JSON.parse(localStorage.getItem('made') ?? '{}')) } catch { /* Nothing was kept yet. */ }
export function madeWith(at: string, stacks: Stack[]): void {
  const now = stacks.map(({ name, language }) => ({ name, language }))
  if (JSON.stringify(now) === JSON.stringify(made[at] ?? [])) return
  made[at] = now
  // The oldest ones go, as every worktree is a folder too.
  for (const old of Object.keys(made).slice(0, -200)) delete made[old]
  localStorage.setItem('made', JSON.stringify(made))
}
export const byProject = computed(() => /^project(-light)?$/.test(settings.theme))
/** The theme that fits the project on screen. */
export const fits = computed(() => (byProject.value ? fitting(themeChoices.value, made[root.value ?? ''] ?? made[project.value ?? ''] ?? [], settings.theme === 'project' ? 'dark' : 'light') : undefined))

export const theme = computed<Theme>(() => {
  if (settings.theme === 'system') return light.value ? LIGHT : DARK
  if (byProject.value) return fits.value?.theme ?? (settings.theme === 'project' ? DARK : LIGHT)
  // A theme whose extension is gone falls back to Dark, and comes back with it.
  return themeChoices.value.find((t) => t.key === settings.theme)?.theme ?? DARK
})

/** From dark to light and back, in the same family of colors where there is one. */
export function otherTheme(): string {
  if (byProject.value) return settings.theme === 'project' ? 'project-light' : 'project'
  const now = themeChoices.value.find((t) => t.key === settings.theme)
  return (now && sister(themeChoices.value, now)?.key) ?? (theme.value.type === 'dark' ? 'light' : 'dark')
}

function paint(t: Theme): void {
  const root = document.documentElement
  for (const [k, v] of Object.entries(cssVars(t))) root.style.setProperty(k, v)
  root.style.colorScheme = t.type
}

export async function change(patch: Partial<Settings>): Promise<void> {
  Object.assign(settings, patch)
  await window.api.setSettings(patch).catch(fail)
}
export const resizeCode = (by: number): Promise<void> =>
  change({ codeSize: Math.min(CODE_SIZES.max, Math.max(CODE_SIZES.min, settings.codeSize + by)) })

/** Loaded before the interface is drawn, so it starts in the right colors. */
export async function loadSettings(): Promise<void> {
  const [saved, all] = await Promise.all([
    window.api.settings().catch(() => DEFAULTS), window.api.extensions().catch(() => [])
  ])
  Object.assign(settings, saved)
  extensions.value = all
  window.api.onExtensions((next) => (extensions.value = next))
  // Changed in another window.
  window.api.onSettings((all) => void Object.assign(settings, all))
  watch(theme, (t) => {
    paint(t)
    if (settings.background !== t.colors.window) void change({ background: t.colors.window })
  }, { immediate: true })
}
