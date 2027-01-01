// Differential line growth, the rules of Gil's Illustrator panel: every node is pushed away from nearby nodes
// and from fixed points along the boundary, pulled toward its neighbours' ideal spacing and toward the middle
// of its neighbours, and long edges are split until the node budget is spent. A grid finds nearby nodes, so a
// step costs about the same per node however many there are. Plain TypeScript, deterministic: the same lines,
// settings and step count always give the same result, bit for bit.
import type { Boundary, Repellers } from './boundary'

export type Strand = { closed: boolean; points: Float64Array } // x0, y0, x1, y1, … in millimetres

export type GrowthParams = {
  maxNodes: number
  segmentLength: number // mm: the ideal distance between neighbouring nodes
  repelRadius: number // mm: how far a node pushes others away
  repulsion: number
  alignment: number
  attraction: number
  stepSize: number // mm per step for a force of 1
  randomness: number // 0–1: how far new nodes are nudged sideways, so symmetric shapes break up
  seed: number
  /** 0–1: how much the two ends of an open line move, against a node in the middle. Leave it out for
   * ENDPOINT_DAMPING, which keeps ends nearly where they start; 1 lets them move as freely as any node. */
  endDamping?: number
  /** 0–1: how much of the way to its direction a joint's neighbouring node moves each step. JOINT_STEER if left out. */
  jointSteer?: number
  /** mm: how far along the edge a sliding joint may go from its home (where it started); no limit when not set.
   * Left free, the seams beside a crowded edge drag their joints along it until they lie along the edge. */
  slideLimit?: number
  /** mm: the closest two lines may come, or two parts of one line further apart along it. Closer, they're pushed apart
   * firmly, so no gap between lines, and no finger of a jigsaw piece, ends up narrower. Nodes beside a joint are
   * left out, as lines must meet there. 0 or left out: no limit beyond the repulsion. */
  minGap?: number
  edgeForce?: number // how many times harder than a node the boundary pushes (EDGE_FORCE when not set)
  settleSteps?: number // at max nodes, this many steps with no new node count as settled (never, when not set)
  // Total line length (mm) at which the lines stop growing: no more new nodes, and the edges are held as ropes, as
  // in relax, so the lines keep relaxing without stretching further.
  maxLength?: number
  // Relax without growing: no new nodes, and every edge is a rope no longer than the lines' mean edge when relaxing
  // began. The lines still push on themselves and each other, so they spread out evenly and smooth their kinks, but
  // can't get longer.
  relax?: boolean
  // When not every long edge can be split this step (the budget runs out), split long edges picked at
  // random, once each at the middle, rather than the first ones along each line, so no end of a line grows first.
  randomSplits?: boolean
}

// Ends of open lines tied together, as the seams of a jigsaw meet at its corners. An end is named by its line's
// index × 2, plus 1 for the line's last node. A group moves as one point, by the mean of its ends' moves, or not
// at all when it's fixed. Its ends start at the same point and stay there together.
//
// The lines leave a joint evenly spread, in the order they already have: three at 120°, four at 90°. With a
// normal, the joint is on an edge and its lines leave into the side the normal points to, one straight along it,
// two at 60° from the edge, and so on. Each line's node next to the joint is steered toward its direction, so no
// line leaves at a sharp angle or doubles back, and the pieces between them have no spikes or cusps there.
//
// A sliding joint (slide, on the edge, never fixed) moves along the edge and nowhere else: it moves as a free one
// does, then goes back to the nearest point of the edge, so only the part of its move along the edge counts. Its
// lines leave into the shape from where it is now, so normal is only where it started.
export type Joint = { ends: number[]; fixed: boolean; normal?: [number, number]; slide?: boolean; home?: [number, number] }
export const JOINT_STEER = 0.3 // how much of the way to its line out a joint's neighbouring node moves each step
export const GAP_PUSH = 0.5 // how much of the way out of a too-close pair each node moves each step
// Two nodes of one line count as facing each other, not as neighbours along it, only when the line between them is
// more than this many times longer than the gap between them (a half turn's worth: π/2).
const BEND = Math.PI / 2
// How far the line between two nodes may stray outside the shape, in segment lengths: a little is only a straight side round
// a curved hole. One that has strayed ten times as far started there.
const OUTSIDE = 0.02
const ROPE_PASSES = 3 // passes that pull held edges back to their length each step

// Lines that have stopped growing: the total length they're held at, and whether Relax holds them (or the length
// limit does). Part of the lines' state, so a run that is saved and continued, undone and redone, or reopened,
// holds them exactly as one that never stopped.
export type Hold = { length: number; relax: boolean }
export const ARM_REACH = 0.5 // how far out from a joint, in repel radii along the line, the steering reaches

export const SPLIT_FACTOR = 1.25 // an edge longer than this many segment lengths is split
export const ENDPOINT_DAMPING = 0.15 // the ends of open lines move this much, unless the params say otherwise
export const EDGE_FORCE = 2 // boundary points push this many times harder than nodes
const MAX_REPELLERS_PER_MM = 1 / 20_000 // boundary points are at most one per 1/20,000 of the boundary's length

// A repeatable number in [0, 1) for each new node, so randomness doesn't depend on the order of anything else.
function mix(h: number): number {
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b)
  h ^= h >>> 16
  return h >>> 0
}
export const noise = (seed: number, step: number, strand: number, k: number) =>
  mix(mix(mix(mix(seed >>> 0) ^ step) ^ strand) ^ k) / 4294967296

// A warm place on one line: only that line, within the radius (mm), grows and moves, the most at the middle. The rest of it and
// every other line stay where they are. Walk the line (src/wild) steps the growth this way.
export type Warm = { strand: number; x: number; y: number; radius: number }
// How warm a point is, 0 to 1.
export function warmth(w: Warm, x: number, y: number): number {
  const k = 1 - ((x - w.x) ** 2 + (y - w.y) ** 2) / (w.radius * w.radius)
  return k > 0 ? k * k : 0
}

// Nodes binned into square cells at least as wide as the search radius, so a node's neighbours are in the 3 × 3
// cells round it. The cell size grows when needed so there are never many more cells than nodes.
type Grid = { x0: number; y0: number; inv: number; cols: number; rows: number; start: Int32Array; items: Int32Array }
function buildGrid(xs: Float64Array, ys: Float64Array, n: number, radius: number, minCells: number, skip: Uint8Array | null = null): Grid {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < n; i++) {
    const x = xs[i], y = ys[i]
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  if (!(n > 0)) { x0 = y0 = 0; x1 = y1 = 1 }
  const w = Math.max(x1 - x0, 1e-9), h = Math.max(y1 - y0, 1e-9)
  const limit = Math.max(minCells, 4 * n)
  let cell = Math.max(radius, 1e-9)
  if ((w / cell + 1) * (h / cell + 1) > limit) cell = Math.max(cell, Math.sqrt((w * h) / limit), (w + h) / limit)
  const cols = Math.floor(w / cell) + 1, rows = Math.floor(h / cell) + 1
  const inv = 1 / cell
  const start = new Int32Array(cols * rows + 1)
  const cellOf = new Int32Array(n)
  let kept = 0
  for (let i = 0; i < n; i++) {
    if (skip && skip[i]) { cellOf[i] = -1; continue }
    const c = Math.floor((xs[i] - x0) * inv) + Math.floor((ys[i] - y0) * inv) * cols
    cellOf[i] = c
    start[c + 1]++
    kept++
  }
  for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c]
  const fill = start.slice(0, cols * rows)
  const items = new Int32Array(kept)
  for (let i = 0; i < n; i++) if (cellOf[i] >= 0) items[fill[cellOf[i]]++] = i
  return { x0, y0, inv, cols, rows, start, items }
}

// How many new nodes each strand gets this step: as many as it needs, unless the budget runs out, when it
// is shared out one at a time in strand order, as the panel did.
export function shareBudget(needs: number[], budget: number): number[] {
  const total = needs.reduce((a, b) => a + b, 0)
  if (total <= budget) return needs.slice()
  const sorted = needs.slice().sort((a, b) => a - b)
  let level = 0, used = 0, left = needs.length
  for (const need of sorted) {
    const rise = (need - level) * left
    if (used + rise > budget) break
    used += rise; level = need; left--
  }
  level += Math.floor((budget - used) / Math.max(1, left))
  const caps = needs.map(need => Math.min(need, level))
  let rest = budget - caps.reduce((a, b) => a + b, 0)
  for (let s = 0; s < needs.length && rest > 0; s++) if (needs[s] > caps[s]) { caps[s]++; rest-- }
  return caps
}

// Splits long edges at their middles. Edges are split depth first, in order along the strand, as the panel's
// repeated passes did, so a budget cuts off the same nodes. With randomness, each new node also gets a sideways
// nudge of up to randomness × a quarter of its edge, applied as part of this step's move, so the crossing check
// sees it. Returns the new points and nudges, or null when nothing changes; with countOnly, just the count.
type Split = { points: Float64Array; nudges: Float64Array | null }
function splitStrand(strand: Strand, split: number, cap: number, randomness: number, seed: number, step: number, index: number, countOnly: true, warm?: Warm | null): number
function splitStrand(strand: Strand, split: number, cap: number, randomness: number, seed: number, step: number, index: number, countOnly: false, warm?: Warm | null): Split | null
function splitStrand(strand: Strand, split: number, cap: number, randomness: number, seed: number, step: number, index: number, countOnly: boolean, warm: Warm | null = null): number | Split | null {
  const p = strand.points, n = p.length / 2
  const edges = strand.closed ? n : n - 1
  const out: number[] = [], nudges: number[] = []
  let made = 0
  const visit = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax, dy = by - ay
    const d = Math.sqrt(dx * dx + dy * dy)
    if (made >= cap || !(d > split)) return
    const k = made++
    const mx = (ax + bx) / 2, my = (ay + by) / 2
    visit(ax, ay, mx, my)
    if (!countOnly) {
      out.push(mx, my)
      const offset = randomness > 0 && d > 0 ? (noise(seed, step, index, k) * 2 - 1) * randomness * 0.25 * d : 0
      nudges.push((-dy / d) * offset, (dx / d) * offset)
    }
    visit(mx, my, bx, by)
  }
  for (let i = 0; i < n; i++) {
    if (!countOnly) { out.push(p[i * 2], p[i * 2 + 1]); nudges.push(0, 0) }
    if (i < edges) {
      const j = (i + 1) % n
      if (warm && warmth(warm, (p[i * 2] + p[j * 2]) / 2, (p[i * 2 + 1] + p[j * 2 + 1]) / 2) <= 0) continue
      visit(p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1])
    }
  }
  if (countOnly) return made
  return made ? { points: Float64Array.from(out), nudges: randomness > 0 ? Float64Array.from(nudges) : null } : null
}

// Splits `cap` long edges picked at random, each once at its middle (a seeded shuffle, so a run repeats). Nudged
// sideways as splitStrand does.
function splitRandom(strand: Strand, split: number, cap: number, randomness: number, seed: number, step: number, index: number): Split | null {
  const p = strand.points, n = p.length / 2
  const edges = strand.closed ? n : n - 1
  const long: number[] = []
  for (let i = 0; i < edges; i++) {
    const j = (i + 1) % n
    if (Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]) > split) long.push(i)
  }
  if (!long.length || cap <= 0) return null
  const key = long.map(i => noise(seed ^ 0x5bd1e995, step, index, i))
  const chosen = new Uint8Array(edges)
  long.map((_, k) => k).sort((a, b) => key[a] - key[b]).slice(0, cap).forEach(k => { chosen[long[k]] = 1 })
  const out: number[] = [], nudges: number[] = []
  let made = 0
  for (let i = 0; i < n; i++) {
    out.push(p[i * 2], p[i * 2 + 1]); nudges.push(0, 0)
    if (i < edges && chosen[i]) {
      const j = (i + 1) % n
      const ax = p[i * 2], ay = p[i * 2 + 1], dx = p[j * 2] - ax, dy = p[j * 2 + 1] - ay
      const d = Math.sqrt(dx * dx + dy * dy)
      out.push(ax + dx / 2, ay + dy / 2)
      const offset = randomness > 0 && d > 0 ? (noise(seed, step, index, made) * 2 - 1) * randomness * 0.25 * d : 0
      nudges.push((-dy / d) * offset, (dx / d) * offset)
      made++
    }
  }
  return { points: Float64Array.from(out), nudges: randomness > 0 ? Float64Array.from(nudges) : null }
}

// Splits long edges on every strand. Returns each strand's nudges for this step (null when it has none).
export function subdivide(strands: Strand[], params: GrowthParams, step: number, warm: Warm | null = null): (Float64Array | null)[] {
  const nudges: (Float64Array | null)[] = strands.map(() => null)
  const total = strands.reduce((sum, s) => sum + s.points.length / 2, 0)
  const budget = Math.floor(params.maxNodes) - total
  if (budget <= 0 || total < 2) return nudges
  const split = params.segmentLength * SPLIT_FACTOR
  // Random splits need to know how many splits each strand really wants, to tell when the budget falls short.
  const countCap = params.randomSplits ? Infinity : budget
  const needs = strands.map((s, i) => s.points.length >= 4 && (!warm || i === warm.strand) ? splitStrand(s, split, countCap, params.randomness, params.seed, step, i, true, warm) : 0)
  const caps = shareBudget(needs, budget)
  strands.forEach((s, i) => {
    if (!caps[i]) return
    const next = params.randomSplits && caps[i] < needs[i]
      ? splitRandom(s, split, caps[i], params.randomness, params.seed, step, i)
      : splitStrand(s, split, caps[i], params.randomness, params.seed, step, i, false, warm)
    if (next) { s.points = next.points; nudges[i] = next.nudges }
  })
  return nudges
}

export const nodeCount = (strands: Strand[]) => strands.reduce((sum, s) => sum + s.points.length / 2, 0)

const FILLED_AFTER_STEPS = 300

export class Grower {
  strands: Strand[]
  step: number
  private params: GrowthParams
  private boundary: Boundary
  private joints: Joint[]
  private repellers: Repellers | null = null
  private repelGrid: Grid | null = null
  private repelKey = ''
  private X = new Float64Array(0); private Y = new Float64Array(0)
  private DX = new Float64Array(0); private DY = new Float64Array(0)
  // The last step that added nodes, or that changed what the lines can do.
  private lastAdded: number

  constructor(strands: Strand[], step: number, params: GrowthParams, boundary: Boundary, joints: Joint[] = [], hold: Hold | null = null) {
    this.strands = strands
    this.step = step
    this.params = params
    this.boundary = boundary
    this.joints = joints
    this.lastAdded = step
    if (hold) { this.frozen = true; this.heldLength = hold.length; this.relaxing = hold.relax }
  }
  // The hold to save with the lines, or null while they grow.
  get hold(): Hold | null { return this.frozen ? { length: this.heldLength, relax: this.relaxing } : null }

  setJoints(joints: Joint[]) { this.joints = joints; this.lastAdded = this.step }

  setParams(params: GrowthParams) { this.params = params; this.lastAdded = this.step }
  setBoundary(boundary: Boundary) { this.boundary = boundary; this.repelKey = ''; this.lastAdded = this.step }
  get nodes() { return nodeCount(this.strands) }
  get settling() { return this.frozen || this.nodes >= Math.floor(this.params.maxNodes) }
  // At maxLength: growing no longer, only relaxing. The length the lines are held at from then on (never less than
  // they had when they froze, so straight lines that start longer than the limit aren't squeezed into buckling).
  frozen = false
  private heldLength = 0
  private relaxing = false // frozen by the relax setting, not by the length limit
  // Below the node limit, lines that have added no nodes for a while have filled the boundary at this segment
  // length. They keep settling, but they won't grow longer unless the segment length gets smaller.
  get filled() { return !this.settling && this.step - this.lastAdded >= FILLED_AFTER_STEPS }
  // At max nodes and given time to relax: done, for growth that has an end, as a jigsaw does.
  // Relax never ends by itself: it runs until it's stopped.
  get settled() {
    const n = this.params.relax ? undefined : this.params.settleSteps
    return n !== undefined && n > 0 && this.settling && this.step - this.lastAdded >= n
  }
  // Count settling from now, so a run started after one that settled gets its full time to settle again.
  restartSettling() { this.lastAdded = this.step }

  // The fixed boundary points, spaced one segment length apart, rebuilt when the spacing or reach changes.
  boundaryPoints(): Repellers {
    const { segmentLength, repelRadius } = this.params
    const spacing = Math.max(segmentLength, this.boundary.length * MAX_REPELLERS_PER_MM)
    const key = `${spacing}|${repelRadius}`
    if (!this.repellers || key !== this.repelKey) {
      this.repellers = this.boundary.repellers(spacing)
      const r = this.repellers
      this.repelGrid = buildGrid(r.x, r.y, r.x.length, repelRadius, 1024)
      this.repelKey = key
    }
    return this.repellers
  }

  // One growth step. Returns false, and doesn't count a step, when there's nothing to grow. warm: grow only there.
  stepOnce(warm: Warm | null = null): boolean {
    const total = this.nodes
    if (total < 2) return false
    const p = this.params
    const endDamping = Math.min(1, Math.max(0, p.endDamping ?? ENDPOINT_DAMPING))
    // Relaxing, or at the length limit, the lines stop growing: no new nodes, and the pull holds the edges at the
    // length they were held at.
    let rest = p.segmentLength
    const limit = p.maxLength !== undefined && p.maxLength > 0 ? p.maxLength : 0
    if (!limit && !p.relax) { this.frozen = false; this.relaxing = false }
    else {
      let length = 0, edges = 0
      for (const t of this.strands) {
        const q = t.points, m = q.length / 2
        for (let i = 1; i < m; i++) length += Math.hypot(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1])
        if (t.closed && m > 2) length += Math.hypot(q[0] - q[(m - 1) * 2], q[1] - q[(m - 1) * 2 + 1])
        edges += t.closed ? m : Math.max(0, m - 1)
      }
      if (p.relax) {
        // Lines already held keep the length they were held at; lines still growing are held at their length now.
        if (!this.relaxing) { if (!this.frozen) this.heldLength = length; this.frozen = true; this.relaxing = true }
      } else {
        // Growing again after relaxing, or with the limit raised past the held length. Back at the limit after a
        // relax, the lines are held where they were before it, not at the longer length they relaxed to, so
        // switching between Relax and Grow doesn't lengthen them a little more each time.
        const before = this.relaxing ? this.heldLength : 0
        if (this.relaxing || (this.frozen && limit > this.heldLength * 1.02)) { this.frozen = false; this.relaxing = false }
        if (!this.frozen && limit && length >= limit && edges) { this.frozen = true; this.heldLength = Math.max(limit, before || length) }
      }
      // The pushing lines stretch each edge a little past its rope every step before the rope pulls it back, so the
      // rope is shortened by however far the lines are over their held length. That holds them near it, not
      // exactly: held exactly, the seams pull straight and their corners wander into spikes.
      if (this.frozen && edges) rest = (this.heldLength / edges) * Math.min(1, this.heldLength / Math.max(length, 1e-9))
    }
    // Held edges act as ropes: they pull when longer than the held length and never push.
    const att = p.attraction, rope = this.frozen
    const nudges = this.frozen ? this.strands.map(() => null) : subdivide(this.strands, p, this.step, warm)
    const strands = this.strands
    const n = nodeCount(strands)
    if (n > total) this.lastAdded = this.step
    if (this.X.length < n) {
      const size = Math.max(n, Math.ceil(this.X.length * 1.5))
      this.X = new Float64Array(size); this.Y = new Float64Array(size)
      this.DX = new Float64Array(size); this.DY = new Float64Array(size)
    }
    const { X, Y, DX, DY } = this
    let g = 0
    for (const s of strands) for (let i = 0; i < s.points.length; i += 2) { X[g] = s.points[i]; Y[g] = s.points[i + 1]; g++ }

    // Tied ends: where each is now, which stay put, and which other ends move with them. Only the first end of a
    // group pushes other nodes away, so a corner where three seams meet pushes as one node, not three.
    const joints = this.joints
    let tied: Uint8Array | null = null, pinned: Uint8Array | null = null, mates: Int32Array | null = null, ghost: Uint8Array | null = null
    let sliding: Uint8Array | null = null
    let edgeScale: Float32Array | null = null
    let jointNodes: number[][] = []
    const jointStarts: number[] = []
    if (joints.length) {
      const starts = jointStarts
      let at = 0
      for (const s of strands) { starts.push(at); at += s.points.length / 2 }
      const nodeOf = (end: number) => {
        const s = end >> 1, m = strands[s] ? strands[s].points.length / 2 : 0
        return m && !strands[s].closed ? starts[s] + ((end & 1) ? m - 1 : 0) : -1
      }
      tied = new Uint8Array(n); pinned = new Uint8Array(n); ghost = new Uint8Array(n); mates = new Int32Array(n).fill(-1)
      jointNodes = joints.map(j => j.ends.map(nodeOf).filter(k => k >= 0))
      joints.forEach((j, q) => {
        const nodes = jointNodes[q]
        // A line pinned to the boundary feels the boundary's push fade in along its first repel radius, so the push
        // doesn't squeeze the line against its own pinned end until it buckles.
        if (j.normal) j.ends.forEach(end => {
          const s = strands[end >> 1], m = s ? s.points.length / 2 : 0
          if (!s || s.closed || m < 2) return
          edgeScale ??= new Float32Array(n).fill(1)
          const first = starts[end >> 1], dir = (end & 1) ? -1 : 1
          let k = (end & 1) ? first + m - 1 : first, run = 0
          edgeScale[k] = 0
          for (let i = 1; i < m; i++) {
            const next = k + dir
            run += Math.hypot(X[next] - X[k], Y[next] - Y[k])
            if (run >= p.repelRadius) break
            edgeScale[next] = Math.min(edgeScale[next], run / p.repelRadius)
            k = next
          }
        })
        nodes.forEach((k, i) => {
          tied![k] = 1
          if (j.fixed) pinned![k] = 1
          else if (j.slide) (sliding ??= new Uint8Array(n))[k] = 1
          if (i > 0) ghost![k] = 1
          mates![k] = nodes[(i + 1) % nodes.length] === k ? -1 : nodes[(i + 1) % nodes.length]
        })
      })
    }

    const target = p.segmentLength, R = p.repelRadius, R2 = R * R
    const rep = p.repulsion, ali = p.alignment, stepSize = p.stepSize
    const edgePush = rep * Math.max(0, p.edgeForce ?? EDGE_FORCE)
    const grid = buildGrid(X, Y, n, R, 64, ghost)
    const rp = this.boundaryPoints(), rg = this.repelGrid!
    const maxMove = R

    let off = 0
    for (const s of strands) {
      const m = s.points.length / 2, closed = s.closed
      for (let i = 0; i < m; i++) {
        const gi = off + i, x = X[gi], y = Y[gi]
        let fx = 0, fy = 0, efx = 0, efy = 0

        // Push away from every node within the repel radius, on any strand, neighbours included.
        {
          const cx = Math.floor((x - grid.x0) * grid.inv), cy = Math.floor((y - grid.y0) * grid.inv)
          for (let yy = Math.max(0, cy - 1); yy <= Math.min(grid.rows - 1, cy + 1); yy++) {
            for (let xx = Math.max(0, cx - 1); xx <= Math.min(grid.cols - 1, cx + 1); xx++) {
              const c = yy * grid.cols + xx
              for (let k = grid.start[c]; k < grid.start[c + 1]; k++) {
                const j = grid.items[k]
                if (j === gi) continue
                const dx = x - X[j], dy = y - Y[j]
                const d2 = dx * dx + dy * dy
                if (d2 >= R2 || d2 === 0) continue
                const d = Math.sqrt(d2)
                const strength = (1 - d / R) * rep
                fx += (dx / d) * strength
                fy += (dy / d) * strength
              }
            }
          }
        }

        // Push away from the fixed boundary points, twice as hard. A node right on one goes straight in.
        {
          const cx = Math.floor((x - rg.x0) * rg.inv), cy = Math.floor((y - rg.y0) * rg.inv)
          for (let yy = Math.max(0, cy - 1); yy <= Math.min(rg.rows - 1, cy + 1); yy++) {
            for (let xx = Math.max(0, cx - 1); xx <= Math.min(rg.cols - 1, cx + 1); xx++) {
              const c = yy * rg.cols + xx
              for (let k = rg.start[c]; k < rg.start[c + 1]; k++) {
                const j = rg.items[k]
                const dx = x - rp.x[j], dy = y - rp.y[j]
                const d = Math.sqrt(dx * dx + dy * dy) || 0.000001
                if (d < 0.0001) { efx += rp.nx[j] * edgePush; efy += rp.ny[j] * edgePush; continue }
                if (d < R) {
                  const strength = (1 - d / R) * edgePush
                  efx += (dx / d) * strength
                  efy += (dy / d) * strength
                }
              }
            }
          }
        }

        // Pull toward the ideal spacing from each neighbour, and toward the middle of the two.
        const prev = i === 0 ? (closed ? m - 1 : 0) : i - 1
        const next = i === m - 1 ? (closed ? 0 : m - 1) : i + 1
        if (prev !== i) {
          const dx = X[off + prev] - x, dy = Y[off + prev] - y
          const d = Math.sqrt(dx * dx + dy * dy) || 0.000001
          const pull = (rope && d < rest ? 0 : (d - rest) * att) / rest
          fx += (dx / d) * pull
          fy += (dy / d) * pull
        }
        if (next !== i) {
          const dx = X[off + next] - x, dy = Y[off + next] - y
          const d = Math.sqrt(dx * dx + dy * dy) || 0.000001
          const pull = (rope && d < rest ? 0 : (d - rest) * att) / rest
          fx += (dx / d) * pull
          fy += (dy / d) * pull
        }
        if (prev !== i && next !== i) {
          const midX = (X[off + prev] + X[off + next]) / 2, midY = (Y[off + prev] + Y[off + next]) / 2
          fx += ((midX - x) * ali) / target
          fy += ((midY - y) * ali) / target
        }
        if (!closed && (i === 0 || i === m - 1) && !(tied && tied[gi])) { fx *= endDamping; fy *= endDamping }
        if (edgeScale) { efx *= edgeScale[gi]; efy *= edgeScale[gi] }

        let mx = (fx + efx) * stepSize, my = (fy + efy) * stepSize
        // A safety limit far above normal moves, so extreme settings can't fling nodes across the sheet.
        const len2 = mx * mx + my * my
        if (len2 > maxMove * maxMove) { const k = maxMove / Math.sqrt(len2); mx *= k; my *= k }
        DX[gi] = mx; DY[gi] = my
      }
      off += m
    }

    // New nodes' sideways nudges join their moves.
    off = 0
    strands.forEach((s, i) => {
      const u = nudges[i]
      if (u) for (let k = 0; k < u.length; k += 2) { DX[off + k / 2] += u[k]; DY[off + k / 2] += u[k + 1] }
      off += s.points.length / 2
    })

    if (warm) {
      let g = 0
      strands.forEach((s, i) => { for (const end = g + s.points.length / 2; g < end; g++) { const k = i === warm.strand ? warmth(warm, X[g], Y[g]) : 0; DX[g] *= k; DY[g] *= k } })
    }

    // Lines closer than the minimum gap push apart: each node moves part of the way out of the overlap. Two nodes of
    // one line count only when the line between them is more than half a turn's worth longer than the gap between
    // them (π/2 times), so a bend as wide as the gap is left alone and anything tighter, down to a needle, is pushed
    // open. Two nodes within a gap's length of the same joint are left alone, since the lines meet there.
    const gap = Math.max(0, p.minGap ?? 0)
    if (gap > 0) {
      const lineOf = new Int32Array(n), indexOf = new Int32Array(n), sizeOf = new Int32Array(n)
      const along = new Float64Array(n), lineLength = new Float64Array(strands.length)
      // 1 + the joints a node is within a gap's length of, along its line: a node on a short seam can be near both of
      // its ends, and must be left alone against the lines at either.
      const nearJoint = new Int32Array(n), nearOther = new Int32Array(n)
      let at = 0
      strands.forEach((s, si) => {
        const m = s.points.length / 2
        let run = 0
        for (let i = 0; i < m; i++) {
          if (i > 0) run += Math.hypot(X[at + i] - X[at + i - 1], Y[at + i] - Y[at + i - 1])
          lineOf[at + i] = si; indexOf[at + i] = i; sizeOf[at + i] = m; along[at + i] = run
        }
        lineLength[si] = s.closed && m > 1 ? run + Math.hypot(X[at] - X[at + m - 1], Y[at] - Y[at + m - 1]) : Infinity
        at += m
      })
      const skip = Math.ceil((1.5 * gap) / Math.max(target, 1e-9)) + 1
      jointNodes.forEach((nodes, q) => {
        for (const k of nodes) {
          const m = sizeOf[k], start = k - indexOf[k], fromEnd = indexOf[k] === m - 1
          for (let d = 0; d <= skip && d < m; d++) {
            const at = fromEnd ? start + m - 1 - d : start + d
            if (!nearJoint[at] || nearJoint[at] === q + 1) nearJoint[at] = q + 1
            else nearOther[at] = q + 1
          }
        }
      })
      const G2 = gap * gap
      for (let gi = 0; gi < n; gi++) {
        if (pinned && pinned[gi]) continue
        const x = X[gi], y = Y[gi]
        const cx = Math.floor((x - grid.x0) * grid.inv), cy = Math.floor((y - grid.y0) * grid.inv)
        let px = 0, py = 0
        for (let yy = Math.max(0, cy - 1); yy <= Math.min(grid.rows - 1, cy + 1); yy++) {
          for (let xx = Math.max(0, cx - 1); xx <= Math.min(grid.cols - 1, cx + 1); xx++) {
            const c = yy * grid.cols + xx
            for (let k = grid.start[c]; k < grid.start[c + 1]; k++) {
              const j = grid.items[k]
              // Lines meeting at the same joint are meant to touch there.
              if (j === gi) continue
              const a1 = nearJoint[gi], a2 = nearOther[gi], b1 = nearJoint[j], b2 = nearOther[j]
              if (a1 && (a1 === b1 || a1 === b2 || (a2 && (a2 === b1 || a2 === b2)))) continue
              const dx = x - X[j], dy = y - Y[j], d2 = dx * dx + dy * dy
              if (d2 >= G2 || d2 === 0) continue
              const d = Math.sqrt(d2)
              if (lineOf[j] === lineOf[gi]) {
                const run = Math.abs(along[j] - along[gi])
                if (Math.min(run, lineLength[lineOf[gi]] - run) <= BEND * d) continue
              }
              const push = (gap - d) * 0.5 * GAP_PUSH
              px += (dx / d) * push; py += (dy / d) * push
            }
          }
        }
        DX[gi] += px; DY[gi] += py
      }
    }

    // Each line's node next to a joint is steered toward its direction from the joint.
    const steer = Math.min(1, Math.max(0, p.jointSteer ?? JOINT_STEER))
    if (steer > 0) joints.forEach((j, q) => {
      const nodes = jointNodes[q]
      if (!nodes.length) return
      const cx = X[nodes[0]], cy = Y[nodes[0]]
      // Each arm: the line's nodes within ARM_REACH repel radii of the joint, measured along the line.
      const arms: { nodes: number[]; along: number[]; angle: number }[] = []
      const reach = R * ARM_REACH
      j.ends.forEach(end => {
        const s = strands[end >> 1]
        const m = s ? s.points.length / 2 : 0
        if (!s || s.closed || m < 3) return
        const first = jointStarts[end >> 1], dir = (end & 1) ? -1 : 1
        let k = (end & 1) ? first + m - 1 : first
        const nodes: number[] = [], along: number[] = []
        let run = 0
        for (let i = 1; i < m - 1; i++) {
          const next = k + dir
          run += Math.hypot(X[next] - X[k], Y[next] - Y[k])
          if (i > 1 && run > reach) break
          nodes.push(next); along.push(run)
          k = next
        }
        const dx = X[nodes[0]] - cx, dy = Y[nodes[0]] - cy
        if (nodes.length && dx * dx + dy * dy > 1e-24) arms.push({ nodes, along, angle: Math.atan2(dy, dx) })
      })
      if (!arms.length || (!j.normal && arms.length < 2)) return
      const TAU = Math.PI * 2
      const wrap = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU)
      let directions: number[]
      const normal = j.slide && !this.boundary.empty ? this.boundary.inward(cx, cy) : j.normal
      if (normal) {
        // Into the shape, spread across the half-turn either side of the normal, in the arms' order across it.
        const face = Math.atan2(normal[1], normal[0])
        arms.sort((a, b) => wrap(a.angle - face) - wrap(b.angle - face))
        directions = arms.map((_, i) => face - Math.PI / 2 + ((i + 1) * Math.PI) / (arms.length + 1))
      } else {
        // Evenly round the joint, turned to sit as close as possible to where the arms are now.
        arms.sort((a, b) => a.angle - b.angle)
        const gap = TAU / arms.length
        let sx = 0, sy = 0
        arms.forEach((arm, i) => { sx += Math.cos(arm.angle - i * gap); sy += Math.sin(arm.angle - i * gap) })
        const turn = Math.atan2(sy, sx)
        directions = arms.map((_, i) => turn + i * gap)
      }
      // Each node of an arm eases toward the straight line out from the joint, at its distance along the line: the
      // node next to the joint most, fading to nothing at the arm's reach.
      arms.forEach((arm, i) => {
        const ux = Math.cos(directions[i]), uy = Math.sin(directions[i])
        arm.nodes.forEach((k, n) => {
          const weight = steer * (n === 0 ? 1 : Math.max(0, 1 - arm.along[n] / Math.max(reach, 1e-9)))
          DX[k] += (cx + ux * arm.along[n] - X[k]) * weight
          DY[k] += (cy + uy * arm.along[n] - Y[k]) * weight
        })
      })
    })

    // A fixed group stays put; a free one moves by the mean of its ends' moves, so its ends stay together.
    joints.forEach((j, q) => {
      const nodes = jointNodes[q]
      if (!nodes.length) return
      let mx = 0, my = 0
      if (!j.fixed) { for (const k of nodes) { mx += DX[k]; my += DY[k] } mx /= nodes.length; my /= nodes.length }
      for (const k of nodes) { DX[k] = mx; DY[k] = my }
    })

    // Move every node at once, then bring any that left the shape back to its nearest edge. Fixed ends stay
    // exactly where they are, even on the edge, and sliding ends go back onto the edge wherever they moved.
    const b = this.boundary
    for (let k = 0; k < n; k++) {
      if (pinned && pinned[k]) { DX[k] = X[k]; DY[k] = Y[k]; continue }
      let x = X[k] + DX[k], y = Y[k] + DY[k]
      if (!b.empty && ((sliding && sliding[k]) || !b.contains(x, y))) [x, y] = b.closest(x, y)
      DX[k] = x; DY[k] = y // from here on, the new positions
    }
    // Held lines: pull each edge longer than the held length back to it, both ends meeting halfway (a pinned end
    // stays), a few passes, then move each joint's ends to their mean again. Positions, not forces, so it holds
    // however hard the lines push.
    if (this.frozen) {
      for (let pass = 0; pass < ROPE_PASSES; pass++) {
        let at = 0
        for (const s of strands) {
          const m = s.points.length / 2, edges = s.closed ? m : m - 1
          for (let i = 0; i < edges; i++) {
            const a = at + i, c = at + ((i + 1) % m)
            const dx = DX[c] - DX[a], dy = DY[c] - DY[a]
            const d = Math.sqrt(dx * dx + dy * dy)
            if (d <= rest) continue
            const fa = pinned && pinned[a] ? 0 : 1, fc = pinned && pinned[c] ? 0 : 1
            if (!fa && !fc) continue
            const k = (d - rest) / d / (fa + fc)
            DX[a] += dx * k * fa; DY[a] += dy * k * fa
            DX[c] -= dx * k * fc; DY[c] -= dy * k * fc
          }
          at += m
        }
        joints.forEach((j, q) => {
          const nodes = jointNodes[q]
          if (!nodes.length || j.fixed || (nodes.length < 2 && !j.slide)) return
          let mx = 0, my = 0
          for (const k of nodes) { mx += DX[k]; my += DY[k] }
          mx /= nodes.length; my /= nodes.length
          if (j.slide && !b.empty) [mx, my] = b.closest(mx, my)
          for (const k of nodes) { DX[k] = mx; DY[k] = my }
        })
      }
      // Pulling a line short can take its nodes out across a bay or a hole.
      if (!b.convex && !b.empty) for (let k = 0; k < n; k++) if (!(pinned && pinned[k]) && !b.contains(DX[k], DY[k])) [DX[k], DY[k]] = b.closest(DX[k], DY[k])
    }
    // A sliding joint goes no farther along the edge from its home than the slide limit.
    const reachLimit = p.slideLimit
    if (reachLimit !== undefined && reachLimit >= 0 && sliding && !b.empty) joints.forEach((j, q) => {
      const nodes = jointNodes[q]
      if (!j.slide || j.fixed || !j.home || !nodes.length) return
      const home = b.along(j.home[0], j.home[1]), now = b.along(DX[nodes[0]], DY[nodes[0]])
      if (home.ring !== now.ring) return
      const L = b.ringLength[home.ring]
      let shift = ((now.at - home.at) % L + L) % L
      if (shift > L / 2) shift -= L
      if (Math.abs(shift) <= reachLimit) return
      const [x, y] = b.pointAt(home.ring, home.at + Math.sign(shift) * reachLimit)
      for (const k of nodes) { DX[k] = x; DY[k] = y }
    })
    const uncross = (beside: number[] | null) => untangle(strands, X, Y, DX, DY, n, target * SPLIT_FACTOR, mates, beside)
    this.held = uncross(null).length
    // Holding a node back for one can bring about the other, so each is checked again beside the nodes the other held.
    let back = keepInside(strands, X, Y, DX, DY, n, b, target * OUTSIDE, mates, null)
    while (back.length && (back = uncross(back)).length) back = keepInside(strands, X, Y, DX, DY, n, b, target * OUTSIDE, mates, back)
    let moved = 0
    for (let k = 0; k < n; k++) { const mx = DX[k] - X[k], my = DY[k] - Y[k]; moved += mx * mx + my * my }
    this.motion = n ? Math.sqrt(moved / n) / Math.max(target, 1e-9) : 0
    g = 0
    for (const s of strands) {
      const pts = s.points
      for (let i = 0; i < pts.length; i += 2) { pts[i] = DX[g]; pts[i + 1] = DY[g]; g++ }
    }
    this.step++
    return true
  }

  // Nodes held back on the last step so lines wouldn't cross.
  held = 0
  // How far nodes moved on the last step: the root mean square of their moves, in segment lengths.
  motion = 0
}

// Edges binned into square cells: each edge goes in every cell its bounding box touches, so a few long edges
// don't make the cells large for everyone. The cell size grows when needed so there are never many more cells
// than edges.
type EdgeGrid = { x0: number; y0: number; inv: number; cols: number; rows: number; start: Int32Array; items: Int32Array }
function buildEdgeGrid(NX: Float64Array, NY: Float64Array, edges: number[], next: Int32Array, size: number): EdgeGrid {
  const e = edges.length
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < e; i++) {
    const a = edges[i], b = next[a]
    x0 = Math.min(x0, NX[a], NX[b]); x1 = Math.max(x1, NX[a], NX[b]); y0 = Math.min(y0, NY[a], NY[b]); y1 = Math.max(y1, NY[a], NY[b])
  }
  if (!(e > 0)) { x0 = y0 = 0; x1 = y1 = 1 }
  const w = Math.max(x1 - x0, 1e-9), h = Math.max(y1 - y0, 1e-9)
  const limit = Math.max(64, 4 * e)
  let cell = Math.max(size, 1e-9)
  if ((w / cell + 1) * (h / cell + 1) > limit) cell = Math.max(cell, Math.sqrt((w * h) / limit), (w + h) / limit)
  const cols = Math.floor(w / cell) + 1, rows = Math.floor(h / cell) + 1, inv = 1 / cell
  const span = (i: number) => {
    const a = edges[i], b = next[a]
    return [Math.floor((Math.min(NX[a], NX[b]) - x0) * inv), Math.floor((Math.min(NY[a], NY[b]) - y0) * inv),
      Math.floor((Math.max(NX[a], NX[b]) - x0) * inv), Math.floor((Math.max(NY[a], NY[b]) - y0) * inv)]
  }
  const start = new Int32Array(cols * rows + 1)
  for (let i = 0; i < e; i++) { const [c0, r0, c1, r1] = span(i); for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) start[r * cols + c + 1]++ }
  for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c]
  const fill = start.slice(0, cols * rows), items = new Int32Array(start[cols * rows])
  for (let i = 0; i < e; i++) { const [c0, r0, c1, r1] = span(i); for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) items[fill[r * cols + c]++] = i }
  return { x0, y0, inv, cols, rows, start, items }
}

// Whether segments a0–a1 and b0–b1 cross at a point inside both. Touching or overlapping doesn't count.
export function crossed(ax0: number, ay0: number, ax1: number, ay1: number, bx0: number, by0: number, bx1: number, by1: number): boolean {
  const orient = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px)
  return orient(ax0, ay0, ax1, ay1, bx0, by0) * orient(ax0, ay0, ax1, ay1, bx1, by1) < 0
    && orient(bx0, by0, bx1, by1, ax0, ay0) * orient(bx0, by0, bx1, by1, ax1, ay1) < 0
}

// Keeps the lines between nodes inside the shape, as the nodes are. Two nodes can sit either side of a hole's corner, or of
// a whole hole in a thin shape, with the line between them across it (before 1.10.0). Any node whose move would take a
// line further out stays where it was, with the ends tied to it, until no line strays more than `far`. A line that starts well
// outside, as drawn or imported ones can, moves freely. beside: checks only the edges next to these nodes. Returns the nodes held.
function keepInside(strands: Strand[], X: Float64Array, Y: Float64Array, NX: Float64Array, NY: Float64Array, n: number, b: Boundary, far: number, mates: Int32Array | null, beside: number[] | null): number[] {
  const held: number[] = []
  if (b.convex || b.empty) return held
  // The node after and before each along its line, or -1 at an open end.
  const next = new Int32Array(n).fill(-1), prev = new Int32Array(n).fill(-1)
  let off = 0
  for (const s of strands) {
    const m = s.points.length / 2
    for (let i = 0; i < m; i++) { const to = i < m - 1 ? off + i + 1 : s.closed && m > 2 ? off : -1; next[off + i] = to; if (to >= 0) prev[to] = off + i }
    off += m
  }
  const hold = (node: number) => {
    if (NX[node] === X[node] && NY[node] === Y[node]) return
    NX[node] = X[node]; NY[node] = Y[node]
    held.push(node)
  }
  const check = (a: number) => {
    const c = a < 0 ? -1 : next[a]
    if (c < 0) return
    const now = b.strays(NX[a], NY[a], NX[c], NY[c])
    if (now <= far) return
    const before = b.strays(X[a], Y[a], X[c], Y[c])
    if (now <= before || before > far * 10) return
    for (const node of [a, c]) { hold(node); if (mates) for (let k = mates[node]; k >= 0 && k !== node; k = mates[k]) hold(k) }
  }
  if (beside) for (const node of beside) { check(prev[node]); check(node) }
  else for (let a = 0; a < n; a++) check(a)
  // Holding a node changes the edges either side of it. The list grows as more are held.
  for (let i = 0; i < held.length; i++) { check(prev[held[i]]); check(held[i]) }
  return held
}

// Keeps lines from crossing. Repulsion keeps lines apart, but a fast fold or a dense, stiff packing can carry
// one edge across another between steps, which the Illustrator panel allowed. Any node whose move would make
// two edges cross stays where it was, and the check repeats until no new crossing is left. Moves that cross
// nothing are untouched, so ordinary growth is exactly the panel's. After the first pass only edges next to a
// node just held back can have changed, so only those are checked again. beside: checks only the edges next to these
// nodes from the start. Returns the nodes held back. Tied ends are held back together: mates links each to the next end
// of its group, or is -1.
function untangle(strands: Strand[], X: Float64Array, Y: Float64Array, NX: Float64Array, NY: Float64Array, n: number, size: number, mates: Int32Array | null, beside: number[] | null): number[] {
  // next[k]: the node after k along its line, or -1 at an open end; edgeOf, prevOf: the edges that start and end at k.
  const next = new Int32Array(n)
  let off = 0
  for (const s of strands) {
    const m = s.points.length / 2
    for (let i = 0; i < m; i++) next[off + i] = i < m - 1 ? off + i + 1 : s.closed && m > 2 ? off : -1
    off += m
  }
  const edges: number[] = [], edgeOf = new Int32Array(n).fill(-1), prevOf = new Int32Array(n).fill(-1)
  for (let k = 0; k < n; k++) if (next[k] >= 0) { edgeOf[k] = edges.length; prevOf[next[k]] = edges.length; edges.push(k) }
  const e = edges.length
  const stamp = new Int32Array(n), seen = new Int32Array(e)
  let query = 0
  const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  const held: number[] = []
  const nextTo = (nodes: number[]) => {
    const touched = new Set<number>()
    for (const node of nodes) { if (edgeOf[node] >= 0) touched.add(edgeOf[node]); if (prevOf[node] >= 0) touched.add(prevOf[node]) }
    return [...touched]
  }
  let check = beside && nextTo(beside) // edges to check; null means all of them
  for (let pass = 1; pass <= 64; pass++) {
    const grid = buildEdgeGrid(NX, NY, edges, next, size)
    const back: number[] = []
    const count = check ? check.length : e
    for (let q = 0; q < count; q++) {
      const i = check ? check[q] : q
      const a0 = edges[i], a1 = next[a0]
      const ax0 = NX[a0], ay0 = NY[a0], ax1 = NX[a1], ay1 = NY[a1]
      const c0 = Math.floor((Math.min(ax0, ax1) - grid.x0) * grid.inv), r0 = Math.floor((Math.min(ay0, ay1) - grid.y0) * grid.inv)
      const c1 = Math.floor((Math.max(ax0, ax1) - grid.x0) * grid.inv), r1 = Math.floor((Math.max(ay0, ay1) - grid.y0) * grid.inv)
      const visit = ++query
      for (let yy = r0; yy <= r1; yy++) {
        for (let xx = c0; xx <= c1; xx++) {
          const cell = yy * grid.cols + xx
          for (let k = grid.start[cell]; k < grid.start[cell + 1]; k++) {
            const j = grid.items[k]
            // The first pass sees each pair once; later passes check their edges against all others.
            if ((check ? j === i : j <= i) || seen[j] === visit) continue
            seen[j] = visit
            const b0 = edges[j], b1 = next[b0]
            if (b0 === a1 || b1 === a0 || b0 === a0 || b1 === a1) continue
            const bx0 = NX[b0], by0 = NY[b0], bx1 = NX[b1], by1 = NY[b1]
            const d1 = orient(ax0, ay0, ax1, ay1, bx0, by0), d2 = orient(ax0, ay0, ax1, ay1, bx1, by1)
            if (!(d1 * d2 < 0)) continue
            const d3 = orient(bx0, by0, bx1, by1, ax0, ay0), d4 = orient(bx0, by0, bx1, by1, ax1, ay1)
            if (!(d3 * d4 < 0)) continue
            // Two edges that already crossed before the move, as lines drawn or imported across each other can,
            // move freely: holding them back would freeze them there for good.
            if (crossed(X[a0], Y[a0], X[a1], Y[a1], X[b0], Y[b0], X[b1], Y[b1])) continue
            // A new crossing. Hold back whichever of its four nodes moved; one that was already there is left alone.
            for (const node of [a0, a1, b0, b1]) {
              if (stamp[node] === pass || (NX[node] === X[node] && NY[node] === Y[node])) continue
              stamp[node] = pass
              back.push(node)
              if (mates) for (let k = mates[node]; k >= 0 && k !== node; k = mates[k]) if (stamp[k] !== pass) { stamp[k] = pass; back.push(k) }
            }
          }
        }
      }
    }
    if (!back.length) break
    for (const node of back) { NX[node] = X[node]; NY[node] = Y[node]; held.push(node) }
    check = nextTo(back)
  }
  return held
}
