// The setup guide on a new computer: without Claude Code, without a sign-in, and without anything chosen yet.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { open } from './world.mjs'

const windows = process.platform === 'win32'
const standIn = resolve(process.env.FAKE_CLAUDE ?? 'test/fake-claude.mjs')
const w = await open('setup', {
  signedIn: false, settings: null, sessions: false,
  env: (at) => {
    mkdirSync(at('bin'))
    // What a claude.ai account brings along.
    mkdirSync(at('state/skills/synced/org-1_me/pdf'), { recursive: true })
    writeFileSync(at('state/skills/synced/org-1_me/pdf/SKILL.md'), '---\nname: pdf\n---\n')
    writeFileSync(at('state/.claude.json'), JSON.stringify({ oauthAccount: { organizationUuid: 'org-1', accountUuid: 'me' } }))
    const [to, net, odd] = [at(windows ? 'bin/claude.exe' : 'bin/claude'), at('online'), at('elsewhere')]
    return {
      CLAUDUS_CLAUDE: to,
      // In place of Anthropic's installer, which needs the internet. This one needs a file.
      CLAUDUS_INSTALL: windows
        ? `if (Test-Path '${odd}') { echo 'Installed elsewhere' } elseif (Test-Path '${net}') { Copy-Item '${standIn}' '${to}'; echo 'Installed' } else { echo 'Could not reach the server'; exit 1 }`
        : `if [ -e '${odd}' ]; then echo Installed elsewhere; elif [ -e '${net}' ]; then ln -s '${standIn}' '${to}'; echo Installed; else echo 'Could not reach the server'; exit 1; fi`
    }
  }
})
const { app, page, step, until, menu, shot, profile, repo, dispatched, log } = w
const guide = page.getByRole('dialog', { name: 'Set up Claudus' })
const next = guide.getByRole('button', { name: 'Next', exact: true })
const saved = () => (existsSync(join(profile, 'settings.json')) ? JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8')) : {})
const heading = (name) => guide.getByRole('heading', { name }).waitFor()

await step('welcomes a new install, and says that Claude Code is missing', async () => {
  await heading('Welcome to Claudus')
  await guide.getByText('It is not on this computer yet. Anthropic makes it').waitFor()
  await guide.getByText(windows ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash').waitFor()
  await guide.getByText('Comes after Claude Code.').waitFor()
  await shot('setup-missing')
  await guide.getByRole('button', { name: 'Tools and skills' }).click()
  await guide.getByText('These need Claude Code.').waitFor()
  assert.ok(await guide.getByRole('button', { name: 'Add Playwright' }).isDisabled())
  await guide.getByRole('button', { name: 'Install it first' }).click()
})
await step('installs Claude Code, and says so when that fails', async () => {
  await guide.getByRole('button', { name: 'Install it' }).click()
  await guide.getByText('The installer stopped. The reason is below.').waitFor()
  await guide.locator('.xterm-rows').getByText('Could not reach the server').waitFor()
  await shot('setup-failed')
  writeFileSync(w.at('elsewhere'), '')
  await guide.getByRole('button', { name: 'Install it' }).click()
  await guide.getByText('The installer finished, but Claude Code was not found.').waitFor()
  rmSync(w.at('elsewhere'))
  writeFileSync(w.at('online'), '')
  await guide.getByRole('button', { name: 'Install it' }).click()
  await guide.getByText('Version 2.1.358 is on this computer.').waitFor()
  await until('the installer is gone', async () => (await guide.locator('.term').count()) === 0)
})
await step('signs in with Claude Code itself', async () => {
  await guide.getByRole('button', { name: 'Do this later' }).waitFor()
  await guide.getByRole('button', { name: 'Sign in with Claude' }).click()
  await guide.locator('.xterm-rows').getByText('Opening your browser to sign in').waitFor()
  await guide.getByText('Signed in as grace@example.com, Pro.').waitFor()
  await until('the sign-in is gone', async () => (await guide.locator('.term').count()) === 0)
  await shot('setup-claude')
  await next.click()
})
await step('sets the look, where files open and how chats work', async () => {
  await heading('How should it look?')
  await guide.getByRole('button', { name: 'Light', exact: true }).click()
  await until('light', () => page.evaluate(() => document.documentElement.style.colorScheme === 'light'))
  await shot('setup-look')
  await guide.getByRole('button', { name: 'Dark', exact: true }).click()
  await next.click()
  await heading('Where should files open?')
  assert.equal(await guide.getByRole('radio', { name: /^Tab/ }).getAttribute('aria-checked'), 'true')
  await shot('setup-files')
  await guide.getByRole('radio', { name: /^Large/ }).click()
  // Every computer that runs this test has other browsers, so the answer is given here.
  await app.evaluate(({ ipcMain, shell }) => {
    globalThis.opened = []
    shell.openExternal = async (url) => void globalThis.opened.push(url)
    ipcMain.removeHandler('app:browsers')
    ipcMain.handle('app:browsers', () => [{ id: 'chrome', name: 'Google Chrome', usual: true, claude: false }, { id: 'brave', name: 'Brave', usual: false, claude: true }, { id: 'firefox', name: 'Firefox', usual: false }])
  })
  await next.click()
  await heading('Which browser should links open in?')
  await guide.getByText('Now that is Google Chrome.').waitFor()
  assert.equal(await guide.getByRole('radio', { name: /^The usual one/ }).getAttribute('aria-checked'), 'true')
  assert.deepEqual(await guide.getByRole('radio').filter({ hasText: 'Claude extension' }).allInnerTexts().then((all) => all.map((t) => t.split('\n')[0])), ['Brave'])
  await guide.getByRole('button', { name: 'Get it for Google Chrome' }).click()
  await guide.getByRole('radio', { name: /^Brave/ }).click()
  await shot('setup-browser')
  await until('no offer for a browser that has it', async () => (await guide.getByRole('button', { name: /^Get it for/ }).count()) === 0)
  await next.click()
  await heading('How do you want to work with Claude?')
  await guide.getByRole('radio', { name: /^Everything/ }).click()
  await guide.getByRole('radio', { name: /^Accept edits/ }).click()
  await guide.getByRole('switch', { name: /^Notify me/ }).click()
  await shot('setup-chats')
  await until('saved', () => { const s = saved(); return s.files === 'over' && s.browser === 'brave' && s.detail === 'all' && s.permissionMode === 'acceptEdits' && s.notify === false && s.guided === false })
  await next.click()
})
await step('asks about videos, and which languages are spoken in them', async () => {
  await heading('Will you show Claude videos?')
  assert.equal(await guide.getByRole('radio', { name: /^Not now/ }).getAttribute('aria-checked'), 'true')
  await shot('setup-videos')
  const yes = guide.getByRole('radio', { name: /^Yes, with what is said/ })
  // A copy without the program says so. The part "speech" tests the rest.
  if (await yes.isDisabled()) await guide.getByText('This copy of Claudus was built without').waitFor()
  else {
    await yes.click()
    await guide.getByText('Which languages are spoken in your videos?').waitFor()
    await guide.getByLabel('Add a language').selectOption('Armenian')
    await guide.getByText('It has to be downloaded once').waitFor()
    await guide.getByRole('button', { name: 'Remove Armenian' }).waitFor()
    await shot('setup-speech')
    await until('saved', () => saved().speech === 'on' && saved().languages.includes('hy'))
    // The bottom bar says that it is missing, and how far it is while the guide goes on.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('speech:get')
      ipcMain.handle('speech:get', (e, id) => { globalThis.asked = id; e.sender.send('speech', { able: true, quick: true, there: [], loading: { id, share: 0.42 }, error: '' }) })
    })
    await guide.getByText('The language model is not here yet.').waitFor()
    await guide.getByRole('button', { name: 'Download 1.1 GB' }).click()
    await next.click()
    await heading('Give Claude more to work with')
    await guide.getByText('Getting the language model, 42%').waitFor()
    assert.equal(await app.evaluate(() => globalThis.asked), 'large')
    return
  }
  await next.click()
})
await step('adds a skill', async () => {
  await heading('Give Claude more to work with')
  await guide.getByRole('button', { name: 'Add Frontend design' }).click()
  await guide.getByText('Added').waitFor()
  const pdf = guide.getByRole('listitem').filter({ hasText: 'PDF files' })
  await pdf.getByText('You have this').waitFor()
  await pdf.getByText('From your claude.ai account.').waitFor()
  assert.equal(await pdf.getByRole('button', { name: 'Add PDF files' }).count(), 0)
  assert.ok(log().some((l) => l.plugin?.join(' ') === 'install frontend-design@claudus --json'))
  await shot('setup-tools')
  await next.click()
})
await step('opens the project, and asks before it starts the check', async () => {
  await heading('Open your project')
  const check = guide.getByRole('button', { name: 'Check my setup' })
  assert.ok(await check.isDisabled())
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, repo)
  await guide.getByRole('button', { name: 'Open folder' }).click()
  await guide.getByText('shop-api', { exact: true }).waitFor()
  await shot('setup-start')
  assert.deepEqual(dispatched(), [])
  await check.click()
  await guide.waitFor({ state: 'detached' })
  await until('started', () => dispatched().length === 1)
  const args = dispatched()[0]
  assert.equal(args.at(-1), '/doctor')
  assert.ok(args.includes('--name=Setup check'))
  await page.locator('.agents').getByText('Setup check', { exact: true }).waitFor()
  assert.equal(saved().guided, true)
})
await step('does not come back by itself, and opens again when asked', async () => {
  await page.reload()
  await page.locator('.agents').getByText('Setup check', { exact: true }).waitFor()
  assert.equal(await guide.count(), 0)
  await menu('setup')
  await guide.getByText('Signed in as grace@example.com, Pro.').waitFor()
  // Something else can't take its place while it is open.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('menu', 'settings'))
  await page.waitForTimeout(200)
  assert.ok(await guide.isVisible())
  await page.keyboard.press('Escape')
  // It is out of sight a moment before Claudus knows that it was closed, and keeps that. The next step changes it back.
  await until('closed', async () => (await page.locator('dialog').count()) === 0)
})
await step('can be skipped, but not by accident', async () => {
  await page.evaluate(() => window.api.setSettings({ guided: false }))
  await page.reload()
  await heading('Welcome to Claudus')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  assert.ok(await guide.isVisible())
  await guide.getByRole('button', { name: 'Skip setup' }).click()
  await guide.waitFor({ state: 'detached' })
  await until('saved', () => saved().guided === true)
})
await w.close()
