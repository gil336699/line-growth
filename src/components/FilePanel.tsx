import { memo } from 'react'
import { listWords } from '../lib/listWords'
import { pngProblem } from '../lib/render'
import type { Settings } from '../lib/settings'
import { exportContents, nothingToExport } from '../lib/svgExport'
import { MAX_PATH_SEGMENTS } from '../lib/pieces'
import { pixelSize } from '../lib/units'
import { Button, Section, SwitchField } from './Controls'
import type { Change } from './GrowPanel'

export type ExportKind = 'svg' | 'dxf' | 'png' | 'laser'

// Memoised: the panel only re-renders when its own props change, not on every growth frame.
export const FilePanel = memo(function FilePanel({ s, change, splitInto, lines, unsaved, atRisk, busy, fromFile, onNew, onOpen, onSave, onExport, openError }: {
  s: Settings; change: Change; splitInto: number; lines: number; unsaved: boolean; atRisk: boolean; busy: string | false; fromFile: boolean
  onNew: () => void; onOpen: () => void; onSave: () => void; onExport: (kind: ExportKind) => void; openError: string
}) {
  const [pw, ph] = pixelSize(s.width, s.height, s.dpi)
  const pngBlocked = pngProblem(pw, ph)
  const svgSize = s.units === 'px' ? `${pw.toLocaleString()} × ${ph.toLocaleString()} pixels` : `at real size, in ${s.units === 'in' ? 'inches' : s.units === 'pt' ? 'points' : 'millimetres'}`
  const contents = listWords(exportContents(s, lines))
  const blocked = busy || nothingToExport(s, lines)
  return <>
    <Section title="Project">
      <p className="hint save-state">{unsaved ? <><span className="dot" aria-hidden="true" />Unsaved changes since the last save.</> : 'All changes saved.'}</p>
      {atRisk && <p className="hint warning">This browser’s storage is full or blocked, so it can’t keep your work if the page closes. Save the project to keep it.</p>}
      <div className="button-row three">
        <Button tip="Start a new design with the default settings." onClick={onNew}>New</Button>
        <Button tip="Open a Line Growth project file (.linegrowth.json)." shortcut="⌘O" onClick={onOpen}>Open…</Button>
        <Button className="primary" tip="Save the settings, the start lines and every grown node as a project file you can reopen and keep growing." shortcut="⌘S" unavailable={busy} onClick={onSave}>Save</Button>
      </div>
      {openError && <p className="hint error" role="alert">{openError}</p>}
    </Section>

    {s.mode === 'jigsaw' && <Section title="For laser cutting">
      <div className="button-row">
        <Button className="primary" tip={`Every cut once, as a hairline with no fill, at real size in ${s.units === 'in' ? 'inches' : 'millimetres'}: any holes first, then the seams in an order that keeps the laser’s travel short, both in red, then the frame in orange, so you can cut it last and the pieces stay put until the end.`}
          unavailable={busy} onClick={() => onExport('laser')}>Laser SVG</Button>
      </div>
      <p className="hint">Hairlines, 0.01 mm wide: seams and holes are red, the frame is orange. Set both colours to cut, orange last.</p>
      <ul className="hint by-program" aria-label="Settings by laser program">
        <li><b>LightBurn</b> Line at cutting speed and power, with Order by Layer.</li>
        <li><b>xTool</b> Cut, with By layer.</li>
        <li><b>Glowforge</b> Cut.</li>
        <li><b>Universal, Trotec</b> They cut only their own colours. Make the frame red too, or their orange, #ff6600, where you can set it to cut.</li>
        <li><b>Ponoko</b> Blue cuts and red engraves. Other cutting services can have colours of their own too.</li>
      </ul>
      <p className="hint">Curves are smooth when Smooth curves, below, is on. No kerf offset is needed: each seam is cut once, and the kerf (often 0.1–0.5 mm, by laser and material) becomes the play between pieces. Try a test cut of a corner first.</p>
    </Section>}

    <Section title={s.mode === 'jigsaw' ? 'For Illustrator and CAD' : 'For Illustrator, plotters and lasers'}>
      <div className="button-row">
        <Button tip={s.mode === 'jigsaw' ? `The seams and frame as paths, ${svgSize}, with each piece as a closed shape in its own colour underneath when Fill is on. For drawing, not cutting: the frame comes before the seams, and the edges of the fills repeat the cuts. Use Laser SVG to cut.` : `The lines as paths, ${svgSize}, on a page the size of the sheet.${s.units === 'px' ? ' To cut or plot it at real size, set the sheet in mm or inches.' : ''} Opens in Illustrator, Inkscape, Figma and laser software.`} unavailable={blocked} onClick={() => onExport('svg')}>SVG</Button>
        <Button tip={`${s.smoothCurves ? 'AutoCAD 2000 DXF' : 'AutoCAD R12 DXF'} in ${s.units === 'in' ? 'inches' : 'millimetres'}, one ${s.smoothCurves ? 'spline' : 'polyline'} per ${s.mode === 'jigsaw' ? 'seam' : 'line'} (past Illustrator’s limit, ${s.smoothCurves ? 'splines' : 'polylines'} that meet end to end), for CAD, plotters and CAM.${s.smoothCurves ? ' For software that can’t read splines, turn Smooth curves off.' : ''}${s.mode === 'jigsaw' ? ' The frame is orange, on a layer of its own (FRAME), and comes last, so you can cut it last.' : ''}`} unavailable={blocked} onClick={() => onExport('dxf')}>DXF</Button>
      </div>
      <SwitchField label="Smooth curves" checked={s.smoothCurves}
        tip="Write SVG and DXF lines as smooth curves through every node: splines in the DXF. An imported boundary keeps the curves it was drawn with. Off writes straight segments between nodes, as the Illustrator panel did, which the oldest software can read."
        onChange={smoothCurves => change({ smoothCurves }, 'smoothCurves')} />
      {splitInto > 1 && <p className="hint warning">Illustrator can’t hold a path of 32,767 points or more, so the longest line exports as {splitInto} paths that meet end to end, in SVG and DXF{s.fill ? ', and its fill as one shape that fills exactly' : ''}. For one closed path, keep each line at {MAX_PATH_SEGMENTS.toLocaleString()} nodes or fewer with Max nodes on the Grow tab.</p>}
      <p className="hint">Exports hold what the view shows: {contents || 'nothing yet'}.{s.fill ? ' DXF holds no fill.' : ''}{fromFile ? ' The page matches the imported SVG: open the SVG in Illustrator, copy it all, and use Edit › Paste in Place in your file to line it up with your artwork.' : ''}</p>
    </Section>

    <Section title="For images">
      <div className="button-row">
        <Button tip={`A ${pw.toLocaleString()} × ${ph.toLocaleString()} px image at ${s.dpi} pixels per inch.`} unavailable={blocked || (pngBlocked ?? false)} onClick={() => onExport('png')}>PNG</Button>
      </div>
      <SwitchField label="Transparent background" checked={s.transparentPng} tip="Leave the sheet colour out of the PNG." onChange={transparentPng => change({ transparentPng }, 'transparentPng')} />
      <p className="hint">{pngBlocked ?? `PNG: ${pw.toLocaleString()} × ${ph.toLocaleString()} px. Exports always show the whole sheet, whatever the zoom.`}</p>
    </Section>
  </>
})

