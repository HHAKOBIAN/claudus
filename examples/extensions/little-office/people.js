// The drawings, one letter for each dot. A dot here is three on the screen.
// h hair, s skin, e eyes, m mouth, t shirt, p trousers, k shoes, c cap
const FACES = {
  short: ['..hhhhhh..', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhhsssshhh', 'hssssssssh', '.ssessess.', '.ssssssss.', '.sssmmsss.', '..ssssss..'],
  long: ['..hhhhhh..', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhhsssshhh', 'hhsssssshh', 'hhsesseshh', 'hhsssssshh', 'hhssmmsshh', 'hhhsssshhh', 'hhh....hhh', '.hh....hh.'],
  bun: ['...hhhh...', '...hhhh...', '..hhhhhh..', '.hhhhhhhh.', 'hhhsssshhh', 'hssssssssh', '.ssessess.', '.ssssssss.', '.sssmmsss.', '..ssssss..'],
  cap: ['..cccccc..', '.cccccccc.', 'cccccccccc', 'cccccccccc', '.hssssssh.', '.ssessess.', '.ssssssss.', '.sssmmsss.', '..ssssss..'],
  curly: ['.hh.hh.hh.', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhsssshhh', 'hhsssssshh', 'hssessessh', '.ssssssss.', '.sssmmsss.', '..ssssss..']
}
const BACKS = {
  short: ['..hhhhhh..', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'shhhhhhhhs', 'shhhhhhhhs', '.hhhhhhhh.', '..hhhhhh..'],
  long: ['..hhhhhh..', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', '.hhhhhhhh.'],
  bun: ['...hhhh...', '...hhhh...', '..hhhhhh..', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhhhhhhhhh', 'shhhhhhhhs', '.hhhhhhhh.', '.hhhhhhhh.', '..ssssss..'],
  cap: ['..cccccc..', '.cccccccc.', 'cccccccccc', 'cccccccccc', 'hhhhhhhhhh', 'shhhhhhhhs', '.hhhhhhhh.', '.hhhhhhhh.', '..ssssss..'],
  curly: ['.hh.hh.hh.', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhhhhhhhhh', '.hhhhhhhh.', '..hhhhhh..']
}
const STYLES = Object.keys(FACES)
// Only for you: the others keep the ones they have.
FACES.scarf = ['...hhhh...', '..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', 'hhhsssshhh', 'hhsesseshh', 'hhsssssshh', 'hhhsmmshhh', 'hhhhhhhhhh', 'hhhhhhhhhh', '.hhhhhhhh.']
FACES.none = ['..ssssss..', '.ssssssss.', 'ssssssssss', 'ssssssssss', 'ssssssssss', '.ssessess.', '.ssssssss.', '.sssmmsss.', '..ssssss..']
BACKS.scarf = ['...hhhh...', '..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', ...BACKS.long.slice(4)]
BACKS.none = ['..ssssss..', '.ssssssss.', 'ssssssssss', 'ssssssssss', 'ssssssssss', 'ssssssssss', 'ssssssssss', '.ssssssss.', '..ssssss..']
/** A face with what someone wears in it. g: the frame of glasses. */
function faceOf(p) {
  const rows = FACES[p.style]
  if (!p.glasses && !p.beard) return rows
  const eyes = rows.findIndex((r) => r.includes('e'))
  const put = (row, at, c) => [...row].map((x, i) => (at.includes(i) ? c : x)).join('')
  return rows.map((r, i) => {
    if (p.glasses && i === eyes) return put(r, [2, 4, 5, 7], 'g')
    if (p.beard && p.style !== 'scarf' && i === eyes + 2) return put(r, [1, 2, 3, 6, 7, 8].filter((n) => r[n] === 's'), 'b')
    if (p.beard && p.style !== 'scarf' && i === eyes + 3) return [...r].map((x) => (x === 's' ? 'b' : x)).join('')
    return r
  })
}
/** How many rows of a head hang below the chin. */
const BELOW = { long: 2, scarf: 2 }
const BODY = ['....ssss....', '..tttttttt..', '.tttttttttt.', '.tttttttttt.', '.tttttttttt.', '..tttttttt..', '..tttttttt..', '..pppppppp..', '..ppp..ppp..', '..pp....pp..', '..kk....kk..']
const HELPER = ['..hhhh..', '.hhhhhh.', '.hhhhhh.', '.hhhhhh.', '..hhhh..', '...ss...', '.tttttt.', 'tttttttt', 'tttttttt', '.tttttt.', '..pppp..']
// c fur, d darker fur, n nose, e eyes
const CATS = {
  sit: ['.c....c...', '.cc..cc...', '.cccccc...', '.ceccec...', '.ccnncc...', '..cccc....', '.cccccc...', '.cccccc..d', 'cccccccc.d', 'cccccccc.d', 'cc.cc.ccdd'],
  sit2: ['.c....c...', '.cc..cc...', '.cccccc...', '.ceccec...', '.ccnncc...', '..cccc....', '.cccccc.d.', '.cccccc.d.', 'cccccccc.d', 'cccccccc.d', 'cc.cc.ccdd'],
  sleep: ['.......c..c.', '..cccc.cccc.', '.cccccccccc.', 'dccccccccccc', 'ddcccccccccc', '.dddddccccc.'],
  sleep2: ['............', '..cccc.c..c.', '.ccccccccccc', 'dccccccccccc', 'ddcccccccccc', '.dddddccccc.'],
  walk: ['d..........c..c', 'd..........cccc', '.d.........cecc', '.dccccccccccccn', '..ccccccccccc..', '..cccccccccc...', '..cc......cc...', '.c..c....c..c..'],
  walk2: ['.d.........c..c', 'd..........cccc', 'd..........cecc', '.dccccccccccccn', '..ccccccccccc..', '..cccccccccc...', '...cc....cc....', '...cc....cc....']
}
/** What a speech bubble says. */
const SIGNS = { '?': ['###', '..#', '.##', '...', '.#.'], '!': ['.#.', '.#.', '.#.', '...', '.#.'], ok: ['....#', '...##', '#.##.', '###..', '.#...'], cup: ['.#.#.', '.....', '####.', '#####', '####.'], dots: ['.....', '.....', '#.#.#', '.....', '.....'], heart: ['.#.#.', '#####', '#####', '.###.', '..#..'] }
