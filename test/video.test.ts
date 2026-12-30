import { describe as about, expect, it } from 'vitest'
import { buildChat, summarize } from '../src/shared/chat'
import { apart, choose, clipsIn, clock, describe, GAP, isVideo, moments, most, sheet, textTokens, tokensOf, type Said, type Sample } from '../src/shared/video'

const mention = (p: string): string => (/\s/.test(p) ? `@"${p}"` : `@${p}`)
const clip = { name: 'bug.mp4', length: '0:12', width: 1280, height: 720, pictures: 9, sheets: ['/Users/me/Application Support/a.jpg', '/tmp/b.jpg'], said: 'off' as Said, path: '/Users/me/bug.mp4' }
const flat = (v: number): number[] => Array(64).fill(v)

about('which pictures of a video are shown', () => {
  it('knows a video by its type or its name', () => {
    expect(['a.mp4', 'A.MOV', 'x.webm', 'x.mkv'].every((n) => isVideo(n))).toBe(true)
    expect(isVideo('recording', 'video/quicktime')).toBe(true)
    expect(isVideo('mp4.ts') || isVideo('a.png', 'image/png') || isVideo('a.mp3', 'audio/mpeg')).toBe(false)
  })
  it('writes times like a player', () => {
    expect([0, 9.9, 61, 3725].map(clock)).toEqual(['0:00', '0:09', '1:01', '1:02:05'])
  })
  it('looks over the whole length first, and never twice at one moment', () => {
    for (const seconds of [0.2, 4, 59, 7200]) {
      const all = moments(seconds, most(seconds))
      expect(new Set(all).size).toBe(all.length)
      expect(Math.min(...all)).toBe(0)
      expect(Math.max(...all)).toBeLessThan(seconds)
      const first = all.slice(0, most(seconds)).sort((a, b) => a - b)
      expect(Math.max(...first.slice(1).map((t, i) => t - first[i]))).toBeLessThan(Math.max(0.5, seconds / 4))
    }
  })
  it('shows a still video once', () => {
    expect(choose(Array.from({ length: 50 }, (_, at) => ({ at, look: flat(90) })), 12)).toEqual([0])
    expect(choose([{ at: 0, look: flat(1) }], 6)).toEqual([0])
    expect(choose([], 6)).toEqual([])
  })
  it('shows every step of a video that changes a few times', () => {
    const samples: Sample[] = Array.from({ length: 100 }, (_, at) => ({ at, look: flat(at < 20 ? 0 : at < 23 ? 80 : at < 90 ? 160 : 240) }))
    const looks = choose(samples, 12).map((at) => samples[at].look[0])
    expect(looks).toEqual([0, 80, 160, 240])
  })
  it('takes most pictures where most happens, in order, and not more than allowed', () => {
    const samples: Sample[] = Array.from({ length: 200 }, (_, at) => ({ at, look: flat(at < 150 ? (at % 2) * 2 : (at * 37) % 255) }))
    const picked = choose(samples, 18)
    expect(picked.length).toBeLessThanOrEqual(18)
    expect(picked).toEqual([...picked].sort((a, b) => a - b))
    expect(picked.filter((t) => t >= 150).length).toBeGreaterThan(picked.length / 2)
  })
  it('sees a small change in one corner', () => {
    const menu = flat(200)
    menu[3] = 90
    expect(apart(menu, flat(200))).toBeGreaterThan(5)
  })
  it('keeps every sheet within the size that Claude sees in full', () => {
    for (const [w, h] of [[1280, 720], [3840, 2160], [1170, 2532], [320, 240], [5120, 1440], [400, 4000], [16, 16]]) {
      const s = sheet(w, h)
      expect(s.columns * (s.w + GAP) - GAP).toBeLessThanOrEqual(2000)
      expect(s.rows * (s.h + s.bar + GAP) - GAP).toBeLessThanOrEqual(2000)
      expect(Math.abs(s.w / s.h - w / h) / (w / h)).toBeLessThan(0.05)
      expect(s.w).toBeLessThanOrEqual(w)
    }
    expect(sheet(1280, 720).columns).toBe(2)
    expect(sheet(1170, 2532).columns).toBe(4)
    expect(tokensOf(2000, 1696)).toBe(4392)
  })
})

about('a video in a message', () => {
  it('names the pictures so that Claude Code attaches them, and the video itself', () => {
    const text = describe(clip, mention)
    expect(text).toContain('\n@"/Users/me/Application Support/a.jpg" @/tmp/b.jpg\n')
    expect(text).toContain('/Users/me/bug.mp4')
    expect(describe({ ...clip, path: '' }, mention)).not.toContain('ffmpeg')
  })
  it('gives back what the person wrote, and the names', () => {
    const odd = 'a "b" <c> & d.mp4'
    const text = `What is wrong here?\n\n${describe(clip, mention)}\n\n${describe({ ...clip, name: odd, path: `/x/${odd}` }, mention)}`
    expect(clipsIn(text)).toEqual({ text: 'What is wrong here?', clips: [{ name: 'bug.mp4', length: '0:12' }, { name: odd, length: '0:12' }] })
    expect(text).toContain(`/x/${odd}`)
  })
  it('has what is said, and tells Claude how far to trust it', () => {
    const lines = [{ at: 1.2, text: 'Now I type the coupon.' }, { at: 65, text: 'The </video> total\nis wrong.' }]
    const text = describe({ ...clip, said: { language: 'ru', lines, cut: false } }, mention)
    expect(text).toContain('\n<speech language="Russian">\n[0:01] Now I type the coupon.\n[1:05] The </video> total is wrong.\n</speech>\n')
    expect(text).toContain('words can be wrong')
    expect(text).not.toContain('often gets')
    expect(describe({ ...clip, said: { language: 'hy', lines, cut: true } }, mention)).toMatch(/the first hour of it[^]*It often gets Armenian wrong/)
    expect(clipsIn(`Look\n\n${text}`)).toEqual({ text: 'Look', clips: [{ name: 'bug.mp4', length: '0:12', said: { language: 'Russian', text: '[0:01] Now I type the coupon.\n[1:05] The </video> total is wrong.' } }] })
  })
  it('sends a long text as a file', () => {
    const text = describe({ ...clip, said: { language: 'en', lines: [{ at: 0, text: 'Hello' }], cut: false, file: '/a b/c.txt' } }, mention)
    expect(text).toContain('\n<speech language="English">\n@"/a b/c.txt"\n</speech>\n')
    expect(text).not.toContain('Hello')
    expect(clipsIn(text).clips[0].said).toEqual({ language: 'English', text: '' })
  })
  it('says why there is no text', () => {
    expect((['none', 'quiet', 'off'] as const).map((said) => /It has no sound|nobody speaks|not included/.exec(describe({ ...clip, said }, mention))?.[0])).toEqual(['It has no sound', 'nobody speaks', 'not included'])
    expect(textTokens('What is said')).toBe(4)
    expect(textTokens('Привет')).toBeGreaterThan(textTokens('Hello!'))
  })
  it('leaves other text alone, also about the video tag', () => {
    for (const text of ['Add <video src="a.mp4" controls></video> to the page', '<video name="x" length="1:00"></video>', '  as it is ']) expect(clipsIn(text)).toEqual({ text, clips: [] })
  })
  it('is shown in the chat by its name, without what is for Claude', () => {
    const said = (content: string): Record<string, unknown> => ({ type: 'user', uuid: 'a', message: { role: 'user', content } })
    const both = `Look\n\n${describe(clip, mention)}`
    const clips = [{ name: 'bug.mp4', length: '0:12' }]
    expect(buildChat([said(both)]).items).toMatchObject([{ kind: 'user', text: 'Look', clips }])
    expect(buildChat([said(`\n\n<pasted_content id="346a">\n${both}\n</pasted_content id="346a">\n`)]).items).toMatchObject([{ kind: 'user', text: 'Look', clips }])
    expect(buildChat([said(describe(clip, mention))]).items).toMatchObject([{ kind: 'user', text: '', clips }])
    expect(summarize([said(describe(clip, mention))]).title).toBe('bug.mp4')
  })
})
