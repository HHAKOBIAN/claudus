import { MANIFEST, type StarterKind } from '../shared/extensions'

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <script src="/flottille.js"></script>
    <link rel="stylesheet" href="/flottille.css" />
  </head>
  <body>
    <h2>Agents</h2>
    <ul id="list"></ul>
    <p><small>Edit panel.html and save: this panel updates by itself. README.md explains everything a panel can do.</small></p>

    <script>
      const list = document.getElementById('list')
      flottille.on('agents', (agents) => {
        list.replaceChildren(...agents.map((a) => {
          const li = document.createElement('li')
          li.textContent = a.name + ' (' + a.group + ')'
          return li
        }))
      })
    </script>
  </body>
</html>
`

/** The files of a new extension. Each kind works as it is, so there is something to change. */
export function starter(id: string, name: string, kind: StarterKind): Record<string, string> {
  const base = { id, name, version: '0.1.0', description: 'Describe what it does in one sentence.', author: '' }
  const json = (more: object): string => JSON.stringify({ ...base, ...more }, null, 2) + '\n'
  switch (kind) {
    case 'panel':
      return {
        [MANIFEST]: json({ permissions: ['agents'], panels: [{ title: name.slice(0, 24), page: 'panel.html' }] }),
        'panel.html': page
      }
    case 'commands':
      return {
        [MANIFEST]: json({
          commands: [
            { title: 'Explain the open file', about: 'Asks about the file in the editor', text: 'Explain what @{file} does, in simple words.', run: 'here' }
          ],
          templates: [
            { title: 'Fix a bug', about: 'Reproduce it first, then fix it', prompt: 'Fix this bug. First write a test that fails because of it.\n\nThe bug: ' }
          ]
        })
      }
    case 'theme':
      return {
        [MANIFEST]: json({
          themes: [{ name, type: 'dark', colors: { window: '#0b1016', panel: '#121a23', raised: '#1a2530', selected: '#1f3a4d', accent: '#4fc3c7' } }]
        })
      }
  }
}
