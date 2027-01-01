// A design: its settings, an imported boundary if any, the start lines when they were drawn or imported,
// and the grown lines. Also the rules for what each change does to the growth, so the page and the tests
// agree. Plain TypeScript, no React.
import { autoTune, forNodes } from '../growth/autotune'
import { separateStarts } from '../growth/separate'
import { boundaryOf, type Boundary } from '../growth/boundary'
import type { GrowthParams, Hold, Joint, Strand } from '../growth/engine'
import { grownLength, JIGSAW_RECIPE, jigsawJoints, makeJigsaw, neighbours, pieceRings, type Jigsaw } from '../growth/jigsaw'
import { boxOf, ellipseRing, flat, pathLength, resample, signedArea, unflat, type Box, type Polygon, type Vec } from '../growth/geometry'
import { startPaths, type Path } from '../growth/seeds'
import { mapOutline, outlineRing, type Outline } from './outline'
import { LIMITS, marginMax, sanitizeSettings, scaledRange, type Settings } from './settings'

export type SizedBy = 'file' | 'css' | 'illustrator'
// An imported boundary, in millimetres on a page of the file's size. It scales with the sheet. curves: for each ring, its
// outline as drawn, for exports, or null where every side is straight (left out when all are, and in projects saved
// before 1.10.0).
export type Imported = { name: string; sized: SizedBy; width: number; height: number; rings: Polygon[]; curves?: (Outline | null)[] }
// joints: the jigsaw's corners, where seams' ends are tied together (none for lines). hold: the length the lines
// are held at once they've stopped growing, by Relax or the jigsaw's length limit (none while they grow).
export type GrowthState = { strands: Strand[]; step: number; joints?: Joint[]; hold?: Hold }
export type Design = { settings: Settings; imported: Imported | null; custom: Path[]; state: GrowthState }

// How far a ring's straight sides may be off the curves they're cut from, in mm, as in readSvgDrawing.
export const CURVE_TOLERANCE = 0.02

// The last few frames' rings, most recent last. The same frame gets the same rings, so its boundary and its
// relaxed cells are kept too: a change is planned against the frame before and after it, and Undo goes back to
// the frame before, without working the cells out again.
const ringCache: { key: string; imported: Imported | null; rings: Polygon[] }[] = []
const RINGS_KEPT = 6

// The Ellipse boundary: the oval that fits the sheet, inset by the margin.
export function ellipseOf(s: Settings): { cx: number; cy: number; rx: number; ry: number } {
  const m = Math.min(s.margin, marginMax(s))
  return { cx: s.width / 2, cy: s.height / 2, rx: Math.max(0.5, s.width / 2 - m), ry: Math.max(0.5, s.height / 2 - m) }
}

export function boundaryRings(s: Settings, imported: Imported | null): Polygon[] {
  const { width: w, height: h } = s
  const m = Math.min(s.margin, marginMax(s))
  const key = `${s.shape}|${w}|${h}|${m}`
  const at = ringCache.findIndex(e => e.key === key && e.imported === imported)
  if (at >= 0) { const [hit] = ringCache.splice(at, 1); ringCache.push(hit); return hit.rings }
  let rings: Polygon[]
  if (s.shape === 'imported' && imported) {
    const kx = w / imported.width, ky = h / imported.height
    // A sheet made larger would stretch the straight sides cut from the curves, and how far they are off with them: 0.6 mm
    // for a 24 px icon at 200 mm. So they're cut from the curves again, at the sheet's size.
    const curves = Math.max(kx, ky) > 1 ? boundaryCurves(s, imported) : []
    rings = imported.rings.map((ring, i) => (curves[i] ? outlineRing(curves[i], CURVE_TOLERANCE) : ring.map(([x, y]): Vec => [x * kx, y * ky])))
  } else if (s.shape === 'ellipse') {
    const { cx, cy, rx, ry } = ellipseOf(s)
    rings = [ellipseRing(cx, cy, rx, ry, Math.max(w, h) / 40_000)]
  } else rings = [[[m, m], [w - m, m], [w - m, h - m], [m, h - m]]]
  ringCache.push({ key, imported, rings })
  if (ringCache.length > RINGS_KEPT) ringCache.shift()
  return rings
}

// An imported boundary's outlines as drawn, at the sheet's size: one for each ring, null where every side is straight, or
// none at all when it has no curves.
export function boundaryCurves(s: Settings, imported: Imported | null): (Outline | null)[] {
  if (s.shape !== 'imported' || !imported?.curves) return []
  const kx = s.width / imported.width, ky = s.height / imported.height
  return imported.curves.map(outline => outline && mapOutline(outline, ([x, y]) => [x * kx, y * ky]))
}

export const boundaryOfDesign = (d: Pick<Design, 'settings' | 'imported'>): Boundary => boundaryOf(boundaryRings(d.settings, d.imported))

// The last few jigsaws cut, most recent last: a change is planned against the design before and after it, and
// Auto relax and Undo step between neighbouring rounds, so each is cut once.
type JigsawEntry = { key: string; boundary: Boundary; jigsaw: Jigsaw; paths: Path[] }
const jigsawCache: JigsawEntry[] = []
const JIGSAWS_KEPT = 6

// The jigsaw's pieces, seams and corners for the boundary and settings. The seed places the pieces.
export function jigsawOf(d: Pick<Design, 'settings' | 'imported'>): Jigsaw {
  return jigsawEntry(d).jigsaw
}
function jigsawEntry(d: Pick<Design, 'settings' | 'imported'>) {
  const s = d.settings
  const b = boundaryOfDesign(d)
  const rounds = s.relaxRounds
  const key = `${s.pieceCount}|${rounds}|${s.seed}`
  const at = jigsawCache.findIndex(e => e.key === key && e.boundary === b)
  if (at >= 0) { const [hit] = jigsawCache.splice(at, 1); jigsawCache.push(hit); return hit }
  const jigsaw = makeJigsaw(b, { count: s.pieceCount, rounds, seed: s.seed, minSeam: JIGSAW_RECIPE.minSeamPerPiece })
  const entry = { key, boundary: b, jigsaw, paths: jigsaw.seams.map(points => ({ closed: false, points })) }
  jigsawCache.push(entry)
  if (jigsawCache.length > JIGSAWS_KEPT) jigsawCache.shift()
  return entry
}

// The pieces next to each piece, for colouring them apart.
const nearCache = new WeakMap<Jigsaw, Set<number>[]>()
export function pieceNeighbours(j: Jigsaw): Set<number>[] {
  let near = nearCache.get(j)
  if (!near) nearCache.set(j, (near = neighbours(j)))
  return near
}

// Whether the lines' corners are the pieces' corners: the same seam ends meeting at each. A project saved by
// another version could cut its pieces differently from the same settings; then its seams and corners are kept,
// but no pieces are drawn from them.
const matchCache = new WeakMap<Joint[], { jigsaw: Jigsaw; matches: boolean }>()
export function jigsawMatches(d: Pick<Design, 'settings' | 'imported'>, joints: Joint[]): boolean {
  const j = jigsawOf(d)
  const hit = matchCache.get(joints)
  if (hit && hit.jigsaw === j) return hit.matches
  const groups = (list: { ends: number[] }[]) => list.map(g => [...g.ends].sort((a, b) => a - b).join(',')).sort().join(' ')
  const matches = groups(j.corners) === groups(joints)
  matchCache.set(joints, { jigsaw: j, matches })
  return matches
}

// Each piece's outline from the seams as they are now (null outside the jigsaw, or when the lines aren't its
// seams, as while a change is on its way to the worker, or their corners aren't its pieces' corners).
export function pieceOutlines(d: Pick<Design, 'settings' | 'imported'>, strands: Strand[], joints?: Joint[]): Polygon[][] | null {
  if (d.settings.mode !== 'jigsaw') return null
  const j = jigsawOf(d)
  if (j.seams.length !== strands.length || (joints && !jigsawMatches(d, joints))) return null
  return j.pieces.map(p => pieceRings(p, strands, j.outline))
}

let startCache: { key: string; boundary: Boundary; paths: Path[] } | null = null

// The lines growth starts from: a preset shape made from the settings, the drawn and imported lines, or the
// jigsaw's straight seams.
export function startOf(d: Pick<Design, 'settings' | 'imported' | 'custom'>): Path[] {
  const s = d.settings
  if (s.mode === 'jigsaw') return jigsawEntry(d).paths
  if (s.start === 'custom') return d.custom
  const b = boundaryOfDesign(d)
  const cells = { count: s.cellCount, size: s.cellSize, gap: s.cellGap, position: s.cellPosition }
  const key = s.start === 'cells' ? `cells|${cells.count}|${cells.size}|${cells.gap}|${cells.position}|${s.seed}` : `${s.start}|${s.startSize}|${s.startCount}|${s.start === 'circles' ? s.seed : 0}`
  if (startCache && startCache.key === key && startCache.boundary === b) return startCache.paths
  const paths = startPaths(s.start, b, s.startSize, s.startCount, s.seed, cells)
  startCache = { key, boundary: b, paths }
  return paths
}

// Start lines are spaced a little wider than the segment length, as the panel did, so growth begins calmly.
export function initialSpacing(s: Settings, b: Boundary): number {
  const span = Math.max(b.box[2] - b.box[0], b.box[3] - b.box[1], 1e-6)
  return Math.max(s.segmentLength * 1.35, span / 400)
}

export function strandOf(path: Path, spacing: number, b: Boundary): Strand {
  let points = resample(path.points, path.closed, spacing)
  // A tiny closed line still gets a few nodes, so it has room to grow.
  if (path.closed && points.length < 6) points = resample(path.points, true, Math.max(1e-6, pathLength(path.points, true) / 6))
  const inside = points.map(([x, y]): Vec => (b.empty || b.contains(x, y) ? [x, y] : b.closest(x, y)))
  return { closed: path.closed, points: flat(inside) }
}

// Start lines that touch, such as the cells of a Voronoi drawing, begin half a segment length apart, so they
// can move (see growth/separate.ts).
export function resetState(d: Pick<Design, 'settings' | 'imported' | 'custom'>): GrowthState {
  if (d.settings.mode === 'jigsaw') return jigsawState(d)
  const b = boundaryOfDesign(d)
  const spacing = initialSpacing(d.settings, b)
  return { strands: separateStarts(startOf(d).map(path => strandOf(path, spacing, b)), d.settings.segmentLength * 0.5), step: 0 }
}

// The jigsaw's seams, one node a segment length apart so they grow rather than burst (an edge longer than the
// split length would split at once on every seam), with their ends tied at the corners. Their ends stay exactly
// where the corners are, so the pieces close.
function jigsawState(d: Pick<Design, 'settings' | 'imported'>): GrowthState {
  const s = d.settings, j = jigsawOf(d)
  const strands = j.seams.map(seam => ({ closed: false, points: flat(resample(seam, false, s.segmentLength)) }))
  return { strands, step: 0, joints: jigsawJoints(j, s.corners === 'move', s.edgeCorners === 'slide') }
}

export function growthParams(s: Settings): GrowthParams {
  const base: GrowthParams = {
    maxNodes: s.maxNodes, segmentLength: s.segmentLength, repelRadius: s.repelRadius, repulsion: s.repulsion,
    alignment: s.alignment, attraction: s.attraction, stepSize: s.stepSize, randomness: s.randomness, seed: s.seed,
  }
  if (s.mode !== 'jigsaw') return base
  // The gap and the settle follow the repel radius, so they keep their look when Auto tune is off.
  // The seams stop growing at the length Max nodes stands for, so Growth decides how far they grow even when the
  // straight seams already have that many nodes (they'd otherwise keep stretching).
  return {
    ...base, randomSplits: true, jointSteer: JIGSAW_RECIPE.steer, minGap: JIGSAW_RECIPE.gapPerRepel * s.repelRadius, settleSteps: JIGSAW_RECIPE.settleSteps,
    maxLength: s.maxNodes * s.segmentLength * JIGSAW_RECIPE.nodeLength, slideLimit: s.slideReach,
  }
}

// Whether a settings change reaches the lines while they grow; anything else only changes how they're drawn.
export function growthChanged(before: Settings, after: Settings): boolean {
  const a = growthParams(before), b = growthParams(after)
  return (Object.keys({ ...a, ...b }) as (keyof GrowthParams)[]).some(k => a[k] !== b[k])
}

// The jigsaw's lengths for a finger width: repel radius two fingers, ten segment lengths to it.
export function fingerLengths(finger: number) {
  const repelRadius = JIGSAW_RECIPE.repelPerFinger * finger, segmentLength = repelRadius / JIGSAW_RECIPE.segmentsPerRepel
  return { repelRadius, segmentLength, stepSize: segmentLength * JIGSAW_RECIPE.stepPerSegment }
}

// The nodes the seams need to grow as far as Growth says, at this segment length.
export function jigsawNodes(d: Pick<Design, 'settings' | 'imported'>, segmentLength: number): number {
  const s = d.settings
  const nodes = Math.round(grownLength(jigsawOf(d), s.fingerWidth, s.jigsawGrowth) / (segmentLength * JIGSAW_RECIPE.nodeLength))
  return Math.min(LIMITS.maxNodes[1], Math.max(LIMITS.maxNodes[0], nodes))
}

// Auto tune for the jigsaw: the recipe for the finger width, and the nodes for the growth. Once Max nodes is set
// by hand it stays, until Growth is changed.
function jigsawTuned(d: Pick<Design, 'settings' | 'imported'>): Settings {
  const s = d.settings
  if (!s.autoTune) return s
  const lengths = fingerLengths(s.fingerWidth)
  const r = JIGSAW_RECIPE
  const maxNodes = s.autoNodes ? jigsawNodes(d, lengths.segmentLength) : s.maxNodes
  return sanitizeSettings({
    ...s, ...lengths, maxNodes, repulsion: r.repulsion, attraction: r.attraction, alignment: r.alignment, randomness: r.randomness,
    stepsPerFrame: maxNodes > 8000 ? 2 : maxNodes > 4000 ? 3 : 4, lineWidth: Math.max(0.05, s.fingerWidth * 0.05),
  })
}

// Auto tune: starting values for this boundary and start shape, as the panel chose them on Capture. Once Max
// nodes has been set by hand (autoNodes off), the lengths are scaled to suit it instead, so more nodes give
// finer, denser lines.
export const CELL_SEGMENTS = 7

export function tuned(d: Pick<Design, 'settings' | 'imported' | 'custom'>): Settings {
  const s = d.settings
  if (s.mode === 'jigsaw') return jigsawTuned(d)
  if (!s.autoTune) return s
  const b = boundaryOfDesign(d)
  const start = startOf(d)
  const box = boxOf([...b.rings, ...start.map(p => p.points)])
  const total = start.reduce((sum, p) => sum + pathLength(p.points, p.closed), 0)
  // Each cell of the Cells start grows as a line of its own, so it's tuned as one cell. Tuned on all of them
  // together, the panel's rules pick lengths so long that the cells only shrink. Small cells are tuned finer
  // still, at least CELL_SEGMENTS segment lengths across, with as many more nodes as keep the same look.
  const cells = s.start === 'cells' && start.length > 0
  let panel = autoTune(box, cells ? total / start.length : total, b.length, start.some(p => p.closed))
  if (cells) {
    const across = Math.sqrt(start.reduce((sum, p) => sum + Math.abs(signedArea(p.points)), 0) / start.length) / CELL_SEGMENTS
    if (panel.segmentLength > across) panel = forNodes(panel, Math.round(panel.maxNodes * (panel.segmentLength / across) ** 2))
  }
  const base = sanitizeSettings({ ...s, ...panel, lineWidth: Math.max(0.01, panel.lineWidth) })
  if (s.autoNodes) return base
  // Scaled from the lengths as kept within the sheet's ranges, which is what Auto tune really uses: a drawing
  // with a great deal of start line asks the panel's rules for far longer lengths than the ranges allow.
  // A hand-set Max nodes also keeps the Speed you chose.
  const t = forNodes({ ...panel, segmentLength: base.segmentLength, repelRadius: base.repelRadius, stepSize: base.stepSize, lineWidth: base.lineWidth }, s.maxNodes)
  return sanitizeSettings({ ...base, ...t, stepsPerFrame: s.stepsPerFrame, lineWidth: Math.max(0.01, t.lineWidth) })
}

export function freshDesign(settings: Settings, imported: Imported | null = null, custom: Path[] = []): Design {
  const base = { settings, imported, custom }
  const s = tuned(base)
  return { ...base, settings: s, state: resetState({ ...base, settings: s }) }
}

export const nodeCount = (state: GrowthState) => state.strands.reduce((sum, s) => sum + s.points.length / 2, 0)
// Segments between neighbouring nodes: a closed line has as many as nodes, an open one has one fewer.
export const segmentTotal = (strands: Strand[]) => strands.reduce((sum, s) => sum + Math.max(0, s.points.length / 2 - (s.closed ? 0 : 1)), 0)
export const lineLength = (strands: Strand[]) => strands.reduce((sum, s) => {
  const p = s.points, n = p.length / 2
  let total = 0
  for (let i = 0; i < (s.closed ? n : n - 1); i++) {
    const j = (i + 1) % n
    total += Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1])
  }
  return sum + total
}, 0)

// ---------- What a change does ----------

const SHEET = ['width', 'height', 'margin'] as const
const START = ['start', 'startSize', 'startCount', 'cellCount', 'cellSize', 'cellGap', 'cellPosition'] as const
// A jigsaw's pieces come from these and the sheet, so a change cuts new pieces and starts again.
const PIECES = ['pieceCount', 'corners', 'edgeCorners'] as const
// The rounds the cells relax: a change only cuts new pieces when the rounds it comes to differ (past the most
// rounds, more change nothing).
const RELAX = ['relaxRounds'] as const
// Starts the seed places, so a new seed makes a new start.
const SEEDED = ['circles', 'cells']
export const seedPlacesStart = (s: Pick<Settings, 'mode' | 'start'>) => s.mode === 'lines' && SEEDED.includes(s.start)

export type Plan = { design: Design; discards: boolean }

// Maps points from one box to another, then brings any that fall outside the new boundary to its edge.
function mapPoints(points: Float64Array, from: Box, to: Box, b: Boundary): Float64Array {
  const kx = (to[2] - to[0]) / Math.max(1e-9, from[2] - from[0]), ky = (to[3] - to[1]) / Math.max(1e-9, from[3] - from[1])
  const out = new Float64Array(points.length)
  for (let i = 0; i < points.length; i += 2) {
    let x = to[0] + (points[i] - from[0]) * kx, y = to[1] + (points[i + 1] - from[1]) * ky
    if (!b.empty && !b.contains(x, y)) [x, y] = b.closest(x, y)
    out[i] = x; out[i + 1] = y
  }
  return out
}

// The next design after a settings change. A new boundary shape or start shape starts the growth again
// (discards is true when that loses grown lines); a new size or margin carries the grown lines along.
export function planChange(d: Design, patch: Partial<Settings>, imported: Imported | null = d.imported): Plan {
  const s = d.settings
  const next = sanitizeSettings({ ...s, ...patch })
  // How far corners slide along the frame is a share of the finger width, so it follows a new finger width.
  if (next.fingerWidth !== s.fingerWidth && patch.slideReach === undefined) next.slideReach = Math.min(LIMITS.slideReach[1], Math.max(LIMITS.slideReach[0], s.slideReach * next.fingerWidth / s.fingerWidth))
  const grown = d.state.step > 0
  const shapeChanged = next.shape !== s.shape || imported !== d.imported
  const sheetChanged = SHEET.some(k => next[k] !== s[k])
  const jigsaw = next.mode === 'jigsaw'
  // A new frame relaxes its cells from the start while Auto relax is on, as a new cell count does, rather than
  // working out at once every round the old frame had relaxed.
  if (jigsaw && next.autoRelax && patch.relaxRounds === undefined && (sheetChanged || shapeChanged)) next.relaxRounds = 0
  const startChanged = next.mode !== s.mode || (jigsaw
    ? PIECES.some(k => next[k] !== s[k]) || next.seed !== s.seed || sheetChanged ||
      RELAX.some(k => next[k] !== s[k])
    : START.some(k => next[k] !== s[k]) || (SEEDED.includes(next.start) && next.seed !== s.seed))
  const base = { settings: next, imported, custom: d.custom }
  // A jigsaw's finger width sets its lengths and Growth its nodes, live, on grown seams too. Without Auto tune the
  // finger width still sets the lengths, so it always means the same thing.
  if (jigsaw && !startChanged && !shapeChanged && (next.fingerWidth !== s.fingerWidth || next.jigsawGrowth !== s.jigsawGrowth)) {
    if (next.jigsawGrowth !== s.jigsawGrowth) next.autoNodes = true
    if (next.autoTune) return { design: { ...d, settings: tuned(base) }, discards: false }
    // Without Auto tune, Growth still sets Max nodes, at the segment length you have.
    const lengths = next.fingerWidth !== s.fingerWidth ? sanitizeSettings({ ...next, ...fingerLengths(next.fingerWidth) }) : next
    const settings = next.jigsawGrowth !== s.jigsawGrowth
      ? sanitizeSettings({ ...lengths, maxNodes: jigsawNodes({ settings: lengths, imported }, lengths.segmentLength) }) : lengths
    return { design: { ...d, settings }, discards: false }
  }
  // Turning Auto tune on tunes now, as the panel did, Max nodes included, but keeps the lines grown so far.
  if (next.autoTune && !s.autoTune) { next.autoNodes = true; if (!shapeChanged && !startChanged) return { design: { ...d, settings: tuned(base) }, discards: false } }
  // With Auto tune on, Max nodes set by hand stays, and the lengths follow it. The lines grown so far keep
  // growing with the new lengths.
  if (next.autoTune && patch.maxNodes !== undefined && next.maxNodes !== s.maxNodes && !shapeChanged && !startChanged) {
    next.autoNodes = false
    return { design: { ...d, settings: tuned(base) }, discards: false }
  }
  if (shapeChanged || startChanged) {
    const settings = tuned(base)
    return { design: { ...base, settings, state: resetState({ ...base, settings }) }, discards: grown }
  }
  if (sheetChanged) {
    const from = boundaryOfDesign(d), toB = boundaryOfDesign(base)
    const custom = d.custom.map(p => ({ closed: p.closed, points: unflat(mapPoints(flat(p.points), from.box, toB.box, toB)) }))
    const moved = { ...base, custom }
    const settings = grown ? (next.autoTune ? { ...next, ...pickScaled(tuned(moved)) } : clampScaled(next)) : tuned(moved)
    if (!grown) return { design: { ...moved, settings, state: resetState({ ...moved, settings }) }, discards: false }
    const strands = d.state.strands.map(st => ({ closed: st.closed, points: mapPoints(st.points, from.box, toB.box, toB) }))
    return { design: { ...moved, settings, state: { strands, step: d.state.step } }, discards: false }
  }
  return { design: { ...d, settings: next }, discards: false }
}

// While lines are grown, a new size keeps the node budget and look, and only rescales the lengths.
const pickScaled = (s: Settings) => ({ segmentLength: s.segmentLength, repelRadius: s.repelRadius, stepSize: s.stepSize, lineWidth: s.lineWidth })
const clampScaled = (s: Settings): Settings => {
  const out = { ...s }
  for (const key of ['segmentLength', 'repelRadius', 'stepSize'] as const) {
    const [lo, hi] = scaledRange(key, s)
    out[key] = Math.min(hi, Math.max(lo, s[key]))
  }
  return out
}

// ---------- Drawing and erasing lines ----------

// Adds a line to the start and to the growth, so it grows from where it is.
export function addLine(d: Design, path: Path): Design {
  // A jigsaw's lines are its seams, tied at the corners: drawing would untie them.
  if (d.settings.mode === 'jigsaw') return d
  const b = boundaryOfDesign(d)
  const custom = [...startOf(d), path]
  const strand = strandOf(path, initialSpacing(d.settings, b), b)
  return { ...d, settings: { ...d.settings, start: 'custom' }, custom, state: { ...d.state, strands: [...d.state.strands, strand] } }
}

export function removeLine(d: Design, index: number): Design {
  if (d.settings.mode === 'jigsaw') return d
  const custom = startOf(d).filter((_, i) => i !== index)
  return { ...d, settings: { ...d.settings, start: 'custom' }, custom, state: { ...d.state, strands: d.state.strands.filter((_, i) => i !== index) } }
}
