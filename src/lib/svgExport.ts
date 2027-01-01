// SVG at real size, for Illustrator, plotters and laser software. The page is the sheet, so a design that
// came from an Illustrator file lines up with the original artwork when pasted in place in it (File › Place would
// size the drawing to its own lines, not the page, and put it where it's dropped).
// Like every export, it holds what the view shows: the lines, plus the boundary and nodes when they're on.
import type { Strand } from '../growth/engine'
import { signedArea, type Polygon } from '../growth/geometry'
import { num } from './format'
import { frameCuts } from './frame'
import { ontoOutlines, outlinePath, type Outline } from './outline'
import { MAX_PATH_SEGMENTS, pieceRanges, segmentCount } from './pieces'
import type { Piece } from './render'
import type { Settings } from './settings'
import { smoothSegments } from './smooth'
import { BOUNDARY_COLOR, boundaryWidth, nodeRadius } from './style'

function sizeAttributes(s: Settings): string {
  if (s.units === 'in') return `width="${num(s.width / 25.4, 4)}in" height="${num(s.height / 25.4, 4)}in"`
  if (s.units === 'pt') return `width="${num((s.width / 25.4) * 72, 3)}pt" height="${num((s.height / 25.4) * 72, 3)}pt"`
  if (s.units === 'px') return `width="${Math.round((s.width / 25.4) * s.dpi)}" height="${Math.round((s.height / 25.4) * s.dpi)}"`
  return `width="${num(s.width)}mm" height="${num(s.height)}mm"`
}

export function strandPath(strand: Strand, smooth: boolean): string {
  const p = strand.points, n = p.length / 2
  if (n === 0) return ''
  let d = `M${num(p[0])} ${num(p[1])}`
  if (smooth && n > 2) {
    for (const [a, b, c, e, x, y] of smoothSegments(strand)) d += `C${num(a)} ${num(b)} ${num(c)} ${num(e)} ${num(x)} ${num(y)}`
    return strand.closed ? `${d}Z` : d
  }
  for (let i = 1; i < n; i++) d += `L${num(p[i * 2])} ${num(p[i * 2 + 1])}`
  return strand.closed ? `${d}Z` : d
}

export { MAX_PATH_SEGMENTS } from './pieces'

// A line's path data, in pieces when it's too long for one path in Illustrator. Each piece starts at the node where
// the one before it ends, written the same way, so they join exactly; a split closed line's last piece ends at its
// start.
export function strandPaths(strand: Strand, smooth: boolean, max = MAX_PATH_SEGMENTS): string[] {
  const p = strand.points, n = p.length / 2
  if (n === 0) return []
  const ranges = pieceRanges(segmentCount(n, strand.closed), max)
  if (ranges.length === 1) return [strandPath(strand, smooth)]
  const cubics = smooth && n > 2 ? smoothSegments(strand) : null
  const node = (i: number) => { const k = i % n; return `${num(p[k * 2])} ${num(p[k * 2 + 1])}` }
  return ranges.map(([start, end]) => {
    let d = `M${node(start)}`
    for (let i = start; i < end; i++) {
      if (cubics) { const [a, b, c, e] = cubics[i]; d += `C${num(a)} ${num(b)} ${num(c)} ${num(e)} ${node(i + 1)}` }
      else d += `L${node(i + 1)}`
    }
    return d
  })
}

// Where to cut a closed line too long for one path into pieces for its fill: each cut is the node, between half
// and all of max segments after the last one, nearest the last one, which keeps the hidden edges short.
function fillCuts(p: ArrayLike<number>, n: number, max: number): number[] {
  const cuts = [0]
  while (n - cuts[cuts.length - 1] > max) {
    const a = cuts[cuts.length - 1], ax = p[a * 2], ay = p[a * 2 + 1]
    let best = a + max, nearest = Infinity
    for (let j = a + Math.ceil(max / 2); j <= Math.min(a + max, n - 1); j++) {
      const d = (p[j * 2] - ax) ** 2 + (p[j * 2 + 1] - ay) ** 2
      if (d < nearest) { nearest = d; best = j }
    }
    cuts.push(best)
  }
  return cuts
}

// The outline that fills a closed line. Within Illustrator's limit it's the line's own path. A longer line is one
// compound path of open pieces: a fill closes each piece with a straight edge from its end back to its start, and
// a last closed part through the cuts runs along each of those edges the other way, so they cancel and the fill
// is exactly the line's. On screen, those hidden edges can show as a faint hairline.
export function fillPath(strand: Strand, smooth: boolean, max = MAX_PATH_SEGMENTS): string {
  const p = strand.points, n = p.length / 2
  if (n <= max) return strandPath({ closed: true, points: p }, smooth)
  const cuts = fillCuts(p, n, max)
  const cubics = smooth ? smoothSegments({ closed: true, points: p }) : null
  const node = (i: number) => { const k = i % n; return `${num(p[k * 2])} ${num(p[k * 2 + 1])}` }
  let d = ''
  cuts.forEach((a, c) => {
    d += `M${node(a)}`
    for (let i = a; i < (cuts[c + 1] ?? n); i++) {
      if (cubics) { const [x1, y1, x2, y2] = cubics[i]; d += `C${num(x1)} ${num(y1)} ${num(x2)} ${num(y2)} ${node(i + 1)}` }
      else d += `L${node(i + 1)}`
    }
  })
  return `${d}M${cuts.map(node).join('L')}Z`
}

export const ringsPath = (rings: Polygon[]) => rings.map(r => `M${r.map(([x, y]) => `${num(x)} ${num(y)}`).join('L')}Z`).join('')

// One of the boundary's rings, as it was drawn when it's an imported outline with curves and Smooth curves is on.
const ringPath = (rings: Polygon[], i: number, s: Settings, curves: (Outline | null)[]) => {
  const drawn = s.smoothCurves && curves[i]
  return drawn ? outlinePath(drawn) : ringsPath([rings[i]])
}

const insideRing = (ring: Polygon, x: number, y: number) => {
  let c = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < xj + ((y - yj) * (xi - xj)) / (yi - yj)) c = !c
  }
  return c
}

// The boundary's holes stay clear of the fill, as they are of the lines. Each hole inside a closed line is one more
// part of the line's fill, wound against it, so the nonzero rule leaves the hole empty; an island in a hole is wound
// with the line again and fills. A ring the line runs across is left out, as the line's own inside decides there.
export function fillHoles(strand: Strand, rings: Polygon[]): string {
  if (rings.length < 2) return ''
  const p = strand.points, n = p.length / 2
  let area = 0
  for (let i = 0, j = n - 1; i < n; j = i++) area += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1]
  const inLine = (x: number, y: number) => {
    let c = false
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = p[i * 2 + 1], yj = p[j * 2 + 1]
      if ((yi > y) !== (yj > y) && x < p[j * 2] + ((y - yj) * (p[i * 2] - p[j * 2])) / (yi - yj)) c = !c
    }
    return c
  }
  let d = ''
  rings.forEach((ring, k) => {
    // How many other rings this one is inside: odd for a hole, even for an outline or an island in a hole.
    const depth = rings.reduce((sum, other, m) => sum + (m !== k && insideRing(other, ring[0][0], ring[0][1]) ? 1 : 0), 0)
    if (!depth) return
    if (![0, 0.25, 0.5, 0.75].every(t => { const [x, y] = ring[Math.floor(t * ring.length)]; return inLine(x, y) })) return
    const wanted = depth % 2 ? -Math.sign(area) : Math.sign(area)
    const r = Math.sign(signedArea(ring)) === wanted ? ring : [...ring].reverse()
    d += `M${r.map(([x, y]) => `${num(x)} ${num(y)}`).join('L')}Z`
  })
  return d
}

// Why an export would be empty, or false when it holds something.
export function nothingToExport(s: Pick<Settings, 'mode' | 'showBoundary'>, lines: number): string | false {
  return lines === 0 && s.mode !== 'jigsaw' && !s.showBoundary && 'There’s nothing to export: no lines, and the boundary is hidden. Draw a line, choose a start shape on the Shape tab, or show the boundary.'
}

// What an export will hold, in plain words, for the File tab.
export function exportContents(s: Pick<Settings, 'showBoundary' | 'showNodes' | 'fill'> & Partial<Pick<Settings, 'mode'>>, lines = 1): string[] {
  if (s.mode === 'jigsaw') return ['the seams', 'the frame', ...(s.fill ? ['the pieces in their colours'] : []), ...(s.showNodes ? ['the nodes'] : [])]
  return [...(lines ? ['the lines'] : []), ...(s.fill && lines ? ['the fill'] : []), ...(s.showBoundary ? ['the boundary'] : []), ...(s.showNodes && lines ? ['the nodes'] : [])]
}

// colors: each line's own colour (lib/colors.ts), written on its path, or null for the one line and fill colour.
// pieces: a jigsaw's pieces, each filled in its own colour as one closed shape when Fill is on; its frame is drawn
// with the lines, as the outer cut.
// curves: an imported boundary's outlines as drawn (design.ts, boundaryCurves).
export function growthSvg(strands: Strand[], rings: Polygon[], s: Settings, colors: string[] | null = null, pieces: Piece[] | null = null, curves: (Outline | null)[] = []): string {
  const lw = num(s.lineWidth, 4)
  const jigsaw = s.mode === 'jigsaw'
  const edges = () => rings.map((_, i) => ringPath(rings, i, s, curves)).join('')
  const grown = strands // the nodes are drawn where they are on screen, as in DXF
  if (jigsaw && s.smoothCurves && curves.length) strands = ontoOutlines(strands, rings, curves)
  let svg = `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<svg xmlns="http://www.w3.org/2000/svg" ${sizeAttributes(s)} viewBox="0 0 ${num(s.width)} ${num(s.height)}">\n`
    + `<title>Line Growth</title>\n`
  if (jigsaw && s.fill && pieces?.length) {
    svg += `<g id="pieces" fill="${s.fillColor}" fill-rule="evenodd" stroke="none">\n`
    for (const piece of pieces) svg += `<path fill="${piece.color}" d="${ringsPath(piece.rings)}"/>\n`
    svg += `</g>\n`
  }
  if (!jigsaw && s.showBoundary && rings.length) {
    svg += `<g id="boundary" fill="none" stroke="${BOUNDARY_COLOR}" stroke-width="${num(boundaryWidth(s.lineWidth), 4)}" stroke-linejoin="round">`
      + `<path fill-rule="evenodd" d="${edges()}"/></g>\n`
  }
  // The fill sits under the lines, in its own group, so either can be used or removed in Illustrator. Open lines
  // have no inside, so only closed lines are filled.
  // Each line's own colour goes on its path, or on the group of its pieces, so it stays one colour in Illustrator.
  const own = (i: number, attr: 'fill' | 'stroke') => (colors?.[i] ? ` ${attr}="${colors[i]}"` : '')
  const filled = s.fill && !jigsaw ? strands.map((t, i) => [t, i] as const).filter(([t]) => t.closed && t.points.length >= 6) : []
  if (filled.length) {
    svg += `<g id="fill" fill="${s.fillColor}" fill-rule="nonzero" stroke="none">\n`
    for (const [strand, i] of filled) svg += `<path${own(i, 'fill')} d="${fillPath(strand, s.smoothCurves)}${fillHoles(strand, rings)}"/>\n`
    svg += `</g>\n`
  }
  svg += `<g id="lines" fill="none" stroke="${s.lineColor}" stroke-width="${lw}" stroke-linecap="round" stroke-linejoin="round">\n`
  if (jigsaw && rings.length) svg += `<path id="frame" d="${edges()}"/>\n`
  strands.forEach((strand, i) => {
    if (strand.points.length < 4) return
    const pieces = strandPaths(strand, s.smoothCurves)
    svg += pieces.length === 1 ? `<path${own(i, 'stroke')} d="${pieces[0]}"/>\n` : `<g${own(i, 'stroke')}>\n${pieces.map(d => `<path d="${d}"/>\n`).join('')}</g>\n`
  })
  svg += `</g>\n`
  if (s.showNodes) {
    const r = num(nodeRadius(s.lineWidth), 4)
    const dots = (strand: Strand) => { let out = ''; for (let i = 0; i < strand.points.length; i += 2) out += `<circle cx="${num(strand.points[i])}" cy="${num(strand.points[i + 1])}" r="${r}"/>\n`; return out }
    svg += `<g id="nodes" fill="${s.lineColor}">\n`
    grown.forEach((strand, i) => { svg += colors?.[i] ? `<g fill="${colors[i]}">\n${dots(strand)}</g>\n` : dots(strand) })
    svg += `</g>\n`
  }
  return `${svg}</svg>\n`
}

// A jigsaw for a laser cutter: every cut once, as a hairline with no fill, which laser software reads as a vector
// cut. Holes in the boundary come first, as inner shapes; then the seams, in the order that keeps the head's travel
// between them short, each cut from whichever end is nearer; then the outer frame last, so the pieces stay put in the
// sheet until the end.
export const LASER_RED = '#ff0000'
// The frame has a colour of its own, as laser software can choose its own order within one colour (all red before
// 1.8.0). It has to come after red where software runs colours in order: LightBurn's list has blue 01, red 02, orange
// 05, and Glowforge goes by the colour's value. This is LightBurn's exact orange, as in Voronoi Studio.
export const LASER_FRAME = '#ff8000'
// mm: well under the widest line the drivers cut, 0.001 inch (0.0254 mm) for Universal and 0.004 for Epilog, so rounding on
// the way through a drawing app can't tip it into an engrave. Trotec's guide asks for 0.001 mm.
export const HAIRLINE = 0.01

export function laserOrder(strands: Strand[]): { index: number; reversed: boolean }[] {
  const left = new Set(strands.map((_, i) => i).filter(i => strands[i].points.length >= 4))
  const out: { index: number; reversed: boolean }[] = []
  let x = 0, y = 0
  while (left.size) {
    let best = -1, reversed = false, nearest = Infinity
    for (const i of left) {
      const p = strands[i].points, n = p.length
      const a = (p[0] - x) ** 2 + (p[1] - y) ** 2, b = (p[n - 2] - x) ** 2 + (p[n - 1] - y) ** 2
      if (a < nearest) { nearest = a; best = i; reversed = false }
      if (b < nearest) { nearest = b; best = i; reversed = true }
    }
    left.delete(best)
    out.push({ index: best, reversed })
    const p = strands[best].points
    ;[x, y] = reversed ? [p[0], p[1]] : [p[p.length - 2], p[p.length - 1]]
  }
  return out
}

const reversedStrand = (t: Strand): Strand => {
  const p = t.points, n = p.length / 2, out = new Float64Array(p.length)
  for (let i = 0; i < n; i++) { out[i * 2] = p[(n - 1 - i) * 2]; out[i * 2 + 1] = p[(n - 1 - i) * 2 + 1] }
  return { closed: t.closed, points: out }
}

export function laserSvg(strands: Strand[], rings: Polygon[], s: Settings, curves: (Outline | null)[] = []): string {
  if (s.smoothCurves && curves.length) strands = ontoOutlines(strands, rings, curves)
  // Always a physical size, in inches when the units are inches and millimetres otherwise: laser software reads a
  // size with no unit as pixels at 96 to the inch, so the px units' pixels would cut the puzzle at the wrong size.
  const size = s.units === 'in' ? sizeAttributes(s) : sizeAttributes({ ...s, units: 'mm' })
  const group = (id: string, colour: string) => `<g id="${id}" fill="none" stroke="${colour}" stroke-width="${HAIRLINE}" stroke-linecap="round" stroke-linejoin="round">\n`
  let svg = `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${num(s.width)} ${num(s.height)}">\n`
    + `<title>Line Growth jigsaw, laser cut</title>\n`
    + group('cut', LASER_RED)
  const { holes, outlines } = frameCuts(rings)
  for (const i of holes) svg += `<path id="hole-${i}" d="${ringPath(rings, i, s, curves)}"/>\n`
  for (const { index, reversed } of laserOrder(strands)) {
    const strand = reversed ? reversedStrand(strands[index]) : strands[index]
    for (const d of strandPaths(strand, s.smoothCurves)) svg += `<path d="${d}"/>\n`
  }
  if (outlines.length) svg += `</g>\n${group('cut-last', LASER_FRAME)}`
  outlines.forEach((i, k) => { svg += `<path id="${k === outlines.length - 1 ? 'frame' : `frame-${i}`}" d="${ringPath(rings, i, s, curves)}"/>\n` })
  return `${svg}</g>\n</svg>\n`
}
