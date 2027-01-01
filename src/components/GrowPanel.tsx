import { memo } from 'react'
import { alignmentMax, fingerRange, LIMITS, scaledRange, type Settings } from '../lib/settings'
import { seedPlacesStart } from '../lib/design'
import { decimals, formatLength, mmPerUnit, UNIT_LABEL } from '../lib/units'
import { Button, LengthField, NumberField, RangeField, Section, Segmented, SwitchField, type Option } from './Controls'
import { Icon } from './Icon'

export type Change = (patch: Partial<Settings>, key?: string | null) => void

// Lengths that scale with the sheet, shown in the sheet's unit with enough decimals for their range.
function LengthRange({ s, k, label, tip, change }: { s: Settings; k: 'segmentLength' | 'repelRadius' | 'stepSize'; label: string; tip: string; change: Change }) {
  const [min, max] = scaledRange(k, s)
  const scale = 1 / mmPerUnit(s.units, s.dpi)
  // Enough decimals to show the smallest value in the range, from whole pixels to thousandths of an inch.
  const digits = Math.min(5, Math.max(decimals(s.units, true), Math.ceil(-Math.log10(Math.max(1e-9, min * scale))) + 1))
  return <RangeField label={label} value={s[k]} min={min} max={max} step={(max - min) / 1000} digits={digits} scale={scale} suffix={UNIT_LABEL[s.units]}
    tip={tip} onChange={value => change({ [k]: value }, k)} />
}

// A jigsaw's looks: how far its seams grow, from gentle waves to a maze that fills the shape.
type Look = 'waves' | 'classic' | 'coral' | 'maze' | 'custom'
const LOOKS: (Option<Look> & { growth: number })[] = [
  { value: 'waves', label: 'Waves', growth: 5, tip: 'Seams grow a little, into gentle waves along the cells. Sturdy and easy to put together, but the pieces don’t lock: keep them in a tray, or in the frame.' },
  { value: 'classic', label: 'Classic', growth: 25, tip: 'Seams grow into rounded fingers and bumps. Few of them hook, so the pieces hardly lock: keep them in a tray or the frame, or pick Coral or Maze for pieces that hold together.' },
  { value: 'coral', label: 'Coral', growth: 50, tip: 'Seams branch into long fingers with round tips, like coral. About one seam in five hooks, so the pieces start to hold together.' },
  { value: 'maze', label: 'Maze', growth: 100, tip: 'Seams fill the shape with fingers of even width that hook into each other, like the foot processes of neighbouring podocytes, cells that wrap the kidney’s filtering capillaries. Most seams lock.' },
]
const lookOf = (growth: number): Look => LOOKS.find(l => l.growth === growth)?.value ?? 'custom'

// A jigsaw's fingers: the look, how far the seams grow, how wide the fingers are, and the board they're cut from.
// While the seams grow or the cells relax, they pass close to each other and the frame for a moment, so the
// narrowest part is only checked against the board (warned and ringed) once they stop: a passing dip isn't a problem.
function Fingers({ s, change, narrowest, over, moving }: { s: Settings; change: Change; narrowest: number | null; over: boolean; moving: boolean }) {
  const [min, max] = fingerRange(s)
  const scale = 1 / mmPerUnit(s.units, s.dpi)
  const thin = !moving && narrowest !== null && !over && narrowest < s.boardThickness
  return <Section title="Fingers" tip="How far the seams grow into fingers, which decides whether the pieces lock, and how wide the fingers are. Auto tune sets the forces below from these.">
    <Segmented label="Look" options={LOOKS} value={lookOf(s.jigsawGrowth)} onChange={look => change({ jigsawGrowth: LOOKS.find(l => l.value === look)!.growth }, 'jigsawGrowth')} />
    <RangeField label="Growth" value={s.jigsawGrowth} min={LIMITS.jigsawGrowth[0]} max={LIMITS.jigsawGrowth[1]} step={1} digits={0} suffix="%"
      tip="How far the seams grow: at 0 % they only wave a little along the cells’ edges; at 100 % they fill the shape with fingers. Pieces lock only where a seam hooks back on itself: hardly any do at 25 %, about one in five at 50 % and most at 100 %. It sets Max nodes, and can change while the seams grow."
      onChange={jigsawGrowth => change({ jigsawGrowth: Math.round(jigsawGrowth) }, 'jigsawGrowth')} />
    <RangeField label="Finger width" value={s.fingerWidth} min={min} max={max} step={(max - min) / 1000} digits={Math.max(1, decimals(s.units, true))} scale={scale} suffix={UNIT_LABEL[s.units]}
      tip="The usual width of a finger, and of the gap between two. It sets the repel radius (two finger widths) and the segment length (a tenth of that), and can change while the seams grow."
      onChange={fingerWidth => change({ fingerWidth }, 'fingerWidth')} />
    <LengthField label="Board thickness" mm={s.boardThickness} min={LIMITS.boardThickness[0]} max={LIMITS.boardThickness[1]} units={s.units} dpi={s.dpi} small
      tip="How thick the board you’ll cut is. A finger or neck narrower than the board is thick tends to snap, so the narrowest part is checked against it."
      onChange={boardThickness => change({ boardThickness }, 'boardThickness')} />
    {narrowest !== null && <p className={thin ? 'hint warning' : 'hint'}>
      Narrowest part: {over ? 'over ' : ''}{formatLength(narrowest, s.units, s.dpi, true)}{thin
        ? `, narrower than the ${formatLength(s.boardThickness, s.units, s.dpi, true)} board is thick (ringed in red). ${s.fingerWidth * s.boardThickness / Math.max(narrowest, 1e-6) > max
          ? `Lower Growth, or widen the fingers as far as they go (${formatLength(max, s.units, s.dpi, true)}) and check again.`
          : `Widen the fingers to at least ${formatLength(s.fingerWidth * s.boardThickness / Math.max(narrowest, 1e-6), s.units, s.dpi, true)} and check again, or lower Growth.`}`
        : moving && !over && narrowest < s.boardThickness ? ' so far; checked against the board when the seams stop moving.'
        : over && narrowest < s.boardThickness ? '.' : `, as wide as the ${formatLength(s.boardThickness, s.units, s.dpi, true)} board is thick, or more.`}
    </p>}
  </Section>
}

// Memoised: the panel only re-renders when its own props change, not on every growth frame.
export const GrowPanel = memo(function GrowPanel({ s, change, onShuffle, onWalk, noWalk = false, narrowest = null, over = false, moving = false }: { s: Settings; change: Change; onShuffle: () => void; onWalk: () => void; noWalk?: string | false; narrowest?: number | null; over?: boolean; moving?: boolean }) {
  const jigsaw = s.mode === 'jigsaw'
  return <>
    {jigsaw && <Fingers s={s} change={change} narrowest={narrowest} over={over} moving={moving} />}
    <Section title="Growth">
      <SwitchField label="Auto tune" checked={s.autoTune}
        tip={jigsaw
          ? 'Set the forces below from the finger width, and Max nodes from Growth, by the recipe that grows smooth, even fingers. Turn off to set your own; the finger width still sets the lengths.'
          : 'Choose growth settings to suit the boundary and start shape, now and whenever either changes, as the Illustrator panel did on Capture. Max nodes then sets how fine the lines are. Turn off to keep your own.'}
        onChange={autoTune => change({ autoTune }, 'autoTune')} />
      <RangeField label="Max nodes" value={s.maxNodes} min={LIMITS.maxNodes[0]} max={LIMITS.maxNodes[1]} step={1} digits={0} log
        tip={jigsaw
          ? 'Most points the seams can have. Growth sets it; set it by hand to grow further or less, until you change Growth again. At the limit the seams stop growing and relax, and Grow stops by itself a while later.'
          : s.autoTune
          ? 'Most points the lines can have. With Auto tune on, raising it above Auto tune’s choice makes the lines finer: the segment length, repel radius and step size follow it, so four times the nodes gives lines half as far apart. At the limit the lines keep settling.'
          : 'Most points the lines can have. At the limit the lines keep settling. Lines also stop adding nodes when they fill the boundary; a smaller segment length makes room for more.'}
        onChange={maxNodes => change({ maxNodes: Math.round(maxNodes) }, 'maxNodes')} />
      <RangeField label="Speed" value={s.stepsPerFrame} min={LIMITS.stepsPerFrame[0]} max={LIMITS.stepsPerFrame[1]} step={1} digits={0} suffix="/ frame"
        tip="Growth steps per screen update. Higher grows faster but looks less smooth."
        onChange={stepsPerFrame => change({ stepsPerFrame: Math.round(stepsPerFrame) }, 'stepsPerFrame')} />
    </Section>

    <Section title="Forces" tip="The rules every node follows on each step. They can change while the lines grow.">
      <LengthRange s={s} k="segmentLength" label="Segment length" change={change}
        tip="The ideal distance between neighbouring nodes, and the spacing of the fixed points along the boundary. Smaller grows finer, denser lines." />
      <LengthRange s={s} k="repelRadius" label="Repel radius" change={change}
        tip="How far each node pushes other nodes, and the boundary pushes nodes, away. Larger keeps lines farther apart and farther from the edge." />
      <RangeField label="Repulsion" value={s.repulsion} min={LIMITS.repulsion[0]} max={LIMITS.repulsion[1]} step={0.01} digits={2}
        tip="How hard nearby nodes push apart, and the boundary pushes back (twice as hard). More spreads the lines and keeps them off the edge."
        onChange={repulsion => change({ repulsion }, 'repulsion')} />
      <RangeField label="Attraction" value={s.attraction} min={LIMITS.attraction[0]} max={LIMITS.attraction[1]} step={0.01} digits={2}
        tip="How strongly neighbouring nodes pull toward the segment length. More keeps a line tighter and more elastic."
        onChange={attraction => change({ attraction }, 'attraction')} />
      <RangeField label="Alignment" value={s.alignment} min={LIMITS.alignment[0]} max={alignmentMax(s)} step={0.01} digits={2}
        tip="How much each node moves toward the middle of its two neighbours. More gives smoother, less jagged curves."
        onChange={alignment => change({ alignment }, 'alignment')} />
      <LengthRange s={s} k="stepSize" label="Step size" change={change}
        tip="How far nodes move on each step. Larger changes faster but can become unstable." />
      <RangeField label="Randomness" value={s.randomness * 100} min={0} max={100} step={1} digits={0} suffix="%"
        tip="How far each new node is nudged sideways, so even shapes break into organic folds. At 0 % growth follows the Illustrator panel’s rules."
        onChange={value => change({ randomness: value / 100 }, 'randomness')} />
      <div className="seed-row">
        <NumberField label="Seed" value={s.seed} min={LIMITS.seed[0]} max={LIMITS.seed[1]}
          tip="The same seed and settings always grow the same lines."
          onChange={seed => change({ seed: Math.round(seed) }, 'seed')} />
        <Button className="icon-button" label="Shuffle seed" tip={s.mode === 'jigsaw' ? 'Pick a new random seed: it scatters new cells, so the pieces are cut again and the seams start over.' : seedPlacesStart(s) ? `Pick a new random seed: it places new ${s.start}, so the lines start again.` : 'Pick a new random seed. Lines already grown stay; new growth follows the new seed.'} onClick={onShuffle}><Icon name="dice" /></Button>
      </div>
      <p className="hint">Repulsion spreads the lines, attraction and alignment keep them smooth, and long edges split into new nodes until Max nodes. Try one change at a time while it grows.</p>
    </Section>

    <Section title="Experiment">
      <p className="hint">Grow only the part you trace. Hold the blue dot and follow the line with a finger or the pointer. It stops when you stop.</p>
      <Button className="wide" unavailable={noWalk} tip="Trace along a line to grow it, so you decide where it folds. The other lines stay as they are. Undo takes a whole walk back." onClick={onWalk}>Walk the line</Button>
    </Section>
  </>
})
