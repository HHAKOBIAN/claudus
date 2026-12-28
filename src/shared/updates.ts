export interface Update {
  /** none: nothing newer is known. found: waits for a click. ready: downloaded, waits for a restart. */
  phase: 'none' | 'checking' | 'found' | 'loading' | 'ready' | 'restarting'
  /** The version that runs now. */
  current: string
  /** The newer version, once one is known. */
  version: string
  percent: number
  /** When GitHub last answered. */
  at: number
  error: string
  /** Not every copy can replace itself, for example one that was built from source. */
  able: boolean
}

export const RELEASES = 'https://github.com/HHAKOBIAN/claudus/releases/latest'

/** What went wrong, and what to do about it. */
export function explainUpdate(error: string): string {
  const e = error.trim()
  // First, because the text of an answer from a server also names its headers.
  if (/HttpError: 404|no published versions/i.test(e)) return 'GitHub has no update for this system right now.'
  if (/ERR_(INTERNET|NAME|NETWORK|CONNECTION|ADDRESS|TIMED|PROXY)|ENOTFOUND|ETIMEDOUT|ECONNRE|EAI_AGAIN|socket hang up|timed out/i.test(e)) return 'There is no connection to GitHub. Try again later.'
  if (/read-only volume/i.test(e)) return 'macOS only updates apps in the Applications folder. Move Claudus there, open it again and retry.'
  if (/checksum mismatch/i.test(e)) return 'The download is not the file that was released, so it was not installed. Try again.'
  if (/code signature|not signed|signature/i.test(e)) return 'The new version is not signed like this one, so it was not installed.'
  if (/pkexec|sudo|not authorized|exited with code 12[67]/i.test(e)) return 'Your password is needed to install the package, so nothing was changed.'
  return `The update did not work: ${e.split('\n')[0].slice(0, 160) || 'no reason given'}`
}
