// An imported boundary's outline as it was drawn: straight sides and cubic Bézier curves, with its corners as sharp as
// they were. Growth works with a ring of short straight sides cut from it (Imported.rings); exports with Smooth curves on
// write this instead.
import type { Strand } from '../growth/engine'
import type { Polygon, Vec } from '../growth/geometry'
import { num } from './format'
import type { Curve } from './spline'

// Where a side ends, after its two control points if it's a curve. Each starts where the last ended, and the last ends at start.
export type Side = [x: number, y: number] | [x1: number, y1: number, x2: number, y2: number, x: number, y: number]
export type Outline = { start: Vec; sides: Side[] }

const endOf = (side: Side): Vec => (side.length === 2 ? side : [side[4], side[5]])
const map = (side: Side, f: (p: Vec) => Vec): Side => {
  if (side.length === 2) return f(side)
  const [a, b] = f([side[0], side[1]]), [c, d] = f([side[2], side[3]]), [x, y] = f([side[4], side[5]])
  return [a, b, c, d, x, y]
}
// Bézier curves stay exact under any scale, turn or skew.
export const mapOutline = ({ start, sides }: Outline, f: (p: Vec) => Vec): Outline => ({ start: f(start), sides: sides.map(side => map(side, f)) })

// A path's sides as a closed outline. A last point within `meets` of the first is the first; otherwise a straight side
// closes it. Nothing when every side is straight, as the ring is then the outline already.
export function closeOutline(start: Vec, sides: Side[], meets: number): Outline | undefined {
  const far = (a: number, b: number, x: number, y: number) => Math.hypot(a - x, b - y)
  const out: Side[] = []
  let [x, y] = start
  for (const side of sides) {
    // Sides of no length, as where a path goes back to its start and is then closed, are no use to CAD.
    let size = 0
    for (let i = 0; i < side.length; i += 2) size = Math.max(size, far(side[i], side[i + 1], x, y))
    if (size <= meets / 4000) continue
    out.push(side)
    ;[x, y] = endOf(side)
  }
  if (!out.some(side => side.length === 6)) return undefined
  const last = out[out.length - 1]
  if (far(x, y, start[0], start[1]) > meets) out.push([start[0], start[1]])
  else out[out.length - 1] = last.length === 2 ? [start[0], start[1]] : [last[0], last[1], last[2], last[3], start[0], start[1]]
  return { start, sides: out }
}

// Part of a circle, from angle t0 round by dt, as Bézier curves of an eighth of a turn at most: within 4 millionths of its
// radius. place: where a point of the circle of radius 1 goes, so it can be an ellipse at any angle. end: its exact last point.
export function arcSides(place: (x: number, y: number) => Vec, t0: number, dt: number, end: Vec): Side[] {
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 4) - 1e-9)), k = (4 / 3) * Math.tan(dt / n / 4)
  return Array.from({ length: n }, (_, i): Side => {
    const a = t0 + (dt * i) / n, b = t0 + (dt * (i + 1)) / n
    const [x1, y1] = place(Math.cos(a) - k * Math.sin(a), Math.sin(a) + k * Math.cos(a))
    const [x2, y2] = place(Math.cos(b) + k * Math.sin(b), Math.sin(b) - k * Math.cos(b))
    const [x, y] = i === n - 1 ? end : place(Math.cos(b), Math.sin(b))
    return [x1, y1, x2, y2, x, y]
  })
}

export function outlinePath({ start, sides }: Outline): string {
  const straight = sides[sides.length - 1].length === 2 // Z draws it
  return `M${num(start[0])} ${num(start[1])}`
    + (straight ? sides.slice(0, -1) : sides).map(side => (side.length === 2 ? 'L' : 'C') + side.map(v => num(v)).join(' ')).join('') + 'Z'
}

type Bezier = [Vec, Vec, Vec, Vec]
// Each side's four control points; a straight side's are spaced evenly along it.
function* beziers({ start, sides }: Outline): Generator<Bezier> {
  let [x, y] = start
  for (const side of sides) {
    const [ex, ey] = endOf(side)
    if (side.length === 6) yield [[x, y], [side[0], side[1]], [side[2], side[3]], [ex, ey]]
    else yield [[x, y], [x + (ex - x) / 3, y + (ey - y) / 3], [x + ((ex - x) * 2) / 3, y + ((ey - y) * 2) / 3], [ex, ey]]
    ;[x, y] = [ex, ey]
  }
}

// A curve as short straight sides within tol of it: each one's end, added to out.
export function cubic(out: Vec[], p0: Vec, p1: Vec, p2: Vec, p3: Vec, tol: number, depth = 0) {
  // Flat enough when both control points are within tol of the chord.
  const dx = p3[0] - p0[0], dy = p3[1] - p0[1], len = Math.hypot(dx, dy)
  const off = ([x, y]: Vec) => (len > 1e-12 ? Math.abs((x - p0[0]) * dy - (y - p0[1]) * dx) / len : Math.hypot(x - p0[0], y - p0[1]))
  if (depth >= 16 || Math.max(off(p1), off(p2)) <= tol) { out.push(p3); return }
  const mid = (a: Vec, b: Vec): Vec => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const a = mid(p0, p1), b = mid(p1, p2), c = mid(p2, p3), ab = mid(a, b), bc = mid(b, c), m = mid(ab, bc)
  cubic(out, p0, a, ab, m, tol, depth + 1)
  cubic(out, m, bc, c, p3, tol, depth + 1)
}

// The outline as a ring of straight sides within tol of it.
export function outlineRing(outline: Outline, tol: number): Polygon {
  const out: Vec[] = [outline.start]
  let from = outline.start
  for (const side of outline.sides) {
    const to = endOf(side)
    if (side.length === 2) out.push(to)
    else cubic(out, from, [side[0], side[1]], [side[2], side[3]], to, tol)
    from = to
  }
  out.pop() // the start again
  return out
}

// The whole outline as one spline. Its knots are threefold where sides meet, which lets it turn a corner there; Fusion and
// Rhino both find the areas inside such a spline and extrude them.
export function outlineCurve(outline: Outline): Curve {
  const n = outline.sides.length, knots = [0], controls = [outline.start[0], outline.start[1]]
  for (let i = 0; i <= n; i++) knots.push(i, i, i)
  knots.push(n)
  for (const [, a, b, c] of beziers(outline)) controls.push(...a, ...b, ...c)
  return { controls: Float64Array.from(controls), knots }
}

// An outline's sides as Bézier curves, each with the box round its control points (left, top, right, bottom), which the
// curve stays within.
interface Sides { sides: Bezier[]; boxes: Float64Array }
function boxed(outline: Outline): Sides {
  const sides = [...beziers(outline)], boxes = new Float64Array(sides.length * 4)
  sides.forEach((side, k) => {
    const xs = side.map(p => p[0]), ys = side.map(p => p[1])
    boxes.set([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], k * 4)
  })
  return { sides, boxes }
}

// The point of an outline nearest to one close by it: where it is, how far off, and how far along which side (0 to 1).
// Null where the outline is nowhere within reach of it.
function nearest({ sides, boxes }: Sides, x: number, y: number, reach: number) {
  let best = reach, found = null as { at: Vec; off: number; side: number; t: number } | null
  // Most sides are ruled out by their box.
  for (let k = 0; k < sides.length; k++) {
    const dx = Math.max(boxes[k * 4] - x, 0, x - boxes[k * 4 + 2]), dy = Math.max(boxes[k * 4 + 1] - y, 0, y - boxes[k * 4 + 3])
    if (Math.sqrt(dx * dx + dy * dy) >= best) continue
    const xs = sides[k].map(p => p[0]), ys = sides[k].map(p => p[1])
    const at = (t: number): Vec => {
      const u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
      return [w.reduce((sum, v, i) => sum + v * xs[i], 0), w.reduce((sum, v, i) => sum + v * ys[i], 0)]
    }
    const away = (t: number) => { const [px, py] = at(t); return Math.hypot(px - x, py - y) }
    const tried = (t: number) => { const d = away(t); if (d < best) { best = d; found = { at: at(t), off: d, side: k, t } } }
    // Close in on every place where the curve comes near, not only the first: the tip of a drop drawn as one curve is as
    // near at its start as at its end.
    const STEPS = 16, d = Array.from({ length: STEPS + 1 }, (_, i) => away(i / STEPS))
    for (let near = 0; near <= STEPS; near++) {
      if (d[near] > (d[near - 1] ?? Infinity) || d[near] > (d[near + 1] ?? Infinity)) continue
      let lo = Math.max(0, near - 1) / STEPS, hi = Math.min(STEPS, near + 1) / STEPS
      for (let i = 0; i < 60; i++) {
        const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3
        if (away(a) < away(b)) hi = b
        else lo = a
      }
      tried((lo + hi) / 2)
    }
    // The ends of the side are tried too, as the search only closes in on them.
    tried(0); tried(1)
  }
  return found
}

// The same outline with a joint at each of these points of it, so its spline has a knot there. Fusion doesn't always
// notice a seam that ends part way along a side, and then takes the pieces either side of it for one; it finds every
// piece when the seams end at joints.
export function withJoints(outline: Outline, points: Vec[]): Outline {
  const edges = boxed(outline), { sides } = edges, cuts: { t: number; at: Vec }[][] = sides.map(() => [])
  const same = ([a, b]: Vec, [x, y]: Vec) => Math.hypot(a - x, b - y) < 1e-6
  for (const p of points) {
    const found = nearest(edges, p[0], p[1], 1e-6)
    if (!found) continue
    const { side, t } = found
    if (!same(p, sides[side][0]) && !same(p, sides[side][3]) && !cuts[side].some(c => same(c.at, p))) cuts[side].push({ t, at: p })
  }
  const between = ([a, b]: Vec, [x, y]: Vec, t: number): Vec => [a + (x - a) * t, b + (y - b) * t]
  return {
    start: outline.start,
    sides: outline.sides.flatMap((side, k): Side[] => {
      const here = cuts[k].sort((a, b) => a.t - b.t)
      if (side.length === 2) return [...here.map(c => c.at), side]
      // De Casteljau: each cut leaves two curves that together are the same one.
      const out: Side[] = []
      const d = sides[k][3]
      let [a, b, c] = sides[k], done = 0
      for (const { t, at } of here) {
        const u = (t - done) / (1 - done), ab = between(a, b, u), bc = between(b, c, u), cd = between(c, d, u), abc = between(ab, bc, u), bcd = between(bc, cd, u)
        out.push([...ab, ...abc, ...at])
        ;[a, b, c, done] = [at, bcd, cd, t]
      }
      return [...out, [...b, ...c, ...d]]
    }),
  }
}

// Whether a point is within reach of a ring's sides.
function near(ring: Polygon, x: number, y: number, reach: number): boolean {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i]
    if ((ax < x - reach && bx < x - reach) || (ax > x + reach && bx > x + reach) || (ay < y - reach && by < y - reach) || (ay > y + reach && by > y + reach)) continue
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    if (Math.hypot(ax + t * dx - x, ay + t * dy - y) <= reach) return true
  }
  return false
}

// ---------- A jigsaw's seam ends ----------

// A jigsaw's pieces are cut to 0.0001 mm (growth/jigsaw.ts), so its seams can end that far off its frame's ring. An end
// this near the ring, in mm, belongs on it.
export const ON_RING = 1e-3

// The seams with their ends on the frame as exports draw it, so CAD finds each piece closed. place: where an end that
// belongs on the frame goes, or null for any other.
export function ontoFrame(strands: Strand[], place: (x: number, y: number) => Vec | null): Strand[] {
  return strands.map(strand => {
    if (strand.closed || strand.points.length < 4) return strand
    const p = Array.from(strand.points)
    // An end that slid along the frame can leave the node next to it close by and almost on the frame too. A curve that
    // turned there would swing out past the frame, by up to 0.03 mm, and CAD would find a sliver of an extra piece. So
    // that node is left out when it's less than half as far from the end as from the next node.
    const crowded = (end: number, next: number, after: number) =>
      p.length > 6 && Math.hypot(p[end] - p[next], p[end + 1] - p[next + 1]) < Math.hypot(p[next] - p[after], p[next + 1] - p[after + 1]) / 2
    const first = place(p[0], p[1])
    if (first) { [p[0], p[1]] = first; if (crowded(0, 2, 4)) p.splice(2, 2) }
    const n = p.length, last = place(p[n - 2], p[n - 1])
    if (last) { [p[n - 2], p[n - 1]] = last; if (crowded(n - 2, n - 4, n - 6)) p.splice(n - 4, 2) }
    return { closed: false, points: Float64Array.from(p) }
  })
}

// The same for an imported frame: ends move onto its outline as drawn, which is 0.02 mm off the ring at most, or onto the
// ring itself where every side is straight. outlines: one for each ring, or null.
export function ontoOutlines(strands: Strand[], rings: Polygon[], outlines: (Outline | null)[]): Strand[] {
  const edges = rings.map((ring, k) => boxed(outlines[k] ?? { start: ring[0], sides: [...ring.slice(1), ring[0]] }))
  return ontoFrame(strands, (x, y) => {
    const k = rings.findIndex(ring => near(ring, x, y, ON_RING))
    // Tried close by first, which is quicker on an outline with thousands of sides.
    return k < 0 ? null : (nearest(edges[k], x, y, 0.1) ?? nearest(edges[k], x, y, Infinity))?.at ?? null
  })
}
