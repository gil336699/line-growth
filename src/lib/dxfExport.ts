// DXF for CAD, plotters and CAM, as AutoCAD R12 text, the most widely readable version. Each line is one
// polyline through its nodes, or, past Illustrator's limit on points in a path, polylines that meet end to end;
// the boundary and nodes go on their own layers when the view shows them. A jigsaw's frame has its own layer too, and
// comes last, so it can be cut last.
// DXF's y axis points up, so y is flipped.
import type { Strand } from '../growth/engine'
import type { Polygon } from '../growth/geometry'
import { num } from './format'
import { frameCuts } from './frame'
import { pieceRanges, segmentCount } from './pieces'
import type { Settings } from './settings'

export const LAYER_LINES = 'LINES'
export const LAYER_BOUNDARY = 'BOUNDARY'
export const LAYER_NODES = 'NODES'
export const LAYER_FRAME = 'FRAME'

export function growthDxf(strands: Strand[], rings: Polygon[], s: Settings): string {
  const inches = s.units === 'in'
  const k = inches ? 1 / 25.4 : 1
  const X = (x: number) => num(x * k, 4), Y = (y: number) => num((s.height - y) * k, 4)
  const out: string[] = []
  const pair = (code: number, value: string | number) => { out.push(String(code), String(value)) }

  pair(0, 'SECTION'); pair(2, 'HEADER')
  pair(9, '$ACADVER'); pair(1, 'AC1009')
  pair(9, '$INSUNITS'); pair(70, inches ? 1 : 4)
  pair(9, '$MEASUREMENT'); pair(70, inches ? 0 : 1)
  pair(9, '$EXTMIN'); pair(10, X(0)); pair(20, Y(s.height)); pair(30, 0)
  pair(9, '$EXTMAX'); pair(10, X(s.width)); pair(20, Y(0)); pair(30, 0)
  pair(0, 'ENDSEC')

  // AutoCAD colours: 7 black or white, 4 cyan, 1 red, 30 orange, the nearest to the Laser SVG's (see LASER_FRAME).
  const jigsaw = s.mode === 'jigsaw', { holes, outlines } = jigsaw ? frameCuts(rings) : { holes: [], outlines: [] }
  const layers: [string, number][] = [[LAYER_LINES, 7]]
  if (s.showBoundary && rings.length && !jigsaw) layers.push([LAYER_BOUNDARY, 4])
  if (s.showNodes) layers.push([LAYER_NODES, 1])
  if (outlines.length) layers.push([LAYER_FRAME, 30])
  pair(0, 'SECTION'); pair(2, 'TABLES')
  pair(0, 'TABLE'); pair(2, 'LAYER'); pair(70, layers.length)
  for (const [name, colour] of layers) { pair(0, 'LAYER'); pair(2, name); pair(70, 0); pair(62, colour); pair(6, 'CONTINUOUS') }
  pair(0, 'ENDTAB'); pair(0, 'ENDSEC')

  pair(0, 'SECTION'); pair(2, 'ENTITIES')
  const polyline = (p: ArrayLike<number>, closed: boolean, layer: string) => {
    pair(0, 'POLYLINE'); pair(8, layer); pair(66, 1); pair(10, 0); pair(20, 0); pair(30, 0); pair(70, closed ? 1 : 0)
    for (let i = 0; i + 1 < p.length; i += 2) { pair(0, 'VERTEX'); pair(8, layer); pair(10, X(p[i])); pair(20, Y(p[i + 1])); pair(30, 0) }
    pair(0, 'SEQEND'); pair(8, layer)
  }
  // A jigsaw's boundary is its frame: any holes are inner cuts, so they go first, with the seams (before 1.8.0 the
  // whole frame did).
  if (jigsaw) for (const i of holes) polyline(rings[i].flat(), true, LAYER_LINES)
  else if (s.showBoundary) for (const ring of rings) polyline(ring.flat(), true, LAYER_BOUNDARY)
  for (const { closed, points: p } of strands) {
    if (p.length < 4) continue
    const n = p.length / 2, ranges = pieceRanges(segmentCount(n, closed))
    if (ranges.length === 1) { polyline(p, closed, LAYER_LINES); continue }
    // Each piece runs from node start to node end; a closed line's last piece ends back at its first node.
    for (const [start, end] of ranges) {
      const piece = new Float64Array((end - start + 1) * 2)
      for (let i = start; i <= end; i++) { const k = i % n; piece[(i - start) * 2] = p[k * 2]; piece[(i - start) * 2 + 1] = p[k * 2 + 1] }
      polyline(piece, false, LAYER_LINES)
    }
  }
  if (s.showNodes) for (const strand of strands) for (let i = 0; i < strand.points.length; i += 2) {
    pair(0, 'POINT'); pair(8, LAYER_NODES); pair(10, X(strand.points[i])); pair(20, Y(strand.points[i + 1])); pair(30, 0)
  }
  for (const i of outlines) polyline(rings[i].flat(), true, LAYER_FRAME)
  pair(0, 'ENDSEC'); pair(0, 'EOF')
  return `${out.join('\n')}\n`
}
