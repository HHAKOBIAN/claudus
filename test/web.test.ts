import { expect, test } from 'vitest'
import { cleanSettings } from '../src/shared/settings'
import { brief, clean, isHere, isOpen, nameOf, partsOf, plain, toAddress, whyNot } from '../src/shared/web'

test('what someone types becomes an address', () => {
  expect(toAddress('localhost:3000')).toBe('http://localhost:3000/')
  expect(toAddress(' localhost:5173/cart?a=1#b ')).toBe('http://localhost:5173/cart?a=1#b')
  expect(toAddress('localhost')).toBe('http://localhost/')
  expect(toAddress(':8080/health')).toBe('http://localhost:8080/health')
  expect(toAddress('127.0.0.1:8000')).toBe('http://127.0.0.1:8000/')
  expect(toAddress('[::1]:4000')).toBe('http://[::1]:4000/')
  expect(toAddress('shop.localhost:3000')).toBe('http://shop.localhost:3000/')
  // Others in the same house rarely have a certificate.
  expect(toAddress('192.168.1.20')).toBe('http://192.168.1.20/')
  expect(toAddress('nas.local')).toBe('http://nas.local/')
  expect(toAddress('grafana:3000')).toBe('http://grafana:3000/')
  expect(toAddress('example.com')).toBe('https://example.com/')
  expect(toAddress('example.com:8443/docs')).toBe('https://example.com:8443/docs')
  // What was written out stays as it is.
  expect(toAddress('http://example.com')).toBe('http://example.com/')
  expect(toAddress('HTTPS://Example.com')).toBe('https://example.com/')
})
test('nothing else is one', () => {
  for (const s of ['', '  ', 'vue', 'how do I center a div', 'javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'app://claudus/index.html', 'view://x/y', 'ext://a/b', 'chrome://settings',
    'about:blank', 'mailto:ada@example.com', 'view-source:https://example.com', 'blob:https://example.com/1', '/etc/passwd', '..', 'http://', ':99999999', 'me@evil.example', 'C:\\Users'])
    expect(toAddress(s), s).toBeUndefined()
})
test('names and passwords are not kept', () => {
  expect(clean('https://ada:secret@example.com/a?b#c')).toBe('https://example.com/a?b#c')
  expect(clean('ftp://example.com')).toBeUndefined()
  expect(clean('about:blank')).toBeUndefined()
  expect(clean(`https://example.com/${'a'.repeat(9000)}`)).toBeUndefined()
})
test('says whose page it is, also when the address wants to look like another one', () => {
  expect(partsOf('https://example.com/')).toEqual(['example.com', ''])
  expect(partsOf('https://bank.example@evil.example/login')).toEqual(['evil.example', '/login'])
  // The first letter is Cyrillic.
  expect(partsOf('https://аpple.com/')[0]).toBe('xn--pple-43d.com')
  expect(nameOf({ url: 'http://localhost:3000/', title: ' ' })).toBe('localhost:3000')
  expect(nameOf({ url: '', title: '' })).toBe('New page')
})
test('knows what is on this computer, and what others can read', () => {
  for (const u of ['http://localhost:3000/', 'http://127.0.0.1/', 'http://[::1]:80/', 'http://a.localhost/']) expect([isHere(u), isOpen(u)], u).toEqual([true, false])
  for (const u of ['http://localhost.evil.example/', 'http://127.0.0.1.evil.example/', 'http://192.168.1.2/']) expect([isHere(u), isOpen(u)], u).toEqual([false, true])
  expect(isOpen('https://example.com/')).toBe(false)
})
test('says why a page is not there', () => {
  expect(whyNot(-102, 'ERR_CONNECTION_REFUSED', 'http://localhost:3000/')).toBe('Nothing answers at localhost:3000. Is its server running?')
  expect(whyNot(-105, '', 'https://nowhere.example/')).toMatch('There is no nowhere.example')
  expect(whyNot(-202, '', 'https://self.example/')).toMatch('certificate')
  expect(whyNot(-999, 'ERR_ODD_THING', 'https://a.example/')).toBe("a.example can't be shown (odd thing).")
})
test('links can open in Claudus', () => {
  expect(cleanSettings({ browser: 'claudus' }).browser).toBe('claudus')
  expect(cleanSettings({ browser: 'netscape' }).browser).toBe('')
  expect(cleanSettings({}).browser).toBe('')
})
test('a question about an address says whose it is', () => {
  expect(brief('https://example.com/docs?a=1#b')).toBe('https://example.com/docs?a=1#b')
  expect(brief('http://localhost:3000/')).toBe('http://localhost:3000/')
  const long = brief(`https://accounts.example.com.${'a.'.repeat(80)}evil.test/sign-in`)
  expect(long).toContain('evil.test/sign-in')
  expect(long.length).toBeLessThan(100)
  expect(brief(`https://evil.test/${'accounts.example.com/'.repeat(20)}`)).toMatch(/^https:\/\/evil\.test\/.*…$/)
  // The part before the @ is a name, not the host.
  expect(brief(`https://accounts.example.com${'-'.repeat(200)}@evil.test/`)).toBe('https://evil.test/')
})
test('text from a page has no keys and nothing hidden in it', () => {
  expect(plain('two\r\nlines\tand a tab')).toBe('two\nlines\tand a tab')
  expect(plain('hi\r!rm -rf x\r')).toBe('hi\n!rm -rf x\n')
  expect(plain('a\x1b[201~b\x03\x9b')).toBe('a[201~b')
  expect(plain(`a${String.fromCodePoint(0xe0041, 0xe0042)}b\u202ec`)).toBe('abc')
  // Emoji and Persian need theirs.
  expect(plain('👩‍💻 می‌خواهم')).toBe('👩‍💻 می‌خواهم')
})
