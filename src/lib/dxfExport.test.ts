import { describe, expect, it } from 'vitest'
import type { Strand } from '../growth/engine'
import { ellipseRing } from '../growth/geometry'
import { growthDxf, LAYER_BOUNDARY, LAYER_FRAME, LAYER_LINES } from './dxfExport'
import { MAX_PATH_SEGMENTS } from './pieces'
import { DEFAULTS } from './settings'
import { bSpline } from './spline.test-helper'

const ring = (n: number): Strand => {
  const points = new Float64Array(n * 2)
  for (let i = 0; i < n; i++) { points[i * 2] = 100 + 80 * Math.cos((i / n) * Math.PI * 2); points[i * 2 + 1] = 100 + 80 * Math.sin((i / n) * Math.PI * 2) }
  return { closed: true, points }
}
// Each POLYLINE's closed flag and vertices, read back from the DXF text.
function polylines(dxf: string) {
  const t = dxf.split('\n'), out: { closed: boolean; v: string[] }[] = []
  let entity = ''
  for (let i = 0; i + 1 < t.length; i += 2) {
    const code = t[i], value = t[i + 1]
    if (code === '0') { entity = value; if (value === 'POLYLINE') out.push({ closed: false, v: [] }) }
    else if (entity === 'POLYLINE' && code === '70') out[out.length - 1].closed = value === '1'
    else if (entity === 'VERTEX' && code === '10') out[out.length - 1].v.push(value)
    else if (entity === 'VERTEX' && code === '20') out[out.length - 1].v[out[out.length - 1].v.length - 1] += ` ${value}`
  }
  return out
}

describe('DXF export with Smooth curves off', () => {
  const s = { ...DEFAULTS, showBoundary: false, smoothCurves: false }

  it('writes a line within Illustrator’s limit as one closed polyline', () => {
    const p = polylines(growthDxf([ring(MAX_PATH_SEGMENTS)], [], s))
    expect(p).toHaveLength(1)
    expect(p[0].closed).toBe(true)
    expect(p[0].v).toHaveLength(MAX_PATH_SEGMENTS)
  })

  it('writes a longer line as polylines that meet end to end and come back to the start', () => {
    const n = 2 * MAX_PATH_SEGMENTS + 2
    const p = polylines(growthDxf([ring(n)], [], s))
    expect(p).toHaveLength(3)
    for (const piece of p) { expect(piece.closed).toBe(false); expect(piece.v.length).toBeLessThanOrEqual(MAX_PATH_SEGMENTS + 1) }
    for (let i = 1; i < p.length; i++) expect(p[i].v[0]).toBe(p[i - 1].v[p[i - 1].v.length - 1])
    expect(p[2].v[p[2].v.length - 1]).toBe(p[0].v[0])
    expect(p.reduce((sum, piece) => sum + piece.v.length - 1, 0)).toBe(n) // every segment once
  })

  it('puts a jigsaw’s frame last, on an orange layer of its own, with its holes among the seams', () => {
    const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    const rings = [rect(0, 0, 100, 100), rect(120, 0, 220, 100), rect(20, 20, 40, 40).reverse()]
    const seam: Strand = { closed: false, points: Float64Array.from([60, 0, 60, 100]) }
    const read = (over: object) => {
      const t = growthDxf([seam], rings, { ...DEFAULTS, shape: 'imported', smoothCurves: false, width: 220, height: 100, ...over }).trimEnd().split('\n'), layers: Record<string, string> = {}, order: string[] = []
      for (let i = 0; i < t.length; i += 2) {
        if (t[i] === '0' && t[i + 1] === 'LAYER') layers[t[i + 3]] = t[i + 7]
        if (t[i] === '0' && (t[i + 1] === 'POLYLINE' || t[i + 1] === 'POINT')) order.push(`${t[i + 1]} ${t[i + 3]}`)
      }
      return { layers, order }
    }
    // Before 1.8.0 the frame came first, on the seams' layer. 30 is AutoCAD's orange.
    const jigsaw = read({ mode: 'jigsaw', showBoundary: true, showNodes: true })
    expect(jigsaw.layers).toEqual({ [LAYER_LINES]: '7', NODES: '1', [LAYER_FRAME]: '30' })
    expect(jigsaw.order).toEqual([`POLYLINE ${LAYER_LINES}`, `POLYLINE ${LAYER_LINES}`, 'POINT NODES', 'POINT NODES', `POLYLINE ${LAYER_FRAME}`, `POLYLINE ${LAYER_FRAME}`])
    // Lines mode has a boundary, not a frame.
    const lines = read({ mode: 'lines', showBoundary: true })
    expect(lines.layers).toEqual({ [LAYER_LINES]: '7', [LAYER_BOUNDARY]: '4' })
    expect(lines.order).toEqual([...Array(3).fill(`POLYLINE ${LAYER_BOUNDARY}`), `POLYLINE ${LAYER_LINES}`])
  })
})

// Each entity in the drawing as its type and pairs.
type Entity = { type: string; pairs: [number, string][] }
function entities(dxf: string): Entity[] {
  const t = dxf.split('\n'), out: Entity[] = [], from = t.indexOf('ENTITIES')
  for (let i = from + 1; t[i + 1] !== 'ENDSEC'; i += 2) {
    if (t[i] === '0') out.push({ type: t[i + 1], pairs: [] })
    else out[out.length - 1].pairs.push([Number(t[i]), t[i + 1]])
  }
  return out
}
const all = (e: Entity, code: number) => e.pairs.filter(p => p[0] === code).map(p => Number(p[1]))
const layerOf = (e: Entity) => e.pairs.find(p => p[0] === 8)![1]
const curve = (e: Entity) => bSpline(all(e, 40), all(e, 10).map((x, i) => [x, all(e, 20)[i]]))

describe('DXF export with Smooth curves on', () => {
  const s = { ...DEFAULTS, showBoundary: false }
  const wavy: Strand = { closed: false, points: Float64Array.from([10, 10, 14, 13, 17, 9, 22, 12, 24, 18, 20, 21]) }

  it('writes each line as one cubic spline through its nodes, y up', () => {
    const [closed, open, ...rest] = entities(growthDxf([ring(50), wavy], [], s))
    expect(rest).toHaveLength(0)
    for (const [e, strand] of [[closed, ring(50)], [open, wavy]] as const) {
      const n = strand.points.length / 2, segments = strand.closed ? n : n - 1
      expect(e.type).toBe('SPLINE')
      expect(layerOf(e)).toBe(LAYER_LINES)
      expect([70, 71, 72, 73].map(code => all(e, code)[0])).toEqual([strand.closed ? 9 : 8, 3, segments + 7, segments + 3])
      expect(all(e, 40)).toHaveLength(segments + 7)
      expect(all(e, 10)).toHaveLength(segments + 3)
      const at = curve(e), knots = all(e, 40)
      for (let i = 0; i <= segments; i++) {
        const [x, y] = at(knots[i + 3])
        expect(Math.hypot(x - strand.points[(i % n) * 2], y - (200 - strand.points[(i % n) * 2 + 1]))).toBeLessThan(1e-7)
      }
    }
    // A circle's nodes give a circle: between them it stays within 0.001 mm of one, where the straight sides cut 0.16 mm.
    const round = all(closed, 40).at(-1)!
    for (let i = 0; i <= 200; i++) { const [x, y] = curve(closed)((round * i) / 200); expect(Math.abs(Math.hypot(x - 100, y - 100) - 80)).toBeLessThan(0.001) }
  })

  it('writes a line past Illustrator’s limit as splines that meet end to end, in the same direction', () => {
    const p = entities(growthDxf([ring(2 * MAX_PATH_SEGMENTS + 2)], [], s))
    expect(p).toHaveLength(3)
    p.forEach((e, i) => {
      const next = p[(i + 1) % 3], x = all(e, 10), y = all(e, 20), last = x.length - 1
      expect(all(e, 70)).toEqual([8])
      expect(x.length).toBeLessThanOrEqual(MAX_PATH_SEGMENTS + 3)
      expect([x[last], y[last]]).toEqual([all(next, 10)[0], all(next, 20)[0]])
    })
  })

  it('keeps a line of two nodes straight, and a boundary with corners a polyline', () => {
    const square: [number, number][] = [[5, 5], [195, 5], [195, 195], [5, 195]]
    const [boundary, line] = entities(growthDxf([{ closed: false, points: Float64Array.from([1, 2, 3, 4]) }], [square], { ...s, shape: 'rect', showBoundary: true }))
    expect([boundary.type, layerOf(boundary), ...all(boundary, 70), ...all(boundary, 10)]).toEqual(['LWPOLYLINE', LAYER_BOUNDARY, 1, 5, 195, 195, 5])
    expect([line.type, ...all(line, 70), ...all(line, 10), ...all(line, 20)]).toEqual(['LWPOLYLINE', 0, 1, 3, 198, 196])
  })

  it('writes an Ellipse boundary as a true circle or ellipse', () => {
    const boundary = (over: object) => entities(growthDxf([], [ellipseRing(100, 100, 95, 95)], { ...s, showBoundary: true, ...over }))
    const [circle, ...rest] = boundary({})
    expect(rest).toHaveLength(0)
    expect([circle.type, layerOf(circle), ...[10, 20, 40].map(c => all(circle, c)[0])]).toEqual(['CIRCLE', LAYER_BOUNDARY, 100, 100, 95])
    const [inch] = boundary({ units: 'in', width: 254, height: 254, margin: 0 })
    expect([10, 20, 40].map(c => all(inch, c)[0])).toEqual([5, 5, 5])
    // The major axis is the longer one, whichever way it runs.
    const oval = (width: number, height: number) => { const [e] = boundary({ width, height, margin: 0 }); return [e.type, ...[10, 20, 11, 21, 40, 41].map(c => all(e, c)[0])] }
    expect(oval(200, 100)).toEqual(['ELLIPSE', 100, 50, 100, 0, 0.5, 0])
    expect(oval(100, 200)).toEqual(['ELLIPSE', 50, 100, 0, 100, 0.5, 0])
  })

  it('ends a jigsaw’s seams on the true frame, not on the ring’s straight sides', () => {
    // The seam starts half way along the first side, or just inside it, as pieces are cut to 0.0001 mm. In 1.9.0 the second
    // kind stayed where it was, up to 0.0076 mm short of the frame.
    const frame = ellipseRing(100, 100, 95, 95), [a, b] = frame
    for (const inside of [0, 1e-4]) {
      const seam: Strand = { closed: false, points: Float64Array.from([(a[0] + b[0]) / 2 - inside, (a[1] + b[1]) / 2, 150, 102, 100, 100]) }
      const [line, outline] = entities(growthDxf([seam], [frame], { ...s, mode: 'jigsaw' }))
      expect([line.type, layerOf(outline), outline.type]).toEqual(['SPLINE', LAYER_FRAME, 'CIRCLE'])
      expect(95 - Math.hypot(seam.points[0] - 100, seam.points[1] - 100)).toBeGreaterThan(0.004)
      const x = all(line, 10), y = all(line, 20)
      expect(Math.abs(Math.hypot(x[0] - 100, y[0] - 100) - 95)).toBeLessThan(1e-7) // near enough for Fusion to find the pieces
      expect([x[x.length - 1], y[y.length - 1]]).toEqual([100, 100]) // an end inside stays where it is
    }
  })

  it('keeps a seam that ends with a short segment inside its frame', () => {
    // As at Maze: 0.3 mm to the frame after segments of 1.4. With evenly spaced knots the curve went 0.007 mm outside,
    // which Rhino and Fusion found as an extra piece.
    const inside: [number, number][] = [[0, 0], [0.252, 0.174], [1.631, 0.25], [3.038, 0.45], [4.439, 0.9], [5.728, 1.6]] // depth, then along
    const seam: Strand = { closed: false, points: Float64Array.from(inside.flatMap(([deep, along]) => [100 + (95 - deep) * Math.cos(along / 95), 100 + (95 - deep) * Math.sin(along / 95)])) }
    const [line] = entities(growthDxf([seam], [ellipseRing(100, 100, 95, 95)], { ...s, mode: 'jigsaw' })), at = curve(line), last = all(line, 40).at(-1)!
    for (let i = 0; i <= 500; i++) { const [x, y] = at((last * i) / 500); expect(Math.hypot(x - 100, y - 100)).toBeLessThan(95 + 1e-6) }
  })

  it('leaves out a node crowded against the end of a seam, which would swing the curve out past the frame', () => {
    // As at Maze in a star-shaped frame, where the end slid along it: 0.2 mm to the next node, almost along the frame, then
    // 1.44 straight in. The curve through that node went 0.017 mm outside.
    const inside: [number, number][] = [[0, 0], [0.0255, 0.203], [1.467, 0.24], [2.908, 0.3], [4.336, 0.5], [5.75, 0.7]] // depth, then along
    const at = ([deep, along]: [number, number]) => [100 + (95 - deep) * Math.cos(along / 95), 100 + (95 - deep) * Math.sin(along / 95)]
    const points = inside.map(at), frame = ellipseRing(100, 100, 95, 95)
    for (const nodes of [points, [...points].reverse()]) {
      const [line] = entities(growthDxf([{ closed: false, points: Float64Array.from(nodes.flat()) }], [frame], { ...s, mode: 'jigsaw' })), on = curve(line), last = all(line, 40).at(-1)!
      for (let i = 0; i <= 500; i++) { const [x, y] = on((last * i) / 500); expect(Math.hypot(x - 100, y - 100)).toBeLessThan(95 + 1e-6) }
      expect(all(line, 10)).toHaveLength(points.length - 1 + 2)
    }
    // A seam that ends inside, at a corner of pieces, keeps every node, and so does one of three nodes.
    const inner = inside.map(([deep, along]) => at([deep + 20, along])), short = points.slice(0, 3)
    for (const nodes of [inner, short]) expect(all(entities(growthDxf([{ closed: false, points: Float64Array.from(nodes.flat()) }], [frame], { ...s, mode: 'jigsaw' }))[0], 10)).toHaveLength(nodes.length + 2)
  })

  it('gives every object a handle of its own, and points only to objects that are there', () => {
    const dxf = growthDxf([ring(50), wavy], [ellipseRing(100, 100, 95, 95)], { ...s, showBoundary: true, showNodes: true })
    const t = dxf.trimEnd().split('\n'), own: string[] = [], to: string[] = []
    let object = '', seed = ''
    for (let i = 0; i < t.length; i += 2) {
      if (t[i] === '0') object = t[i + 1]
      if (t[i] === '5' && t[i - 1] === '$HANDSEED') seed = t[i + 1]
      else if (t[i] === (object === 'DIMSTYLE' ? '105' : '5')) own.push(t[i + 1])
      if (['330', '340', '350', '390'].includes(t[i]) && t[i + 1] !== '0') to.push(t[i + 1])
    }
    expect(t.slice(0, 8)).toEqual(['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015']) // AutoCAD 2000
    expect(new Set(own).size).toBe(own.length)
    expect(own.length).toBeGreaterThan(50 + 6) // a point for every node, and more
    for (const h of to) expect(own).toContain(h)
    expect(parseInt(seed, 16)).toBeGreaterThan(Math.max(...own.map(h => parseInt(h, 16))))
  })
})
