import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Dock, Inspector, RelaxingStatus, ViewBar, WalkingStatus, type ViewKey } from './components/Bars'
import { FilePanel, type ExportKind } from './components/FilePanel'
import { GrowPanel } from './components/GrowPanel'
import { ConfirmDialog, HelpDialog, QuickStart, type Pending } from './components/Help'
import { ShapePanel } from './components/ShapePanel'
import { Stage, type StageControls, type Tool } from './components/Stage'
import { StylePanel } from './components/StylePanel'
import { TabPanel, Tabs } from './components/Tabs'
import { TooltipLayer } from './components/Tooltip'
import { Boundary, boundaryOf } from './growth/boundary'
import { lineColors, pieceColors } from './lib/colors'
import { boundaryCurves, boundaryRings, CURVE_TOLERANCE, freshDesign, jigsawOf, pieceNeighbours, pieceOutlines, startOf, type Design, type Imported } from './lib/design'
import { measureForBoard, tooThin } from './lib/jigsawMeasure'
import { growthDxf } from './lib/dxfExport'
import { EXTENSION, parseProject, ProjectError, serializeProject } from './lib/project'
import { pngProblem, renderPng } from './lib/render'
import { saveFile } from './lib/saveFile'
import { DEFAULTS, LIMITS, sanitizeSettings, type Mode, type Settings } from './lib/settings'
import { growthSvg, laserSvg, nothingToExport } from './lib/svgExport'
import { JIGSAW_RECIPE } from './growth/jigsaw'
import { Segmented } from './components/Controls'
import type { Piece } from './lib/render'
import { captureDrawing, readSvgDrawing, scaleDrawing, SvgShapeError } from './lib/svgImport'
import { MAX_PATH_SEGMENTS, segmentCount } from './lib/pieces'
import { pixelSize, toUnits, trimZeros, UNIT_LABEL } from './lib/units'
import { useBack } from './useBack'
import { useGrowth, type Status } from './useGrowth'
import { useMedia } from './useMedia'
import type { Walker } from './wild/walk'

const CELL_ROUND_MS = 45 // Auto relax: a round about every third frame, slow enough to watch

type TabId = 'grow' | 'shape' | 'style' | 'file'
const SESSION_KEY = 'line-growth:session'
const SESSION_UNSAVED_KEY = 'line-growth:session-unsaved'
const QUICK_START_KEY = 'line-growth:quick-start-dismissed'

const storage = {
  get: (key: string) => { try { return localStorage.getItem(key) } catch { return null } },
  // Whether it was kept: a browser's storage can be full, or blocked.
  set: (key: string, value: string) => { try { localStorage.setItem(key, value); return true } catch { return false } },
}

const randomSeed = () => 1 + Math.floor(Math.random() * 999_999)

// The last session comes back after a reload or a closed tab, so work is never lost to an accident.
function initialDesign(): { design: Design; saved: boolean; restored: boolean } {
  const text = storage.get(SESSION_KEY)
  if (text) {
    try { return { design: parseProject(text), saved: storage.get(SESSION_UNSAVED_KEY) !== '1', restored: true } } catch { /* an unreadable session starts fresh */ }
  }
  return { design: freshDesign(DEFAULTS), saved: true, restored: false }
}

const baseName = (s: Settings, imported: Imported | null) => {
  const jigsaw = s.mode === 'jigsaw'
  if (s.shape === 'imported' && imported) return `${imported.name.replace(/\.svg$/i, '')}-${jigsaw ? 'jigsaw' : 'grown'}`
  const unit = s.units
  const v = (mm: number) => trimZeros(toUnits(mm, unit, s.dpi).toFixed(unit === 'in' ? 2 : unit === 'px' || unit === 'pt' ? 0 : 1))
  return `line-growth-${jigsaw ? `jigsaw-${s.pieceCount}-` : ''}${v(s.width)}x${v(s.height)}${UNIT_LABEL[unit]}`
}

// A jigsaw's pieces as they are now, each in its colour.
function piecesOf(d: Pick<Design, 'settings' | 'imported'>, strands: Design['state']['strands'], fills: string[] | null, joints?: Design['state']['joints']): Piece[] | null {
  const outlines = fills && pieceOutlines(d, strands, joints)
  return outlines && fills ? outlines.map((rings, i) => ({ rings, color: fills[i] })) : null
}

const MODES: { value: Mode; label: string; tip: string }[] = [
  { value: 'lines', label: 'Lines', tip: 'Grow lines from a start shape, or from lines you draw.' },
  { value: 'jigsaw', label: 'Jigsaw', tip: 'Cut the shape into pieces and grow the seams between them into fingers, for laser-cut puzzles.' },
]

// Brings an imported drawing within the sheet's size limits, scaling it evenly if needed.
function fitPage(width: number, height: number): number {
  const big = Math.max(width, height), small = Math.min(width, height)
  if (big > LIMITS.width[1]) return LIMITS.width[1] / big
  if (small < LIMITS.width[0]) return LIMITS.width[0] / small
  return 1
}

export function App() {
  const [first] = useState(initialDesign)
  const [status, setStatus] = useState<Status>(() => (first.restored ? { text: 'Restored your last session.' } : null))
  const growth = useGrowth(() => first, setStatus)
  const { design, stats } = growth
  const s = design.settings
  const [tab, setTab] = useState<TabId>('grow')
  const [tool, setTool] = useState<Tool>('draw')
  const [zoom, setZoom] = useState(1)
  const [showHelp, setShowHelp] = useState(false)
  const [showQuickStart, setShowQuickStart] = useState(() => storage.get(QUICK_START_KEY) !== '1')
  const [pending, setPending] = useState<Pending | null>(null)
  // The browser's Back closes a dialog, as Esc does, before it leaves the page.
  useBack(showHelp, () => setShowHelp(false))
  useBack(pending !== null, () => setPending(null))
  // On phones the quick start goes below the sheet: over it, it covers the bars.
  const phone = useMedia('(max-width: 599px), (max-width: 999px) and (max-height: 500px)')
  // The experiment Walk the line (Grow tab): its code loads when a walk starts.
  const [walk, setWalk] = useState<{ walker: Walker; from: number } | null>(null)
  const walker = growth.walking && walk ? walk.walker : null
  const [openError, setOpenError] = useState('')
  const frameRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<StageControls | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const svgInput = useRef<HTMLInputElement>(null)

  // Routine messages fade back to the counts; warnings stay until something else happens.
  useEffect(() => {
    if (!status || status.warning) return
    const timer = window.setTimeout(() => setStatus(null), 5000)
    return () => window.clearTimeout(timer)
  }, [status])

  const rings = boundaryRings(s, design.imported)
  const boundary = boundaryOf(rings)
  // The fixed points along the boundary, as the engine spaces them, for the measurements.
  const boundaryPoints = useMemo(() => boundary.repellers(Math.max(s.segmentLength, boundary.length / 20_000)).x.length, [boundary, s.segmentLength])
  // The lines as the worker last sent them; stats.revision changes with every frame.
  const strands = growth.live.current.strands
  // Each line's own colour, by where it starts, when Colours is Gradient.
  const start = startOf(design)
  const colors = useMemo(() => lineColors(s, start, strands.length), [s, start, strands.length])
  // A jigsaw: its pieces' colours, which only change with the pieces or the colour settings, and their outlines from
  // the seams on every frame.
  const jigsaw = s.mode === 'jigsaw'
  const cut = jigsaw ? jigsawOf(design) : null
  const fills = useMemo(() => cut ? pieceColors(s, cut.pieces.map(p => p.site), pieceNeighbours(cut)) : null, [cut, s])
  const pieces = piecesOf(design, strands, fills, growth.live.current.joints)
  // Auto relax, as in Voronoi Studio: one more round of relaxing the cells every frame or so until they settle, so
  // they can be watched evening out. Only before the seams grow, since new cells start the seams again.
  // Undo and Redo hold it, so they can step back past it, until Auto relax is pressed or a setting changes.
  const [relaxHeld, setRelaxHeld] = useState(false)
  // Auto relax runs until it's stopped (or a forgotten one reaches the most rounds), settled or not. Once the cells
  // are still, more rounds would change nothing, so it waits there for Stop.
  const cellsRelaxing = cut !== null && s.autoRelax && !relaxHeld && cut.rounds < LIMITS.relaxRounds[1] && !growth.running && design.state.step === 0
  const cellsStill = cellsRelaxing && cut.still
  // The seams are still moving while they grow or the cells relax; a thin spot then is only passing, so it's
  // warned about (in red) once they stop.
  const moving = growth.running || (cellsRelaxing && !cellsStill)
  const changeSettings = growth.change
  useEffect(() => {
    if (!cellsRelaxing || cellsStill) return
    const timer = setTimeout(() => changeSettings({ relaxRounds: s.relaxRounds + 1 }, 'relaxRounds'), CELL_ROUND_MS)
    return () => clearTimeout(timer)
  }, [cellsRelaxing, cellsStill, s.relaxRounds, changeSettings])
  // When it stops by itself, say how it ended.
  const wasRelaxing = useRef(false)
  useEffect(() => {
    if (wasRelaxing.current && !cellsRelaxing && cut && cut.rounds >= LIMITS.relaxRounds[1]) {
      setStatus({ text: `Auto relax stopped after ${cut.rounds} rounds, the most it runs.` })
    }
    wasRelaxing.current = cellsRelaxing
  }, [cellsRelaxing, cut])
  // The puzzle's measurements, every 50 steps while it grows and on every change otherwise.
  const frameDots = useMemo(() => boundary.repellers(Math.max(s.segmentLength / 2, boundary.length / 40_000)), [boundary, s.segmentLength])
  const measureKey = growth.running ? Math.floor(stats.step / 50) : stats.revision
  const joints = growth.live.current.joints
  const measured = useMemo(() => {
    if (!jigsaw || !pieces) return null
    const finger = s.repelRadius / JIGSAW_RECIPE.repelPerFinger
    return measureForBoard(strands, joints ?? [], pieces.map(p => p.rings), frameDots, boundary.length, finger, s.boardThickness)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remeasured by measureKey, not on every frame
  }, [measureKey, jigsaw, s.repelRadius, s.boardThickness, frameDots, boundary, joints])
  // How many paths the longest line exports as, past Illustrator's limit on points in a path.
  const splitInto = strands.reduce((most, t) => Math.max(most, Math.ceil(segmentCount(t.points.length / 2, t.closed) / MAX_PATH_SEGMENTS)), 1)

  // Keep a copy of the session a moment after the last change, while nothing is growing.
  const { current, running, unsaved: unsavedNow } = growth
  // A browser with no room for it would lose the work on a reload, and bring back an older design in its place. So that's
  // said once here and stays on the File tab, and the browser asks before the page closes.
  const [kept, setKept] = useState(true)
  const saidNoRoom = useRef(false)
  const keepSession = useCallback((unsaved: boolean) => {
    const done = storage.set(SESSION_KEY, serializeProject(current()))
    storage.set(SESSION_UNSAVED_KEY, unsaved ? '1' : '0')
    setKept(done)
    if (done) saidNoRoom.current = false
    else if (unsaved && !saidNoRoom.current) {
      saidNoRoom.current = true
      setStatus({ text: 'This browser has no room to keep your work if the page closes. Save the project on the File tab.', warning: true })
    }
  }, [current])
  useEffect(() => {
    if (running) return
    const timer = window.setTimeout(() => keepSession(unsavedNow), 800)
    return () => window.clearTimeout(timer)
  }, [design, running, unsavedNow, keepSession])

  // While lines grow, keep a copy every few seconds and whenever the page is hidden or closed, so a reload or a
  // closed tab mid-run loses a few seconds of growth at most. A copy made mid-run counts as unsaved.
  useEffect(() => {
    const keep = () => keepSession(unsavedNow || running)
    const hidden = () => { if (document.visibilityState === 'hidden') keep() }
    window.addEventListener('pagehide', keep)
    document.addEventListener('visibilitychange', hidden)
    const timer = running ? window.setInterval(keep, 5000) : undefined
    return () => { window.removeEventListener('pagehide', keep); document.removeEventListener('visibilitychange', hidden); window.clearInterval(timer) }
  }, [running, unsavedNow, keepSession])

  const atRisk = !kept && unsavedNow
  useEffect(() => {
    if (!atRisk) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [atRisk])

  // Asks before discarding unsaved work, in an in-app dialog (embedded browsers can block confirm()).
  const guard = useCallback((when: boolean, p: Pending) => { if (when) setPending(p); else p.run() }, [])
  const { change: changeDesign, discards } = growth
  // Lines still growing aren't saved yet either.
  const unsaved = growth.unsaved || growth.running

  // Changing the boundary shape, start shape, mode or pieces grows from the start again, so unsaved growth is
  // confirmed.
  const change = useCallback((patch: Partial<Settings>, key: string | null = null) => {
    setRelaxHeld(false)
    // A change that starts the growth again, or a new mode, clears the last run's message ("Settled", "Paused").
    const restarts = patch.mode !== undefined || discards(patch)
    const run = () => { if (restarts) setStatus(null); changeDesign(patch, key) }
    // In a jigsaw (not leaving it), what starts again is the pieces; a mode switch says which mode it goes to.
    guard(unsaved && discards(patch), patch.mode === 'lines' ? {
      title: 'Leave the jigsaw?', confirm: 'Switch to Lines',
      body: 'Lines mode grows new lines in the shape, replacing the seams grown so far. Undo brings them back.', run,
    } : patch.mode === 'jigsaw' ? {
      title: 'Make a jigsaw?', confirm: 'Switch to Jigsaw',
      body: 'Jigsaw mode cuts the shape into pieces, replacing the lines grown so far. Undo brings them back.', run,
    } : jigsaw ? {
      title: 'Cut new pieces?', confirm: 'Cut new pieces',
      body: 'A new frame, sheet size, cell count, layout, relax round or corner setting cuts new pieces, and the seams grown so far start again. Undo brings them back.', run,
    } : {
      title: 'Start the lines again?', confirm: 'Start again',
      body: 'A new boundary or a new start (its shape, size, count or seed) grows from the start, replacing the lines grown so far. Undo brings them back.', run,
    })
  }, [guard, unsaved, discards, changeDesign, setRelaxHeld, jigsaw])

  // A new mode starts with Auto tune on, as the other mode's forces won't suit it, and a jigsaw with soft piece
  // colours unless colours were chosen.
  const setMode = (mode: Mode) => {
    if (mode === s.mode) return
    const colours = mode === 'jigsaw' ? (s.colors === 'one' && !s.fill ? { colors: 'soft' as const, fill: true } : {}) : (s.colors === 'soft' ? { colors: 'one' as const, fill: false } : {})
    change({ mode, autoTune: true, autoNodes: true, ...colours }, 'mode')
  }
  // Drawing and erasing would untie a jigsaw's seams, so it only pans.
  const activeTool: Tool = jigsaw ? 'pan' : tool

  const newDesign = () => guard(unsaved, {
    title: 'Start a new design?', confirm: 'Discard and start new',
    body: 'Unsaved changes in the current design will be lost. Undo can still bring it back during this session.',
    // A new design has nothing to save yet, so opening a file next doesn't ask.
    run: () => { void growth.replace(freshDesign({ ...DEFAULTS, seed: randomSeed() })).then(() => growth.markSaved()); setStatus({ text: 'New design.' }) },
  })

  const openProject = () => guard(unsaved, {
    title: 'Open another project?', confirm: 'Discard and open',
    body: 'Unsaved changes in the current design will be lost. Undo can still bring it back during this session.',
    run: () => fileInput.current?.click(),
  })

  const readProject = async (file: File) => {
    try {
      const { note, ...opened } = parseProject(await file.text())
      await growth.replace(opened)
      growth.markSaved()
      setOpenError('')
      setStatus({ text: `Opened ${file.name}.${note ? ` ${note}` : ''}` })
    } catch (error) {
      // The current design stays as it was.
      setOpenError(error instanceof ProjectError ? error.message : `${file.name} could not be read.`)
      setTab('file')
    }
  }

  // An SVG becomes the boundary and the lines to grow, by the Illustrator panel's Capture rule.
  const importGuard = (run: () => void) => guard(unsaved && stats.step > 0, jigsaw ? {
    title: 'Replace the jigsaw?', confirm: 'Import',
    body: 'An imported drawing becomes a new frame, cut into new pieces, so the seams start again. Undo brings the current ones back.',
    run,
  } : {
    title: 'Replace the grown lines?', confirm: 'Import',
    body: 'An imported drawing starts the growth again with its own boundary and lines. Undo brings the current lines back.',
    run,
  })
  const importSvg = () => importGuard(() => svgInput.current?.click())

  const readSvg = async (file: File) => {
    try {
      const text = await file.text(), read = readSvgDrawing(text), k = fitPage(read.width, read.height)
      // A page too small for the sheet is made larger, so its curves are cut into finer sides first.
      const drawing = scaleDrawing(k > 1 ? readSvgDrawing(text, CURVE_TOLERANCE / k) : read, k)
      const page = { width: drawing.width, height: drawing.height }
      const found = captureDrawing(drawing)
      const imported: Imported | null = found.boundary
        ? { name: file.name, sized: drawing.units, ...page, rings: found.boundary, ...(found.curves ? { curves: found.curves } : {}) } : null
      const inside = imported ? new Boundary(imported.rings) : null
      const capture = inside ? captureDrawing(drawing, (x, y) => inside.contains(x, y)) : found
      const cur = growth.current().settings
      const settings = sanitizeSettings({
        ...cur, ...page,
        shape: imported ? 'imported' : 'rect', margin: imported ? cur.margin : 0,
        start: capture.grow.length ? 'custom' : cur.start === 'custom' ? 'circle' : cur.start,
        units: drawing.units === 'illustrator' ? 'pt' : cur.units,
      })
      const next = freshDesign(settings, imported, capture.grow)
      await growth.replace(next)
      setTab('shape')
      const lines = capture.grow.length
      // A jigsaw cuts its own seams, so the drawing's other paths aren't used.
      const cutUp = settings.mode === 'jigsaw'
      const edge = cutUp ? 'frame' : 'boundary'
      const parts = [
        imported && drawing.fromClip ? `${file.name} is a picture, so the outline of its clipping mask is the ${edge}`
          : imported ? `Using ${file.name}: its largest closed path is the ${edge}` : `${file.name} has no closed path, so the ${cutUp ? 'page is the frame' : 'lines grow inside the page'}`,
        cutUp ? `cut into ${jigsawOf(next).pieces.length} pieces${lines ? `; its other ${lines === 1 ? 'path isn’t' : `${lines} paths aren’t`} used in a jigsaw` : ''}`
          : lines ? `${lines} ${lines === 1 ? 'line' : 'lines'} to grow` : 'and a start shape grows, as it has no other paths',
      ]
      const notes = [
        capture.outside && !cutUp ? `${capture.outside} ${capture.outside === 1 ? 'line outside the boundary was' : 'lines outside the boundary were'} left out.` : '',
        k !== 1 ? `The drawing was scaled to ${Math.round(k * 100)} % to fit the sheet limits.` : '',
      ].filter(Boolean).join(' ')
      setStatus({ text: `${parts[0]}, ${parts[1]}.${notes ? ` ${notes}` : ''}`, warning: Boolean(notes) || drawing.fromClip })
    } catch (error) {
      setStatus({ text: error instanceof SvgShapeError ? error.message : `${file.name} could not be read as an SVG.`, warning: true })
    }
  }

  // Files dropped on the window: SVGs are imported, project files open.
  useEffect(() => {
    const over = (event: DragEvent) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault() }
    const drop = (event: DragEvent) => {
      const file = event.dataTransfer?.files[0]
      if (!file) return
      event.preventDefault()
      if (/\.svg$/i.test(file.name) || file.type === 'image/svg+xml') importGuard(() => void readSvg(file))
      else if (/\.json$/i.test(file.name)) guard(unsaved, {
        title: 'Open another project?', confirm: 'Discard and open',
        body: 'Unsaved changes in the current design will be lost. Undo can still bring it back during this session.',
        run: () => void readProject(file),
      })
      else setStatus({ text: `${file.name} isn’t an SVG or a Line Growth project.`, warning: true })
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
  })

  const report = (name: string, result: Awaited<ReturnType<typeof saveFile>>) => {
    if (result === 'saved' || result === 'downloaded') setStatus({ text: `${result === 'saved' ? 'Saved' : 'Downloaded'} ${name}.` })
    else if (result === 'failed') setStatus({ text: `${name} could not be saved.`, warning: true })
    return result === 'saved' || result === 'downloaded'
  }

  const busy = (growth.running || growth.stopping) && 'Pause the growth first, so the file has the finished lines.'

  const saveProject = async () => {
    if (busy) { setStatus({ text: busy }); return }
    const snapshot = growth.current()
    const name = `${baseName(s, design.imported)}${EXTENSION}`
    if (report(name, await saveFile(name, serializeProject(snapshot), 'application/json', 'Line Growth project'))) growth.markSaved()
  }

  const exportFile = async (kind: ExportKind) => {
    if (busy || nothingToExport(s, growth.current().state.strands.length)) return
    const d = growth.current()
    const base = baseName(s, d.imported)
    const lines = d.state.strands
    const curves = boundaryCurves(s, d.imported)
    const own = lineColors(s, startOf(d), lines.length)
    const shapes = piecesOf(d, lines, fills, d.state.joints)
    if (kind === 'laser') report(`${base}-laser.svg`, await saveFile(`${base}-laser.svg`, laserSvg(lines, rings, s, curves), 'image/svg+xml', 'SVG for laser cutting'))
    if (kind === 'svg') report(`${base}.svg`, await saveFile(`${base}.svg`, growthSvg(lines, rings, s, own, shapes, curves), 'image/svg+xml', 'SVG drawing'))
    if (kind === 'dxf') report(`${base}.dxf`, await saveFile(`${base}.dxf`, growthDxf(lines, rings, s, curves), 'application/dxf', 'DXF drawing'))
    if (kind === 'png') {
      const [w, h] = pixelSize(s.width, s.height, s.dpi)
      const problem = pngProblem(w, h)
      if (problem) { setStatus({ text: problem, warning: true }); return }
      setStatus({ text: `Drawing a ${w.toLocaleString()} × ${h.toLocaleString()} px PNG…` })
      const blob = await renderPng(lines, rings, s, w, h, own, shapes)
      if (!blob) { setStatus({ text: 'The browser could not draw a PNG this large. Lower the pixels per inch.', warning: true }); return }
      report(`${base}.png`, await saveFile(`${base}.png`, blob, 'image/png', 'PNG image'))
    }
  }

  const noLines = stats.nodes === 0 && 'There are no lines to grow. Draw one, or choose a start shape on the Shape tab.'
  const resetBlocked = stats.step === 0 && !growth.running && 'The lines are already at the start.'
  const reset = () => guard(unsaved && stats.step > 0, {
    title: 'Reset to the start lines?', confirm: 'Reset',
    body: 'The grown lines go back to where they started. Undo brings them back.',
    run: () => { void growth.reset(); setStatus({ text: 'Back to the start lines.' }) },
  })
  // Growing clears old messages so the counts show; pausing says so briefly.
  // Growing from cells still relaxing stops Auto relax there, as the seams grow from the cells as they are.
  const grow = () => { setStatus(null); if (cellsRelaxing) growth.change({ autoRelax: false }, 'autoRelax'); growth.play() }
  const pause = () => {
    setStatus({ text: growth.relaxing ? 'Stopped relaxing. Press Relax to carry on, or Grow to grow.' : 'Paused. Press Grow to carry on.' })
    growth.pause()
  }
  const startWalk = async () => {
    try {
      const { Walker } = await import('./wild/walk')
      if (document.querySelector('[aria-modal]')) return // a dialog was opened while it loaded
      const d = growth.current() // as it is now: it could have changed while the code loaded
      if (d.settings.mode === 'jigsaw' || !d.state.strands.some(line => line.points.length >= 4)) return
      setStatus(null)
      setTool('draw') // so that Erase isn't waiting when the walk ends
      await growth.walk()
      const now = growth.current()
      setWalk({ walker: new Walker(growth.live.current.strands, now.settings.repelRadius, t => growth.tread(t.warm, t.steps)), from: now.state.step })
      // On phones and tablets the sheet is above the panel. Where it's taller than the window, Done, under it, comes first.
      const stage = document.querySelector('.stage')
      stage?.scrollIntoView({ block: stage.clientHeight > window.innerHeight ? 'end' : 'start' })
    } catch {
      setStatus({ text: 'The experiment couldn’t be loaded. Check your connection, or reload the page: your design comes back.', warning: true })
    }
  }
  const endWalk = () => {
    if (!walker) return
    setStatus(walker.walked >= 1 ? { text: 'Done. Relax smooths the folds. Undo takes the walk back.' } : null)
    growth.pause()
  }
  useBack(walker !== null, endWalk)
  useEffect(() => { walker?.setReach(s.repelRadius) }, [walker, s.repelRadius])
  // Another tool, or growing by itself, ends the walk.
  const chooseTool = (next: Tool) => { endWalk(); setTool(next) }
  const toggleGrow = () => { if (walker) endWalk(); else if (growth.running) pause(); else if (!noLines) grow() }
  const toggle = (key: ViewKey) => changeDesign({ [key]: !s[key] }, key)
  // With Auto relax on, a new layout starts from the scattered points and relaxes again, to be watched.
  // In a jigsaw a new seed cuts new pieces, so grown seams are confirmed first, as any other new layout is.
  const shuffle = useCallback(() => change({ seed: randomSeed(), ...(s.mode === 'jigsaw' && s.autoRelax ? { relaxRounds: 0 } : {}) }, 'seed'), [change, s.mode, s.autoRelax])
  // A message about what's undone isn't true any more. Warnings stay.
  const undoHolding = () => { setStatus(prev => (prev?.warning ? prev : null)); setRelaxHeld(true); void growth.undo() }
  const redoHolding = () => { setRelaxHeld(true); void growth.redo() }
  // Auto relax on: relaxing goes on from the rounds so far (cutting new pieces, so grown seams start again, after
  // asking); off: the cells stay as they are.
  const toggleAutoRelax = () => {
    // Carrying on clears the last message, so the round count shows.
    if (s.autoRelax && relaxHeld) { setRelaxHeld(false); setStatus(null); return }
    if (s.autoRelax) { change({ autoRelax: false }, 'autoRelax'); if (cellsRelaxing) setStatus({ text: `Auto relax stopped at round ${s.relaxRounds}.` }); return }
    setStatus(null)
    change({ autoRelax: true, ...(design.state.step > 0 ? { relaxRounds: Math.min(LIMITS.relaxRounds[1], s.relaxRounds + 1) } : {}) }, 'autoRelax')
  }
  // The same function on every render, so the Grow panel doesn't draw again with each frame.
  const walkRef = useRef(startWalk)
  useEffect(() => { walkRef.current = startWalk })
  const onWalk = useCallback(() => void walkRef.current(), [])
  const noWalk = jigsaw ? 'A jigsaw’s seams grow together, so that the pieces fit. Switch to Lines to walk one.' : walker ? 'You’re walking it now. Press Done, under the sheet, to end the walk.' : noLines
  const closeQuickStart = () => { setShowQuickStart(false); storage.set(QUICK_START_KEY, '1') }

  // Keyboard shortcuts, ignored while typing. Re-registered each render so handlers see current state.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null
      const typing = Boolean(target?.closest('input, select, textarea'))
      const mod = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      if (event.key === 'Escape') { if (pending || showHelp) { setShowHelp(false); setPending(null) } else if (walker) endWalk(); else if (!typing) setTool('draw'); return }
      if (pending || showHelp) return
      if (mod && key === 's') { event.preventDefault(); void saveProject(); return }
      if (mod && key === 'o') { event.preventDefault(); openProject(); return }
      if (typing) return
      if (mod && key === 'z') { event.preventDefault(); if (event.shiftKey) redoHolding(); else undoHolding(); return }
      if (mod && key === 'y') { event.preventDefault(); redoHolding(); return }
      if (mod || event.altKey) return
      // Along the line, but not from a control that uses the arrow keys itself.
      if (walker && (key === 'arrowright' || key === 'arrowleft') && !target?.closest('[role=tab]')) { event.preventDefault(); stageRef.current?.nudge(key === 'arrowright' ? 1 : -1); return }
      if (key === 's') { if (!growth.running && !noLines) growth.step() }
      else if (key === 'l') { if (!growth.running && !noLines) { setStatus(null); growth.relax() } }
      else if (key === 'p') { if (jigsaw && !growth.running) toggleAutoRelax() }
      else if (key === 'r') { if (!resetBlocked) reset() }
      else if (key === 'd') chooseTool('draw')
      else if (key === 'e') chooseTool('erase')
      else if (key === 'h') chooseTool('pan')
      else if (key === '1') { if (!jigsaw) toggle('showBoundary') }
      else if (key === '2') toggle('showNodes')
      else if (key === 'f' || key === '0') stageRef.current?.fit()
      else if (key === '+' || key === '=') stageRef.current?.zoomBy(1.25)
      else if (key === '-' || key === '_') stageRef.current?.zoomBy(1 / 1.25)
      else if (event.key === '?') setShowHelp(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const counts = `${stats.nodes.toLocaleString()} nodes · ${stats.lines.toLocaleString()} ${stats.lines === 1 ? 'line' : 'lines'} · step ${stats.step.toLocaleString()}`
  // Many nodes held back from crossing on every step means the forces are out of balance, usually a repel
  // radius far larger than the segment length.
  const ratio = s.repelRadius / s.segmentLength
  // The advice names the repel radius only when it is the likely cause. Otherwise the lines are packed closer
  // than the forces suit, as in a detailed imported drawing: in Gil's Voronoi export, lowering Repulsion made it
  // worse, and a finer scale with more nodes fixed it.
  const strained = growth.running && !walker && stats.held > Math.max(40, stats.nodes * 0.02)
    && (jigsaw
      ? 'Seams are packed too tightly to move freely. Lower Growth, or make the fingers narrower.'
      : ratio > 5
      ? `Lines are packed too tightly to move freely. The repel radius is ${ratio.toFixed(1)} segment lengths; keep it under about 5${s.autoTune ? '' : ', or turn on Auto tune'}.`
      : s.autoTune
        ? 'Lines are packed too tightly to move freely. Raise Max nodes: Auto tune then makes the lines finer, with room to move.'
        : 'Lines are packed too tightly to move freely. Make the segment length, repel radius and step size smaller together, and raise Max nodes.')
  const statusText = status?.text ?? (walk && walker ? <WalkingStatus started={stats.step > walk.from} full={stats.settling} counts={counts} /> : strained || (cellsRelaxing ? <RelaxingStatus rounds={cut?.rounds ?? s.relaxRounds} still={cellsStill} settled={cut?.settled ?? false} /> : growth.stopping ? 'Stopping after the current step…'
    : growth.running ? `${growth.relaxing ? 'Relaxing without growing, until you press Stop' : stats.settling ? (jigsaw ? 'Relaxing the seams' : 'Settling at max nodes') : stats.filled ? (s.autoTune ? 'Filled the shape; raise Max nodes for finer lines' : 'Filled at this segment length, settling') : 'Growing'} · ${counts}` : counts))

  return <main className="studio">
    <TooltipLayer />
    <div className="stage">
      <Stage strands={strands} colors={colors} pieces={pieces} mark={measured && !moving && tooThin(measured, s.boardThickness) ? measured.at : null} rings={rings} boundary={boundary} settings={s} tool={activeTool} walker={walker} frameRef={frameRef} controlRef={stageRef}
        onDraw={path => { growth.draw(path); setStatus(null) }} onErase={index => { growth.erase(index); setStatus({ text: 'Removed a line. Undo brings it back.' }) }}
        onZoom={setZoom} onNotice={text => setStatus({ text })} onSpaceTap={() => { if (!pending && !showHelp) toggleGrow() }} />
    </div>

    <header className="brand glass">
      <div><p className="app-kicker">Differential line growth</p><h1>Line Growth</h1></div>
      <button type="button" className="icon-button" aria-label="Keyboard shortcuts and help" data-tip="Keyboard shortcuts and the quick start." data-key="?" onClick={() => setShowHelp(true)}>?</button>
    </header>

    <aside className="sidebar side-panel glass" aria-label="Design controls">
      <div className="mode-switch"><Segmented label="Mode" hideLabel options={MODES} value={s.mode} onChange={setMode} /></div>
      <Tabs label="Design controls" idBase="design" value={tab} onChange={setTab} tabs={[
        { id: 'grow', label: 'Grow', title: 'How the lines grow: node limit, speed and the forces between nodes.' },
        { id: 'shape', label: 'Shape', title: 'Sheet size, the boundary the lines grow inside, and the start lines.' },
        { id: 'style', label: 'Style', title: 'Line width, colours, and whether the boundary and nodes show.' },
        { id: 'file', label: 'File', title: 'Save or open a project, and export SVG, DXF or PNG.', badge: unsaved ? 'unsaved changes' : undefined },
      ]} />
      <TabPanel idBase="design" id="grow" value={tab}><GrowPanel s={s} change={change} onShuffle={shuffle} onWalk={onWalk} noWalk={noWalk} narrowest={measured?.narrowest ?? null} over={measured !== null && !measured.at} moving={moving} /></TabPanel>
      <TabPanel idBase="design" id="shape" value={tab}>
        <ShapePanel s={s} imported={design.imported} customCount={design.custom.length} change={change} onImport={importSvg}
          seams={cut?.seams.length ?? 0} pieces={cut?.pieces.length ?? 0} rounds={cut?.rounds ?? 0} settled={cut?.settled ?? false} still={cut?.still ?? false} relaxing={cellsRelaxing} autoRelax={s.autoRelax && !relaxHeld}
          onAutoRelax={toggleAutoRelax} onShuffle={shuffle} />
      </TabPanel>
      <TabPanel idBase="design" id="style" value={tab}><StylePanel s={s} change={change} /></TabPanel>
      <TabPanel idBase="design" id="file" value={tab}>
        <FilePanel s={s} change={change} splitInto={splitInto} lines={stats.lines} unsaved={unsaved} atRisk={atRisk} busy={busy} openError={openError} fromFile={s.shape === 'imported' && Boolean(design.imported)}
          onNew={newDesign} onOpen={openProject} onSave={() => void saveProject()} onExport={kind => void exportFile(kind)} />
      </TabPanel>
      <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Choose a project file" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void readProject(file)
      }} />
      <input ref={svgInput} type="file" accept=".svg,image/svg+xml" hidden aria-label="Choose an SVG drawing" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void readSvg(file)
      }} />
    </aside>

    <div className="center">
      <ViewBar walking={walker !== null} tool={activeTool} setTool={chooseTool} s={s} toggle={toggle} zoom={zoom} onFit={() => stageRef.current?.fit()} onZoom={f => stageRef.current?.zoomBy(f)} />
      <div className="sheet-frame" ref={frameRef}>
        {showQuickStart && !phone && <QuickStart onClose={closeQuickStart} />}
      </div>
      <Dock jigsaw={jigsaw} walking={walker !== null} running={growth.running} relaxing={growth.relaxing} stopping={growth.stopping} canGrow={noLines}
        onGrow={grow} onRelax={() => { setStatus(null); growth.relax() }} onPause={walker ? endWalk : pause} onStep={() => { setStatus(null); growth.step() }} onReset={reset} canReset={resetBlocked}
        status={statusText} warning={Boolean(status ? status.warning : strained)}
        canUndo={growth.canUndo} canRedo={growth.canRedo} onUndo={() => undoHolding()} onRedo={() => redoHolding()} />
    </div>

    {showQuickStart && phone && <QuickStart onClose={closeQuickStart} />}

    <aside className="inspector side-panel glass" aria-label="Measurements">
      <Inspector s={s} stats={stats} boundaryLength={boundary.length} boundaryPoints={boundaryPoints} jigsaw={measured} moving={moving} />
    </aside>

    {showHelp && <HelpDialog onClose={() => setShowHelp(false)} onQuickStart={() => {
      setShowHelp(false); setShowQuickStart(true)
      if (phone) window.setTimeout(() => document.querySelector('.quick-start')?.scrollIntoView({ block: 'center' }), 60) // below the sheet there
    }} />}
    {/* Last, so that it's on top when a file is dropped with the help open. */}
    {pending && <ConfirmDialog pending={pending} onCancel={() => setPending(null)} />}
  </main>
}
