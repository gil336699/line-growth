import { describe, expect, it } from 'vitest'
import { splineThrough, type Curve } from './spline'
import { bSpline } from './spline.test-helper'

// Uneven, turning nodes, as growth leaves them, with one segment much shorter than the rest.
const nodes = (n: number) => Float64Array.from({ length: n * 2 }, (_, i) => {
  const k = i >> 1, r = 40 + 6 * Math.sin(k * 2.3), a = (k === 1 ? 0.2 : k + 0.3 * Math.sin(k * 5)) * ((2 * Math.PI) / n)
  return i % 2 ? r * Math.sin(a) : r * Math.cos(a)
})
const read = ({ controls, knots }: Curve) => bSpline(knots, Array.from({ length: controls.length / 2 }, (_, i) => [controls[i * 2], controls[i * 2 + 1]]))
const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])

describe('the spline through a line’s nodes', () => {
  it('passes through every node, open or closed, however few', () => {
    for (const n of [3, 4, 5, 40, 500]) for (const closed of [true, false]) {
      const p = nodes(n), m = closed ? n : n - 1, whole = splineThrough(p, closed)(0, m), at = read(whole)
      expect(whole.knots).toHaveLength(whole.controls.length / 2 + 4)
      for (let i = 0; i <= m; i++) expect(apart(at(whole.knots[i + 3]), [p[(i % n) * 2], p[(i % n) * 2 + 1]])).toBeLessThan(1e-9)
    }
  })

  it('keeps its direction and curvature through every node, and round a closed line’s start', () => {
    const n = 40, whole = splineThrough(nodes(n), true)(0, n), at = read(whole), node = (i: number) => whole.knots[i + 3]
    // First and second derivatives on one side of a node, from four points of the curve; exact for a cubic, but for
    // rounding. Knots are about 1,000 to a segment.
    const side = (u: number, h: number) => {
      const [a, b, c, d] = [0, 1, 2, 3].map(i => at(u + i * h))
      return [0, 1].flatMap(k => [((-11 * a[k] + 18 * b[k] - 9 * c[k] + 2 * d[k]) / (6 * h)) * 1e3, ((2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) / (h * h)) * 1e6])
    }
    for (let i = 0; i < n; i++) {
      const before = side(node(i || n), -20), after = side(node(i), 20)
      before.forEach((v, k) => expect(Math.abs(v - after[k])).toBeLessThan(1e-4))
    }
  })

  it('is the same curve whether written whole or in pieces', () => {
    const n = 41, part = splineThrough(nodes(n), true), all = part(0, n), whole = read(all)
    for (const [start, end] of [[0, 14], [14, 28], [28, 41], [5, 6]]) {
      const piece = part(start, end), at = read(piece), long = piece.knots[piece.knots.length - 1]
      for (let i = 0; i <= 64; i++) expect(apart(at((long * i) / 64), whole(all.knots[start + 3] + (long * i) / 64))).toBeLessThan(1e-9)
    }
  })

  it('draws a line whose nodes share a place, with no gaps in its numbers', () => {
    const { controls, knots } = splineThrough([5, 5, 5, 5, 5, 5, 8, 5, 8, 5], false)(0, 4)
    expect([...controls, ...knots].every(Number.isFinite)).toBe(true)
    expect(knots.every((t, i) => !i || t >= knots[i - 1])).toBe(true)
    expect(splineThrough([5, 5, 5, 5, 5, 5], true)(0, 3).controls.every(Number.isFinite)).toBe(true)
  })
})
