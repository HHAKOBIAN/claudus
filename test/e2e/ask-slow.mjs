// The same questions in a small window, on a computer that draws late and in pieces. Lines break anywhere there, and no
// key may be pressed before its time.
process.env.STANDIN_SLOW = '600'
process.env.WINDOW = '1000x680'
await import('./ask.mjs')
