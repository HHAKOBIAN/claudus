import { describe as about, expect, it } from 'vitest'
import { cleanSettings, DEFAULTS } from '../src/shared/settings'
import { adviseModel, isHard, LANGUAGES, megabytes, parseHeard, SPEECH_MODELS, speechModel, usualLanguages, wavHead } from '../src/shared/speech'

const answer = (lines: [number, number, string][], language = 'en'): string =>
  JSON.stringify({ result: { language }, transcription: lines.map(([from, to, text]) => ({ offsets: { from, to }, text })) })

about('which language model fits', () => {
  it('takes the small one where that is good, and the largest where nothing else is', () => {
    expect(adviseModel(['en'], false)).toBe('small')
    expect(adviseModel(['en', 'ru'], false)).toBe('small')
    expect(adviseModel(['en', 'fr'], false)).toBe('turbo')
    expect(adviseModel(['ru', 'hy'], false)).toBe('large')
    expect(adviseModel([], false)).toBe('turbo')
  })
  it('does not save time on a Mac with an M chip', () => {
    expect(adviseModel(['en'], true)).toBe('turbo')
    expect(adviseModel(['hy'], true)).toBe('large')
  })
  it('knows the usual languages of a computer', () => {
    expect(usualLanguages(['fr-FR', 'fr', 'en-US', 'xx', 'nb-NO', 'de'])).toEqual(['fr', 'en', 'no'])
    expect(usualLanguages(['zh-Hans-CN', 'fil-PH'])).toEqual(['zh', 'tl'])
  })
  it('has every language by its name, and says which ones are hard', () => {
    expect(LANGUAGES.length).toBeGreaterThan(50)
    expect(LANGUAGES.every((l) => l.name && l.name !== l.code)).toBe(true)
    expect(LANGUAGES.map((l) => l.name)).toEqual([...LANGUAGES.map((l) => l.name)].sort((a, b) => a.localeCompare(b)))
    expect(['hy', 'fa', 'en', 'ru', 'uk'].filter(isHard)).toEqual(['hy', 'fa'])
  })
  it('knows each file by its checksum and size', () => {
    for (const m of SPEECH_MODELS) expect([/^[0-9a-f]{64}$/.test(m.sha256), m.size > 1e8, /^ggml-[\w.-]+\.bin$/.test(m.file)]).toEqual([true, true, true])
    expect(SPEECH_MODELS.map((m) => megabytes(m.size))).toEqual(['190 MB', '574 MB', '1.1 GB'])
    expect(speechModel('large').name).toBe('Most accurate')
  })
})

about('what Whisper heard', () => {
  it('joins the pieces of a sentence, and keeps when it began', () => {
    expect(parseHeard(answer([[1000, 3100, ' When I add the shirt, the total is right.'], [3140, 5540, ' Now I type the coupon, and look,'], [5540, 7660, ' the total is minus 4 euros.'], [9000, 9500, ' That is the bug.']]))).toEqual({
      language: 'en',
      lines: [{ at: 1, text: 'When I add the shirt, the total is right.' }, { at: 3.14, text: 'Now I type the coupon, and look, the total is minus 4 euros.' }, { at: 9, text: 'That is the bug.' }]
    })
  })
  it('gives each sentence its own time, from single words', () => {
    const words = (all: string): [number, number, string][] => all.split(' ').map((w, i) => [1000 + i * 400, 1400 + i * 400, ` ${w}`])
    expect(parseHeard(answer(words('I add a shirt. Now I type the coupon. And look.'))).lines).toEqual([
      { at: 1, text: 'I add a shirt.' }, { at: 2.6, text: 'Now I type the coupon.' }, { at: 4.6, text: 'And look.' }
    ])
    expect(parseHeard(answer(words('This is Dr. Smith. Hello.'))).lines.map((l) => l.text)).toEqual(['This is Dr. Smith.', 'Hello.'])
    expect(parseHeard(answer(words('Ça marche ? Oui.'), 'fr')).lines.map((l) => l.text)).toEqual(['Ça marche ?', 'Oui.'])
  })
  it('does not count a silence as part of a sentence', () => {
    // As Whisper told it: the music lasted from 57 to 65.
    const { lines } = parseHeard(answer([[56100, 56800, ' reminder.'], [56800, 57000, ''], [57000, 57100, ' My'], [57100, 65900, ' fellow'], [65900, 66800, ' Americans,'], [66800, 67300, ' this'], [67300, 67600, ' day.']]))
    expect(lines.map((l) => l.text)).toEqual(['reminder.', 'My fellow Americans, this day.'])
    expect(lines[1].at).toBeGreaterThan(64)
    expect(lines[1].at).toBeLessThan(65.9)
  })
  it('does not join after a pause, or without an end', () => {
    expect(parseHeard(answer([[0, 2000, 'So this is the cart'], [5000, 6000, 'and here']])).lines.length).toBe(2)
    expect(parseHeard(answer(Array.from({ length: 10 }, (_, i) => [i * 5000, i * 5000 + 5000, `this is the long part ${i} of it all, and so on`]))).lines.length).toBeGreaterThan(3)
    expect(parseHeard(answer([[0, 9000, '这是一个很长的句子没有任何标点符号'], [9000, 10000, '。'], [10000, 12000, '第二句。']], 'zh')).lines.map((l) => Math.round(l.at))).toEqual([2, 10])
  })
  it('leaves out what is not speech', () => {
    expect(parseHeard(answer([[0, 1000, ' [Music]'], [1000, 2000, '(applause)'], [2000, 3000, ' ...'], [3000, 4000, '*sighs*'], [4000, 5000, '']]))).toEqual({ language: '', lines: [] })
    expect(parseHeard('{}')).toEqual({ language: '', lines: [] })
    expect(parseHeard(answer([[0, 1000, '[1] is the first one.']])).lines.length).toBe(1)
  })
  it('does not repeat itself', () => {
    expect(parseHeard(answer(Array.from({ length: 9 }, (_, i) => [i * 3000, i * 3000 + 2000, ' Thank you.']))).lines.length).toBe(2)
  })
  it('gets sound that a player understands', () => {
    const v = new DataView(wavHead(32000, 16000).buffer)
    expect([v.byteLength, v.getUint32(4, true), v.getUint32(24, true), v.getUint32(28, true), v.getUint32(40, true)]).toEqual([44, 32036, 16000, 32000, 32000])
  })
})

about('the settings for it', () => {
  it('keeps what is known and leaves the rest out', () => {
    expect(cleanSettings({ speech: 'on', languages: ['ru', 'hy', 'ru', 'xx', 7], speechModel: 'large' })).toMatchObject({ speech: 'on', languages: ['ru', 'hy'], speechModel: 'large' })
    expect(cleanSettings({ speech: 'yes', languages: 'ru', speechModel: '../x' })).toEqual(DEFAULTS)
  })
})
