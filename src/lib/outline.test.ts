import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Polygon, Vec } from '../growth/geometry'
import { boundaryCurves, boundaryRings, freshDesign, type Imported } from './design'
import { growthDxf } from './dxfExport'
import { closeOutline, mapOutline, ontoOutlines, outlineCurve, outlinePath, withJoints, type Outline } from './outline'
import { parseProject, serializeProject } from './project'
import { DEFAULTS, sanitizeSettings, type Settings } from './settings'
import { bSpline } from './spline.test-helper'
import { captureDrawing, readSvgDrawing, scaleDrawing } from './svgImport'
import { growthSvg, laserSvg } from './svgExport'

const fixture = (name: string) => readFileSync(new URL(`../../test-fixtures/${name}`, import.meta.url), 'utf8')
const drawingOf = (shapes: string, size = 'width="100mm" height="60mm" viewBox="0 0 100 60"') => readSvgDrawing(`<svg xmlns="http://www.w3.org/2000/svg" ${size}>${shapes}</svg>`)
const importOf = (svg: string, k = 1): Imported => {
  const d = scaleDrawing(readSvgDrawing(svg), k), c = captureDrawing(d)
  return { name: 'shape.svg', sized: d.units, width: d.width, height: d.height, rings: c.boundary!, ...(c.curves ? { curves: c.curves } : {}) }
}

// Points along an outline, read from its spline as CAD would.
const along = (o: Outline, perSide = 40): Vec[] => {
  const { controls, knots } = outlineCurve(o), pairs = Array.from({ length: controls.length / 2 }, (_, i) => [controls[i * 2], controls[i * 2 + 1]])
  const at = bSpline(knots, pairs)
  return Array.from({ length: o.sides.length * perSide + 1 }, (_, i) => at(i / perSide) as Vec)
}
const offPath = ([x, y]: Vec, path: Vec[], closed = true) => {
  let best = Infinity
  for (let i = closed ? 0 : 1; i < path.length; i++) {
    const [ax, ay] = path[(i || path.length) - 1], dx = path[i][0] - ax, dy = path[i][1] - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y))
  }
  return best
}
// How far a point is from an outline itself: from its nearest point, closed in on along the spline from every sample
// nearer than those beside it, as beside a sharp corner the nearest sample can be on the wrong side.
const offOutline = ([x, y]: Vec, o: Outline) => {
  const { controls, knots } = outlineCurve(o), at = bSpline(knots, Array.from({ length: controls.length / 2 }, (_, i) => [controls[i * 2], controls[i * 2 + 1]]))
  const away = (u: number) => { const [a, b] = at(u); return Math.hypot(a - x, b - y) }
  const n = o.sides.length * 50, samples = Array.from({ length: n + 1 }, (_, i) => away(i / 50))
  let best = Math.min(...samples)
  samples.forEach((d, i) => {
    if (d > (samples[i - 1] ?? Infinity) || d > (samples[i + 1] ?? Infinity)) return
    let lo = Math.max(0, i - 1) / 50, hi = Math.min(n, i + 1) / 50
    for (let k = 0; k < 80; k++) { const p = lo + (hi - lo) / 3, q = hi - (hi - lo) / 3; if (away(p) < away(q)) hi = q; else lo = p }
    best = Math.min(best, away((lo + hi) / 2))
  })
  return best
}
// How sharply a path of close points turns at each, in degrees.
const turns = (path: Vec[]) => path.map((b, i) => {
  const a = path[(i || path.length) - 1], c = path[(i + 1) % path.length]
  const u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0])
  return Math.abs(((((v - u) * 180) / Math.PI + 540) % 360) - 180)
})

// A leaf with a sharp tip at each end, and a tab with straight sides, two square corners and a wavy top.
const LEAF = '<path d="M0 30C10 70 60 80 100 30C70 -10 20 -5 0 30Z"/>'
const TAB = '<path d="M10 50V10H80V50C70 35 60 60 45 50S20 40 10 50Z"/>'
const jigsawOn = (imported: Imported, over: Partial<Settings> = {}) =>
  freshDesign(sanitizeSettings({ ...DEFAULTS, mode: 'jigsaw', pieceCount: 20, shape: 'imported', width: imported.width, height: imported.height, ...over }), imported)

describe('an imported outline', () => {
  it('is kept as drawn, beside the ring of short sides growth uses', () => {
    for (const name of ['pill-with-hole.svg', 'blob-with-seeds.svg', 'pill.svg']) {
      const { rings, curves } = importOf(fixture(name))
      expect(curves).toHaveLength(rings.length)
      rings.forEach((ring, i) => {
        const outline = curves![i]!, path = along(outline)
        expect(outline.sides.length).toBeLessThan(ring.length / 2)
        expect(outline.sides.at(-1)!.slice(-2)).toEqual(outline.start)
        for (const p of path) expect(offPath(p, ring)).toBeLessThan(0.021)
        for (const p of ring) expect(offPath(p, path)).toBeLessThan(0.02)
      })
    }
  })

  it('keeps its sharp corners sharp, and adds none', () => {
    const corners = (shape: string) => {
      const path = along(captureDrawing(drawingOf(shape)).curves![0]!, 400).slice(0, -1)
      return path.filter((_, i) => turns(path)[i] > 5).map(p => p.map(v => Math.round(v * 1e6) / 1e6))
    }
    expect(corners(LEAF)).toEqual([[0, 30], [100, 30]])
    expect(corners(TAB)).toEqual([[10, 50], [10, 10], [80, 10], [80, 50]])
    expect(corners('<rect x="10" y="10" width="50" height="30" rx="6"/>')).toEqual([])
  })

  it('is round to a ten-thousandth of a millimetre where the file has circles, ellipses and arcs', () => {
    const off = (shape: string, rx: number, ry: number) => Math.max(...along(captureDrawing(drawingOf(shape)).curves![0]!).map(([x, y]) => Math.abs(Math.hypot((x - 50) / rx, (y - 30) / ry) - 1) * Math.max(rx, ry)))
    expect(off('<circle cx="50" cy="30" r="25"/>', 25, 25)).toBeLessThan(1.2e-4)
    expect(off('<ellipse cx="50" cy="30" rx="40" ry="20"/>', 40, 20)).toBeLessThan(2e-4)
    // The same, as arcs each way round, and turned on its side.
    expect(off('<path d="M10 30A40 20 0 0 1 90 30A40 20 0 0 1 10 30Z"/>', 40, 20)).toBeLessThan(2e-4)
    expect(off('<path d="M10 30A40 20 0 0 0 90 30A40 20 0 0 0 10 30Z"/>', 40, 20)).toBeLessThan(2e-4)
    expect(off('<path d="M50 10A20 40 90 0 1 50 50A20 40 90 0 1 50 10Z"/>', 40, 20)).toBeLessThan(2e-4)
  })

  it('comes back to its start exactly, however the path was closed', () => {
    const sides = (d: string) => captureDrawing(drawingOf(`<path d="${d}"/>`)).curves![0]!.sides
    const curve = 'M10 30C10 60 80 60 80 30'
    expect(sides(`${curve}Z`)).toEqual([[10, 60, 80, 60, 80, 30], [10, 30]])
    expect(sides(`${curve}L10 30Z`)).toEqual([[10, 60, 80, 60, 80, 30], [10, 30]])
    expect(sides('M10 30h0C10 60 80 60 80 30v0L10 30L10 30Z')).toEqual([[10, 60, 80, 60, 80, 30], [10, 30]]) // no sides of no length
    expect(sides(`${curve}L10.03 30`)).toEqual([[10, 60, 80, 60, 80, 30], [10, 30]]) // never closed, but its ends meet
    expect(sides(`${curve}C80 0 10 0 10.03 30`)).toEqual([[10, 60, 80, 60, 80, 30], [80, 0, 10, 0, 10, 30]])
  })

  it('follows the file’s transforms, clipping masks and scale', () => {
    const turned = captureDrawing(drawingOf(`<g transform="translate(50 30) rotate(90) scale(.5 .4) translate(-50 -30)">${LEAF}</g>`)).curves![0]!
    expect(turned.start.map(v => Math.round(v * 1e6) / 1e6)).toEqual([50, 5])
    const clip = `<defs><clipPath id="c">${LEAF.replace('Z', '')}</clipPath></defs>`
    const clipped = captureDrawing(drawingOf(`${clip}<g transform="translate(5 0) scale(.5)"><image clip-path="url(#c)"/></g>`)).curves![0]!
    expect(clipped).toEqual({ start: [5, 15], sides: [[10, 35, 35, 40, 55, 15], [40, -5, 15, -2.5, 5, 15]] })
    const big = captureDrawing(scaleDrawing(drawingOf(LEAF), 2))
    expect(big.curves![0]).toEqual({ start: [0, 60], sides: [[20, 140, 120, 160, 200, 60], [140, -20, 40, -10, 0, 60]] })
    expect(big.boundary![0][0]).toEqual([0, 60])
  })

  it('is left out where every side is straight', () => {
    expect(captureDrawing(drawingOf('<rect x="5" y="5" width="80" height="40"/>'))).not.toHaveProperty('curves')
    const mixed = captureDrawing(drawingOf('<path d="M0 0H100V60H0ZM20 20C20 40 50 40 50 20Z"/>'))
    expect(mixed.curves![0]).toBeNull()
    expect(mixed.curves![1]!.sides).toHaveLength(2)
    expect(closeOutline([0, 0], [[10, 0], [10, 10]], 0.08)).toBeUndefined()
  })

  it('is saved with the project, and a project without it, or with it damaged, still opens', () => {
    const imported = importOf(fixture('pill-with-hole.svg')), d = jigsawOn(imported)
    expect(parseProject(serializeProject(d)).imported).toEqual(imported)
    const edited = (change: (im: Record<string, unknown>) => void) => {
      const data = JSON.parse(serializeProject(d))
      change(data.imported)
      return parseProject(JSON.stringify(data)).imported
    }
    const { curves, ...plain } = imported
    expect(edited(im => { delete im.curves })).toEqual(plain)
    for (const bad of [curves!.slice(1), 'x', [null, { start: [0, 0] }], [null, { start: [0, 0], sides: [[1, 2, 3]] }], [null, { start: [0, 0], sides: [[1, 'x']] }], [null, { start: [0, 0], sides: [[1, 2]] }]]) {
      expect(edited(im => { im.curves = bad })).toEqual(plain)
    }
  })
})

// The closed splines and polylines on a DXF's layer, as points along them.
const closedOn = (dxf: string, layer: string) => {
  const t = dxf.split('\n'), out: { type: string; path: Vec[] }[] = []
  for (let i = t.indexOf('ENTITIES') + 1; t[i + 1] !== 'ENDSEC'; ) {
    const type = t[i + 1], codes: [number, string][] = []
    for (i += 2; t[i] !== '0'; i += 2) codes.push([Number(t[i]), t[i + 1]])
    const all = (code: number) => codes.filter(([c]) => c === code).map(([, v]) => Number(v))
    if (!codes.some(([c, v]) => c === 8 && v === layer) || !(all(70)[0] & 1)) continue
    const x = all(10), y = all(20), knots = all(40)
    const at = type === 'SPLINE' ? bSpline(knots, x.map((v, k) => [v, y[k]])) : null
    out.push({ type, path: at ? Array.from({ length: knots.at(-1)! * 50 + 1 }, (_, k) => at(k / 50) as Vec) : x.map((v, k): Vec => [v, y[k]]) })
  }
  return out
}

describe('exports of an imported outline', () => {
  it('hold it as one closed spline in DXF and as its own curves in SVG, holes too', () => {
    const imported = importOf(fixture('pill-with-hole.svg')), d = jigsawOn(imported), s = d.settings
    const rings = boundaryRings(s, imported), curves = boundaryCurves(s, imported)
    const dxf = growthDxf(d.state.strands, rings, s, curves)
    for (const [layer, i] of [['FRAME', 0], ['LINES', 1]] as const) {
      const found = closedOn(dxf, layer)
      expect(found.map(f => f.type)).toEqual(['SPLINE'])
      const flipped = mapOutline(curves[i]!, ([x, y]) => [x, s.height - y])
      for (const p of found[0].path.filter((_, k) => k % 7 === 0)) expect(offOutline(p, flipped)).toBeLessThan(1e-7)
    }
    const paths = curves.map(o => outlinePath(o!))
    expect(growthSvg(d.state.strands, rings, s, null, null, curves)).toContain(`<path id="frame" d="${paths.join('')}"/>`)
    const laser = laserSvg(d.state.strands, rings, s, curves)
    expect(laser).toContain(`<path id="hole-1" d="${paths[1]}"/>`)
    expect(laser).toContain(`<path id="frame" d="${paths[0]}"/>`)
    const lines = { ...s, mode: 'lines' as const, showBoundary: true }
    expect(growthSvg([], rings, lines, null, null, curves)).toContain(`<path fill-rule="evenodd" d="${paths.join('')}"/>`)
    expect(closedOn(growthDxf([], rings, lines, curves), 'BOUNDARY').map(f => f.type)).toEqual(['SPLINE', 'SPLINE'])
  })

  it('draw straight sides straight, and leave a ring of them a polyline', () => {
    expect(outlinePath(captureDrawing(drawingOf(TAB)).curves![0]!)).toBe('M10 50L10 10L80 10L80 50C70 35 60 60 45 50C30 40 20 40 10 50Z')
    expect(outlinePath({ start: [0, 0], sides: [[0, 9, 9, 9, 9, 0], [0, 0]] })).toBe('M0 0C0 9 9 9 9 0Z')
    const mixed = importOf('<svg width="100mm" height="60mm" viewBox="0 0 100 60"><path d="M0 0H100V60H0ZM20 20C20 40 50 40 50 20Z"/></svg>')
    const s = jigsawOn(mixed).settings, dxf = growthDxf([], boundaryRings(s, mixed), s, boundaryCurves(s, mixed))
    expect(closedOn(dxf, 'FRAME').map(f => [f.type, f.path.length])).toEqual([['LWPOLYLINE', 4]])
    expect(closedOn(dxf, 'LINES').map(f => f.type)).toEqual(['SPLINE'])
  })

  it('end a jigsaw’s seams on the outline itself, even on a sheet made larger', () => {
    for (const [svg, k] of [[fixture('pill-with-hole.svg'), 1], [fixture('blob-with-seeds.svg'), 4], [`<svg width="100mm" height="60mm" viewBox="0 0 100 60">${LEAF}</svg>`, 3]] as const) {
      const imported = importOf(svg), d = jigsawOn(imported, { width: imported.width * k, height: imported.height * k }), s = d.settings
      const rings: Polygon[] = boundaryRings(s, imported), curves = boundaryCurves(s, imported)
      const flipped = curves.map(o => mapOutline(o!, ([x, y]) => [x, s.height - y]))
      // The ends that start on the frame: some are off the outline as grown, and none as written.
      const onRing = d.state.strands.flatMap((t, i) => [0, t.points.length - 2].filter(e => rings.some(r => offPath([t.points[e], t.points[e + 1]], r) < 1e-3)).map(e => ({ i, e })))
      expect(onRing.length).toBeGreaterThan(5)
      const dxf = growthDxf(d.state.strands, rings, s, curves).split('\nSPLINE\n').slice(1)
      const seams = dxf.filter(e => e.split('\n')[e.split('\n').indexOf('70') + 1] === '8')
      expect(seams).toHaveLength(d.state.strands.length)
      const ends = seams.map(e => {
        const t = e.split('\n'), x: number[] = [], y: number[] = []
        for (let j = 0; j + 1 < t.length; j += 2) { if (t[j] === '10') x.push(Number(t[j + 1])); if (t[j] === '20') y.push(Number(t[j + 1])) }
        return [[x[0], y[0]], [x.at(-1)!, y.at(-1)!]] as Vec[]
      })
      const off = (p: Vec) => Math.min(...flipped.map(o => offOutline(p, o)))
      const before = onRing.map(({ i, e }) => off([d.state.strands[i].points[e], s.height - d.state.strands[i].points[e + 1]]))
      const after = onRing.map(({ i, e }) => off(ends[i][e ? 1 : 0]))
      expect(Math.max(...before)).toBeGreaterThan(1e-3)
      expect(Math.max(...after)).toBeLessThan(2e-8)
      // Each moved no further than the ring strays from the outline.
      for (const { i, e } of onRing) expect(Math.hypot(ends[i][e ? 1 : 0][0] - d.state.strands[i].points[e], s.height - ends[i][e ? 1 : 0][1] - d.state.strands[i].points[e + 1])).toBeLessThan(0.021 * k)
    }
  })

  // A loop drawn as one curve starts and ends at the same point, so the start of the curve is as near as its end there.
  // A seam's end beside that point went to the wrong side of it, up to 18 mm away (never released).
  it('never send a seam’s end to another part of the outline, as beside the tip of a drop drawn as one curve', () => {
    const petals = 'M50 50C20 10 80 10 50 50C90 20 90 80 50 50C80 90 20 90 50 50C10 80 10 20 50 50Z', fish = 'M5 20C120 100 120 0 5 80C15 60 15 40 5 20Z'
    for (const d of ['M50 5C120 95 -20 95 50 5Z', petals, fish]) {
      const imported = importOf(`<svg width="200mm" height="200mm" viewBox="0 0 100 100"><path d="${d}"/></svg>`), s = jigsawOn(imported).settings
      const rings = boundaryRings(s, imported), curves = boundaryCurves(s, imported)
      const places = rings.flatMap(ring => ring.flatMap(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return [0, 0.33, 0.66].map((k): Vec => [x + (u - x) * k, y + (v - y) * k]) }))
      const moved = ontoOutlines(places.map(([x, y]) => ({ closed: false, points: Float64Array.from([x, y, 100, 100]) })), rings, curves)
      expect(Math.max(...moved.map(({ points: p }, i) => Math.hypot(p[0] - places[i][0], p[1] - places[i][1])))).toBeLessThan(0.021)
    }
  })

  // The ring came from the curves at the file's own size and grew coarser with the sheet: 0.6 mm off for a 24 px icon at
  // 200 mm, which left gaps between the pieces' colours and the frame, and slivers beside the seams.
  it('match the ring growth uses on a sheet made much larger, to 0.02 mm', () => {
    const icon = importOf('<svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 1a11 11 0 1 0 .01 0zM12 6a6 6 0 1 1-.01 0z"/></svg>')
    const at = (width: number) => { const s = jigsawOn(icon, { width, height: width }).settings; return { rings: boundaryRings(s, icon), curves: boundaryCurves(s, icon) } }
    for (const width of [200, 600]) {
      const { rings, curves } = at(width)
      rings.forEach((ring, i) => { for (const p of along(curves[i]!, 30)) expect(offPath(p, ring)).toBeLessThan(0.02) })
    }
    // At the size it was imported, and any smaller, it's the saved ring.
    const pill = importOf(fixture('pill-with-hole.svg')), { settings } = jigsawOn(pill)
    expect(boundaryRings(settings, pill)).toEqual(pill.rings)
    expect(boundaryRings({ ...settings, width: pill.width / 2, height: pill.height / 2 }, pill).map(r => r.length)).toEqual(pill.rings.map(r => r.length))
  })

  it('show the same nodes in SVG and DXF: the ones on screen', () => {
    const imported = importOf(fixture('pill-with-hole.svg')), d = jigsawOn(imported, { showNodes: true, edgeCorners: 'slide' }), s = d.settings
    // A node crowded against a seam's end, which the curve leaves out.
    const strands = d.state.strands.map(({ closed, points: p }) => ({ closed, points: Float64Array.from([p[0], p[1], p[0] + (p[2] - p[0]) / 10, p[1] + (p[3] - p[1]) / 10, ...p.slice(2)]) }))
    const rings = boundaryRings(s, imported), curves = boundaryCurves(s, imported), nodes = strands.reduce((sum, t) => sum + t.points.length / 2, 0)
    const svg = growthSvg(strands, rings, s, null, null, curves), dxf = growthDxf(strands, rings, s, curves)
    expect(svg.match(/<circle /g)).toHaveLength(nodes)
    expect(dxf.match(/\n8\nNODES\n/g)).toHaveLength(nodes)
  })

  // Fusion took two or three pieces for one in 8 of 12 icon-shaped frames, whose seams met the frame part way along a side
  // of its spline; with a joint at each seam's end it finds them all (1.10.0's QA).
  it('give the frame’s spline a joint where each seam ends, and leave its shape as it was', () => {
    const half = '<svg width="100mm" height="60mm" viewBox="0 0 100 60"><path d="M10 50V10H80V50C70 35 60 60 45 50S20 40 10 50ZM30 20C30 35 55 35 55 20Z"/></svg>' // straight sides and curves, and a hole
    for (const svg of [fixture('pill-with-hole.svg'), half]) {
      const imported = importOf(svg), d = jigsawOn(imported, { pieceCount: 30 }), s = d.settings
      const rings = boundaryRings(s, imported), curves = boundaryCurves(s, imported), seams = ontoOutlines(d.state.strands, rings, curves)
      const ends = seams.flatMap(({ points: p }): Vec[] => [[p[0], p[1]], [p.at(-2)!, p.at(-1)!]])
      let met = 0
      for (const outline of curves) {
        const on = ends.filter(p => offOutline(p, outline!) < 1e-7), jointed = withJoints(outline!, ends)
        const joints = [jointed.start, ...jointed.sides.map((side): Vec => (side.length === 2 ? side : [side[4], side[5]]))]
        for (const p of on) expect(Math.min(...joints.map(j => Math.hypot(j[0] - p[0], j[1] - p[1])))).toBeLessThan(1e-7)
        expect(jointed.sides.length).toBeGreaterThan(outline!.sides.length)
        for (const p of along(jointed, 9)) expect(offOutline(p, outline!)).toBeLessThan(1e-7)
        // The DXF writes this one.
        const spline = growthDxf(d.state.strands, rings, s, curves).split('\nSPLINE\n').find(e => e.includes(`\n73\n${jointed.sides.length * 3 + 1}\n`))
        expect(spline).toBeDefined()
        met += on.length
      }
      expect(met).toBeGreaterThan(8)
    }
  })

  it('end a jigsaw’s seams on a slanted straight side too, as pieces are cut to 0.0001 mm', () => {
    const imported = importOf('<svg width="100mm" height="90mm" viewBox="0 0 100 90"><path d="M50 3L97 84.3L6 71.7Z"/></svg>'), d = jigsawOn(imported), s = d.settings
    const [ring] = boundaryRings(s, imported), off = (p: Vec) => offPath(p, ring)
    const ends = (dxf: string) => dxf.split(/\n(?:SPLINE|LWPOLYLINE)\n/).slice(1, 1 + d.state.strands.length).flatMap(e => {
      const t = e.split('\nLWPOLYLINE\n')[0].split('\n'), at = (code: string) => t.flatMap((v, j) => (j % 2 === 0 && v === code ? [Number(t[j + 1])] : []))
      const x = at('10'), y = at('20').map(v => s.height - v)
      return [[x[0], y[0]], [x.at(-1)!, y.at(-1)!]] as Vec[]
    })
    const grown = d.state.strands.flatMap(({ points: p }) => [[p[0], p[1]], [p.at(-2)!, p.at(-1)!]] as Vec[])
    const written = ends(growthDxf(d.state.strands, [ring], s, boundaryCurves(s, imported)))
    const onFrame = grown.map((p, i) => [p, written[i]]).filter(([p]) => off(p) < 1e-3)
    expect(onFrame.length).toBeGreaterThan(5)
    expect(Math.max(...onFrame.map(([p]) => off(p)))).toBeGreaterThan(1e-5)
    expect(Math.max(...onFrame.map(([, p]) => off(p)))).toBeLessThan(2e-8)
  })

  it('are unchanged with Smooth curves off', () => {
    const imported = importOf(fixture('pill-with-hole.svg'))
    for (const mode of ['jigsaw', 'lines'] as const) {
      const d = jigsawOn(imported, { mode, smoothCurves: false, showBoundary: true }), s = d.settings
      const rings = boundaryRings(s, imported), curves = boundaryCurves(s, imported), lines = d.state.strands
      expect(growthDxf(lines, rings, s, curves)).toBe(growthDxf(lines, rings, s))
      expect(growthSvg(lines, rings, s, null, null, curves)).toBe(growthSvg(lines, rings, s))
      expect(laserSvg(lines, rings, s, curves)).toBe(laserSvg(lines, rings, s))
    }
  })
})
