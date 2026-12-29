import { describe, expect, it } from 'vitest'
import { Boundary } from './boundary'
import { cellOf, cellsOf } from './cells'
import { Grower, type GrowthParams, type Strand } from './engine'
import { ellipseRing, flat, resample, signedArea, type Vec } from './geometry'
import { jigsawJoints, makeJigsaw, MAX_RELAX_ROUNDS, pieceRings } from './jigsaw'

const disc = new Boundary([ellipseRing(100, 100, 90, 90, 160)])
const seamsOf = (seams: Vec[][], spacing: number): Strand[] => seams.map(s => ({ closed: false, points: flat(resample(s, false, spacing)) }))
const params: GrowthParams = {
  maxNodes: 4000, segmentLength: 1.1, repelRadius: 11, repulsion: 1.07, alignment: 2.5, attraction: 0.47, stepSize: 0.1,
  randomness: 0.05, seed: 1, jointSteer: 0.5, minGap: 3.6, randomSplits: true,
}

describe('jigsaw pieces', () => {
  it('cuts the shape into pieces that cover it exactly, with no seam crossing another', () => {
    const j = makeJigsaw(disc, { count: 30, rounds: 'auto', seed: 2 })
    const strands = seamsOf(j.seams, 1)
    const covered = j.pieces.reduce((sum, p) => {
      const [outer, ...holes] = pieceRings(p, strands)
      return sum + Math.abs(signedArea(outer)) - holes.reduce((h, r) => h + Math.abs(signedArea(r)), 0)
    }, 0)
    expect(j.pieces.length).toBeGreaterThan(25)
    expect(Math.abs(covered - j.area) / j.area).toBeLessThan(1e-3)
  })

  it('keeps every tiny piece when one joins another that joins a third, so the pieces still cover a frame with holes', () => {
    const rect = (x0: number, y0: number, x1: number, y1: number): Vec[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    const b = new Boundary([rect(0, 0, 200, 120), ellipseRing(60, 60, 25, 25, 0.01).reverse(), rect(120, 20, 170, 100).reverse()])
    const j = makeJigsaw(b, { count: 80, rounds: 0, seed: 10, minSeam: 0.14 })
    const strands = seamsOf(j.seams, 1)
    const covered = j.pieces.reduce((sum, p) => {
      const [outer, ...holes] = pieceRings(p, strands)
      return sum + Math.abs(signedArea(outer)) - holes.reduce((h, r) => h + Math.abs(signedArea(r)), 0)
    }, 0)
    expect(Math.abs(covered - j.area)).toBeLessThan(0.5)
  })

  it('stops relaxing once the cells are still, so a forgotten Auto relax isn’t worked out again round by round', () => {
    const b = new Boundary([ellipseRing(100, 100, 90, 90, 160)])
    const j = makeJigsaw(b, { count: 40, rounds: MAX_RELAX_ROUNDS, seed: 1 })
    expect(j.still).toBe(true)
    expect(j.rounds).toBeLessThan(400)
    // The rounds after it are the same layout, on a fresh boundary too.
    const again = makeJigsaw(new Boundary([ellipseRing(100, 100, 90, 90, 160)]), { count: 40, rounds: j.rounds + 50, seed: 1 })
    expect(again.rounds).toBe(j.rounds)
    expect(again.pieces.map(p => p.site)).toEqual(j.pieces.map(p => p.site))
  })

  it('gives the same cells going back to an earlier round, as Undo does, as working that round out afresh', () => {
    const shape = () => new Boundary([ellipseRing(100, 100, 90, 70, 160)])
    const b = shape()
    makeJigsaw(b, { count: 25, rounds: 0, seed: 5 })
    for (let r = 1; r <= 60; r++) makeJigsaw(b, { count: 25, rounds: r, seed: 5 }) // Auto relax, a round at a time
    const back = makeJigsaw(b, { count: 25, rounds: 37, seed: 5 })
    const fresh = makeJigsaw(shape(), { count: 25, rounds: 37, seed: 5 })
    expect(back.seams).toEqual(fresh.seams)
    expect(back.settled).toBe(fresh.settled)
    // And on again past where it had got to.
    expect(makeJigsaw(b, { count: 25, rounds: 80, seed: 5 }).seams).toEqual(makeJigsaw(shape(), { count: 25, rounds: 80, seed: 5 }).seams)
  })

  it('relaxes the cells until they stop moving, the same layout as that many rounds set by hand', () => {
    const auto = makeJigsaw(disc, { count: 30, rounds: 'auto', seed: 2 })
    expect(auto.rounds).toBeGreaterThan(5)
    expect(auto.rounds).toBeLessThan(MAX_RELAX_ROUNDS)
    const byHand = makeJigsaw(disc, { count: 30, rounds: auto.rounds, seed: 2 })
    expect(byHand.seams).toEqual(auto.seams)
    // No relaxing leaves the scattered points, and pieces of more mixed sizes.
    const scattered = makeJigsaw(disc, { count: 30, rounds: 0, seed: 2 })
    expect(scattered.rounds).toBe(0)
    const spread = (j: typeof auto) => {
      const strands = seamsOf(j.seams, 1)
      const areas = j.pieces.map(p => Math.abs(signedArea(pieceRings(p, strands)[0])))
      return Math.max(...areas) / Math.min(...areas)
    }
    expect(spread(scattered)).toBeGreaterThan(spread(auto))
  })

  it('finds every cell with the grid exactly as cell by cell', () => {
    let seed = 7
    const random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
    for (const count of [1, 2, 25, 300]) {
      const sites = Array.from({ length: count }, (): Vec => [random() * 200, random() * 120])
      const frame: [number, number, number, number] = [-10, -10, 210, 130]
      const fast = cellsOf(sites, frame, 0)
      sites.forEach((_, i) => {
        const slow = cellOf(sites, i, frame, 0)
        expect(Math.abs(signedArea(fast[i]))).toBeCloseTo(Math.abs(signedArea(slow)), 6)
      })
    }
  })
})

// Each grows whole puzzles, which took 6 s on a slow GitHub machine, over Vitest's usual limit of 5.
describe('jigsaw growth', { timeout: 30_000 }, () => {
  for (const move of [true, false]) {
    it(`keeps the seams joined at every corner while they grow, with corners that ${move ? 'move' : 'stay'}`, () => {
      const j = makeJigsaw(disc, { count: 20, rounds: 'auto', seed: 3 })
      const joints = jigsawJoints(j, move)
      const g = new Grower(seamsOf(j.seams, 1.1), 0, params, disc, joints)
      const endOf = (end: number): Vec => {
        const p = g.strands[end >> 1].points, m = p.length / 2
        return (end & 1) ? [p[m * 2 - 2], p[m * 2 - 1]] : [p[0], p[1]]
      }
      const before = joints.map(jt => endOf(jt.ends[0]))
      for (let i = 0; i < 200; i++) g.stepOnce()
      let moved = 0
      joints.forEach((jt, q) => {
        const [x, y] = endOf(jt.ends[0])
        for (const end of jt.ends) expect(Math.hypot(endOf(end)[0] - x, endOf(end)[1] - y)).toBeLessThan(1e-9)
        const d = Math.hypot(x - before[q][0], y - before[q][1])
        if (jt.fixed) expect(d).toBe(0)
        else moved = Math.max(moved, d)
      })
      if (move) expect(moved).toBeGreaterThan(0.1)
    })
  }

  // The nodes stayed inside but the line between two of them could cross a hole or cut across a bend, which left pieces
  // CAD finds cut in two (before 1.10.0).
  it('keeps every seam inside a thin shape: round its holes, not across them, and round its bends', () => {
    const rect = (x0: number, y0: number, x1: number, y1: number): Vec[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    const bar = [rect(0, 0, 150, 9), ...Array.from({ length: 12 }, (_, i) => rect(6 + i * 12, 3, 12 + i * 12, 6.5).reverse())]
    const zigzag = Array.from({ length: 21 }, (_, i): Vec => [i * 8, i % 2 ? 0 : 10])
    const band = [[...zigzag, ...zigzag.map(([x, y]): Vec => [x, y + 5]).reverse()]]
    for (const rings of [bar, band]) for (const slide of [true, false]) for (const seed of [1, 2, 3]) {
      const b = new Boundary(rings), j = makeJigsaw(b, { count: 30, rounds: 10, seed })
      const seams = seamsOf(j.seams, 1.1), nodes = seams.reduce((sum, s) => sum + s.points.length / 2, 0)
      const g = new Grower(seams, 0, { ...params, seed, maxNodes: Math.round(nodes * 1.3) }, b, jigsawJoints(j, true, slide))
      for (let i = 0; i < 300; i++) g.stepOnce()
      let deepest = 0
      for (const { points: p } of g.strands) for (let k = 0; k + 3 < p.length; k += 2) for (let q = 1; q < 8; q++) {
        const x = p[k] + ((p[k + 2] - p[k]) * q) / 8, y = p[k + 1] + ((p[k + 3] - p[k + 1]) * q) / 8
        if (!b.contains(x, y)) { const [cx, cy] = b.closest(x, y); deepest = Math.max(deepest, Math.hypot(cx - x, cy - y)) }
      }
      expect(deepest).toBeLessThan(0.05)
    }
  })

  it('slides the corners on the frame along it and never off it, and the pieces follow them', () => {
    const j = makeJigsaw(disc, { count: 20, rounds: 'auto', seed: 3 })
    const joints = jigsawJoints(j, true, true)
    const g = new Grower(seamsOf(j.seams, 1.1), 0, params, disc, joints)
    const endOf = (end: number): Vec => {
      const p = g.strands[end >> 1].points, m = p.length / 2
      return (end & 1) ? [p[m * 2 - 2], p[m * 2 - 1]] : [p[0], p[1]]
    }
    const edge = joints.filter(jt => jt.slide)
    const before = edge.map(jt => endOf(jt.ends[0]))
    for (let i = 0; i < 300; i++) g.stepOnce()
    const outlines = j.pieces.map(p => pieceRings(p, g.strands, j.outline))
    const has = (q: Vec) => outlines.filter(rings => rings.some(r => r.some(v => Math.hypot(v[0] - q[0], v[1] - q[1]) < 1e-9))).length
    let slid = 0
    edge.forEach((jt, i) => {
      const q = endOf(jt.ends[0]), [cx, cy] = disc.closest(q[0], q[1])
      expect(Math.hypot(cx - q[0], cy - q[1])).toBeLessThan(1e-9) // on the frame
      const d = Math.hypot(q[0] - before[i][0], q[1] - before[i][1])
      slid = Math.max(slid, d)
      // The pieces either side meet at the corner where it is now, and nothing is left where it was.
      expect(has(q)).toBe(2)
      if (d > 0.5) expect(has(before[i])).toBe(0)
    })
    expect(edge.length).toBeGreaterThan(8)
    expect(slid).toBeGreaterThan(0.5)
    const covered = outlines.reduce((sum, [outer, ...holes]) => sum + Math.abs(signedArea(outer)) - holes.reduce((h, r) => h + Math.abs(signedArea(r)), 0), 0)
    expect(Math.abs(covered - j.area) / j.area).toBeLessThan(1e-3)
  })
})
