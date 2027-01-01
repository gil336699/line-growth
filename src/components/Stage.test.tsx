import type { PointerEvent, ReactElement, RefObject } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { boundaryOf } from '../growth/boundary'
import type { Strand } from '../growth/engine'
import { DEFAULTS } from '../lib/settings'
import { Stage, type Tool } from './Stage'

type Handler = (event: PointerEvent<HTMLCanvasElement>) => void
type Parts = ReactElement<{ ref: RefObject<unknown>; children: ReactElement<Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', Handler>> }>

// The stage's own pointer handlers, with one line in the middle of the sheet, and the lines they erase.
function stage(tool: Tool) {
  const erased: number[] = []
  const middle: Strand = { closed: false, points: new Float64Array([DEFAULTS.width / 2 - 10, DEFAULTS.height / 2, DEFAULTS.width / 2 + 10, DEFAULTS.height / 2]) }
  const parts: Parts[] = []
  const Probe = () => {
    parts.push(Stage({
      strands: [middle], colors: null, pieces: null, mark: null, rings: [], boundary: boundaryOf([]), settings: DEFAULTS, tool, walker: null, frameRef: { current: null }, controlRef: { current: null },
      onDraw: () => {}, onErase: index => { erased.push(index) }, onZoom: () => {}, onNotice: () => {}, onSpaceTap: () => {},
    }) as Parts)
    return null
  }
  renderToStaticMarkup(<Probe />)
  const { ref, children } = parts[0].props
  ref.current = { getBoundingClientRect: () => ({ left: 0, top: 0 }) }
  const send = (name: keyof typeof children.props, type: string, pointerType: string, pointerId: number, x = 0) =>
    children.props[name]({ type, pointerType, pointerId, clientX: x, clientY: 0, button: 0, currentTarget: {} } as unknown as PointerEvent<HTMLCanvasElement>)
  return {
    erased,
    down: (pointerType: string, id = 1, x = 0) => send('onPointerDown', 'pointerdown', pointerType, id, x),
    move: (pointerType: string, id = 1, x = 0) => send('onPointerMove', 'pointermove', pointerType, id, x),
    up: (pointerType: string, id = 1) => send('onPointerUp', 'pointerup', pointerType, id),
    cancel: (pointerType: string, id = 1) => send('onPointerCancel', 'pointercancel', pointerType, id),
  }
}

describe('the Erase tool', () => {
  it('removes a line when a finger lifts, not when it lands', () => {
    const s = stage('erase')
    s.down('touch'); expect(s.erased).toEqual([])
    s.up('touch'); expect(s.erased).toEqual([0])
  })

  it('removes nothing when two fingers pinch, whichever lifts first', () => {
    for (const [first, second] of [[1, 2], [2, 1]]) {
      const s = stage('erase')
      s.down('touch', 1, 0); s.down('touch', 2, 80); s.move('touch', 2, 120); s.up('touch', first); s.up('touch', second)
      expect(s.erased).toEqual([])
    }
  })

  it('removes nothing when the system takes the touch away', () => {
    const s = stage('erase')
    s.down('touch'); s.cancel('touch')
    expect(s.erased).toEqual([])
  })

  it('removes a line at once with a mouse, and once', () => {
    const s = stage('erase')
    s.down('mouse'); expect(s.erased).toEqual([0])
    s.up('mouse'); expect(s.erased).toEqual([0])
  })

  it('leaves the lines alone with the other tools', () => {
    for (const tool of ['draw', 'pan'] as const) { const s = stage(tool); s.down('touch'); s.up('touch'); expect(s.erased).toEqual([]) }
  })
})
