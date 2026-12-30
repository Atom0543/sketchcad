// Files in and out.
import { expect, test } from 'vitest'
import { tags, type Shape } from '../src/geom'
import { flattenPath, parseDxf, parseProject, toDxf } from '../src/io'

const dxf = (...e: (string | number)[]) => ['0', 'SECTION', '2', 'ENTITIES', ...e, '0', 'ENDSEC', '0', 'EOF'].join('\n')
test('SVG path: arc flags may touch the next number, junk stops the path', () => {
  const end = (d: string) => flattenPath(d)[0].pts.at(-1)!
  expect(end('M10 0a10 10 0 0110 10')).toEqual(end('M10 0a10 10 0 0 1 10 10'))
  expect(flattenPath('M0 0L5 5 oops 9').map((p) => p.pts.length)).toEqual([2])
  expect(flattenPath('M0 0L5 0 5 5Z 7 7')[0].closed).toBe(true) // used to hang
  expect(end('M1e1-5l+2.5.5')).toEqual({ x: 12.5, y: -4.5 })
})
test('DXF POLYLINE keeps its arcs, and shapes drawn from the back are mirrored', () => {
  const pl = parseDxf(dxf(0, 'POLYLINE', 70, 1, 0, 'VERTEX', 10, 0, 20, 0, 42, 1, 0, 'VERTEX', 10, 10, 20, 0, 42, 1, 0, 'SEQEND')).shapes[0] as { pts: { x: number; y: number }[] }
  expect(pl.pts.length).toBeGreaterThan(20)
  expect(pl.pts.every((p) => Math.abs(Math.hypot(p.x - 5, p.y) - 5) < 1e-9)).toBe(true)
  expect(parseDxf(dxf(0, 'CIRCLE', 10, 5, 20, 0, 40, 1, 230, -1)).shapes[0]).toMatchObject({ c: { x: -5, y: 0 } })
})
test('DXF out and back in, Thai included, plain ASCII in the file', () => {
  tags.splice(0, tags.length, { id: '0', name: 'Untagged', color: 0, visible: true, locked: false }, { id: 'c', name: 'ตัด: 1', color: 1, visible: true, locked: false })
  const out = toDxf([{ t: 'rect', x: 0, y: 0, w: 4, h: 2, r: 0, tag: 'c' }, { t: 'text', p: { x: 1, y: 1 }, s: 'สวัสดี', size: 5 }, { t: 'arc', c: { x: 0, y: 0 }, r: 3, a0: -1, a1: 1 }] as Shape[])
  expect(/[^\n\x20-\x7e]/.test(out)).toBe(false)
  const r = parseDxf(out)
  expect(r.shapes.map((s) => s.t)).toEqual(['rect', 'text', 'arc'])
  expect(r.shapes[1]).toMatchObject({ s: 'สวัสดี' })
  expect(r.layers[0].name).toBe('ตัด_ 1')
})
test('DXF rounded corners survive the round trip', () => {
  const r = parseDxf(toDxf([{ t: 'rect', x: 0, y: 0, w: 10, h: 6, r: 2 }])).shapes[0] as { t: string; pts: unknown[]; closed: boolean }
  expect(r).toMatchObject({ t: 'pl', closed: true })
  expect(r.pts.length).toBeGreaterThan(8)
})
test('DXF shapes with broken numbers never reach the drawing (or the laser)', () => {
  const ok = [0, 'LINE', 10, 0, 20, 0, 11, 1, 21, 1]
  for (const bad of [[0, 'CIRCLE', 10, 'abc', 20, 0, 40, 5], [0, 'CIRCLE', 10, 0, 20, 0, 40, 'x'], [0, 'CIRCLE', 10, 0, 20, 0, 40, -5], [0, 'ARC', 10, 0, 20, 0, 40, 0, 50, 0, 51, 90], [0, 'ARC', 10, 0, 20, 0, 40, 2, 50, 'q', 51, 90],
    [0, 'LINE', 10, '1e999', 20, 0, 11, 1, 21, 1], [0, 'TEXT', 10, 'q', 20, 0, 40, 5, 1, 'hi'], [0, 'LWPOLYLINE', 10, 0, 20, 0, 10, 'z', 20, 5, 10, 9, 20, 9]]) {
    const r = parseDxf(dxf(...ok, ...bad))
    expect(r.shapes.map((s) => s.t)).toEqual(['line'])
    expect(r.skipped).toEqual([bad[1]])
  }
})
test('project file: broken or hostile parts are dropped, a normal one is kept whole', () => {
  const good = { app: 'sketchcad', v: 1, unit: 'mm', shapes: [{ t: 'line', a: { x: 0, y: 0 }, b: { x: 1, y: 1 } }], images: { a: 'data:image/png;base64,AA' }, defs: { d: { name: 'P', shapes: [] } }, tags: [{ id: '0', name: 'U', color: 0, visible: true, locked: false }] }
  expect(parseProject(JSON.stringify(good))).toEqual(good)
  const p = parseProject(JSON.stringify({ ...good, shapes: [...good.shapes, null, { t: 'evil' }, { t: 'line' }, { t: 'poly', c: { x: 0, y: 0 }, n: '"><img>', ap: 1, rot: 0 }], images: { a: 'https://example.com/x.png' }, laser: { kerf: '"><img>' }, tags: [{ id: '0', name: 'U', color: '"><img>' }] }))
  expect(p.shapes.length).toBe(1)
  expect(p.images).toEqual({})
  expect(p.laser!.kerf).toBe(0.2)
  expect(p.tags[0].color).toBe(0)
})
