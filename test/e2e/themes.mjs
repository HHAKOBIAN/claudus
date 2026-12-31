import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { open } from './world.mjs'

const w = await open('themes')
const { page, step, until, agent, shot, at, profile, repo, tree } = w
const settings = page.getByRole('dialog', { name: 'Settings' })
const radio = (name) => settings.getByRole('radio', { name, exact: true })
const pick = (name) => settings.getByRole('button', { name, exact: true }).click()
/** The main color of the window, which each theme has its own of. */
const accent = (color) => until(`the color ${color}`, () => page.evaluate((c) => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === c, color))
const chosen = async (name) => until(`${name} is chosen`, async () => (await radio(name).getAttribute('aria-checked')) === 'true')
const close = async () => {
  await page.keyboard.press('Escape')
  await until('closed', async () => (await page.locator('dialog').count()) === 0)
}
const added = (id) => existsSync(join(profile, 'extensions', id, 'claudus.json'))
const VUE = '#42b883'
const GO = '#00add8'
const DARK = '#5aa2f5'

await step('gives each project the colors of what it is made with', async () => {
  writeFileSync(join(tree, 'package.json'), JSON.stringify({ name: 'shop', scripts: { dev: 'vite' }, dependencies: { vue: '3' } }))
  writeFileSync(join(repo, 'go.mod'), 'module shop\n')
  writeFileSync(join(repo, 'main.go'), 'package main\n\nfunc main() {}\n')
  await agent('Price currency').click()
  await w.settings('Look')
  assert.equal(added('language-themes'), false)
  await radio('Project').click()
  // The themes for it come with Claudus and are added by themselves, the others are not.
  await settings.getByText('Vue fits this project.').waitFor()
  assert.deepEqual(['framework-themes', 'language-themes', 'well-known-themes'].map(added), [true, true, false])
  await accent(VUE)
  await shot('themes-project')
  await close()
  await agent('Upgrade to Node 24').click()
  await accent(GO)
  await agent('Price currency').click()
  await accent(VUE)
})
await step('starts in the colors of the project', async () => {
  await page.reload()
  await agent('Price currency').click()
  await accent(VUE)
})
await step('goes from dark to light and back in the same family', async () => {
  await w.settings('Look')
  await pick('Light')
  await settings.getByText('Vue light fits this project.').waitFor()
  await chosen('Project')
  await pick('Dark')
  await accent(VUE)
  await settings.locator('summary', { hasText: 'Language themes' }).click()
  await radio('Rust').click()
  await chosen('Rust')
  await pick('Light')
  await chosen('Rust light')
  await until('light', () => page.evaluate(() => document.documentElement.style.colorScheme === 'light'))
  await pick('Dark')
  await chosen('Rust')
})
await step('adds more themes with one click, and finds back the one before', async () => {
  await settings.getByRole('button', { name: 'Add Well-known themes' }).click()
  await radio('Dracula').click()
  await accent('#bd93f9')
  await settings.getByText('Dracula comes with the extension Well-known themes.').waitFor()
  await shot('themes-known')
  // It has no light sister, so that is the plain one.
  await pick('Light')
  await chosen('Light')
  await pick('Dark')
  await chosen('Dracula')
  await close()
})
await step('brings the theme of VS Code with one click', async () => {
  const put = (path, text) => { mkdirSync(join(at('home'), path, '..'), { recursive: true }); writeFileSync(join(at('home'), path), text) }
  const ada = '.vscode/extensions/ada.sunny-1.10.0'
  const theme = (background, keyword, include) => JSON.stringify({ include, colors: { 'editor.background': background, 'button.background': '#e4572e' }, tokenColors: [{ scope: 'keyword', settings: { foreground: keyword } }] })
  const pkg = (label) => JSON.stringify({ contributes: { themes: [{ label, uiTheme: 'vs-dark', path: './themes/storm.json' }, { id: 'Sunny Day', label: '%day%', uiTheme: 'vs', path: './themes/day.json' }, { label: 'Outside', uiTheme: 'vs', path: '../../../secret.json' }] } })
  put(`${ada}/package.json`, pkg('Sunny Storm'))
  put(`${ada}/package.nls.json`, '{ "day": "Sunny Day" }')
  put(`${ada}/themes/storm.json`, theme('#1b1d2b', '#ff9e64'))
  put(`${ada}/themes/day.json`, theme('#fffdf5', '#9a3412', './storm.json'))
  put('secret.json', theme('#123456', '#ffffff'))
  // An older version of the same extension stays behind sometimes.
  put('.vscode/extensions/ada.sunny-1.9.0/package.json', pkg('Sunny Storm'))
  put('.vscode/extensions/ada.sunny-1.9.0/themes/storm.json', theme('#000000', '#000000'))
  const data = { darwin: 'Library/Application Support', win32: 'AppData/Roaming' }[process.platform] ?? '.config'
  put(`${data}/Code/User/settings.json`, '{\n  // my favourite\n  "workbench.colorTheme": "Sunny Storm",\n}')
  await w.settings('Look')
  const theirs = settings.getByRole('group', { name: 'Themes from your other editors' })
  await theirs.getByText('Your VS Code theme').waitFor()
  await shot('themes-vscode')
  await theirs.getByRole('button', { name: 'Use it' }).click()
  await chosen('Sunny Storm')
  await theirs.getByRole('button', { name: 'In use' }).waitFor()
  await until('its background', () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() === '#1b1d2b'))
  // The other ones of that kind, and back.
  await pick('Light')
  await theirs.getByRole('button', { name: 'All 1' }).click()
  assert.equal(await theirs.getByRole('button', { name: 'Outside' }).count(), 0, 'a file outside the extension stays unread')
  await theirs.getByRole('button', { name: 'Sunny Day', exact: true }).click()
  await chosen('Sunny Day')
  await pick('Dark')
  await chosen('Sunny Storm')
  const kept = JSON.parse(readFileSync(join(profile, 'extensions/vscode-themes/claudus.json'), 'utf8'))
  assert.deepEqual(kept.themes.map((t) => [t.name, t.colors.panel, t.code.keyword]), [['Sunny Storm', '#1b1d2b', '#ff9e64'], ['Sunny Day', '#fffdf5', '#9a3412']])
  await radio('Dracula').click()
  await chosen('Dracula')
  await close()
})
await step('colors code with the theme', async () => {
  const files = page.getByRole('complementary', { name: 'Files' })
  await page.getByRole('tab', { name: 'Files', exact: true }).click()
  await files.getByText('src', { exact: true }).click()
  await files.getByText('price.ts', { exact: true }).click()
  const editor = page.locator('.editor .monaco-editor').filter({ visible: true }).first()
  await until('pink keywords', () => editor.locator('.view-line span span').evaluateAll((all) => all.some((s) => getComputedStyle(s).color === 'rgb(255, 121, 198)')))
  await shot('themes-code')
})
await step('leaves the choice to the system', async () => {
  await w.settings('Look')
  await radio('System').click()
  await page.emulateMedia({ colorScheme: 'light' })
  await accent('#1d63c4')
  await page.emulateMedia({ colorScheme: 'dark' })
  await accent(DARK)
  // Then the switch only shows the other ones.
  await pick('Light')
  await radio('Light').waitFor()
  await accent(DARK)
  await close()
})
await w.close()
