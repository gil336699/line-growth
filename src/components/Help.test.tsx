import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { QuickStart } from './Help'
import { seenWith } from './seenWith'

// The quick start as a screen shows it, one line for each step and sentence.
function shown(pointer: 'mouse' | 'touch'): string[] {
  const seen = seenWith(pointer, renderToStaticMarkup(<QuickStart onClose={() => {}} />))
  return [...seen.matchAll(/<(li|p)\b[^>]*>(.*?)<\/\1>/g)].map(m => m[2].replace(/<svg.*?<\/svg>/g, '(icon)').replace(/<[^>]+>/g, ''))
}

describe('the quick start', () => {
  it('gives a mouse user the keys, and says that tips show on hover', () => {
    const lines = shown('mouse')
    expect(lines[0]).toBe('Grow: press Space and watch the line fold and fill its boundary. Change the forces while it grows, or press L to relax it without growing.')
    expect(lines.slice(3)).toEqual(['Hover over any control to see what it does.'])
  })

  it('gives a touch screen the buttons and what fingers do, and never a key or a hover', () => {
    const lines = shown('touch')
    expect(lines[0]).toBe('Grow: tap Grow and watch the line fold and fill its boundary. Change the forces while it grows, or tap Relax (icon) to relax it without growing.')
    expect(lines.slice(3)).toEqual(['On the sheet, one finger uses the current tool, and two fingers pan and zoom.'])
    expect(lines.join(' ')).not.toMatch(/press|space|hover/i)
  })

  it('says the same in the other steps, whatever the pointer', () => {
    expect(shown('touch').slice(1, 3)).toEqual(shown('mouse').slice(1, 3))
    expect(shown('mouse')).toHaveLength(4)
  })
})
