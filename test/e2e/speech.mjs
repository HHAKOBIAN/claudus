// What is said in a video, written down by the real Whisper. It needs the program (scripts/speech.mjs) and a language model:
// SPEECH_MODEL=path/to/ggml-….bin, or one that this computer has already.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { open } from './world.mjs'

const small = resolve('node_modules/.speech/ggml-tiny-q5_1.bin')
const usual = join(homedir(), '.cache/whisper-models')
const model = process.env.SPEECH_MODEL ?? (existsSync(small) ? small : existsSync(usual) ? readdirSync(usual).filter((f) => /^ggml-.*\.bin$/.test(f)).map((f) => join(usual, f))[0] : undefined)
const built = process.env.CLAUDUS_APP || existsSync(resolve('speech'))
if (!model || !built) {
  console.log(`speech: skipped. node scripts/speech.mjs ${built ? 'model gets a small language model' : 'builds Whisper'}.`)
  process.exit(process.env.CI ? 1 : 0)
}
const size = statSync(model).size
const hash = createHash('sha256')
for await (const part of createReadStream(model)) hash.update(part)

/** In place of huggingface.co. break: ends in the middle. slow: takes long enough to look at. */
const from = { mode: 'break', asked: [] }
const server = createServer((req, res) => {
  const start = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
  from.asked.push({ url: req.url, start })
  if (from.mode === 'away') return res.writeHead(503).end()
  res.writeHead(start ? 206 : 200, { 'content-length': size - start })
  if (from.mode === 'break') return createReadStream(model, { start, end: start + Math.floor(size * 0.4) }).on('end', () => setTimeout(() => res.destroy(), 300)).pipe(res, { end: false })
  if (from.mode === 'slow') return void createReadStream(model, { start, end: start + Math.floor(size * 0.2) }).pipe(res, { end: false })
  createReadStream(model, { start }).pipe(res)
}).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))

const w = await open('speech', { env: () => ({ CLAUDUS_SPEECH: JSON.stringify({ from: `http://127.0.0.1:${server.address().port}/`, size, sha256: hash.digest('hex') }) }) })
const { page, step, until, agent, sent, shot, at, profile } = w
const box = page.getByLabel('Message', { exact: true })
const picker = page.getByLabel('Video files')
const tag = (text) => page.locator('.composer .tag', { hasText: text })
const offer = page.locator('.composer .offer')
const window = page.getByRole('dialog', { name: 'What is said in your videos' })
const saved = () => JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8'))
const files = () => (existsSync(join(profile, 'speech')) ? readdirSync(join(profile, 'speech')) : [])
const talk = resolve('test/e2e/talk.mp4')
const KENNEDY = /ask not what your country can do for you/i
w.expected.push(/Failed to load resource/)

await step('offers to write down what is said, once a video has sound', async () => {
  await agent('Price currency').click()
  await box.waitFor()
  await picker.setInputFiles(resolve('test/e2e/cart.mp4'))
  await tag('0:13').waitFor()
  assert.equal(await offer.count(), 0, 'not for a video without sound')
  await page.getByRole('button', { name: 'Remove cart.mp4' }).click()
  await picker.setInputFiles(talk)
  await offer.getByText('This video has sound. Claude only gets the pictures so far.').waitFor()
  assert.match(await tag('talk.mp4').getAttribute('title'), /pictures from it, without the sound\./)
  await shot('speech-offer')
  await offer.getByRole('button', { name: 'Set it up' }).click()
  await window.waitFor()
  assert.equal(await window.getByRole('radio', { name: /^Yes, with what is said/ }).getAttribute('aria-checked'), 'true')
})
await step('asks which languages are spoken, and advises a model', async () => {
  for (const l of await window.locator('.chip button').all()) await window.locator('.chip button').first().click()
  await window.getByText('Without one, Whisper has to guess').waitFor()
  const add = window.getByLabel('Add a language')
  await add.selectOption('Armenian')
  await window.getByText('Whisper often gets Armenian wrong').waitFor()
  const fits = window.getByRole('radio').filter({ hasText: 'Fits your languages' })
  assert.match(await fits.innerText(), /^Most accurate/)
  assert.equal(await fits.getAttribute('aria-checked'), 'true')
  await shot('speech-hard')
  await window.getByRole('button', { name: 'Remove Armenian' }).click()
  await add.selectOption('English')
  await until('another one', async () => !/^Most accurate/.test(await fits.innerText()))
  assert.equal(await fits.getAttribute('aria-checked'), 'true')
  await until('saved', () => { const s = saved(); return s.speech === 'on' && s.languages.join() === 'en' && s.speechModel === '' })
})
await step('goes on with a download that broke off', async () => {
  await window.getByText('It has to be downloaded once').waitFor()
  await window.getByRole('button', { name: 'Download' }).click()
  await window.getByText('The connection to huggingface.co was lost. What arrived is kept').waitFor()
  await shot('speech-lost')
  from.mode = 'away'
  await window.getByRole('button', { name: 'Try again' }).click()
  await window.getByText('huggingface.co did not send it (error 503)').waitFor()
  from.mode = 'slow'
  await window.getByRole('button', { name: 'Try again' }).click()
  await window.getByText(/^Getting it, (5|6)\d%$/).waitFor()
  await shot('speech-loading')
  // The chat says so too, and does not hold the message back.
  await page.keyboard.press('Escape')
  await offer.getByText(/The language model is on its way, (5|6)\d%/).waitFor()
  assert.ok(await page.getByRole('button', { name: 'Send', exact: true }).isEnabled())
  assert.ok(from.asked.every((a) => /^\/ggml-[\w.-]+\.bin$/.test(a.url)))
  assert.equal(from.asked[0].start, 0)
  assert.ok(from.asked.slice(1).every((a) => a.start > size * 0.3), JSON.stringify(from.asked))
})
await step('stops a download, and leaves nothing behind', async () => {
  await page.evaluate(() => window.api.speechCancel())
  await offer.getByText('the language model for the sound is missing').waitFor()
  await until('gone', () => files().length === 0)
})
await step('listens to the video that is waiting, as soon as the model is there', async () => {
  from.mode = ''
  await offer.getByRole('button', { name: 'Set it up' }).click()
  await window.getByRole('button', { name: 'Download' }).click()
  await window.getByText('Ready', { exact: true }).waitFor()
  await shot('speech-ready')
  await page.keyboard.press('Escape')
  await tag('talk.mp4').getByRole('button', { name: 'What is said' }).waitFor()
  assert.equal(await offer.count(), 0)
  assert.match(await tag('talk.mp4').getAttribute('title'), /pictures from it, and what is said in it\. That is about/)
  await tag('talk.mp4').getByRole('button', { name: 'What is said' }).click()
  const text = page.getByRole('region', { name: 'What is said in the video' })
  await text.getByText('English, written down by Whisper.').waitFor()
  const lines = await text.locator('.lines').innerText()
  assert.match(lines.replace(/\s+/g, ' ').replace(/\[[\d:]+\] /g, ''), KENNEDY)
  // He begins after a second and a half.
  assert.match(lines, /^\[0:01\] And so/)
  await shot('speech-text')
  assert.deepEqual(files().filter((f) => f.startsWith('sound-')), [], 'the sound is deleted again')
})
await step('sends it with the pictures, and shows it in the chat', async () => {
  await box.fill('What does he want?')
  await box.press('Enter')
  await until('sent', () => sent('aaaa1111').length === 1)
  const [text] = sent('aaaa1111')
  assert.match(text, /^What does he want\?\n\n<video name="talk\.mp4" length="0:13">\n@/)
  const said = /\n<speech language="English">\n([\s\S]*?)\n<\/speech>\n/.exec(text)[1]
  assert.match(said.replace(/\n\[[\d:]+\]/g, ''), KENNEDY)
  assert.ok(text.endsWith(`${talk}\n</video>`), text)
  const mine = page.getByRole('log').locator('.user', { hasText: 'What does he want?' })
  await until('shown once', async () => (await mine.count()) === 1 && (await mine.locator('.wait').count()) === 0)
  assert.equal(await mine.getByText(KENNEDY).count(), 0)
  await mine.getByRole('button', { name: 'What is said' }).click()
  await mine.locator('.said').waitFor()
  assert.match((await mine.innerText()).replace(/\s+/g, ' ').replace(/\[[\d:]+\] /g, ''), KENNEDY)
  await shot('speech-sent')
  assert.equal(await page.getByRole('region', { name: 'What is said in the video' }).count(), 0)
})
await step('says when nobody speaks, and makes nothing up', async () => {
  // Two tones that take turns, recorded in the window as a browser does it.
  const bytes = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 })
    const c = canvas.getContext('2d')
    const sound = new AudioContext()
    const [tone, out] = [sound.createOscillator(), sound.createMediaStreamDestination()]
    tone.connect(out)
    tone.start()
    const stream = canvas.captureStream(20)
    stream.addTrack(out.stream.getAudioTracks()[0])
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
    const parts = []
    recorder.ondataavailable = (e) => parts.push(e.data)
    recorder.start(200)
    const start = performance.now()
    // A computer with too much to do has not recorded anything yet by then.
    const enough = () => performance.now() - start > 2500 && parts.reduce((n, p) => n + p.size, 0) > 10000
    while (!enough() && performance.now() - start < 20000) {
      const odd = Math.floor((performance.now() - start) / 300) % 2
      tone.frequency.value = odd ? 660 : 440
      c.fillStyle = odd ? '#c00' : '#00c'
      c.fillRect(0, 0, 320, 240)
      await new Promise((r) => setTimeout(r, 40))
    }
    await new Promise((r) => { recorder.onstop = r; recorder.stop() })
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
  })
  await picker.setInputFiles({ name: 'tones.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes) })
  await tag('nobody speaks').waitFor()
  assert.match(await tag('tones.webm').getAttribute('title'), /Nobody speaks in it\./)
  await page.getByRole('button', { name: 'Remove tones.webm' }).click()
})
await step('leaves the text out when the person wants that', async () => {
  await picker.setInputFiles(talk)
  await tag('talk.mp4').getByRole('button', { name: 'What is said' }).click()
  await page.getByRole('button', { name: 'Send only the pictures' }).click()
  assert.equal(await tag('talk.mp4').getByRole('button', { name: 'What is said' }).count(), 0)
  assert.equal(await offer.count(), 0)
  await box.press('Enter')
  await until('sent', () => sent('aaaa1111').length === 2)
  assert.ok(sent('aaaa1111')[1].includes('The sound is not included.') && !sent('aaaa1111')[1].includes('<speech'))
})
await step('does not even begin when it is stopped right away', async () => {
  const heard = await page.evaluate(async () => {
    const [{ id }] = (await window.api.speech()).there
    const waits = window.api.listen('early', new Uint8Array(32000 * 60), id, ['en'])
    await window.api.hush('early')
    return waits
  })
  assert.equal(heard, null)
  assert.deepEqual(files().filter((f) => f.startsWith('sound-')), [])
})
await step('stops listening when the sound is skipped or the video is removed', async () => {
  // Whisper never ends here, as with a long video.
  await w.app.evaluate(({ ipcMain }) => {
    globalThis.hushed = []
    const open = new Map()
    ipcMain.removeHandler('speech:listen')
    ipcMain.handle('speech:listen', (e, job) => (e.sender.send('speech:heard', job, 0.5), new Promise((r) => open.set(job, r))))
    ipcMain.removeHandler('speech:hush')
    ipcMain.handle('speech:hush', (_e, job) => { globalThis.hushed.push(job); open.get(job)?.(null) })
  })
  await picker.setInputFiles(talk)
  await tag('Listening…').waitFor()
  await until('it moves on', () => page.evaluate(() => Number(document.querySelector('.composer .tag.reading')?.style.getPropertyValue('--share')) > 0.5))
  await shot('speech-listening')
  await tag('talk.mp4').getByRole('button', { name: 'Skip the sound' }).click()
  await tag('pictures').waitFor()
  assert.match(await tag('talk.mp4').getAttribute('title'), /without the sound\./)
  await page.getByRole('button', { name: 'Remove talk.mp4' }).click()
  await picker.setInputFiles(talk)
  await tag('Listening…').waitFor()
  await page.getByRole('button', { name: 'Remove talk.mp4' }).click()
  await until('told to stop', async () => (await w.app.evaluate(() => globalThis.hushed.length)) === 2)
  // The next one is not held up by it.
  await picker.setInputFiles(resolve('test/e2e/cart.mp4'))
  await tag('0:13').waitFor()
})
await step('can be changed in the settings, and gives the space back', async () => {
  await w.menu('settings')
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('button', { name: 'Remove it' }).click()
  await settings.getByText('It has to be downloaded once').waitFor()
  assert.deepEqual(files(), [])
  await settings.getByRole('radio', { name: /^Yes, only the pictures/ }).click()
  await until('saved', () => saved().speech === 'off')
  assert.equal(await settings.getByText('Language model').count(), 0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Remove cart.mp4' }).click()
  await picker.setInputFiles(talk)
  await tag('0:13').waitFor()
  assert.equal(await offer.count(), 0)
})
server.closeAllConnections()
server.close()
await w.close()
