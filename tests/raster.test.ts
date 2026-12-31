// Picture engraving: which dots burn, and the lines the machine gets.
import { beforeEach, expect, test } from 'vitest'
import { tags, type Eng, type Shape } from '../src/geom'
import { burnMap, cableSpeed, defaultEng, LINK, raster, type Pic } from '../src/raster'
import { frameBox, MACHINE, outlines, toGcode, traceGcode } from '../src/gcode'
import { parseProject } from '../src/io'

beforeEach(() => { tags.splice(0, tags.length, { id: '0', name: 'Untagged', color: 0, visible: true, locked: false }, { id: 'e', name: 'Engrave', color: 5, visible: true, locked: false, op: { power: 50, speed: 3000, passes: 1 } }, { id: 'c', name: 'Cut', color: 1, visible: true, locked: false }) })
const px = (...g: (number | [number, number])[]) => g.flatMap((v) => (Array.isArray(v) ? [v[0], v[0], v[0], v[1]] : [v, v, v, 255]))
const e = (o: Partial<Eng>): Eng => ({ ...defaultEng(), ...o })
const pic = (cols: number, rows: number, map: number[], o: Partial<Pic> = {}): Pic => ({ x: 10, y: 10, w: cols, h: rows, cols, rows, map: Uint8Array.from(map), tag: 'e', ...o })
const go = (p: Pic, op = { power: 100, speed: 3000, passes: 1 }) => { const out: string[] = [], r = raster(out, p, op, 1000, 400, { p: { x: 0, y: 0 } }); return { out, ...r } }

test('line art: dark burns, light does not; invert, mirror and threshold', () => {
  expect([...burnMap(px(0, 100, 200, 255), 4, 1, e({ mode: 'line' }))]).toEqual([255, 255, 0, 0])
  expect([...burnMap(px(0, 100, 200, 255), 4, 1, e({ mode: 'line', thr: 80 }))]).toEqual([255, 0, 0, 0])
  expect([...burnMap(px(0, 100, 200, 255), 4, 1, e({ mode: 'line', inv: true }))]).toEqual([0, 0, 255, 255])
  expect([...burnMap(px(0, 255, 255, 255), 4, 1, e({ mode: 'line', mir: true }))]).toEqual([0, 0, 0, 255])
})
test('see-through parts never burn, in any kind, inverted or not', () => {
  for (const mode of ['line', 'dither', 'gray'] as const) for (const inv of [false, true]) expect([...burnMap(px([0, 0], [255, 0], [0, 0], [255, 0]), 2, 2, e({ mode, inv, thr: 1 }))]).toEqual([0, 0, 0, 0])
})
test('gray follows darkness; white stays 0 and black is full', () => {
  const m = burnMap(px(255, 128, 0), 3, 1, e({ mode: 'gray' }))
  expect([m[0], m[2]]).toEqual([0, 255])
  expect(Math.abs(m[1] - 127)).toBeLessThan(6)
})
test('dots: the share of burnt dots matches the gray', () => {
  for (const g of [64, 128, 192]) {
    const m = burnMap(px(...Array(10000).fill(g)), 100, 100, e({}))
    expect(new Set(m).size).toBe(2)
    expect(m.filter(Boolean).length / 10000).toBeCloseTo(1 - g / 255, 1)
  }
})
test('brightness and contrast move the result the way they say', () => {
  const v = (o: Partial<Eng>, g: number) => burnMap(px(g), 1, 1, e({ mode: 'gray', ...o }))[0]
  expect(v({ bright: 40 }, 100)).toBeLessThan(v({}, 100))
  expect(v({ contrast: 60 }, 60)).toBeGreaterThan(v({}, 60))
  expect(v({ contrast: 60 }, 200)).toBeLessThan(v({}, 200))
})
test('lines: bottom row first, there and back, beam off before, between and after', () => {
  const { out } = go(pic(4, 2, [255, 0, 0, 255, 0, 255, 255, 0]))
  expect(out[0]).toBe('G0 X9.88 Y10.5'.replace('9.88', String(+(11 - (50 ** 2 / 4000 + 0.5)).toFixed(2))))
  expect(out.slice(1, 3)).toEqual(['G1 X11 F3000 S0', 'G1 X13 S1000'])
  expect(out[3]).toMatch(/^G1 X14\.\d+ S0$/)
  expect(out[4]).toMatch(/^G0 X15\.\d+ Y11\.5$/)
  expect(out.slice(5, 9)).toEqual(['G1 X14 F3000 S0', 'G1 X13 S1000', 'G1 X11 S0', 'G1 X10 S1000'])
  expect(out[9]).toMatch(/ S0$/)
})
test('grayscale scales S; a speed over the limit is capped with the same energy', () => {
  expect(go(pic(2, 1, [255, 128])).out.slice(2, 4)).toEqual(['G1 X11 S1000', 'G1 X12 S502'])
  const fast = go(pic(1, 1, [255]), { power: 100, speed: 40080, passes: 1 }).out
  expect(fast[1]).toContain(`F${MACHINE.maxFeed}`); expect(fast[2]).toContain('S500')
})
test('empty pictures and rows give no moves; passes repeat', () => {
  expect(go(pic(2, 2, [0, 0, 0, 0])).out).toEqual([])
  expect(go(pic(1, 2, [0, 255])).moves).toBe(4)
  expect(go(pic(1, 2, [0, 255]), { power: 10, speed: 1000, passes: 3 }).moves).toBe(12)
})
test('the run-in never leaves the bed', () => {
  const xs = go(pic(400, 1, Array(400).fill(255), { x: 0 }), { power: 100, speed: 20000, passes: 1 }).out.map((l) => +/X(\S+)/.exec(l)![1])
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 400])
})
test('job: picture first, cutting last; the trace goes round everything and never fires', () => {
  const frame: Shape = { t: 'rect', x: 5, y: 5, w: 40, h: 40, r: 0, tag: 'c' }
  const g = toGcode([frame], 1000, { x: 0, y: 0 }, undefined, [pic(20, 20, Array(400).fill(255))])
  expect(g.text.indexOf('picture')).toBeGreaterThan(0)
  expect(g.text.indexOf('picture')).toBeLessThan(g.text.indexOf('layer Cut'))
  expect(g.box).toEqual({ x0: 5, y0: 5, x1: 45, y1: 45 })
  expect(frameBox(g.text)).toEqual({ x0: 5, y0: 5, x1: 45, y1: 45 })
  const alone = toGcode([], 1000, { x: 0, y: 0 }, undefined, [pic(20, 20, Array(400).fill(255))]), a = frameBox(alone.text)!, t = frameBox(traceGcode(alone.text))!
  expect([t.x0 <= a.x0, t.y0 <= a.y0, t.x1 >= a.x1, t.y1 >= a.y1]).toEqual([true, true, true, true])
  expect(traceGcode(alone.text)).not.toMatch(/S[1-9]|M[34]/)
  expect(outlines(alone.text).length).toBe(1)
})
test('a picture on a cutting or switched-off layer is never written', () => {
  expect(toGcode([], 1000, { x: 0, y: 0 }, undefined, [pic(2, 2, [255, 255, 255, 255], { tag: 'c' })]).text).not.toMatch(/S[1-9]/)
  tags[1].op!.skip = true
  expect(toGcode([], 1000, { x: 0, y: 0 }, undefined, [pic(2, 2, [255, 255, 255, 255])]).text).not.toMatch(/S[1-9]/)
})
test('counting without text gives the same numbers', () => {
  const p = [pic(50, 50, Array.from({ length: 2500 }, (_, i) => (i * 7919) % 3 ? 0 : 255))], a = toGcode([], 1000, { x: 0, y: 0 }, undefined, p), b = toGcode([], 1000, { x: 0, y: 0 }, undefined, p, 400, false)
  expect({ ...b, text: '' }).toEqual({ ...a, text: '' }); expect(b.text).toBe('')
})
test('cable: fine dots at high speed ask for a lower one, plain areas do not', () => {
  const dense = pic(500, 40, Array.from({ length: 20000 }, (_, i) => (i % 2 ? 255 : 0)), { w: 50, h: 4 })
  const op = { power: 50, speed: 10000, passes: 1 }, r = go(dense, op).rate, v = cableSpeed(dense, op, 1000, 400, r)
  expect(r).toBeGreaterThan(LINK); expect(v).toBeLessThan(10000); expect(v).toBeGreaterThan(2000)
  expect(go(dense, { ...op, speed: v }).rate).toBeLessThanOrEqual(LINK)
  const plain = pic(500, 40, Array(20000).fill(255), { w: 50, h: 4 })
  expect(cableSpeed(plain, op, 1000, 400, go(plain, op).rate)).toBe(0)
})
test('project: engraving settings survive and bad ones are repaired', () => {
  const im = { t: 'image', x: 0, y: 0, w: 1, h: 1, img: 'a', op: 1 }, f = (eng: unknown) => (parseProject(JSON.stringify({ app: 'sketchcad', v: 1, unit: 'mm', shapes: [{ ...im, eng }], images: {}, defs: {}, tags: [] })).shapes[0] as { eng?: Eng }).eng
  expect(f({ mode: 'gray', bright: 5, contrast: -5, thr: 40, mir: true })).toEqual({ mode: 'gray', bright: 5, contrast: -5, thr: 40, mir: true })
  expect(f({ mode: '<b>', bright: 'x', contrast: 1e9, thr: null, inv: 'yes' })).toEqual({ mode: 'dither', bright: 0, contrast: 100, thr: 50 })
  expect(f(undefined)).toBeUndefined()
})
