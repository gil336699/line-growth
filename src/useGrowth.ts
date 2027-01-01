// The page's model of a design: settings, start lines and grown lines, undo history, unsaved state, and the
// growth worker. The worker owns the lines while they grow; the page keeps a mirror of its latest frame for
// drawing, and commits it to the design when growth stops.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Warm } from './growth/engine'
import type { Path } from './growth/seeds'
import { addLine, boundaryRings, growthChanged, growthParams, lineLength, segmentTotal, nodeCount, planChange, removeLine, resetState, type Design, type GrowthState, type Imported } from './lib/design'
import { emptyHistory, record, redo as redoStep, undo as undoStep, type History } from './lib/history'
import type { Settings } from './lib/settings'
import { GrowthClient } from './worker/client'
import { unpack, type FromRunner } from './worker/runner'

export type Status = { text: string; warning?: boolean } | null
// held: about how many nodes are held back from crossing per step, averaged over recent frames.
export type Stats = { revision: number; step: number; nodes: number; lines: number; segments: number; length: number; settling: boolean; filled: boolean; rate: number; held: number }

export function useGrowth(initial: () => { design: Design; saved: boolean }, setStatus: (status: Status) => void) {
  const [first] = useState(initial)
  const [design, setDesign] = useState<Design>(first.design)
  const committed = useRef<Design>(first.design)
  const live = useRef<GrowthState>(first.design.state)
  const statsOf = (state: GrowthState, revision: number, settling = false, rate = 0, held = 0, filled = false): Stats =>
    ({ revision, step: state.step, nodes: nodeCount(state), lines: state.strands.length, segments: segmentTotal(state.strands), length: lineLength(state.strands), settling, filled, rate, held })
  const [stats, setStats] = useState<Stats>(() => statsOf(first.design.state, 0))
  const revision = useRef(0)
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const runningRef = useRef(false)
  // Whether the run is Relax rather than Grow; the worker's params carry it.
  const [relaxing, setRelaxing] = useState(false)
  const relaxingRef = useRef(false)
  // A walk (src/wild/walk.ts) is a run that grows only by treads. One Undo takes all of it back: the design is
  // remembered at the first step, so a walk that goes nowhere leaves nothing to undo, and settings changed after that go back
  // with it.
  const [walking, setWalking] = useState(false)
  const walkStage = useRef<'off' | 'ready' | 'grown'>('off')
  const paramsFor = useCallback((s: Settings) => relaxingRef.current ? { ...growthParams(s), relax: true } : growthParams(s), [])
  const runId = useRef(0)
  const waiters = useRef<(() => void)[]>([])
  const history = useRef<History<Design>>(emptyHistory())
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const [unsaved, setUnsaved] = useState(!first.saved)
  const client = useRef<GrowthClient | null>(null)
  const statusRef = useRef(setStatus)
  useEffect(() => { statusRef.current = setStatus }, [setStatus])

  const current = useCallback((): Design => ({ ...committed.current, state: live.current }), [])
  const heldAverage = useRef(0)
  const show = useCallback((state: GrowthState, settling = false, rate = 0, held = 0, filled = false) => {
    live.current = state
    heldAverage.current = held ? heldAverage.current * 0.7 + held * 0.3 : 0
    setStats(statsOf(state, ++revision.current, settling, rate, heldAverage.current, filled))
  }, [])
  const commit = useCallback((d: Design) => {
    committed.current = d
    setDesign(d)
    show(d.state, nodeCount(d.state) >= d.settings.maxNodes)
  }, [show])
  const syncHistory = () => { setCanUndo(history.current.past.length > 0); setCanRedo(history.current.future.length > 0) }
  const remember = useCallback((before: Design, key: string | null) => {
    history.current = record(history.current, before, key)
    syncHistory()
  }, [])
  const load = useCallback((d: Design) => {
    client.current?.load(d.state.strands, d.state.step, paramsFor(d.settings), boundaryRings(d.settings, d.imported), d.state.joints, d.state.hold)
  }, [paramsFor])

  useEffect(() => {
    const onMessage = (message: FromRunner) => {
      const c = client.current
      if (message.kind === 'error') {
        runningRef.current = false
        walkStage.current = 'off'
        setRunning(false); setStopping(false); setWalking(false)
        statusRef.current({ text: `Growth stopped: ${message.message}`, warning: true })
        waiters.current.splice(0).forEach(resolve => resolve())
        return
      }
      const { frame } = message
      // Frames carry the lines and their hold; the joints they grow with are the design's.
      const joints = committed.current.state.joints
      const state: GrowthState = { strands: unpack(frame), step: frame.step, ...(joints ? { joints } : {}), ...(frame.hold ? { hold: frame.hold } : {}) }
      if (message.kind === 'frame') {
        show(state, frame.settling, frame.stepsPerSecond, frame.held, frame.filled)
        // Ready for the next frame once this one is drawn, or after a moment when the browser draws no frames
        // (a hidden tab), so the counts still update.
        let acked = false
        const ack = () => { if (!acked) { acked = true; c?.ack() } }
        requestAnimationFrame(ack)
        setTimeout(ack, 250)
        return
      }
      // Stopped: the worker's final lines become the design's.
      const before = committed.current.state.step
      committed.current = { ...committed.current, state }
      setDesign(committed.current)
      show(state, frame.settling, 0)
      c?.ack()
      if (message.run === runId.current) {
        runningRef.current = false
        walkStage.current = 'off'
        setRunning(false); setStopping(false); setWalking(false)
      }
      if (frame.step !== before) setUnsaved(true)
      if (message.reason) statusRef.current({ text: message.reason, warning: true })
      else if (message.settled) statusRef.current({ text: 'Settled: the seams have relaxed. Export it, or press Grow to keep relaxing.' })
      waiters.current.splice(0).forEach(resolve => resolve())
    }
    const c = new GrowthClient({ onMessage })
    client.current = c
    const d = committed.current
    c.load(d.state.strands, d.state.step, paramsFor(d.settings), boundaryRings(d.settings, d.imported), d.state.joints, d.state.hold)
    return () => { c.dispose(); client.current = null }
  }, [show, paramsFor])

  // Stops growing and waits for the worker's last lines, so nothing after it works from a stale copy.
  const halt = useCallback((): Promise<void> => {
    if (!runningRef.current) return Promise.resolve()
    setStopping(true)
    client.current?.stop()
    return new Promise(resolve => waiters.current.push(resolve))
  }, [])

  const replace = useCallback(async (next: Design, remembered = true) => {
    await halt()
    if (remembered) remember(current(), null)
    commit(next)
    load(next)
    setUnsaved(true)
  }, [halt, remember, current, commit, load])

  // A settings change. Ones that move or restart the lines wait for growth to stop; the rest apply live.
  const change = useCallback((patch: Partial<Settings>, key: string | null = null, imported?: Imported | null) => {
    const apply = () => {
      const cur = current()
      const plan = planChange(cur, patch, imported === undefined ? cur.imported : imported)
      const next = plan.design
      if (walkStage.current !== 'grown') remember(cur, key)
      setUnsaved(true)
      if (next.state !== cur.state || next.imported !== cur.imported || next.settings.shape !== cur.settings.shape) {
        commit(next)
        load(next)
        return
      }
      commit({ ...next, state: live.current })
      if (growthChanged(cur.settings, next.settings)) client.current?.params(paramsFor(next.settings))
      if (next.settings.stepsPerFrame !== cur.settings.stepsPerFrame) client.current?.speed(next.settings.stepsPerFrame)
    }
    const cur = current()
    const moves = planChange(cur, patch, imported === undefined ? cur.imported : imported).design.state !== cur.state || imported !== undefined
    if (moves && runningRef.current) void halt().then(apply)
    else apply()
  }, [current, remember, commit, load, halt, paramsFor])

  // Whether a change would start the lines again, losing grown ones, so the page can ask first.
  const discards = useCallback((patch: Partial<Settings>, imported?: Imported | null) => {
    const cur = current()
    return planChange(cur, patch, imported === undefined ? cur.imported : imported).discards
  }, [current])

  // Grow, Step and Relax: Relax runs the same forces with growth off (growth/engine's relax), so the lines spread
  // out and smooth without getting longer, and ends by itself.
  const start = useCallback((steps: number | null, relax: boolean) => {
    if (runningRef.current) return
    remember(current(), steps === null ? null : 'step')
    if (relaxingRef.current !== relax) {
      relaxingRef.current = relax
      setRelaxing(relax)
      client.current?.params(paramsFor(committed.current.settings))
    }
    runningRef.current = true
    setRunning(true)
    runId.current = client.current?.play(steps, steps === null ? committed.current.settings.stepsPerFrame : 1) ?? 0
  }, [remember, current, paramsFor])
  const play = useCallback(() => start(null, false), [start])
  const relax = useCallback(() => start(null, true), [start])
  const step = useCallback(() => start(1, false), [start])

  const walk = useCallback(async () => {
    await halt()
    if (runningRef.current) return
    relaxingRef.current = false
    setRelaxing(false)
    client.current?.params(paramsFor(committed.current.settings))
    walkStage.current = 'ready'
    runningRef.current = true
    setRunning(true)
    setWalking(true)
    runId.current = client.current?.walk() ?? 0
  }, [halt, paramsFor])
  const tread = useCallback((warm: Warm, steps: number) => {
    if (walkStage.current === 'off') return
    if (walkStage.current === 'ready') { remember(current(), null); walkStage.current = 'grown' }
    client.current?.tread(warm, steps)
  }, [remember, current])

  const pause = useCallback(() => { if (runningRef.current) { setStopping(true); client.current?.stop() } }, [])

  const reset = useCallback(async () => {
    await halt()
    const cur = current()
    remember(cur, null)
    const next = { ...cur, state: resetState(cur) }
    commit(next)
    load(next)
    setUnsaved(true)
  }, [halt, current, remember, commit, load])

  const undo = useCallback(async () => {
    await halt()
    const result = undoStep(history.current, current())
    if (!result) return
    history.current = result.history
    syncHistory()
    commit(result.state)
    load(result.state)
    setUnsaved(true)
  }, [halt, current, commit, load])

  const redo = useCallback(async () => {
    await halt()
    const result = redoStep(history.current, current())
    if (!result) return
    history.current = result.history
    syncHistory()
    commit(result.state)
    load(result.state)
    setUnsaved(true)
  }, [halt, current, commit, load])

  // Drawing and erasing work while lines grow: the worker takes the edit between steps.
  const draw = useCallback((path: Path) => {
    const cur = current()
    if (cur.settings.mode === 'jigsaw') return
    remember(cur, null)
    const next = addLine(cur, path)
    commit(next)
    client.current?.add(next.state.strands[next.state.strands.length - 1])
    setUnsaved(true)
  }, [current, remember, commit])

  const erase = useCallback((index: number) => {
    const cur = current()
    if (!cur.state.strands[index] || cur.settings.mode === 'jigsaw') return
    remember(cur, null)
    commit(removeLine(cur, index))
    client.current?.remove(index)
    setUnsaved(true)
  }, [current, remember, commit])

  const markSaved = useCallback(() => setUnsaved(false), [])

  return {
    design, stats, live, running, stopping, unsaved, canUndo, canRedo,
    current, change, discards, play, relax, relaxing, step, walk, tread, walking, pause, reset, undo, redo, draw, erase, replace, markSaved,
  }
}

export type GrowthModel = ReturnType<typeof useGrowth>
