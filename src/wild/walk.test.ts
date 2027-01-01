import { describe, expect, it } from 'vitest'
import { crossed, Grower, type Strand } from '../growth/engine'
import { boundaryOfDesign, freshDesign, growthParams } from '../lib/design'
import { DEFAULTS, sanitizeSettings, type Settings } from '../lib/settings'
import { createRunner, pack, TREADS_KEPT, type FromRunner } from '../worker/runner'
import { along, follow, nearest, warmAt, Walker, type Tread } from './walk'

const fresh = (patch: Partial<Settings> = {}) => freshDesign(sanitizeSettings({ ...DEFAULTS, ...patch }))
const growerOf = (d: ReturnType<typeof fresh>) => new Grower(d.state.strands.map(s => ({ closed: s.closed, points: s.points.slice() })), 0, growthParams(d.settings), boundaryOfDesign(d))
const hairpin: Strand = { closed: false, points: Float64Array.from([0, 0, 10, 0, 20, 0, 30, 0, 30, 3, 20, 3, 10, 3, 0, 3]) }

function crossings(strands: Strand[]): number {
  const e = strands.flatMap(s => { const p = s.points, n = p.length / 2; return Array.from({ length: s.closed ? n : n - 1 }, (_, i) => { const j = (i + 1) % n; return [p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]] as const }) })
  let c = 0
  for (let a = 0; a < e.length; a++) for (let b = a + 1; b < e.length; b++) if (crossed(...e[a], ...e[b])) c++
  return c
}

describe('Walk the line', () => {
  it('grows the line only where it’s warm: every node outside stays where it was', () => {
    const d = fresh({ start: 'cells', cellCount: 12 }), g = growerOf(d), before = g.nodes
    const at = nearest(g.strands, 100, 100)!, warm = { strand: at.strand, x: 100, y: 100, radius: 20 }, out = (S: Strand[]) => S.flatMap(s => Array.from({ length: s.points.length / 2 }, (_, i) => [s.points[i * 2], s.points[i * 2 + 1]])).filter(([x, y]) => Math.hypot(x - 100, y - 100) > 20).map(String)
    const was = new Set(out(g.strands))
    for (let i = 0; i < 200; i++) g.stepOnce(warm)
    expect(g.nodes).toBeGreaterThan(before + 20)
    const now = new Set(out(g.strands))
    expect([...was].every(p => now.has(p))).toBe(true)
    // The other cells, some within reach of it, haven't changed at all.
    const others = (S: Strand[]) => S.filter((_, i) => i !== at.strand).map(s => Array.from(s.points))
    expect(others(g.strands)).toEqual(others(d.state.strands))
  })
  it('follows a finger along a whole walk without the line ever crossing itself or leaving the shape', () => {
    const d = fresh(), g = growerOf(d), b = boundaryOfDesign(d)
    const w = new Walker(g.strands, d.settings.repelRadius, t => { for (let i = 0; i < t.steps; i++) g.stepOnce(t.warm) })
    for (let i = 0; i < 500; i++) { const a = along(g.strands, w.place, 1.5); w.move(a.x, a.y); w.settle(g.strands.map(s => ({ ...s }))) }
    expect(w.walked).toBeGreaterThan(400)
    expect(g.nodes).toBeGreaterThan(200)
    expect(crossings(g.strands)).toBe(0)
    for (const s of g.strands) for (let i = 0; i < s.points.length; i += 2) expect(b.contains(s.points[i], s.points[i + 1])).toBe(true)
  })
  it('rests when the finger does, and when it only lands', () => {
    const sent: Tread[] = [], w = new Walker(fresh().state.strands, 7, t => sent.push(t))
    w.press(130, 100)
    for (let i = 0; i < 20; i++) w.move(w.place.x, w.place.y)
    expect(sent).toEqual([])
    w.nudge(1); w.nudge(1)
    expect(sent.length).toBeGreaterThan(0)
  })
  it('goes along the line, not across to the next fold', () => {
    const from = nearest([hairpin], 5, 0)!
    const r = follow([hairpin], from, 5.2, 2.9, 7) // nearer the other side of the hairpin, 50 mm away along it
    expect(r.place.y).toBe(0)
    expect(r.walked).toBeLessThan(2)
    // Round the bend it follows.
    let at = nearest([hairpin], 28, 0)!
    for (const [x, y] of [[29, 0], [30, 1], [30, 2], [29, 3], [25, 3], [20, 3]]) at = follow([hairpin], at, x, y, 7).place
    expect(Math.abs(at.x - 20)).toBeLessThan(0.9) // it walks in short strides
    expect(at.y).toBe(3)
  })
  it('starts again under a finger that the folds left behind, without growing', () => {
    const sent: Tread[] = [], far: Strand = { closed: false, points: Float64Array.from([0, 0, 5, 0, 5, 30, 8, 30, 8, 0, 100, 0]) } // a deep fold in the way
    const w = new Walker([far], 7, t => sent.push(t))
    w.press(3, 0)
    w.move(13, 0)
    expect(w.place.x).toBeLessThanOrEqual(5)
    w.move(40, 0)
    expect([w.place.x, w.place.y]).toEqual([40, 0])
    // A finger off every line calls nobody.
    w.move(60, 20)
    expect(w.place.y).toBe(0)
    expect(sent.reduce((n, t) => n + t.steps, 0)).toBeLessThan(60)
  })
  it('keeps its place on a line that moved, on the same side of a fold', () => {
    const w = new Walker([hairpin], 7, () => {})
    w.press(12, 0)
    // The line moved up by 2 mm: the other side, running back, is where the walker was nearest to.
    w.settle([{ closed: false, points: hairpin.points.map((v, i) => (i % 2 ? v - 1.8 : v)) }])
    expect(w.place.y).toBeCloseTo(-1.8, 9)
    expect(w.settle([])).toBe(false)
  })
  it('turns round at the end of an open line, and goes on round a closed one', () => {
    const end = along([hairpin], nearest([hairpin], 2, 3)!, 50)
    expect([end.x, end.y]).toEqual([0, 3])
    const ring: Strand = { closed: true, points: Float64Array.from([0, 0, 10, 0, 10, 10, 0, 10]) }
    expect(along([ring], nearest([ring], 5, 0)!, 40)).toMatchObject({ x: 5, y: 0 })
    expect(along([ring], nearest([ring], 5, 0)!, -15)).toMatchObject({ x: 0, y: 10 })
  })
  it('the worker takes only the steps it’s sent, and drops the oldest when it falls behind', async () => {
    const d = fresh(), got: FromRunner[] = []
    const r = createRunner(m => { got.push(m); if (m.kind === 'frame') setTimeout(() => r.handle({ kind: 'ack' }), 0) })
    r.handle({ kind: 'load', lines: pack(d.state.strands), step: 0, params: growthParams(d.settings), rings: boundaryOfDesign(d).rings })
    r.handle({ kind: 'walk', run: 1 })
    const warm = warmAt(nearest(d.state.strands, 130, 100)!, d.settings.repelRadius)
    r.handle({ kind: 'tread', warm, steps: 7 })
    await new Promise(done => setTimeout(done, 60))
    for (let i = 0; i < 30; i++) r.handle({ kind: 'tread', warm, steps: 10 })
    await new Promise(done => setTimeout(done, 250))
    r.handle({ kind: 'stop' })
    const last = got.at(-1)!
    expect(last.kind === 'stopped' && last.frame.step).toBe(7 + TREADS_KEPT)
  })
})

describe('Walk the line, on a drawing that’s slow to grow', () => {
  it('leaves out steps it has no time for, so that it stops when the finger does', async () => {
    const d = fresh(), got: FromRunner[] = []
    let clock = 0 // each look at the clock takes 10 ms, so a step seems to take that long
    const r = createRunner(m => { got.push(m); if (m.kind === 'frame') setTimeout(() => r.handle({ kind: 'ack' }), 0) }, () => (clock += 10))
    r.handle({ kind: 'load', lines: pack(d.state.strands), step: 0, params: growthParams(d.settings), rings: boundaryOfDesign(d).rings })
    r.handle({ kind: 'walk', run: 1 })
    const warm = warmAt(nearest(d.state.strands, 130, 100)!, d.settings.repelRadius)
    r.handle({ kind: 'tread', warm, steps: 1 })
    await new Promise(done => setTimeout(done, 40))
    for (let i = 0; i < 60; i++) r.handle({ kind: 'tread', warm, steps: 1 })
    await new Promise(done => setTimeout(done, 300))
    r.handle({ kind: 'stop' })
    const last = got.at(-1)!
    expect(last.kind === 'stopped' && last.frame.step).toBeLessThan(30)
  })
})
