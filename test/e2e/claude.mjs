// The setup guide with Anthropic's own installer. It puts Claude Code on this computer, so it is only for build machines.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { open } from './world.mjs'

if (!process.env.CI) throw new Error('This installs Claude Code for real. It only runs on a build machine.')
const w = await open('claude', { signedIn: false, settings: null, sessions: false, env: () => ({ CLAUDUS_CLAUDE: '' }) })
const { page, step, shot } = w
const guide = page.getByRole('dialog', { name: 'Set up Claudus' })

await step('installs Claude Code with the installer by Anthropic', async () => {
  await guide.getByText('It is not on this computer yet. Anthropic makes it').waitFor()
  await guide.getByRole('button', { name: 'Install it' }).click()
  await guide.getByText(/^Version \d+\.\d+\.\d+ is on this computer/).waitFor({ timeout: 240000 })
  await shot('claude-installed')
  const at = join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')
  const version = execFileSync(at, ['--version'], { encoding: 'utf8' })
  assert.match(await guide.getByText(/is on this computer/).innerText(), new RegExp(version.split(' ')[0].replaceAll('.', '\\.')))
})
await step('starts its sign-in', async () => {
  await guide.getByRole('button', { name: 'Sign in with Claude' }).click()
  await guide.locator('.xterm-rows').getByText(/browser|https:\/\//i).first().waitFor({ timeout: 30000 })
  await shot('claude-sign-in')
  await guide.getByRole('button', { name: 'Skip setup' }).click()
  await guide.waitFor({ state: 'detached' })
})
await w.close()
