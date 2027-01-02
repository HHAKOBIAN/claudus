// The office in 3D. It is only loaded when someone turns it on.
// Every length is in meters. x goes to the right, y up, and z towards the one who looks.
import * as T from './three.js'

const DESK = 4.7, DEEP = 3.6, LANE = 1.2, HIGH = 2.3, LOBBY = 4.3, HALL = 2.7
const SPEED = 2.1
/** Where the helpers sit at their round table, in degrees. The left side stays free for whoever comes to them. */
const SEATS = [0, 80, -80, 40, -40, 120, -120]
const ROUND = 0.74, STOOL = 1.1

const v = (x, y, z) => new T.Vector3(x, y, z)
/** How the office is seen at first. In a narrow panel more from the front and from above, because everything is larger then. */
const front = (aspect) => aspect < 0.75 ? { az: 0.1, el: 0.92 } : { az: 0.3, el: 0.74 }
const near = (a, b, d = 0.02) => Math.hypot(a.x - b.x, a.z - b.z) < d
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

// ---- Building ----

const shapes = new Map()
const shape = (key, make) => { if (!shapes.has(key)) { const g = make(); shapes.set(key, g.index ? g.toNonIndexed() : g) } return shapes.get(key) }
const cube = (w, h, d, r = 0.02) => shape(`b${w},${h},${d},${r}`, () => new T.RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)))
const pipe = (r, h, top = r, n = 20) => shape(`c${r},${h},${top},${n}`, () => new T.CylinderGeometry(top, r, h, n))
const ball = (r) => shape(`s${r}`, () => new T.SphereGeometry(r, 14, 10))

/** Things that never move are put together, because one big shape is much faster to draw than a thousand small ones. */
class Heap {
  parts = []
  /** y is where it stands. */
  add(geometry, color, x, y, z, { ry = 0, rx = 0, rz = 0 } = {}) {
    const g = geometry.clone().rotateX(rx).rotateZ(rz).rotateY(ry)
    g.computeBoundingBox()
    g.translate(x, y - g.boundingBox.min.y, z)
    const c = new T.Color(color), n = g.attributes.position.count, all = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) c.toArray(all, i * 3)
    g.setAttribute('color', new T.BufferAttribute(all, 3))
    g.deleteAttribute('uv')
    this.parts.push(g)
    return this
  }
  box(w, h, d, color, x, y, z, more) { return this.add(cube(w, h, d, more?.r), color, x, y, z, more) }
  pipe(r, h, color, x, y, z, more) { return this.add(pipe(r, h, more?.top), color, x, y, z, more) }
  ball(r, color, x, y, z) { return this.add(ball(r), color, x, y, z) }
  mesh(material, casts = true) {
    const m = new T.Mesh(this.parts.length ? T.mergeGeometries(this.parts) : new T.PlaneGeometry(0, 0), material)
    for (const p of this.parts) p.dispose()
    m.castShadow = casts
    m.receiveShadow = true
    return m
  }
}

/** A person, about 1.4 meters high, with joints. */
function body(p, paint) {
  const at = new T.Group(), hips = new T.Group(), chest = new T.Group(), head = new T.Group()
  const part = (heap) => { const m = heap.mesh(paint.solid); m.receiveShadow = false; return m }
  at.add(hips)
  hips.add(chest)
  chest.add(part(new Heap().box(0.4, 0.46, 0.25, p.shirt, 0, 0, 0, { r: 0.09 }).box(0.13, 0.1, 0.13, p.skin, 0, 0.42, 0)))
  head.position.y = 0.49
  chest.add(head)
  const h = new Heap().box(0.38, 0.36, 0.35, p.skin, 0, 0, 0, { r: 0.12 })
  for (const x of [-0.085, 0.085]) {
    if (p.glasses) h.box(0.13, 0.115, 0.02, '#23232b', x, 0.122, 0.172, { r: 0.02 }).box(0.1, 0.085, 0.02, '#dfeaf6', x, 0.137, 0.175, { r: 0.015 }).box(0.01, 0.02, 0.2, '#23232b', x * 2.28, 0.185, 0.08)
    h.box(0.045, 0.06, 0.02, '#1c1a1f', x, 0.15, p.glasses ? 0.18 : 0.17, { r: 0.01 })
  }
  if (p.glasses) h.box(0.06, 0.018, 0.02, '#23232b', 0, 0.18, 0.172, { r: 0.005 })
  if (p.beard && p.style !== 'scarf') h.box(0.34, 0.1, 0.12, p.hair, 0, -0.025, 0.115, { r: 0.04 }).box(0.04, 0.16, 0.1, p.hair, -0.172, 0, 0.09, { r: 0.015 }).box(0.04, 0.16, 0.1, p.hair, 0.172, 0, 0.09, { r: 0.015 }).box(0.16, 0.025, 0.03, p.hair, 0, 0.1, 0.168, { r: 0.01 })
  h.box(0.09, 0.02, 0.02, p.mouth, 0, 0.075, 0.17, { r: 0.005 })
  if (p.style === 'cap') h.box(0.41, 0.15, 0.38, p.cap, 0, 0.25, -0.005, { r: 0.07 }).box(0.3, 0.035, 0.2, p.cap, 0, 0.255, 0.24, { r: 0.015 }).box(0.4, 0.17, 0.12, p.hair, 0, 0.1, -0.135, { r: 0.05 })
  else if (p.style === 'curly') for (const [x, y, z, r] of [[-0.13, 0.31, 0.06, 0.1], [0, 0.35, 0.07, 0.11], [0.13, 0.31, 0.06, 0.1], [-0.16, 0.25, -0.07, 0.11], [0.16, 0.25, -0.07, 0.11], [0, 0.34, -0.08, 0.13], [-0.1, 0.15, -0.15, 0.11], [0.1, 0.15, -0.15, 0.11], [0, 0.22, -0.17, 0.11]]) h.ball(r, p.hair, x, y - r, z)
  else if (p.style === 'scarf') h.box(0.43, 0.15, 0.4, p.hair, 0, 0.27, -0.01, { r: 0.07 }).box(0.43, 0.34, 0.2, p.hair, 0, 0.02, -0.11, { r: 0.07 }).box(0.06, 0.3, 0.3, p.hair, -0.19, 0.02, 0.01, { r: 0.03 }).box(0.06, 0.3, 0.3, p.hair, 0.19, 0.02, 0.01, { r: 0.03 }).box(0.42, 0.12, 0.34, p.hair, 0, -0.09, 0.01, { r: 0.05 })
  else if (p.style !== 'none') {
    h.box(0.42, 0.14, 0.39, p.hair, 0, 0.27, -0.01, { r: 0.07 }).box(0.42, 0.24, 0.14, p.hair, 0, 0.1, -0.14, { r: 0.06 })
    if (p.style === 'long') h.box(0.42, 0.34, 0.12, p.hair, 0, -0.12, -0.15, { r: 0.05 }).box(0.07, 0.34, 0.22, p.hair, -0.19, -0.03, -0.06, { r: 0.03 }).box(0.07, 0.34, 0.22, p.hair, 0.19, -0.03, -0.06, { r: 0.03 })
    if (p.style === 'bun') h.ball(0.1, p.hair, 0, 0.37, -0.05)
  }
  head.add(part(h))
  const limb = (parent, x, y, color, end, long, wide) => {
    const upper = new T.Group(), lower = new T.Group()
    upper.position.set(x, y, 0)
    lower.position.y = -long
    upper.add(part(new Heap().box(wide, long + 0.05, wide, color, 0, -long - 0.02, 0, { r: wide / 2.4 })), lower)
    lower.add(part(new Heap().box(wide * 0.94, long, wide * 0.94, color, 0, -long + 0.03, 0, { r: wide / 2.5 }).add(...end(-long))))
    parent.add(upper)
    return [upper, lower]
  }
  const hand = (y) => [cube(0.1, 0.1, 0.1, 0.045), p.skin, 0, y - 0.04, 0]
  const shoe = (y) => [cube(0.14, 0.09, 0.22, 0.035), '#23232b', 0, y - 0.005, 0.035]
  const [armL, foreL] = limb(chest, -0.245, 0.4, p.shirt, hand, 0.2, 0.11), [armR, foreR] = limb(chest, 0.245, 0.4, p.shirt, hand, 0.2, 0.11)
  const [legL, shinL] = limb(hips, -0.1, 0.02, p.trousers, shoe, 0.23, 0.15), [legR, shinR] = limb(hips, 0.1, 0.02, p.trousers, shoe, 0.23, 0.15)
  const holds = new T.Group()
  holds.position.set(0, 0.16, 0.33)
  chest.add(holds)
  return { at, hips, chest, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, holds }
}
/** Angles of the joints. Arms and legs that point down are at 0, and forward is negative. */
const POSES = {
  stand: { y: 0.5 },
  carry: { y: 0.5, armL: -0.75, armR: -0.75, foreL: -0.8, foreR: -0.8 },
  type: { y: 0.5, sits: 1, armL: -0.8, armR: -0.8, foreL: -0.75, foreR: -0.75, chest: 0.05 },
  read: { y: 0.5, sits: 1, armL: -0.35, armR: -0.9, foreL: -1, foreR: -0.75, chest: -0.03 },
  coffee: { y: 0.5, sits: 1, armL: -0.2, armR: -0.7, foreL: -0.5, foreR: -1.3, chest: -0.08 },
  sleep: { y: 0.5, sits: 1, armL: -0.15, armR: -0.15, foreL: -0.35, foreR: -0.35, chest: 0.12, head: 0.5 },
  raise: { y: 0.5, armR: -2.95, foreR: -0.15, head: -0.06 },
  upset: { y: 0.5, armL: -2.2, armR: -2.2, foreL: -1.6, foreR: -1.6, head: 0.2 },
  give: { y: 0.5, armL: -1.25, armR: -1.25, foreL: -0.2, foreR: -0.2 },
  // With you: at the coffee, on the sofa, and what a break is for.
  sip: { y: 0.5, armR: -0.75, foreR: -1.25, chest: -0.03 },
  lounge: { y: 0.46, sits: 1, armL: -0.3, armR: -0.7, foreL: -0.5, foreR: -1.25, chest: -0.14 },
  eat: { y: 0.46, sits: 1, armL: -0.75, armR: -0.7, foreL: -0.95, foreR: -1.1, chest: 0.06 },
  stretch: { y: 0.5, armL: -2.95, armR: -2.95, foreL: -0.1, foreR: -0.1, head: -0.12 },
  squats: { y: 0.5, armL: -1.45, armR: -1.45, foreL: -0.05, foreR: -0.05 },
  eyes: { y: 0.5, armR: -1.9, foreR: -1.95, head: -0.1 },
  tennis: { y: 0.49, armL: -0.3, armR: -0.95, foreL: -0.7, foreR: -0.7, chest: 0.1 },
  pet: { y: 0.3, armL: -0.3, armR: -0.9, foreR: -0.3, chest: 0.5, legL: -1.5, legR: -1.5, shinL: 2.3, shinR: 2.3 }
}
const JOINTS = ['chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR']

const HAND = { task: '#ffffff', done: '#7fd4a0', talk: '#8fc1ff', you: '#ffd479' }

/** From simple to beautiful: how many dots for one of the window, and whether things have a shadow. */
const LOOKS = [{ dots: 0.6 }, { dots: 1 }, { dots: 1, shadow: true }, { dots: 2, shadow: true }]
/** Computers without a graphics card, for example virtual ones, can draw this too, but it takes all of their power. */
function drawnByProcessor() {
  const g = document.createElement('canvas').getContext('webgl2'), more = g?.getExtension('WEBGL_debug_renderer_info')
  const name = more ? String(g.getParameter(more.UNMASKED_RENDERER_WEBGL)) : ''
  g?.getExtension('WEBGL_lose_context')?.loseContext()
  return /swiftshader|basic render|warp|llvmpipe|softpipe|software/i.test(name)
}

/**
 * box: the element it goes into. help: what the flat office has too, so that everyone looks the same in both.
 * Throws when this computer can't draw in 3D.
 */
export function open(box, help) {
  const { person, screen, sky, bubble, stateOf, says, go, calm, colors } = help
  const canvas = Object.assign(document.createElement('canvas'), { tabIndex: 0 })
  canvas.setAttribute('aria-label', 'The office in 3D. Drag to turn it, scroll to come closer, click what you want to do. With the keyboard: arrow keys, plus, minus and 0.')
  const weak = drawnByProcessor()
  const context = canvas.getContext('webgl2', { antialias: !weak, alpha: true, powerPreference: 'low-power' })
  if (!context) throw new Error('This computer has no WebGL')
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.NeutralToneMapping
  const tags = document.createElement('div')
  tags.className = 'tags'
  const fit = Object.assign(document.createElement('button'), { className: 'fit', textContent: 'See it all', hidden: true, onclick: () => { view.moved = false; aim(true) } })
  box.append(canvas, tags, fit)

  const scene = new T.Scene(), camera = new T.PerspectiveCamera(26, 1, 1, 200)
  const day = new T.HemisphereLight('#ffffff', '#8a7a68', 1), sun = new T.DirectionalLight('#ffffff', 1)
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  scene.add(day, sun, sun.target)
  const paint = {
    solid: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
    glass: new T.MeshStandardMaterial({ color: '#bcd8ee', transparent: true, opacity: 0.13, roughness: 0.1, depthWrite: false }),
    lamp: new T.MeshBasicMaterial({ color: '#ffe9bd' })
  }

  // ---- What is on the screens ----

  /** All screens are parts of one picture, so that it goes to the graphics card only once. */
  const TILE = [24, 14], ACROSS = 10
  const wall = document.createElement('canvas')
  Object.assign(wall, { width: TILE[0] * ACROSS, height: TILE[1] * ACROSS })
  const pixels = wall.getContext('2d')
  const texture = (of) => { const t = new T.CanvasTexture(of); t.colorSpace = T.SRGBColorSpace; t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t }
  const shows = texture(wall), glow = new T.MeshBasicMaterial({ map: shows })
  function display(w, h, n) {
    const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv
    const x = n % ACROSS, y = Math.floor(n / ACROSS) % ACROSS
    for (let i = 0; i < 4; i++) uv.setXY(i, (x + uv.getX(i)) / ACROSS, 1 - (y + 1 - uv.getY(i)) / ACROSS)
    return new T.Mesh(g, glow)
  }
  const outside = document.createElement('canvas')
  Object.assign(outside, { width: 16, height: 13 })
  const air = outside.getContext('2d'), view2 = texture(outside), pane = new T.MeshBasicMaterial({ map: view2 })
  /** What is written on a wall. */
  function sign(text, wide, color) {
    const c = document.createElement('canvas'), g = c.getContext('2d')
    Object.assign(c, { width: 1024, height: 128 })
    g.font = '600 84px system-ui, sans-serif'
    const size = Math.min(1, 1000 / g.measureText(text).width)
    g.font = `600 ${84 * size}px system-ui, sans-serif`
    g.fillStyle = color
    g.textBaseline = 'middle'
    g.fillText(text, 4, 68)
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 8
    return new T.Mesh(new T.PlaneGeometry(wide, wide / 8), new T.MeshBasicMaterial({ map: t, transparent: true }))
  }
  const signs = new Map()
  /** Speech bubbles, the same as in the flat office. */
  function said(kind) {
    const [text, color] = { needs: ['?', colors().needs], permission: ['!', colors().needs], failed: ['!', colors().red], answer: ['ok', colors().green], cup: ['cup', colors().needs], dots: ['dots', colors().blue], heart: ['heart', colors().magenta] }[kind]
    const key = kind + color
    if (!signs.has(key)) {
      const c = document.createElement('canvas')
      Object.assign(c, { width: 11, height: 12 })
      bubble(c.getContext('2d'), text, color)
      signs.set(key, new T.SpriteMaterial({ map: texture(c), transparent: true }))
    }
    return signs.get(key)
  }

  // ---- The building ----

  let rooms = [], place = null, still = new T.Group()
  /** For whom it was built: an empty chair and a name are parts of it. */
  let built = null
  const sitter = () => (help.you() ? `+${help.you().name}` : '')
  /** By id, everyone who is here. A helper is under "agent/helper". */
  const folk = new Map()
  let seen = false

  /** Who sits where. It takes the arrangement in which everything looks largest in this window. */
  function arrange(all) {
    let best
    for (let tall = 1; tall <= 5; tall++) for (let across = 1; across <= Math.min(all.length, 8); across++) {
      const lines = []
      for (let i = 0; i < all.length; i += across) {
        const line = all.slice(i, i + across).map((r) => { const n = Math.max(1, r.agents.length), cols = Math.ceil(n / tall); return { ...r, cols, lines: Math.ceil(n / cols), w: LANE + cols * DESK } })
        lines.push(line)
      }
      let z = 0, w = 0
      for (const [n, line] of lines.entries()) {
        const d = Math.max(...line.map((r) => r.lines)) * DEEP + 0.4
        if (n) z -= HALL
        let x = 0
        for (const r of line) { Object.assign(r, { x, z: z - d, d, line: n }); x += r.w + 0.12 }
        z -= d
        w = Math.max(w, x)
      }
      w = Math.max(w, 6)
      const now = { rooms: lines.flat(), w, back: z, side: lines.length > 1 }
      now.size = 1 / whole(now, front(camera.aspect)).far
      if (!best || now.size > best.size * 1.02) best = now
    }
    return best
  }

  function build() {
    const c = colors(), dark = c.dark
    scene.remove(still)
    still.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== paint.solid && o.material !== glow && o.material !== pane && o.material !== paint.glass && o.material !== paint.lamp) { o.material.map?.dispose(); o.material.dispose() } } })
    still = new T.Group()
    scene.add(still)
    built = sitter()
    blocks = []
    for (const t of things) t.tag.remove()
    things = []
    const h = new Heap(), flat = new Heap(), glass = new Heap(), lamps = new Heap()
    const { w, back, side } = place, left = side ? -HALL : 0
    day.intensity = dark ? 1.5 : 2.2
    day.color.set(dark ? '#dfe4f2' : '#ffffff')
    day.groundColor.set(dark ? '#8d7966' : '#d6c8b5')
    sun.intensity = dark ? 1.9 : 2
    sun.color.set(dark ? '#ffe3c0' : '#fff6e6')
    const wood = dark ? '#8d6a4c' : '#d9b68d', desk = dark ? '#a97a4e' : '#c99762', leg = dark ? '#4a4f5c' : '#8b919e', cloth = c.chair, wallColor = c.wall3
    // The ground, with planks.
    flat.box(w - left + 0.5, 0.16, LOBBY - back + 0.4, c.edge3, (w + left) / 2, -0.17, (LOBBY + back) / 2, { r: 0.05 })
    const planks = Math.ceil((LOBBY - back) / 0.42)
    for (let i = 0; i < planks; i++) flat.box(w - left + 0.2, 0.02, 0.41, help.mix(wood, i % 3 === 0 ? '#000000' : '#ffffff', i % 3 === 0 ? 0.06 : (i % 2) * 0.05), (w + left) / 2, -0.02, back + 0.21 + i * 0.42, { r: 0.004 })

    for (const r of place.rooms) {
      const { x, z, d } = r, front = z + d
      flat.box(r.w - 0.1, 0.012, d - 0.1, help.mix(c.carpet, c[r.color] ?? c.blue, 0.16), x + r.w / 2, 0, z + d / 2, { r: 0.004 })
      h.box(r.w + 0.12, HIGH, 0.12, wallColor, x + r.w / 2, 0, z - 0.06)
      h.box(r.w + 0.12, 0.1, 0.03, c.skirt3, x + r.w / 2, 0, z + 0.015)
      block(x + r.w / 2, z - 0.06, r.w + 0.12, 0.12)
      // Glass between the rooms, and in front with a door in it.
      const beside = place.rooms.some((o) => o.line === r.line && o.x > x)
      for (const gx of [x === 0 ? 0 : null, x + r.w + 0.06].filter((n) => n !== null)) {
        const tall = beside || gx === 0 ? 1.5 : 1.1
        block(gx, z + d / 2, 0.05, d)
        glass.box(0.03, tall, d, '#ffffff', gx, 0.05, z + d / 2)
        h.box(0.05, 0.05, d, leg, gx, tall + 0.05, z + d / 2).box(0.05, 0.05, d, leg, gx, 0, z + d / 2)
      }
      const from = x + LANE - 0.1, long = x + r.w - from
      block(from + long / 2, front, long, 0.05)
      block(x + 0.06, front, 0.07, 0.07)
      glass.box(long, 1, 0.03, '#ffffff', from + long / 2, 0.05, front)
      h.box(long, 0.05, 0.05, leg, from + long / 2, 1.05, front).box(long, 0.05, 0.05, leg, from + long / 2, 0, front)
      for (const px of [from, x + 0.06]) h.box(0.07, 1.95, 0.07, leg, px, 0, front)
      h.box(from - x, 0.07, 0.07, leg, (from + x) / 2 + 0.03, 1.92, front)
      if (r.name) {
        const s = sign(r.name, Math.min(3.6, r.w - 1), c.dark ? '#eef1f8' : '#2b3040')
        s.position.set(x + 0.35 + Math.min(3.6, r.w - 1) / 2, HIGH - 0.32, z + 0.02)
        still.add(s)
      }
      for (let i = 0; i < r.cols; i++) {
        // One window for each column, and next to it something else.
        const wx = x + LANE + i * DESK + 3.25, kind = (help.hash(r.id) + i) % 3
        h.box(1.5, 1.12, 0.05, c.dark ? '#c5cbd8' : '#ffffff', wx, 0.92, z + 0.02)
        const p = new T.Mesh(new T.PlaneGeometry(1.38, 1), pane)
        p.position.set(wx, 1.48, z + 0.05)
        still.add(p)
        const px = wx - 1.7
        if (kind === 0) for (let b = 0; b < 9; b++) h.box(0.07, 0.22 + ((b * 7) % 4) * 0.03, 0.18, c[help.SHIRTS[(b * 5 + i) % 8]], px - 0.34 + b * 0.078, 1.32, z + 0.13)
        if (kind === 0) h.box(0.84, 0.04, 0.24, desk, px, 1.28, z + 0.13)
        if (kind === 1) h.box(0.72, 0.54, 0.04, leg, px, 1.15, z + 0.03).box(0.62, 0.44, 0.05, c[help.SHIRTS[(i * 3 + 2) % 8]], px, 1.2, z + 0.035).box(0.3, 0.2, 0.06, c.yellow, px + 0.08, 1.26, z + 0.04)
        if (kind === 2) h.pipe(0.23, 0.05, leg, px, 1.2, z + 0.04, { rx: Math.PI / 2 }).pipe(0.2, 0.06, '#f4f5f8', px, 1.23, z + 0.045, { rx: Math.PI / 2 }).box(0.02, 0.14, 0.02, '#30333b', px, 1.43, z + 0.09).box(0.11, 0.02, 0.02, '#c2453a', px + 0.05, 1.42, z + 0.09)
      }
      const n = Math.max(1, r.agents.length)
      // Where nobody has a desk, there is something else, also in front of a room that is deeper than it needs to be.
      for (let i = 0; i < r.cols * Math.floor(d / DEEP); i++) {
        const s = spot(r, i)
        if (i >= n) {
          // The first free place is for table tennis, as long as there is no table in front.
          if (i === n && w <= place.you.x + 9) games(h, s.x + 1.35, s.z + 1.75, c, leg); else lounge(h, s.x + 0.6, s.z + 0.4, i, c, desk)
          continue
        }
        block(s.x, s.z + 0.55, 1.7, 0.74)
        block(s.x + 2.15, s.z + 1.75, ROUND * 1.8, ROUND * 1.8)
        const who = r.agents[i], tint = who ? c[help.SHIRTS[person(who.id).shirt]] : c.blue
        // A desk: screen, keys, a mug, papers and a lamp.
        flat.add(pipe(1.42, 0.014, 1.42, 40), help.mix(c.carpet, tint, 0.42), s.x + 2.15, 0.012, s.z + 1.75)
        h.box(1.7, 0.06, 0.74, desk, s.x, 0.7, s.z + 0.55, { r: 0.025 })
        for (const dx of [-0.76, 0.76]) for (const dz of [0.26, 0.84]) h.box(0.06, 0.7, 0.06, leg, s.x + dx, 0, s.z + dz)
        h.box(0.05, 0.3, 0.05, leg, s.x, 0.76, s.z + 0.36).box(0.34, 0.025, 0.2, leg, s.x, 0.76, s.z + 0.4)
        h.box(1.12, 0.68, 0.05, '#20232b', s.x, 0.93, s.z + 0.38, { r: 0.02 })
        const m = display(1.06, 0.62, slotOf(who?.id ?? r.id))
        m.position.set(s.x, 1.27, s.z + 0.408)
        still.add(m)
        h.box(0.5, 0.025, 0.17, c.dark ? '#c9ced9' : '#f3f4f8', s.x, 0.76, s.z + 0.72).box(0.08, 0.03, 0.12, c.dark ? '#c9ced9' : '#f3f4f8', s.x + 0.38, 0.76, s.z + 0.73)
        h.pipe(0.045, 0.11, tint, s.x - 0.58, 0.76, s.z + 0.62)
        for (let k = 0; k < 3; k++) h.box(0.24, 0.012, 0.32, '#f6f7fa', s.x + 0.64, 0.76 + k * 0.013, s.z + 0.5, { ry: k * 0.12, r: 0.003 })
        h.pipe(0.08, 0.02, leg, s.x - 0.7, 0.76, s.z + 0.34).box(0.025, 0.42, 0.025, leg, s.x - 0.7, 0.77, s.z + 0.34).pipe(0.1, 0.1, tint, s.x - 0.66, 1.13, s.z + 0.4, { top: 0.05 })
        lamps.pipe(0.075, 0.015, '#ffffff', s.x - 0.66, 1.122, s.z + 0.4)
        // The round table of the helpers.
        const tx = s.x + 2.15, tz = s.z + 1.75
        h.pipe(ROUND, 0.05, c.dark ? '#cfd3dc' : '#ffffff', tx, 0.68, tz).pipe(0.05, 0.68, leg, tx, 0, tz).pipe(0.34, 0.03, leg, tx, 0, tz)
        plant(h, tx, 0.73, tz, 0.42)
      }
    }

    // Where you sit: agents come here when they need you, or bring an answer.
    const y = place.you
    flat.box(3.6, 0.016, 2.7, help.mix(c.carpet, c.needs, 0.22), y.x, 0, y.z - 0.1, { r: 0.004 })
    block(y.x, y.z, 2.3, 0.86)
    things.push({ id: 'desk', box: [y.x - 1.2, 0, y.z - 0.5, y.x + 1.2, 1.1, y.z + 1.3], tag: null })
    h.box(2.3, 0.07, 0.86, desk, y.x, 0.7, y.z, { r: 0.03 }).box(2.1, 0.62, 0.05, help.mix(desk, '#000000', 0.18), y.x, 0.08, y.z - 0.34)
    for (const dx of [-1.06, 1.06]) h.box(0.07, 0.7, 0.76, help.mix(desk, '#000000', 0.12), y.x + dx, 0, y.z)
    h.box(0.62, 0.02, 0.36, leg, y.x + 0.1, 0.77, y.z + 0.2).box(0.62, 0.38, 0.02, leg, y.x + 0.1, 0.78, y.z + 0.02, { rx: -0.2 })
    h.box(0.4, 0.03, 0.46, leg, y.x - 0.78, 0.77, y.z)
    h.pipe(0.05, 0.12, c.needs, y.x + 0.72, 0.77, y.z + 0.16)
    const board = sign(help.you()?.name ?? 'You', 3.2, c.dark ? '#f3dfb8' : '#6d5527')
    board.rotation.x = -Math.PI / 2
    board.position.set(y.x - 0.1, 0.022, y.z + 0.92)
    still.add(board)
    if (!help.you()) chair(h, y.x, y.z + 0.95, Math.PI, c.needs, leg, 1.12)
    // There is always a place for a coffee.
    if (w > 8) { lounge(h, y.x + 3.4, y.z - 0.9, 0, c, desk); coffee(h, Math.max(0.8, y.x - 3.8), y.z - 0.1, c, leg) } else coffee(h, w - 0.8, y.z - 0.1, c, leg)
    if (w > y.x + 9) games(h, y.x + 7, y.z, c, leg)
    if (w > 10) plant(h, y.x - 2.3, 0, y.z + 0.5, 1)
    survey()
    things.push({ id: 'cat' })
    for (const t of things) label3(t)
    still.add(h.mesh(paint.solid), flat.mesh(paint.solid, false), glass.mesh(paint.glass, false), lamps.mesh(paint.lamp, false))
    const reach = Math.hypot(w - left, LOBBY - back) / 2 + 2
    sun.target.position.set((w + left) / 2, 0, (LOBBY + back) / 2)
    sun.position.set((w + left) / 2 - reach * 0.55, reach * 1.35, (LOBBY + back) / 2 + reach * 0.75)
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: reach * 4 })
    sun.shadow.camera.updateProjectionMatrix()
  }
  function plant(h, x, y, z, size) {
    if (!y) block(x, z, 0.45 * size, 0.45 * size)
    h.pipe(0.17 * size, 0.3 * size, '#b5623c', x, y, z, { top: 0.21 * size })
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = (0.09 + (i % 3) * 0.09) * size; h.ball((0.13 + (i % 2) * 0.05) * size, i % 2 ? '#4caf6d' : '#3a8f58', x + Math.cos(a) * r, y + (0.3 + (i % 4) * 0.13) * size, z + Math.sin(a) * r) }
  }
  function chair(h, x, z, ry, color, leg, size = 1) {
    const at = (dx, dz) => [x + Math.cos(ry) * dx + Math.sin(ry) * dz, z - Math.sin(ry) * dx + Math.cos(ry) * dz]
    for (let i = 0; i < 5; i++) { const a = i * 1.257; h.box(0.26, 0.04, 0.05, leg, x + Math.cos(a) * 0.13, 0.02, z + Math.sin(a) * 0.13, { ry: -a }) }
    h.pipe(0.03, 0.36, leg, x, 0.04, z).box(0.5 * size, 0.09, 0.48 * size, color, x, 0.38, z, { ry, r: 0.04 })
    const [bx, bz] = at(0, -0.24 * size)
    h.box(0.48 * size, 0.5 * size, 0.08, color, bx, 0.55, bz, { ry, r: 0.04 })
  }
  /** Table tennis. */
  function games(h, x, z, c, leg) {
    const top = help.mix(c.green, '#000000', 0.25)
    block(x, z, 2.4, 1.3)
    things.push({ id: 'tennis', x, z, box: [x - 1.2, 0, z - 0.7, x + 1.2, 0.95, z + 0.7] })
    h.box(2.4, 0.06, 1.3, top, x, 0.68, z, { r: 0.015 }).box(2.4, 0.004, 0.03, '#ffffff', x, 0.74, z, { r: 0.001 }).box(0.02, 0.16, 1.4, '#f2f3f6', x, 0.74, z, { r: 0.005 })
    for (const dx of [-1, 1]) for (const dz of [-0.5, 0.5]) h.box(0.07, 0.68, 0.07, leg, x + dx, 0, z + dz)
    for (const [dx, dz, color] of [[-0.85, 0.3, c.red], [0.8, -0.25, c.blue]]) h.pipe(0.12, 0.02, color, x + dx, 0.745, z + dz).box(0.14, 0.02, 0.04, '#c99762', x + dx + 0.17, 0.745, z + dz)
    h.ball(0.035, '#ffffff', x + 0.4, 0.745, z + 0.2)
  }
  function lounge(h, x, z, n, c, wood) {
    const kind = n % 2
    if (kind) { plant(h, x - 0.4, 0, z + 0.5, 1.15); return coffee(h, x + 0.8, z + 0.5, c, '#7d8391') }
    block(x, z + 0.55, 1.9, 0.9)
    block(x, z + 1.5, 0.55, 0.55, 0.1)
    things.push({ id: 'sofa', x, z: z + 0.66, box: [x - 1.05, 0, z + 0.2, x + 1.05, 0.9, z + 1.1] })
    h.box(1.9, 0.36, 0.8, c.chair, x, 0.06, z + 0.6, { r: 0.08 }).box(1.9, 0.48, 0.24, c.chair, x, 0.34, z + 0.28, { r: 0.09 })
    for (const dx of [-0.92, 0.92]) h.box(0.22, 0.5, 0.82, help.mix(c.chair, '#000000', 0.16), x + dx, 0.06, z + 0.6, { r: 0.08 })
    h.box(0.4, 0.34, 0.14, c.yellow, x - 0.5, 0.44, z + 0.48, { rx: -0.3, r: 0.06 })
    h.pipe(0.36, 0.04, wood, x, 0.34, z + 1.5).pipe(0.03, 0.34, '#7d8391', x, 0, z + 1.5)
  }
  function coffee(h, x, z, c, leg) {
    block(x, z, 1.1, 0.5)
    things.push({ id: 'coffee', x, z, box: [x - 0.6, 0, z - 0.3, x + 0.6, 1.4, z + 0.3] })
    h.box(1.1, 0.86, 0.5, c.dark ? '#c9ced9' : '#ffffff', x, 0, z).box(1.16, 0.05, 0.56, leg, x, 0.86, z)
    h.box(0.32, 0.42, 0.34, '#30333b', x - 0.25, 0.91, z).box(0.18, 0.05, 0.1, c.red, x - 0.25, 1.2, z + 0.16)
    for (let i = 0; i < 3; i++) h.pipe(0.045, 0.1, c[help.SHIRTS[i * 2]], x + 0.12 + i * 0.13, 0.91, z + 0.06)
  }

  // ---- Ways around the furniture ----

  /** blocks: where nobody can walk. things: what does something when you click it. */
  let blocks = [], things = [], map = null
  const CELL = 0.2
  const block = (x, z, w, d, more = 0.2) => blocks.push([x - w / 2 - more, z - d / 2 - more, x + w / 2 + more, z + d / 2 + more])
  /** The floor as small squares, each open or not. */
  function survey() {
    const left = place.side ? -HALL : 0, nx = Math.ceil((place.w - left) / CELL), nz = Math.ceil((LOBBY - place.back) / CELL)
    map = { left, nx, nz, shut: new Uint8Array(nx * nz) }
    for (const [x0, z0, x1, z1] of blocks) for (let j = Math.max(0, Math.ceil((z0 - place.back) / CELL - 0.5)); j < nz && place.back + (j + 0.5) * CELL <= z1; j++) for (let i = Math.max(0, Math.ceil((x0 - left) / CELL - 0.5)); i < nx && left + (i + 0.5) * CELL <= x1; i++) map.shut[j * nx + i] = 1
  }
  const middle = (n) => ({ x: map.left + (n % map.nx + 0.5) * CELL, z: place.back + (Math.floor(n / map.nx) + 0.5) * CELL })
  const square = (p) => [Math.max(0, Math.min(map.nx - 1, Math.floor((p.x - map.left) / CELL))), Math.max(0, Math.min(map.nz - 1, Math.floor((p.z - place.back) / CELL)))]
  const isOpen = (p) => { const [i, j] = square(p); return !map.shut[j * map.nx + i] }
  /** The open square that is closest to this place. */
  function closest(p) {
    const [i, j] = square(p)
    let best = -1, far = Infinity
    for (let r = 0; r < 30 && (best < 0 || r <= Math.sqrt(far) / CELL + 1); r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a += Math.abs(b) === r ? 1 : Math.max(1, 2 * r)) {
      const x = i + a, y = j + b
      if (x < 0 || y < 0 || x >= map.nx || y >= map.nz || map.shut[y * map.nx + x]) continue
      const m = middle(y * map.nx + x), d = (m.x - p.x) ** 2 + (m.z - p.z) ** 2
      if (d < far) { far = d; best = y * map.nx + x }
    }
    return best
  }
  const straight = (a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1); for (let i = 1; i < n; i++) if (!isOpen({ x: a.x + (b.x - a.x) * i / n, z: a.z + (b.z - a.z) * i / n })) return false; return true }
  /** The shortest way, with the corners that don't matter left out. */
  function route(from, to) {
    const start = closest(from), goal = closest(to)
    if (start < 0 || goal < 0) return [to]
    const { nx, nz, shut } = map, cost = new Float32Array(nx * nz).fill(Infinity), came = new Int32Array(nx * nz).fill(-1)
    const gx = goal % nx, gz = Math.floor(goal / nx), heap = [[0, start]]
    cost[start] = 0
    while (heap.length) {
      // The smallest one is always on top.
      const [, n] = heap[0], last = heap.pop()
      if (heap.length) { let i = 0; for (;;) { let k = i * 2 + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= last[0]) break; heap[i] = heap[k]; i = k } heap[i] = last }
      if (n === goal) break
      const x = n % nx, z = Math.floor(n / nx)
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const i = x + a, j = z + b, m = j * nx + i
        if ((!a && !b) || i < 0 || j < 0 || i >= nx || j >= nz || shut[m] || (a && b && (shut[z * nx + i] || shut[j * nx + x]))) continue
        const c = cost[n] + (a && b ? 1.414 : 1)
        if (c >= cost[m] - 1e-4) continue
        cost[m] = c
        came[m] = n
        const f = c + Math.hypot(i - gx, j - gz)
        let k = heap.length
        heap.push([f, m])
        while (k) { const up = (k - 1) >> 1; if (heap[up][0] <= f) break; heap[k] = heap[up]; k = up }
        heap[k] = [f, m]
      }
    }
    // No way leads there.
    if (goal !== start && came[goal] < 0) return [to]
    const all = []
    for (let n = goal; n >= 0; n = came[n]) all.unshift(middle(n))
    const way = []
    for (let i = 0; i < all.length - 1;) { let k = all.length - 1; while (k > i + 1 && !straight(all[i], all[k])) k--; way.push(all[k]); i = k }
    return isOpen(to) ? [...way.slice(0, -1), to] : [...way, to]
  }
  /** Open places for several people next to each other, in front of the rooms. */
  function spread(n, around) {
    const open = []
    for (let i = 0; i < map.nx * map.nz; i++) { const m = middle(i); if (!map.shut[i] && m.z > 0.5 && m.z < LOBBY - 0.3 && m.x > 0.35 && m.x < place.w - 0.35 && !(Math.abs(m.x - place.you.x) < 1.9 && m.z < place.you.z) && !(Math.abs(m.x - place.you.x) < 0.7 && m.z > place.you.z)) open.push({ ...m, d: Math.hypot(m.x - around.x, m.z - around.z) + (m.z < place.you.z ? 2 : 0) }) }
    open.sort((a, b) => a.d - b.d)
    const all = []
    for (const p of open) { if (all.length === n) break; if (all.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > 0.95)) all.push(p) }
    while (all.length < n) all.push({ x: around.x, z: around.z })
    return all
  }

  // ---- Places and ways ----

  const spot = (r, i) => ({ x: r.x + LANE + (i % r.cols) * DESK + 0.98, z: r.z + 0.25 + Math.floor(i / r.cols) * DEEP })
  const slots = []
  /** Each of them has a screen, for as long as they are here. */
  function slotOf(id) {
    let n = slots.indexOf(id)
    if (n < 0) { n = slots.findIndex((x) => x === undefined); if (n < 0) n = slots.length; slots[n] = id }
    return n
  }
  const deskOf = (id) => { for (const r of rooms) { const i = r.agents.findIndex((a) => a.id === id); if (i >= 0) return { r, i, ...spot(r, i) } } }
  function homeOf(f) {
    if (f.you) return { x: place.you.x, z: place.you.z + 0.95, face: Math.PI }
    const s = deskOf(f.agent)
    if (!s) return { x: f.at.x, z: f.at.z, face: 0 }
    if (!f.helper) return { x: s.x, z: s.z + 1.2, face: Math.PI }
    const a = SEATS[f.seat] * Math.PI / 180
    return { x: s.x + 2.15 + Math.cos(a) * STOOL, z: s.z + 1.75 + Math.sin(a) * STOOL, face: Math.atan2(-Math.cos(a), -Math.sin(a)) }
  }
  /** From a desk to the space in front of all rooms. */
  function wayOut(s) {
    const lane = s.r.x + LANE / 2, front = s.r.z + s.r.d, aisle = Math.min(s.z + 3.15, front - 0.25)
    const way = [[s.x, aisle], [lane, aisle], [lane, front + 0.7]]
    if (s.r.line) way.push([-HALL / 2, front + 0.7], [-HALL / 2, 0.7])
    return way.map(([x, z]) => ({ x, z }))
  }
  const door = () => ({ x: place.w - 0.4, z: 0.75 })
  /** Around the round table, so that nobody walks through it. */
  function around(s, from, to = Math.PI) {
    const mid = { x: s.x + 2.15, z: s.z + 1.75 }, a = Math.atan2(from.z - mid.z, from.x - mid.x), d = a >= 0 ? to - a : -to - a, n = Math.max(1, Math.ceil(Math.abs(d) / 0.5))
    return Array.from({ length: n + 1 }, (_, i) => ({ x: mid.x + Math.cos(a + d * i / n) * 1.45, z: mid.z + Math.sin(a + d * i / n) * 1.45 }))
  }
  const beside = (s) => ({ x: s.x + 0.72, z: s.z + 1.45 })
  const atYou = (n, of) => ({ x: place.you.x + (n % 5 - (Math.min(of, 5) - 1) / 2) * 0.72, z: place.you.z - 0.92 - Math.floor(n / 5) * 0.65, face: 0 })
  const you = () => v(place.you.x - 0.78, 0.86, place.you.z)

  // ---- Everyone ----

  function enter(id, agent, helper, p = person(id)) {
    const c = colors(), look = { ...p, shirt: c[help.SHIRTS[p.shirt]] ?? c[p.shirt] ?? p.shirt, mouth: help.mix(p.skin, '#7a1f1f', 0.5), trousers: p.trousers ?? '#39435e' }
    look.cap = help.mix(look.shirt, '#000000', 0.25)
    const b = body(look, paint)
    const f = { id: helper ? `${agent}/${id}` : id, who: id, agent, helper, b, at: b.at.position, face: Math.PI, todo: [], pose: 'stand', step: 0, size: 1, joints: Object.fromEntries(JOINTS.map((j) => [j, 0])), y: 0.5, beat: p.h % 100, seat: 0, kind: 'rest', chair: seat(helper, look.shirt, c), mug: null }
    // A mug for the breaks.
    f.mug = new Heap().pipe(0.05, 0.1, '#f2f3f6', 0, 0, 0).pipe(0.042, 0.01, help.CUPS[p.drink ?? 'coffee'], 0, 0.094, 0).mesh(paint.solid)
    f.mug.position.set(0.02, -0.24, 0.06)
    f.mug.rotation.x = 2
    b.foreR.add(f.mug)
    f.bubble = new T.Sprite()
    f.bubble.scale.set(0.46, 0.5, 1)
    f.bubble.visible = false
    scene.add(b.at, f.bubble, f.chair)
    if (helper) {
      // A laptop on the table, in front of them.
      f.laptop = new T.Group()
      const parts = new Heap().box(0.34, 0.02, 0.24, '#aeb4c0', 0, 0, 0).box(0.34, 0.23, 0.015, '#aeb4c0', 0, 0.015, 0.14, { rx: 0.22 }).mesh(paint.solid)
      const s = display(0.3, 0.19, slotOf(f.id))
      s.position.set(0, 0.135, 0.128)
      s.rotation.set(0.22, Math.PI, 0, 'YXZ')
      s.rotation.x = -0.22
      f.laptop.add(parts, s)
      scene.add(f.laptop)
    }
    f.tag = document.createElement('button')
    f.tag.append(document.createElement('b'), document.createElement('span'))
    f.tag.onclick = () => go(agent, ...(helper ? [id] : []))
    f.tag.onpointerenter = f.tag.onfocus = () => { over = f.id; settled = 0 }
    f.tag.onpointerleave = f.tag.onblur = () => { if (over === f.id) over = '' }
    tags.append(f.tag)
    folk.set(f.id, f)
    return f
  }
  function seat(helper, color, c) {
    const h = new Heap(), leg = c.dark ? '#4a4f5c' : '#8b919e'
    if (helper) h.pipe(0.2, 0.08, color, 0, 0.38, 0).pipe(0.03, 0.38, leg, 0, 0, 0).pipe(0.17, 0.03, leg, 0, 0, 0)
    else chair(h, 0, 0, 0, c.chair, leg)
    return h.mesh(paint.solid)
  }
  function leave(f) {
    if (f.act) f.act.crew = f.act.crew.filter((x) => x !== f)
    scene.remove(f.b.at, f.bubble, f.chair)
    if (f.laptop) scene.remove(f.laptop)
    for (const o of [f.b.at, f.chair, f.laptop]) o?.traverse((m) => m.geometry?.dispose())
    f.tag.remove()
    folk.delete(f.id)
    slots[slots.indexOf(f.id)] = undefined
  }
  /** Puts someone where they belong, without a walk. */
  function put(f) {
    const h = f.away ? atYou(f.queue ?? 0, f.queues ?? 1) : homeOf(f)
    f.todo = []
    f.act = null
    f.homeward = false
    f.at.set(h.x, 0, h.z)
    f.face = h.face
    f.size = 1
    f.b.holds.clear()
    if (f.gone) leave(f)
  }

  const paper = (color) => new Heap().box(0.23, 0.014, 0.31, color, 0, 0, 0, { r: 0.004 }).box(0.15, 0.004, 0.02, help.mix(color, '#000000', 0.35), 0, 0.013, -0.08, { r: 0.001 }).box(0.15, 0.004, 0.02, help.mix(color, '#000000', 0.35), 0, 0.013, -0.02, { r: 0.001 }).box(0.09, 0.004, 0.02, help.mix(color, '#000000', 0.35), -0.03, 0.013, 0.04, { r: 0.001 }).mesh(paint.solid)
  const flying = new Set()
  /** A sheet goes through the air. with: it is folded into a plane, for a long way. */
  function fly(from, to, color, { after = 0, plane = false, then } = {}) {
    if (quiet()) return then?.()
    const mesh = plane ? new Heap().box(0.02, 0.05, 0.42, color, 0, 0, 0).box(0.19, 0.012, 0.38, color, -0.09, 0.045, -0.01, { rz: 0.16 }).box(0.19, 0.012, 0.38, color, 0.09, 0.045, -0.01, { rz: -0.16 }).mesh(paint.solid) : paper(color)
    mesh.visible = false
    scene.add(mesh)
    flying.add({ mesh, from: from.clone(), to: to.clone(), t: -after, long: plane ? Math.max(0.9, from.distanceTo(to) / 5.5) : 0.45, high: plane ? 1.1 : 0.35, plane, then })
  }
  const hands = (f) => v(f.at.x + Math.sin(f.face) * 0.35, 1.05, f.at.z + Math.cos(f.face) * 0.35)
  const desk = (f) => { const h = homeOf(f); return v(h.x + Math.sin(h.face) * 0.5, f.helper ? 0.76 : 0.8, h.z + Math.cos(h.face) * 0.5) }

  const walk = (...way) => ({ way: way.flat() })
  const wait = (s, pose, face) => ({ wait: s, pose, face })
  const run = (fn) => ({ run: fn })
  const take = (f, color) => run(() => { f.b.holds.clear(); f.b.holds.add(paper(color)) })
  const drop = (f) => run(() => f.b.holds.clear())
  const towards = (a, b) => Math.atan2(b.x - a.x, b.z - a.z)
  const quiet = () => calm.matches || !seen || !shown()
  /** Goes there around everything that stands in between. Where it starts is only known then. */
  const to = (where) => ({ to: where })

  /** Hands something to several helpers. They all sit at the same table, so one walk is enough. */
  function visit(f, helpers, color) {
    const s = deskOf(f.agent)
    if (!s || quiet()) return
    // From one helper to another it is only an arm's length.
    if (f.helper || f.away || f.todo.length > 6) return helpers.forEach((h, i) => fly(f.away ? you() : hands(f), desk(h), color, { after: i * 0.2, plane: !!f.away }))
    const stop = { x: s.x + 0.98, z: s.z + 1.75 }, face = towards(stop, { x: s.x + 2.15, z: s.z + 1.75 })
    f.todo.push(take(f, color), walk({ x: s.x + 0.5, z: s.z + 1.5 }, stop), wait(0.15, 'give', face), ...helpers.flatMap((h) => [run(() => fly(hands(f), desk(h), color)), wait(0.3, 'give', face)]), drop(f), wait(0.25, 'stand', face), walk({ x: s.x + 0.5, z: s.z + 1.5 }, homeOf(f)))
  }
  /** A helper is done: the result goes to whoever asked for it, and the helper goes home. */
  function report(f, to, n = 0) {
    f.gone = true
    const s = deskOf(f.agent)
    if (!s || quiet()) return put(f)
    const toAgent = !to?.helper, round = around(s, f.at)
    f.todo = [wait(0.3 + n * 0.6, 'stand'), take(f, HAND.done)]
    if (toAgent) f.todo.push(walk(round, beside(s)), wait(0.2, 'give', -Math.PI / 2 - 0.4), run(() => fly(hands(f), v(s.x + 0.45, 0.8, s.z + 0.6), HAND.done)), drop(f), wait(0.35, 'give', -Math.PI / 2 - 0.4))
    else f.todo.push(wait(0.2, 'give'), run(() => fly(hands(f), desk(to), HAND.done)), drop(f), wait(0.35, 'give'), walk(around(s, f.at)))
    f.todo.push(walk(wayOut({ ...s, x: s.x + 0.9 }), door()), { fade: 0 }, run(() => leave(f)))
  }
  function arrive(f, n = 0) {
    if (quiet()) return put(f)
    const s = deskOf(f.agent), h = homeOf(f), d = door()
    f.at.set(d.x, 0, d.z)
    f.size = 0
    f.hurry = true
    f.todo = [wait(n * 0.35, 'stand'), { fade: 1 }, walk(wayOut({ ...s, x: f.helper ? s.x + 0.9 : s.x }).reverse(), f.helper ? around(s, h).reverse() : [], h), run(() => { f.hurry = false })]
  }

  let stack = []
  /** Answers that nobody has read yet lie on your desk. */
  function pile(ids) {
    const before = new Set(stack.map((p) => p.id))
    for (const p of stack.filter((p) => !ids.includes(p.id))) { scene.remove(p.mesh); p.mesh.geometry.dispose() }
    stack = ids.map((id) => stack.find((p) => p.id === id) ?? { id, mesh: paper(HAND.done), turn: (person(id).h % 7 - 3) * 0.06 })
    stack.forEach((p, i) => { p.mesh.position.set(place.you.x - 0.78, 0.8 + i * 0.02, place.you.z); p.mesh.rotation.y = p.turn; if (!before.has(p.id)) scene.add(p.mesh) })
  }

  /** What is going on now. Everything that is different from before is played. */
  function update(next) {
    const agents = next.flatMap((r) => r.agents), before = new Map([...folk].map(([id, f]) => [id, { kind: f.kind, told: f.told }]))
    const first = !seen
    rooms = next.map((r) => ({ ...r, color: help.SHIRTS[help.hash(r.id) % 8] }))
    const key = JSON.stringify(rooms.map((r) => [r.id, r.agents.map((a) => a.id)]))
    const moved = key !== update.key || !place
    if (moved) { update.key = key; settle() }
    else for (const r of place.rooms) r.agents = rooms.find((x) => x.id === r.id).agents
    rooms = place.rooms
    const fresh = [], here = new Set()
    for (const a of agents) {
      let f = folk.get(a.id)
      if (!f) { f = enter(a.id, a.id, false); fresh.push(f) }
      f.data = a
      here.add(a.id)
      const kind = stateOf(a), was = before.get(a.id)
      f.kind = kind
      f.away = kind === 'needs' || kind === 'failed'
      const mine = [...folk.values()].filter((x) => x.agent === a.id && x.helper && !x.gone)
      const busy = a.subagents.filter((s) => s.working), started = new Map()
      for (const s of busy) {
        let h = folk.get(`${a.id}/${s.id}`)
        if (h?.gone) { leave(h); h = undefined }
        if (!h) {
          const free = SEATS.findIndex((_, i) => !mine.some((x) => x.seat === i))
          if (free < 0) continue
          h = enter(s.id, a.id, true)
          h.seat = free
          h.kind = 'work'
          mine.push(h)
          fresh.push(h)
          const from = busy.some((x) => x.id === s.parent) ? `${a.id}/${s.parent}` : a.id
          started.set(from, [...(started.get(from) ?? []), h])
        }
        h.data = s
      }
      // Its results, and then the new tasks.
      mine.filter((h) => !busy.some((s) => s.id === h.who)).forEach((h, i) => report(h, folk.get(`${a.id}/${h.data?.parent}`), i))
      for (const [from, all] of started) if (folk.get(from)) visit(folk.get(from), all, HAND.task)
      const told = a.told ? `${a.told.id}` : ''
      if (was && told && told !== f.told) { const h = folk.get(`${a.id}/${a.told.to}`); if (h && !h.gone) visit(f, [h], HAND.talk) }
      f.told = told
      if (was && was.kind !== kind && !fresh.includes(f)) f.changed = was.kind
    }
    for (const f of [...folk.values()]) if (!f.helper && !f.you && !here.has(f.id)) {
      for (const h of [...folk.values()]) if (h.helper && h.agent === f.id) leave(h)
      leave(f)
    }
    // Who needs you stands in front of your desk, in the order in which they came.
    const line = [...folk.values()].filter((f) => f.away).sort((a, b) => (a.since ??= performance.now() + a.beat / 1e6) - (b.since ??= performance.now() + b.beat / 1e6))
    for (const f of folk.values()) if (!f.away) f.since = undefined
    line.forEach((f, i) => {
      if (f.queue === i && f.queues === line.length && !f.changed) return
      const old = f.queue
      Object.assign(f, { queue: i, queues: line.length })
      if (f.changed || old === undefined || fresh.includes(f)) return
      if (quiet()) put(f); else f.todo.push(walk(atYou(i, line.length)))
    })
    let news = 0
    for (const f of folk.values()) {
      if (fresh.includes(f)) { if (first || moved || f.away) put(f); else arrive(f, news++); continue }
      const from = f.changed
      f.changed = undefined
      if (moved || !from) continue
      // They leave the coffee for it.
      const far = f.act || f.homeward
      if (far) { f.todo = []; f.act = null; f.homeward = false; f.b.holds.clear() }
      const s = deskOf(f.agent), home = homeOf(f), out = wayOut(s), went = from === 'needs' || from === 'failed'
      if (quiet()) { put(f); continue }
      if (f.away) {
        const at = atYou(f.queue, f.queues)
        f.todo.push(far ? to(() => at) : walk(out, { x: at.x, z: 0.7 }, at))
      } else {
        if (went) { fly(you(), hands(f), HAND.you, { then: () => {} }); f.todo.push(wait(0.45, 'give', 0), take(f, HAND.you), walk({ x: f.at.x, z: 0.7 }, [...out].reverse(), home), drop(f)) }
        // Someone who was at rest works again, so you have written something.
        else if (f.kind === 'work') fly(you(), desk(f), HAND.you, { plane: true })
        if (far) f.todo.push(to(() => homeOf(f)))
        else if (f.kind === 'answer') {
          const at = { x: place.you.x - 0.78, z: place.you.z - 0.8 }
          f.todo.push(take(f, HAND.done), walk(out, { x: at.x, z: 0.7 }, at), wait(0.2, 'give', 0), run(() => fly(hands(f), you(), HAND.done, { then: () => pile(answers()) })), drop(f), wait(0.4, 'give', 0), run(() => { if (!joins(f)) f.todo.push(walk({ x: at.x, z: 0.7 }, [...out].reverse(), home)) }))
        }
      }
      if (!f.away) f.queue = undefined
    }
    if (quiet() || moved) pile(answers()); else pile(stack.map((p) => p.id).filter((id) => answers().includes(id)))
    if (!seen) { seen = true; pile(answers()) }
    if (help.you() && !me) youAre()
    // Someone needs you, or brings you something.
    if (me && !resting && !meeting && line.length > waits) sitDown()
    waits = line.length
    settled = 0
    wake()
  }
  const answers = () => [...folk.values()].filter((f) => f.kind === 'answer').map((f) => f.id)

  /** Builds the rooms again and puts everyone in their place. */
  function settle(force = false) {
    place = arrange(rooms)
    place.you = { x: Math.max(1.9, Math.min(place.w - 1.9, place.w * 0.42)), z: LOBBY - 1.75 }
    rooms = place.rooms
    for (const r of rooms) for (const a of r.agents) slotOf(a.id)
    build()
    act = null
    for (const f of [...folk.values()]) if (f.you || deskOf(f.agent)) put(f)
    if (meeting) stage()
    else if (resting) perform3(resting, Infinity)
    pile(stack.map((p) => p.id))
    if (force || !view.moved) aim(!seen || force)
  }

  // ---- Moving ----

  function move(f, dt) {
    // What takes no time has no picture of its own.
    for (let n = 0; n < 5 && f.todo[0]?.run; n++) f.todo.shift().run()
    const s = f.todo[0], b = f.b
    let pose, face, speed = 0
    if (s?.to) { s.way = route(f.at, s.to()); s.to = undefined }
    if (s?.way) {
      let left = SPEED * dt * (f.hurry || f.todo.length > 5 ? 1.6 : 1)
      while (left > 0 && s.way.length) {
        const to = s.way[0], d = Math.hypot(to.x - f.at.x, to.z - f.at.z)
        if (d > 0.001) face = towards(f.at, to)
        if (d <= left) { f.at.set(to.x, 0, to.z); s.way.shift(); left -= d } else { f.at.x += (to.x - f.at.x) / d * left; f.at.z += (to.z - f.at.z) / d * left; left = 0 }
      }
      speed = 1
      pose = b.holds.children.length ? 'carry' : 'stand'
      if (!s.way.length) f.todo.shift()
    } else if (s?.wait !== undefined) {
      pose = s.pose
      face = s.face
      // What someone does is in at least one picture, also where the next one is only there after seconds.
      if (s.seen || pose === 'stand') s.wait -= dt
      s.seen = true
      if (s.wait <= 0) f.todo.shift()
    } else if (s?.stay) {
      pose = s.pose
      face = s.face
      // Whoever comes last still has time for a coffee.
      if (!s.came) { s.came = true; if (s.stay.ends !== Infinity) s.stay.ends = Math.max(s.stay.ends, time + 12) }
      if (time > s.stay.ends) f.todo.shift()
    } else if (s?.fade !== undefined) {
      f.size += Math.sign(s.fade - f.size) * Math.min(dt * 4, Math.abs(s.fade - f.size))
      if (f.size === s.fade) f.todo.shift()
    }
    const busy = f.todo.length > 0 || speed > 0, home = f.away ? atYou(f.queue ?? 0, f.queues ?? 1) : homeOf(f)
    if (f.you && !busy) ({ pose, face } = mind(f, dt))
    else if (!busy) {
      const to = f.helper || f.kind === 'work' ? home.face : 0.25
      face = f.away ? 0.1 : to
      pose = f.kind === 'needs' ? 'raise' : f.kind === 'failed' ? 'upset' : f.kind === 'work' ? (/^(Read|Open|View)/.test(f.data?.doing ?? '') ? 'read' : 'type') : f.kind === 'sleep' ? 'sleep' : 'coffee'
    }
    const quick = calm.matches ? 1 : Math.min(1, dt * 9)
    if (face !== undefined) f.face += turn(f.face, face) * quick
    f.beat += dt
    const want = POSES[pose ?? 'stand'], t = f.beat
    f.y += (want.y - f.y) * quick
    for (const j of JOINTS) {
      let to = want[j] ?? 0
      if (want.sits) { if (j === 'legL' || j === 'legR') to = -1.5; if (j === 'shinL' || j === 'shinR') to = 1.45 }
      f.joints[j] += (to - f.joints[j]) * quick
    }
    if (speed) f.step += dt * 11
    const swing = speed ? Math.sin(f.step) * 0.62 : 0, j = f.joints
    const tap = !calm.matches && pose === 'type' ? [Math.max(0, Math.sin(t * 17 + f.beat)), Math.max(0, Math.sin(t * 17 + 2.4))] : [0, 0]
    b.legL.rotation.x = j.legL + swing
    b.legR.rotation.x = j.legR - swing
    b.shinL.rotation.x = j.shinL + (speed ? Math.max(0, -Math.sin(f.step + 0.6)) * 0.7 : 0)
    b.shinR.rotation.x = j.shinR + (speed ? Math.max(0, Math.sin(f.step + 0.6)) * 0.7 : 0)
    const free = speed && pose === 'stand' ? swing * 0.8 : 0
    b.armL.rotation.x = j.armL - free
    b.armR.rotation.x = j.armR + free
    b.armR.rotation.z = pose === 'raise' && !calm.matches ? Math.sin(t * 5) * 0.16 : 0
    b.foreL.rotation.x = j.foreL + tap[0] * 0.13
    b.foreR.rotation.x = j.foreR + tap[1] * 0.13
    b.chest.rotation.x = j.chest + (calm.matches ? 0 : Math.sin(t * 1.6) * 0.012)
    b.chest.rotation.z = pose === 'stretch' && !calm.matches ? Math.sin(t * 1.3) * 0.28 : 0
    let down = 0
    if (!calm.matches && pose === 'squats') {
      // The knees go as far as the hips go down, so that the feet stay where they are.
      down = (1 - Math.cos((time + f.beat % 0.3) * 2.6)) * 0.1
      const bend = Math.acos(1 - down / 0.46)
      b.legL.rotation.x = b.legR.rotation.x = -bend
      b.shinL.rotation.x = b.shinR.rotation.x = bend * 2
    }
    // To the mouth and back.
    if (!calm.matches && (pose === 'sip' || pose === 'lounge' || pose === 'eat')) { const up = Math.max(0, Math.sin(t * (pose === 'eat' ? 1.9 : 0.8) + f.beat % 3) - 0.55) * 1.4; b.armR.rotation.x -= up * 0.75; b.foreR.rotation.x -= up * 0.75 }
    if (pose === 'tennis' && f.hit) { f.hit = Math.max(0, f.hit - dt * 3.4); b.armR.rotation.x -= Math.sin(f.hit * Math.PI) * 0.8; b.armR.rotation.y = Math.sin(f.hit * Math.PI) * 0.7 } else b.armR.rotation.y = 0
    b.head.rotation.x = j.head
    b.head.rotation.y = calm.matches || busy ? 0 : Math.sin(t * 0.5) * 0.13
    b.hips.position.y = f.y - down + (speed ? Math.abs(Math.cos(f.step)) * 0.035 : 0)
    b.at.rotation.y = f.face
    b.at.scale.setScalar(Math.max(0.001, f.size))
    f.mug.visible = pose === 'coffee' || pose === 'sip' || pose === 'lounge'
    if (f.meal) f.meal.visible = pose === 'eat'
    if (f.bat) f.bat.visible = pose === 'tennis'
    // The chair turns with whoever sits on it.
    const h = homeOf(f), sits = want.sits && near(f.at, h, 0.3)
    f.chair.position.set(h.x, 0, h.z)
    if (!f.helper) f.chair.rotation.y = sits ? f.face : f.chair.rotation.y
    if (f.laptop) {
      f.laptop.position.set(h.x + Math.sin(h.face) * 0.5, 0.735, h.z + Math.cos(h.face) * 0.5)
      f.laptop.rotation.y = h.face
      f.laptop.visible = !f.gone
      f.chair.visible = true
    }
    const kind = f.you ? (help.due() && !resting && !meeting && !f.todo.length && near(f.at, homeOf(f), 0.05) ? 'cup' : says3(f)) : f.act ? says3(f) : busy || f.helper ? '' : f.kind === 'needs' ? (/permission|approv/i.test(f.data?.waitingFor ?? '') ? 'permission' : 'needs') : ['failed', 'answer'].includes(f.kind) ? f.kind : ''
    f.bubble.visible = !!kind
    if (kind) { f.bubble.material = said(kind); f.bubble.position.set(f.at.x + 0.42, (want.sits ? 1.62 : 1.72) + (calm.matches ? 0 : Math.sin(t * 3) * 0.03), f.at.z) }
  }
  function moveSheets(dt) {
    for (const f of flying) {
      f.t += dt
      if (f.t < 0) continue
      const p = Math.min(1, f.t / f.long), e = p * p * (3 - 2 * p)
      f.mesh.visible = true
      f.mesh.position.lerpVectors(f.from, f.to, e)
      f.mesh.position.y += Math.sin(p * Math.PI) * f.high
      f.mesh.rotation.y = f.plane ? Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z) : p * 3
      if (f.plane) f.mesh.rotation.x = -Math.cos(p * Math.PI) * 0.5
      if (p === 1) { flying.delete(f); scene.remove(f.mesh); f.mesh.geometry.dispose(); f.then?.() }
    }
  }

  // ---- You, and what you do ----

  /** act: what is going on, with everyone in it. resting: a break, which only ends when you say so or its time is over. */
  let me = null, act = null, resting = '', waits = 0, time = 0, stood = 0, ball = null, ring = null
  /** You came, look different or left. */
  function youAre() {
    const look = help.you(), at = me && { x: me.at.x, z: me.at.z, face: me.face, todo: me.todo, act: me.act }
    if (me) leave(me)
    me = null
    if (!place) return
    if (look) {
      me = enter('you', 'you', false, look)
      Object.assign(me, { you: true, kind: 'you', data: { name: look.name } })
      me.tag.onclick = () => help.card()
      me.meal = new Heap().pipe(0.15, 0.02, '#f2f3f6', 0, 0, 0).add(pipe(0.1, 0.03), '#e8a33d', 0, 0.015, 0).ball(0.02, '#c2453a', 0.03, 0.035, 0.03).ball(0.02, '#c2453a', -0.04, 0.035, 0).mesh(paint.solid)
      me.meal.position.set(0, 0.1, 0.36)
      me.b.chest.add(me.meal)
      me.face = Math.PI
      const c = colors(), leg = c.dark ? '#4a4f5c' : '#8b919e', big = new Heap()
      scene.remove(me.chair)
      me.chair.geometry.dispose()
      chair(big, 0, 0, 0, c.needs, leg, 1.12)
      me.chair = big.mesh(paint.solid)
      me.chair.rotation.y = Math.PI
      scene.add(me.chair)
      if (at) { me.at.set(at.x, 0, at.z); Object.assign(me, { face: at.face, todo: at.todo, act: at.act }); if (act) act.crew = act.crew.map((f) => (f.you ? me : f)); if (act && !act.crew.includes(me) && at.act) act.crew.unshift(me) } else put(me)
    }
    // The chair and the name on the floor belong to the room.
    if (sitter() !== built) { build(); pile(stack.map((p) => p.id)) }
    settled = 0
    wake()
  }
  /** Who has time, the closest first. */
  const free = () => [...folk.values()].filter((f) => !f.you && !f.helper && !f.away && !f.act && (!f.todo.length || f.homeward) && ['rest', 'sleep', 'answer'].includes(f.kind)).sort((a, b) => Math.hypot(a.at.x - me.at.x, a.at.z - me.at.z) - Math.hypot(b.at.x - me.at.x, b.at.z - me.at.z))
  /** The one that was clicked, else the closest one. */
  let chosen = null
  const nearest = (id) => chosen?.id === id && things.includes(chosen) ? chosen : things.filter((t) => t.id === id).sort((a, b) => Math.hypot(a.x - place.you.x, a.z - place.you.z) - Math.hypot(b.x - place.you.x, b.z - place.you.z))[0]
  /** Around the coffee, so that everyone sees everyone. */
  const CIRCLE = [170, 10, 250, 300, 90]
  const atCoffee = (t, n) => { const a = CIRCLE[n] * Math.PI / 180, mid = { x: Math.max(0.95, Math.min(place.w - 0.95, t.x)), z: t.z + 1.12 }; return { x: mid.x + Math.cos(a) * 0.62, z: mid.z + Math.sin(a) * 0.56, face: Math.atan2(-Math.cos(a), -Math.sin(a)) } }
  const COFFEES = CIRCLE.length
  /** They go there, do it until it is over, and go back. */
  function takePart(f, where, pose) {
    const mine = act
    f.act = mine
    if (f.homeward) f.todo = []
    f.homeward = false
    if (!mine.crew.includes(f)) mine.crew.push(f)
    const stay = { stay: mine, pose, face: where.face }, end = run(() => { f.act = null; f.homeward = true })
    if (calm.matches) { f.at.set(where.x, 0, where.z); f.face = where.face; f.todo = [stay, end, run(() => put(f))] } else f.todo.push(to(() => where), stay, end, ...back(f))
  }
  const back = (f) => [to(() => homeOf(f)), run(() => { f.homeward = false })]
  function stopAll() {
    if (!act) return
    act.ends = -1
    for (const f of act.crew) if (f.todo.some((t) => t.stay === act)) { f.todo = f.todo.filter((t) => t.stay !== act); f.act = null; if (f !== me) { f.todo = back(f); f.homeward = true } }
    act = null
  }
  /** Back to the chair. */
  function sitDown() {
    stopAll()
    if (!me || (!me.todo.length && near(me.at, homeOf(me), 0.05))) return
    if (calm.matches) return put(me)
    me.act = null
    me.todo = [to(() => homeOf(me))]
    wake()
  }
  /** Does one of these for so many seconds. What it gives back says why not. */
  function perform3(what, seconds = 26) {
    if (!me || !place) return
    resting = seconds === Infinity ? what : ''
    wake()
    if (what === 'desk' || what === 'rest') return sitDown()
    const t = { coffee: nearest('coffee'), sofa: nearest('sofa'), eat: nearest('sofa'), tennis: nearest('tennis') }[what]
    if ((what === 'tennis' || what === 'sofa') && !t) return 'none'
    if (what === 'tennis' && !free().length) return 'nobody'
    sitDown()
    me.todo = []
    if (what === 'walk') return
    if (what === 'eat' && !t) return
    if (what === 'cat') return petCat()
    act = { what, ends: seconds === Infinity ? Infinity : time + seconds, crew: [] }
    const mates = free()
    if (what === 'coffee') { act.at = t; takePart(me, atCoffee(t, 0), 'sip'); mates.slice(0, 3).forEach((f) => takePart(f, atCoffee(t, act.crew.length), 'sip')) }
    else if (what === 'sofa' || what === 'eat') { takePart(me, { x: t.x - 0.42, z: t.z, face: 0.12 }, what === 'eat' ? 'eat' : 'lounge'); if (mates[0]) takePart(mates[0], { x: t.x + 0.42, z: t.z, face: -0.12 }, 'lounge') }
    else if (what === 'tennis') { takePart(me, { x: t.x - 1.62, z: t.z + 0.1, face: Math.PI / 2 }, 'tennis'); takePart(mates[0], { x: t.x + 1.62, z: t.z - 0.1, face: -Math.PI / 2 }, 'tennis'); act.at = t; for (const f of act.crew) bat(f) }
    else { const at = spread(what === 'eyes' ? 1 : 1 + Math.min(4, mates.length), { x: Math.min(place.w - 0.8, place.you.x + 1.9), z: LOBBY - 1 }); [me, ...mates.slice(0, at.length - 1)].forEach((f, i) => takePart(f, { ...at[i], face: 0.15 }, what)) }
  }
  function bat(f) {
    if (f.bat) return
    f.bat = new Heap().pipe(0.1, 0.02, colors().red, 0, 0, 0).box(0.03, 0.02, 0.12, '#c99762', 0, 0, -0.14).mesh(paint.solid)
    f.bat.position.set(0, -0.27, 0.16)
    f.bat.rotation.z = Math.PI / 2
    f.b.foreR.add(f.bat)
  }
  /** Someone brought an answer. They have a coffee before they go back, and you come along unless someone needs you. */
  function joins(f) {
    if (!me || quiet() || resting || (act && act.what !== 'coffee')) return false
    if (!act) {
      const t = nearest('coffee')
      if (!t || [...folk.values()].some((x) => x.away)) return false
      act = { what: 'coffee', at: t, ends: time + 20, crew: [] }
      me.todo = []
      takePart(me, atCoffee(t, 0), 'sip')
    }
    const n = CIRCLE.findIndex((_, i) => i && !act.crew.some((x) => x.spot === i))
    if (act.crew.length >= COFFEES || n < 0) return false
    f.spot = n
    takePart(f, atCoffee(act.at, n), 'sip')
    return true
  }
  function goThere(p) {
    stopAll()
    const at = middle(closest(p)), there = isOpen(p) ? p : at
    stood = 0
    me.act = null
    if (calm.matches) { me.at.set(there.x, 0, there.z); return wake() }
    me.todo = [to(() => there)]
    if (ring) scene.remove(ring.mesh)
    ring = { mesh: new T.Mesh(pipe(0.24, 0.012, 0.24, 28), new T.MeshBasicMaterial({ color: colors().needs, transparent: true, opacity: 0.6, depthWrite: false })), t: 0 }
    ring.mesh.position.set(there.x, 0.03, there.z)
    scene.add(ring.mesh)
    wake()
  }
  function petCat() {
    const p = cat.at.position, there = { x: p.x + 0.42, z: p.z + 0.1 }
    cat.happy = time + 8
    stopAll()
    me.act = null
    const face = towards(there, p)
    if (calm.matches) return
    me.todo = [to(() => there), run(() => { cat.happy = time + 5 }), wait(4, 'pet', face), to(() => homeOf(me))]
  }
  /** What you do while nothing else is going on. */
  function mind(f, dt) {
    const home = homeOf(f)
    if (resting === 'walk' && !calm.matches) {
      // Anywhere that is open, and a short stop now and then.
      const all = Array.from({ length: 12 }, () => Math.floor(Math.random() * map.shut.length)).filter((n) => !map.shut[n]).map(middle)
      if (all.length) f.todo.push(to(() => all[0]), wait(0.6, 'stand'))
      return { pose: 'stand', face: f.face }
    }
    if (!near(f.at, home, 0.05)) {
      // You stand where you were sent, and go back after a while.
      if ((stood += dt) > 25) sitDown()
      return { pose: 'stand', face: stood > 0.6 ? 0.2 : f.face }
    }
    if (resting) return { pose: resting === 'rest' ? 'sleep' : 'eat', face: resting === 'eat' ? 0.3 : home.face }
    return { pose: waits || f.beat % 50 > 32 ? 'coffee' : 'type', face: home.face }
  }
  /** At the coffee they talk, one after the other. */
  function says3(f) {
    const a = f.act
    if (a?.what !== 'coffee' || a.crew.length < 2 || !a.crew.every((x) => x.todo[0]?.stay)) return ''
    return a.crew[Math.floor(time / 2.4) % a.crew.length] === f ? 'dots' : ''
  }
  /** The ball of table tennis, and the mark where you go. */
  function play(dt) {
    if (act && time > act.ends) act = null
    if (ring && (ring.t += dt) > 0.7) { scene.remove(ring.mesh); ring.mesh.material.dispose(); ring = null } else if (ring) { ring.mesh.scale.setScalar(1 + ring.t); ring.mesh.material.opacity = 0.6 * (1 - ring.t / 0.7) }
    const on = act?.what === 'tennis' && act.crew.length === 2 && act.crew.every((f) => f.todo[0]?.stay)
    if (!ball && on) { ball = { mesh: new Heap().ball(0.035, '#ffffff', 0, -0.035, 0).mesh(paint.solid), t: 0, from: 0.1, to: -0.2 }; scene.add(ball.mesh) }
    if (!ball) return
    ball.mesh.visible = on
    if (!on) return
    const before = Math.floor(ball.t)
    ball.t += dt * 1.25
    const n = Math.floor(ball.t), p = ball.t - n, dir = n % 2 ? -1 : 1
    if (n !== before) { act.crew[n % 2].hit = 1; ball.from = ball.to; ball.to = Math.random() * 0.8 - 0.4 }
    const q = p < 0.68 ? p / 0.68 : (p - 0.68) / 0.32
    ball.mesh.position.set(act.at.x - dir * (1.3 - 2.6 * p), 0.78 + (p < 0.68 ? 0.2 * (1 - q) + Math.sin(q * Math.PI) * 0.22 : Math.sin(q * Math.PI * 0.62) * 0.24), act.at.z + ball.from + (ball.to - ball.from) * p)
  }
  /** What a thing is called, and what a click on it does. */
  const nameOf = (t) => t.id === 'desk' ? (me ? 'Your desk' : 'Your chair is empty. Create your character') : t.id === 'cat' ? 'Pet the cat' : me ? help.doesOf(t.id) : { coffee: 'Coffee', sofa: 'Sofa', tennis: 'Table tennis' }[t.id]
  function label3(t) {
    t.tag = document.createElement('button')
    t.tag.className = 'thing'
    t.tag.append(document.createElement('b'))
    t.tag.firstChild.textContent = nameOf(t)
    t.tag.onfocus = () => { over = t.id; settled = 0; wake() }
    t.tag.onblur = () => { if (over === t.id) over = '' }
    t.tag.onclick = () => {
      if (t.id === 'cat') { if (me) perform3('cat'); else cat.happy = time + 5; return wake() }
      if (!me || t.id === 'desk') return help.card()
      if (resting) return help.card()
      chosen = t
      help.perform(t.id)
      chosen = null
    }
    tags.append(t.tag)
  }
  /** While you choose how you look, you stand in front of everyone and the view comes to you. */
  function meet(on) {
    if (on === !!meeting) return
    if (on) {
      meeting = { ...view }
      if (!me) youAre()
      stopAll()
      stage()
    } else {
      Object.assign(view, meeting, { far: view.far })
      meeting = null
      if (me) { me.todo = []; if (help.you()) sitDown() }
    }
    fit.hidden = !view.moved || !!meeting
    settled = 0
    wake()
  }
  function stage() {
    const [at] = spread(1, { x: Math.min(place.w - 1, place.you.x + 1.7), z: LOBBY - 0.9 })
    me.act = null
    me.todo = [{ wait: Infinity, pose: 'sip', face: 0.12 }]
    me.at.set(at.x, 0, at.z)
    me.face = 0.12
    lookAtYou()
  }
  function lookAtYou() { if (me) Object.assign(view, { az: 0.16, el: 0.2, x: me.at.x, z: me.at.z, y: 0.72, zoom: view.far / 4.6 }) }

  // ---- The cat ----

  const cat = (() => {
    const at = new T.Group(), fur = '#e59a4c', dim = '#b8702f'
    const trunk = new Heap().box(0.17, 0.17, 0.4, fur, 0, 0.12, 0, { r: 0.07 }).mesh(paint.solid)
    const head = new Heap().box(0.2, 0.18, 0.17, fur, 0, 0, 0, { r: 0.06 }).box(0.06, 0.08, 0.04, dim, -0.065, 0.15, 0, { r: 0.015 }).box(0.06, 0.08, 0.04, dim, 0.065, 0.15, 0, { r: 0.015 }).box(0.025, 0.035, 0.01, '#1c1a1f', -0.045, 0.09, 0.083, { r: 0.004 }).box(0.025, 0.035, 0.01, '#1c1a1f', 0.045, 0.09, 0.083, { r: 0.004 }).box(0.03, 0.02, 0.01, '#e8878f', 0, 0.055, 0.086, { r: 0.004 }).mesh(paint.solid)
    const tail = new T.Group(), legs = []
    tail.add(new Heap().box(0.05, 0.3, 0.05, dim, 0, 0, 0, { r: 0.02 }).mesh(paint.solid))
    tail.position.set(0, 0.24, -0.19)
    head.position.set(0, 0.24, 0.22)
    for (const [x, z] of [[-0.055, 0.14], [0.055, 0.14], [-0.055, -0.14], [0.055, -0.14]]) { const l = new T.Group(); l.position.set(x, 0.14, z); l.add(new Heap().box(0.05, 0.15, 0.05, fur, 0, -0.14, 0, { r: 0.02 }).mesh(paint.solid)); legs.push(l); at.add(l) }
    at.add(trunk, head, tail)
    scene.add(at)
    return { at, head, tail, legs, step: 0, face: 0, way: [], next: 0, happy: 0 }
  })()
  const purr = new T.Sprite()
  purr.scale.set(0.3, 0.33, 1)
  purr.visible = false
  scene.add(purr)
  /** It stays in front of the rooms: with who needs you, or on its way. */
  function moveCat(dt, now) {
    if (!place) return
    const p = cat.at.position, first = [...folk.values()].find((f) => f.away && !f.todo.length)
    // It waits while you are on your way to it, however far that is.
    purr.visible = time < cat.happy || !!me?.todo.some((s) => s.pose === 'pet')
    if (purr.visible) { cat.way = []; cat.next = Math.max(cat.next, now + 2000); purr.material = said('heart'); purr.position.set(p.x + 0.1, (me?.todo[0]?.pose === 'pet' ? 1.45 : 0.75) + Math.sin(time * 4) * 0.04, p.z) }
    else
    if (first) { const to = { x: first.at.x + 0.5, z: first.at.z - 0.05 }; if (!near(cat.goal ?? p, to, 0.1)) { cat.goal = to; cat.way = [to] } } else if (now > cat.next) {
      cat.next = now + 9000 + Math.random() * 14000
      cat.goal = { x: 0.7 + Math.random() * (place.w - 1.4), z: 0.55 + Math.random() * 0.35 }
      cat.way = [{ x: p.x, z: 0.7 }, cat.goal]
    }
    if (calm.matches || !cat.placed) { cat.placed = true; const to = cat.goal ?? { x: 1, z: 0.8 }; p.set(to.x, 0, to.z); cat.way = [] }
    const to = cat.way[0]
    if (to) {
      const d = Math.hypot(to.x - p.x, to.z - p.z), go = Math.min(d, dt * 1.3)
      if (d < 0.02) cat.way.shift()
      else { p.x += (to.x - p.x) / d * go; p.z += (to.z - p.z) / d * go; cat.face += turn(cat.face, towards(p, to)) * Math.min(1, dt * 8) }
      cat.step += dt * 13
    } else cat.face += turn(cat.face, 0.3) * Math.min(1, dt * 4)
    cat.at.rotation.y = cat.face
    cat.at.rotation.x = 0
    cat.legs.forEach((l, i) => { l.rotation.x = to ? Math.sin(cat.step + (i % 3 ? Math.PI : 0)) * 0.6 : 0 })
    cat.tail.rotation.set(-0.5, 0, calm.matches ? 0 : Math.sin(now / 420) * 0.35)
  }

  // ---- The view ----

  const view = { ...front(1), zoom: 1, x: 0, z: 0, y: 0.4, moved: false }
  const eye = { ...front(1), far: 20, x: 0, z: 0, y: 0.4 }
  /** Where the view was before you looked at yourself. */
  let meeting = null
  /** From how far everything is in sight. */
  function whole(place, { az, el }) {
    const left = place.side ? -HALL : 0, mid = v((place.w + left) / 2, 0.4, (LOBBY + place.back) / 2)
    const dir = v(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)), right = v(Math.cos(az), 0, -Math.sin(az)), up = dir.clone().cross(right)
    const tan = Math.tan(camera.fov * Math.PI / 360)
    const corners = [left - 0.3, place.w + 0.3].flatMap((x) => [place.back - 0.1, LOBBY + 0.3].flatMap((z) => [-0.2, z < 0 ? HIGH + 0.2 : 0.5].map((y) => v(x, y, z).sub(mid))))
    // Twice, because the middle of the picture is not the middle of the floor.
    let shift = v(0, 0, 0), far = 1
    for (let i = 0; i < 6; i++) {
      let lo = [1e9, 1e9], hi = [-1e9, -1e9]
      far = 1
      for (const c of corners) { const p = c.clone().sub(shift), depth = p.dot(dir); far = Math.max(far, Math.abs(p.dot(right)) / (tan * camera.aspect * 0.97) + depth, Math.abs(p.dot(up)) / (tan * 0.96) + depth) }
      for (const c of corners) { const p = c.clone().sub(shift), d = far - p.dot(dir), a = p.dot(right) / d, b = p.dot(up) / d; lo = [Math.min(lo[0], a), Math.min(lo[1], b)]; hi = [Math.max(hi[0], a), Math.max(hi[1], b)] }
      shift = shift.add(right.clone().multiplyScalar((lo[0] + hi[0]) / 2 * far)).add(v(-Math.sin(az), 0, -Math.cos(az)).multiplyScalar((lo[1] + hi[1]) / 2 * far / Math.max(0.3, Math.sin(el))))
    }
    return { x: mid.x + shift.x, z: mid.z + shift.z, far }
  }
  function aim(now) {
    if (!place || !box.clientWidth) return
    if (!view.moved) { const at = front(camera.aspect), { x, z } = whole(place, at); Object.assign(view, at, { zoom: 1, x, z }) }
    view.far = whole(place, view).far
    if (meeting) lookAtYou()
    if (now) Object.assign(eye, { az: view.az, el: view.el, far: view.far / view.zoom, x: view.x, y: view.y, z: view.z })
    fit.hidden = !view.moved || !!meeting
    settled = 0
    wake()
  }
  function look(dt) {
    const k = calm.matches ? 1 : Math.min(1, dt * 10)
    const to = { az: view.az, el: view.el, far: view.far / view.zoom, x: view.x, y: view.y, z: view.z }
    let moving = false
    for (const key in to) { const d = to[key] - eye[key]; if (Math.abs(d) > 0.0005) moving = true; eye[key] += d * k }
    camera.position.set(eye.x + Math.sin(eye.az) * Math.cos(eye.el) * eye.far, 0.4 + Math.sin(eye.el) * eye.far, eye.z + Math.cos(eye.az) * Math.cos(eye.el) * eye.far)
    camera.position.y += eye.y - 0.4
    camera.near = Math.max(0.5, eye.far - 45)
    camera.far = eye.far + 60
    camera.lookAt(eye.x, eye.y, eye.z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    return moving
  }
  /** Not closer than one desk with its round table. */
  const most = () => Math.max(1.5, view.far / (meeting ? 3 : 9))
  const change = (d) => {
    Object.assign(view, d)
    view.az = Math.max(-1.15, Math.min(1.15, view.az))
    view.el = Math.max(0.22, Math.min(1.45, view.el))
    view.zoom = Math.max(0.7, Math.min(most(), view.zoom))
    const left = place.side ? -HALL : 0
    view.x = Math.max(left, Math.min(place.w, view.x))
    view.z = Math.max(place.back, Math.min(LOBBY, view.z))
    view.moved = true
    fit.hidden = !!meeting
    wake()
  }
  /** Where on the floor this point of the window is. */
  function floor(px, py, high = 0.4) {
    const p = v(px / box.clientWidth * 2 - 1, 1 - py / box.clientHeight * 2, 0.5).unproject(camera).sub(camera.position), t = (high - camera.position.y) / p.y
    return { x: camera.position.x + p.x * t, z: camera.position.z + p.z * t }
  }
  function closer(by, px, py) {
    const zoom = Math.max(0.7, Math.min(most(), view.zoom * by)), at = floor(px, py), part = 1 - view.zoom / zoom
    change({ zoom, x: view.x + (at.x - view.x) * part, z: view.z + (at.z - view.z) * part })
  }
  let drag = null
  // What you press counts, also when it has walked on before you let go.
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, far: 0, pan: e.button === 2 || e.shiftKey, on: pointed(e) }; canvas.setPointerCapture(e.pointerId) })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) { const f = pointed(e); canvas.style.cursor = f ? 'pointer' : ''; if ((f?.id ?? '') !== over) { over = f?.id ?? ''; settled = 0; wake() } return }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    drag.far += Math.abs(dx) + Math.abs(dy)
    Object.assign(drag, { x: e.clientX, y: e.clientY })
    if (drag.far < 4) return
    if (!drag.pan) return change({ az: view.az - dx * 0.006, el: view.el + dy * 0.005 })
    const m = eye.far * Math.tan(camera.fov * Math.PI / 360) * 2 / box.clientHeight, down = dy * m / Math.sin(view.el)
    change({ x: view.x - Math.cos(view.az) * dx * m - Math.sin(view.az) * down, z: view.z + Math.sin(view.az) * dx * m - Math.cos(view.az) * down })
  })
  canvas.addEventListener('pointerup', (e) => {
    const click = drag && drag.far < 4 && !drag.pan, f = drag?.on
    drag = null
    if (!click || meeting) return
    if (f) return f.tag.click()
    const r = box.getBoundingClientRect(), p = floor(e.clientX - r.left, e.clientY - r.top, 0)
    if (me && !resting && p.x > map.left && p.x < place.w && p.z > place.back && p.z < LOBBY) goThere(p)
  })
  canvas.addEventListener('pointerleave', () => { if (!drag && over) { over = ''; settled = 0 } })
  box.addEventListener('wheel', (e) => { e.preventDefault(); const r = box.getBoundingClientRect(); closer(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022)), e.clientX - r.left, e.clientY - r.top) }, { passive: false })
  canvas.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const by = { ArrowLeft: { az: view.az - 0.15 }, ArrowRight: { az: view.az + 0.15 }, ArrowUp: { el: view.el + 0.1 }, ArrowDown: { el: view.el - 0.1 }, '+': { zoom: view.zoom * 1.25 }, '=': { zoom: view.zoom * 1.25 }, '-': { zoom: view.zoom / 1.25 } }[e.key]
    if (e.key === '0') fit.click()
    else if (by) change(by)
    else return
    e.preventDefault()
  })
  const flatten = (p) => { const q = p.clone().project(camera); return { x: (q.x + 1) / 2 * box.clientWidth, y: (1 - q.y) / 2 * box.clientHeight } }
  function under(e) {
    const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    let best, how = 1
    for (const f of folk.values()) {
      const a = flatten(v(f.at.x, 0.05, f.at.z)), b = flatten(v(f.at.x, 1.45, f.at.z)), high = Math.max(14, a.y - b.y), d = Math.hypot((x - (a.x + b.x) / 2) / (high * 0.42), (y - (a.y + b.y) / 2) / (high * 0.62))
      if (d < how) { how = d; best = f }
    }
    return best
  }
  /** What can be clicked and is no person: the coffee, the sofa, the table, your desk and the cat. */
  function thingAt(e) {
    const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    let best, size = Infinity
    for (const t of things) {
      const [x0, y0, z0, x1, y1, z1] = t.id === 'cat' ? [cat.at.position.x - 0.25, 0, cat.at.position.z - 0.3, cat.at.position.x + 0.25, 0.5, cat.at.position.z + 0.3] : t.box
      const all = [x0, x1].flatMap((a) => [y0, y1].flatMap((b) => [z0, z1].map((c) => flatten(v(a, b, c)))))
      const left = Math.min(...all.map((p) => p.x)), right = Math.max(...all.map((p) => p.x)), top = Math.min(...all.map((p) => p.y)), low = Math.max(...all.map((p) => p.y))
      if (x >= left && x <= right && y >= top && y <= low && (right - left) * (low - top) < size) { best = t; size = (right - left) * (low - top) }
    }
    return best
  }

  /** The cat often sits right next to someone. Then the one whose middle is closer counts. */
  function pointed(e) {
    const f = under(e), t = thingAt(e)
    if (!f || t?.id !== 'cat') return f ?? t
    const r = box.getBoundingClientRect(), far = (at, y) => { const p = flatten(v(at.x, y, at.z)); return Math.hypot(e.clientX - r.left - p.x, e.clientY - r.top - p.y) }
    return far(cat.at.position, 0.2) < far(f.at, 0.75) ? t : f
  }

  // ---- Names ----

  let over = '', settled = 0
  const RANK = { needs: 0, failed: 0, answer: 1, work: 2, rest: 3, sleep: 3, you: 4 }
  /** Names never lie over each other. Who needs you comes first, and helpers have one when there is room for it. */
  function name(full) {
    const taken = [], w = box.clientWidth, high = box.clientHeight
    // Far away, short names: what everyone does is in their tooltip, and in the header.
    if (full) tags.classList.toggle('short', high / eye.far < 21 || w < 420)
    const all = [...folk.values()].sort((a, b) => (b.id === over) - (a.id === over) || (!!a.helper - !!b.helper) || RANK[a.kind] - RANK[b.kind])
    for (const f of all) {
      // Under someone at a desk, where only floor is. Above their head it would hide the screen.
      const low = !f.away && !f.helper && !f.you && !f.act, p = flatten(low ? v(f.at.x, 0.1, f.at.z + 0.4) : v(f.at.x, f.bubble.visible ? 2 : 1.6, f.at.z))
      if (full) {
        const text = f.you ? 'Click to see what you can do' : f.helper ? (f.gone ? 'Is done' : 'Subagent') : says(f.data, f.kind), title = f.data?.name ?? ''
        const [b, s] = f.tag.children
        if (b.textContent !== title) b.textContent = title
        if (s.textContent !== text) s.textContent = text
        f.tag.title = `${title}\n${text}`
        const kind = `${f.helper ? 'helper ' : ''}${f.kind}${f.id === over ? ' over' : ''}`
        if (f.tag.className !== kind) f.tag.className = kind
        f.wide = f.tag.offsetWidth
        f.tall = f.tag.offsetHeight
      }
      const x = Math.max(4, Math.min(w - f.wide - 4, p.x - f.wide / 2)), top = low ? p.y : p.y - f.tall
      let y = top - (f.lift ?? 0)
      if (full) {
        const hit = (r) => taken.some((o) => o[0] < r[2] && o[2] > r[0] && o[1] < r[3] && o[3] > r[1]), at = (y) => [x - 2, y - 1, x + f.wide + 2, y + f.tall + 1]
        // Those who stand at your desk are close to each other: their names go one above the other.
        f.lift = 0
        while (f.away && f.lift < 4 * f.tall && hit(at(top - f.lift))) f.lift += f.tall + 3
        y = top - f.lift
        const r = at(y)
        f.named = f.id === over || document.activeElement === f.tag || (p.x > -20 && p.x < w + 20 && y > -4 && y < high && !f.you && !meeting && (!f.helper || view.zoom > 1.9 || eye.far < 15) && !hit(r))
        if (f.named) taken.push(r)
        f.tag.style.opacity = f.named ? 1 : 0
        f.tag.style.pointerEvents = f.named ? 'auto' : 'none'
      }
      f.tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    }
    for (const t of things) {
      const is = t.id === over && act?.what !== t.id && !(t.id === 'cat' && purr.visible), at = t.id === 'cat' ? v(cat.at.position.x, 0.6, cat.at.position.z) : v((t.box[0] + t.box[3]) / 2, t.box[4] + 0.1, (t.box[2] + t.box[5]) / 2)
      if (t.tag.classList.contains('over') !== is) t.tag.classList.toggle('over', is)
      if (!is && document.activeElement !== t.tag) continue
      const text = nameOf(t), b = t.tag.firstChild
      if (b.textContent !== text) b.textContent = text
      const p = flatten(at)
      t.tag.style.transform = `translate(${Math.round(Math.max(4, Math.min(w - t.tag.offsetWidth - 4, p.x - t.tag.offsetWidth / 2)))}px, ${Math.round(Math.max(2, p.y - t.tag.offsetHeight))}px)`
    }
  }

  // ---- Drawing ----

  const shown = () => !document.hidden && document.body.clientWidth > 0 && !box.hidden
  let last = 0, asked = 0, ticks = 0, stopped = false
  // How long one picture takes until it is there, in milliseconds. drawing: the one that is not there yet.
  let takes = 0, before = 0, drawing = null, slow = 0, level = weak ? 1 : 3
  /** Only one picture at a time, and most of the time is left for everything else on this computer. */
  function ready(now) {
    if (drawing) {
      const took = Math.min(1000, Math.max(0, performance.now() - drawing.from))
      if (context.getSyncParameter(drawing.sync, context.SYNC_STATUS) !== context.SIGNALED && performance.now() - drawing.from < 5000) return false
      // One that took long can have another reason, for example a computer that slept. Two in a row have not.
      takes += (Math.min(took, before) - takes) * (takes ? 0.3 : 1)
      before = took
      done()
      // It stays slow: a simpler picture, for as long as this office is open.
      slow = takes > 60 ? slow + (takes > 250 ? 3 : 1) : 0
      if (slow > 4 && level) { level--; slow = takes = 0; size() }
    }
    return now - last >= Math.max(frame.lively ? 30 : 62, takes + Math.max(0, takes - 35) * 3)
  }
  const done = () => { if (drawing) context.deleteSync(drawing.sync); drawing = null }
  function wake() { if (!asked && !stopped) asked = requestAnimationFrame(frame) }
  function frame(now) {
    asked = 0
    if (stopped) return
    if (!shown() || !place) { last = 0; done(); return void setTimeout(wake, 500) }
    // Half of what a screen can show is enough for this, and a quarter while everyone only sits. It saves power.
    if (!ready(now)) return wake()
    // Without a graphics card a picture can take seconds. The time in the office goes on as on the clock.
    const dt = Math.min(4, last ? (now - last) / 1000 : 0.016)
    last = now
    time += dt
    for (const f of [...folk.values()]) move(f, dt)
    play(dt)
    moveSheets(dt)
    moveCat(dt, now)
    const moving = look(dt)
    frame.lively = moving || !!drag || flying.size > 0 || cat.way.length > 0 || !!ring || [...folk.values()].some((f) => f.todo.length && (!f.todo[0].stay || /^(squats|stretch|tennis)$/.test(f.todo[0].pose)))
    if (now - (frame.screens ?? 0) > 125) {
      frame.screens = now
      ticks++
      for (const f of folk.values()) {
        const n = slots.indexOf(f.id), x = n % ACROSS * TILE[0], y = Math.floor(n / ACROSS) % ACROSS * TILE[1]
        if (n >= 0) screen(pixels, x, y, ...TILE, f.data ?? { id: f.id }, f.helper ? 'work' : f.kind, ticks)
      }
      for (const r of rooms) if (!r.agents.length && slots.includes(r.id)) screen(pixels, slots.indexOf(r.id) * TILE[0], 0, ...TILE, { id: r.id }, 'rest', ticks)
      shows.needsUpdate = true
      if (ticks % 8 === 1) { sky(air, outside.width, outside.height, ticks); view2.needsUpdate = true }
    }
    name(moving || now - settled > 300)
    if (moving || now - settled > 300) settled = now
    renderer.render(scene, camera)
    drawing = { sync: context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0), from: performance.now() }
    context.flush()
    // Without movement one picture in a while is enough.
    if (calm.matches && !moving) setTimeout(wake, 1000); else wake()
  }
  function size() {
    if (!box.clientWidth || !box.clientHeight) return
    renderer.setPixelRatio(Math.min(LOOKS[level].dots, devicePixelRatio))
    sun.castShadow = !!LOOKS[level].shadow
    renderer.setSize(box.clientWidth, box.clientHeight, false)
    camera.aspect = box.clientWidth / box.clientHeight
    if (!place) return
    // Other rooms next to each other only when that shows much more.
    if (!meeting && arrange(rooms).size * whole(place, front(camera.aspect)).far > 1.12) settle()
    aim(true)
  }
  const watch = new ResizeObserver(size)
  watch.observe(box)
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!stopped) help.lost() })
  size()

  return {
    update,
    you: youAre, act: perform3, meet, due: () => { settled = 0; wake() },
    /** What there is here. */
    can: () => [...new Set(things.map((t) => t.id))],
    /** Other colors: everything is painted again. */
    theme() {
      signs.clear()
      for (const f of [...folk.values()]) leave(f)
      update.key = ''
      seen = false
      me = act = null
      update(rooms.map(({ id, name, agents }) => ({ id, name, agents })))
    },
    close() {
      stopped = true
      cancelAnimationFrame(asked)
      watch.disconnect()
      renderer.dispose()
      renderer.forceContextLoss()
      box.replaceChildren()
    },
    /** For the tests. */
    state: () => ({ time, people: [...folk.values()].map((f) => ({ id: f.id, name: f.data?.name, helper: !!f.helper, kind: f.kind, on: flatten(v(f.at.x, 0.8, f.at.z)), x: +f.at.x.toFixed(2), z: +f.at.z.toFixed(2), busy: f.todo.length, away: !!f.away, gone: !!f.gone, named: !!f.named, with: f.act?.what ?? '', pose: f.todo[0]?.pose ?? '' })), things: things.map((t) => ({ id: t.id, on: flatten(t.id === 'cat' ? v(cat.at.position.x, 0.2, cat.at.position.z) : v((t.box[0] + t.box[3]) / 2, t.box[4] * 0.5, (t.box[2] + t.box[5]) / 2)) })), act: act?.what ?? '', happy: purr.visible, at: (x, z) => flatten(v(x, 0, z)), room: { w: place.w, deep: LOBBY, back: place.back, you: { ...place.you } }, rooms: rooms.map((r) => r.name), sheets: flying.size, papers: stack.length, view: { ...view }, frames: renderer.info.render.frame, takes: Math.round(takes), level, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles })
  }
}
