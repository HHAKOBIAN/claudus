import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { open } from './world.mjs'

const w = await open('videos')
const { app, page, step, until, agent, sent, dispatched, shot, at } = w
const box = page.getByLabel('Message', { exact: true })
const messages = page.getByRole('log')
const picker = page.getByLabel('Video files')
const tag = (text) => page.locator('.composer .tag', { hasText: text })
const send = page.getByRole('button', { name: 'Send', exact: true })
/** Size of a picture on disk, and the color of some points in it. */
const look = (path, points = []) => app.evaluate(({ nativeImage }, [path, points]) => {
  const i = nativeImage.createFromPath(path)
  const { width, height } = i.getSize()
  const all = i.toBitmap()
  return { width, height, colors: points.map(([x, y]) => { const p = (Math.floor(y) * width + Math.floor(x)) * 4; return [all[p + 2], all[p + 1], all[p]] }) }
}, [path, points])
const sheets = (text) => [...text.matchAll(/@"?([^\n"@]+?\.jpg)"?(?=\s)/g)].map((m) => m[1])

// 13 seconds in which a cart is filled and a coupon breaks its total. It has no sound. The part "speech" tests one that has.
const cart = resolve('test/e2e/cart.mp4')

await step('turns a video into pictures', async () => {
  await agent('Price currency').click()
  await box.waitFor()
  await page.getByRole('button', { name: 'Add to the message' }).click()
  const entry = page.getByRole('button', { name: /A video/ })
  assert.match(await entry.innerText(), /As pictures, no sound/)
  const chooser = page.waitForEvent('filechooser')
  await entry.click()
  await (await chooser).setFiles(cart)
  await tag('0:13').waitFor()
  assert.match(await tag('cart.mp4').innerText(), /cart\.mp4\s*0:13, \d+ pictures/)
  assert.match(await tag('cart.mp4').getAttribute('title'), /^cart\.mp4, 0:13 long\. Claude gets \d+ pictures from it\. It has no sound\. That is about [\d.,\s]+ tokens\.$/)
  await shot('video-tag')
})
let first = ''
await step('sends the pictures along with what the person wrote', async () => {
  await box.fill('Why does the total break?')
  await box.press('Enter')
  await until('sent', () => sent('aaaa1111').length === 1)
  first = sent('aaaa1111')[0]
  assert.ok(first.startsWith('Why does the total break?\n\n<video name="cart.mp4" length="0:13">\n@'), first)
  assert.ok(first.endsWith(`The video is this file:\n${cart}\n</video>`), first)
  const [sheet, ...more] = sheets(first)
  assert.equal(more.length, 0)
  assert.ok(existsSync(sheet), sheet)
  const count = Number(/show (\d+) moments/.exec(first)[1])
  assert.ok(count >= 5 && count <= 12, `${count} pictures for 5 different screens`)
  // Three beside each other, each with the time above it and the blue top of the shop under that.
  const size = await look(sheet, [[600, 45], [600, 12], [640 + 8 + 600, 45]])
  assert.equal(size.width, 3 * 640 + 2 * 8)
  assert.ok(size.height <= 2000)
  const blue = ([r, , b]) => b > r + 30
  assert.ok(blue(size.colors[0]) && blue(size.colors[2]), `the shop is in the pictures: ${JSON.stringify(size.colors)}`)
  assert.ok(size.colors[1].every((c) => c < 20), 'the time covers nothing')
})
await step('shows the name of the video in the chat, and not what is for Claude', async () => {
  const mine = messages.locator('.user', { hasText: 'Why does the total break?' })
  await messages.getByText('You said: Why does the total break?').waitFor()
  await until('shown once', async () => (await mine.count()) === 1)
  assert.equal((await mine.innerText()).replace(/\s+/g, ' ').trim(), 'cart.mp4 0:13 Why does the total break?')
  assert.equal(await tag('').count(), 0)
  await shot('video-sent')
})
/** The recording below is red first and blue then, and so are the pictures of it. */
async function redThenBlue(text) {
  assert.ok(text.startsWith('<video name="My recording.webm"'), text)
  const [sheet] = sheets(text)
  const { width, colors } = await look(sheet, [[100, 120]])
  assert.ok(colors[0][0] > 150 && colors[0][2] < 60, `it starts red: ${colors}`)
  const [last] = (await look(sheet, [[width - 100, 120]])).colors
  assert.ok(last[2] > 150 && last[0] < 60, `it ends blue: ${last}`)
}
await step('reads a recording that does not say how long it is', async () => {
  // Made in the window, as a browser does it.
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: 320, height: 240 })
    const c = canvas.getContext('2d')
    const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/webm' })
    const parts = []
    recorder.ondataavailable = (e) => parts.push(e.data)
    recorder.start(200)
    const from = performance.now()
    while (performance.now() - from < 2200) {
      c.fillStyle = performance.now() - from < 1100 ? '#c00' : '#00c'
      c.fillRect(0, 0, 320, 240)
      await new Promise((r) => setTimeout(r, 40))
    }
    await new Promise((r) => { recorder.onstop = r; recorder.stop() })
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
  })
  writeFileSync(at('My recording.webm'), Buffer.from(bytes))
  await picker.setInputFiles(at('My recording.webm'))
  await tag('pictures').waitFor()
  assert.match(await tag('My recording.webm').innerText(), /0:0[23], [2-6] pictures/)
  await box.press('Enter')
  await until('sent', () => sent('aaaa1111').length === 2)
  await redThenBlue(sent('aaaa1111')[1])
  await messages.locator('.user', { hasText: 'My recording.webm' }).waitFor()
})
await step('waits for the picture itself, also when the browser says too early that it is there', async () => {
  await page.evaluate(() => {
    const real = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
    window.onTime = () => Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', real)
    // The jump to the very end is only there to learn how long the recording is.
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...real, set(v) { real.set.call(this, v); if (v < 1e6) this.dispatchEvent(new Event('seeked')) } })
  })
  await picker.setInputFiles(at('My recording.webm'))
  await tag('pictures').waitFor()
  await page.evaluate(() => window.onTime())
  await box.press('Enter')
  await until('sent', () => sent('aaaa1111').length === 3)
  await redThenBlue(sent('aaaa1111')[2])
  await until('in the chat', async () => (await messages.locator('.user', { hasText: 'My recording.webm' }).count()) === 2)
})
/** Reads as slowly as a long video on an old computer would be read. */
const slowly = () => page.evaluate(() => {
  const real = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
  window.jumps = 0
  window.fast = () => Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', real)
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...real, set(v) { window.jumps++; setTimeout(() => real.set.call(this, v), 250) } })
})
await step('sends nothing before the video is read, and stops reading when it is removed', async () => {
  await slowly()
  await picker.setInputFiles(cart)
  await tag('Reading…').waitFor()
  await box.fill('Too early')
  await box.press('Enter')
  await tag('Sends once it is read').waitFor()
  await until('it moves on', () => page.evaluate(() => Number(document.querySelector('.composer .tag.reading')?.style.getPropertyValue('--share')) > 0.02))
  await shot('video-reading')
  // Whoever goes on writing is not done yet.
  await box.press('!')
  await tag('Reading…').waitFor()
  await box.press('Enter')
  await tag('Sends once it is read').waitFor()
  await page.getByRole('button', { name: 'Remove cart.mp4' }).click()
  assert.equal(await tag('').count(), 0)
  await page.waitForTimeout(600)
  const before = await page.evaluate(() => window.jumps)
  await page.waitForTimeout(600)
  assert.equal(await page.evaluate(() => window.jumps), before, 'it stopped')
  assert.equal(await box.inputValue(), 'Too early!')
  assert.equal(await send.isDisabled(), false)
  assert.equal(sent('aaaa1111').length, 3)
  await page.evaluate(() => window.fast())
})
await step('sends a message by itself once its video is read', async () => {
  await slowly()
  await picker.setInputFiles(cart)
  await tag('Reading…').waitFor()
  await box.press('Enter')
  await tag('Sends once it is read').waitFor()
  await page.evaluate(() => window.fast())
  await until('sent', () => sent('aaaa1111').length === 4)
  assert.ok(sent('aaaa1111')[3].startsWith('Too early!\n\n<video name="cart.mp4"'))
  assert.equal(await tag('').count(), 0)
  assert.equal(await box.inputValue(), '')
})
await step('says why a video can not be used', async () => {
  w.expected.push(/Failed to load resource/)
  writeFileSync(at('broken.mp4'), 'this is not a video')
  await picker.setInputFiles(at('broken.mp4'))
  await page.locator('.toast', { hasText: 'can’t read this video. MP4, MOV and WebM usually work.' }).waitFor()
  assert.equal(await tag('').count(), 0)
  // One second of silence, without any picture.
  const wav = Buffer.alloc(44 + 8000)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 8000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(8000, 40)
  writeFileSync(at('talk.mp4'), wav)
  await picker.setInputFiles(at('talk.mp4'))
  await page.locator('.toast', { hasText: 'sound and no picture' }).waitFor()
  assert.equal(await tag('').count(), 0)
})

/** Real files from the disk, dragged over the window and dropped on the chat. */
const drag = async (paths, kinds) => {
  await page.evaluate(() => { const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'from-disk' }); document.body.append(i) })
  await page.locator('#from-disk').setInputFiles(paths)
  await page.evaluate((kinds) => {
    const i = document.querySelector('#from-disk')
    const data = new DataTransfer()
    for (const f of i.files) data.items.add(f)
    i.remove()
    for (const kind of kinds) document.querySelector('.conv [role=log]').dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data }))
  }, kinds)
}
await step('takes files that are dropped on the chat', async () => {
  // The smallest PNG there is.
  writeFileSync(at('shot.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  writeFileSync(at('my notes.txt'), 'Ask about the coupon')
  await drag([cart], ['dragover'])
  await page.getByText('Drop it here to add it to the message').waitFor()
  await shot('video-drop')
  await drag([cart], ['dragleave'])
  await page.getByText('Drop it here to add it to the message').waitFor({ state: 'detached' })
  await drag([at('shot.png'), at('my notes.txt'), join(w.tree, 'src/price.ts'), cart], ['dragover', 'drop'])
  await tag('0:13').waitFor()
  assert.equal(await page.getByText('Drop it here to add it to the message').count(), 0)
  await box.fill('All of these')
  await box.press('Enter')
  await until('sent', () => sent('aaaa1111').length === 5)
  const text = sent('aaaa1111')[4]
  // The first line that was typed is the image, as Claude Code takes images. On Windows the folder of this test is one for
  // temporary files, and from there it is copied.
  const image = text.slice(0, text.indexOf('.png') + 4)
  assert.equal(image === at('shot.png'), !/[\\/](Temp|TemporaryItems)[\\/]/i.test(at('shot.png')), image)
  assert.deepEqual(readFileSync(image), readFileSync(at('shot.png')))
  assert.ok(text.includes(`@"${at('my notes.txt')}" @src/price.ts All of these\n\n<video name="cart.mp4"`), text)
  assert.equal(await tag('').count(), 0)
})
await step('keeps a copy of a picture that is only there for a moment', async () => {
  // Where the preview of a new screenshot is when it is dragged from the corner of the screen.
  mkdirSync(at('TemporaryItems/shots'), { recursive: true })
  const passing = at('TemporaryItems/shots/Screenshot.png')
  writeFileSync(passing, readFileSync(at('shot.png')))
  await drag([passing], ['dragover', 'drop'])
  await tag('Image').waitFor()
  const kept = await tag('Image').getAttribute('title')
  assert.notEqual(kept, passing)
  assert.deepEqual(readFileSync(kept), readFileSync(passing))
  await page.getByRole('button', { name: 'Remove image' }).click()
})
await step('takes a pasted video, also one that is no file yet', async () => {
  await page.evaluate(async (bytes) => {
    const data = new DataTransfer()
    data.items.add(new File([new Uint8Array(bytes)], 'clip.mp4', { type: 'video/mp4' }))
    data.items.add(new File(['x'], 'loose.txt', { type: 'text/plain' }))
    document.querySelector('.composer textarea').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  }, [...readFileSync(cart)])
  await tag('clip.mp4').waitFor()
  await page.locator('.toast', { hasText: 'loose.txt is not a file on this computer yet' }).waitFor()
  await tag('0:13').waitFor()
  await box.press('Enter')
  await until('sent', () => sent('aaaa1111').length === 6)
  assert.ok(!sent('aaaa1111')[5].includes('ffmpeg'), 'there is no file to take more from')
})
await step('starts a new chat with a video, and keeps it when that does not work', async () => {
  await page.getByRole('button', { name: 'New chat', exact: true }).first().click()
  await page.getByRole('heading', { name: /^New chat in/ }).waitFor()
  await picker.setInputFiles(cart)
  await tag('0:13').waitFor()
  await box.fill('Look at this')
  const before = dispatched().length
  await box.press('Enter')
  await until('started', () => dispatched().length === before + 1)
  const prompt = dispatched().at(-1).find((a) => a.includes('<video'))
  assert.ok(prompt.startsWith('Look at this\n\n<video name="cart.mp4" length="0:13">'), prompt)
  await messages.locator('.user', { hasText: 'Look at this' }).waitFor()
  assert.equal((await messages.locator('.user', { hasText: 'Look at this' }).first().innerText()).includes('These pictures'), false)
  // Claude Code refuses to start here. Nothing the person added is lost.
  await page.getByRole('button', { name: 'New chat', exact: true }).first().click()
  await picker.setInputFiles(cart)
  await tag('0:13').waitFor()
  await box.fill('This folder is not trusted')
  await box.press('Enter')
  await page.getByRole('button', { name: 'Edit and try again' }).click()
  await tag('0:13').waitFor()
  assert.equal(await box.inputValue(), 'This folder is not trusted')
})
await w.close()
