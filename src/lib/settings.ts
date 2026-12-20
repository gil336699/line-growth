// Every setting of a design, its default, and the range it may take. Lengths are millimetres.
import { SIM_RANGE, SIM_SPAN } from '../growth/autotune'
import { CELL_POSITIONS, type CellPosition } from '../growth/cells'
import { MAX_RELAX_ROUNDS } from '../growth/jigsaw'
import type { StartShape } from '../growth/seeds'
import type { Units } from './units'

export type BoundaryShape = 'rect' | 'ellipse' | 'imported'
// Lines: grow from a start shape. Jigsaw: cut the boundary into pieces and grow the seams between them.
export type Mode = 'lines' | 'jigsaw'
// Where three or more jigsaw pieces meet: the point moves with its seams, or stays where the Voronoi put it.
export type Corners = 'move' | 'fixed'
// Where a seam meets the frame: the point slides along the frame as the seams relax, or stays where the Voronoi put it.
export type EdgeCorners = 'slide' | 'fixed'
// One colour for every line, each line its own colour from a gradient by where the line starts, or (jigsaw)
// each piece its own soft colour, different from its neighbours'.
export type ColorMode = 'one' | 'gradient' | 'soft'
export type GradientName = 'rainbow' | 'sunset' | 'ocean' | 'viridis' | 'custom'

export type Settings = {
  mode: Mode
  // Sheet and boundary
  units: Units; width: number; height: number; dpi: number
  shape: BoundaryShape; margin: number
  // Start. The Cells start has its own count, and its size and gap in percent (see growth/cells.ts).
  start: StartShape; startSize: number; startCount: number
  cellCount: number; cellSize: number; cellGap: number; cellPosition: CellPosition
  // Jigsaw: how many cells (pieces), how many rounds their points have relaxed (relaxRounds), whether Auto relax
  // keeps relaxing them, a round at a time, until they settle (autoRelax), whether inside corners move and edge corners slide (and how far, mm), the finger width the seams grow to (mm), how far they grow
  // (percent: 0 barely, 100 fills the shape), and the board's thickness (mm), which the measurements check the
  // narrowest gap against.
  pieceCount: number; autoRelax: boolean; relaxRounds: number; corners: Corners; edgeCorners: EdgeCorners; slideReach: number; fingerWidth: number; jigsawGrowth: number; boardThickness: number
  // Growth. autoNodes: Auto tune picks Max nodes too; once Max nodes is set by hand, Auto tune keeps it and
  // scales the lengths to suit it.
  autoTune: boolean; autoNodes: boolean
  maxNodes: number; stepsPerFrame: number
  segmentLength: number; repelRadius: number; repulsion: number; alignment: number; attraction: number; stepSize: number
  randomness: number; seed: number
  // Style. fill: the inside of each closed line is filled with fillColor, for a two-tone pattern.
  lineWidth: number; lineColor: string; background: string; fill: boolean; fillColor: string
  // colors 'gradient': each line, its fill and its nodes take the gradient's colour where the line starts, along
  // gradientAngle (degrees clockwise from left to right). 'custom' runs from gradientFrom to gradientTo.
  colors: ColorMode; gradient: GradientName; gradientAngle: number; gradientFrom: string; gradientTo: string
  showBoundary: boolean; showNodes: boolean
  // Export
  smoothCurves: boolean; transparentPng: boolean
}

export const DEFAULTS: Settings = {
  mode: 'lines',
  units: 'mm', width: 200, height: 200, dpi: 300,
  shape: 'ellipse', margin: 5,
  start: 'circle', startSize: 15, startCount: 5,
  cellCount: 30, cellSize: 100, cellGap: 10, cellPosition: 'center',
  pieceCount: 40, autoRelax: true, relaxRounds: 0, corners: 'move', edgeCorners: 'slide', slideReach: 5.5, fingerWidth: 5.5, jigsawGrowth: 25, boardThickness: 3,
  autoTune: true, autoNodes: true,
  // Auto tune replaces these for the default sheet; they are what it picks for a 200 mm circle.
  maxNodes: 2160, stepsPerFrame: 2, segmentLength: 2.78, repelRadius: 7.22, repulsion: 1.07, alignment: 0.49, attraction: 0.47, stepSize: 0.25,
  randomness: 0.25, seed: 1,
  lineWidth: 0.3, lineColor: '#1d1d1f', background: '#ffffff', fill: false, fillColor: '#1d1d1f',
  colors: 'one', gradient: 'rainbow', gradientAngle: 0, gradientFrom: '#0a84ff', gradientTo: '#ff375f',
  showBoundary: true, showNodes: false,
  smoothCurves: true, transparentPng: false,
}

// Alignment goes past the panel's 1.5 in the jigsaw, whose finely divided seams need it to stay smooth.
export const JIGSAW_ALIGNMENT_MAX = 4

export const LIMITS = {
  width: [10, 5000], height: [10, 5000], dpi: [30, 1200],
  startSize: [1, 100], startCount: [1, 50],
  cellCount: [2, 200], cellSize: [10, 100], cellGap: [0, 50], gradientAngle: [0, 359],
  pieceCount: [2, 400], relaxRounds: [0, MAX_RELAX_ROUNDS], fingerWidth: [0.5, 100], slideReach: [0.1, 200], jigsawGrowth: [0, 100], boardThickness: [0.1, 50],
  maxNodes: [40, 100_000], stepsPerFrame: [1, 30],
  repulsion: SIM_RANGE.repulsion, alignment: [0, JIGSAW_ALIGNMENT_MAX], attraction: SIM_RANGE.attraction,
  randomness: [0, 1], seed: [1, 999_999], lineWidth: [0.01, 20],
} as const

// Lengths that scale with the sheet: the Illustrator panel's ranges in its 1,200-unit space. A jigsaw's seams
// repel twice the finger width, so its repel radius may reach an eighth of the sheet, for chunky fingers on a
// small board.
export type ScaledKey = 'segmentLength' | 'repelRadius' | 'stepSize'
export const scaledRange = (key: ScaledKey, s: Pick<Settings, 'width' | 'height'> & { mode?: Mode }): [number, number] => {
  const span = Math.max(s.width, s.height)
  const hi = (SIM_RANGE[key][1] * span) / SIM_SPAN
  return [(SIM_RANGE[key][0] * span) / SIM_SPAN, key === 'repelRadius' && s.mode === 'jigsaw' ? Math.max(hi, span / 8) : hi]
}
export const alignmentMax = (s: Pick<Settings, 'mode'>) => s.mode === 'jigsaw' ? JIGSAW_ALIGNMENT_MAX : SIM_RANGE.alignment[1]
// The finger width a jigsaw can have on this sheet: half the repel radius's range.
export const fingerRange = (s: Pick<Settings, 'width' | 'height'>): [number, number] => {
  const [lo, hi] = scaledRange('repelRadius', { ...s, mode: 'jigsaw' })
  return [Math.max(LIMITS.fingerWidth[0], lo / 2), Math.min(LIMITS.fingerWidth[1], hi / 2)]
}
export const marginMax = (s: Pick<Settings, 'width' | 'height'>) => Math.min(s.width, s.height) / 4

const CHOICES = {
  mode: ['lines', 'jigsaw'],
  corners: ['move', 'fixed'],
  edgeCorners: ['slide', 'fixed'],
  units: ['mm', 'in', 'pt', 'px'],
  shape: ['rect', 'ellipse', 'imported'],
  start: ['circle', 'line', 'circles', 'cells', 'outline', 'custom'],
  cellPosition: CELL_POSITIONS,
  colors: ['one', 'gradient', 'soft'],
  gradient: ['rainbow', 'sunset', 'ocean', 'viridis', 'custom'],
} as const

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))

// Settings from a file or the last session: unknown keys are dropped, missing ones take their default and
// out-of-range numbers are brought into range.
export function sanitizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const s: Settings = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const value = r[key], base = DEFAULTS[key]
    if (typeof base === 'number' && typeof value === 'number' && Number.isFinite(value)) (s as Record<string, unknown>)[key] = value
    else if (typeof base === 'boolean' && typeof value === 'boolean') (s as Record<string, unknown>)[key] = value
    else if (typeof base === 'string' && typeof value === 'string') (s as Record<string, unknown>)[key] = value
  }
  for (const [key, list] of Object.entries(CHOICES)) {
    if (!(list as readonly string[]).includes(s[key as keyof typeof CHOICES])) (s as Record<string, unknown>)[key] = DEFAULTS[key as keyof typeof CHOICES]
  }
  for (const [key, range] of Object.entries(LIMITS)) (s as Record<string, unknown>)[key] = clamp(s[key as keyof typeof LIMITS] as number, range)
  s.maxNodes = Math.round(s.maxNodes); s.stepsPerFrame = Math.round(s.stepsPerFrame); s.startCount = Math.round(s.startCount); s.seed = Math.round(s.seed)
  s.cellCount = Math.round(s.cellCount); s.pieceCount = Math.round(s.pieceCount); s.relaxRounds = Math.round(s.relaxRounds)
  s.margin = clamp(s.margin, [0, marginMax(s)])
  for (const key of ['segmentLength', 'repelRadius', 'stepSize'] as const) s[key] = clamp(s[key], scaledRange(key, s))
  s.alignment = clamp(s.alignment, [0, alignmentMax(s)])
  s.fingerWidth = clamp(s.fingerWidth, fingerRange(s))
  // Soft piece colours belong to the jigsaw; lines take the gradient instead.
  if (s.colors === 'soft' && s.mode !== 'jigsaw') s.colors = 'gradient'
  for (const key of ['lineColor', 'background', 'fillColor', 'gradientFrom', 'gradientTo'] as const) if (!/^#[0-9a-f]{6}$/i.test(s[key])) s[key] = DEFAULTS[key]
  return s
}
