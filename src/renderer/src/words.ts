import type { Detail } from '../../shared/settings'

/** Said wherever Remote Control can be switched. */
export const REMOTE = 'Follow and answer this chat from claude.ai or the Claude app on your phone. While it is on, Anthropic also stores the conversation.'

export const DETAIL: { key: Detail; name: string; about: string }[] = [
  { key: 'final', name: 'Final answer', about: 'Only the answer. One line says what Claude did, and opens it.' },
  { key: 'steps', name: 'Short steps', about: 'The answer and what Claude did on the way, in short groups.' },
  { key: 'all', name: 'Everything', about: 'Every step on its own line.' }
]

/** When a new chat asks before it does something. */
export const MODES = [
  { key: '', name: 'Default mode', about: 'What your Claude Code is set to' },
  { key: 'manual', name: 'Manual', about: 'Asks before edits and most commands' },
  { key: 'acceptEdits', name: 'Accept edits', about: 'Edits files, asks before most commands' },
  { key: 'plan', name: 'Plan', about: 'Writes a plan and waits for your OK' },
  { key: 'auto', name: 'Auto', about: 'A second model reviews actions instead of asking you' }
]

/** What the program is called that shows folders. */
export const FILE_MANAGER = { darwin: 'Finder', win32: 'Explorer' }[window.api.platform as string] ?? 'the file manager'
