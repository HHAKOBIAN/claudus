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
/** How many rows of a head hang below the chin. */
const BELOW = { long: 2 }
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
const SIGNS = { '?': ['###', '..#', '.##', '...', '.#.'], '!': ['.#.', '.#.', '.#.', '...', '.#.'], ok: ['....#', '...##', '#.##.', '###..', '.#...'] }
