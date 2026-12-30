import { applied, isModel, parseModels, type Models } from '../shared/models'
import { envOf, profile } from './accounts'
import { ownDir } from './claude'
import { claudePath, run } from './env'
import { inUserData, readJson, writeJson } from './store'

/** Each account has its own models and settings. */
const file = (account: string): string => inUserData(profile(account).id ? `models-${account}.json` : 'models.json')

/** The last answer, so the names are there from the start. */
export function known(account: string): Models | null {
  const m = readJson(file(account)) as Models | undefined
  return Array.isArray(m?.list) && m.usual && m.list.every((x) => isModel(x?.value) && Array.isArray(x.efforts)) ? m : null
}

/**
 * Asks Claude Code for the models of this account, with the settings of the person. Nothing is sent to Claude:
 * this session ends before its first message. It runs no hooks and no MCP servers, and saves nothing.
 * The usual level of earlier versions takes some seconds more, and comes with `later`.
 */
export async function ask(account: string, later: (all: Models) => void): Promise<Models | null> {
  const asked = run(await claudePath(), [
    '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    '--setting-sources', 'user', '--settings', '{"disableAllHooks":true}', '--strict-mcp-config'
  ], { env: await envOf(account), cwd: ownDir(), timeout: 30000, maxBuffer: 16 * 1024 * 1024 })
  const { stdin, stdout } = asked.child
  const waiting = new Map<string, (answer: unknown) => void>()
  const ended = asked.then(() => undefined, () => undefined)
  let rest = ''
  stdin?.on('error', () => {})
  stdout?.on('data', (d) => {
    const lines = (rest + d).split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.includes('"control_response"')) continue
      try {
        const { response } = JSON.parse(line)
        waiting.get(response.request_id)?.(response.response)
      } catch { /* Not for us. */ }
    }
  })
  /** Undefined when Claude Code is too old for the question, or has ended. */
  const request = (what: Record<string, unknown>): Promise<unknown> => Promise.race([ended, new Promise((done) => {
    const id = `claudus-${waiting.size}`
    waiting.set(id, done)
    stdin?.write(`${JSON.stringify({ type: 'control_request', request_id: id, request: what })}\n`)
  })])

  /** Each model has its own usual level. Asking takes about half a second per model. */
  const levels = async (all: Models, older: boolean): Promise<void> => {
    for (const m of all.list.filter((x) => x.older === older && !x.effort && x.efforts.length)) {
      await request({ subtype: 'set_model', model: m.value })
      const now = applied(await request({ subtype: 'get_settings' }))
      if (now.id === m.id) m.effort = now.effort
    }
    writeJson(file(account), all)
  }

  let more = false
  try {
    const list = await request({ subtype: 'initialize' })
    const found = parseModels(list, applied(await request({ subtype: 'get_settings' })))
    if (!found) return null
    await levels(found, false)
    more = true
    void levels(found, true).then(() => later(found), () => {}).finally(() => stdin?.end())
    return found
  } finally {
    if (!more) stdin?.end()
  }
}
