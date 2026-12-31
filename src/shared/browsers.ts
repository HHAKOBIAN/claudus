/** The browsers Claudus knows how to open. */
export type BrowserId = 'chrome' | 'edge' | 'brave' | 'arc' | 'vivaldi' | 'opera' | 'chromium' | 'firefox' | 'safari'
/** What links open in: a browser, a tab in Claudus, or whatever this computer uses. */
export type BrowserChoice = BrowserId | 'claudus' | ''
export const BROWSERS: { id: BrowserId; name: string }[] = [
  { id: 'chrome', name: 'Google Chrome' }, { id: 'edge', name: 'Microsoft Edge' }, { id: 'brave', name: 'Brave' }, { id: 'arc', name: 'Arc' },
  { id: 'vivaldi', name: 'Vivaldi' }, { id: 'opera', name: 'Opera' }, { id: 'chromium', name: 'Chromium' }, { id: 'firefox', name: 'Firefox' }, { id: 'safari', name: 'Safari' }
]
export interface Browser {
  id: BrowserId
  name: string
  /** What this computer opens links with. */
  usual: boolean
  /** Has the Claude extension. false: it could, and does not. Undefined: it doesn't work there. */
  claude?: boolean
}
/** Anthropic's own page in the store of Chrome. The other browsers built on Chromium take it from there too. */
export const CLAUDE_EXTENSION = 'fcoeoabgfenejglbffodgkkbkcdhcgfn'
export const EXTENSION_PAGE = `https://chromewebstore.google.com/detail/claude/${CLAUDE_EXTENSION}`

/** Windows says "Google Chrome", a Mac "Brave Browser", and Linux "firefox_firefox.desktop". */
export function usualId(said: string): BrowserId | undefined {
  const s = said.toLowerCase()
  return (['chromium', 'edge', 'brave', 'vivaldi', 'opera', 'firefox', 'safari', 'chrome', 'arc'] as const).find((id) => s.includes(id))
}
