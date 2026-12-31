// G-code (GRBL, laser mode) from the drawing: one file with every layer, each at its own power / speed / passes.
import { type Pic, cableSpeed, raster } from './raster'
import { type Pt, type Shape, type Op, bzEdges, toBz, polyVerts, rectEdges, arcAt, sweepOf, tagOf, tags } from './geom'

export const defaultOp = (cut = false): Op => (cut ? { power: 100, speed: 300, passes: 1 } : { power: 50, speed: 3000, passes: 1 }) // placeholders until a material is chosen
export const isCut = (t: { name: string; op?: Op }) => (t.op?.mode ?? (/cut/i.test(t.name) ? 'cut' : 'engrave')) === 'cut'
/** AlgoLaser Alpha MK2 20W. Read from the user's own machine with $$ / $I and checked by moving it with the beam off (2026-12-22, see MACHINE.md):
 *  $130/$131 = 400, $30 = 1000, $32 = 1, max feed $110/$111 = 20040 / 18040, rapid $180/$181 = 20040 / 12628 mm/min, $120/$121 = 2000 mm/s2.
 *  The maker's web page claims more (400 x 410, 30000 / 40000 mm/min); the machine's own values win. */
export const MACHINE = { name: 'AlgoLaser Alpha MK2 20W', bedW: 400, bedH: 400, honeycomb: 400, feedX: 20040, feedY: 18040, rapidX: 20040, rapidY: 12628, accel: 2000, maxFeed: 20040, smax: 1000, airOn: 'M8', airOff: 'M9' }
/** Minutes for one straight run from stop to stop: axis limits + acceleration. */
export function runMin(dx: number, dy: number, len: number, speed: number, maxX: number, maxY: number): number {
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

type Rect4 = { x0: number; y0: number; x1: number; y1: number }
/** Extent of any number of points (Math.min(...list) breaks on big engravings). */
export function extent(lists: Iterable<Pt[]>): Rect4 {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const l of lists) for (const p of l) { if (p.x < b.x0) b.x0 = p.x; if (p.x > b.x1) b.x1 = p.x; if (p.y < b.y0) b.y0 = p.y; if (p.y > b.y1) b.y1 = p.y }
  return b
}
const same = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) < 0.01
const isRing = (p: Pt[]) => p.length > 3 && same(p[0], p[p.length - 1])
export const inRing = (p: Pt, v: Pt[]) => {
  let r = false
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) if (v[i].y > p.y !== v[j].y > p.y && p.x < ((v[j].x - v[i].x) * (p.y - v[i].y)) / (v[j].y - v[i].y) + v[i].x) r = !r
  return r
}
/**
 * Open pieces (lines, arcs, curves) whose ends meet two by two all the way round become one closed path.
 * `from` = which inputs went into each result. A point where three or more pieces meet is ambiguous: those stay as they are.
 */
export function linkLoops(ps: Pt[][]): { p: Pt[]; from: number[] }[] {
  const cells = new Map<string, number[]>(), nodes: { at: Pt; ends: [number, number][] }[] = [], nodeOf: [number, number][] = []
  const node = (p: Pt) => {
    const cx = Math.floor(p.x / 0.01), cy = Math.floor(p.y / 0.01)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of cells.get(`${cx + i},${cy + j}`) ?? []) if (same(nodes[n].at, p)) return n
    const k = `${cx},${cy}`; cells.set(k, [...(cells.get(k) ?? []), nodes.length])
    return nodes.push({ at: p, ends: [] }) - 1
  }
  ps.forEach((p, i) => {
    if (p.length < 2 || isRing(p) || same(p[0], p[p.length - 1])) return
    nodeOf[i] = [node(p[0]), node(p[p.length - 1])]
    nodeOf[i].forEach((n, e) => nodes[n].ends.push([i, e]))
  })
  const used = new Set<number>(), out: { p: Pt[]; from: number[] }[] = []
  ps.forEach((p, i) => {
    if (used.has(i)) return
    if (nodeOf[i]) {
      const first = nodeOf[i][0], from: number[] = [], loop: Pt[] = [p[0]]
      let k = i, e = 0
      while (true) {
        from.push(k)
        const run = e ? [...ps[k]].reverse() : ps[k], n = nodeOf[k][1 - e]
        for (let q = 1; q < run.length; q++) loop.push(run[q])
        if (nodes[n].ends.length !== 2) break
        if (n === first) { from.forEach((q) => used.add(q)); loop[loop.length - 1] = loop[0]; out.push({ p: loop, from }); return }
        ;[k, e] = nodes[n].ends.find(([q]) => q !== k)!
      }
    }
    used.add(i); out.push({ p, from: [i] })
  })
  return out
}
/** Cutting order: whatever lies deepest inside other outlines first, so nothing is cut in a part that has already come loose. */
export function insideFirst(ps: Pt[][]): Pt[][] {
  const box = ps.map((p) => extent([p])), ring = ps.map(isRing)
  const depth = ps.map((p, i) => ps.reduce((n, o, j) => n + +(j !== i && ring[j] && box[j].x0 <= box[i].x0 && box[j].y0 <= box[i].y0 && box[j].x1 >= box[i].x1 && box[j].y1 >= box[i].y1
    && (box[j].x1 - box[j].x0 + box[j].y1 - box[j].y0 > box[i].x1 - box[i].x0 + box[i].y1 - box[i].y0) && inRing({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }, o)), 0))
  return ps.map((_, i) => i).sort((a, b) => depth[b] - depth[a] || a - b).map((i) => ps[i])
}

/**
 * origin = the material sheet's corner (0,0 on the machine); without a sheet it is the drawing's lower-left corner.
 * smax = GRBL $30 (S value for full power). Layers run in tag order, the one called "Cut" last so parts are free only at the end.
 * Cut layers: inner outlines before the ones round them. ponytail: otherwise drawing order, no travel optimisation; add nearest-neighbour ordering if travel time matters.
 */
/** Air assist commands. The MK2 accepts M8 / M9 and M16 / M17 (M7, M106, M107 are errors). Which pair really drives the pump is not confirmed, so it stays editable. */
export type Air = { on: string; off: string }
const f = (n: number) => (+n.toFixed(3)).toString()
/** Writes one block of paths (already in machine coordinates) at one setting; returns the minutes it takes. */
function block(out: string[], ps: Pt[][], op: Op, cut: boolean, smax: number, label: string, at: { p: Pt }, air?: Air): number {
  // Never ask for more than the machine can move; power drops by the same share, so the energy per mm stays what was asked for (as M4 does by itself).
  const speed = Math.max(1, Math.min(op.speed || 1, MACHINE.maxFeed)), S = Math.round((Math.min(100, op.power) / 100) * smax * (speed / op.speed || 0))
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

/** pics = pictures to engrave, in drawing coordinates like the shapes; one on a cutting layer is left out. `write` false = sizes and times only, no text. */
export function toGcode(list: Shape[], smax: number, origin?: Pt, air?: Air, pics: Pic[] = [], bedW = MACHINE.bedW, write = true): { text: string; box: Rect4; minutes: number; moves: number; slow: number } {
  pics = pics.filter((p) => !isCut(picTag(p)))
  const all = list.flatMap((s) => paths(s).map((p) => ({ s, p }))).filter((q) => q.p.length > 1)
  const box = extent([...all.map((q) => q.p), ...pics.map((p) => [{ x: p.x, y: p.y }, { x: p.x + p.w, y: p.y + p.h }])]), x0 = origin?.x ?? box.x0, y0 = origin?.y ?? box.y0
  const out = [...HEAD], at = { p: { x: 0, y: 0 } }
  const order = [...tags].sort((a, b) => +isCut(a) - +isCut(b)) // engrave first, cut last: parts drop free only at the end
  let minutes = 0, moves = 0, slow = 0 // slow = speed at which the cable keeps up with the most detailed picture; 0 = it does already
  for (const t of order) {
    const mine = all.filter((q) => tagOf(q.s) === t).map((q) => q.p.map((v) => ({ x: v.x - x0, y: v.y - y0 })))
    const mineP = pics.filter((p) => picTag(p) === t)
    if (!(mine.length || mineP.length) || t.op?.skip) continue
    if (mineP.length) {
      const op = t.op ?? defaultOp()
      out.push(`; layer ${t.name}, picture: ${op.power}% ${op.speed} mm/min x${op.passes}`, 'M4 S0 ; engraving: dynamic power')
      if (air) out.push(op.air === false ? air.off : air.on)
      for (const p of mineP) {
        const q = { ...p, x: p.x - x0, y: p.y - y0 }, r = raster(write ? out : null, q, op, smax, bedW, at), v = cableSpeed(q, op, smax, bedW, r.rate)
        minutes += r.minutes; moves += r.moves
        if (v && (!slow || v < slow)) slow = v
      }
    }
    if (!mine.length) continue
    minutes += block(out, isCut(t) ? insideFirst(linkLoops(mine).map((q) => q.p)) : mine, t.op ?? defaultOp(isCut(t)), isCut(t), smax, `layer ${t.name}`, at, air)
  }
  return { text: write ? tail(out, air) : '', box, minutes, moves, slow }
}
const picTag = (p: Pic) => tags.find((t) => t.id === (p.tag ?? '0')) ?? tags[0]

/** Pictures leave Y out while a line stays level. */
const MOVE = /^G([01]) X(\S+)(?: Y(\S+))?/
/** Rectangle of everything a finished G-code file burns (its G1 moves), in machine mm. */
export function frameBox(text: string): { x0: number; y0: number; x1: number; y1: number } | null {
  let x = 0, y = 0, b: { x0: number; y0: number; x1: number; y1: number } | null = null
  const add = () => { b = b ? { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) } : { x0: x, y0: y, x1: x, y1: y } }
  for (const l of text.split('\n')) {
    const m = MOVE.exec(l)
    if (!m) continue
    if (m[1] === '1') add()
    x = +m[2]; y = m[3] ? +m[3] : y
    if (m[1] === '1') add()
  }
  return b
}
/** The burning paths of a finished G-code file. */
function burns(text: string): Pt[][] {
  const out: Pt[][] = []
  let cur: Pt[] = [{ x: 0, y: 0 }]
  for (const l of text.split('\n')) {
    const m = MOVE.exec(l)
    if (!m) continue
    const last = cur[cur.length - 1], p = { x: +m[2], y: m[3] ? +m[3] : last.y }
    if (m[1] === '1' && !m[3] && cur.length > 1) { cur[cur.length - 1] = p; continue } // one level picture line = one stretch
    if (m[1] === '0') { if (cur.length > 1) out.push(cur); cur = [p] } else cur.push(p)
  }
  if (cur.length > 1) out.push(cur)
  return out
}
/** Smallest convex outline round the points, closed. */
function hull(pts: Pt[]): Pt[] {
  const s = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), turn = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const half = (l: Pt[]) => { const h: Pt[] = []; for (const p of l) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p) } return h }
  const lo = half(s), up = half(s.reverse())
  return [...lo, ...up.slice(1)]
}
/**
 * What the head follows in a "real shape" trace: the outermost closed outlines, plus one tight loop round whatever burns outside them (open lines, engraving).
 * Many small outlines (text) or very fine ones would take ages: then one tight loop round everything.
 */
export function outlines(text: string): Pt[][] {
  const all = burns(text), rings = all.filter(isRing).map((p) => ({ p, b: extent([p]) })).sort((a, b) => (b.b.x1 - b.b.x0) * (b.b.y1 - b.b.y0) - (a.b.x1 - a.b.x0) * (a.b.y1 - a.b.y0))
  const top: typeof rings = [], holds = (q: Pt) => top.some(({ p, b }) => q.x >= b.x0 && q.x <= b.x1 && q.y >= b.y0 && q.y <= b.y1 && (inRing(q, p) || p.some((v) => same(v, q))))
  for (const r of rings) { if (!holds(r.p[0])) top.push(r); if (top.length > 30) break }
  if (top.length > 30 || top.reduce((n, r) => n + r.p.length, 0) > 8000) return [hull(all.flat())]
  const rest = all.flat().filter((q) => !holds(q))
  return [...top.map((r) => r.p), ...(rest.length ? [hull(rest)] : [])]
}
const TRACE_HEAD = (file: boolean) => [...(file ? [`; SketchCAD frame for ${MACHINE.name}: beam OFF, shows where the job will land`, '; home the machine first'] : []), 'M5', 'G21', 'G90', 'G54']
/** Two laps along those outlines with the beam off. */
export function traceGcode(text: string, file = false): string {
  const lap = outlines(text).flatMap(([a, ...l]) => [`G0 X${f(a.x)} Y${f(a.y)}`, ...l.map((v) => `G1 X${f(v.x)} Y${f(v.y)} F6000`)])
  return [...TRACE_HEAD(file), ...lap, ...lap, 'M5', ''].join('\n')
}
/** Two slow laps round that rectangle with the beam off, to see where the job will land. */
export function frameGcode(b: { x0: number; y0: number; x1: number; y1: number }, file = false): string {
  const lap = [[b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x0, b.y0]].map(([x, y]) => `G1 X${f(x)} Y${f(y)} F6000`)
  return [...TRACE_HEAD(file), `G0 X${f(b.x0)} Y${f(b.y0)}`, ...lap, ...lap, 'M5', ''].join('\n')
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
