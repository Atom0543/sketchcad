// Pictures on a canvas: loading, and the dots an engraved one will burn. The numbers are in raster.ts.
import { type Img, images } from './geom'
import { MAX_DOTS, burnMap, dots } from './raster'

const cache = new Map<string, HTMLImageElement>()
let onLoad: () => void = () => {}
export const setImageLoadHandler = (f: () => void) => (onLoad = f)
export function img(id: string) {
  let el = cache.get(id)
  if (!el) {
    el = new Image()
    el.onload = () => onLoad()
    el.src = images[id] ?? ''
    cache.set(id, el)
  }
  return el
}
let gap = 0.1
/** Distance between engraving lines, shared by pictures and filled shapes. */
export const setLineGap = (v: number) => { gap = v }

export type Burn = { cols: number; rows: number; map: Uint8Array; view: HTMLCanvasElement }
const made = new Map<string, Burn>() // newest last
/** null while the picture is still loading, 'big' when it has more dots than can be handled. */
export function burnOf(s: Img): Burn | 'big' | null {
  if (!s.eng) return null
  const { cols, rows } = dots(s.w, s.h, gap), el = img(s.img)
  if (cols * rows > MAX_DOTS || Math.max(cols, rows) > 16000) return 'big'
  if (!el.complete || !el.naturalWidth) return null
  const key = [s.img, cols, rows, JSON.stringify(s.eng)].join('|'), old = made.get(key)
  if (old) { made.delete(key); made.set(key, old); return old }
  const view = document.createElement('canvas'); view.width = cols; view.height = rows
  const k = view.getContext('2d', { willReadFrequently: true })!
  k.imageSmoothingQuality = 'high'; k.drawImage(el, 0, 0, cols, rows)
  const d = k.getImageData(0, 0, cols, rows), map = burnMap(d.data, cols, rows, s.eng)
  for (let i = 0; i < map.length; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 255 - map[i]; d.data[i * 4 + 3] = 255 }
  k.putImageData(d, 0, 0)
  const b = { cols, rows, map, view }
  made.set(key, b)
  for (let n = [...made.values()].reduce((a, q) => a + q.map.length, 0); n > MAX_DOTS * 1.5 && made.size > 1;) { const [o, q] = made.entries().next().value!; n -= q.map.length; made.delete(o) }
  return b
}
