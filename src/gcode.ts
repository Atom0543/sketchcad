// G-code (GRBL, laser mode) from the drawing: one file with every layer, each at its own power / speed / passes.
import { type Pt, type Shape, type Op, bzEdges, toBz, polyVerts, rectEdges, arcAt, sweepOf, tagOf, tags } from './geom'

export const defaultOp = (cut = false): Op => (cut ? { power: 100, speed: 300, passes: 1 } : { power: 50, speed: 3000, passes: 1 }) // placeholders until a material is chosen
export const isCut = (t: { name: string; op?: Op }) => (t.op?.mode ?? (/cut/i.test(t.name) ? 'cut' : 'engrave')) === 'cut'
/** AlgoLaser Alpha MK2 20W. Read from the user's own machine with $$ / $I and checked by moving it with the beam off (2026-12-22, see MACHINE.md):
 *  $130/$131 = 400, $30 = 1000, $32 = 1, max feed $110/$111 = 20040 / 18040, rapid $180/$181 = 20040 / 12628 mm/min, $120/$121 = 2000 mm/s2.
 *  The maker's web page claims more (400 x 410, 30000 / 40000 mm/min); the machine's own values win. */
export const MACHINE = { name: 'AlgoLaser Alpha MK2 20W', bedW: 400, bedH: 400, honeycomb: 400, feedX: 20040, feedY: 18040, rapidX: 20040, rapidY: 12628, accel: 2000, maxFeed: 20040, smax: 1000, airOn: 'M8', airOff: 'M9' }
/** Minutes for one straight run from stop to stop: axis limits + acceleration. */
function runMin(dx: number, dy: number, len: number, speed: number, maxX: number, maxY: number): number {
  const d = Math.hypot(dx, dy)
  if (!(len > 0)) return 0
  const v = Math.min(speed, dx ? (maxX * d) / Math.abs(dx) : Infinity, dy ? (maxY * d) / Math.abs(dy) : Infinity) / 60, a = MACHINE.accel // mm/s
  return (len >= (v * v) / a ? len / v + v / a : 2 * Math.sqrt(len / a)) / 60
}
/** Minutes to follow a polyline. ponytail: full stop at corners over 30 degrees, no slowing at smaller ones (the machine's junction rule is finer). */
function pathMin(p: Pt[], speed: number): number {
  let min = 0, len = 0
  for (let i = 1; i < p.length; i++) {
    const dx = p[i].x - p[i - 1].x, dy = p[i].y - p[i - 1].y, n = p[i + 1]
    len += Math.hypot(dx, dy)
    const turn = n ? Math.abs(Math.atan2(dx * (n.y - p[i].y) - dy * (n.x - p[i].x), dx * (n.x - p[i].x) + dy * (n.y - p[i].y))) : Math.PI
    if (turn > Math.PI / 6) { min += runMin(dx, dy, len, speed, MACHINE.feedX, MACHINE.feedY); len = 0 }
  }
  return min
}

/** Polylines of a shape (closed ones end where they start). Text / dimensions are not cut. */
export function paths(s: Shape): Pt[][] {
  const chain = (e: [Pt, Pt][]) => (e.length ? [[e[0][0], ...e.map(([, b]) => b)]] : [])
  if (s.t === 'line') return [[s.a, s.b]]
  if (s.t === 'rect') { if (s.r > 0) { const z = toBz(s); return z ? chain(bzEdges(z)) : [] } const p = rectEdges(s).map(([a]) => a); return [[...p, p[0]]] }
  if (s.t === 'circle') return [Array.from({ length: 361 }, (_, i) => ({ x: s.c.x + s.r * Math.cos((i * Math.PI) / 180), y: s.c.y + s.r * Math.sin((i * Math.PI) / 180) }))]
  if (s.t === 'arc') { const n = Math.max(2, Math.ceil((sweepOf(s) * 180) / Math.PI)); return [Array.from({ length: n + 1 }, (_, i) => arcAt(s, i / n))] }
  if (s.t === 'poly') { const p = polyVerts(s); return [[...p, p[0]]] }
  if (s.t === 'pl') return [s.closed ? [...s.pts, s.pts[0]] : s.pts]
  if (s.t === 'bz') return chain(bzEdges(s))
  return []
}

/**
 * origin = the material sheet's corner (0,0 on the machine); without a sheet it is the drawing's lower-left corner.
 * smax = GRBL $30 (S value for full power). Layers run in tag order, the one called "Cut" last so parts are free only at the end.
 * ponytail: paths run in drawing order, no travel optimisation; add nearest-neighbour ordering if travel time matters.
 */
/** Air assist commands. The MK2 accepts M8 / M9 and M16 / M17 (M7, M106, M107 are errors). Which pair really drives the pump is not confirmed, so it stays editable. */
export type Air = { on: string; off: string }
const f = (n: number) => (+n.toFixed(3)).toString()
/** Writes one block of paths (already in machine coordinates) at one setting; returns the minutes it takes. */
function block(out: string[], ps: Pt[][], op: Op, cut: boolean, smax: number, label: string, at: { p: Pt }, air?: Air): number {
  // Never ask for more than the machine can move; power drops by the same share, so the energy per mm stays what was asked for (as M4 does by itself).
  const speed = Math.min(op.speed, MACHINE.maxFeed), S = Math.round((Math.min(100, op.power) / 100) * smax * (speed / op.speed))
  op = { ...op, speed }
  let minutes = 0
  out.push(`; ${label}: ${op.power}% ${op.speed} mm/min x${op.passes}${air ? (op.air === false ? ' air off' : ' air on') : ''}`, cut ? 'M3 S0 ; cutting: constant power' : 'M4 S0 ; engraving: dynamic power')
  if (air) out.push(op.air === false ? air.off : air.on)
  for (let pass = 0; pass < op.passes; pass++) for (const p of ps) {
    out.push(`G0 X${f(p[0].x)} Y${f(p[0].y)}`, `G1 X${f(p[1].x)} Y${f(p[1].y)} F${op.speed} S${S}`)
    for (const v of p.slice(2)) out.push(`G1 X${f(v.x)} Y${f(v.y)}`)
    const dx = p[0].x - at.p.x, dy = p[0].y - at.p.y
    minutes += runMin(dx, dy, Math.hypot(dx, dy), Infinity, MACHINE.rapidX, MACHINE.rapidY) + pathMin(p, op.speed)
    at.p = p[p.length - 1]
  }
  return minutes
}
const HEAD = [`; SketchCAD for ${MACHINE.name}`, '; home the machine first: X0 Y0 is the front-left corner', 'G21 ; mm', 'G90 ; absolute', 'G54 ; work coordinates', 'M4 S0 ; laser mode: power follows speed ($32=1 needed)']
/** GRBL acts on ? ! ~ and on bytes over 0x7F the moment they arrive, even inside a comment, so a Thai layer name could pause the job or change its speed or power. */
const ascii = (s: string) => s.replace(/[^\n\x20-\x7e]|[?!~]/g, '')
const tail = (out: string[], air?: Air) => { out.push('M5', ...(air ? [air.off] : []), 'G0 X0 Y0', ''); return ascii(out.join('\n')) }

export function toGcode(list: Shape[], smax: number, origin?: Pt, air?: Air): { text: string; box: { x0: number; y0: number; x1: number; y1: number }; minutes: number } {
  const all = list.flatMap((s) => paths(s).map((p) => ({ s, p }))).filter((q) => q.p.length > 1)
  const xs = all.flatMap((q) => q.p.map((v) => v.x)), ys = all.flatMap((q) => q.p.map((v) => v.y))
  const bx0 = Math.min(...xs), by0 = Math.min(...ys), x0 = origin?.x ?? bx0, y0 = origin?.y ?? by0
  const out = [...HEAD], at = { p: { x: 0, y: 0 } }
  const order = [...tags].sort((a, b) => +isCut(a) - +isCut(b)) // engrave first, cut last: parts drop free only at the end
  let minutes = 0
  for (const t of order) {
    const mine = all.filter((q) => tagOf(q.s) === t).map((q) => q.p.map((v) => ({ x: v.x - x0, y: v.y - y0 })))
    if (!mine.length || t.op?.skip) continue
    minutes += block(out, mine, t.op ?? defaultOp(isCut(t)), isCut(t), smax, `layer ${t.name}`, at, air)
  }
  return { text: tail(out, air), box: { x0: bx0, y0: by0, x1: Math.max(...xs), y1: Math.max(...ys) }, minutes }
}

/** Rectangle of everything a finished G-code file burns (its G1 moves), in machine mm. */
export function frameBox(text: string): { x0: number; y0: number; x1: number; y1: number } | null {
  let x = 0, y = 0, b: { x0: number; y0: number; x1: number; y1: number } | null = null
  const add = () => { b = b ? { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) } : { x0: x, y0: y, x1: x, y1: y } }
  for (const l of text.split('\n')) {
    const m = /^G([01]) X(\S+) Y(\S+)/.exec(l)
    if (!m) continue
    if (m[1] === '1') add()
    x = +m[2]; y = +m[3]
    if (m[1] === '1') add()
  }
  return b
}
/** Two slow laps round that rectangle with the beam off, to see where the job will land. */
export function frameGcode(b: { x0: number; y0: number; x1: number; y1: number }, file = false): string {
  const lap = [[b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x0, b.y0]].map(([x, y]) => `G1 X${f(x)} Y${f(y)} F6000`)
  return [...(file ? [`; SketchCAD frame for ${MACHINE.name}: beam OFF, shows where the job will land`, '; home the machine first'] : []), 'M5', 'G21', 'G90', 'G54', `G0 X${f(b.x0)} Y${f(b.y0)}`, ...lap, ...lap, 'M5', ''].join('\n')
}

/** Material test: a cols x rows grid of squares at (x, y) on the bed. Power rises left to right, speed rises bottom to top.
 *  Engrave = filled squares, cut = outlines. A short engraved tick left of the bottom-left square marks the lowest corner. */
export type Test = { cut: boolean; p0: number; p1: number; v0: number; v1: number; cols: number; rows: number; size: number; passes: number; x: number; y: number }
export const testCell = (T: Test, c: number, r: number) => ({
  power: Math.round(T.p0 + ((T.p1 - T.p0) * c) / Math.max(1, T.cols - 1)),
  speed: Math.round(T.v0 + ((T.v1 - T.v0) * r) / Math.max(1, T.rows - 1)),
})
export const testBox = (T: Test) => ({ x0: T.x - 4, y0: T.y, x1: T.x + T.cols * T.size * 1.5, y1: T.y + T.rows * T.size * 1.5 })
export function testGcode(T: Test, smax: number, gap: number, air?: Air): { text: string; minutes: number } {
  const out = [...HEAD], at = { p: { x: 0, y: 0 } }, step = T.size * 1.5, s = T.size
  let minutes = block(out, [[{ x: T.x - 3, y: T.y }, { x: T.x - 3, y: T.y + s }]], { power: T.p0, speed: Math.max(T.v0, T.v1), passes: 1 }, false, smax, 'corner mark (light: lowest power, fastest speed)', at, air)
  for (let r = 0; r < T.rows; r++) for (let c = 0; c < T.cols; c++) {
    const x = T.x + c * step, y = T.y + r * step, cell = testCell(T, c, r)
    const ps: Pt[][] = T.cut ? [[{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }, { x, y }]]
      : Array.from({ length: Math.max(1, Math.floor(s / gap)) }, (_, i) => [{ x, y: y + (i + 0.5) * gap }, { x: x + s, y: y + (i + 0.5) * gap }])
    minutes += block(out, ps, { ...cell, passes: T.passes }, T.cut, smax, `column ${c + 1} row ${r + 1}`, at, air)
  }
  return { text: tail(out, air), minutes }
}

// ponytail: dev-only check of the test grid corners
if (import.meta.env?.DEV) {
  const T: Test = { cut: true, p0: 60, p1: 100, v0: 200, v1: 1000, cols: 5, rows: 5, size: 10, passes: 1, x: 10, y: 10 }
  const fb = frameBox(testGcode(T, 1000, 0.1).text)!
  console.assert(fb.x0 === 7 && fb.y0 === 10 && fb.x1 === 80 && fb.y1 === 80 && !/S|M[34]/.test(frameGcode(fb)), 'frame covers the test grid and never fires')
  console.assert(testCell(T, 0, 0).power === 60 && testCell(T, 4, 4).power === 100 && testCell(T, 0, 4).speed === 1000, 'testCell corners')
  console.assert(testGcode(T, 1000, 0.1, { on: 'M16', off: 'M17' }).text.includes('F1000 S1000'), 'testGcode top-right cell')
  console.assert(!/[^\n\x20-\x7e]|[?!~]/.test(testGcode(T, 1000, 0.1, { on: 'M8 ; ลม!?~', off: 'M9' }).text), 'only plain ASCII reaches the machine')
  console.assert(Math.abs(runMin(380, 0, 380, Infinity, MACHINE.rapidX, MACHINE.rapidY) * 60 - 1.305) < 0.01, 'rapid time: 380 mm in X')
  console.assert(testGcode({ ...T, v1: 90000 }, 1000, 0.1).text.includes('F20040 S223') && !testGcode({ ...T, v1: 90000 }, 1000, 0.1).text.includes('F90000'), 'feed capped at the machine maximum')
}
