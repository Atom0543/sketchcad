// Pictures to engraving lines. Numbers only, no DOM: picture.ts does the canvas part.
import { type Eng, type Op, type Pt } from './geom'
import { MACHINE, runMin } from './gcode'

/** x, y = lower left corner in machine mm; map = burn strength 0-255 per dot, top row first. */
export type Pic = { x: number; y: number; w: number; h: number; cols: number; rows: number; map: Uint8Array; tag?: string }
export const defaultEng = (): Eng => ({ mode: 'dither', bright: 0, contrast: 0, thr: 50 })
export const MAX_DOTS = 2e7, MAX_MOVES = 3e6
/** Bytes a second the cable can carry at 115200 baud, with a fifth kept free for answers and status. */
export const LINK = (115200 / 10) * 0.8
const LEVELS = 31 // steps of power in grayscale; more would only make the job longer

export const dots = (w: number, h: number, gap: number) => ({ cols: Math.max(1, Math.round(w / gap)), rows: Math.max(1, Math.round(h / gap)) })

/** How strongly every dot burns. Dark burns, light does not; see-through parts never burn, also when inverted. */
export function burnMap(rgba: ArrayLike<number>, cols: number, rows: number, e: Eng): Uint8Array {
  const out = new Uint8Array(cols * rows), v = new Float32Array(cols * rows), k = e.contrast >= 0 ? 1 + e.contrast / 50 : 1 + e.contrast / 100
  for (let i = 0; i < v.length; i++) {
    const q = i * 4, lum = Math.max(0, Math.min(255, (0.299 * rgba[q] + 0.587 * rgba[q + 1] + 0.114 * rgba[q + 2] - 127.5) * k + 127.5 + e.bright * 1.275))
    v[i] = ((e.inv ? lum : 255 - lum) * rgba[q + 3]) / 255
  }
  const at = (x: number, y: number) => y * cols + (e.mir ? cols - 1 - x : x)
  if (e.mode === 'dither') {
    for (let y = 0; y < rows; y++) { // error diffusion, back and forth so it leaves no slanted streaks
      const d = y % 2 ? -1 : 1
      for (let n = 0, x = d > 0 ? 0 : cols - 1; n < cols; n++, x += d) {
        const i = y * cols + x, on = v[i] >= 127.5, err = v[i] - (on ? 255 : 0), fwd = x + d >= 0 && x + d < cols, back = x - d >= 0 && x - d < cols
        if (on && rgba[i * 4 + 3] > 0) out[at(x, y)] = 255
        if (fwd) v[i + d] += (err * 7) / 16
        if (y + 1 < rows) { v[i + cols] += (err * 5) / 16; if (back) v[i + cols - d] += (err * 3) / 16; if (fwd) v[i + cols + d] += err / 16 }
      }
    }
    return out
  }
  const min = Math.max(1, e.thr * 2.55)
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const q = v[y * cols + x]
    out[at(x, y)] = e.mode === 'line' ? (q >= min ? 255 : 0) : Math.round((Math.round((q / 255) * LEVELS) / LEVELS) * 255)
  }
  return out
}

const n2 = (v: number) => (+v.toFixed(2)).toString(), n3 = (v: number) => (+v.toFixed(3)).toString()
/**
 * Writes the picture as lines, bottom to top, there and back. `out` null = only count (for the window).
 * X-only moves keep the lines short: the cable is what limits a detailed picture. rate = bytes a second in the densest stretch.
 */
export function raster(out: string[] | null, p: Pic, op: Op, smax: number, bedW: number, at: { p: Pt }): { minutes: number; moves: number; rate: number } {
  const speed = Math.max(1, Math.min(op.speed || 1, MACHINE.maxFeed)), full = (Math.min(100, op.power) / 100) * smax * (speed / op.speed || 0) // capped like every other layer
  const dx = p.w / p.cols, dy = p.h / p.rows, over = (speed / 60) ** 2 / (2 * MACHINE.accel) + 0.5 // room to reach speed before the first dot
  let minutes = 0, moves = 0, rate = 0, bytes = 0, mins = 0, stretch = 0
  const put = (s: string) => { moves++; bytes += s.length + 1; out?.push(s) }
  const close = () => { if (mins > 0) rate = Math.max(rate, bytes / (mins * 60)); bytes = mins = stretch = 0 }
  for (let pass = 0; pass < op.passes; pass++) {
    let right = true
    for (let r = p.rows - 1; r >= 0; r--) {
      const o = r * p.cols
      let a = 0, b = p.cols - 1
      while (a <= b && !p.map[o + a]) a++
      while (b >= a && !p.map[o + b]) b--
      if (a > b) continue
      const y = p.y + (p.rows - 1 - r + 0.5) * dy, X = (c: number) => p.x + c * dx, x0 = Math.max(0, X(a) - over), x1 = Math.min(bedW, X(b + 1) + over)
      const from = right ? x0 : x1, to = right ? x1 : x0
      put(`G0 X${n2(from)} Y${n3(y)}`)
      put(`G1 X${n2(right ? X(a) : X(b + 1))} F${speed} S0`)
      for (let c = right ? a : b; right ? c <= b : c >= a;) {
        const lv = p.map[o + c]
        let e = c
        while ((right ? e <= b : e >= a) && p.map[o + e] === lv) e += right ? 1 : -1
        put(`G1 X${n2(X(right ? e : e + 1))} S${Math.round((lv / 255) * full)}`)
        c = e
      }
      put(`G1 X${n2(to)} S0`)
      const gx = from - at.p.x, gy = y - at.p.y, t = runMin(gx, gy, Math.hypot(gx, gy), Infinity, MACHINE.rapidX, MACHINE.rapidY) + runMin(to - from, 0, x1 - x0, speed, MACHINE.feedX, MACHINE.feedY)
      minutes += t; mins += t
      if (++stretch === 20) close()
      at.p = { x: to, y }; right = !right
    }
  }
  close()
  return { minutes, moves, rate }
}
/** A speed at which the cable keeps up, or 0 when it already does. Tried out, not scaled: getting up to speed takes its share of the time. */
export function cableSpeed(p: Pic, op: Op, smax: number, bedW: number, rate: number): number {
  let v = Math.min(op.speed, MACHINE.maxFeed)
  if (rate <= LINK) return 0
  for (let i = 0; i < 12 && rate > LINK && v > 100; i++) {
    v = Math.max(100, Math.floor((v * Math.min(0.97, LINK / rate)) / 100) * 100)
    rate = raster(null, p, { ...op, speed: v, passes: 1 }, smax, bedW, { p: { x: 0, y: 0 } }).rate
  }
  return v
}
