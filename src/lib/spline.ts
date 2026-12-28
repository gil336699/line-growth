// One smooth curve through all of a line's nodes, for CAD: a cubic B-spline whose direction and curvature both run on
// without a step at every node. The SVG's curve (smooth.ts) keeps only its direction there, and as a spline would take
// twice the control points.
export type Curve = { controls: Float64Array; knots: number[] } // x0, y0, x1, y1, …; four more knots than control points

// The curve through the nodes, as a function giving the part from node start to node end (past n on a closed line, back
// round to its first nodes) as a spline of its own that begins and ends exactly on those nodes.
//
// Knots are spaced by the square root of the distance between nodes (centripetal). Evenly spaced ones overshoot where a
// segment is much shorter than its neighbours. At Maze, some seams end with one: in 8 of 32 puzzles a seam went out past
// the frame there, by up to 0.06 mm, which CAD reads as a sliver of an extra piece. With these, none did.
//
// d[i], the control point for node i, is the curve's blossom at the knots i-1, i and i+1; the nodes give one equation for
// each, tying it to the control points either side. An open line's ends are free, with no curvature.
export function splineThrough(p: ArrayLike<number>, closed: boolean): (start: number, end: number) => Curve {
  const n = p.length / 2
  // A closed line is solved unrolled, with its first nodes again after its last and its last before its first. A node's
  // pull fades about fourfold with each node along, so 48 nodes of overlap leave nothing of the loose ends.
  const pad = closed ? 48 : 0, count = n + 2 * pad, last = count - 1
  const node = (i: number, k: number) => p[((((i - pad) % n) + n) % n) * 2 + k]
  // Knots as whole numbers, about 1,000 to a segment, so a file holds them exactly.
  const lengths = Array.from({ length: last }, (_, i) => Math.hypot(node(i + 1, 0) - node(i, 0), node(i + 1, 1) - node(i, 1)))
  const mean = lengths.reduce((a, b) => a + b, 0) / last || 1
  const step = lengths.map(l => Math.max(1, Math.round(Math.sqrt(l / mean) * 1000)))
  const h = (i: number) => (i < 0 || i >= last ? 0 : step[i])
  const t = new Float64Array(count)
  for (let i = 0; i < last; i++) t[i + 1] = t[i] + step[i]
  const at = (i: number) => t[Math.max(0, Math.min(last, i))]

  // The equations a d[i-1] + b d[i] + c d[i+1] = r node(i), solved from the first to the last and back.
  const d = new Float64Array(count * 2), up = new Float64Array(count)
  for (let i = 0; i <= last; i++) {
    const before = h(i - 1), after = h(i)
    let a = 0, b = 0, c = 0, r = 1
    if (i === 0) { b = 2 * after + h(1); c = -after; r = after + h(1) }
    else if (i === last) { a = -before; b = 2 * before + h(i - 2); r = before + h(i - 2) }
    else {
      a = after ** 2 / ((h(i - 2) + before + after) * (before + after))
      c = before ** 2 / ((before + after + h(i + 1)) * (before + after))
      b = 1 - a - c
    }
    const w = 1 / (b - (i ? a * up[i - 1] : 0))
    up[i] = c * w
    for (const k of [0, 1]) d[i * 2 + k] = (r * node(i, k) - (i ? a * d[(i - 1) * 2 + k] : 0)) * w
  }
  for (let i = last - 1; i >= 0; i--) for (const k of [0, 1]) d[i * 2 + k] -= up[i] * d[(i + 1) * 2 + k]

  return (start, end) => {
    const s = start + pad, e = end + pad, m = end - start
    const controls = new Float64Array((m + 3) * 2), knots = [0, 0, 0]
    for (let i = s; i <= e; i++) knots.push(t[i] - t[s])
    const long = t[e] - t[s]
    knots.push(long, long, long)
    // Its first and last knots are fourfold, which puts its ends on nodes and moves the control point beside each.
    const first = (at(s) - at(s - 1)) / (at(s + 2) - at(s - 1)), final = (at(e) - at(e - 2)) / (at(e + 1) - at(e - 2))
    for (const k of [0, 1]) {
      const control = (i: number) => d[i * 2 + k]
      controls[k] = node(s, k)
      controls[2 + k] = control(s) + first * (control(s + 1) - control(s))
      for (let i = 1; i < m; i++) controls[(i + 1) * 2 + k] = control(s + i)
      controls[(m + 1) * 2 + k] = control(e - 1) + final * (control(e) - control(e - 1))
      controls[(m + 2) * 2 + k] = node(e, k)
    }
    return { controls, knots }
  }
}
