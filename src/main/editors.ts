import { existsSync, readdirSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fromEditor, parseLoose, type EditorTheme } from '../shared/editor-theme'
import { isInside } from './roots'

/** Editors that are made from VS Code, and so have the same themes. data: their settings. own: what people added to them. */
interface Editor { name: string; data: string; own: string; mac: string; win: string; linux: string[] }
const EDITORS: Editor[] = [
  { name: 'VS Code', data: 'Code', own: '.vscode', mac: 'Visual Studio Code', win: 'Microsoft VS Code', linux: ['/usr/share/code', '/opt/visual-studio-code', '/snap/code/current/usr/share/code'] },
  { name: 'Cursor', data: 'Cursor', own: '.cursor', mac: 'Cursor', win: 'cursor', linux: ['/usr/share/cursor', '/opt/cursor'] },
  { name: 'Windsurf', data: 'Windsurf', own: '.windsurf', mac: 'Windsurf', win: 'Windsurf', linux: ['/usr/share/windsurf', '/opt/windsurf'] },
  { name: 'VSCodium', data: 'VSCodium', own: '.vscode-oss', mac: 'VSCodium', win: 'VSCodium', linux: ['/usr/share/codium', '/opt/vscodium-bin'] },
  { name: 'VS Code Insiders', data: 'Code - Insiders', own: '.vscode-insiders', mac: 'Visual Studio Code - Insiders', win: 'Microsoft VS Code Insiders', linux: ['/usr/share/code-insiders'] }
]
const { platform } = process
/** Tests bring their own computer. */
const home = (): string => process.env.CLAUDUS_HOME ?? homedir()

/** The folder with the themes that come with the editor. */
function builtIn(e: Editor): string[] {
  const inside = 'resources/app/extensions'
  if (platform === 'darwin') return [process.env.CLAUDUS_HOME ? '' : '/Applications', join(home(), 'Applications')].filter(Boolean).map((d) => join(d, `${e.mac}.app/Contents/Resources/app/extensions`))
  if (process.env.CLAUDUS_HOME) return []
  if (platform !== 'win32') return e.linux.map((d) => join(d, inside))
  const roots = [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', e.win), process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, e.win)].filter((d): d is string => !!d && existsSync(d))
  // Newer ones keep each version in a folder of its own.
  return roots.flatMap((d) => ['', ...readdirSync(d)].map((v) => join(d, v, inside)))
}
function settingsOf(e: Editor): string {
  const base = platform === 'darwin' ? join(home(), 'Library/Application Support')
    : platform === 'win32' ? (!process.env.CLAUDUS_HOME && process.env.APPDATA) || join(home(), 'AppData/Roaming')
    : (!process.env.CLAUDUS_HOME && process.env.XDG_CONFIG_HOME) || join(home(), '.config')
  return join(base, e.data, 'User/settings.json')
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
async function readLoose(file: string): Promise<Obj | undefined> {
  try {
    if ((await stat(file)).size > 3 * 1024 * 1024) return undefined
    const v = parseLoose(await readFile(file, 'utf8'))
    return isObj(v) ? v : undefined
  } catch {
    return undefined
  }
}

/** The themes in use. Of the settings, nothing else is looked at. */
async function inUse(e: Editor): Promise<string[]> {
  const s = (await readLoose(settingsOf(e))) ?? {}
  const keys = s['window.autoDetectColorScheme'] === true ? ['workbench.preferredDarkColorTheme', 'workbench.preferredLightColorTheme'] : ['workbench.colorTheme']
  return keys.map((k) => s[k]).filter((v): v is string => typeof v === 'string')
}

/** A theme file, and the ones it builds on. They have to be in the same extension. */
async function readTheme(root: string, file: string, depth = 0): Promise<{ colors: Obj; tokenColors: unknown[] } | undefined> {
  if (!isInside(root, file) || depth > 5) return undefined
  const t = await readLoose(file)
  if (!t) return undefined
  const base = typeof t.include === 'string' ? await readTheme(root, join(dirname(file), t.include), depth + 1) : undefined
  const list = typeof t.tokenColors === 'string' ? (await readTheme(root, join(dirname(file), t.tokenColors), depth + 1))?.tokenColors : t.tokenColors
  return { colors: { ...base?.colors, ...(isObj(t.colors) ? t.colors : {}) }, tokenColors: [...(base?.tokenColors ?? []), ...(Array.isArray(list) ? list : [])] }
}

async function themesIn(folder: string, e: Editor, used: string[]): Promise<EditorTheme[]> {
  const pkg = await readLoose(join(folder, 'package.json'))
  const listed = isObj(pkg?.contributes) && Array.isArray(pkg.contributes.themes) ? pkg.contributes.themes.filter(isObj) : []
  if (!listed.length) return []
  const words = (await readLoose(join(folder, 'package.nls.json'))) ?? {}
  const all = await Promise.all(listed.map(async (t): Promise<EditorTheme[]> => {
    if (typeof t.path !== 'string' || !/\.jsonc?$/i.test(t.path)) return []
    // "%darkPlus%" stands for a text in another file.
    const label = String(t.label ?? t.id ?? '').replace(/^%(.+)%$/, (_, k: string) => (typeof words[k] === 'string' ? words[k] : typeof t.id === 'string' ? t.id : k))
    const raw = label.trim() ? await readTheme(folder, join(folder, t.path)) : undefined
    return raw ? [{ id: `${e.name}/${label}`, editor: e.name, current: [t.id, t.label, label].some((n) => typeof n === 'string' && used.includes(n)), theme: fromEditor(label, String(t.uiTheme), raw) }] : []
  }))
  return all.flat()
}

/** Every color theme in the other editors of this computer: the ones in use first, then what people added, then what came with them. */
export async function themes(): Promise<EditorTheme[]> {
  const found = await Promise.all(EDITORS.map(async (e) => {
    const used = await inUse(e)
    const groups = await Promise.all([join(home(), e.own, 'extensions'), ...builtIn(e)].map(async (dir) => {
      const names = await readdir(dir).catch(() => [])
      // Of two versions, the newer one.
      const sorted = names.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      return (await Promise.all(sorted.map((n) => themesIn(join(dir, n), e, used)))).flat()
    }))
    return groups.flat()
  }))
  const seen = new Set<string>()
  return found.flat().sort((a, b) => Number(b.current) - Number(a.current)).filter((t) => !seen.has(t.theme.name) && seen.add(t.theme.name))
}
