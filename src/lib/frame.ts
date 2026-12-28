// A jigsaw's frame as cuts, shared by the Laser SVG and the DXF. A ring inside an odd number of others is a hole, cut
// first as an inner shape. The rest are outlines (an imported frame can have several apart), cut last, the largest at
// the very end, so the pieces stay put. Both lists hold places in `rings`.
import { insideRings } from '../growth/cells'
import { signedArea, type Polygon } from '../growth/geometry'

export function frameCuts(rings: Polygon[]): { holes: number[]; outlines: number[] } {
  const isHole = rings.map((r, i) => rings.reduce((n, q, k) => n + (k !== i && r.length && insideRings([q], r[0][0], r[0][1]) ? 1 : 0), 0) % 2 === 1)
  const all = rings.map((_, i) => i)
  return {
    holes: all.filter(i => isHole[i]),
    outlines: all.filter(i => !isHole[i]).sort((a, b) => Math.abs(signedArea(rings[a])) - Math.abs(signedArea(rings[b]))),
  }
}
