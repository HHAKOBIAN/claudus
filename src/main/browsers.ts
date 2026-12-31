import { app, shell } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { BROWSERS, CLAUDE_EXTENSION, usualId, type Browser, type BrowserChoice, type BrowserId } from '../shared/browsers'
import { findProgram } from './env'
import { get as settings } from './settings'

const { platform } = process
/** For each system: the program, and the folder with the profiles of those that can have extensions of Chrome. */
const PLACES: Record<BrowserId, { mac?: string; win?: string; linux?: string[]; data?: { darwin?: string; win32?: string; linux?: string[] } }> = {
  chrome: { mac: 'Google Chrome', win: 'Google/Chrome/Application/chrome.exe', linux: ['google-chrome', 'google-chrome-stable'], data: { darwin: 'Google/Chrome', win32: 'Google/Chrome/User Data', linux: ['.config/google-chrome'] } },
  edge: { mac: 'Microsoft Edge', win: 'Microsoft/Edge/Application/msedge.exe', linux: ['microsoft-edge', 'microsoft-edge-stable'], data: { darwin: 'Microsoft Edge', win32: 'Microsoft/Edge/User Data', linux: ['.config/microsoft-edge'] } },
  brave: { mac: 'Brave Browser', win: 'BraveSoftware/Brave-Browser/Application/brave.exe', linux: ['brave-browser', 'brave'], data: { darwin: 'BraveSoftware/Brave-Browser', win32: 'BraveSoftware/Brave-Browser/User Data', linux: ['.config/BraveSoftware/Brave-Browser', 'snap/brave/current/.config/BraveSoftware/Brave-Browser'] } },
  arc: { mac: 'Arc', data: { darwin: 'Arc/User Data' } },
  vivaldi: { mac: 'Vivaldi', win: 'Vivaldi/Application/vivaldi.exe', linux: ['vivaldi', 'vivaldi-stable'], data: { darwin: 'Vivaldi', win32: 'Vivaldi/User Data', linux: ['.config/vivaldi'] } },
  opera: { mac: 'Opera', win: 'Programs/Opera/opera.exe', linux: ['opera'], data: { darwin: 'com.operasoftware.Opera', linux: ['.config/opera'] } },
  chromium: { mac: 'Chromium', win: 'Chromium/Application/chrome.exe', linux: ['chromium', 'chromium-browser'], data: { darwin: 'Chromium', win32: 'Chromium/User Data', linux: ['.config/chromium', 'snap/chromium/common/chromium'] } },
  firefox: { mac: 'Firefox', win: 'Mozilla Firefox/firefox.exe', linux: ['firefox'] },
  safari: { mac: 'Safari' }
}
/** Tests bring their own computer. */
const home = (): string => process.env.CLAUDUS_HOME ?? homedir()

/** Where a browser is, empty when this computer does not have it. */
export async function browserPath(id: BrowserId): Promise<string> {
  const { mac, win, linux } = PLACES[id]
  if (platform === 'darwin') return (mac && [process.env.CLAUDUS_HOME ? '' : '/Applications', join(home(), 'Applications')].map((d) => d && join(d, `${mac}.app`)).find((p) => p && existsSync(p))) || ''
  if (platform === 'win32') return (win && ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].map((k) => process.env[k] && join(process.env[k], win)).find((p) => p && existsSync(p))) || ''
  for (const name of linux ?? []) {
    const path = await findProgram(name)
    if (path) return path
  }
  return ''
}

/** Looks whether a profile has the folder of the extension. Nothing in the profile is opened. */
function hasClaude(id: BrowserId): boolean | undefined {
  const { data } = PLACES[id]
  const dirs = platform === 'darwin' ? data?.darwin && [join(home(), 'Library/Application Support', data.darwin)]
    : platform === 'win32' ? data?.win32 && [join(process.env.LOCALAPPDATA ?? '', data.win32)]
    : data?.linux?.map((d) => join(home(), d))
  if (!dirs) return undefined
  return dirs.some((dir) => {
    try {
      // Opera keeps its extensions in the folder itself.
      return ['', ...readdirSync(dir)].some((profile) => existsSync(join(dir, profile, 'Extensions', CLAUDE_EXTENSION)))
    } catch {
      return false
    }
  })
}

export async function list(): Promise<Browser[]> {
  const usual = usualId(app.getApplicationNameForProtocol('https://'))
  const all = await Promise.all(BROWSERS.map(async (b) => ((await browserPath(b.id)) ? [{ ...b, usual: b.id === usual, claude: hasClaude(b.id) }] : [])))
  return all.flat()
}

/** The browser for what doesn't open in a tab. Empty means the one of this computer. */
export const usual = (chosen: BrowserChoice): BrowserId | '' => (chosen === 'claudus' ? '' : chosen)
/** Opens a link of the web in the browser the person chose, or in the one of this computer. id: this one instead. */
export async function openLink(link: string, id: BrowserId | '' = usual(settings().browser)): Promise<void> {
  if (!/^https?:\/\//i.test(link) || !URL.canParse(link)) return
  const { href } = new URL(link)
  const path = id && id in PLACES ? await browserPath(id) : ''
  // Removed since it was chosen, or never chosen.
  if (!path) return shell.openExternal(href)
  const [file, args] = platform === 'darwin' ? ['/usr/bin/open', ['-a', path, href]] : [path, [href]]
  const child = spawn(file, args, { detached: true, stdio: 'ignore' })
  child.on('error', () => void shell.openExternal(href))
  child.unref()
}
