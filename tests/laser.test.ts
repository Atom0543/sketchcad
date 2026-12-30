// Laser output: what is cut, in which order, how big, and what the head traces first.
import { beforeEach, expect, test } from 'vitest'
import { bzFlatten, bzSegs, cubicAt, segDist, tags, toBz, type Bz, type Pt, type Shape } from '../src/geom'
import { checkPaths, defaultLaser, hatchFills, joinLoops, kerfApply, kerfLayer, kerfLoose } from '../src/laser'
import { frameBox, outlines, toGcode, traceGcode } from '../src/gcode'

const rect = (x: number, y: number, w: number, h: number, o: object = {}): Shape => ({ t: 'rect', x, y, w, h, r: 0, tag: 'c', ...o })
const lines = (p: [number, number][], o: object = {}): Shape[] => p.map(([x, y], i) => ({ t: 'line', a: { x, y }, b: { x: p[(i + 1) % p.length][0], y: p[(i + 1) % p.length][1] }, tag: 'c', ...o }))
const L = { ...defaultLaser(), on: true, kerfOn: true, kerf: 1 }
const starts = (t: string) => [...t.matchAll(/^G0 X(\S+) Y(\S+)/gm)].map((m) => [+m[1], +m[2]])
beforeEach(() => { tags.splice(0, tags.length, { id: '0', name: 'Untagged', color: 0, visible: true, locked: false }, { id: 'c', name: 'Cut', color: 1, visible: true, locked: false }) })

test('kerf uses the cutting layer until another is picked', () => {
  expect(kerfLayer(L)).toBe('c')
  expect(kerfApply([rect(0, 0, 100, 100)], L)[0]).toMatchObject({ w: 101 })
  expect(kerfLayer({ ...L, kerfTag: 'deleted-layer' })).toBe('c')
})
test('kerf: a part inside a hole of another part still grows', () => {
  expect(kerfApply([rect(0, 0, 100, 100), rect(20, 20, 60, 60), rect(40, 40, 20, 20)], L).map((s) => (s as { w: number }).w)).toEqual([101, 59, 21])
})
test('kerf: an outline drawn as separate lines is joined and grown; a loose line is reported', () => {
  const j = joinLoops([...lines([[0, 0], [10, 0], [10, 10], [0, 10]]), { t: 'line', a: { x: 50, y: 0 }, b: { x: 60, y: 0 }, tag: 'c' }], L)
  expect(j.length).toBe(2)
  expect(kerfLoose(j, L)).toBe(1)
  const o = kerfApply(j, L)[0] as { pts: Pt[] }
  expect(Math.max(...o.pts.map((p) => p.x)) - Math.min(...o.pts.map((p) => p.x))).toBeCloseTo(11, 6)
})
test('holes are cut before the outline round them, also when that is made of lines', () => {
  const hole: Shape = { t: 'circle', c: { x: 50, y: 50 }, r: 5, tag: 'c' }
  for (const outer of [[rect(0, 0, 100, 100)], lines([[0, 0], [100, 0], [100, 100], [0, 100]])]) expect(starts(toGcode([...outer, hole], 1000, { x: 0, y: 0 }).text).slice(0, 2)).toEqual([[55, 50], [0, 0]])
})
test('a very large engraving does not overflow', () => {
  const l = hatchFills(Array.from({ length: 40 }, (_, i) => rect(i * 10, 0, 5, 400, { fill: '#000', tag: undefined })), 0.1)
  const g = toGcode(l, 1000, { x: 0, y: 0 })
  expect(l.length).toBeGreaterThan(150000)
  expect(g.box).toEqual({ x0: 0, y0: 0, x1: 395, y1: 400 })
}, 30000)
test('engraving burns what the screen shows: overlaps once, letter holes not at all', () => {
  const h = (s: Shape[]) => hatchFills(s, 1).filter((q) => q.t === 'line').map((q) => [q.a.x, q.b.x])
  expect(h([rect(0, 0, 10, 1, { fill: '#000' }), rect(5, 0, 10, 1, { fill: '#000' })])).toEqual([[0, 15]])
  expect(h([rect(0, 0, 10, 1, { fill: 'burn' }), rect(4, 0, 2, 1, { fill: 'paper' })])).toEqual([[0, 4], [6, 10]])
})
test('path check finds doubled outlines whatever they are drawn with', () => {
  const pl: Shape = { t: 'pl', closed: true, pts: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 4, y: 7 }] }, bz = toBz(rect(0, 0, 5, 5))!
  expect(checkPaths([pl, pl]).dup.length).toBe(1)
  expect(checkPaths([bz, bz]).dup.length).toBe(1)
  expect(checkPaths([rect(0, 0, 10, 10), ...lines([[0, 0], [10, 0], [10, 10], [0, 10]])]).dup.length).toBe(4)
  expect(checkPaths([rect(0, 0, 10, 10), rect(20, 0, 10, 10)]).dup.length).toBe(0)
  expect(checkPaths([{ t: 'line', a: { x: 0, y: 0 }, b: { x: 9, y: 9 } }, { t: 'line', a: { x: 0, y: 9 }, b: { x: 9, y: 0 } }]).dup.length).toBe(0) // crossing diagonals
})
test('the real-shape trace follows the outer outlines, covers the job and never fires', () => {
  const job = toGcode([{ t: 'circle', c: { x: 50, y: 50 }, r: 40, tag: 'c' }, rect(40, 40, 10, 10), rect(200, 0, 30, 60), { t: 'line', a: { x: 300, y: 10 }, b: { x: 320, y: 30 }, tag: 'c' }], 1000, { x: 0, y: 0 }).text
  const o = outlines(job), t = traceGcode(job)
  expect(o.length).toBe(3) // circle, rectangle, loose line; not the hole
  expect(o.find((p) => p.length > 100)!.every((p) => Math.abs(Math.hypot(p.x - 50, p.y - 50) - 40) < 0.01)).toBe(true)
  expect(frameBox(t)).toEqual(frameBox(job))
  expect(/S|M[34]/.test(t)).toBe(false)
})
test('curves stay within 0.01 mm when flattened', () => {
  const s: Bz = { t: 'bz', closed: false, nodes: [{ p: { x: 0, y: 0 }, ho: { x: 150, y: 100 } }, { p: { x: 0, y: 0 }, hi: { x: -150, y: 100 } }] }, f = bzFlatten(s)
  for (let i = 0; i <= 500; i++) { const q = cubicAt(bzSegs(s)[0], i / 500); expect(Math.min(...f.slice(1).map((p, j) => segDist(q, f[j], p)))).toBeLessThan(0.0101) }
})
