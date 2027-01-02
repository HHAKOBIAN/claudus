// You: the person whose desk everyone comes to. How you look, what you do in the office, and your breaks.
// The office in 3D (world.js) does the same things as the flat one here.

/** What there is to choose from, each with its name. */
const WARDROBE = {
  style: [['short', 'Short'], ['long', 'Long'], ['bun', 'Bun'], ['curly', 'Curly'], ['cap', 'Cap'], ['scarf', 'Headscarf'], ['none', 'No hair']],
  skin: [['#f6d3b3', 'Very light'], ['#e8b48a', 'Light'], ['#c98d62', 'Medium'], ['#9a623f', 'Brown'], ['#6b432c', 'Dark'], ['#4a2e20', 'Very dark']],
  hair: [['#2b211d', 'Black'], ['#5b3a26', 'Dark brown'], ['#94602f', 'Brown'], ['#d9a94e', 'Blond'], ['#b5482a', 'Red'], ['#8d8f98', 'Gray'], ['#e6e7ec', 'White'], ['#4b7bec', 'Blue'], ['#e56ba6', 'Pink'], ['#3fa66b', 'Green']],
  shirt: [['blue', 'Blue'], ['cyan', 'Cyan'], ['green', 'Green'], ['yellow', 'Yellow'], ['orange', 'Orange'], ['red', 'Red'], ['magenta', 'Magenta'], ['violet', 'Violet'], ['#eceef3', 'White'], ['#2c2f38', 'Black']],
  trousers: [['#39435e', 'Navy'], ['#2b2c33', 'Black'], ['#7c8290', 'Gray'], ['#b79f7a', 'Beige'], ['#5c6b45', 'Olive'], ['#7a3540', 'Wine red']],
  drink: [['coffee', 'Coffee'], ['tea', 'Tea'], ['water', 'Water']]
}
const TITLES = { style: 'Hair', hair: 'Color of it', skin: 'Skin', shirt: 'Shirt', trousers: 'Trousers', drink: 'Drink' }
const CUPS = { coffee: '#7a4a2a', tea: '#c98a2e', water: '#8fccf2' }
/** The file can hold anything, so what is not in the wardrobe is the first thing in it. */
const dress = (v) => ({
  name: typeof v?.name === 'string' ? v.name.trim().slice(0, 24) : '',
  ...Object.fromEntries(Object.entries(WARDROBE).map(([k, all]) => [k, all.some(([x]) => x === v?.[k]) ? v[k] : all[0][0]])),
  glasses: !!v?.glasses, beard: !!v?.beard
})

/** Who you are, or null while your chair is empty. draft: while you choose. */
let me = null, draft = null
const shownMe = () => draft ?? me
const nameOfMe = () => me?.name || 'You'
/** The same as for everyone else who is drawn. */
const YOU = { id: 'you' }
function asPerson(look) { return { h: 4, shirt: look.shirt, skin: look.skin, hair: look.hair, style: look.style, trousers: look.trousers, glasses: look.glasses, beard: look.beard, drink: look.drink } }

// ---- What you do ----

/** coffee, sofa, tennis, desk, or what a break is for. */
let pause = { every: 0, since: 0, due: null, on: null, until: 0, ideas: [] }
const DOES = { desk: ['Back to work', 'desk'], coffee: ['Get a coffee', 'coffee'], sofa: ['Sit on the sofa', 'sofa'], tennis: ['Play table tennis', 'tennis'], cat: ['Pet the cat', 'cat'] }
const doesOf = (what) => (what === 'coffee' && me ? { coffee: 'Get a coffee', tea: 'Get a tea', water: 'Get some water' }[me.drink] : DOES[what][0])
function perform(what, seconds = 26) {
  if (!me) return
  const ok = how === '3d' ? world?.act(what, seconds) : flatAct(what, seconds)
  if (ok === 'nobody') claudus.toast('Everyone is busy. Someone will play once they are done.')
}
function breakIs(next) {
  const was = pause.on?.id
  pause = next
  if (me && was !== next.on?.id) { if (next.on) perform(next.on.does, Infinity); else if (was) perform('desk') }
  world?.due(!!next.due)
  if (!$('card').hidden) openCard()
  hello()
}

// ---- The flat office: a room of your own at the end ----

const FLAT = ['desk', 'coffee', 'sofa', 'tennis']
/** x: where you are. act: what you do, and with whom. Times are in ticks, eight for each second. */
const mine = { section: null, canvas: null, desks: null, view: null, cells: [], dots: 0, cols: 1, x: 0, to: 0, act: null, crew: [] }
function mineView() {
  if (mine.section) return mine.section
  mine.canvas = make('canvas')
  mine.cells = FLAT.map((what) => {
    const name = make('span', { className: 'name' }), says = make('span', { className: 'says' })
    return { what, name, says, view: make('div', { className: 'desk' }, make('button', { onclick: () => (what === 'desk' ? openCard() : perform(what)) }, name, says)) }
  })
  mine.desks = make('div', { className: 'desks' }, ...mine.cells.map((c) => c.view))
  mine.view = make('div', { className: 'room' }, mine.canvas, mine.desks)
  mine.title = make('h2')
  return (mine.section = make('section', { id: 'mine' }, mine.title, mine.view))
}
function mineLabel() {
  if (!mine.section || !me) return
  const now = mine.act?.what ?? 'desk'
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text }
  set(mine.title, nameOfMe() === 'You' ? 'Your corner' : `${nameOfMe()}'s corner`)
  const text = { desk: [nameOfMe(), pause.on ? pause.on.title : pause.due ? 'Time for a break' : now === 'desk' ? 'At your desk' : 'Away for a moment'], coffee: [me.drink[0].toUpperCase() + me.drink.slice(1), now === 'coffee' && mine.crew.length ? `With ${mine.crew.map((c) => c.name).join(' and ')}` : doesOf('coffee')], sofa: ['Sofa', doesOf('sofa')], tennis: ['Table tennis', now === 'tennis' ? `With ${mine.crew[0]?.name}` : 'Play with someone who is done'] }
  for (const c of mine.cells) { set(c.name, text[c.what][0]); set(c.says, text[c.what][1]); c.view.firstChild.title = text[c.what].join('\n') }
}
function mineSizes() {
  if (!mine.section || !me) return
  const width = mine.view.clientWidth
  if (!width) return
  mine.dots = Math.floor(width / DOT)
  mine.cols = Math.max(1, Math.min(FLAT.length, Math.floor(mine.dots / WIDE)))
  const high = SCENE + NAMES
  Object.assign(mine.canvas, { width: mine.dots, height: high })
  Object.assign(mine.canvas.style, { width: `${mine.dots * DOT}px`, height: `${high * DOT}px` })
  mine.view.style.height = `${high * DOT}px`
  Object.assign(mine.desks.style, { width: `${mine.dots * DOT}px`, gridTemplateColumns: `repeat(${mine.cols}, minmax(0, 1fr))`, gridAutoRows: `${high * DOT}px` })
  mine.cells.forEach((c, i) => { c.view.hidden = i >= mine.cols })
  if (!mine.act) mine.x = mine.to = cellAt('desk')
}
const cellAt = (what) => Math.round((Math.min(FLAT.indexOf(what), mine.cols - 1) + 0.5) * mine.dots / mine.cols)
/** Who has time. */
const idle = () => present().filter((a) => ['rest', 'sleep', 'answer'].includes(stateOf(a)))
const awayFromDesk = (id) => how === 'flat' && mine.crew.some((c) => c.id === id)
function flatAct(what, seconds) {
  if (!mine.dots) return
  if (what === 'desk') { mine.act = null; mine.crew.forEach((c) => (c.goes = true)); mine.to = cellAt('desk'); return mineLabel() }
  if (['sofa', 'tennis'].includes(what) && FLAT.indexOf(what) >= mine.cols) return
  const free = idle(), many = { coffee: 2, stretch: 3, squats: 3, tennis: 1, eat: 1 }[what] ?? 0
  if (what === 'tennis' && !free.length) return 'nobody'
  const mid = { coffee: cellAt('coffee'), sofa: cellAt('sofa') - 5, eat: cellAt('sofa') - 5, tennis: cellAt('tennis') - 17, rest: cellAt('desk') }[what] ?? Math.round(mine.dots / 2) - 8
  mine.act = { what, ends: tick + seconds * 8 }
  const crowd = free.slice(0, many).length
  mine.to = what === 'coffee' ? mid - crowd * 7 : mid
  const at = (i) => (what === 'tennis' ? mid + 34 : what === 'coffee' ? mid - crowd * 7 + (i + 1) * 14 : what === 'eat' ? mid + 11 : mid + (i % 2 ? -1 : 1) * 15 * (Math.floor(i / 2) + 1))
  mine.crew = free.slice(0, many).map((a, i) => ({ id: a.id, name: a.name, x: mine.crew.find((c) => c.id === a.id)?.x ?? mine.dots + 8 + i * 14, to: Math.min(mine.dots - 6, Math.max(6, at(i))) }))
  mineLabel()
}
/** Someone is done. They have a coffee, and you come along when nobody needs you. */
function flatCoffee(a) {
  if (!me || !mine.dots || calm.matches || (mine.act && mine.act.what !== 'coffee') || present().some((x) => ['needs', 'failed'].includes(stateOf(x)))) return
  if (!mine.act) return flatAct('coffee', 26)
  if (mine.crew.length < 2 && !mine.crew.some((c) => c.id === a.id)) { mine.crew.push({ id: a.id, name: a.name, x: mine.dots + 8, to: 0 }); const from = cellAt('coffee') - mine.crew.length * 7; mine.to = from; mine.crew.forEach((c, i) => { c.to = from + (i + 1) * 14 }) }
  mine.act.ends = Math.max(mine.act.ends, tick + 160)
}
function moveMine() {
  const step = (o) => { const d = o.to - o.x; o.walks = Math.abs(d) > 0.5 && !calm.matches; o.x = o.walks ? o.x + Math.sign(d) * Math.min(1.6, Math.abs(d)) : o.to }
  const needed = present().filter((a) => ['needs', 'failed'].includes(stateOf(a))).length
  // Someone needs you, and you are not on a break.
  if (mine.act && !pause.on && (tick > mine.act.ends || needed > (mine.needed ?? 0))) flatAct('desk')
  mine.needed = needed
  if (mine.act?.what === 'walk' && !mine.walks) mine.to = mine.x < mine.dots / 2 ? mine.dots - 12 : 12
  step(mine)
  for (const c of mine.crew) { if (!idle().some((a) => a.id === c.id)) c.goes = true; if (c.goes) c.to = mine.dots + 10; step(c) }
  const left = mine.crew.filter((c) => !c.goes || (c.walks && c.x < mine.dots + 8))
  if (left.length !== mine.crew.length) { mine.crew = left; mineLabel() }
}
/** Someone on their feet. y: how far they are down, for squats. */
function drawStanding(x, p, t, { walks, pose = 'stand', flip = false } = {}) {
  const of = looks(p), edge = C.edge, k = pose === 'squats' ? Math.round((1 - Math.cos(t / 3)) * 2.5) : 0, up = walks && t % 4 < 2 ? 1 : 0
  const y = 29 + k - up, body = k ? BODY.slice(0, 11 - k) : BODY
  const arms = [], side = flip ? -1 : 1
  const down = (x, s = 0) => arms.push([x, y + 2, 2, 5 + s, of.t], [x, y + 7 + s, 2, 2, of.s])
  const sway = Math.round(Math.sin(t / 5) * 2)
  if (pose === 'stretch') for (const a of [-7, 5]) arms.push([x + a + sway / 2, y - 7, 2, 10, of.t], [x + a + sway, y - 9, 2, 2, of.s])
  else if (pose === 'squats') for (const a of [-7, 5]) arms.push([x + a, y + 2, 3, 3, of.t], [x + a, y + 5, 3, 2, of.s])
  else if (pose === 'eyes') { down(x - 7); arms.push([x + 5, y - 3, 2, 6, of.t], [x + 3, y - 5, 3, 2, of.s]) }
  else if (pose === 'tennis') { const hit = (t + (flip ? 8 : 0)) % 16 < 4 ? 3 : 0; down(x - side * 7 + (flip ? -2 : 0)); arms.push([x + (flip ? -9 : 6), y + 2 - hit, 3, 3, of.t], [x + (flip ? -11 : 8), y - 1 - hit, 3, 4, C.red]) }
  else for (const a of [-7, 5]) down(x + a)
  for (const [x, y, w, h] of arms) { box(x - 1, y, w + 2, h, edge); box(x, y - 1, w, h + 2, edge) }
  stamp(body, x - 6, y, of, { edge })
  for (const arm of arms) box(...arm)
  const head = faceOf(p)
  stamp(head, x - 5, y - head.length + (BELOW[p.style] ?? 0), of, { edge })
  if (pose === 'coffee' && !walks) drawCup(x, y + 2 - (t % 48 < 8 ? 3 : 0), p, t)
}
function drawCup(x, y, p, t) { box(x - 3, y, 6, 5, C.edge); box(x - 2, y + 1, 4, 3, '#f2f3f6'); box(x - 2, y + 1, 4, 1, CUPS[p.drink ?? 'coffee']); if (p.drink !== 'water' && t % 48 >= 8) box(x - 1 + (Math.floor(t / 5) % 2), y - 2 - (Math.floor(t / 3) % 2), 1, 1, mix(C.wall, '#ffffff', 0.6)) }
/** On the sofa: the legs are hidden behind the knees. */
function drawSitting(x, p, t, eats) {
  const of = looks(p), edge = C.edge, y = 23
  for (const a of [-7, 5]) { box(x + a - 1, y + 2, 4, 7, edge); box(x + a, y + 2, 2, 5, of.t) }
  stamp(BODY.slice(0, 7), x - 6, y, of, { edge })
  box(x - 6, y + 7, 12, 5, edge); box(x - 5, y + 7, 10, 4, of.p); for (const a of [-5, 1]) { box(x + a - 1, y + 11, 6, 6, edge); box(x + a, y + 11, 4, 4, of.p); box(x + a, y + 15, 4, 2, of.k) }
  const head = faceOf(p)
  stamp(head, x - 5, y - head.length + (BELOW[p.style] ?? 0), of, { edge })
  if (!eats) return drawCup(x, y + 2 - (t % 48 < 8 ? 3 : 0), p, t)
  box(x - 5, y + 6, 10, 3, edge); box(x - 4, y + 7, 8, 1, '#f2f3f6'); box(x - 2, y + 5, 4, 2, '#e8a33d'); box(x - 1, y + 5, 1, 1, '#c2453a')
  if (t % 24 < 8) box(x - 1, y - 1, 2, 1, '#e8a33d')
}
function drawMine(t) {
  if (!me || !mine.dots || !mine.view.clientWidth) return
  moveMine()
  g = mine.canvas.getContext('2d')
  g.clearRect(0, 0, mine.canvas.width, mine.canvas.height)
  box(0, 0, mine.dots, WALL, C.wall); box(0, WALL - 1, mine.dots, 1, C.skirting); box(0, WALL, mine.dots, SCENE - WALL, C.floor)
  for (let y = WALL + 3; y < SCENE; y += 4) box(0, y, mine.dots, 1, C.plank)
  const does = mine.act?.what, here = !mine.walks && Math.abs(mine.x - cellAt('desk')) < 1 && (!does || does === 'rest')
  for (let i = 0; i < mine.cols; i++) {
    const cx = cellAt(FLAT[i])
    if (FLAT[i] === 'desk') {
      if (mine.dots / mine.cols >= 41) WALLS.picture(cx + 13, t, 3)
      if (here) drawDesk(cx, YOU, does === 'rest' ? 'sleep' : pause.due || t % 480 > 300 ? 'rest' : 'work', t)
      else { drawTable(cx); screen(cx - 11, 4, 22, 12, YOU, 'rest', t); drawChair(cx) }
      if (pause.due && here) bubble(cx - 19, 4, 'cup', C.needs, t)
    } else if (FLAT[i] === 'coffee') {
      WALLS.clock(cx + 7, t)
      box(cx - 17, 19, 20, 2, C.leg); box(cx - 17, 21, 20, 15, C.dark ? '#c9ced9' : '#f7f8fb'); box(cx - 8, 22, 1, 13, C.metal)
      box(cx - 15, 9, 8, 10, '#30333b'); box(cx - 13, 11, 2, 1, C.red); box(cx - 14, 15, 6, 3, '#1c1e24'); box(cx - 12, 16, 2, 2, '#f2f3f6')
      if (does === 'coffee' && t % 6 < 4) box(cx - 11, 13 - (Math.floor(t / 2) % 3), 1, 1, mix(C.wall, '#ffffff', 0.6))
      for (const [n, c] of [C.blue, C.green, C.orange].entries()) box(cx - 5 + n * 3, 17, 2, 2, c)
    } else if (FLAT[i] === 'sofa') drawEmpty(cx, 0, 1, t)
    else {
      WALLS.window(cx - 4, t)
      const top = mix(C.green, '#000000', 0.25)
      box(cx - 15, 28, 30, 3, top); box(cx - 15, 31, 30, 1, C.leg); box(cx, 24, 1, 5, '#f2f3f6'); box(cx - 13, 32, 2, 7, C.leg); box(cx + 11, 32, 2, 7, C.leg)
      if (does === 'tennis' && !mine.walks && mine.crew.every((c) => !c.walks)) { const p = (t % 16) / 8, q = p < 1 ? p : 2 - p; box(cx - 14 + q * 27, 25 - Math.abs(Math.sin(q * Math.PI * 1.4)) * 7, 2, 2, '#ffffff') }
    }
  }
  const pose = { stretch: 'stretch', squats: 'squats', eyes: 'eyes', tennis: 'tennis', coffee: 'coffee' }[does] ?? 'stand'
  const sits = ['sofa', 'eat'].includes(does)
  const on = (x, p, o, flip) => (o.walks ? drawStanding(Math.round(x), p, t, { walks: true }) : sits && mine.cols > 2 ? drawSitting(Math.round(x), p, t, does === 'eat') : drawStanding(Math.round(x), p, t, { pose: sits ? 'coffee' : pose, flip }))
  for (const c of mine.crew) on(c.x, person(c.id), c, true)
  if (!here) on(mine.x, person('you'), mine)
  // A few words in between.
  const talk = does === 'coffee' && !mine.walks && mine.crew.length && mine.crew.every((c) => !c.walks) ? [mine, ...mine.crew][Math.floor(t / 20) % (mine.crew.length + 1)] : null
  if (talk) bubble(Math.round(talk.x) - 12, 4, 'dots', C.blue, t)
}

// ---- The card: what you can do ----

function openCard() {
  if (!me) return openMaker()
  const button = (text, run, className = '') => make('button', { textContent: text, className, onclick: () => { run(); if (className !== 'stay') closeCard() } })
  const can = how === '3d' ? world?.can() ?? [] : FLAT.slice(0, mine.cols)
  const idea = pause.on ?? pause.due
  const remind = make('select', { onchange: (e) => claudus.remindBreaks(+e.target.value).catch((x) => claudus.toast(x.message)) }, ...[0, 25, 45, 50, 60, 90].map((m) => make('option', { value: m, textContent: m ? `After ${m} minutes` : 'Never', selected: m === pause.every })))
  const close = make('button', { textContent: '✕', className: 'x', title: 'Close', onclick: closeCard })
  close.setAttribute('aria-label', 'Close')
  $('card').replaceChildren(close, make('h2', { textContent: nameOfMe() }),
    ...(idea ? [make('p', {}, make('strong', { textContent: `${idea.title}. ` }), idea.text)] : []),
    make('div', { className: 'acts' },
      pause.on ? button('I\'m back', () => claudus.endBreak(), 'primary') : button(pause.due ? `Take ${pause.due.minutes} minutes` : 'Take a break', () => claudus.takeBreak(), 'primary'),
      ...['coffee', 'sofa', 'tennis'].filter((x) => can.includes(x)).map((x) => button(doesOf(x), () => perform(x))),
      button('Change how you look', openMaker)),
    make('label', { className: 'line' }, 'Remind me of breaks', remind))
  $('card').hidden = false
}
function closeCard() { $('card').hidden = true }

// ---- Your character ----

function openMaker() {
  closeCard()
  draft = dress(me ?? { skin: SKIN[1], hair: HAIR[1], shirt: 'blue' })
  const first = !me
  const name = make('input', { value: draft.name, placeholder: 'You', maxLength: 24, oninput: () => { draft.name = name.value } })
  name.setAttribute('aria-label', 'Name')
  const groups = []
  const row = (key) => {
    const buttons = WARDROBE[key].map(([value, title]) => {
      const b = make('button', { title, onclick: () => { draft[key] = value; paint() } })
      b.setAttribute('aria-label', title)
      if (key === 'drink') b.textContent = title
      else if (key === 'style') { b.className = 'pic'; b.append(make('canvas', { width: 12, height: 13 })) } else b.className = 'dot'
      return b
    })
    const all = make('div', { className: 'row' }, ...buttons)
    all.setAttribute('role', 'group')
    all.setAttribute('aria-label', TITLES[key])
    groups.push(() => buttons.forEach((b, i) => {
      const [value] = WARDROBE[key][i]
      b.setAttribute('aria-pressed', draft[key] === value)
      if (b.className === 'dot') b.style.setProperty('--c', C[value] ?? value)
      if (b.className !== 'pic') return
      const p = asPerson({ ...draft, style: value, glasses: false, beard: false })
      g = b.firstChild.getContext('2d')
      g.clearRect(0, 0, 12, 13)
      stamp(faceOf(p), 1, 12 - FACES[value].length, looks(p))
    }))
    return make('div', { className: 'part' }, make('span', { textContent: TITLES[key] }), all)
  }
  const toggle = (key, title) => { const b = make('button', { textContent: title, onclick: () => { draft[key] = !draft[key]; paint() } }); groups.push(() => b.setAttribute('aria-pressed', draft[key])); return b }
  const extras = make('div', { className: 'part' }, make('span', { textContent: 'With' }), make('div', { className: 'row' }, toggle('glasses', 'Glasses'), toggle('beard', 'Beard')))
  const remind = make('input', { type: 'checkbox', checked: true })
  const paint = () => {
    groups.forEach((fn) => fn())
    people.set('you', asPerson(draft))
    world?.you()
    g = $('preview').getContext('2d')
    g.clearRect(0, 0, 24, 30)
    g.save(); g.translate(0, -12)
    drawStanding(12, person('you'), 9, { pose: 'coffee' })
    g.restore()
  }
  const any = (all) => all[Math.floor(Math.random() * all.length)][0]
  const surprise = () => { for (const k of Object.keys(WARDROBE)) if (k !== 'drink') draft[k] = any(WARDROBE[k]); draft.glasses = Math.random() < 0.35; draft.beard = Math.random() < 0.25; paint() }
  const save = () => {
    me = dress(draft)
    draft = null
    closeMaker()
    keep({ you: me, asked: true })
    if (first && remind.checked && !pause.every) claudus.remindBreaks(50).catch(() => {})
    refreshMe()
    if (how === 'flat') mine.section?.scrollIntoView({ block: 'end', behavior: calm.matches ? 'auto' : 'smooth' })
  }
  $('maker').replaceChildren(
    make('div', { className: 'who' }, make('canvas', { id: 'preview', width: 24, height: 30 }), make('div', {}, name, make('button', { textContent: 'Surprise me', onclick: surprise }))),
    make('div', { className: 'parts' }, ...['style', 'hair', 'skin', 'shirt', 'trousers', 'drink'].map(row), extras),
    make('div', { className: 'foot' },
      ...(first && !pause.every ? [make('label', { title: 'You can change this later: click yourself' }, remind, 'Remind me to take a break after 50 minutes')] : []),
      make('span', { className: 'gap' }), make('button', { textContent: 'Cancel', onclick: () => { draft = null; closeMaker(); refreshMe() } }), make('button', { textContent: first ? 'Take a seat' : 'Save', className: 'primary', onclick: save })))
  $('maker').hidden = false
  document.body.classList.add('making')
  hello()
  world?.meet(true)
  paint()
  name.focus({ preventScroll: true })
}
function closeMaker() {
  $('maker').hidden = true
  document.body.classList.remove('making')
  world?.meet(false)
}
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  if (!$('card').hidden) closeCard()
  else if (draft) { draft = null; closeMaker(); refreshMe() }
})
/** You look different, or are there for the first time. */
function refreshMe() {
  if (me) people.set('you', asPerson(me)); else people.delete('you')
  world?.you()
  build.key = ''
  build()
  hello()
}
/** The question about the empty chair, once. */
function hello() {
  $('ask').hidden = !kept || !!me || !!kept.asked || !!draft
  $('me').hidden = !kept
  const text = me ? nameOfMe() : 'You'
  if ($('me').textContent !== text) $('me').textContent = text
  $('me').title = me ? 'What you can do here' : 'Create your character'
  mineLabel()
}
