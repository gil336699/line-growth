import { describe, expect, it } from 'vitest'
import type { Joint, Strand } from '../growth/engine'
import { flat, resample, type Vec } from '../growth/geometry'
import { measureForBoard, measureJigsaw, tooThin } from './jigsawMeasure'

const line = (a: Vec, b: Vec): Strand => ({ closed: false, points: flat(resample([a, b], false, 0.25)) })
const at = (angle: number, r: number, [x, y]: Vec): Vec => [x + r * Math.cos((angle * Math.PI) / 180), y + r * Math.sin((angle * Math.PI) / 180)]
const none = { x: [], y: [] }

describe('jigsaw measurements', () => {
  it('leaves seams alone where they meet at either corner of a short seam', () => {
    // A 3 mm seam between two corners, each with two more seams leaving at 120°. Every node of the short seam is
    // within the corner allowance of both its corners.
    const a: Vec = [0, 0], b: Vec = [3, 0]
    const strands = [
      line(a, b), // 0: the short seam
      line(a, at(120, 20, a)), line(a, at(240, 20, a)), // 1, 2 at the left corner
      line(b, at(60, 20, b)), line(b, at(-60, 20, b)), // 3, 4 at the right corner
    ]
    const joints: Joint[] = [{ ends: [0, 2, 4], fixed: false }, { ends: [1, 6, 8], fixed: false }]
    const m = measureJigsaw(strands, joints, [], none, 0, 10)
    // The closest cuts that don't meet are the far seams of the two corners, about 3 mm apart near the corners.
    expect(m.narrowest).toBeGreaterThan(2.9)
  })

  it('leaves out the wedge at every corner, but finds a neck beside one', () => {
    // Three straight seams leaving a corner at 120°: only the wedge between them, never narrow.
    const c: Vec = [0, 0]
    const star = [line(c, at(0, 20, c)), line(c, at(120, 20, c)), line(c, at(240, 20, c))]
    const joints: Joint[] = [{ ends: [0, 2, 4], fixed: false }]
    expect(measureJigsaw(star, joints, [], none, 0, 10).narrowest).toBe(10)
    // The same corner with a seam that bends back to 1.2 mm from the first one, 6 mm out: a neck.
    const back: Strand = { closed: false, points: flat([...resample([c, at(60, 6, c)], false, 0.25), [6.2, 1.2], [12, 1.2], [18, 6]]) }
    const necked = [star[0], back, star[2]]
    const m = measureJigsaw(necked, joints, [], none, 0, 10)
    expect(m.narrowest).toBeLessThan(1.3)
    expect(m.at![0]).toBeGreaterThan(5)
  })

  it('finds the narrowest gap between two cuts that don’t meet, and where it is', () => {
    const strands = [line([0, 0], [20, 0]), line([0, 1.5], [20, 1.5])]
    const m = measureJigsaw(strands, [], [], none, 0, 10)
    expect(m.narrowest).toBeCloseTo(1.5, 6)
    expect(m.at![1]).toBeCloseTo(0.75, 6)
    expect(m.cut).toBeCloseTo(40, 6)
  })

  it('calls a part too thin for the board only where it found one', () => {
    // 1 mm fingers and a 3 mm board. Cuts 20 mm apart: nothing is thin, though it never looked that far.
    const apart = measureForBoard([line([0, 0], [60, 0]), line([0, 20], [60, 20])], [], [], none, 0, 1, 3)
    expect(apart.at).toBeNull()
    expect(tooThin(apart, 3)).toBe(false)
    // Cuts 2.5 mm apart: farther than two fingers, and too thin.
    const near = measureForBoard([line([0, 0], [60, 0]), line([0, 2.5], [60, 2.5])], [], [], none, 0, 1, 3)
    expect(near.narrowest).toBeCloseTo(2.5, 6)
    expect(tooThin(near, 3)).toBe(true)
  })
})
