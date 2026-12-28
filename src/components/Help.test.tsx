import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { QuickStart } from './Help'

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
const forTouch = /@media \(hover: none\) \{([\s\S]*?)\n\}/

// The quick start's sentences under the steps that a screen shows, by the app's own markup and styles.
function sentences(canHover: boolean): string[] {
  const rules = css.replace(forTouch, (_, inside: string) => canHover ? '' : inside)
  const hidden = (name: string) => [...rules.matchAll(new RegExp(`\\.${name} \\{ display: (\\w+); \\}`, 'g'))].at(-1)?.[1] === 'none'
  const page = renderToStaticMarkup(<QuickStart onClose={() => {}} />)
  return [...page.matchAll(/<p(?: class="([\w-]+)")?>(.*?)<\/p>/g)].filter(p => !p[1] || !hidden(p[1])).map(p => p[2])
}

describe('the quick start', () => {
  it('tells a mouse user that tips show on hover', () => {
    expect(sentences(true)).toEqual(['Hover over any control to see what it does.'])
  })

  it('tells a touch screen what fingers do, and never to hover', () => {
    expect(sentences(false)).toEqual(['On the sheet, one finger uses the current tool, and two fingers pan and zoom.'])
  })
})
