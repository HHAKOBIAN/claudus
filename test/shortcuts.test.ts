import { describe, expect, it } from 'vitest'
import { cleanSettings } from '../src/shared/settings'
import { accelerator, assigned, chordsOf, chordText, clash, cleanKeys, find, FIXED, forTerminal, isChord, refused, SHORTCUTS, type Press } from '../src/shared/shortcuts'

const press = (key: string, code: string, mods = ''): Press => ({ key, code, ctrl: mods.includes('c'), alt: mods.includes('a'), shift: mods.includes('s'), cmd: mods.includes('m') })
const keyboard = (keys: Record<string, string>) => new Map(Object.entries(keys))

describe.each([['a Mac', true], ['Linux and Windows', false]] as const)('the shortcuts of %s', (_name, mac) => {
  const keys = SHORTCUTS.map((s) => [s.id, s.keys[mac ? 0 : 1]] as const)

  it('gives everything a shortcut that can be used and is its own', () => {
    for (const [id, chord] of keys) {
      expect(isChord(chord), `${id}: ${chord}`).toBe(true)
      expect(refused(chord, mac), id).toBe('')
    }
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length)
    // None is left out because another one has its keys.
    expect(assigned(SHORTCUTS, {}, mac).size).toBe(SHORTCUTS.length)
  })
  it('leaves room for the models', () => {
    for (let i = 1; i < 10; i++) for (const [id, chord] of keys) expect(clash(chord, `${mac ? 'Alt+Cmd' : 'Alt'}+${i}`), id).toBe(false)
  })
  it('leaves plain Ctrl and a letter to the terminal', () => {
    for (const [id, chord] of keys) if (id !== 'save' && id !== 'find') expect(chord, id).not.toMatch(/^Ctrl\+[A-Z]$/)
  })
})

describe('which keys were pressed', () => {
  it('names them the same way each time', () => {
    expect(chordsOf(press('k', 'KeyK', 'm'))).toEqual(['Cmd+K'])
    expect(chordsOf(press('K', 'KeyK', 'cs'))).toEqual(['Ctrl+Shift+K'])
    expect(chordsOf(press('ArrowRight', 'ArrowRight', 'ma'))).toEqual(['Alt+Cmd+Right'])
    expect(chordsOf(press('F6', 'F6'))).toEqual(['F6'])
    expect(chordsOf(press('+', 'Equal', 'ms'))).toEqual(['Shift+Cmd+=', 'Cmd+Plus'])
    expect(chordsOf(press('Shift', 'ShiftLeft', 'ms'))).toEqual([])
  })
  it('knows the key also when Alt types a sign with it', () => {
    expect(chordsOf(press('ˆ', 'KeyI', 'ma'))).toEqual(['Alt+Cmd+I'])
    expect(chordsOf(press('¡', 'Digit1', 'ma'))).toEqual(['Alt+Cmd+1'])
    expect(chordsOf(press('Dead', 'KeyU', 'ma'))).toEqual(['Alt+Cmd+U'])
  })
  it('goes by what is written on the keys', () => {
    const french = keyboard({ KeyQ: 'a', KeyA: 'q', KeyZ: 'w', Semicolon: 'm', KeyM: ',' })
    expect(chordsOf(press('a', 'KeyQ', 'm'), french)[0]).toBe('Cmd+A')
    expect(chordsOf(press('&', 'Digit1', 'm'), french)[0]).toBe('Cmd+1')
    expect(chordsOf(press(',', 'KeyM', 'm'), french)[0]).toBe('Cmd+,')
    // Without a list of the keys, a letter is the one that was typed.
    expect(chordsOf(press('a', 'KeyQ', 'm'))[0]).toBe('Cmd+A')
  })
  it('works while another alphabet is typed', () => {
    expect(chordsOf(press('л', 'KeyK', 'm'))).toEqual(['Cmd+K'])
    expect(chordsOf(press('л', 'KeyK', 'm'), keyboard({ KeyK: 'л' }))).toEqual(['Cmd+K'])
    expect(chordsOf(press('Т', 'KeyN', 'cs'), keyboard({ KeyN: 'т' }))).toEqual(['Ctrl+Shift+N'])
  })
  it('finds signs that need Shift on some keyboards', () => {
    const keys = assigned(SHORTCUTS, {}, true)
    expect(find(keys, chordsOf(press('/', 'Digit7', 'ms'), keyboard({ Digit7: '7' })))?.id).toBe('help')
    expect(find(keys, chordsOf(press('.', 'Comma', 'ms'), keyboard({ Comma: ';' })))?.id).toBe('stop')
  })
  it('says which digit it was', () => {
    const keys = assigned(SHORTCUTS, {}, true)
    expect(find(keys, ['Cmd+7'])).toEqual({ id: 'chat', chord: 'Cmd+7', n: 7 })
    expect(find(keys, ['Cmd+0'])).toBeUndefined()
    expect(find(keys, ['Cmd+K'])?.n).toBe(0)
  })
})

describe('changing them', () => {
  it('keeps what someone chose, and gives the rest their usual keys', () => {
    const keys = assigned(SHORTCUTS, { settings: 'Cmd+K', terminal: '' }, true)
    expect(keys.get('settings')).toBe('Cmd+K')
    // Its keys are taken, and it was not given others.
    expect(keys.has('commands')).toBe(false)
    expect(keys.has('terminal')).toBe(false)
    expect(keys.get('new-chat')).toBe('Cmd+N')
  })
  it('sees that nine chats and one digit are the same keys', () => {
    expect(clash('Cmd+1-9', 'Cmd+3')).toBe(true)
    expect(clash('Cmd+3', 'Cmd+1-9')).toBe(true)
    expect(clash('Cmd+1-9', 'Alt+Cmd+3')).toBe(false)
    expect(clash('Cmd+1-9', 'Cmd+0')).toBe(false)
  })
  it('says why some keys can not be used', () => {
    expect(refused('K', true)).toMatch(/for typing/)
    expect(refused('Shift+K', false)).toMatch(/for typing/)
    expect(refused('Alt+K', true)).toMatch(/special character/)
    expect(refused('Cmd+C', true)).toMatch(/copying/)
    expect(refused('Cmd+Q', true)).toMatch(/macOS/)
    expect(refused('Ctrl+V', false)).toMatch(/copying/)
    expect(refused('Cmd+K', false)).toMatch(/your computer/)
    expect(refused('F5', true)).toBe('')
    expect(refused('Alt+Cmd+1-9', true)).toBe('')
    expect(refused('Shift+Cmd+1-9', true)).toMatch(/macOS/)
  })
  it('drops what is not a shortcut from the file', () => {
    expect(cleanKeys({ a: 'Cmd+K', b: '', c: 'cmd+k', d: 5, e: 'Cmd+', f: 'Shift+Ctrl+A', g: 'Cmd+1-9' })).toEqual({ a: 'Cmd+K', b: '', g: 'Cmd+1-9' })
    expect(cleanKeys(['Cmd+K'])).toEqual({})
    expect(cleanSettings({ keys: { 'new-chat': 'Alt+Cmd+N', x: 'nonsense' } }).keys).toEqual({ 'new-chat': 'Alt+Cmd+N' })
    expect(cleanSettings({}).keys).toEqual({})
  })
})

describe('writing them', () => {
  it('looks the way each system shows them', () => {
    expect(chordText('Alt+Shift+Cmd+P', true)).toBe('⌥⇧⌘P')
    expect(chordText('Ctrl+Shift+P', false)).toBe('Ctrl+Shift+P')
    expect(chordText('Cmd+1-9', true)).toBe('⌘1–9')
    expect(chordText('Ctrl+PageDown', false)).toBe('Ctrl+Page Down')
    for (const [, mac, other] of FIXED) expect([isChord(mac), isChord(other)]).toEqual([true, true])
  })
  it('gives a menu only what it knows', () => {
    expect(accelerator('Cmd+1-9')).toBeUndefined()
    expect(accelerator(undefined)).toBeUndefined()
    expect(accelerator('Shift+Cmd+I')).toBe('Shift+Cmd+I')
  })
  it('knows what a terminal needs itself', () => {
    expect(forTerminal('Ctrl+S', false)).toBe(true)
    expect(forTerminal('Alt+B', false)).toBe(true)
    expect(forTerminal('Ctrl+Shift+K', false)).toBe(false)
    expect(forTerminal('Alt+Cmd+B', true)).toBe(false)
  })
})
