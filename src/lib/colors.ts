// Each line's own colour, from a gradient, by where the line starts. A line keeps its colour as it grows, and a
// cell of the Cells start keeps its place in the rainbow however far it spreads. The gradient runs from the line
// whose middle is furthest back along the direction to the one furthest forward, so the first and last lines
// take its two end colours.
import type { Path } from '../growth/seeds'
import { centroid, type Vec } from '../growth/geometry'
import type { GradientName, Settings } from './settings'

export const GRADIENTS: Record<Exclude<GradientName, 'custom'>, string[]> = {
  // Purple and blue, through cyan, green and yellow, to orange and red: Apple's system colours, bright all the way.
  rainbow: ['#af52de', '#5e5ce6', '#0a84ff', '#32ade6', '#34c759', '#ffcc00', '#ff9500', '#ff3b30'],
  sunset: ['#3b1c6e', '#9b2d8f', '#e5466b', '#f7883a', '#fcd45b'],
  ocean: ['#0d2b5e', '#1460aa', '#1d9fd0', '#4fd1c5', '#c6f3e3'],
  // The scientific colour map: even steps of lightness, readable in greyscale and by most colour-blind readers.
  viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
}

type ColorSettings = Pick<Settings, 'colors' | 'gradient' | 'gradientAngle' | 'gradientFrom' | 'gradientTo'> & Partial<Pick<Settings, 'mode'>>

export const gradientStops = (s: ColorSettings): string[] => s.gradient === 'custom' ? [s.gradientFrom, s.gradientTo] : GRADIENTS[s.gradient]

const channels = (hex: string): [number, number, number] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
const hex2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')

// The colour a fraction t of the way along evenly spaced stops.
export function colorAt(stops: string[], t: number): string {
  if (stops.length === 1) return stops[0]
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0.5)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x)), f = x - i
  const a = channels(stops[i]), b = channels(stops[i + 1])
  return `#${a.map((v, k) => hex2(v + (b[k] - v) * f)).join('')}`
}

// Where a line is, for its colour: the middle of a closed line's area, or the average of an open line's points.
export function middleOf(path: Path): Vec {
  if (path.closed && path.points.length >= 3) return centroid(path.points)
  const n = Math.max(1, path.points.length)
  return [path.points.reduce((sum, p) => sum + p[0], 0) / n, path.points.reduce((sum, p) => sum + p[1], 0) / n]
}

// The colour of each of `count` lines, line i grown from start line i, or null when every line has the one
// colour. A line with no start line to go by, as a project from another version may have, takes the middle colour.
// A jigsaw's seams are shared by two pieces, so they keep the one line colour; its pieces take the colours instead.
export function lineColors(s: ColorSettings, start: Path[], count: number): string[] | null {
  if (s.colors !== 'gradient' || s.mode === 'jigsaw') return null
  return alongGradient(s, start.map(middleOf), count)
}

// Colours from the gradient for points, by how far each is along its angle; past the points, the middle colour.
function alongGradient(s: ColorSettings, points: Vec[], count: number): string[] {
  const stops = gradientStops(s)
  const a = (s.gradientAngle * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a)
  const along = points.map(([x, y]) => x * ux + y * uy)
  let lo = Infinity, hi = -Infinity
  for (const v of along) { if (v < lo) lo = v; if (v > hi) hi = v }
  const span = hi - lo
  return Array.from({ length: count }, (_, i) => colorAt(stops, i < along.length && span > 1e-9 ? (along[i] - lo) / span : 0.5))
}

// Each jigsaw piece's fill: its own soft colour, apart from its neighbours'; the gradient's colour where it sits;
// or the fill colour. sites: each piece's point; near: the pieces next to each.
export function pieceColors(s: ColorSettings & Pick<Settings, 'fillColor'>, sites: Vec[], near: Set<number>[]): string[] {
  if (s.colors === 'soft') return softColors(sites.length, near)
  if (s.colors === 'gradient') return alongGradient(s, sites, sites.length)
  return sites.map(() => s.fillColor)
}

// A CSS gradient of the stops, for the swatch on the Style tab.
export const gradientCss = (s: ColorSettings) => `linear-gradient(90deg, ${gradientStops(s).join(', ')})`

// A soft colour from OKLCH (lightness 0–1, chroma, hue in degrees) as sRGB hex, so SVG, DXF readers and
// Illustrator all read it. Chroma is lowered until the colour fits in sRGB.
export function oklchHex(l: number, c: number, h: number): string {
  for (let chroma = c; ; chroma *= 0.9) {
    const a = chroma * Math.cos((h * Math.PI) / 180), b = chroma * Math.sin((h * Math.PI) / 180)
    const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
    const rgb = [
      4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
      -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
      -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
    ]
    if (rgb.every(v => v >= -1e-4 && v <= 1 + 1e-4) || chroma < 1e-3) {
      const gamma = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055 }
      return `#${rgb.map(v => hex2(gamma(v) * 255)).join('')}`
    }
  }
}

export const SOFT_LIGHTNESS = 0.86
export const SOFT_CHROMA = 0.075
const SOFT_STEP = 0.06 // the darker of the two lightness levels

// A soft colour of its own for each of `count` items, one hue each, spread evenly round the wheel. Items that touch
// (near[i]: the items next to item i) get hues as far apart as possible, and two lightness levels alternate between
// neighbours, so every piece of a jigsaw stands apart from the pieces round it while the whole stays gentle.
export function softColors(count: number, near: Set<number>[] = []): string[] {
  const free = Array.from({ length: count }, (_, k) => (k * 360) / Math.max(1, count))
  const hue = new Array<number>(count).fill(NaN), level = new Array<number>(count).fill(0)
  const dist = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d) }
  const links = (i: number) => near[i] ?? new Set<number>()
  // Most-connected first, then outward through neighbours, so the tightest spots choose early.
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => links(b).size - links(a).size || a - b)
  const seen = new Set<number>()
  for (const root of order) {
    if (seen.has(root)) continue
    const queue = [root]
    seen.add(root)
    while (queue.length) {
      const i = queue.shift()!
      let best = 0, bestScore = -1
      free.forEach((h, k) => {
        let score = 360
        for (const m of links(i)) if (!Number.isNaN(hue[m])) score = Math.min(score, dist(h, hue[m]))
        if (score > bestScore + 1e-9) { bestScore = score; best = k }
      })
      hue[i] = free.splice(best, 1)[0]
      const used = new Set([...links(i)].filter(m => !Number.isNaN(hue[m])).map(m => level[m]))
      level[i] = used.has(0) && !used.has(1) ? 1 : 0
      for (const m of [...links(i)].sort((a, b) => a - b)) if (!seen.has(m)) { seen.add(m); queue.push(m) }
    }
  }
  return hue.map((h, i) => oklchHex(SOFT_LIGHTNESS - level[i] * SOFT_STEP, SOFT_CHROMA, h))
}
