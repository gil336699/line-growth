// The Cells start: Voronoi cells that fill the boundary's outline. The seed scatters a point for each cell, a few
// rounds of Lloyd's relaxation even them out, and each cell is the part of the outline nearer its own point than
// any other. Every cell is set in by half the gap, from its neighbours and from the outline, so neighbours start
// apart and fold into each other like jigsaw pieces as they grow.
//
// The cells fill any outline, holes included, as Voronoi Studio's do: Clipper2 clips each cell to it. A cell the
// outline cuts in two becomes two lines. A cell with a hole wholly inside it is cut in two through the hole first,
// since one line can't go round a hole and also hold it out. Below 100 %, Size fills a smaller copy of the outline,
// which leaves room for the cells to burst out of it, up to the boundary. Position puts the copy in the middle or
// against a side or corner of the outline, so the cells burst out only the other way.
import { EndType, FillRule, inflatePathsD, intersectD, JoinType, rectClip, unionD, type PathsD } from 'clipper2-ts'
import { Boundary } from './boundary'
import { centroid, signedArea, type Box, type Polygon, type Vec } from './geometry'

export type CellPosition = 'top-left' | 'top' | 'top-right' | 'left' | 'center' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right'
export const CELL_POSITIONS: CellPosition[] = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right']
// Which way each position moves the copy: x to the right, y down the page.
const TOWARD: Record<CellPosition, [number, number]> = {
  'top-left': [-1, -1], top: [0, -1], 'top-right': [1, -1], left: [-1, 0], center: [0, 0], right: [1, 0],
  'bottom-left': [-1, 1], bottom: [0, 1], 'bottom-right': [1, 1],
}

export type CellOptions = {
  count: number // how many cells
  size: number // percent: the area the cells fill, as a share of the outline's size
  gap: number // percent: how far apart neighbours start, as a share of a cell's width
  seed: number
  position?: CellPosition // where a smaller area sits; the middle unless given
}

export const RELAX_ROUNDS = 2 // even enough to read as cells, still uneven enough to look grown
const PRECISION = 4 // Clipper rounds to 0.1 µm
const ARC_TOLERANCE = 0.005 // mm: how far round offsets may stray from a true arc

export function rng(seed: number) {
  let a = (Math.floor(seed) >>> 0) ^ 0x5bd1e995 || 0x9e3779b9
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const toPaths = (rings: Polygon[]): PathsD => rings.map(r => r.map(([x, y]) => ({ x, y })))
export const fromPaths = (paths: PathsD): Polygon[] =>
  paths.filter(p => p.length >= 3).map(p => p.map(({ x, y }): Vec => [x, y])).filter(p => Math.abs(signedArea(p)) > 1e-9)
export const boxOfRings = (rings: Polygon[]): Box => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  return [x0, y0, x1, y1]
}

// Keeps the part of a convex polygon where nx·x + ny·y ≤ c.
export function clipHalfPlane(poly: Vec[], nx: number, ny: number, c: number): Vec[] {
  const out: Vec[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c
    if (da <= 0) out.push(a)
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}

// The cell of point i within a box: the box, cut by the line halfway between it and every other point, moved
// toward it by `half` so neighbouring cells end up 2 × half apart.
export function cellOf(sites: Vec[], i: number, [x0, y0, x1, y1]: Box, half: number): Vec[] {
  const [sx, sy] = sites[i]
  // Nearest points first, so the cell shrinks quickly and points too far away to cut it can be skipped.
  const order = sites.map((_, j) => j).filter(j => j !== i)
    .sort((a, b) => Math.hypot(sites[a][0] - sx, sites[a][1] - sy) - Math.hypot(sites[b][0] - sx, sites[b][1] - sy))
  let cell: Vec[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  for (const j of order) {
    const dx = sites[j][0] - sx, dy = sites[j][1] - sy, d = Math.hypot(dx, dy)
    if (!(d > 1e-12)) continue
    let reach = 0
    for (const [x, y] of cell) reach = Math.max(reach, Math.hypot(x - sx, y - sy))
    if (d > 2 * reach + 2 * half) break
    const nx = dx / d, ny = dy / d
    cell = clipHalfPlane(cell, nx, ny, nx * (sx + dx / 2) + ny * (sy + dy / 2) - half)
    if (cell.length < 3) return []
  }
  return cell
}

// Every point's cell at once, the same cells cellOf gives. The points are binned into a grid, and each cell is cut by
// the points in rings of grid squares round it, nearest rings first, until a ring lies too far away to cut it, so
// each cell looks at its neighbours only: 400 cells relaxed 100 rounds went from 6.2 s to under a second.
export function cellsOf(sites: Vec[], [x0, y0, x1, y1]: Box, half: number): Vec[][] {
  const n = sites.length
  if (!n) return []
  const size = Math.max(1e-9, Math.sqrt(((x1 - x0) * (y1 - y0)) / n))
  const cols = Math.max(1, Math.ceil((x1 - x0) / size)), rows = Math.max(1, Math.ceil((y1 - y0) / size))
  const bin = (v: number, lo: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor((v - lo) / size)))
  const grid: number[][] = Array.from({ length: cols * rows }, () => [])
  sites.forEach(([x, y], i) => grid[bin(y, y0, rows) * cols + bin(x, x0, cols)].push(i))
  return sites.map(([sx, sy], i) => {
    const cx = bin(sx, x0, cols), cy = bin(sy, y0, rows)
    let cell: Vec[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    for (let ring = 0; ring <= Math.max(cols, rows); ring++) {
      let reach = 0
      for (const [x, y] of cell) reach = Math.max(reach, Math.hypot(x - sx, y - sy))
      // Every point in this ring is at least (ring − 1) squares away.
      if ((ring - 1) * size > 2 * reach + 2 * half) break
      const near: [number, number][] = []
      for (let gy = cy - ring; gy <= cy + ring; gy++) {
        if (gy < 0 || gy >= rows) continue
        for (let gx = cx - ring; gx <= cx + ring; gx++) {
          if (gx < 0 || gx >= cols || (Math.abs(gx - cx) !== ring && Math.abs(gy - cy) !== ring)) continue
          for (const j of grid[gy * cols + gx]) if (j !== i) near.push([j, (sites[j][0] - sx) ** 2 + (sites[j][1] - sy) ** 2])
        }
      }
      near.sort((a, b) => a[1] - b[1])
      for (const [j, d2] of near) {
        const dx = sites[j][0] - sx, dy = sites[j][1] - sy, d = Math.sqrt(d2)
        if (!(d > 1e-12)) continue
        const nx = dx / d, ny = dy / d
        cell = clipHalfPlane(cell, nx, ny, nx * (sx + dx / 2) + ny * (sy + dy / 2) - half)
        if (cell.length < 3) return []
      }
    }
    return cell
  })
}

// Clips cells to an area. Only the part of a long ring near the cell is used, as Voronoi Studio does, so a cell
// costs about the same however detailed the outline: 200 cells in a 4,096-point outline went from 340 ms to 109 ms.
export function clipper(area: Polygon[]) {
  const paths = toPaths(area), boxes = area.map(r => boxOfRings([r]))
  return (cell: Vec[]): Polygon[] => {
    if (cell.length < 3) return []
    const [x0, y0, x1, y1] = boxOfRings([cell])
    const pad = 1e-3 * Math.max(x1 - x0, y1 - y0, 1e-6)
    const rect = { left: x0 - pad, top: y0 - pad, right: x1 + pad, bottom: y1 + pad }
    const local: PathsD = []
    area.forEach((ring, i) => {
      const [a, b, c, d] = boxes[i]
      if (a > rect.right || c < rect.left || b > rect.bottom || d < rect.top) return
      if (ring.length <= 48) local.push(paths[i])
      else local.push(...rectClip(rect, paths[i], PRECISION))
    })
    return local.length ? fromPaths(intersectD(toPaths([cell]), local, FillRule.NonZero, PRECISION)) : []
  }
}

// Even-odd: inside an odd number of rings.
export const insideRings = (rings: Polygon[], x: number, y: number) => {
  let inside = false
  for (const poly of rings) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[j], [bx, by] = poly[i]
      if ((ay > y) !== (by > y) && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside
    }
  }
  return inside
}

// The middle of a cell's pieces, weighted by area.
export function middle(pieces: Polygon[]): Vec | null {
  let a = 0, x = 0, y = 0
  for (const p of pieces) { const w = signedArea(p), [cx, cy] = centroid(p); a += w; x += cx * w; y += cy * w }
  return Math.abs(a) > 1e-12 ? [x / a, y / a] : null
}

// Cuts a convex cell in two through any hole that lies wholly inside it, each half `half` back from the cut, until
// no part holds a hole.
function aroundHoles(cell: Vec[], holes: Polygon[], half: number): Vec[][] {
  const parts: Vec[][] = []
  const todo: { part: Vec[]; depth: number }[] = [{ part: cell, depth: 0 }]
  while (todo.length) {
    const { part, depth } = todo.pop()!
    const hole = depth < 8 ? holes.find(h => h.every(([x, y]) => insideRings([part], x, y))) : undefined
    if (!hole) { parts.push(part); continue }
    // A connected hole always reaches the vertical line through the middle of its area, so the cut crosses it.
    const [cx] = centroid(hole)
    for (const side of [1, -1]) {
      const piece = clipHalfPlane(part, side, 0, side * cx - half)
      if (piece.length >= 3) todo.push({ part: piece, depth: depth + 1 })
    }
  }
  return parts
}

// Moves a smaller copy of the outline toward a side or corner until it meets the outline: first straight toward the
// corner, then along each side, so in a rectangle it ends flush with both sides and in a circle it touches the
// circle's edge at the corner's angle. Each move goes as far as the copy's points stay inside the outline's outer
// rings, at least as many of them as before the move, which keeps a copy that pokes out of a concave outline in
// the middle from sliding away. Up to SLIDE_POINTS of the copy's points are tested: the area is clipped to the
// outline afterwards, so a copy that strays out between them by a hair is trimmed. On a 4,096-point circle, 200
// cells at the bottom left took 248 ms testing every point.
const SLIDE_POINTS = 512
function slide(copy: Polygon[], outers: Polygon[], [ax, ay]: [number, number], reach: number): Polygon[] {
  const inside = new Boundary(outers)
  const all = copy.flat(), every = Math.max(1, Math.ceil(all.length / SLIDE_POINTS))
  const points = all.filter((_, i) => i % every === 0)
  const share = (dx: number, dy: number) => { let n = 0; for (const [x, y] of points) if (inside.contains(x + dx, y + dy)) n++; return n / points.length }
  const kept = share(0, 0)
  let ox = 0, oy = 0
  for (const [dx, dy] of ax && ay ? [[ax, ay], [ax, 0], [0, ay]] : [[ax, ay]]) {
    const l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l
    // 24 halvings bring the reach of a 5 m sheet down to 0.3 µm.
    let lo = 0, hi = reach
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (share(ox + ux * mid, oy + uy * mid) >= kept) lo = mid; else hi = mid }
    ox += ux * lo; oy += uy * lo
  }
  return copy.map(r => r.map(([x, y]): Vec => [x + ox, y + oy]))
}

export function voronoiCells(b: Boundary, o: CellOptions): Vec[][] {
  if (b.empty) return []
  // The outline as Clipper keeps it: outer rings positive, holes negative.
  const outline = fromPaths(unionD(toPaths(b.rings), [], FillRule.EvenOdd, PRECISION))
  if (!outline.length) return []
  const [bx0, by0, bx1, by1] = boxOfRings(outline)
  const k = Math.max(0.01, Math.min(1, o.size / 100))
  const mx = (bx0 + bx1) / 2, my = (by0 + by1) / 2
  // A smaller area is the outline's outer shape scaled round its middle, moved where Position puts it, and kept
  // within the outline itself, so it leaves out the outline's own holes and no smaller copies of them.
  let area0 = outline
  if (k < 1) {
    const outers = outline.filter(r => signedArea(r) > 0)
    let copy = outers.map(r => r.map(([x, y]): Vec => [mx + (x - mx) * k, my + (y - my) * k]))
    const toward = TOWARD[o.position ?? 'center'] ?? [0, 0]
    if (toward[0] || toward[1]) copy = slide(copy, outers, toward, Math.max(bx1 - bx0, by1 - by0))
    area0 = fromPaths(intersectD(toPaths(copy), toPaths(outline), FillRule.NonZero, PRECISION))
  }
  const size = area0.reduce((sum, r) => sum + signedArea(r), 0)
  if (!(size > 0)) return []
  const count = Math.max(1, Math.min(500, Math.round(o.count)))
  const half = (Math.max(0, o.gap) / 100) * Math.sqrt(size / count) / 2
  const box = boxOfRings(area0)
  const pad = Math.max(box[2] - box[0], box[3] - box[1]) * 0.01 + half
  const frame: Box = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad]

  // The points: scattered over the area by the seed, then each moved to the middle of its cell a few times.
  const random = rng(o.seed)
  let sites: Vec[] = []
  for (let tries = 0; tries < count * 400 && sites.length < count; tries++) {
    const x = box[0] + random() * (box[2] - box[0]), y = box[1] + random() * (box[3] - box[1])
    if (insideRings(area0, x, y)) sites.push([x, y])
  }
  const inArea = clipper(area0)
  for (let round = 0; round < RELAX_ROUNDS; round++) {
    sites = sites.map((site, i) => middle(inArea(cellOf(sites, i, frame, 0))) ?? site)
  }

  // Each cell set in by half the gap from its neighbours and from the outline.
  const area = half > 0 ? fromPaths(inflatePathsD(toPaths(area0), -half, JoinType.Round, EndType.Polygon, 2, PRECISION, ARC_TOLERANCE)) : area0
  const holes = area.filter(r => signedArea(r) < 0)
  const inSet = clipper(area)
  const tiny = (size / count) * 0.02
  const cells: Vec[][] = []
  for (let i = 0; i < sites.length; i++) {
    for (const part of aroundHoles(cellOf(sites, i, frame, half), holes, half)) {
      for (const piece of inSet(part)) if (signedArea(piece) > tiny) cells.push(piece)
    }
  }
  return cells
}
