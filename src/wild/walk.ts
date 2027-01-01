// Walk the line, an experiment: a finger follows a grown line, and the line grows only where the finger has been. This
// is the walker: which line it's on, how far along, and how it follows a finger. Loaded only when a walk starts.
import { warmth, type Strand, type Warm } from '../growth/engine'

export const STEPS_PER_REACH = 14 // growth steps for every repel radius walked, so it's distance that grows the line, not time
export const WARM_REACH = 2.6 // how far round the walker the line is awake, in repel radii
export const LEFT_BEHIND = 1.5 // a finger this far off, in repel radii, has left the walker behind the folds
const LOOK_AHEAD = 1.5 // how far along the line, in repel radii, it looks for a place nearer the finger

export type Place = { strand: number; edge: number; t: number; x: number; y: number; tx: number; ty: number } // tx, ty: the line's direction there

const count = (s: Strand) => { const n = s.points.length / 2; return s.closed && n > 2 ? n : n - 1 }

function onEdge(strands: Strand[], strand: number, edge: number, t: number): Place {
  const p = strands[strand].points, j = (edge + 1) % (p.length / 2)
  const ax = p[edge * 2], ay = p[edge * 2 + 1], dx = p[j * 2] - ax, dy = p[j * 2 + 1] - ay, d = Math.hypot(dx, dy) || 1
  return { strand, edge, t, x: ax + dx * t, y: ay + dy * t, tx: dx / d, ty: dy / d }
}

// The nearest place on any line; with like, only where the line runs about the same way: the next fold over runs back.
export function nearest(strands: Strand[], x: number, y: number, like?: Place): Place | null {
  let best = Infinity, at: Place | null = null
  strands.forEach((s, k) => {
    if (like && k !== like.strand) return
    for (let e = 0; e < count(s); e++) {
      const a = onEdge(strands, k, e, 0), p = s.points, j = (e + 1) % (p.length / 2)
      const len = Math.hypot(p[j * 2] - a.x, p[j * 2 + 1] - a.y)
      const t = len > 0 ? Math.max(0, Math.min(1, ((x - a.x) * a.tx + (y - a.y) * a.ty) / len)) : 0
      const d = Math.hypot(a.x + a.tx * len * t - x, a.y + a.ty * len * t - y)
      if (d < best && !(like && a.tx * like.tx + a.ty * like.ty < 0.2)) { best = d; at = onEdge(strands, k, e, t) }
    }
  })
  return at
}

// The place `by` mm further along the line (back, when negative). A closed line goes round; an open one stops at its ends.
export function along(strands: Strand[], from: Place, by: number): Place {
  const s = strands[from.strand], edges = count(s), p = s.points, n = p.length / 2
  let edge = from.edge, left = Math.abs(by), t = from.t
  const way = by < 0 ? -1 : 1
  for (let guard = 0; guard < edges * 2 + 2; guard++) {
    const j = (edge + 1) % n, len = Math.hypot(p[j * 2] - p[edge * 2], p[j * 2 + 1] - p[edge * 2 + 1])
    const room = (way > 0 ? 1 - t : t) * len
    if (left <= room) return onEdge(strands, from.strand, edge, len > 0 ? t + (way * left) / len : t)
    left -= room
    const next = edge + way
    if (!s.closed && (next < 0 || next >= edges)) return onEdge(strands, from.strand, edge, way > 0 ? 1 : 0)
    edge = (next + edges) % edges
    t = way > 0 ? 0 : 1
  }
  return onEdge(strands, from.strand, edge, t)
}

// Follows the finger: along the line, never across it, to where the line comes nearest. Returns the place and how far it walked.
export function follow(strands: Strand[], from: Place, x: number, y: number, reach: number): { place: Place; walked: number } {
  const step = reach / 8, off = (q: Place) => Math.hypot(q.x - x, q.y - y)
  let place = from, walked = 0
  for (let guard = 0; guard < 12; guard++) {
    let best = off(place), to: Place | null = null, by = 0
    for (const way of [1, -1]) {
      let q = place
      for (let d = step; d <= reach * LOOK_AHEAD; d += step) {
        q = along(strands, q, way * step)
        if (off(q) < best - 1e-9) { best = off(q); to = q; by = d }
      }
    }
    if (!to) break
    place = to; walked += by
  }
  return { place, walked }
}

export const warmAt = (q: Place, reach: number): Warm => ({ strand: q.strand, x: q.x, y: q.y, radius: reach * WARM_REACH })

// The walker on the sheet: a soft glow over the part that's awake, a bead on the line, and a thread to a finger that's ahead.
export function drawWalker(ctx: CanvasRenderingContext2D, q: Place, reach: number, px: number, held: boolean, finger: { x: number; y: number } | null = null) {
  const w = warmAt(q, reach)
  const glow = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, w.radius)
  for (const at of [0, 0.25, 0.5, 0.75, 1]) glow.addColorStop(at, `rgba(0, 122, 255, ${((held ? 0.2 : 0.11) * warmth(w, q.x + at * w.radius, q.y)).toFixed(3)})`)
  ctx.fillStyle = glow
  ctx.beginPath(); ctx.arc(q.x, q.y, w.radius, 0, Math.PI * 2); ctx.fill()
  if (finger && Math.hypot(finger.x - q.x, finger.y - q.y) > 14 * px) {
    ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(finger.x, finger.y)
    ctx.strokeStyle = 'rgba(0, 122, 255, .45)'; ctx.lineWidth = 1.5 * px; ctx.stroke()
  }
  ctx.beginPath(); ctx.arc(q.x, q.y, 7 * px, 0, Math.PI * 2)
  ctx.fillStyle = '#007aff'; ctx.fill()
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * px; ctx.stroke()
}

export type Tread = { warm: Warm; steps: number }

// One walk. It keeps its place on lines that grow under it, and turns the distance walked into growth steps.
export class Walker {
  place: Place
  held = false
  private finger: { x: number; y: number } | null = null
  walked = 0 // mm
  private owed = 0
  private seen: Strand[]
  private send: (tread: Tread) => void
  private reach: number

  constructor(strands: Strand[], reach: number, send: (tread: Tread) => void) {
    this.seen = strands
    this.send = send
    this.reach = reach
    this.place = onEdge(strands, strands.findIndex(s => s.points.length >= 4), 0, 0)
  }
  // The repel radius, which sets how far the walker warms the line, can change during a walk.
  setReach(reach: number) { this.reach = reach }

  // The lines moved: find the same place on them again. False when there's no line left to walk.
  settle(strands: Strand[]): boolean {
    if (strands === this.seen) return true
    this.seen = strands
    const at = strands[this.place.strand] ? nearest(strands, this.place.x, this.place.y, this.place) : null
    const found = at ?? nearest(strands, this.place.x, this.place.y)
    if (found) this.place = found
    return found !== null
  }
  // A finger lands: the walker goes to the line nearest it. Only walking grows the line, so this doesn't.
  press(x: number, y: number) { this.place = nearest(this.seen, x, y) ?? this.place; this.held = true; this.finger = { x, y } }
  lift() { this.held = false; this.finger = null }
  move(x: number, y: number) {
    this.finger = { x, y }
    const r = follow(this.seen, this.place, x, y, this.reach)
    this.go(r.place, r.walked)
    // New folds can leave the walker far behind a finger that's on the line further on. It then starts again under the
    // finger, as it would if the finger had lifted and landed there. That isn't walking, so it grows nothing.
    if (Math.hypot(this.place.x - x, this.place.y - y) < this.reach * LEFT_BEHIND) return
    const ahead = nearest(this.seen, x, y)
    if (ahead && Math.hypot(ahead.x - x, ahead.y - y) < this.reach / 2) this.place = ahead
  }
  // By keyboard: a little further along, or back.
  nudge(way: 1 | -1) {
    const by = this.reach / 6, to = along(this.seen, this.place, by * way)
    this.go(to, Math.hypot(to.x - this.place.x, to.y - this.place.y) > 1e-6 ? by : 0)
  }
  private go(place: Place, walked: number) {
    this.place = place
    this.walked += walked
    this.owed += (walked / this.reach) * STEPS_PER_REACH
    const steps = Math.floor(this.owed)
    if (!steps) return
    this.owed -= steps
    this.send({ warm: warmAt(place, this.reach), steps })
  }
  draw(ctx: CanvasRenderingContext2D, scale: number, ox: number, oy: number, dpr: number) {
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr)
    drawWalker(ctx, this.place, this.reach, 1 / scale, this.held, this.finger)
  }
}
