// A project with the real ESLint and Prettier, as this repository has them.
import { symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { keys } from './world.mjs'

export const CART = `// Adds up a cart.
export function total(items) {
  let sum = 0
  var count = 0
  for (const item of items) {
    if (item.count == 0) { continue }
    sum += item.price * item.count;  count += item.count
  }
  const label = "Total: " + sum
  return { sum, count }
}
`

export function linted(w) {
  const { page, at, repo, tree, until } = w
  const ran = at('eslint-ran')
  symlinkSync(resolve('node_modules'), join(repo, 'node_modules'), 'junction')
  for (const dir of [repo, tree]) {
    // Settings are code: this file is there once they ran.
    writeFileSync(join(dir, 'eslint.config.mjs'), `import { writeFileSync } from 'node:fs'
writeFileSync(${JSON.stringify(ran)}, '')
export default [{ files: ['**/*.js'], rules: { 'no-unused-vars': 'warn', 'prefer-const': 'error', eqeqeq: 'error', 'no-var': 'error' } }]
`)
    writeFileSync(join(dir, '.prettierrc'), '{ "semi": false, "singleQuote": true }\n')
    writeFileSync(join(dir, 'package.json'), '{ "name": "shop-api", "devDependencies": { "eslint": "*", "prettier": "*" } }\n')
  }
  const cart = join(tree, 'src/cart.js')
  writeFileSync(cart, CART)
  /** The text of the file, without what is said behind a line. The editor does not keep them in order in the page. */
  const lines = () => page.locator('.editor .monaco-editor:visible .view-line').evaluateAll((all) =>
    all.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((l) => {
      const own = l.cloneNode(true)
      for (const x of own.querySelectorAll('.beside')) x.remove()
      return own.textContent.replaceAll('\u00a0', ' ')
    }))
  return {
    ran, cart, lines,
    /** The menu with what is wrong, in the bar above the file. */
    count: page.locator('.editor').getByRole('button', { name: /problems?$/ }),
    besides: page.locator('.editor .beside').filter({ visible: true }),
    check: page.locator('.check'),
    question: page.getByRole('group', { name: 'Tools of this project' }),
    change: (name) => page.locator('.change', { hasText: name }),
    tab: (name) => page.locator('.strip').filter({ visible: true }).getByRole('button', { name, exact: true }),
    toast: (text) => page.locator('.toast', { hasText: text }).waitFor(),
    composer: page.locator('.composer textarea').filter({ visible: true }),
    /** Undo goes word by word. */
    takeBack: (first) => until('taken back', async () => {
      if ((await lines())[0].startsWith(first)) return true
      await page.keyboard.press(keys.undo)
    })
  }
}
