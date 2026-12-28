import { bucketOf, keyOf, parseSessions } from '../shared/sessions'
import type { Session, SessionsUpdate } from '../shared/types'
import { ownDir } from './claude'
import { claudePath, run, shellEnv } from './env'
import { allowRoot } from './roots'

async function claude(...args: string[]): Promise<string> {
  const { stdout } = await run(await claudePath(), args, {
    env: await shellEnv(), timeout: 15000, maxBuffer: 16 * 1024 * 1024
  })
  return stdout
}

export async function fetchSessions(): Promise<SessionsUpdate> {
  try {
    const own = ownDir()
    const sessions = parseSessions(await claude('agents', '--json', '--all')).filter((s) => s.cwd !== own)
    sessions.forEach((s) => allowRoot(s.cwd))
    return { sessions: sessions.sort((a, b) => b.startedAt - a.startedAt) }
  } catch (e) {
    const err = e as Error & { stderr?: string }
    return { sessions: [], error: (err.stderr?.trim() || err.message).slice(0, 400) }
  }
}

export async function stop(id: string): Promise<void> {
  if (!/^[0-9a-z-]{4,64}$/i.test(id)) throw new Error('Unknown session')
  await claude('stop', id)
}

/** Takes a finished agent off the list. Claude Code refuses when that would lose work, and says why. */
export async function remove(id: string): Promise<void> {
  if (!/^[0-9a-z-]{4,64}$/i.test(id)) throw new Error('Unknown session')
  await claude('rm', id).catch((e: Error & { stderr?: string }) => { throw new Error((e.stderr?.trim() || e.message).slice(0, 400)) })
}

/** Polls without overlapping, and slows down while the window is in the background. */
export function watch(
  isFocused: () => boolean, onUpdate: (u: SessionsUpdate) => void, onNeeds: (s: Session) => void
): { refresh: () => Promise<SessionsUpdate>; stop: () => void } {
  let before: Map<string, string> | undefined
  let timer: NodeJS.Timeout | undefined
  let running: Promise<SessionsUpdate> | undefined
  let stopped = false

  const refresh = (): Promise<SessionsUpdate> =>
    (running ??= (async () => {
      const update = await fetchSessions()
      if (!stopped) {
        if (!update.error) {
          const now = new Map(update.sessions.map((s) => [keyOf(s), bucketOf(s)]))
          if (before)
            for (const s of update.sessions)
              if (now.get(keyOf(s)) === 'needs' && before.get(keyOf(s)) !== 'needs') onNeeds(s)
          before = now
        }
        onUpdate(update)
      }
      running = undefined
      return update
    })())

  const loop = async (): Promise<void> => {
    await refresh()
    if (!stopped) timer = setTimeout(loop, isFocused() ? 2000 : 6000)
  }
  void loop()
  return { refresh, stop: () => { stopped = true; clearTimeout(timer) } }
}
