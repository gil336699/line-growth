// Project files: the settings, any imported boundary, the start lines and every grown node, so a design
// reopens exactly as it was and keeps growing the same way. Numbers are stored in full, which keeps a
// reopened run bit for bit the same as one that never stopped.
import type { Joint, Strand } from '../growth/engine'
import type { Polygon, Vec } from '../growth/geometry'
import type { Path } from '../growth/seeds'
import { jigsawMatches, jigsawOf, resetState, type Design, type Imported, type SizedBy } from './design'
import { jigsawJoints } from '../growth/jigsaw'
import type { Outline, Side } from './outline'
import { sanitizeSettings } from './settings'

export const SCHEMA = 'line-growth/project'
export const VERSION = 1
export const EXTENSION = '.linegrowth.json'
export class ProjectError extends Error {}

const pairs = (points: Vec[]) => points.flatMap(([x, y]) => [x, y])

export function serializeProject(d: Design): string {
  return JSON.stringify({
    schema: SCHEMA,
    version: VERSION,
    settings: d.settings,
    imported: d.imported && {
      name: d.imported.name, sized: d.imported.sized, width: d.imported.width, height: d.imported.height, rings: d.imported.rings.map(pairs),
      ...(d.imported.curves ? { curves: d.imported.curves } : {}),
    },
    start: d.custom.map(p => ({ closed: p.closed, points: pairs(p.points) })),
    growth: {
      step: d.state.step, lines: d.state.strands.map(s => ({ closed: s.closed, points: Array.from(s.points) })),
      ...(d.state.joints ? { joints: d.state.joints } : {}),
      ...(d.state.hold ? { hold: d.state.hold } : {}),
    },
  })
}

const isNumbers = (v: unknown): v is number[] => Array.isArray(v) && v.length % 2 === 0 && v.every(n => typeof n === 'number' && Number.isFinite(n))
const toVecs = (v: number[]): Vec[] => { const out: Vec[] = []; for (let i = 0; i < v.length; i += 2) out.push([v[i], v[i + 1]]); return out }

function readLines(raw: unknown, what: string): { closed: boolean; points: number[] }[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new ProjectError(`The ${what} in this project file are damaged.`)
  return raw.map(line => {
    const l = line as { closed?: unknown; points?: unknown }
    if (!l || typeof l !== 'object' || !isNumbers(l.points)) throw new ProjectError(`The ${what} in this project file are damaged.`)
    return { closed: Boolean(l.closed), points: l.points }
  })
}

// An imported boundary's outlines as drawn: one for each ring, or null. They only make exports smoother, so if they're
// damaged the rings are used alone, as for a file from before 1.10.0.
function readCurves(raw: unknown, rings: number): (Outline | null)[] | undefined {
  const good = (o: Outline | null) => o === null || (isNumbers(o?.start) && o.start.length === 2 && Array.isArray(o.sides) && o.sides.length > 0
    && o.sides.every((side: Side) => isNumbers(side) && (side.length === 2 || side.length === 6))
    && o.sides[o.sides.length - 1].slice(-2).every((v, i) => v === o.start[i]))
  return Array.isArray(raw) && raw.length === rings && raw.every(good) ? raw as (Outline | null)[] : undefined
}

// A jigsaw's joints: each a list of line ends (line × 2, + 1 for its last node) that stay together, fixed or free,
// and for a corner on the boundary the way into the shape and whether it slides along the boundary. Any that name a line the file doesn't have are damaged.
function readJoints(raw: unknown, lines: number): Joint[] | null {
  if (raw === undefined) return null
  const damaged = () => new ProjectError('The jigsaw corners in this project file are damaged.')
  if (!Array.isArray(raw)) throw damaged()
  return raw.map(item => {
    const j = item as { ends?: unknown; fixed?: unknown; normal?: unknown; slide?: unknown; home?: unknown }
    if (!j || typeof j !== 'object' || !Array.isArray(j.ends) || !j.ends.length) throw damaged()
    const ends = j.ends.map(e => {
      if (!Number.isInteger(e) || (e as number) < 0 || (e as number) >= lines * 2) throw damaged()
      return e as number
    })
    const pair = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && Number.isFinite(n)) ? [v[0], v[1]] as [number, number] : undefined
    const normal = pair(j.normal), home = pair(j.home)
    if (!normal) return { ends, fixed: Boolean(j.fixed) }
    if (j.slide !== true || j.fixed) return { ends, fixed: Boolean(j.fixed), normal }
    return home ? { ends, fixed: false, normal, slide: true, home } : { ends, fixed: false, normal, slide: true }
  })
}

// note: something to tell the user about how the file opened.
export function parseProject(text: string): Design & { note?: string } {
  let data: Record<string, unknown>
  try { data = JSON.parse(text) } catch { throw new ProjectError('This file is not a Line Growth project (it isn’t valid JSON).') }
  if (!data || typeof data !== 'object' || data.schema !== SCHEMA) throw new ProjectError('This file is not a Line Growth project.')
  if (typeof data.version !== 'number' || data.version > VERSION) throw new ProjectError('This project was made by a newer version of Line Growth. Update the app to open it.')
  let settings = sanitizeSettings(data.settings)
  // Files from before edge corners could slide kept them fixed, and their saved corners say so.
  if (!(data.settings && typeof data.settings === 'object' && 'edgeCorners' in data.settings)) settings = { ...settings, edgeCorners: 'fixed' }
  let imported: Imported | null = null
  const im = data.imported as Record<string, unknown> | null | undefined
  if (im && typeof im === 'object') {
    const rings = Array.isArray(im.rings) && im.rings.every(isNumbers) ? (im.rings as number[][]).map(toVecs).filter(r => r.length >= 3) as Polygon[] : []
    const width = Number(im.width), height = Number(im.height)
    if (rings.length && width > 0 && height > 0) {
      const sized: SizedBy = im.sized === 'file' || im.sized === 'illustrator' ? im.sized : 'css'
      const curves = rings.length === (im.rings as unknown[]).length ? readCurves(im.curves, rings.length) : undefined
      imported = { name: typeof im.name === 'string' ? im.name : 'imported shape', sized, width, height, rings, ...(curves ? { curves } : {}) }
    }
  }
  if (settings.shape === 'imported' && !imported) settings = { ...settings, shape: 'rect' }
  const custom: Path[] = readLines(data.start, 'start lines').map(l => ({ closed: l.closed, points: toVecs(l.points) }))
  const growth = data.growth as { step?: unknown; lines?: unknown; joints?: unknown; hold?: unknown } | undefined
  const base = { settings, imported, custom }
  const lines = readLines(growth?.lines, 'grown lines')
  const strands: Strand[] = lines.map(l => ({ closed: l.closed, points: Float64Array.from(l.points) }))
  const step = typeof growth?.step === 'number' && growth.step >= 0 ? Math.floor(growth.step) : 0
  if (!strands.length) return { ...base, state: resetState(base) }
  let joints = readJoints(growth?.joints, strands.length)
  if (settings.mode === 'jigsaw' && !joints) {
    // A jigsaw saved without its corners: they come from the pieces when the seams match them, else it starts again.
    const j = jigsawOf(base)
    if (j.seams.length !== strands.length) return { ...base, state: resetState(base) }
    joints = jigsawJoints(j, settings.corners === 'move', settings.edgeCorners === 'slide')
  }
  // The length lines that stopped growing are held at; older files have none, and the lines take it up again.
  const h = growth?.hold as { length?: unknown; relax?: unknown } | undefined
  const hold = h && typeof h.length === 'number' && Number.isFinite(h.length) && h.length > 0 ? { length: h.length, relax: h.relax === true } : undefined
  const note = settings.mode === 'jigsaw' && joints && !(jigsawOf(base).seams.length === strands.length && jigsawMatches(base, joints))
    ? 'Its pieces come out differently in this version of Line Growth, so they aren’t filled or measured. The seams and the Laser SVG are as saved.' : undefined
  return { ...base, state: { strands, step, ...(joints ? { joints } : {}), ...(hold ? { hold } : {}) }, ...(note ? { note } : {}) }
}
