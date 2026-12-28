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
// It is a big download, so a dropped connection gets two more tries.
for (let left = 2; existsSync(installer); left--) {
  try {
    execFileSync(process.execPath, [fileURLToPath(installer)], { stdio: 'inherit' })
    break
  } catch (e) {
    if (!left) throw e
    console.error('Downloading Electron failed. Trying again.')
  }
}
