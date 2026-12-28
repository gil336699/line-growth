import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { QuickStart } from './Help'

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
const forTouch = /@media \(hover: none\) \{([\s\S]*?)\n\}/

// The quick start as a screen shows it, by the app's own markup and styles, one line for each step and sentence.
function shown(canHover: boolean): string[] {
  const rules = css.replace(forTouch, (_, inside: string) => canHover ? '' : inside)
  const hidden = (name: string) => [...rules.matchAll(new RegExp(`\\.${name} \\{ display: (\\w+); \\}`, 'g'))].at(-1)?.[1] === 'none'
  const page = renderToStaticMarkup(<QuickStart onClose={() => {}} />)
  const seen = page.replace(/<(p|span) class="(with-\w+)">.*?<\/\1>/g, (all, _, name: string) => hidden(name) ? '' : all)
  return [...seen.matchAll(/<(li|p)\b[^>]*>(.*?)<\/\1>/g)].map(m => m[2].replace(/<svg.*?<\/svg>/g, '(icon)').replace(/<[^>]+>/g, ''))
}

describe('the quick start', () => {
  it('gives a mouse user the keys, and says that tips show on hover', () => {
    const lines = shown(true)
    expect(lines[0]).toBe('Grow: press Space and watch the line fold and fill its boundary. Change the forces while it grows, or press L to relax it without growing.')
    expect(lines.slice(3)).toEqual(['Hover over any control to see what it does.'])
  })

  it('gives a touch screen the buttons and what fingers do, and never a key or a hover', () => {
    const lines = shown(false)
    expect(lines[0]).toBe('Grow: tap Grow and watch the line fold and fill its boundary. Change the forces while it grows, or tap Relax (icon) to relax it without growing.')
    expect(lines.slice(3)).toEqual(['On the sheet, one finger uses the current tool, and two fingers pan and zoom.'])
    expect(lines.join(' ')).not.toMatch(/press|space|hover/i)
  })

  it('says the same in the other steps, whatever the pointer', () => {
    expect(shown(false).slice(1, 3)).toEqual(shown(true).slice(1, 3))
    expect(shown(true)).toHaveLength(4)
  })
})
