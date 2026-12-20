// The Jigsaw start: the boundary cut into pieces by the edges of a centroidal Voronoi tiling, and those edges
// grown into the interlocking seams of a jigsaw puzzle.
//
// The seed scatters a point for each piece and rounds of Lloyd's relaxation even them out (Evenness). Each piece is
// the part of the outline nearer its own point than any other, clipped to the outline with Clipper2, holes and all.
// Where two pieces meet is a seam: one open line from corner to corner, where a corner is a point where three or
// more pieces meet, or where a seam meets the boundary. Seams are the lines that grow. Their ends are tied at the
// corners (engine Joint), fixed on the boundary always, and fixed or free inside it, so the pieces always tile the
// boundary exactly: no gaps, no overlaps, each seam cut once.
//
// A piece is kept as the ring of seams and boundary arcs round it, so its outline can be rebuilt from the grown
// seams at any time, for filling it in its own colour and for exporting it as a closed shape.
import { FillRule, unionD } from 'clipper2-ts'
import type { Boundary } from './boundary'
import { boxOfRings, cellsOf, clipper, fromPaths, insideRings, middle, rng, toPaths } from './cells'
import type { Joint } from './engine'
import { signedArea, type Box, type Polygon, type Vec } from './geometry'

export type JigsawOptions = {
  count: number // how many pieces
  // Rounds of relaxing the scattered points (Lloyd's method: each point moves to the middle of its cell): 0 leaves
  // them as scattered, for pieces of mixed sizes; 'auto' relaxes until they stop moving, a centroidal Voronoi tiling.
  rounds: number | 'auto'
  seed: number
  minSeam?: number // share of a piece's typical width (√ of the mean area): a seam shorter than this is closed up, and its two corners become one
}

// One part of a piece's outline: a seam, walked from its first node to its last or the other way, or a fixed
// stretch of the boundary.
export type PieceItem = { seam: number; reversed: boolean } | { arc: Vec[] }
// A piece: its outer ring, then the rings round any holes of the boundary inside it.
export type Piece = { rings: PieceItem[][]; site: Vec }
// ends as engine Joint names: seam × 2, + 1 for its last node; normal: into the shape, for a corner on its edge
export type Corner = { ends: number[]; edge: boolean; normal?: [number, number] }
// rounds: how many rounds of relaxing it took; settled: whether the cells had nearly stopped moving by then;
// still: whether they had stopped, so more rounds would change nothing and aren't worked out.
export type Jigsaw = { seams: Vec[][]; pieces: Piece[]; corners: Corner[]; area: number; rounds: number; settled: boolean; still: boolean }

// The most rounds a layout relaxes, far past settling, where the points no longer move: Auto relax runs until it's
// stopped, and this only keeps a forgotten one from running all day.
export const MAX_RELAX_ROUNDS = 10000
const CHECKPOINT = 25 // every this many rounds, the points are kept, so going back to a round works out at most this many
const SETTLED_MOVE = 0.01 // settled once a round moves no point more than this share of a piece's typical width
// Still once a round moves no point more than this share: far below a pixel, so rounds after it are the same
// layout, and stop there. It keeps a long Auto relax from being worked out again, round by round, on every reload,
// open or new frame (about 100 rounds at 40 cells, 800 at 400).
const STILL_MOVE = 0.001
const PRECISION = 4 // Clipper rounds to 0.1 µm
const SNAP = 1e-3 // mm: points this close are the same corner
const TINY = 0.2 // a piece under this share of the mean piece area joins the neighbour it shares most seam with

type Raw = { site: Vec; rings: Polygon[] } // outer ring first, holes after

// Points scattered by the seed over the outline, then moved to the centre of their cells, round after round
// (Lloyd's method). Per boundary, count and seed, the points of the last round asked for are kept, and every
// CHECKPOINT rounds, so Auto relax, which asks for one more round at a time, works out just that round, and going
// back to an earlier round (Undo) starts from the checkpoint before it. settled: the last round moved no point
// more than SETTLED_MOVE of a piece's width.
type Rounds = { saved: Map<number, Vec[]>; last: number; lastPoints: Vec[]; moves: number[]; still: number }
const roundCache = new WeakMap<Boundary, Map<string, Rounds>>()
function sites(b: Boundary, outline: Polygon[], count: number, rounds: number | 'auto', seed: number, frame: Box, width: number): { points: Vec[]; rounds: number; settled: boolean; still: boolean } {
  let byLayout = roundCache.get(b)
  if (!byLayout) roundCache.set(b, (byLayout = new Map()))
  const key = `${count}|${seed}`
  let cached = byLayout.get(key)
  if (!cached) {
    const box = boxOfRings(outline)
    const random = rng(seed)
    const first: Vec[] = []
    for (let tries = 0; tries < count * 400 && first.length < count; tries++) {
      const x = box[0] + random() * (box[2] - box[0]), y = box[1] + random() * (box[3] - box[1])
      if (insideRings(outline, x, y)) first.push([x, y])
    }
    cached = { saved: new Map([[0, first]]), last: 0, lastPoints: first, moves: [Infinity], still: Infinity }
    // A few layouts are kept: the one Auto relax is working on and the ones just before it.
    if (byLayout.size >= 4) byLayout.delete(byLayout.keys().next().value!)
    byLayout.set(key, cached)
  }
  const c = cached
  const inArea = clipper(outline)
  // The points after this many rounds, or after the round they came to rest in, if that's sooner.
  const pointsAt = (to: number): Vec[] => {
    to = Math.min(to, c.still)
    let at = c.last <= to ? c.last : Math.floor(to / CHECKPOINT) * CHECKPOINT
    let points = at === c.last ? c.lastPoints : c.saved.get(at)!
    while (at < to) {
      const cells = cellsOf(points, frame, 0)
      const next = points.map((site, i) => middle(inArea(cells[i])) ?? site)
      at++
      if (c.moves.length <= at) c.moves[at] = next.reduce((most, [x, y], i) => Math.max(most, Math.hypot(x - points[i][0], y - points[i][1])), 0)
      if (at % CHECKPOINT === 0) c.saved.set(at, next)
      points = next
      if (c.moves[at] < STILL_MOVE * width) { c.still = at; to = at }
    }
    c.last = to; c.lastPoints = points
    return points
  }
  const settledAt = (r: number) => r > 0 && c.moves[r] < SETTLED_MOVE * width
  let round = 0, points = c.saved.get(0)!
  if (rounds === 'auto') while (round < MAX_RELAX_ROUNDS && !settledAt(round)) points = pointsAt(++round)
  else { round = Math.min(MAX_RELAX_ROUNDS, Math.max(0, Math.round(rounds))); points = pointsAt(round) }
  round = Math.min(round, c.still)
  const few = c.saved.get(0)!.length < 2
  return { points, rounds: round, settled: settledAt(round) || few, still: round >= c.still || few }
}

// The corners and edges of every piece, with points that touch snapped together and each edge split wherever a
// corner of another piece lies on it, so an edge two pieces share is the same edge in both.
function graph(raw: Raw[]) {
  const verts: Vec[] = []
  const grid = new Map<number, number[]>()
  const cellKey = (cx: number, cy: number) => cx * 73856093 ^ cy * 19349663
  const snapCell = (v: number) => Math.floor(v / SNAP)
  const vid = (x: number, y: number) => {
    const cx = snapCell(x), cy = snapCell(y)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const v of grid.get(cellKey(cx + dx, cy + dy)) ?? []) if (Math.abs(verts[v][0] - x) < SNAP && Math.abs(verts[v][1] - y) < SNAP) return v
    }
    verts.push([x, y])
    const k = cellKey(cx, cy), list = grid.get(k)
    if (list) list.push(verts.length - 1); else grid.set(k, [verts.length - 1])
    return verts.length - 1
  }
  const rings = raw.map(p => p.rings.map(r => {
    const ids = r.map(([x, y]) => vid(x, y))
    return ids.filter((v, i) => v !== ids[(i + 1) % ids.length])
  }))
  // A coarse grid of the corners, to find the ones lying on an edge.
  const box = boxOfRings(verts.length ? [verts] : [[[0, 0]]])
  const size = Math.max(SNAP * 8, Math.sqrt(((box[2] - box[0]) * (box[3] - box[1])) / Math.max(1, verts.length)))
  const coarse = new Map<number, number[]>()
  verts.forEach(([x, y], v) => { const k = cellKey(Math.floor(x / size), Math.floor(y / size)); const l = coarse.get(k); if (l) l.push(v); else coarse.set(k, [v]) })
  const split = rings.map(piece => piece.map(ids => {
    const out: number[] = []
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i], c = ids[(i + 1) % ids.length]
      out.push(a)
      const [ax, ay] = verts[a], [bx, by] = verts[c], ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey
      if (!(l2 > 0)) continue
      const found: [number, number][] = []
      const c0 = Math.floor((Math.min(ax, bx) - SNAP) / size), c1 = Math.floor((Math.max(ax, bx) + SNAP) / size)
      const r0 = Math.floor((Math.min(ay, by) - SNAP) / size), r1 = Math.floor((Math.max(ay, by) + SNAP) / size)
      for (let cx = c0; cx <= c1; cx++) for (let cy = r0; cy <= r1; cy++) for (const w of coarse.get(cellKey(cx, cy)) ?? []) {
        if (w === a || w === c) continue
        const [px, py] = verts[w]
        const t = ((px - ax) * ex + (py - ay) * ey) / l2
        if (t <= 1e-9 || t >= 1 - 1e-9) continue
        if (Math.hypot(ax + ex * t - px, ay + ey * t - py) < SNAP) found.push([t, w])
      }
      found.sort((p, q) => p[0] - q[0])
      for (const [, w] of found) if (out[out.length - 1] !== w) out.push(w)
    }
    return out
  }))
  // Which pieces use each edge.
  const key = (a: number, c: number) => a < c ? a * 4194304 + c : c * 4194304 + a
  const users = new Map<number, number[]>()
  split.forEach((piece, pi) => { for (const ids of piece) for (let i = 0; i < ids.length; i++) { const k = key(ids[i], ids[(i + 1) % ids.length]); const l = users.get(k); if (l) l.push(pi); else users.set(k, [pi]) } })
  return { verts, split, users, key }
}

// Joins each piece too small to make or hold into the neighbour it shares the most seam with.
function mergeTiny(raw: Raw[], area: number): Raw[] {
  for (let round = 0; round < 4; round++) {
    const mean = area / Math.max(1, raw.length)
    const areas = raw.map(p => p.rings.reduce((sum, r) => sum + signedArea(r), 0))
    const tiny = areas.map((a, i) => [a, i]).filter(([a]) => a < TINY * mean).sort((p, q) => p[0] - q[0]).map(([, i]) => i)
    if (!tiny.length || raw.length < 2) return raw
    const { verts, users } = graph(raw)
    const shared = new Map<number, Map<number, number>>()
    for (const [k, list] of users) {
      if (list.length !== 2 || list[0] === list[1]) continue
      const a = Math.floor(k / 4194304), c = k % 4194304
      const len = Math.hypot(verts[a][0] - verts[c][0], verts[a][1] - verts[c][1])
      for (const [p, q] of [[list[0], list[1]], [list[1], list[0]]]) {
        const m = shared.get(p) ?? shared.set(p, new Map()).get(p)!
        m.set(q, (m.get(q) ?? 0) + len)
      }
    }
    const gone = new Set<number>(), into = new Map<number, number[]>()
    for (const i of tiny) {
      // A tiny piece another has just joined stays this round, so the joined piece isn't lost with it.
      if (gone.has(i) || into.has(i)) continue
      let best = -1, most = 0
      for (const [q, len] of shared.get(i) ?? []) if (!gone.has(q) && !tiny.includes(q) && len > most) { most = len; best = q }
      if (best < 0) for (const [q, len] of shared.get(i) ?? []) if (!gone.has(q) && len > most) { most = len; best = q }
      if (best < 0) continue
      gone.add(i)
      into.set(best, [...(into.get(best) ?? []), i])
    }
    if (!gone.size) return raw
    const next: Raw[] = []
    raw.forEach((p, i) => {
      if (gone.has(i)) return
      const parts = into.get(i)
      if (!parts) { next.push(p); return }
      const union = fromPaths(unionD(toPaths([...p.rings, ...parts.flatMap(q => raw[q].rings)]), [], FillRule.NonZero, PRECISION))
      const outers = union.filter(r => signedArea(r) > 0), holes = union.filter(r => signedArea(r) < 0)
      for (const outer of outers) next.push({ site: p.site, rings: [outer, ...holes.filter(h => insideRings([outer], h[0][0], h[0][1]))] })
    })
    raw = next
  }
  return raw
}

export function makeJigsaw(b: Boundary, o: JigsawOptions): Jigsaw {
  const empty: Jigsaw = { seams: [], pieces: [], corners: [], area: 0, rounds: 0, settled: true, still: true }
  if (b.empty) return empty
  // The outline as Clipper keeps it: outer rings positive, holes negative.
  const outline = fromPaths(unionD(toPaths(b.rings), [], FillRule.EvenOdd, PRECISION))
  const area = outline.reduce((sum, r) => sum + signedArea(r), 0)
  if (!(area > 0)) return empty
  const box = boxOfRings(outline)
  const pad = Math.max(box[2] - box[0], box[3] - box[1]) * 0.05
  const frame: Box = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad]
  const count = Math.max(1, Math.min(1000, Math.round(o.count)))
  const { points, rounds, settled, still } = sites(b, outline, count, o.rounds, o.seed, frame, Math.sqrt(area / count))
  const inArea = clipper(outline)

  // Each piece: a part of a cell inside the outline, with the holes that fall inside it.
  let raw: Raw[] = []
  const cells = cellsOf(points, frame, 0)
  points.forEach((site, i) => {
    const parts = inArea(cells[i])
    const outers = parts.filter(p => signedArea(p) > 0), holes = parts.filter(p => signedArea(p) < 0)
    for (const outer of outers) raw.push({ site, rings: [outer, ...holes.filter(h => insideRings([outer], h[0][0], h[0][1]))] })
  })
  raw = mergeTiny(raw, area)

  const { verts, split, users, key } = graph(raw)
  const interior = (a: number, c: number) => (users.get(key(a, c))?.length ?? 0) === 2
  const links = new Map<number, number[]>(), onEdge = new Set<number>()
  for (const [k, list] of users) {
    const a = Math.floor(k / 4194304), c = k % 4194304
    if (list.length === 2) { (links.get(a) ?? links.set(a, []).get(a)!).push(c); (links.get(c) ?? links.set(c, []).get(c)!).push(a) }
    else { onEdge.add(a); onEdge.add(c) }
  }
  const isCorner = (v: number) => onEdge.has(v) || (links.get(v)?.length ?? 0) !== 2

  // Seams: chains of shared edges from corner to corner.
  const seams: number[][] = []
  const seamOf = new Map<number, { seam: number; from: number }>()
  const walk = (start: number, first: number) => {
    const path = [start]
    let prev = start, cur = first
    seamOf.set(key(start, first), { seam: seams.length, from: start })
    for (;;) {
      path.push(cur)
      if (isCorner(cur) || cur === start) break
      const next = links.get(cur)!.find(v => v !== prev)!
      seamOf.set(key(cur, next), { seam: seams.length, from: cur })
      prev = cur; cur = next
    }
    seams.push(path)
  }
  const order = [...links.keys()].sort((a, c) => a - c)
  for (const v of order) if (isCorner(v)) for (const w of links.get(v)!) if (!seamOf.has(key(v, w))) walk(v, w)
  for (const v of order) for (const w of links.get(v)!) if (!seamOf.has(key(v, w))) walk(v, w) // a loop with no corner

  // Close up seams shorter than minSeam, shortest first: two corners that close make a pinch, where the seams of both
  // crowd each other. The two become one corner, between them, or on the boundary when one of them is there.
  const root = new Map<number, number>()
  const find = (v: number): number => { let r = v; while (root.has(r)) r = root.get(r)!; return r }
  const removed = new Set<number>()
  const lengthOf = (path: number[]) => { let l = 0; for (let k = 1; k < path.length; k++) l += Math.hypot(verts[path[k]][0] - verts[path[k - 1]][0], verts[path[k]][1] - verts[path[k - 1]][1]); return l }
  const minSeam = (o.minSeam ?? 0) * Math.sqrt(area / Math.max(1, o.count))
  if (minSeam > 0) {
    const byLength = seams.map((path, i) => [lengthOf(path), i] as const).filter(([l]) => l < minSeam).sort((a, c) => a[0] - c[0] || a[1] - c[1])
    for (const [, i] of byLength) {
      const path = seams[i], u = find(path[0]), v = find(path[path.length - 1])
      if (u === v) { removed.add(i); continue }
      const ue = onEdge.has(u), ve = onEdge.has(v)
      if (ue && ve) continue // a short seam between two points of the boundary: a small edge piece, kept
      // Only straight seams close up; a seam with a bend in it runs along a hole's edge and stays.
      if (path.length !== 2 || lengthOf(path) >= minSeam) continue
      const keep = ve ? v : u, drop = keep === u ? v : u
      if (!ue && !ve) verts[keep] = [(verts[u][0] + verts[v][0]) / 2, (verts[u][1] + verts[v][1]) / 2]
      root.set(drop, keep)
      removed.add(i)
    }
  }

  const renumber: number[] = []
  let kept = 0
  seams.forEach((_, i) => { renumber[i] = removed.has(i) ? -1 : kept++ })
  const live = seams.filter((_, i) => !removed.has(i)).map(path => path.map(find))

  // Each piece's rings as seams and boundary arcs, started where one part meets the next.
  const pieces: Piece[] = raw.map((p, pi) => ({
    site: p.site,
    rings: split[pi].map(ids => {
      const n = ids.length
      const tag = (i: number) => { const a = ids[i], c = ids[(i + 1) % n]; return interior(a, c) ? seamOf.get(key(a, c))!.seam : -1 }
      const gone = (t: number) => t >= 0 && removed.has(t)
      let s0 = 0
      for (let i = 0; i < n; i++) if (tag(i) !== tag((i + n - 1) % n)) { s0 = i; break }
      const items: PieceItem[] = []
      for (let i = 0; i < n;) {
        const t = tag((s0 + i) % n)
        let j = i
        while (j < n && tag((s0 + j) % n) === t) j++
        if (t < 0) items.push({ arc: Array.from({ length: j - i + 1 }, (_, k): Vec => [...verts[find(ids[(s0 + i + k) % n])]]) })
        else if (!gone(t)) items.push({ seam: renumber[t], reversed: seamOf.get(key(ids[(s0 + i) % n], ids[(s0 + i + 1) % n]))!.from !== ids[(s0 + i) % n] })
        i = j
      }
      return items
    }),
  }))

  const at = new Map<number, number[]>()
  live.forEach((s, i) => {
    for (const [v, end] of [[s[0], i * 2], [s[s.length - 1], i * 2 + 1]]) (at.get(v) ?? at.set(v, []).get(v)!).push(end)
  })
  const corners: Corner[] = [...at.entries()].sort((p, q) => p[0] - q[0]).map(([v, ends]) => onEdge.has(v) ? { ends, edge: true, normal: b.inward(verts[v][0], verts[v][1]) } : { ends, edge: false })
  return { seams: live.map(s => s.map((v): Vec => [...verts[v]])), pieces, corners, area, rounds, settled, still }
}

// The engine's joints: corners on the boundary stay put; inside it they stay put, or move with their seams.
export const jigsawJoints = (j: Jigsaw, move: boolean): Joint[] => j.corners.map(c => c.normal ? { ends: c.ends, fixed: true, normal: c.normal } : { ends: c.ends, fixed: c.edge || !move })

// A piece's outline from the seams as they are now, ring by ring, each point once.
export function pieceRings(piece: Piece, seams: ArrayLike<{ points: Float64Array }>): Polygon[] {
  return piece.rings.map(items => {
    const out: Vec[] = []
    for (const item of items) {
      let points: Vec[]
      if ('arc' in item) points = item.arc
      else {
        const p = seams[item.seam]?.points
        points = []
        if (p) for (let k = 0; k + 1 < p.length; k += 2) points.push([p[k], p[k + 1]])
        if (item.reversed) points.reverse()
      }
      for (let k = out.length ? 1 : 0; k < points.length; k++) out.push(points[k])
    }
    if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop()
    return out
  })
}

// Pieces that share a seam.
export function neighbours(j: Jigsaw): Set<number>[] {
  const sides = new Map<number, number[]>()
  j.pieces.forEach((p, i) => { for (const items of p.rings) for (const it of items) if ('seam' in it) (sides.get(it.seam) ?? sides.set(it.seam, []).get(it.seam)!).push(i) })
  const out = j.pieces.map(() => new Set<number>())
  for (const list of sides.values()) for (const a of list) for (const c of list) if (a !== c) out[a].add(c)
  return out
}

// The growth recipe the studies settled on (Line Growth 1.6.0, local/jigsaw-spike studies 1–17). Lengths are in
// finger widths, the typical width of a finger once the seams have grown.
//   Repel radius 2 fingers and 10 segment lengths: seams that close spread into fingers of about the finger
//   width; fewer segments per radius grow jagged, more grow no smoother and slower.
//   Alignment 2.5 keeps the finely divided seams from crumpling (1.5 left 4–9 small zigzags a sheet).
//   Corner steer 0.5 eases each seam out of a corner toward even angles, so corners don't pinch.
//   Minimum gap: lines closer than this push apart, which keeps narrow necks and needles from forming.
//   Short seams under 0.14 of a piece's width are closed up, so two corners never sit a hair apart (0.6 fingers
//   in the studies). It's by piece size, not finger width, so a new finger width never cuts new pieces.
//   Seams start one segment length between nodes, under the split length, so they grow rather than burst.
export const JIGSAW_RECIPE = {
  repelPerFinger: 2, segmentsPerRepel: 10, repulsion: 1.07, attraction: 0.47, alignment: 2.5, randomness: 0.05,
  stepPerSegment: 0.09, steer: 0.5, gapPerRepel: 0.325, minSeamPerPiece: 0.14,
  // Line length per node, in segment lengths: Max nodes × this × the segment length is the length the seams stop
  // growing at. Just under the split length, so the seams reach it as they finish adding nodes.
  nodeLength: 1.2,
  // Steps at the node limit with no new node before the puzzle counts as settled and growth stops.
  settleSteps: 3000,
} as const

// Total length of the seams.
export const seamLength = (j: Jigsaw) => j.seams.reduce((sum, s) => {
  let total = 0
  for (let i = 1; i < s.length; i++) total += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1])
  return sum + total
}, 0)

// The line length the seams grow to: from their straight length at 0 % to the length that fills the area at the
// finger width at 100 %.
export function grownLength(j: Jigsaw, finger: number, growth: number): number {
  const start = seamLength(j), full = Math.abs(j.area) / Math.max(finger, 1e-9)
  return start + (Math.min(100, Math.max(0, growth)) / 100) * Math.max(0, full - start)
}
