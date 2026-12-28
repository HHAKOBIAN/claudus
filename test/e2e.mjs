// Runs the built app against a stand-in for Claude Code and a real git repository.
// Each part has its own app, folder and settings, so they run at the same time.
// One part: npm run e2e -- files
import { spawn } from 'node:child_process'

const PARTS = ['conversation', 'chats', 'files', 'git', 'agents', 'extensions']
const chosen = process.argv.slice(2).length ? process.argv.slice(2) : PARTS
const LIMIT = 90000 * Number(process.env.E2E_PATIENCE ?? 1)

const run = (part) => new Promise((done) => {
  const child = spawn(process.execPath, [`test/e2e/${part}.mjs`], { stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
  let out = ''
  child.stdout.on('data', (d) => (out += d))
  child.stderr.on('data', (d) => (out += d))
  // Ends the app too, which is a child of the test.
  const timer = setTimeout(() => {
    out += `Stopped: this part took longer than ${LIMIT / 1000} seconds.\n`
    try { process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGKILL') } catch { /* Already gone. */ }
  }, LIMIT)
  child.on('close', (code) => {
    clearTimeout(timer)
    console.log(`\n${part}\n${out.trimEnd()}`)
    done(code === 0)
  })
})
const results = await Promise.all(chosen.map(run))
if (results.includes(false)) {
  console.error(`\nFailed: ${chosen.filter((_, i) => !results[i]).join(', ')}`)
  process.exit(1)
}
console.log('\nAll parts passed.')
