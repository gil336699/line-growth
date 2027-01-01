// Measurements of a jigsaw as it is now, for the measurements panel and the board check: how big the pieces are,
// the narrowest gap between two cuts anywhere (the thinnest part of any piece, measured between the cut lines'
// centres, away from the wedge every piece has at its corners), and how long the cut is.
import type { Joint, Strand } from '../growth/engine'
import { signedArea, type Polygon } from '../growth/geometry'

export type JigsawMeasure = {
  pieces: number
  smallest: number; largest: number // mm across: the square root of the smallest and largest piece's area
  narrowest: number // mm; when no two cuts come closer than it looked (at is null), how far it looked
  at: [number, number] | null // where: halfway between the two closest points, or null
  cut: number // mm: every seam once, plus the frame
}

const BEND = Math.PI / 2 // as the engine's minimum gap: a line bent tighter than half a turn across a gap counts
// Two cuts leaving the same corner close in on it like a wedge, and every piece's corner is one, which cuts fine.
// A pair of points on them is the wedge, not a narrow part, while they're at least this share of their distance
// from the corner apart (cuts leaving at 60° are as far apart as from the corner). Closer than that, the cuts have
// come back toward each other: a neck.
const WEDGE = 0.5

// strands: the seams; joints: where their ends meet; outlines: each piece's rings; frame: points along the
// boundary, close together; frameLength: the boundary's length; reach: the farthest gap worth measuring (mm).
export function measureJigsaw(strands: Strand[], joints: Joint[], outlines: Polygon[][], frame: { x: ArrayLike<number>; y: ArrayLike<number> },
  frameLength: number, reach: number): JigsawMeasure {
  // Every node, with its line and how far along it.
  const xs: number[] = [], ys: number[] = [], line: number[] = [], along: number[] = []
  const endJoint = new Map<number, number>()
  joints.forEach((j, q) => j.ends.forEach(end => endJoint.set(end, q)))
  // Each line's corners (the joint at its first end, then its last; -1 for none) and each corner's place.
  const ends: [number, number][] = []
  const cornerAt: [number, number][] = joints.map(() => [NaN, NaN])
  let cut = frameLength
  strands.forEach((s, si) => {
    const p = s.points, m = p.length / 2
    let run = 0
    for (let k = 0; k < m; k++) {
      if (k > 0) run += Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1])
      xs.push(p[k * 2]); ys.push(p[k * 2 + 1]); line.push(si); along.push(run)
    }
    cut += run
    const first = endJoint.get(si * 2) ?? -1, last = endJoint.get(si * 2 + 1) ?? -1
    ends.push([first, last])
    if (first >= 0 && m) cornerAt[first] = [p[0], p[1]]
    if (last >= 0 && m) cornerAt[last] = [p[(m - 1) * 2], p[(m - 1) * 2 + 1]]
  })
  const nodes = xs.length
  // The frame's points, as a line of their own (-1). It meets a seam at the seam's corner on the frame.
  for (let k = 0; k < frame.x.length; k++) { xs.push(frame.x[k]); ys.push(frame.y[k]); line.push(-1); along.push(0) }
  const onFrame = joints.map(j => j.normal !== undefined)
  // Whether a and b, d apart, are two cuts closing in on a corner they share.
  const wedge = (a: number, b: number, d: number) => {
    const [a1, a2] = ends[line[a]]
    for (const q of [a1, a2]) {
      if (q < 0) continue
      const lb = line[b]
      const shared = lb === -1 ? onFrame[q] : ends[lb][0] === q || ends[lb][1] === q
      if (!shared) continue
      const [cx, cy] = cornerAt[q]
      if (d >= WEDGE * Math.max(Math.hypot(xs[a] - cx, ys[a] - cy), Math.hypot(xs[b] - cx, ys[b] - cy))) return true
    }
    return false
  }

  let narrowest = reach
  let at: [number, number] | null = null
  if (xs.length && reach > 0) {
    let x0 = Infinity, y0 = Infinity
    for (let k = 0; k < xs.length; k++) { x0 = Math.min(x0, xs[k]); y0 = Math.min(y0, ys[k]) }
    const cells = new Map<number, number[]>()
    const key = (cx: number, cy: number) => cx * 1_000_003 + cy
    for (let k = 0; k < xs.length; k++) {
      const c = key(Math.floor((xs[k] - x0) / reach), Math.floor((ys[k] - y0) / reach))
      const list = cells.get(c)
      if (list) list.push(k); else cells.set(c, [k])
    }
    for (let a = 0; a < nodes; a++) {
      const cx = Math.floor((xs[a] - x0) / reach), cy = Math.floor((ys[a] - y0) / reach)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const list = cells.get(key(cx + dx, cy + dy))
        if (!list) continue
        for (const b of list) {
          if (b <= a && b < nodes) continue
          const d = Math.hypot(xs[a] - xs[b], ys[a] - ys[b])
          if (d >= narrowest || d === 0) continue
          if (line[a] === line[b] ? Math.abs(along[a] - along[b]) <= BEND * d : wedge(a, b, d)) continue
          narrowest = d
          at = [(xs[a] + xs[b]) / 2, (ys[a] + ys[b]) / 2]
        }
      }
    }
  }

  const sizes = outlines.map(rings => Math.sqrt(Math.max(0, Math.abs(signedArea(rings[0] ?? [])) - rings.slice(1).reduce((sum, r) => sum + Math.abs(signedArea(r)), 0))))
  return {
    pieces: outlines.length,
    smallest: sizes.length ? Math.min(...sizes) : 0, largest: sizes.length ? Math.max(...sizes) : 0,
    narrowest, at, cut,
  }
}

// As measureJigsaw, looking as far as two fingers, which nearly always finds the narrowest part. When nothing is that
// close, it looks as far as the board is thick, so a part too thin for the board is found however thin the fingers are
// (up to ten fingers off, to stay quick).
export function measureForBoard(strands: Strand[], joints: Joint[], outlines: Polygon[][], frame: { x: ArrayLike<number>; y: ArrayLike<number> },
  frameLength: number, finger: number, board: number): JigsawMeasure {
  const near = measureJigsaw(strands, joints, outlines, frame, frameLength, finger * 2)
  return near.at || board <= finger * 2 ? near : measureJigsaw(strands, joints, outlines, frame, frameLength, Math.min(board, finger * 10))
}

// A part is too thin only where one was found: nothing found means it's wider than it looked.
export const tooThin = (m: JigsawMeasure, board: number) => m.at !== null && m.narrowest < board
