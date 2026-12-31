// Laser-cutting helpers: kerf offset, open/duplicate path check, sheet utilisation. Pure geometry, opt-in from the UI.
import { type Pt, type Shape, type Rect, dist, mid, polyEdges, polyVerts, rectEdges, arcAt, plEdges, tagOf, tags, bzFlatten, bzEdges, toBz, pointInside } from './geom'
import { type Test, MACHINE, extent, isCut, linkLoops, paths } from './gcode'

// bedW/bedH = machine work area (mm); bx/by = where the bed's (0,0) corner sits in the drawing (set the first time the job window opens)
export type Laser = { on: boolean; colors: boolean; kerfOn: boolean; kerf: number; kerfTag: string; fillGap: number; smax: number; bedW: number; bedH: number; bx?: number; by?: number; layout?: Record<string, Pt & { r?: number }>; air: boolean; airOnCmd: string; airOffCmd: string; test?: Test } // layout = per-part shift + turn (degrees, about the part's centre) on the bed (job only, the drawing stays put)
export const defaultLaser = (): Laser => ({ on: false, colors: true, kerfOn: false, kerf: 0.2, kerfTag: '', fillGap: 0.1, smax: MACHINE.smax, bedW: MACHINE.bedW, bedH: MACHINE.bedH, air: false, airOnCmd: MACHINE.airOn, airOffCmd: MACHINE.airOff })
/** Pure colours that laser software maps to layers (index = AutoCAD colour number). */
export const LASER_HEX = ['#000000', '#ff0000', '#e6b800', '#00b400', '#00b4e6', '#0000ff', '#ff00ff', '#000000']
export const laserColor = (s: Shape) => LASER_HEX[tagOf(s).color] ?? '#000000'

type Closed = Extract<Shape, { t: 'rect' | 'circle' | 'poly' | 'pl' | 'bz' }>
export const isClosed = (s: Shape): s is Closed => s.t === 'rect' || s.t === 'circle' || s.t === 'poly' || ((s.t === 'pl' || s.t === 'bz') && s.closed)
const plArea = (p: Pt[]) => Math.abs(p.reduce((a, q, i) => a + (q.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * q.y), 0)) / 2
export function area(s: Closed): number {
  if (s.t === 'rect') return s.w * s.h - (4 - Math.PI) * s.r * s.r
  if (s.t === 'circle') return Math.PI * s.r * s.r
  if (s.t === 'poly') return s.n * s.ap * s.ap * Math.tan(Math.PI / s.n)
  return plArea(s.t === 'bz' ? bzFlatten(s) : s.pts)
}
export function repPoint(s: Closed): Pt {
  if (s.t === 'rect') return { x: s.x + s.w / 2, y: s.y + s.h / 2 }
  if (s.t === 'circle' || s.t === 'poly') return s.c
  const v = s.t === 'bz' ? bzFlatten(s) : s.pts
  return { x: v.reduce((a, q) => a + q.x, 0) / v.length, y: v.reduce((a, q) => a + q.y, 0) / v.length }
}
export function containsPt(s: Closed, p: Pt): boolean {
  if (s.t === 'rect') return p.x > s.x && p.x < s.x + s.w && p.y > s.y && p.y < s.y + s.h
  return pointInside(s, p)
}
/** A point on the outline itself: unlike the middle, it never falls into a gap or hole of the shape. */
const rimPoint = (s: Closed): Pt => s.t === 'rect' ? { x: s.x + s.w / 2, y: s.y } : s.t === 'circle' ? { x: s.c.x + s.r, y: s.c.y } : s.t === 'poly' ? polyVerts(s)[0] : s.t === 'bz' ? s.nodes[0].p : s.pts[0]
/** Inside an odd number of outlines = a hole; a part lying in another part's hole is inside two and is a part again. */
const isHole = (s: Closed, all: Closed[]) => { const p = rimPoint(s), a = area(s); return all.filter((o) => o !== s && (o.tag ?? '0') === (s.tag ?? '0') && area(o) > a && containsPt(o, p)).length % 2 === 1 }
/** The layer kerf applies to: the one picked, else the first one that cuts. The panel shows this same value. */
export const kerfLayer = (L: Laser) => (L.kerfTag && tags.some((t) => t.id === L.kerfTag) ? L.kerfTag : tags.find((t) => isCut(t))?.id ?? '0')
/** Outlines drawn as separate lines / arcs become one closed path, so kerf can be applied to them. No change when kerf is off. */
export function joinLoops(list: Shape[], L: Laser): Shape[] {
  if (!L.kerfOn || !(L.kerf > 0)) return list
  const k = kerfLayer(L), open = list.map((s, i) => ({ s, i })).filter(({ s }) => (s.tag ?? '0') === k && !isClosed(s) && paths(s).length === 1)
  const at = new Map<number, Shape>(), gone = new Set<number>()
  for (const l of linkLoops(open.map(({ s }) => paths(s)[0]))) {
    if (l.from.length < 2) continue
    const [a, ...rest] = l.from.map((q) => open[q])
    at.set(a.i, { t: 'pl', pts: l.p.slice(0, -1), closed: true, tag: a.s.tag, g: a.s.g }); rest.forEach((q) => gone.add(q.i))
  }
  return list.map((s, i) => at.get(i) ?? s).filter((_, i) => !gone.has(i))
}
/** Lines on the kerf layer that belong to no closed outline: they are cut on the line, without compensation. */
export const kerfLoose = (joined: Shape[], L: Laser) => (L.kerfOn && L.kerf > 0 ? joined.filter((s) => (s.tag ?? '0') === kerfLayer(L) && !isClosed(s) && paths(s).length).length : 0)

function offsetPoly(pts: Pt[], d: number): Pt[] | null {
  const n = pts.length
  if (n < 3) return null
  const ccw = pts.reduce((a, q, i) => a + (q.x * pts[(i + 1) % n].y - pts[(i + 1) % n].x * q.y), 0) > 0
  const nrm = (a: Pt, b: Pt): Pt => { const L = dist(a, b) || 1, dx = (b.x - a.x) / L, dy = (b.y - a.y) / L; return ccw ? { x: dy, y: -dx } : { x: -dy, y: dx } }
  const out = pts.map((p, i) => {
    const n1 = nrm(pts[(i + n - 1) % n], p), n2 = nrm(p, pts[(i + 1) % n])
    const k = Math.min(1 / Math.max(1 + n1.x * n2.x + n1.y * n2.y, 0.25), 4) // miter limit
    return { x: p.x + (n1.x + n2.x) * d * k, y: p.y + (n1.y + n2.y) * d * k }
  })
  return plArea(out) > 1e-9 && (d > 0 || plArea(out) < plArea(pts)) ? out : null
}
/** Grow outer contours by kerf/2 and shrink holes by kerf/2 on the chosen tag, so the cut part ends up the drawn size. */
export function kerfApply(list: Shape[], L: Laser): Shape[] {
  const half = L.kerf / 2
  if (!L.kerfOn || !(half > 0)) return list
  const layer = kerfLayer(L)
  const mine = list.filter((s): s is Closed => isClosed(s) && !s.fo && (s.tag ?? '0') === layer)
  return list.map((s) => {
    if (!isClosed(s) || !mine.includes(s)) return s
    const d = isHole(s, mine) ? -half : half
    if (s.t === 'rect') return s.w + 2 * d > 0 && s.h + 2 * d > 0 ? { ...s, x: s.x - d, y: s.y - d, w: s.w + 2 * d, h: s.h + 2 * d, r: s.r > 0 ? Math.max(0, s.r + d) : 0 } : s
    if (s.t === 'circle') return s.r + d > 0 ? { ...s, r: s.r + d } : s
    if (s.t === 'poly') return s.ap + d > 0 ? { ...s, ap: s.ap + d } : s
    const o = offsetPoly(s.t === 'bz' ? bzFlatten(s) : s.pts, d)
    return o ? { t: 'pl', pts: o, closed: true, tag: s.tag, g: s.g, fill: s.fill } : s
  })
}

/**
 * Engraving a filled area = parallel lines `gap` mm apart. Laser programs (LightBurn, LaserGRBL) ignore SVG fills, and DXF has none,
 * so the area is written as plain lines on the shape's layer. What is on top wins, as on the screen: a later fill adds its area, a 'paper' one (hole of a letter) takes it away.
 */
export function hatchFills(list: Shape[], gap: number): Shape[] {
  if (!(gap > 0)) return list
  const polyOf = (s: Shape): Pt[] | null => {
    if (s.t === 'circle') return Array.from({ length: 180 }, (_, i) => ({ x: s.c.x + s.r * Math.cos((i * 2 * Math.PI) / 180), y: s.c.y + s.r * Math.sin((i * 2 * Math.PI) / 180) }))
    if (s.t === 'rect') { if (s.r > 0) { const z = toBz(s); return z ? bzEdges(z).map(([a]) => a) : null } return rectEdges(s).map(([a]) => a) }
    if (s.t === 'poly') return polyVerts(s)
    if (s.t === 'pl' && s.closed) return s.pts
    if (s.t === 'bz' && s.closed) return bzEdges(s).map(([a]) => a)
    return null
  }
  type Area = { polys: Pt[][]; y0: number; y1: number; off: boolean }
  const groups = new Map<string, { tag?: string; areas: Area[] }>()
  for (const s of list) {
    const p = s.fill ? polyOf(s) : null
    if (!p || p.length < 3) continue
    const k = s.tag ?? '0'
    if (!groups.has(k)) groups.set(k, { tag: s.tag, areas: [] })
    const b = extent([p])
    groups.get(k)!.areas.push({ polys: [p, ...(s.t === 'pl' ? s.holes ?? [] : [])], y0: b.y0, y1: b.y1, off: s.fill === 'paper' })
  }
  const lines: Shape[] = []
  for (const g of groups.values()) {
    let y0 = Infinity, y1 = -Infinity
    for (const a of g.areas) { y0 = Math.min(y0, a.y0); y1 = Math.max(y1, a.y1) }
    const step = Math.max(gap, (y1 - y0) / 20000)
    for (let y = y0 + step / 2; y < y1; y += step) {
      let on: [number, number][] = [] // burnt stretches so far, apart from each other
      for (const { polys, y0: a0, y1: a1, off } of g.areas) {
        if (y < a0 || y > a1) continue
        const xs: number[] = []
        for (const poly of polys) for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[j], b = poly[i]
          if (a.y <= y !== b.y <= y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x))
        }
        xs.sort((p, q) => p - q)
        for (let i = 0; i + 1 < xs.length; i += 2) {
          let [l, r] = [xs[i], xs[i + 1]]
          if (off) on = on.flatMap(([a, b]): [number, number][] => (b <= l || a >= r ? [[a, b]] : [...(a < l ? [[a, l] as [number, number]] : []), ...(b > r ? [[r, b] as [number, number]] : [])]))
          else {
            on = on.filter(([a, b]) => { if (b < l || a > r) return true; l = Math.min(l, a); r = Math.max(r, b); return false })
            on.push([l, r])
          }
        }
      }
      for (const [l, r] of on.sort((p, q) => p[0] - q[0])) if (r - l > 1e-6) lines.push({ t: 'line', a: { x: l, y }, b: { x: r, y }, tag: g.tag })
    }
  }
  return [...list.filter((s) => !s.fo).map((s) => (s.fill ? { ...s, fill: undefined } : s)), ...lines]
}

export type Check = { open: Pt[]; dup: Pt[] }
/** Find loose path ends and doubled-up geometry (a laser would cut those twice or leave a gap). */
export function checkPaths(list: Shape[]): Check {
  const eps = 0.05
  const ends: Pt[] = []
  const seen = new Set<string>(), dup: Pt[] = []
  const key = (...n: number[]) => n.map((v) => Math.round(v / 0.01) || 0).join(',')
  const edge = (a: Pt, b: Pt) => 'L' + (a.x < b.x || (a.x === b.x && a.y <= b.y) ? key(a.x, a.y, b.x, b.y) : key(b.x, b.y, a.x, a.y))
  /** One mark per shape, on the first stretch another shape already covers. */
  const note = (parts: [string, Pt][]) => { const hit = parts.find(([k]) => seen.has(k)); if (hit) dup.push(hit[1]); for (const [k] of parts) seen.add(k) }
  const edges = (e: [Pt, Pt][]) => note(e.map(([a, b]) => [edge(a, b), mid(a, b)]))
  for (const s of list) {
    if (s.t === 'line') { ends.push(s.a, s.b); edges([[s.a, s.b]]) }
    else if (s.t === 'arc') { ends.push(arcAt(s, 0), arcAt(s, 1)); note([['A' + key(s.c.x, s.c.y, s.r, arcAt(s, 0).x, arcAt(s, 0).y, arcAt(s, 1).x, arcAt(s, 1).y), arcAt(s, 0.5)]]) }
    else if (s.t === 'bz') { if (!s.closed && s.nodes.length > 1) ends.push(s.nodes[0].p, s.nodes[s.nodes.length - 1].p); edges(bzEdges(s)) }
    else if (s.t === 'pl') { if (!s.closed && s.pts.length > 1) ends.push(s.pts[0], s.pts[s.pts.length - 1]); edges(plEdges(s)) }
    else if (s.t === 'circle') note([['C' + key(s.c.x, s.c.y, s.r), s.c]])
    else if (s.t === 'rect') { if (s.r > 0) note([['R' + key(s.x, s.y, s.w, s.h, s.r), { x: s.x + s.w / 2, y: s.y }]]); else edges(rectEdges(s)) }
    else if (s.t === 'poly') edges(polyEdges(s))
  }
  const open = ends.filter((e, i) => !ends.some((o, j) => j !== i && dist(e, o) <= eps && Math.floor(i / 2) !== Math.floor(j / 2)))
  return { open, dup }
}

export function sheetStats(list: Shape[], sheet: Rect) {
  const closed = list.filter((s): s is Closed => isClosed(s) && !(s.t === 'rect' && s.sheet))
  const inside = (s: Closed) => {
    const p = repPoint(s)
    return p.x >= sheet.x && p.x <= sheet.x + sheet.w && p.y >= sheet.y && p.y <= sheet.y + sheet.h
  }
  const gross = closed.filter((s) => inside(s) && !isHole(s, closed)).reduce((a, s) => a + area(s), 0)
  const holes = closed.filter((s) => inside(s) && isHole(s, closed)).reduce((a, s) => a + area(s), 0)
  return { used: gross - holes, util: (gross - holes) / (sheet.w * sheet.h), outside: closed.filter((s) => !inside(s)).length }
}

// ponytail: tiny dev-only self-check
if (import.meta.env?.DEV) {
  const big: Shape = { t: 'rect', x: 0, y: 0, w: 100, h: 100, r: 0, tag: '0' }, hole: Shape = { t: 'circle', c: { x: 50, y: 50 }, r: 10, tag: '0' }
  const out = kerfApply([big, hole], { ...defaultLaser(), on: true, kerfOn: true, kerf: 1, kerfTag: '0' })
  console.assert(out[0].t === 'rect' && out[0].w === 101 && out[1].t === 'circle' && out[1].r === 9.5, 'kerf outer grows, hole shrinks')
  const c = checkPaths([{ t: 'line', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } }, { t: 'line', a: { x: 10, y: 0 }, b: { x: 10, y: 10 } }, { t: 'line', a: { x: 10, y: 0 }, b: { x: 0, y: 0 } }])
  console.assert(c.dup.length === 1 && c.open.length === 1, 'checkPaths')
}
