// node-pty's prebuilt macOS helper can lose its executable bit when npm unpacks it.
import { chmodSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
for (const arch of ['darwin-arm64', 'darwin-x64']) {
  const helper = new URL(`../node_modules/node-pty/prebuilds/${arch}/spawn-helper`, import.meta.url)
  if (existsSync(helper)) chmodSync(helper, 0o755)
}

// Electron no longer downloads its own app during install, and electron-vite expects it to be there.
import { execFileSync } from 'node:child_process'
const installer = new URL('../node_modules/electron/install.js', import.meta.url)
if (existsSync(installer)) execFileSync(process.execPath, [fileURLToPath(installer)], { stdio: 'inherit' })
