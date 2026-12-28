import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULTS } from '../lib/settings'
import { RelaxingStatus, ViewBar } from './Bars'
import { seenWith } from './seenWith'
import type { Tool } from './Stage'

// The caption over the sheet as a screen shows it.
function caption(pointer: 'mouse' | 'touch', tool: Tool, mode: 'lines' | 'jigsaw' = 'lines'): string[] {
  const markup = renderToStaticMarkup(<ViewBar tool={tool} setTool={() => {}} s={{ ...DEFAULTS, mode }} toggle={() => {}} zoom={1} onFit={() => {}} onZoom={() => {}} />)
  const inside = seenWith(pointer, markup).match(/<p class="view-caption">(.*?)<\/p>/)![1]
  return [...inside.matchAll(/<span[^>]*>(.*?)<\/span>/g)].map(m => m[1])
}

describe('the caption over the sheet', () => {
  it('gives a mouse user the keys and the wheel', () => {
    expect(caption('mouse', 'draw')).toEqual(['Drag to draw a line · End at the start to close it · Click for a circle · Space+drag to pan · Scroll to zoom'])
    expect(caption('mouse', 'erase')).toEqual(['Click a line to remove it · Esc for Draw'])
    expect(caption('mouse', 'pan')).toEqual(['Drag to move the view · Scroll or pinch to zoom · Esc for Draw'])
    expect(caption('mouse', 'pan', 'jigsaw')).toEqual(['Drag to move the view · Scroll or pinch to zoom · Space to grow'])
  })

  it('gives a touch screen what fingers do, and never a key, a click or a wheel', () => {
    expect(caption('touch', 'draw')).toEqual(['Drag to draw a line · End at the start to close it · Tap for a circle · Two fingers pan and zoom'])
    expect(caption('touch', 'erase')).toEqual(['Tap a line to remove it · Two fingers pan and zoom'])
    expect(caption('touch', 'pan')).toEqual(['Drag to move the view · Pinch to zoom'])
    expect(caption('touch', 'pan', 'jigsaw')).toEqual(['Drag to move the view · Pinch to zoom · Tap Grow to start'])
    for (const tool of ['draw', 'erase', 'pan'] as const) for (const mode of ['lines', 'jigsaw'] as const) expect(caption('touch', tool, mode).join()).not.toMatch(/space|esc|click|scroll/i)
  })
})

describe('the status while the cells relax', () => {
  const status = (pointer: 'mouse' | 'touch', still: boolean, settled: boolean) =>
    seenWith(pointer, renderToStaticMarkup(<RelaxingStatus rounds={57} still={still} settled={settled} />)).replace(/<[^>]+>/g, '')

  it('says how to stop with a key for a mouse user, and with the button on a touch screen', () => {
    expect(status('mouse', true, true)).toBe('Relaxing cells · round 57 · still: the cells have stopped moving, press P to stop')
    expect(status('mouse', false, true)).toBe('Relaxing cells · round 57 · settled, press P to stop')
    expect(status('touch', true, true)).toBe('Relaxing cells · round 57 · still, tap Auto relax to stop')
    expect(status('touch', false, true)).toBe('Relaxing cells · round 57 · settled, tap Auto relax to stop')
  })

  it('says only the round while the cells still move', () => {
    for (const pointer of ['mouse', 'touch'] as const) expect(status(pointer, false, false)).toBe('Relaxing cells · round 57')
  })
})
