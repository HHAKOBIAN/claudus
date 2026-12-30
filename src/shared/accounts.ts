/**
 * Several Claude accounts on one computer. Claude Code keeps everything of an account in one folder: its sign-in, chats,
 * settings and plugins. Each further account gets a folder of its own, the way Anthropic describes it.
 */
export interface Profile {
  /** Empty for the account that Claude Code uses by itself, in every terminal and editor too. */
  id: string
  name: string
  /** Its folder. Empty for the first one, whose place is up to Claude Code. */
  dir: string
}

/** used: the account that each project had last, by the folder of the project. */
export interface Accounts { list: Profile[]; used: Record<string, string> }

export const FIRST: Profile = { id: '', name: 'Main', dir: '' }
export const NAME_LENGTH = 24

export const isAccountId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(v)
export const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, NAME_LENGTH).trim() : '')

/** "Client Ünal" becomes "client-unal". It names the folder, so taken ones get a number. */
export function idFor(name: string, taken: (id: string) => boolean): string {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') || 'account'
  let id = plain
  for (let n = 2; taken(id); n++) id = `${plain}-${n}`
  return id
}

/** From the file it is kept in. Anything that doesn't fit is left out. */
export function parseAccounts(v: unknown): Accounts {
  const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {})
  const list: Profile[] = [{ ...FIRST }]
  const all = obj(v).list
  for (const p of Array.isArray(all) ? all.map(obj) : []) {
    const name = cleanName(p.name)
    if (p.id === '') list[0].name = name || FIRST.name
    else if (isAccountId(p.id) && name && typeof p.dir === 'string' && p.dir && !list.some((x) => x.id === p.id)) list.push({ id: p.id, name, dir: p.dir })
  }
  return { list, used: Object.fromEntries(Object.entries(obj(obj(v).used)).filter((e): e is [string, string] => list.some((p) => p.id && p.id === e[1]))) }
}
