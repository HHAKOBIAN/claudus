import { describe, expect, it } from 'vitest'
import { cleanName, idFor, isAccountId, parseAccounts } from '../src/shared/accounts'

describe('accounts', () => {
  it('makes the name of a folder from the name of an account', () => {
    const free = (): boolean => false
    expect(idFor('Work', free)).toBe('work')
    expect(idFor('  Client Ünal & Söhne  ', free)).toBe('client-unal-sohne')
    expect(idFor('仕事', free)).toBe('account')
    expect(idFor('../../etc', free)).toBe('etc')
    expect(idFor('a'.repeat(29) + ' b', free)).toBe('a'.repeat(29))
    const taken = new Set(['work', 'work-2'])
    expect(idFor('Work', (id) => taken.has(id))).toBe('work-3')
    for (const name of ['Work', 'Ünal', '仕事', '-- x --', 'A'.repeat(80)]) expect(isAccountId(idFor(name, free))).toBe(true)
  })
  it('keeps names short and on one line', () => {
    expect(cleanName('  My\n\twork  ')).toBe('My work')
    expect(cleanName('x'.repeat(50))).toHaveLength(24)
    expect(cleanName(undefined)).toBe('')
  })
  it('always has the account that Claude Code uses by itself, and it comes first', () => {
    const first = { id: '', name: 'Main', dir: '' }
    expect(parseAccounts(undefined)).toEqual({ list: [first], used: {} })
    expect(parseAccounts({ list: 'no', used: [] })).toEqual({ list: [first], used: {} })
    const all = parseAccounts({ list: [{ id: 'work', name: 'Work', dir: '/h/.claude-work' }, { id: '', name: 'Me', dir: '/elsewhere' }], used: {} })
    // Its folder is up to Claude Code. A Mac would take a named one for another account.
    expect(all.list).toEqual([{ id: '', name: 'Me', dir: '' }, { id: 'work', name: 'Work', dir: '/h/.claude-work' }])
  })
  it('leaves out what does not fit, and projects of accounts that are gone', () => {
    const { list, used } = parseAccounts({
      list: [{ id: '../x', name: 'X', dir: '/x' }, { id: 'a', name: '', dir: '/a' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C', dir: '/c' }, { id: 'c', name: 'C again', dir: '/c2' }],
      used: { '/shop': 'c', '/old': 'b', '/odd': 3 }
    })
    expect(list.map((p) => p.name)).toEqual(['Main', 'C'])
    expect(used).toEqual({ '/shop': 'c' })
  })
})
