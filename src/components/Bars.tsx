import { memo, type ReactNode } from 'react'
import { tooThin, type JigsawMeasure } from '../lib/jigsawMeasure'
import type { Settings } from '../lib/settings'
import { formatLength, formatLong, nodesReadout } from '../lib/units'
import type { Stats } from '../useGrowth'
import { Button } from './Controls'
import { Icon, type IconName } from './Icon'
import type { Tool } from './Stage'

// The floating bars round the sheet: tools and visibility on top, growth controls and status below, and
// the measurements panel.

const TOOLS: { id: Tool; label: string; icon: IconName; key: string; tip: string }[] = [
  { id: 'draw', label: 'Draw', icon: 'draw', key: 'D', tip: 'Drag to draw a line to grow; it stops where it meets another line. End where you started to close it. Click between lines to add a small circle.' },
  { id: 'erase', label: 'Erase', icon: 'erase', key: 'E', tip: 'Click a line to remove it.' },
  { id: 'pan', label: 'Pan', icon: 'pan', key: 'H', tip: 'Drag to move the view. Holding Space pans with any tool.' },
]

// What the sheet does with each tool: with a mouse and keys, and by touch, which has no Space, Esc or wheel.
type Caption = { mouse: string; touch: string }
const TOOL_CAPTION: Record<Tool, Caption> = {
  draw: {
    mouse: 'Drag to draw a line · End at the start to close it · Click for a circle · Space+drag to pan · Scroll to zoom',
    touch: 'Drag to draw a line · End at the start to close it · Tap for a circle · Two fingers pan and zoom',
  },
  erase: { mouse: 'Click a line to remove it · Esc for Draw', touch: 'Tap a line to remove it · Two fingers pan and zoom' },
  pan: { mouse: 'Drag to move the view · Scroll or pinch to zoom · Esc for Draw', touch: 'Drag to move the view · Pinch to zoom' },
}
const WALK_CAPTION: Caption = { mouse: 'Hold the blue dot and follow the line, or press ← → · It grows only where you walk · Esc when you’re done', touch: 'Follow the line with one finger · It grows only where you walk · Zoom in with two fingers for small folds' }
const JIGSAW_CAPTION: Caption = { mouse: 'Drag to move the view · Scroll or pinch to zoom · Space to grow', touch: 'Drag to move the view · Pinch to zoom · Tap Grow to start' }

export type ViewKey = 'showBoundary' | 'showNodes'

export function ViewBar({ tool, setTool, s, toggle, zoom, onFit, onZoom, walking = false }: {
  tool: Tool; setTool: (tool: Tool) => void; s: Settings
  toggle: (key: ViewKey) => void; zoom: number; onFit: () => void; onZoom: (factor: number) => void; walking?: boolean
}) {
  const jigsaw = s.mode === 'jigsaw'
  const caption = walking ? WALK_CAPTION : jigsaw ? JIGSAW_CAPTION : TOOL_CAPTION[tool]
  return <div className="viewport-bars">
    <div className="viewport-bar-row">
      <div className="floating-bar glass" role="toolbar" aria-label="Tools">
        {TOOLS.map(t => <Button key={t.id} pressed={!walking && tool === t.id} tip={t.tip} shortcut={t.key} label={t.label} onClick={() => setTool(t.id)}
          unavailable={jigsaw && t.id !== 'pan' && 'A jigsaw’s lines are its seams, tied together at the corners, so they can’t be drawn or erased. Change the pieces on the Shape tab.'}>
          <Icon name={t.icon} /><span className="compact-label">{t.label}</span></Button>)}
      </div>
      <div className="floating-bar glass" role="toolbar" aria-label="Show">
        <Button pressed={jigsaw || s.showBoundary} shortcut="1" tip="Show or hide the boundary the lines grow inside. Exports include it when it’s shown." onClick={() => toggle('showBoundary')}
          unavailable={jigsaw && 'A jigsaw’s boundary is its frame, the outer cut, so it always shows and every export holds it.'}>{jigsaw ? 'Frame' : 'Boundary'}</Button>
        <Button pressed={s.showNodes} shortcut="2" tip={`Show or hide the nodes, the points the lines are made of. ${jigsaw ? 'SVG, DXF and PNG' : 'Exports'} include them when they’re shown.`} onClick={() => toggle('showNodes')}>Nodes</Button>
        <span className="bar-divider" aria-hidden="true" />
        <Button className="icon-button zoom-step" label="Zoom out" shortcut="−" tip="Zoom out." onClick={() => onZoom(1 / 1.25)}><Icon name="minus" /></Button>
        <Button className="zoom-readout" shortcut="F" tip="Fit the whole sheet in the window." label={`Zoom ${Math.round(zoom * 100)} percent. Fit to window`} onClick={onFit}>{Math.round(zoom * 100)}%</Button>
        <Button className="icon-button zoom-step" label="Zoom in" shortcut="+" tip="Zoom in." onClick={() => onZoom(1.25)}><Icon name="plus" /></Button>
      </div>
    </div>
    <p className="view-caption"><span className="with-hover">{caption.mouse}</span><span className="with-touch">{caption.touch}</span></p>
  </div>
}

// The status while the cells of a jigsaw relax. Once they are still or settled it says how to stop: by touch in fewer
// words, because a tablet has little room beside the buttons.
export function RelaxingStatus({ rounds, still, settled }: { rounds: number; still: boolean; settled: boolean }) {
  return <>Relaxing cells · round {rounds}{(still || settled) && <>
    <span className="with-hover">{still ? ' · still: the cells have stopped moving, press P to stop' : ' · settled, press P to stop'}</span>
    <span className="with-touch">{still ? ' · still, tap Auto relax to stop' : ' · settled, tap Auto relax to stop'}</span>
  </>}</>
}

// The status of a walk, before its first step and after.
export function WalkingStatus({ started, full, counts }: { started: boolean; full: boolean; counts: string }) {
  if (started) return <>{full ? 'At Max nodes: raise it to grow more' : 'Walking'} · {counts}</>
  // The caption over the sheet says this too, but upright phones have no room for it.
  return <><span className="with-hover">Ready to walk · {counts}</span><span className="with-touch">Follow the line with your finger. It grows only where you walk.</span></>
}

export function Dock({ running, relaxing, stopping, canGrow, onGrow, onRelax, onPause, onStep, onReset, canReset, status, warning, canUndo, canRedo, onUndo, onRedo, jigsaw = false, walking = false }: {
  running: boolean; relaxing: boolean; stopping: boolean; canGrow: string | false
  onGrow: () => void; onRelax: () => void; onPause: () => void; onStep: () => void; onReset: () => void; canReset: string | false
  status: ReactNode; warning: boolean; canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void; jigsaw?: boolean; walking?: boolean
}) {
  const busy = running && (walking ? 'Finish the walk first.' : 'Pause the growth first.')
  return <div className="dock">
    <div className="timeline glass">
      <div className="transport" role="group" aria-label="Growth">
        {running
          ? <Button className="primary" shortcut="Space" unavailable={stopping && 'Stopping after the current step…'} tip={walking ? 'End the walk and keep what grew. Undo takes the whole walk back.' : relaxing ? 'Stop relaxing. Press Relax to carry on, or Grow to grow.' : 'Pause the growth. Press Grow to carry on.'} onClick={onPause}>
            {!walking && <Icon name="pause" />}{walking ? 'Done' : stopping ? 'Stopping…' : relaxing ? 'Stop' : 'Pause'}</Button>
          : <Button className="primary" shortcut="Space" unavailable={canGrow} tip={jigsaw ? 'Grow the seams. They stop by themselves once they have settled, or when you pause. Settings can change while they grow.' : 'Grow the lines until you pause. Settings can change while they grow.'} onClick={onGrow}>
            <Icon name="play" />Grow</Button>}
        <Button shortcut="L" unavailable={busy || canGrow} tip="Relax without growing: the lines keep pushing apart and smoothing, but add no nodes and get no longer, so they spread out evenly. It runs until you press Stop." onClick={onRelax}>
          <Icon name="relax" /><span className="compact-label">Relax</span></Button>
        <Button shortcut="S" unavailable={busy || canGrow} tip="Grow by a single step." onClick={onStep}><Icon name="step" /><span className="compact-label">Step</span></Button>
        <Button shortcut="R" unavailable={canReset} tip="Go back to the start lines. Undo brings the growth back." onClick={onReset}><Icon name="reset" /><span className="compact-label">Reset</span></Button>
      </div>
      <span className="timeline-status" role="status" data-warning={warning}>{status}</span>
      <div className="transport" role="group" aria-label="History">
        <Button className="icon-button" label="Undo" shortcut="⌘Z" unavailable={!canUndo && 'Nothing to undo yet.'} tip="Undo the last change. Undoing while lines grow pauses them first." onClick={onUndo}><Icon name="undo" /></Button>
        <Button className="icon-button" label="Redo" shortcut="⇧⌘Z" unavailable={!canRedo && 'Nothing to redo.'} tip="Redo the change you undid." onClick={onRedo}><Icon name="redo" /></Button>
      </div>
    </div>
  </div>
}

// Memoised on the numbers it shows, so it redraws with the frame counter only.
export const Inspector = memo(function Inspector({ s, stats, boundaryLength, boundaryPoints, jigsaw = null, moving = false }: {
  s: Settings; stats: Stats; boundaryLength: number; boundaryPoints: number; jigsaw?: JigsawMeasure | null; moving?: boolean
}) {
  const length = stats.length
  const L = (mm: number) => formatLength(mm, s.units, s.dpi, true)
  if (s.mode === 'jigsaw') {
    // Warned only once the seams stop moving: while they grow or relax, they pass close to each other for a moment.
    const thin = !moving && jigsaw !== null && tooThin(jigsaw, s.boardThickness)
    const rows: [string, string, string, boolean?][] = [
      ['Sheet', `${formatLength(s.width, s.units, s.dpi)} × ${formatLength(s.height, s.units, s.dpi)}`, 'Width × height of the sheet, which is also the size of every export.'],
      ['Pieces', jigsaw ? jigsaw.pieces.toLocaleString() : '—', 'How many pieces the puzzle has.'],
      ['Piece size', jigsaw ? `${L(jigsaw.smallest)} – ${L(jigsaw.largest)}` : '—', 'The smallest and largest piece, as the side of a square of the same area.'],
      ['Narrowest part', jigsaw ? `${jigsaw.at ? '' : 'over '}${L(jigsaw.narrowest)}` : '—', `The closest two cuts come, measured between the cut lines’ centres, away from the corners where they meet: the thinnest finger or neck of any piece. The wood is about one kerf narrower than this. Narrower than the board is thick (${L(s.boardThickness)}) tends to snap.`, thin],
      ['Cut length', jigsaw ? formatLong(jigsaw.cut, s.units) : '—', 'Every seam once, plus the frame: what the laser cuts, to estimate its time.'],
      ['Nodes', nodesReadout(stats.nodes, s.maxNodes), 'Points the seams are made of. New ones are added until the limit; then the seams stop growing and relax, and Grow stops by itself a while later. At a low Growth, or with small pieces, the straight seams start with more than the limit: then they add none, and grow by stretching.'],
      ['Steps', stats.step.toLocaleString(), 'Growth steps since the straight seams.'],
      ['Speed', stats.rate ? `${Math.round(stats.rate).toLocaleString()} steps/s` : '—', 'Steps per second while growing.'],
    ]
    return <section className="measurements" aria-labelledby="measure-title">
      <h2 id="measure-title">Measurements</h2>
      <dl>{rows.map(([term, value, tip, warn]) => <div key={term}><dt data-tip={tip} tabIndex={0}>{term}</dt><dd data-warning={warn ? true : undefined}>{value}</dd></div>)}</dl>
    </section>
  }
  const rows: [string, string, string][] = [
    ['Sheet', `${formatLength(s.width, s.units, s.dpi)} × ${formatLength(s.height, s.units, s.dpi)}`, 'Width × height of the sheet, which is also the size of every export.'],
    ['Nodes', nodesReadout(stats.nodes, s.maxNodes), 'Points the lines are made of. New ones are added until the limit, or until the lines fill the boundary at the segment length; then the lines keep settling.'],
    ['Lines', stats.lines.toLocaleString(), 'Separate lines growing. They push each other away but never join.'],
    ['Steps', stats.step.toLocaleString(), 'Growth steps since the start lines.'],
    ['Line length', formatLong(length, s.units), 'Total length of every line, to estimate plotter or laser time.'],
    ['Average segment', stats.segments ? L(length / stats.segments) : '—', 'Average distance between neighbouring nodes. Growth aims for the segment length.'],
    ['Boundary', `${formatLong(boundaryLength, s.units)} · ${boundaryPoints.toLocaleString()} points`, 'Length of the boundary, and the fixed points along it, one segment length apart, that push the lines away from the edge.'],
    ['Speed', stats.rate ? `${Math.round(stats.rate).toLocaleString()} steps/s` : '—', 'Steps per second while growing.'],
  ]
  return <section className="measurements" aria-labelledby="measure-title">
    <h2 id="measure-title">Measurements</h2>
    <dl>{rows.map(([term, value, tip]) => <div key={term}><dt data-tip={tip} tabIndex={0}>{term}</dt><dd>{value}</dd></div>)}</dl>
  </section>
})
