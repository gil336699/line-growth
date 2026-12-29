// The closed shape the lines grow inside: one or more rings, read even-odd, so rings inside the outline are
// holes the lines keep out of. A grid of the rings' edges makes "is this point inside?" and "where is the
// nearest edge?" fast enough to ask for every node on every step.
import { boxOf, overlaps, resample, type Box, type Polygon, type Vec } from './geometry'

// Whether a ring turns the same way at every corner, once round.
function turnsOneWay(ring: Polygon): boolean {
  let left = false, right = false, turned = 0
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], [cx, cy] = ring[(i + 2) % ring.length]
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx), dot = (bx - ax) * (cx - bx) + (by - ay) * (cy - by)
    if (cross > 0) left = true
    else if (cross < 0) right = true
    turned += Math.atan2(cross, dot)
  }
  return !(left && right) && Math.abs(turned) < Math.PI * 3
}

export class Boundary {
  readonly rings: Polygon[]
  readonly box: Box
  readonly length: number
  readonly convex: boolean // one ring that never turns in, so no line between two points inside leaves it
  private readonly ex0: Float64Array; private readonly ey0: Float64Array
  private readonly ex1: Float64Array; private readonly ey1: Float64Array
  private readonly cols: number; private readonly rows: number
  private readonly cw: number; private readonly ch: number
  private readonly buckets: Int32Array[]
  private readonly stamp: Int32Array
  private tick = 0
  // Each edge's ring and how far along its ring the edge starts; each ring's length and first edge.
  private readonly eRing: Int32Array; private readonly eAt: Float64Array
  readonly ringLength: Float64Array; private readonly ringFirst: Int32Array

  constructor(rings: Polygon[]) {
    this.rings = rings.filter(r => r.length >= 3)
    this.box = boxOf(this.rings)
    const n = this.rings.reduce((sum, r) => sum + r.length, 0)
    this.ex0 = new Float64Array(n); this.ey0 = new Float64Array(n); this.ex1 = new Float64Array(n); this.ey1 = new Float64Array(n)
    this.eRing = new Int32Array(n); this.eAt = new Float64Array(n)
    this.ringLength = new Float64Array(this.rings.length); this.ringFirst = new Int32Array(this.rings.length)
    let k = 0, length = 0
    this.rings.forEach((ring, r) => {
      this.ringFirst[r] = k
      let run = 0
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length]
        this.ex0[k] = a[0]; this.ey0[k] = a[1]; this.ex1[k] = b[0]; this.ey1[k] = b[1]
        this.eRing[k] = r; this.eAt[k] = run; k++
        run += Math.hypot(b[0] - a[0], b[1] - a[1])
      }
      this.ringLength[r] = run
      length += run
    })
    this.length = length
    this.convex = this.rings.length === 1 && turnsOneWay(this.rings[0])
    const [x0, y0, x1, y1] = this.box
    const w = Math.max(1e-9, x1 - x0), h = Math.max(1e-9, y1 - y0)
    const side = Math.max(4, Math.min(256, Math.round(Math.sqrt(n))))
    this.cols = Math.max(1, Math.round(side * Math.sqrt(w / h))); this.rows = Math.max(1, Math.round(side * Math.sqrt(h / w)))
    this.cw = w / this.cols; this.ch = h / this.rows
    const lists: number[][] = Array.from({ length: this.cols * this.rows }, () => [])
    for (let e = 0; e < n; e++) {
      const [c0, r0] = this.cell(Math.min(this.ex0[e], this.ex1[e]), Math.min(this.ey0[e], this.ey1[e]))
      const [c1, r1] = this.cell(Math.max(this.ex0[e], this.ex1[e]), Math.max(this.ey0[e], this.ey1[e]))
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) lists[r * this.cols + c].push(e)
    }
    this.buckets = lists.map(l => Int32Array.from(l))
    this.stamp = new Int32Array(n)
  }

  get empty() { return this.ex0.length === 0 }

  private cell(x: number, y: number): [number, number] {
    return [
      Math.min(this.cols - 1, Math.max(0, Math.floor((x - this.box[0]) / this.cw))),
      Math.min(this.rows - 1, Math.max(0, Math.floor((y - this.box[1]) / this.ch))),
    ]
  }

  // Even-odd ray cast to the right, through only the grid row the point is in.
  contains(x: number, y: number): boolean {
    const [x0, y0, x1, y1] = this.box
    if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) return false
    const [col, row] = this.cell(x, y)
    const tick = ++this.tick
    let inside = false
    for (let c = col; c < this.cols; c++) {
      for (const e of this.buckets[row * this.cols + c]) {
        if (this.stamp[e] === tick) continue
        this.stamp[e] = tick
        const ay = this.ey0[e], by = this.ey1[e]
        if ((ay > y) === (by > y)) continue
        const xi = this.ex0[e] + ((y - ay) * (this.ex1[e] - this.ex0[e])) / (by - ay)
        if (xi > x) inside = !inside
      }
    }
    return inside
  }

  // Visit each edge that might touch the box, once.
  private near(box: Box, visit: (e: number) => void): void {
    if (!overlaps(box, this.box)) return
    const [c0, r0] = this.cell(box[0], box[1]), [c1, r1] = this.cell(box[2], box[3])
    const tick = ++this.tick
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        for (const e of this.buckets[r * this.cols + c]) {
          if (this.stamp[e] === tick) continue
          this.stamp[e] = tick
          visit(e)
        }
      }
    }
  }

  // The nearest point on any edge. Searches a growing square round the point: an edge within h of the
  // point must cross the square of half-size h, so once the best is within h nothing farther can beat it.
  closest(x: number, y: number): Vec {
    if (this.empty) return [x, y]
    const [bx0, by0, bx1, by1] = this.box
    const outside = Math.hypot(Math.max(bx0 - x, 0, x - bx1), Math.max(by0 - y, 0, y - by1))
    let h = Math.max(this.cw, this.ch) + outside
    const span = Math.hypot(bx1 - bx0, by1 - by0) + outside
    for (;;) {
      let best = Infinity, px = x, py = y
      this.near([x - h, y - h, x + h, y + h], e => {
        const ax = this.ex0[e], ay = this.ey0[e], ex = this.ex1[e] - ax, ey = this.ey1[e] - ay
        const len2 = ex * ex + ey * ey || 0.000001
        const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2))
        const qx = ax + ex * t, qy = ay + ey * t
        const d = (qx - x) * (qx - x) + (qy - y) * (qy - y)
        if (d < best) { best = d; px = qx; py = qy }
      })
      if (best <= h * h || h > span) return [px, py]
      h *= 2
    }
  }

  // Where the nearest point of the edge to (x, y) is: which ring, and how far along it from its first point.
  along(x: number, y: number): { ring: number; at: number } {
    if (this.empty) return { ring: -1, at: 0 }
    const [bx0, by0, bx1, by1] = this.box
    const outside = Math.hypot(Math.max(bx0 - x, 0, x - bx1), Math.max(by0 - y, 0, y - by1))
    let h = Math.max(this.cw, this.ch) + outside
    const span = Math.hypot(bx1 - bx0, by1 - by0) + outside
    for (;;) {
      let best = Infinity, edge = 0, along = 0
      this.near([x - h, y - h, x + h, y + h], e => {
        const ax = this.ex0[e], ay = this.ey0[e], ex = this.ex1[e] - ax, ey = this.ey1[e] - ay
        const len2 = ex * ex + ey * ey || 0.000001
        const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2))
        const d = (ax + ex * t - x) ** 2 + (ay + ey * t - y) ** 2
        if (d < best) { best = d; edge = e; along = t * Math.sqrt(len2) }
      })
      if (best <= h * h || h > span) return { ring: this.eRing[edge], at: this.eAt[edge] + along }
      h *= 2
    }
  }

  // The point `at` along ring `ring` from its first point, going round as many times as it takes.
  pointAt(ring: number, at: number): Vec {
    const L = this.ringLength[ring]
    if (!(L > 0)) return [this.ex0[this.ringFirst[ring]], this.ey0[this.ringFirst[ring]]]
    const want = ((at % L) + L) % L
    let lo = this.ringFirst[ring], hi = lo + this.rings[ring].length - 1
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.eAt[mid] <= want) lo = mid; else hi = mid - 1 }
    const ex = this.ex1[lo] - this.ex0[lo], ey = this.ey1[lo] - this.ey0[lo], len = Math.hypot(ex, ey)
    const t = len > 0 ? Math.min(1, (want - this.eAt[lo]) / len) : 0
    return [this.ex0[lo] + ex * t, this.ey0[lo] + ey * t]
  }

  // The direction into the shape from the nearest point of its edge to (x, y).
  inward(x: number, y: number): Vec {
    if (this.empty) return [0, -1]
    let best = Infinity, tx = 1, ty = 0
    const reach = Math.max(this.cw, this.ch)
    this.near([x - reach, y - reach, x + reach, y + reach], e => {
      const ax = this.ex0[e], ay = this.ey0[e], ex = this.ex1[e] - ax, ey = this.ey1[e] - ay
      const len2 = ex * ex + ey * ey || 0.000001
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2))
      const d = (ax + ex * t - x) ** 2 + (ay + ey * t - y) ** 2
      if (d < best) { best = d; tx = ex; ty = ey }
    })
    const l = Math.hypot(tx, ty) || 1
    let nx = -ty / l, ny = tx / l
    const probe = Math.max(1e-6, Math.hypot(this.box[2] - this.box[0], this.box[3] - this.box[1]) * 1e-5)
    if (!this.contains(x + nx * probe, y + ny * probe)) { nx = -nx; ny = -ny }
    return [nx, ny]
  }

  // The parts of the segment a–b inside the shape, as [t0, t1] ranges along it.
  clipSegment(ax: number, ay: number, bx: number, by: number): [number, number][] {
    const ts: number[] = [0, 1]
    const dx = bx - ax, dy = by - ay
    this.near([Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)], e => {
      const ex = this.ex1[e] - this.ex0[e], ey = this.ey1[e] - this.ey0[e]
      const den = dx * ey - dy * ex
      if (Math.abs(den) < 1e-18) return
      const qx = this.ex0[e] - ax, qy = this.ey0[e] - ay
      const t = (qx * ey - qy * ex) / den, u = (qx * dy - qy * dx) / den
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t)
    })
    ts.sort((p, q) => p - q)
    const out: [number, number][] = []
    for (let i = 0; i + 1 < ts.length; i++) {
      const t0 = ts[i], t1 = ts[i + 1]
      if (t1 - t0 < 1e-9) continue
      const m = (t0 + t1) / 2
      if (!this.contains(ax + dx * m, ay + dy * m)) continue
      const last = out[out.length - 1]
      if (last && Math.abs(last[1] - t0) < 1e-12) last[1] = t1
      else out.push([t0, t1])
    }
    return out
  }

  // Whether the segment a–b crosses or touches any edge, or comes within a millionth of a millimetre, as a node put back
  // on the edge can be that far off it. Asked for every line on every step, so it's kept plain.
  private meets(ax: number, ay: number, bx: number, by: number): boolean {
    const near = 1e-6
    const x0 = Math.min(ax, bx) - near, x1 = Math.max(ax, bx) + near, y0 = Math.min(ay, by) - near, y1 = Math.max(ay, by) + near
    const nearA = near * Math.hypot(bx - ax, by - ay)
    const c0 = Math.min(this.cols - 1, Math.max(0, Math.floor((x0 - this.box[0]) / this.cw))), c1 = Math.min(this.cols - 1, Math.max(0, Math.floor((x1 - this.box[0]) / this.cw)))
    const r0 = Math.min(this.rows - 1, Math.max(0, Math.floor((y0 - this.box[1]) / this.ch))), r1 = Math.min(this.rows - 1, Math.max(0, Math.floor((y1 - this.box[1]) / this.ch)))
    const { ex0, ey0, ex1, ey1 } = this
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const bucket = this.buckets[r * this.cols + c]
      for (let i = 0; i < bucket.length; i++) {
        const e = bucket[i], px = ex0[e], py = ey0[e], qx = ex1[e], qy = ey1[e]
        if ((px < x0 && qx < x0) || (px > x1 && qx > x1) || (py < y0 && qy < y0) || (py > y1 && qy > y1)) continue
        const p = (bx - ax) * (py - ay) - (by - ay) * (px - ax), q = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax)
        if ((p > nearA && q > nearA) || (p < -nearA && q < -nearA)) continue
        const a = (qx - px) * (ay - py) - (qy - py) * (ax - px), b = (qx - px) * (by - py) - (qy - py) * (bx - px)
        const nearE = near * (Math.abs(qx - px) + Math.abs(qy - py))
        if ((a > nearE && b > nearE) || (a < -nearE && b < -nearE)) continue
        return true
      }
    }
    return false
  }

  // How far the segment a–b strays outside the shape: over a hole, or past the edge where it turns in. Its ends can both be
  // inside.
  strays(ax: number, ay: number, bx: number, by: number): number {
    if (this.convex || this.empty || !this.meets(ax, ay, bx, by)) return 0
    let from = 0, deepest = 0
    for (const [t0, t1] of [...this.clipSegment(ax, ay, bx, by), [1, 1]]) {
      if (t0 - from > 1e-9) for (const part of [0.25, 0.5, 0.75]) {
        const t = from + (t0 - from) * part, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, [px, py] = this.closest(x, y)
        deepest = Math.max(deepest, Math.hypot(px - x, py - y))
      }
      from = t1
    }
    return deepest
  }

  // Fixed points along every ring, `spacing` apart, that push growing lines away from the edge. Each carries
  // the direction into the shape, used when a node lands right on one.
  repellers(spacing: number): Repellers {
    const xs: number[] = [], ys: number[] = [], nxs: number[] = [], nys: number[] = []
    for (const ring of this.rings) {
      const points = resample(ring, true, spacing)
      const n = points.length
      for (let i = 0; i < n; i++) {
        const [x, y] = points[i]
        const a = points[(i + n - 1) % n], b = points[(i + 1) % n]
        let nx = -(b[1] - a[1]), ny = b[0] - a[0]
        const l = Math.hypot(nx, ny) || 1
        nx /= l; ny /= l
        const probe = Math.max(1e-6, spacing * 0.01)
        if (!this.contains(x + nx * probe, y + ny * probe)) { nx = -nx; ny = -ny }
        xs.push(x); ys.push(y); nxs.push(nx); nys.push(ny)
      }
    }
    return { x: Float64Array.from(xs), y: Float64Array.from(ys), nx: Float64Array.from(nxs), ny: Float64Array.from(nys) }
  }

  // A point well inside the shape: the centre of the box if it's inside, otherwise the sample point
  // farthest from every edge, so start shapes have room.
  roomiest(): Vec {
    const [x0, y0, x1, y1] = this.box
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    const clearance = (x: number, y: number) => { const [px, py] = this.closest(x, y); return Math.hypot(px - x, py - y) }
    const centre = this.contains(cx, cy) ? clearance(cx, cy) : -1
    let best: Vec = [cx, cy], bestClear = centre
    const n = 24
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = x0 + ((i + 0.5) / n) * (x1 - x0), y = y0 + ((j + 0.5) / n) * (y1 - y0)
      if (!this.contains(x, y)) continue
      const c = clearance(x, y)
      // The centre wins unless somewhere has clearly more room.
      if (c > bestClear * 1.5 + 1e-9 && c > bestClear) { best = [x, y]; bestClear = c }
    }
    return best
  }
}

export type Repellers = { x: Float64Array; y: Float64Array; nx: Float64Array; ny: Float64Array }

const cache = new WeakMap<Polygon[], Boundary>()
export function boundaryOf(rings: Polygon[]): Boundary {
  let b = cache.get(rings)
  if (!b) cache.set(rings, (b = new Boundary(rings)))
  return b
}
