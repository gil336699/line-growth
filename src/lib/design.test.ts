import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { autoTune } from '../growth/autotune'
import { Boundary } from '../growth/boundary'
import { Grower } from '../growth/engine'
import { startPaths } from '../growth/seeds'
import type { Strand } from '../growth/engine'
import { lineColors } from './colors'
import { addLine, boundaryOfDesign, boundaryRings, CELL_SEGMENTS, freshDesign, growthChanged, growthParams, jigsawOf, nodeCount, pieceOutlines, planChange, removeLine, resetState, segmentTotal, startOf, type Design } from './design'
import { growthDxf, LAYER_BOUNDARY, LAYER_LINES, LAYER_NODES } from './dxfExport'
import { parseProject, ProjectError, serializeProject } from './project'
import { DEFAULTS, sanitizeSettings, type Settings } from './settings'
import { formatLength, formatSmall, nodesReadout } from './units'
import { smoothSegments } from './smooth'
import { captureDrawing, readSvgDrawing } from './svgImport'
import { growthSvg } from './svgExport'

const grow = (d: Design, steps: number): Design => {
  const g = new Grower(d.state.strands.map(s => ({ closed: s.closed, points: s.points.slice() })), d.state.step, growthParams(d.settings), boundaryOfDesign(d))
  for (let i = 0; i < steps; i++) g.stepOnce()
  return { ...d, state: { strands: g.strands, step: g.step } }
}

// Places where lines cross each other or themselves (edges sharing a node don't count). Brute force with a box test.
function crossings(strands: Strand[]): number {
  const e: number[][] = []
  strands.forEach((s, k) => { const n = s.points.length / 2; for (let i = 0; i < (s.closed ? n : n - 1); i++) { const j = (i + 1) % n; e.push([s.points[i * 2], s.points[i * 2 + 1], s.points[j * 2], s.points[j * 2 + 1], k, i, j]) } })
  const o = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  let count = 0
  for (let a = 0; a < e.length; a++) for (let b = a + 1; b < e.length; b++) {
    const p = e[a], q = e[b]
    if (p[4] === q[4] && (p[5] === q[5] || p[5] === q[6] || p[6] === q[5] || p[6] === q[6])) continue
    if (Math.max(p[0], p[2]) < Math.min(q[0], q[2]) || Math.max(q[0], q[2]) < Math.min(p[0], p[2]) || Math.max(p[1], p[3]) < Math.min(q[1], q[3]) || Math.max(q[1], q[3]) < Math.min(p[1], p[3])) continue
    if (o(p[0], p[1], p[2], p[3], q[0], q[1]) * o(p[0], p[1], p[2], p[3], q[2], q[3]) < 0 && o(q[0], q[1], q[2], q[3], p[0], p[1]) * o(q[0], q[1], q[2], q[3], p[2], p[3]) < 0) count++
  }
  return count
}

describe('auto tune', () => {
  it('picks the Illustrator panel’s values, scaled to the sheet', () => {
    // A 1,200-unit square captured with a 600-unit open line: the panel's own space, so no scaling.
    const t = autoTune([0, 0, 1200, 1200], 600, 4800, false)
    expect(t.segmentLength).toBeCloseTo(1200 / 72, 9)
    expect(t.repelRadius).toBeCloseTo((1200 / 72) * 2.6, 9)
    expect(t.maxNodes).toBe(2160)
    expect(t.stepsPerFrame).toBe(2)
    // The same drawing at a tenth of the size tunes to a tenth of the lengths and the same strengths.
    const small = autoTune([0, 0, 120, 120], 60, 480, false)
    expect(small.segmentLength).toBeCloseTo(t.segmentLength / 10, 9)
    expect(small.stepSize).toBeCloseTo(t.stepSize / 10, 9)
    expect(small.repulsion).toBeCloseTo(t.repulsion, 12)
    expect(small.maxNodes).toBe(t.maxNodes)
  })
})

describe('auto tune and max nodes', () => {
  it('scales the lengths to a hand-set Max nodes: four times the nodes, half the spacing, the same forces', () => {
    const d = freshDesign(DEFAULTS)
    const s0 = d.settings
    const { design, discards } = planChange(d, { maxNodes: s0.maxNodes * 4 })
    const s = design.settings
    expect(discards).toBe(false)
    expect(design.state).toBe(d.state)
    expect(s.autoNodes).toBe(false)
    expect(s.maxNodes).toBe(s0.maxNodes * 4)
    for (const k of ['segmentLength', 'repelRadius', 'stepSize', 'lineWidth'] as const) expect(s[k]).toBeCloseTo(s0[k] / 2, 6)
    for (const k of ['repulsion', 'alignment', 'attraction', 'stepsPerFrame'] as const) expect(s[k]).toBe(s0[k])
  })

  it('keeps a hand-set Max nodes through a new shape, and gives it back to Auto tune when Auto tune is turned on again', () => {
    const fine = planChange(freshDesign(DEFAULTS), { maxNodes: 9000 }).design
    const rect = planChange(fine, { shape: 'rect' }).design
    expect(rect.settings.maxNodes).toBe(9000)
    // The panel's rectangle tuning, scaled to 9,000 nodes.
    const panel = planChange(freshDesign(DEFAULTS), { shape: 'rect' }).design.settings
    expect(rect.settings.segmentLength).toBeCloseTo(panel.segmentLength * Math.sqrt(panel.maxNodes / 9000), 6)
    const off = planChange(rect, { autoTune: false }).design
    const on = planChange(off, { autoTune: true }).design
    expect(on.settings.autoNodes).toBe(true)
    expect(on.settings.maxNodes).toBe(panel.maxNodes)
    expect(on.settings.segmentLength).toBeCloseTo(panel.segmentLength, 6)
  })

  it('only caps the nodes below Auto tune’s own choice, as before', () => {
    const d = freshDesign(DEFAULTS)
    const s = planChange(d, { maxNodes: 400 }).design.settings
    expect(s.maxNodes).toBe(400)
    expect(s.segmentLength).toBe(d.settings.segmentLength)
  })

  it('leaves the lengths alone when Auto tune is off', () => {
    const manual = planChange(freshDesign(DEFAULTS), { autoTune: false }).design
    const s = planChange(manual, { maxNodes: 9000 }).design.settings
    expect(s.maxNodes).toBe(9000)
    expect(s.segmentLength).toBe(manual.settings.segmentLength)
  })

  it('opens old projects with Auto tune choosing Max nodes', () => {
    const { autoNodes, ...old } = DEFAULTS
    expect(autoNodes).toBe(true)
    expect(sanitizeSettings(old).autoNodes).toBe(true)
  })

  it('lets lines use the nodes: at four times Max nodes, the default circle fills with about four times as many', () => {
    const run = (d: Design) => {
      const g = new Grower(d.state.strands.map(s => ({ ...s, points: s.points.slice() })), 0, growthParams(d.settings), boundaryOfDesign(d))
      while (!g.filled && !g.settling && g.step < 6000) g.stepOnce()
      return g.nodes
    }
    const base = planChange(freshDesign(DEFAULTS), { maxNodes: 4000 }).design
    const fine = planChange(base, { maxNodes: 16000 }).design
    const a = run(base), b = run(fine)
    expect(b / a).toBeGreaterThan(3.3)
  }, 60_000)
})

describe('start shapes', () => {
  const b = new Boundary(boundaryOfDesign({ settings: DEFAULTS, imported: null }).rings)
  it('makes every start shape inside the boundary', () => {
    for (const kind of ['circle', 'line', 'circles', 'cells', 'outline'] as const) {
      const paths = startPaths(kind, b, 20, 6, 3)
      expect(paths.length, kind).toBeGreaterThan(0)
      for (const p of paths) for (const [x, y] of p.points) expect(b.contains(x, y), kind).toBe(true)
    }
    expect(startPaths('circles', b, 10, 6, 3)).toHaveLength(6)
  })

  it('finds room beside a hole in the middle of the shape', () => {
    const pill = readSvgDrawing(readFileSync(new URL('../../test-fixtures/pill-with-hole.svg', import.meta.url), 'utf8'))
    const holed = new Boundary(captureDrawing(pill).boundary!)
    const [circle] = startPaths('circle', holed, 15, 1, 1)
    for (const [x, y] of circle.points) expect(holed.contains(x, y)).toBe(true)
  })
})

describe('the Cells start', () => {
  const cells = sanitizeSettings({ ...DEFAULTS, start: 'cells' })

  it('fills the boundary with cells that grow into pieces of their own, never crossing', () => {
    const d = freshDesign(cells)
    expect(d.state.strands).toHaveLength(30)
    expect(d.state.strands.every(s => s.closed)).toBe(true)
    const start = nodeCount(d.state)
    // Tuned on all 30 cells together, the panel's rules picked lengths so long that the cells only shrank and
    // stopped. Tuned as one cell, they grow to Max nodes.
    const g = grow(d, 150)
    expect(nodeCount(g.state)).toBe(d.settings.maxNodes)
    expect(nodeCount(g.state)).toBeGreaterThan(start * 2)
    expect(crossings(g.state.strands)).toBe(0)
  })

  it('tunes small cells finer, with as many more nodes as keep the look', () => {
    const few = freshDesign(cells).settings, many = freshDesign({ ...cells, cellCount: 200 })
    expect(many.settings.segmentLength).toBeLessThan(few.segmentLength * 0.7)
    expect(many.settings.maxNodes).toBeGreaterThan(few.maxNodes * 2)
    // Each cell is about CELL_SEGMENTS segment lengths across.
    const across = Math.sqrt(startOf(many).reduce((sum, p) => sum + Math.abs(p.points.reduce((a, [x, y], i, ps) => a + x * ps[(i + 1) % ps.length][1] - ps[(i + 1) % ps.length][0] * y, 0) / 2), 0) / 200)
    expect(across / many.settings.segmentLength).toBeCloseTo(CELL_SEGMENTS, 1)
    const g = grow(many, 60)
    expect(nodeCount(g.state)).toBeGreaterThan(nodeCount(many.state) * 1.5)
  })

  it('starts again for a new count, size, gap, position or seed, while new colours keep the lines', () => {
    const grown = grow(freshDesign(cells), 20)
    for (const patch of [{ cellCount: 12 }, { cellSize: 70 }, { cellGap: 30 }, { cellPosition: 'bottom-left' as const }, { seed: 5 }]) {
      const next = planChange(grown, patch)
      expect(next.discards).toBe(true)
      expect(next.design.state.step).toBe(0)
    }
    const coloured = planChange(grown, { colors: 'gradient', fill: true, gradient: 'viridis', gradientAngle: 45 })
    expect(coloured.discards).toBe(false)
    expect(coloured.design.state).toBe(grown.state)
    // Each cell keeps the colour of where it started, however it grows.
    const s = coloured.design.settings
    expect(lineColors(s, startOf(coloured.design), 30)).toEqual(lineColors(s, startOf(freshDesign({ ...s, colors: 'gradient' })), 30))
  })

  it('reopens from a project file with its cells and colours, and old files open in one colour', () => {
    const d = grow(freshDesign(sanitizeSettings({ ...cells, colors: 'gradient', gradient: 'custom', gradientFrom: '#112233', gradientTo: '#ddeeff', cellCount: 18, cellSize: 60, cellPosition: 'top-right' })), 40)
    const back = parseProject(serializeProject(d))
    expect(back.settings).toEqual(d.settings)
    expect(startOf(back)).toEqual(startOf(d))
    expect(lineColors(back.settings, startOf(back), back.state.strands.length)).toEqual(lineColors(d.settings, startOf(d), d.state.strands.length))
    const old = parseProject('{"schema":"line-growth/project","version":1,"settings":{"fill":true,"fillColor":"#ff0000"}}')
    expect(old.settings.colors).toBe('one')
    expect(old.settings.cellPosition).toBe('center')
    expect(parseProject('{"schema":"line-growth/project","version":1,"settings":{"cellPosition":"upstairs"}}').settings.cellPosition).toBe('center')
    expect(old.settings.start).toBe(DEFAULTS.start)
  })
})

describe('changes', () => {
  const grown = grow(freshDesign(DEFAULTS), 150)

  it('carries grown lines along when the sheet is resized, and starts again for a new shape', () => {
    const resized = planChange(grown, { width: 300 })
    expect(resized.discards).toBe(false)
    expect(resized.design.state.step).toBe(150)
    const b = boundaryOfDesign(resized.design)
    // Every node is inside the new boundary, or on its edge.
    for (const s of resized.design.state.strands) for (let i = 0; i < s.points.length; i += 2) {
      const [x, y] = [s.points[i], s.points[i + 1]], [px, py] = b.closest(x, y)
      expect(b.contains(x, y) || Math.hypot(px - x, py - y) < 1e-9).toBe(true)
    }
    expect(Math.max(...resized.design.state.strands[0].points.filter((_, i) => i % 2 === 0))).toBeGreaterThan(Math.max(...grown.state.strands[0].points.filter((_, i) => i % 2 === 0)))
    const reshaped = planChange(grown, { shape: 'rect' })
    expect(reshaped.discards).toBe(true)
    expect(reshaped.design.state.step).toBe(0)
    expect(planChange(grown, { start: 'line' }).discards).toBe(true)
    // Forces and style apply to the grown lines as they are.
    const stronger = planChange(grown, { repulsion: 2, lineColor: '#ff0000' })
    expect(stronger.design.state).toBe(grown.state)
    expect(stronger.discards).toBe(false)
  })

  it('re-tunes for a new boundary only while Auto tune is on', () => {
    const tuned = planChange(freshDesign(DEFAULTS), { width: 400, height: 400 }).design.settings
    // The panel's rule: a 72nd of the larger side, here the 390 mm boundary inside a 5 mm margin.
    expect(tuned.segmentLength).toBeCloseTo(390 / 72, 3)
    const manual = planChange(freshDesign({ ...DEFAULTS, autoTune: false, segmentLength: 3 }), { width: 400, height: 400 })
    expect(manual.design.settings.segmentLength).toBe(3)
    // Turning it back on tunes straight away and keeps the lines.
    const on = planChange(manual.design, { autoTune: true })
    expect(on.design.settings.segmentLength).toBeCloseTo(390 / 72, 3)
    expect(on.design.state).toBe(manual.design.state)
  })

  it('adds drawn lines to the start and the growth, and erases them from both', () => {
    const drawn = addLine(grown, { closed: false, points: [[50, 150], [150, 150]] })
    expect(drawn.settings.start).toBe('custom')
    expect(drawn.custom).toHaveLength(2)
    expect(drawn.state.strands).toHaveLength(2)
    expect(drawn.state.strands[0]).toBe(grown.state.strands[0])
    const erased = removeLine(drawn, 0)
    expect(erased.custom).toHaveLength(1)
    expect(erased.state.strands).toHaveLength(1)
    expect(resetState(erased).strands).toHaveLength(1)
  })
})

describe('project files', () => {
  it('reopen a design exactly, and it keeps growing the same way', () => {
    const d = grow(freshDesign({ ...DEFAULTS, randomness: 0.4, seed: 9 }), 120)
    const back = parseProject(serializeProject(d))
    expect(back.settings).toEqual(d.settings)
    expect(back.state.step).toBe(120)
    expect(grow(back, 80).state.strands.map(s => Array.from(s.points))).toEqual(grow(d, 80).state.strands.map(s => Array.from(s.points)))
  })

  it('keep an imported boundary and drawn start lines', () => {
    const drawing = readSvgDrawing(readFileSync(new URL('../../test-fixtures/blob-with-seeds.svg', import.meta.url), 'utf8'))
    const capture = captureDrawing(drawing)
    const imported = { name: 'blob.svg', sized: drawing.units, width: drawing.width, height: drawing.height, rings: capture.boundary! }
    const d = freshDesign(sanitizeSettings({ ...DEFAULTS, width: drawing.width, height: drawing.height, shape: 'imported', start: 'custom' }), imported, capture.grow.slice(0, 2))
    const back = parseProject(serializeProject(d))
    expect(back.imported?.rings).toEqual(imported.rings)
    expect(back.custom).toHaveLength(2)
    expect(back.settings.shape).toBe('imported')
  })

  it('explain files they can’t open', () => {
    expect(() => parseProject('nope')).toThrow(ProjectError)
    expect(() => parseProject('{"schema":"voronoi-studio/project","version":2}')).toThrow('not a Line Growth project')
    expect(() => parseProject('{"schema":"line-growth/project","version":99}')).toThrow('newer version')
    expect(() => parseProject('{"schema":"line-growth/project","version":1,"growth":{"lines":[{"points":[1,"x"]}]}}')).toThrow('damaged')
    // A file without growth starts from its start lines; unknown settings take their defaults.
    const bare = parseProject('{"schema":"line-growth/project","version":1,"settings":{"width":120,"shape":"hexagon"}}')
    expect(bare.settings.width).toBe(120)
    expect(bare.settings.shape).toBe(DEFAULTS.shape)
    expect(bare.state.strands.length).toBeGreaterThan(0)
  })
})

describe('the jigsaw', () => {
  const jigsaw = (over: Partial<Settings> = {}) => freshDesign(sanitizeSettings({ ...DEFAULTS, mode: 'jigsaw', pieceCount: 20, ...over }))
  const grow = (d: Design, steps: number): Design => {
    const g = new Grower(d.state.strands.map(s => ({ closed: s.closed, points: s.points.slice() })), d.state.step, growthParams(d.settings), boundaryOfDesign(d), d.state.joints)
    for (let i = 0; i < steps; i++) g.stepOnce()
    return { ...d, state: { strands: g.strands, step: g.step, joints: d.state.joints } }
  }

  it('lets Growth set Max nodes with Auto tune off too, on grown seams, keeping your forces', () => {
    const d = grow(planChange(jigsaw(), { autoTune: false, repulsion: 0.9 }).design, 30)
    const more = planChange(d, { jigsawGrowth: 100 })
    expect(more.discards).toBe(false)
    expect(more.design.state.step).toBe(30)
    expect(more.design.settings.maxNodes).toBeGreaterThan(d.settings.maxNodes * 1.5)
    expect(more.design.settings.repulsion).toBe(0.9)
  })

  it('cuts new pieces when the cells change, and changes the fingers while they grow', () => {
    const d = grow(jigsaw(), 30)
    for (const patch of [{ pieceCount: 25 }, { autoRelax: false, relaxRounds: 3 }, { corners: 'fixed' as const }, { edgeCorners: 'fixed' as const }, { seed: 2 }]) {
      const plan = planChange(d, patch)
      expect(plan.design.state.step).toBe(0)
      expect(plan.discards).toBe(true)
    }
    // Auto relax off at the rounds it took leaves the same pieces.
    for (const patch of [{ jigsawGrowth: 80 }, { fingerWidth: 7 }, { slideReach: 9 }, { autoRelax: false, relaxRounds: jigsawOf(d).rounds }]) {
      const plan = planChange(d, patch)
      expect(plan.design.state).toBe(d.state)
      expect(plan.discards).toBe(false)
    }
    // How far the corners on the frame slide follows the finger width, and reaches the growth.
    const wider = planChange(d, { fingerWidth: d.settings.fingerWidth * 2 }).design.settings
    expect(wider.slideReach).toBeCloseTo(d.settings.slideReach * 2, 9)
    expect(growthParams(wider).slideLimit).toBe(wider.slideReach)
  })

  it('reopens a grown jigsaw with its corners joined, and it grows on the same way', () => {
    const d = grow(jigsaw(), 40)
    const back = parseProject(serializeProject(d))
    expect(back.state.joints).toEqual(d.state.joints)
    expect(grow(back, 20).state.strands.map(s => Array.from(s.points))).toEqual(grow(d, 20).state.strands.map(s => Array.from(s.points)))
    expect(back.note).toBeUndefined()
    expect(pieceOutlines(back, back.state.strands, back.state.joints)).not.toBeNull()
  })

  it('opens files from before corners on the frame could slide with those corners fixed, as they were made', () => {
    const d = grow(jigsaw(), 10)
    expect(d.state.joints!.some(j => j.slide && j.home)).toBe(true)
    const data = JSON.parse(serializeProject(d))
    delete data.settings.edgeCorners
    delete data.growth.joints
    const back = parseProject(JSON.stringify(data))
    expect(back.settings.edgeCorners).toBe('fixed')
    expect(back.state.joints!.some(j => j.slide)).toBe(false)
    expect(back.state.joints!.filter(j => j.normal).every(j => j.fixed)).toBe(true)
  })

  it('keeps the seams of a file whose pieces come out differently, but draws no pieces from them, and says so', () => {
    const d = grow(jigsaw(), 40)
    const data = JSON.parse(serializeProject(d))
    // Corners that don't match the pieces these settings cut: one seam end moved to another corner.
    const [a, b] = data.growth.joints
    ;[a.ends[0], b.ends[0]] = [b.ends[0], a.ends[0]]
    const back = parseProject(JSON.stringify(data))
    expect(back.state.strands.map(s => Array.from(s.points))).toEqual(d.state.strands.map(s => Array.from(s.points)))
    expect(back.note).toMatch(/pieces come out differently/)
    expect(pieceOutlines(back, back.state.strands, back.state.joints)).toBeNull()
  })

  it('saves how far the seams are held once they stop growing, and reopens holding them there', () => {
    const d = jigsaw()
    const g = new Grower(d.state.strands.map(s => ({ closed: s.closed, points: s.points.slice() })), 0, { ...growthParams(d.settings), relax: true }, boundaryOfDesign(d), d.state.joints)
    for (let i = 0; i < 5; i++) g.stepOnce()
    const held = { ...d, state: { strands: g.strands, step: g.step, joints: d.state.joints, hold: g.hold! } }
    expect(parseProject(serializeProject(held)).state.hold).toEqual(g.hold)
    expect(parseProject(serializeProject(d)).state.hold).toBeUndefined()
  })
})

describe('exports', () => {
  const d = grow(freshDesign(DEFAULTS), 60)
  const rings = boundaryOfDesign(d).rings

  it('write SVG at real size with what the view shows', () => {
    const lines = growthSvg(d.state.strands, rings, { ...d.settings, showBoundary: false, showNodes: false })
    expect(lines).toContain('width="200mm" height="200mm" viewBox="0 0 200 200"')
    expect([...lines.matchAll(/<g id="([^"]+)"/g)].map(m => m[1])).toEqual(['lines'])
    const all = growthSvg(d.state.strands, rings, { ...d.settings, showBoundary: true, showNodes: true })
    expect([...all.matchAll(/<g id="([^"]+)"/g)].map(m => m[1])).toEqual(['boundary', 'lines', 'nodes'])
    expect(all.match(/<circle /g)).toHaveLength(d.state.strands[0].points.length / 2)
    expect(growthSvg(d.state.strands, rings, { ...d.settings, units: 'pt' })).toContain('width="566.929pt"')
  })

  it('draws smooth curves through every node', () => {
    const strand = d.state.strands[0]
    const segments = smoothSegments(strand)
    expect(segments).toHaveLength(strand.points.length / 2)
    segments.forEach(([, , , , x, y], i) => {
      const j = (i + 1) % (strand.points.length / 2)
      expect(x).toBe(strand.points[j * 2]); expect(y).toBe(strand.points[j * 2 + 1])
    })
  })

  it('writes DXF polylines on their layers, y up', () => {
    const dxf = growthDxf(d.state.strands, rings, { ...d.settings, showBoundary: true, showNodes: true, smoothCurves: false })
    const lines = dxf.trimEnd().split('\n')
    expect(lines.slice(0, 2)).toEqual(['0', 'SECTION'])
    expect(lines.slice(-2)).toEqual(['0', 'EOF'])
    expect(dxf.match(/\nPOLYLINE\n/g)).toHaveLength(2)
    for (const layer of [LAYER_LINES, LAYER_BOUNDARY, LAYER_NODES]) expect(dxf).toContain(`\n2\n${layer}\n`)
    // The first node, flipped.
    const [x, y] = [d.state.strands[0].points[0], d.state.strands[0].points[1]]
    expect(dxf).toContain(`\n10\n${Number(x.toFixed(4))}\n20\n${Number((200 - y).toFixed(4))}\n`)
  })
})

describe('jigsaw frames and Auto relax', () => {
  it('keeps a frame’s rings while another frame is looked at, so its relaxed cells aren’t worked out again', () => {
    const a = sanitizeSettings({ ...DEFAULTS, mode: 'jigsaw', width: 200, height: 200 })
    const b = sanitizeSettings({ ...a, width: 240 })
    const rings = boundaryRings(a, null)
    boundaryRings(b, null)
    expect(boundaryRings(a, null)).toBe(rings)
  })

  it('names the limit when straight seams start with more nodes than it, as at Waves, rather than "of" it', () => {
    const d = freshDesign(sanitizeSettings({ ...DEFAULTS, mode: 'jigsaw', jigsawGrowth: 5, relaxRounds: 100 }))
    const nodes = nodeCount(d.state)
    expect(nodes).toBeGreaterThan(d.settings.maxNodes)
    expect(nodesReadout(nodes, d.settings.maxNodes)).toBe(`${nodes.toLocaleString()} (limit ${d.settings.maxNodes.toLocaleString()})`)
    expect(nodesReadout(900, 1000)).toBe('900 of 1,000')
    // Numbers and units stay together when a hint wraps.
    expect(formatLength(3, 'mm', 300, true)).toBe('3\u00a0mm')
    expect(formatSmall(0.001, 'mm', 300)).toBe('under 0.01\u00a0mm')
  })

  it('relaxes a new frame from the start while Auto relax is on, as a new cell count does', () => {
    const d = freshDesign(sanitizeSettings({ ...DEFAULTS, mode: 'jigsaw', relaxRounds: 300, autoRelax: true }))
    expect(planChange(d, { width: 240 }).design.settings.relaxRounds).toBe(0)
    expect(planChange(d, { shape: 'rect' }).design.settings.relaxRounds).toBe(0)
    const off = freshDesign(sanitizeSettings({ ...DEFAULTS, mode: 'jigsaw', relaxRounds: 300, autoRelax: false }))
    expect(planChange(off, { width: 240 }).design.settings.relaxRounds).toBe(300)
  })
})

describe('settings that reach growing lines', () => {
  const jigsaw = sanitizeSettings({ ...DEFAULTS, mode: 'jigsaw' })
  it('sends every setting the engine uses, Slide up to among them, and none that only change the look', () => {
    for (const patch of [{ slideReach: 20 }, { maxNodes: 900 }, { segmentLength: 1.5 }, { repelRadius: 9 }, { stepSize: 0.1 }, { randomness: 0.9 }, { seed: 5 }]) {
      expect(growthChanged(jigsaw, { ...jigsaw, ...patch }), JSON.stringify(patch)).toBe(true)
    }
    for (const patch of [{ lineColor: '#ff0000' }, { boardThickness: 6 }, { showNodes: true }, { stepsPerFrame: 9 }]) {
      expect(growthChanged(jigsaw, { ...jigsaw, ...patch }), JSON.stringify(patch)).toBe(false)
    }
    // Lines have no corners to slide.
    expect(growthChanged(DEFAULTS, { ...DEFAULTS, slideReach: 20 })).toBe(false)
  })
  it('counts a closed line’s last segment, back to its start', () => {
    const points = Float64Array.from([0, 0, 3, 0, 3, 4])
    expect(segmentTotal([{ closed: true, points }])).toBe(3)
    expect(segmentTotal([{ closed: false, points }, { closed: false, points: new Float64Array(0) }])).toBe(2)
  })
})
