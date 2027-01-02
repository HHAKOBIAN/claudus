const DOT = 3
/** In dots: the scene of one desk, the names under it, and the least width of a desk. */
const SCENE = 41, NAMES = 13, WIDE = 40
const WALL = 28
const SKIN = ['#f6d3b3', '#e8b48a', '#c98d62', '#9a623f', '#6b432c']
const HAIR = ['#2b211d', '#5b3a26', '#94602f', '#d9a94e', '#b5482a', '#8d8f98']
const SHIRTS = ['blue', 'magenta', 'green', 'orange', 'violet', 'cyan', 'yellow', 'red']
const NAP = 10 * 60 * 1000

const $ = (id) => document.getElementById(id)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e }

// ---- Colors, from the theme ----

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const mix = (a, b, part) => { const y = rgb(b); return `#${rgb(a).map((v, i) => Math.round(v + (y[i] - v) * part).toString(16).padStart(2, '0')).join('')}` }
let C = {}
function colors() {
  const css = getComputedStyle(document.documentElement)
  C = Object.fromEntries(['window', 'panel', 'raised', 'line', 'text', 'strong', 'dim', 'faint', 'accent', 'needs', ...SHIRTS].map((k) => [k, css.getPropertyValue(`--${k}`).trim() || '#888888']))
  const dark = document.documentElement.style.colorScheme !== 'light'
  // The colors of a light theme are made for white, and here they are on shirts and dark screens.
  if (!dark) for (const k of SHIRTS) C[k] = mix(C[k], '#ffffff', 0.32)
  Object.assign(C, {
    dark,
    wall: mix(mix(C.panel, C.accent, dark ? 0.13 : 0.1), C.strong, 0.03), skirting: mix(C.panel, C.accent, dark ? 0.3 : 0.28),
    floor: mix(C.panel, '#a8703f', dark ? 0.3 : 0.38), plank: mix(C.panel, '#8a5a30', dark ? 0.42 : 0.52),
    desk: mix('#b98552', C.panel, dark ? 0.25 : 0.1), leg: mix('#7d5532', C.panel, dark ? 0.3 : 0.1),
    metal: mix(C.dim, C.panel, 0.35), chair: mix(C.accent, dark ? '#000000' : C.panel, 0.45), edge: mix(C.window, '#000000', dark ? 0.55 : 0.72),
    screen: '#12141a', bright: '#cfd4de', gray: '#878d9b', light: dark ? C.accent : mix(C.accent, '#ffffff', 0.35),
    // In 3D the light makes the shades.
    wall3: dark ? mix('#565c6b', C.accent, 0.1) : mix('#eef0f5', C.accent, 0.06), skirt3: dark ? '#3a3f4b' : '#c3cad8', carpet: dark ? '#5d626e' : '#d6dbe5', edge3: dark ? '#2c2f38' : '#b9bfcc'
  })
}

// ---- Drawing ----

let g
const box = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(Math.round(x), Math.round(y), w, h) }
/** edge: the color of a line around it, so that it stands out from what is behind. */
function stamp(rows, x, y, of, { edge = '', flip = false } = {}) {
  x = Math.round(x); y = Math.round(y)
  const dots = rows.flatMap((row, dy) => [...row].flatMap((c, dx) => (c === '.' ? [] : [[x + (flip ? row.length - 1 - dx : dx), y + dy, of[c]]])))
  if (edge) { g.fillStyle = edge; for (const [a, b] of dots) { g.fillRect(a - 1, b, 3, 1); g.fillRect(a, b - 1, 1, 3) } }
  for (const [a, b, color] of dots) { g.fillStyle = color; g.fillRect(a, b, 1, 1) }
}
/** The same number for the same text, every time. */
const hash = (text) => { let n = 7; for (const c of text) n = (n * 31 + c.codePointAt(0)) >>> 0; return (n ^ (n >>> 13)) * 2654435761 % 4294967296 >>> 0 }
const some = (seed, n) => ((Math.imul(seed ^ (n * 374761393), 1274126177) >>> 0) >>> 7)

const people = new Map()
/** Everyone looks the same each time, and next to each other they differ. */
function person(id) {
  let p = people.get(id)
  if (!p) {
    const h = hash(id)
    let shirt = h % SHIRTS.length
    const taken = [...people.values()].slice(-SHIRTS.length + 1).map((o) => o.shirt)
    while (taken.includes(shirt)) shirt = (shirt + 1) % SHIRTS.length
    people.set(id, (p = { h, shirt, skin: SKIN[(h >>> 4) % SKIN.length], hair: HAIR[(h >>> 8) % HAIR.length], style: STYLES[(h >>> 12) % STYLES.length] }))
  }
  return p
}
function looks(p, shut) {
  const shirt = C[SHIRTS[p.shirt]] ?? C[p.shirt] ?? p.shirt
  return { g: '#7d8596', b: mix(p.hair, '#000000', 0.12), h: p.hair, s: p.skin, e: shut ? mix(p.skin, '#000000', 0.35) : '#1c1a1f', m: mix(p.skin, '#7a1f1f', 0.5), t: shirt, p: mix(p.trousers ?? '#39435e', C.panel, 0.15), k: '#23232b', c: mix(shirt, '#000000', 0.25) }
}

function sky(x, y, w, h, t) {
  const now = new Date(), hour = now.getHours() + now.getMinutes() / 60
  const night = hour < 6.5 || hour >= 20, low = !night && (hour < 8 || hour >= 17.5)
  box(x - 1, y - 1, w + 2, h + 2, C.metal)
  box(x, y, w, h, night ? '#141d3d' : low ? '#f0a27a' : '#8fccf2')
  const party = (now.getMonth() === 11 && now.getDate() === 31 && hour >= 18) || (now.getMonth() === 0 && now.getDate() === 1 && hour < 3)
  if (party) {
    const n = Math.floor(t / 12), age = t % 12, cx = x + 1 + (some(n, 3) % (w - 2)), cy = y + 2 + (some(n, 5) % 3), r = Math.min(3, age / 2)
    if (age < 8) for (let i = 0; i < 8; i++) { const a = x + Math.round(cx - x + Math.cos(i * 0.785) * r), b = Math.round(cy + Math.sin(i * 0.785) * r); if (a >= x && a < x + w && b >= y && b < y + h) box(a, b, 1, 1, C[SHIRTS[n % SHIRTS.length]]) }
  } else if (night) { box(x + w - 3, y + 1, 2, 2, '#f4eec8'); box(x + 1, y + 3, 1, 1, '#cdd6f5'); box(x + 3, y + h - 4, 1, 1, '#cdd6f5') } else {
    if (!low) box(x + 1, y + 1, 2, 2, '#ffe28a')
    const cloud = (Math.floor(t / 14) % (w + 8)) - 4
    for (let i = 0; i < 4; i++) if (cloud + i >= 0 && cloud + i < w) box(x + cloud + i, y + 4 + (i % 3 ? 0 : 1), 1, i % 3 ? 2 : 1, low ? '#fbd3bd' : '#ffffff')
  }
  box(x + Math.floor(w / 2), y, 1, h, C.metal)
  box(x, y + Math.floor(h / 2), w, 1, C.metal)
}
const WALLS = {
  window: (x, t) => sky(x, 6, 7, 11, t),
  clock: (x) => {
    const now = new Date(), at = (part, long, color) => { for (let i = 0; i <= long; i++) box(x + 3 + Math.round(Math.sin(part * 6.283) * i), 9 - Math.round(Math.cos(part * 6.283) * i), 1, 1, color) }
    box(x + 1, 6, 5, 7, C.metal); box(x, 7, 7, 5, C.metal); box(x + 1, 7, 5, 5, C.dark ? '#e9ecf2' : '#ffffff')
    at((now.getHours() % 12) / 12 + now.getMinutes() / 720, 1, '#30333b'); at(now.getMinutes() / 60, 2, '#c2453a')
  },
  picture: (x, _t, h) => { box(x, 7, 8, 7, C.leg); box(x + 1, 8, 6, 5, C[SHIRTS[h % 8]]); box(x + 1, 11, 6, 2, C[SHIRTS[(h + 3) % 8]]); box(x + 4, 9, 1, 1, '#ffffff') },
  books: (x, _t, h) => { box(x, 15, 8, 1, C.leg); for (let i = 0; i < 7; i++) { const tall = 4 + (some(h, i) % 3); box(x + i, 15 - tall, 1, tall, C[SHIRTS[some(h, i + 9) % 8]]) } },
  nothing: () => {}
}
function plant(x) {
  box(x + 1, 35, 5, 4, '#b5623c'); box(x, 34, 7, 1, '#c97850')
  for (const [a, b, h] of [[3, 26, 8], [1, 28, 5], [5, 27, 6], [0, 30, 2], [6, 30, 2]]) box(x + a, b, 1, h, a % 2 ? '#3f9a5c' : '#57b873')
}

const READS = /^(Read|Open|View)/
/** What runs over the screen of someone at work. */
function screen(x, y, w, h, a, kind, t) {
  box(x, y, w, h, kind === 'failed' ? mix(C.screen, C.red, 0.35) : C.screen)
  const seed = hash(a.id)
  if (kind === 'failed') { for (let i = 0; i < 5; i++) { box(x + w / 2 - 3 + i, y + 3 + i, 2, 1, C.red); box(x + w / 2 + 1 - i, y + 3 + i, 2, 1, C.red) } return }
  if (kind === 'rest') return box(x + 2 + (Math.floor(t / 6) % (w - 5)), y + h / 2, 2, 1, C.light)
  if (kind !== 'work') { for (let i = 0; i < 4; i++) box(x + 2, y + 2 + i * 2, 5 + (some(seed, i) % (w - 9)), 1, mix(C.screen, C.bright, 0.4)); return }
  const says = a.doing ?? ''
  const reads = READS.test(says), shell = /^(Run|Exec|Test|Build|Install|Start|Check)/i.test(says), looks = /^(Search|Find|Look)/.test(says)
  const bar = a.total ? 1 : 0
  const rows = Math.floor((h - 1 - bar * 2) / 2)
  if (reads) { box(x + 4, y + 1, w - 8, h - 2, '#e8eaf0'); for (let i = 0; i < 4; i++) box(x + 6, y + 2 + i * 2, 4 + (some(seed + Math.floor(t / 16), i) % (w - 13)), 1, '#7d8596') } else {
    const speed = shell ? 3 : 5, top = Math.floor(t / speed)
    for (let i = 0; i < rows; i++) {
      const n = top + i, last = i === rows - 1
      let at = x + 1 + (shell ? 0 : (some(seed, n) % 3) * 2)
      const parts = shell ? [[1, C.green], [4 + (some(seed, n) % 9), C.gray]] : [[3 + (some(seed, n) % 3), C.magenta], [2 + (some(seed, n + 1) % 5), C.bright], [2 + (some(seed, n + 2) % 5), C.green]]
      for (const [long, color] of parts) {
        // The last line is still being typed.
        const room = Math.min(long, x + w - 1 - at, last ? x + 1 + ((t % speed) + 1) * (w / speed) - at : 99)
        if (room > 0) box(at, y + 1 + i * 2, Math.round(room), 1, color)
        at += long + 1
      }
    }
  }
  if (looks) { const mx = x + 6 + Math.round(Math.sin(t / 7) * 4), my = y + 3 + Math.round(Math.cos(t / 9) * 2); box(mx, my, 4, 4, '#ffffff'); box(mx + 1, my + 1, 2, 2, C.light); box(mx + 4, my + 4, 1, 1, '#ffffff'); box(mx + 5, my + 5, 1, 1, '#ffffff') }
  if (bar) { box(x + 1, y + h - 2, w - 2, 1, mix(C.screen, C.bright, 0.25)); box(x + 1, y + h - 2, Math.max(1, Math.round((w - 2) * a.done / a.total)), 1, C.light) }
}
function bubble(x, y, sign, color, t) {
  const up = t % 8 < 4 ? 0 : 1, rows = SIGNS[sign], w = rows[0].length + 4
  box(x + 1, y - up, w - 2, 9, color); box(x, y + 1 - up, w, 7, color); box(x + w - 3, y + 9 - up, 2, 1, color); box(x + w - 2, y + 10 - up, 1, 1, color)
  stamp(rows, x + 2, y + 2 - up, { '#': C.dark ? '#16181d' : '#ffffff' })
}
/** The state of someone, in one word. */
function stateOf(a, now = Date.now()) {
  if (a.failed) return 'failed'
  if (a.group === 'needs') return 'needs'
  if (a.group === 'working') return 'work'
  if (a.unread) return 'answer'
  return now - (since.get(a.id) ?? now) > NAP ? 'sleep' : 'rest'
}

function drawTable(cx) {
  box(cx - 12, 3, 24, 14, C.metal); box(cx - 11, 4, 22, 12, C.screen)
  box(cx - 2, 17, 4, 3, C.metal); box(cx - 5, 20, 10, 1, C.metal)
  box(cx - 17, 21, 34, 2, C.desk); box(cx - 17, 23, 34, 1, C.leg)
  box(cx - 16, 24, 2, 9, C.leg); box(cx + 14, 24, 2, 9, C.leg)
}
function drawChair(cx) {
  box(cx - 1, 36, 2, 3, C.metal); box(cx - 5, 39, 10, 1, C.metal)
  box(cx - 6, 28, 12, 8, C.edge); box(cx - 5, 27, 10, 10, C.edge); box(cx - 5, 28, 10, 8, C.chair)
}
function drawDesk(cx, a, kind, t) {
  const p = person(a.id), of = looks(p, kind === 'sleep' || (kind !== 'work' && (t + p.h) % 40 < 2)), edge = C.edge
  const away = kind === 'work'
  drawTable(cx)
  screen(cx - 11, 4, 22, 12, a, kind, t)
  if (kind !== 'rest') { box(cx - 15, 18, 3, 3, C[SHIRTS[(p.shirt + 3) % 8]] ?? '#f2f3f6'); if (away && t % 16 < 10) box(cx - 14, 16 - (Math.floor(t / 4) % 2), 1, 1, mix(C.wall, C.strong, 0.3)) }
  if (p.h % 3 === 0) { box(cx + 12, 19, 3, 2, '#b5623c'); box(cx + 12, 17, 1, 2, '#57b873'); box(cx + 14, 16, 1, 3, '#57b873'); box(cx + 13, 17, 1, 2, '#3f9a5c') } else for (let i = 0; i < 2 + (p.h % 3); i++) box(cx + 11 + (i % 2), 20 - i, 4, 1, i % 2 ? '#d5d9e2' : '#ffffff')
  // The chair is behind the person, or in front when we see them from behind.
  const chair = () => drawChair(cx)
  if (!away) chair()
  const bob = kind === 'sleep' ? (t % 24 < 12 ? 1 : 0) : 0
  const head = away ? BACKS[p.style] : faceOf(p), top = 26 - head.length + (BELOW[p.style] ?? 0) + bob + (away && t % 32 < 3 ? 1 : 0)
  const sleeve = of.t, hand = of.s
  // Arms, as boxes: x, y, width, height, and what they are made of.
  const arms = []
  const down = (x) => arms.push([x, 28, 2, 5, sleeve], [x, 33, 2, 2, hand])
  if (away) {
    // Two hands on the keys, one after the other.
    const reads = READS.test(a.doing ?? ''), tap = reads ? 0 : t % 2
    for (const [x, up] of [[cx - 8, tap], [cx + 6, reads ? 0 : 1 - tap]]) arms.push([x, 24 - up, 2, 6 + up, sleeve], [x, 22 - up, 2, 2, hand])
  } else if (kind === 'needs') {
    // One arm up, and it waves.
    const sway = [0, 1, 1, 0][Math.floor(t / 2) % 4]
    arms.push([cx + 4, 27, 4, 3, sleeve], [cx + 6, 18, 3, 11, sleeve], [cx + 6 + sway, 15, 3, 3, hand])
    down(cx - 7)
  } else if (kind === 'failed') for (const x of [cx - 8, cx + 5]) arms.push([x, 21, 3, 8, sleeve], [x, 19, 3, 3, hand])
  else for (const x of [cx - 7, cx + 5]) down(x)
  for (const [x, y, w, h] of arms) { box(x - 1, y, w + 2, h, edge); box(x, y - 1, w, h + 2, edge) }
  stamp(BODY, cx - 6, 26, of, { edge })
  if (away) chair()
  for (const arm of arms) box(...arm)
  stamp(head, cx - 5, top, of, { edge })
  if (kind === 'rest') {
    // A coffee, now that the work is done.
    drawCup(cx, 28 - (t % 48 < 8 ? 3 : 0), p, t)
  }
  if (kind === 'needs') bubble(cx - 19, 4, a.waitingFor && /permission|approv/i.test(a.waitingFor) ? '!' : '?', C.needs, t)
  if (kind === 'failed') bubble(cx - 19, 4, '!', C.red, t)
  if (kind === 'answer') bubble(cx - 20, 4, 'ok', C.green, t)
  if (kind === 'sleep') for (let i = 0; i < 2; i++) { const n = (t / 3 + i * 6) % 12, x = cx + 7 + Math.floor(n / 3), y = Math.round(16 - n); box(x, y, 3, 1, C.dim); box(x + 1, y + 1, 1, 1, C.dim); box(x, y + 2, 3, 1, C.dim) }
}
/** The helpers of someone, side by side with a laptop each. */
function drawBench(cx, subs, t) {
  const n = subs.length
  box(cx - 19, 25, 38, 2, C.desk); box(cx - 19, 27, 38, 1, C.leg); box(cx - 18, 28, 2, 7, C.leg); box(cx + 16, 28, 2, 7, C.leg)
  subs.forEach((s, i) => {
    const x = Math.round(cx + (i - (n - 1) / 2) * 12), p = person(s.id), of = looks(p)
    box(x - 5, 16, 10, 8, C.metal); box(x - 4, 17, 8, 6, C.screen); box(x - 5, 24, 10, 1, C.metal)
    for (let r = 0; r < 3; r++) { const k = Math.floor((t + p.h) / 5) + r; box(x - 3, 18 + r * 2, 2 + (some(p.h, k) % 5), 1, [C.green, C.magenta, C.light][k % 3]) }
    box(x - 1, 36, 2, 3, C.metal); box(x - 3, 39, 6, 1, C.metal)
    const tap = (t + i) % 2
    box(x - 5, 28 - tap, 1, 5, of.t); box(x + 4, 27 + tap, 1, 5, of.t)
    stamp(HELPER, x - 4, 25, of, { edge: C.edge })
  })
}
/** Room that is left. n: which one of them. */
function drawEmpty(cx, n, h, t) {
  const kind = n % 3
  if (kind === 1) {
    // Books from the floor up, and a big plant.
    box(cx - 15, 7, 18, 32, C.leg)
    for (let r = 0; r < 4; r++) { box(cx - 14, 8 + r * 8, 16, 7, mix(C.leg, '#000000', 0.45)); for (let i = 0; i < 15; i++) { const v = some(h + r, i), tall = 4 + (v % 3); if (v % 9) box(cx - 14 + i, 15 + r * 8 - tall, 1, tall, C[SHIRTS[(v >>> 4) % 8]]) } }
    return plant(cx + 8)
  }
  if (kind === 2) {
    // The kitchen corner: a fridge, and water.
    WALLS.clock(cx - 3, t)
    box(cx - 15, 12, 11, 27, C.dark ? '#c9ced9' : '#f7f8fb'); box(cx - 15, 22, 11, 1, C.metal); box(cx - 6, 15, 1, 4, C.metal); box(cx - 6, 25, 1, 5, C.metal); box(cx - 13, 14, 2, 2, C.magenta); box(cx - 10, 16, 2, 2, C.yellow)
    box(cx + 3, 18, 7, 8, '#8fccf2'); box(cx + 4, 17, 5, 1, '#8fccf2'); if (t % 40 < 12) box(cx + 5 + (t % 3), 24 - Math.floor((t % 40) / 3), 1, 1, '#ffffff')
    return box(cx + 2, 26, 9, 13, C.metal)
  }
  sky(cx - 11, 5, 9, 12, t); sky(cx + 1, 5, 9, 12, t)
  // A sofa for the breaks.
  box(cx - 12, 26, 24, 8, C.chair); box(cx - 14, 29, 4, 8, mix(C.chair, '#000000', 0.2)); box(cx + 10, 29, 4, 8, mix(C.chair, '#000000', 0.2)); box(cx - 10, 32, 20, 5, mix(C.chair, '#ffffff', 0.12)); box(cx, 32, 1, 5, C.chair)
}

// ---- The cat ----

const FUR = { c: '#e59a4c', d: '#b8702f', n: '#e8878f', e: '#1c1a1f' }
const cat = { room: '', row: 0, x: -20, flip: false, goal: null, next: 0 }
/** It goes to who needs you. Else it naps next to someone who is done, or walks around. */
function whereTo(t) {
  const cells = rooms.flatMap((r) => r.cells.map((c, i) => ({ r, c, i }))).filter((x) => x.c.agent && !x.c.subs)
  const first = (...states) => cells.find((x) => states.includes(stateOf(x.c.agent)))
  const found = first('needs', 'failed') ?? first('answer') ?? first('sleep', 'rest')
  if (found) return { key: found.c.key, room: found.r.id, i: found.i, naps: !['needs', 'failed'].includes(stateOf(found.c.agent)) }
  if (!cells.length) return rooms.length ? { key: 'sofa', room: rooms[0].id, i: Math.min(1, (rooms[0].cols ?? 1) - 1), naps: true } : null
  const x = cells[some(Math.floor(t / 240), 1) % cells.length]
  return { key: x.c.key, room: x.r.id, i: x.i, naps: false }
}
function moveCat(t) {
  const goal = whereTo(t)
  cat.goal = goal
  if (!goal) return
  const room = rooms.find((r) => r.id === goal.room), row = Math.floor(goal.i / room.cols), cw = room.dots / room.cols
  const to = Math.min((goal.i % room.cols + 0.5) * cw + (goal.key === 'sofa' ? -6 : 10), room.dots - 13)
  if (cat.room !== goal.room || cat.row !== row) Object.assign(cat, { room: goal.room, row, x: calm.matches ? to : to < room.dots / 2 ? -16 : room.dots + 2 })
  const d = to - cat.x
  cat.walks = Math.abs(d) > 1 && !calm.matches
  if (cat.walks) { cat.x += Math.sign(d) * Math.min(1.5, Math.abs(d)); cat.flip = d < 0 } else cat.x = to
}
function drawCat(t) {
  const slow = Math.floor(t / 6) % 2, floor = 41 - (cat.goal.key === 'sofa' && !cat.walks ? 9 : 0)
  const rows = CATS[cat.walks ? (Math.floor(t / 2) % 2 ? 'walk' : 'walk2') : cat.goal.naps ? (Math.floor(t / 12) % 2 ? 'sleep' : 'sleep2') : slow ? 'sit' : 'sit2']
  stamp(rows, cat.x, cat.row * (SCENE + NAMES) + floor - rows.length, FUR, { edge: C.edge, flip: cat.walks && cat.flip })
}

// ---- The rooms: one for each project ----

let agents = []
let rooms = []
/** When each of them got into the state they are in, as far as this page saw it. */
const since = new Map()
const states = new Map()
const projectOf = (folder) => folder.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, '')
const base = (path) => path.split(/[\\/]/).filter(Boolean).pop() ?? path
const says = (a, kind) => ({ failed: 'Stopped with an error', needs: a.doing || 'Needs you', work: (a.doing || 'Working') + (a.total ? ` (${a.done} of ${a.total})` : ''), answer: 'Has an answer for you', rest: 'Ready', sleep: 'Ready, taking a nap' })[kind]
const go = (...to) => claudus.openAgent(...to).catch((e) => claudus.toast(e.message))

/** Everyone who is here. While the list shows one project, so does the office. */
const present = () => agents.filter((a) => a.shown !== false).sort((x, y) => x.startedAt - y.startedAt)
/** The rooms with their people. Everyone keeps their desk, whatever they do. */
function byRoom() {
  const all = new Map()
  for (const a of present()) all.set(projectOf(a.folder), [...(all.get(projectOf(a.folder)) ?? []), a])
  return all.size ? [...all].map(([id, agents]) => ({ id, name: base(id), agents })) : [{ id: '', name: '', agents: [] }]
}
function build() {
  $('empty').hidden = present().length > 0
  if (how === '3d') { world?.update(byRoom()); return label() }
  const next = byRoom().map(({ id, name, agents }) => {
    const cells = agents.flatMap((agent) => {
      const busy = agent.subagents.filter((s) => s.working)
      return [{ key: agent.id, agent }, ...(busy.length ? [{ key: `${agent.id}/bench`, agent, subs: busy.slice(0, 3), more: busy.length - 3 }] : [])]
    })
    return { id, name, cells }
  })
  const key = JSON.stringify([!!me, next.map((r) => [r.id, r.cells.map(signOf)])])
  if (key === build.key) next.forEach((r, i) => r.cells.forEach((c, n) => Object.assign(rooms[i].cells[n], c)))
  else {
    build.key = key
    rooms = next.map((r) => {
      const room = rooms.find((x) => x.id === r.id) ?? roomView(r)
      const before = new Map(room.cells.map((c) => [signOf(c), c]))
      room.cells = r.cells.map((c) => Object.assign(before.get(signOf(c)) ?? cellView(c), c))
      fill(room.desks, room.cells.map((c) => c.view))
      return room
    })
    fill($('office'), [...rooms.map((r) => r.section), ...(me ? [mineView()] : [])])
    sizes()
  }
  label()
}
/** The same sign, the same desk. A bench is another one when others sit on it. */
const signOf = (c) => JSON.stringify([c.key, c.more, c.subs && c.agent.name, c.subs?.map((s) => s.id)])
/** Touches only what is new or gone. If everything was taken away for a moment, the page would scroll to the top and lose the keyboard. */
function fill(parent, views) {
  for (const v of [...parent.children]) if (!views.includes(v)) v.remove()
  views.forEach((v, i) => { if (parent.children[i] !== v) parent.insertBefore(v, parent.children[i] ?? null) })
}
function roomView({ id, name }) {
  const canvas = make('canvas'), desks = make('div', { className: 'desks' }), view = make('div', { className: 'room' }, canvas, desks)
  return { id, name, cells: [], canvas, desks, view, section: make('section', {}, ...(name ? [make('h2', { textContent: name, title: id })] : []), view) }
}
function cellView(c) {
  if (c.subs) {
    const text = make('p', {}, make('span', { textContent: c.more > 0 ? `${c.subs.length + c.more} subagents` : c.subs.length > 1 ? `${c.subs.length} subagents` : c.subs[0].name }), make('span', { className: 'says', textContent: `for ${c.agent.name}` }))
    return { view: make('div', { className: 'desk bench' }, make('div', { className: 'helpers' }, ...c.subs.map((s) => {
      const b = make('button', { title: s.name, onclick: () => go(c.agent.id, s.id) })
      b.setAttribute('aria-label', `${s.name}, works for ${c.agent.name}`)
      Object.assign(b.style, { width: `${12 * DOT}px`, height: `${26 * DOT}px` })
      return b
    })), text) }
  }
  const name = make('span', { className: 'name' }), says = make('span', { className: 'says' })
  return { name, says, view: make('div', { className: 'desk' }, make('button', { onclick: () => go(c.agent.id) }, name, says)) }
}
/** Names and states, which change more often than who is here. */
function label() {
  const count = { needs: 0, work: 0, answer: 0 }
  let first
  for (const a of present()) {
    const kind = stateOf(a)
    if (kind === 'needs' || kind === 'failed') { count.needs++; first ??= a } else if (kind in count) count[kind]++
  }
  for (const c of how === 'flat' ? rooms.flatMap((r) => r.cells) : []) {
    if (c.subs) continue
    const kind = stateOf(c.agent)
    const text = says(c.agent, kind)
    if (c.name.textContent !== c.agent.name) c.name.textContent = c.agent.name
    if (c.says.textContent !== text) c.says.textContent = text
    const name = `desk ${kind === 'answer' ? 'unread' : kind}`
    if (c.view.className !== name) c.view.className = name
    c.view.firstChild.title = `${c.agent.name}\n${text}`
  }
  mineLabel()
  const line = JSON.stringify([count, first?.id])
  if (line === label.last) return
  label.last = line
  $('count').replaceChildren(...[
    count.needs && make('button', { textContent: count.needs === 1 ? '1 needs you' : `${count.needs} need you`, onclick: () => go(first.id) }),
    count.work && make('span', { textContent: `${count.work} at work` }),
    count.answer && make('span', { textContent: count.answer === 1 ? '1 new answer' : `${count.answer} new answers` }),
    !count.needs && !count.work && !count.answer && present().length && make('span', { textContent: 'Everyone is done' })
  ].filter(Boolean))
}
function sizes() {
  for (const r of rooms) {
    const width = r.view.clientWidth
    if (!width) continue
    r.dots = Math.floor(width / DOT)
    r.cols = Math.max(1, Math.floor(r.dots / WIDE))
    r.rows = Math.max(1, Math.ceil(r.cells.length / r.cols))
    const high = r.rows * (SCENE + NAMES)
    Object.assign(r.canvas, { width: r.dots, height: high })
    Object.assign(r.canvas.style, { width: `${r.dots * DOT}px`, height: `${high * DOT}px` })
    r.view.style.height = `${high * DOT}px`
    Object.assign(r.desks.style, { width: `${r.dots * DOT}px`, gridTemplateColumns: `repeat(${r.cols}, minmax(0, 1fr))`, gridAutoRows: `${(SCENE + NAMES) * DOT}px` })
  }
  mineSizes()
  draw()
}

let tick = 0
function draw() {
  if (how !== 'flat') return
  moveCat(tick)
  for (const r of rooms) {
    if (!r.dots || !r.view.clientWidth) continue
    g = r.canvas.getContext('2d')
    g.clearRect(0, 0, r.canvas.width, r.canvas.height)
    const cw = r.dots / r.cols
    let left = 0
    for (let i = 0; i < r.rows * r.cols; i++) {
      const c = r.cells[i], cx = Math.round((i % r.cols + 0.5) * cw), h = hash(c?.key ?? `${r.id}${i}`)
      g.save()
      g.translate(0, Math.floor(i / r.cols) * (SCENE + NAMES))
      if (i % r.cols === 0) {
        box(0, 0, r.dots, WALL, C.wall); box(0, WALL - 1, r.dots, 1, C.skirting); box(0, WALL, r.dots, SCENE - WALL, C.floor)
        for (let y = WALL + 3; y < SCENE; y += 4) box(0, y, r.dots, 1, C.plank)
      }
      // Before anyone is here, a desk waits already.
      if (!c && !r.id && !i) { drawTable(cx); drawChair(cx); WALLS.clock(cx + 13, tick) } else if (!c) drawEmpty(cx, left++, h, tick)
      else {
        // Something on the wall right of the screen. Left of it is the place for a bubble.
        const kinds = Object.keys(WALLS), wall = WALLS[kinds[(h + i) % kinds.length]]
        if (c.subs) { wall(cx - 4, tick, h); drawBench(cx, c.subs, tick) } else {
          if (cw >= 41) wall(cx + 13, tick, h)
          // They are with you, at the coffee or at the sport.
          if (awayFromDesk(c.agent.id)) { drawTable(cx); screen(cx - 11, 4, 22, 12, c.agent, 'rest', tick); drawChair(cx) } else drawDesk(cx, c.agent, stateOf(c.agent), tick)
        }
      }
      g.restore()
    }
    if (cat.goal && cat.room === r.id) drawCat(tick)
  }
  drawMine(tick)
}

// ---- Flat, or in 3D ----

let how = 'flat', world = null, lost = 0
/** What this page keeps: how the office looks, and who you are. Null until it is known. */
let kept = null
const keep = (more) => { if (!kept) return; kept = { ...kept, ...more }; claudus.save(kept).catch(() => {}) }
const onto = (canvas, fn) => { g = canvas; fn() }
/** The office in 3D draws everyone the way they look here. */
const help = {
  person, hash, mix, SHIRTS, stateOf, says, go, calm, colors: () => C,
  screen: (on, x, y, w, h, a, kind, t) => onto(on, () => screen(x, y, w, h, a, kind, t)),
  sky: (on, w, h, t) => onto(on, () => sky(1, 1, w - 2, h - 2, t)),
  bubble: (on, sign, color) => onto(on, () => bubble(0, 0, sign, color, 0)),
  // You: how you look, or null while your chair is empty.
  you: () => shownMe() && { ...asPerson(shownMe()), name: shownMe().name || 'You' }, CUPS, card: () => openCard(), perform, doesOf, due: () => !!pause.due,
  // The graphics card was taken away, for example when the computer slept. When it happens again soon, it stays flat.
  lost: () => { const again = Date.now() - lost < 60_000; lost = Date.now(); void show('flat').then(() => again || show('3d')) }
}
async function show(next) {
  if (next === how) return
  how = next
  for (const b of $('how').children) b.setAttribute('aria-pressed', b.dataset.how === how)
  world?.close()
  world = null
  document.body.classList.toggle('in3d', how === '3d')
  $('office').hidden = how === '3d'
  $('world').hidden = how === 'flat'
  if (how === '3d') {
    try {
      const { open } = await import(new URL('world.js', location.href))
      // Someone changed their mind while it was loading.
      if (how !== '3d' || world) return
      world = open($('world'), help)
    } catch (e) {
      console.warn(e)
      claudus.toast('This computer can\'t draw the office in 3D.')
      return show('flat')
    }
  }
  build.key = ''
  build()
  if (pause.on) perform(pause.on.does, Infinity)
}
$('how').onclick = (e) => {
  const next = e.target.dataset.how
  if (!next) return
  if (draft) { draft = null; closeMaker() }
  closeCard()
  void show(next)
  keep({ how: next })
}
for (const b of $('how').children) b.setAttribute('aria-pressed', b.dataset.how === how)

colors()
$('me').onclick = () => ($('card').hidden ? openCard() : closeCard())
$('create').onclick = () => openMaker()
$('later').onclick = () => { keep({ asked: true }); hello() }
function known(value) {
  kept = value && typeof value === 'object' ? value : {}
  me = kept.you ? dress(kept.you) : null
  if (me) people.set('you', asPerson(me))
  hello()
}
claudus.load().then((value) => { known(value); refreshMe(); return show(kept.how === '3d' ? '3d' : 'flat') }).then(() => { if (how === 'flat' && pause.on) perform(pause.on.does, Infinity) }).catch(() => {})
// From another window. How this one looks stays as it is.
claudus.on('saved', (value) => { if (kept && !draft && JSON.stringify(value?.you) !== JSON.stringify(kept.you)) { known(value); refreshMe() } }).catch(() => {})
claudus.on('breaks', breakIs).catch(() => {})
claudus.on('agents', (all) => {
  agents = all.filter((a) => a.group !== 'ended')
  for (const a of agents) {
    const now = `${a.group} ${a.unread} ${a.failed}`
    if (states.get(a.id) === now) continue
    if (how === 'flat' && /^working/.test(states.get(a.id) ?? '') && a.group === 'ready' && !a.failed) flatCoffee(a)
    states.set(a.id, now)
    since.set(a.id, Date.now())
  }
  build()
}).catch((e) => { $('count').textContent = e.message })
claudus.on('theme', () => { colors(); draw(); world?.theme() })
new ResizeObserver(sizes).observe(document.body)
// Nothing is drawn while nobody can see it.
setInterval(() => {
  if (document.hidden || !document.body.clientWidth) return
  tick++
  if (calm.matches ? tick % 40 === 0 : true) draw()
  if (tick % 80 === 0) label()
}, 125)
