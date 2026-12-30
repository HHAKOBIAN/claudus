import { existsSync } from 'node:fs'
import { readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { CATALOG, parseOthers, serverItems, type Found } from '../shared/catalog'
import { dirOf } from './accounts'
import { shellEnv } from './env'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
const json = async (...at: string[]): Promise<Obj> => readFile(join(...at), 'utf8').then((t) => obj(JSON.parse(t)), () => ({}))
const SKILLS = CATALOG.filter((c) => !c.server).map((c) => c.id)
const skillsIn = (...at: string[]): string[] => SKILLS.filter((id) => existsSync(join(...at, id, 'SKILL.md')))
const plain = (path: string): string => {
  const p = path.replaceAll('\\', '/').replace(/\/$/, '')
  return process.platform === 'win32' ? p.toLowerCase() : p
}

/**
 * What Claude has from this window's list without it: from the claude.ai account, added by hand, with another plugin, or
 * in this project alone. Only read, and only the name of the thing and where it is goes on to the window.
 * plugins: the answer of "claude plugin list --json". root: the open project, if there is one.
 */
export async function elsewhere(plugins: string, root: string, account: string): Promise<Found[]> {
  const config = await dirOf(account)
  // Claude Code keeps this file next to its folder, or in it when the folder was moved.
  const own = await json(account || (await shellEnv()).CLAUDE_CONFIG_DIR ? config : homedir(), '.claude.json')
  const roots = root ? [plain(root), plain(await realpath(root).catch(() => root))] : []
  const isHere = (path: string): boolean => roots.includes(plain(path))
  const here = Object.entries(obj(own.projects)).filter(([path]) => isHere(path)).map(([, p]) => obj(p))
  const user = await json(config, 'settings.json')
  const project = root ? [await json(root, '.claude', 'settings.json'), await json(root, '.claude', 'settings.local.json')] : []
  // The last one counts: what is only for this person in this project, then the project, then the person.
  const skills = Object.assign({}, ...[user, ...project].map((s) => obj(s.skillOverrides))) as Obj
  const isOn = (id: string): boolean => skills[id] !== 'off'

  const found: Found[] = []
  const add = (where: Found['where'], ids: string[], from = ''): void => {
    for (const id of ids) if (!found.some((f) => f.id === id && f.where === where)) found.push({ id, where, from })
  }

  const { organizationUuid, accountUuid } = obj(own.oauthAccount)
  // Someone else may have been signed in here before, so only the folder of this account counts.
  if (organizationUuid && accountUuid && user.syncClaudeAiSkills !== false)
    add('account', skillsIn(config, 'skills', 'synced', `${organizationUuid}_${accountUuid}`).filter((id) => isOn(id) && isOn(`anthropic-skills:${id}`)))

  const off = here.flatMap((p) => texts(p.disabledMcpServers))
  add('yours', [...serverItems(own.mcpServers, off), ...skillsIn(config, 'skills').filter(isOn)])

  for (const p of parseOthers(plugins, isHere)) {
    // One folder can hold the skills of several plugins. Then the list says which ones belong to this one.
    const list = await json(config, 'plugins', 'marketplaces', p.list, '.claude-plugin', 'marketplace.json')
    const named = (Array.isArray(list.plugins) ? list.plugins.map(obj) : []).find((x) => x.name === p.name)?.skills
    const only = Array.isArray(named) ? texts(named).map((s) => s.split('/').pop()) : undefined
    const its = p.path ? skillsIn(p.path, 'skills').filter((id) => (!only || only.includes(id)) && (p.where === 'project' || id !== p.name)) : []
    add(p.where, [...p.items, ...its], p.name)
  }

  if (root) {
    const no = [...off, ...here.flatMap((p) => texts(p.disabledMcpjsonServers)), ...[user, ...project].flatMap((s) => texts(s.disabledMcpjsonServers))]
    add('project', [
      ...here.flatMap((p) => serverItems(p.mcpServers, off)), ...serverItems((await json(root, '.mcp.json')).mcpServers, no),
      ...skillsIn(root, '.claude', 'skills').filter(isOn)
    ])
  }
  return found
}
