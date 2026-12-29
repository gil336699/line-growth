// DXF for CAD, plotters and CAM. With Smooth curves on, each line is one spline through its nodes, or, past
// Illustrator's limit on points in a path, splines that meet end to end. An Ellipse boundary is a true circle or ellipse,
// and an imported one keeps the curves it was drawn with. That needs AutoCAD 2000's format, as the older R12 has no
// splines. With it off, each line is a polyline in R12, the most widely readable version. The boundary and nodes go on
// their own layers when the view shows them. A jigsaw's frame has its own layer too, and comes last, so it can be cut last.
// DXF's y axis points up, so y is flipped.
import type { Strand } from '../growth/engine'
import type { Polygon, Vec } from '../growth/geometry'
import { ellipseOf } from './design'
import { endR2000, handles, MODEL_SPACE, startR12, startR2000, type Layer } from './dxfFile'
import { num } from './format'
import { frameCuts } from './frame'
import { ON_RING, ontoFrame, ontoOutlines, outlineCurve, withJoints, type Outline } from './outline'
import { pieceRanges, segmentCount } from './pieces'
import type { Settings } from './settings'
import { splineThrough, type Curve } from './spline'

export const LAYER_LINES = 'LINES'
export const LAYER_BOUNDARY = 'BOUNDARY'
export const LAYER_NODES = 'NODES'
export const LAYER_FRAME = 'FRAME'

// curves: an imported boundary's outlines as drawn (design.ts, boundaryCurves).
export function growthDxf(strands: Strand[], rings: Polygon[], s: Settings, curves: (Outline | null)[] = []): string {
  const inches = s.units === 'in', smooth = s.smoothCurves
  const k = inches ? 1 / 25.4 : 1
  // Fusion takes a jigsaw's seam to meet its frame only when it ends almost exactly on it: with 4 decimals it found 31 to
  // 40 of 40 pieces, with 6 it still missed some in inches, and with 8 it found them all.
  const digits = smooth ? 8 : 4, length = (mm: number) => num(mm * k, digits)
  const X = (x: number) => length(x), Y = (y: number) => length(s.height - y)
  const out: string[] = []
  const pair = (code: number, value: string | number) => { out.push(String(code), String(value)) }

  // AutoCAD colours: 7 black or white, 4 cyan, 1 red, 30 orange, the nearest to the Laser SVG's (see LASER_FRAME).
  const jigsaw = s.mode === 'jigsaw', { holes, outlines } = jigsaw ? frameCuts(rings) : { holes: [], outlines: [] }
  const layers: Layer[] = [[LAYER_LINES, 7]]
  if (s.showBoundary && rings.length && !jigsaw) layers.push([LAYER_BOUNDARY, 4])
  if (s.showNodes) layers.push([LAYER_NODES, 1])
  if (outlines.length) layers.push([LAYER_FRAME, 30])
  const handle = handles(), sheet = { width: X(s.width), height: Y(0), inches }
  if (smooth) startR2000(pair, layers, sheet, handle)
  else startR12(pair, layers, sheet)

  pair(0, 'SECTION'); pair(2, 'ENTITIES')
  const entity = (type: string, layer: string, className: string) => {
    pair(0, type)
    if (smooth) { pair(5, handle()); pair(330, MODEL_SPACE); pair(100, 'AcDbEntity') }
    pair(8, layer)
    if (smooth) pair(100, className)
  }
  const polyline = (p: ArrayLike<number>, closed: boolean, layer: string) => {
    if (smooth) {
      entity('LWPOLYLINE', layer, 'AcDbPolyline'); pair(90, p.length / 2); pair(70, closed ? 1 : 0)
      for (let i = 0; i + 1 < p.length; i += 2) { pair(10, X(p[i])); pair(20, Y(p[i + 1])) }
      return
    }
    pair(0, 'POLYLINE'); pair(8, layer); pair(66, 1); pair(10, 0); pair(20, 0); pair(30, 0); pair(70, closed ? 1 : 0)
    for (let i = 0; i + 1 < p.length; i += 2) { pair(0, 'VERTEX'); pair(8, layer); pair(10, X(p[i])); pair(20, Y(p[i + 1])); pair(30, 0) }
    pair(0, 'SEQEND'); pair(8, layer)
  }
  // A cubic spline by its knots and control points. 70: 8 is flat, 1 closed.
  const spline = ({ controls, knots }: Curve, closed: boolean, layer: string) => {
    entity('SPLINE', layer, 'AcDbSpline')
    pair(210, 0); pair(220, 0); pair(230, 1); pair(70, closed ? 9 : 8); pair(71, 3); pair(72, knots.length); pair(73, controls.length / 2); pair(74, 0)
    for (const t of knots) pair(40, t)
    for (let i = 0; i < controls.length; i += 2) { pair(10, X(controls[i])); pair(20, Y(controls[i + 1])); pair(30, 0) }
  }

  // An Ellipse boundary is held as a ring of short sides, which a file with curves can do without.
  const oval = smooth && s.shape === 'ellipse' ? ellipseOf(s) : null
  const lines = !jigsaw || !smooth ? strands : oval && rings.length ? ontoFrame(strands, ontoOval(oval, rings[0].length)) : ontoOutlines(strands, rings, curves)
  if (jigsaw && smooth && curves.length) {
    const ends = lines.filter(t => !t.closed && t.points.length >= 4).flatMap(({ points: p }): Vec[] => [[p[0], p[1]], [p[p.length - 2], p[p.length - 1]]])
    curves = curves.map(outline => outline && withJoints(outline, ends))
  }
  const ring = (i: number, layer: string) => {
    const drawn = smooth && curves[i]
    if (drawn) { spline(outlineCurve(drawn), true, layer); return }
    if (!oval) { polyline(rings[i].flat(), true, layer); return }
    const { cx, cy, rx, ry } = oval, round = Math.abs(rx - ry) < 1e-6
    entity(round ? 'CIRCLE' : 'ELLIPSE', layer, round ? 'AcDbCircle' : 'AcDbEllipse')
    pair(10, X(cx)); pair(20, Y(cy)); pair(30, 0)
    if (round) { pair(40, length(rx)); return }
    // The longer half as an arrow from the middle, how long the shorter is beside it, and once round.
    pair(11, rx > ry ? length(rx) : 0); pair(21, rx > ry ? 0 : length(ry)); pair(31, 0)
    pair(210, 0); pair(220, 0); pair(230, 1)
    pair(40, Math.min(rx, ry) / Math.max(rx, ry)); pair(41, 0); pair(42, Math.PI * 2)
  }

  // A jigsaw's boundary is its frame: any holes are inner cuts, so they go first, with the seams (before 1.8.0 the
  // whole frame did).
  if (jigsaw) for (const i of holes) ring(i, LAYER_LINES)
  else if (s.showBoundary) rings.forEach((_, i) => ring(i, LAYER_BOUNDARY))
  for (const { closed, points: p } of lines) {
    if (p.length < 4) continue
    const n = p.length / 2, ranges = pieceRanges(segmentCount(n, closed)), whole = ranges.length === 1
    if (smooth && n > 2) {
      const part = splineThrough(p, closed)
      for (const [start, end] of ranges) spline(part(start, end), closed && whole, LAYER_LINES)
      continue
    }
    if (whole) { polyline(p, closed, LAYER_LINES); continue }
    // Each piece runs from node start to node end; a closed line's last piece ends back at its first node.
    for (const [start, end] of ranges) {
      const piece = new Float64Array((end - start + 1) * 2)
      for (let i = start; i <= end; i++) { const j = i % n; piece[(i - start) * 2] = p[j * 2]; piece[(i - start) * 2 + 1] = p[j * 2 + 1] }
      polyline(piece, false, LAYER_LINES)
    }
  }
  if (s.showNodes) for (const { points: p } of strands) for (let i = 0; i < p.length; i += 2) {
    entity('POINT', LAYER_NODES, 'AcDbPoint'); pair(10, X(p[i])); pair(20, Y(p[i + 1])); pair(30, 0)
  }
  for (const i of outlines) ring(i, LAYER_FRAME)
  pair(0, 'ENDSEC')
  if (smooth) endR2000(pair)
  pair(0, 'EOF')
  return `${out.join('\n')}\n`
}

// Where a seam's end on an Ellipse frame goes: out onto the true curve, as the ring's straight sides are up to a few
// thousandths of a millimetre inside it.
function ontoOval({ cx, cy, rx, ry }: ReturnType<typeof ellipseOf>, sides: number): (x: number, y: number) => Vec | null {
  const inmost = Math.cos(Math.PI / sides) - ON_RING / Math.min(rx, ry) // of the ring, where 1 is the curve
  return (x, y) => {
    const r = Math.hypot((x - cx) / rx, (y - cy) / ry)
    return r < inmost ? null : [cx + (x - cx) / r, cy + (y - cy) / r]
  }
}
