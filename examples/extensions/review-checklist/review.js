const $ = (id) => document.getElementById(id)
// What was reviewed, per folder: { "/path/to/project": { "src/a.ts": "12/3" } }
let seen = {}
// From the settings page of this extension.
let question = QUESTION
let skip = []
let now = { folder: null, files: [] }

// A file counts as reviewed until its number of added or removed lines changes.
const stamp = (f) => `${f.status}${f.added}/${f.removed}`
const isDone = (f) => seen[now.folder]?.[f.path] === stamp(f)

function draw() {
  const files = now.files.filter((f) => !skip.some((s) => leftOut(f.path, s)))
  const left = files.filter((f) => !isDone(f))
  $('count').textContent = !files.length ? 'No changes to review.' : left.length ? `${files.length - left.length} of ${files.length} files reviewed` : 'All files reviewed.'
  $('bar').hidden = !files.length
  $('bar').max = files.length || 1
  $('bar').value = files.length - left.length
  $('ask').hidden = !left.length
  $('files').replaceChildren(...files.map((f) => {
    const li = document.createElement('li')
    li.className = isDone(f) ? 'done' : ''
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = isDone(f)
    box.ariaLabel = `Reviewed ${f.path}`
    box.onchange = () => {
      const folder = (seen[now.folder] ??= {})
      if (box.checked) folder[f.path] = stamp(f)
      else delete folder[f.path]
      claudus.save({ seen, question, skip })
      draw()
    }
    const name = document.createElement('button')
    name.textContent = f.path
    name.title = f.path
    name.onclick = () => claudus.openFile(f.path, { diff: true })
    li.append(box, name)
    return li
  }))
}

$('ask').onclick = () => {
  const left = now.files.filter((f) => !isDone(f) && !skip.some((s) => leftOut(f.path, s))).map((f) => `@${f.path}`)
  claudus.type(question.replaceAll('{files}', left.join(', ')))
}

// Runs now, and again each time the settings page keeps something.
claudus.on('saved', (value) => { ({ seen, question, skip } = read(value)); draw() })
  .then(() => claudus.on('changes', (changes) => { now = changes; draw() }))
