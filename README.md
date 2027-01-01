# Line Growth

Line Growth is a browser app for differential line growth: a line that keeps lengthening, folding and pushing itself apart until it fills a shape with organic, brain-coral and fingerprint patterns. Pick a boundary, or import one from Illustrator, start from a circle, a line, Voronoi cells or lines you draw, and change the forces while it grows. Give each line its own colour from a gradient, and each cell grows into a coloured piece of its own. Export the result at real size as SVG or DXF for Illustrator, plotters and lasers, or as a PNG. Or switch to **Jigsaw**: the shape is cut into Voronoi cells whose seams grow into interlocking fingers, ready to laser-cut as a puzzle. It rebuilds Gil's Differential Growth panel for Illustrator as a web app.

**Use it online:** https://gil336699.github.io/line-growth/

![Line Growth in use: a circle grows and folds to fill a 200 mm disc while a wavy line and a small circle are drawn beside it and grow too, never crossing, an Illustrator SVG with a hole is dropped in and its two start lines fill the shape around the hole, and the result is exported as a real-size SVG.](docs/demo.gif)

[Watch the demo as a video](https://github.com/gil336699/line-growth/releases/download/v1.0.2/line-growth-demo.mp4) (MP4, 1920 × 1200, 25 seconds).

![Coloured cells: 30 Voronoi cells fill a 200 mm disc in a rainbow from purple on the left to red on the right; the same cells grown into branching pieces that pack the disc, each keeping its colour; and cells started in the bottom-left 60 % of a square, grown, packed against the left and bottom and bursting out at the top and right.](docs/cells.jpg)

![Jigsaw mode: the same 40 pieces in a 200 mm disc at the four looks. Waves, at Growth 5 %, has gently curving seams; Classic, at 25 %, rounded fingers and knobs; Coral, at 50 %, long branching fingers; Maze, at 100 %, fingers of even width folded into each other. Each piece is filled in its own soft colour, different from its neighbours.](docs/jigsaw.jpg)

Everything runs in your browser. Files you open and the lines you grow stay on your computer.

## Run

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

Then open the address Vite prints, usually http://localhost:5173/.

## Publish

Every push to `main` is checked (lint and tests), built and published to GitHub Pages by `.github/workflows/pages.yml`. If a check fails, the live site stays as it was. To host it anywhere else, run `npm run build` and serve the `dist` folder; asset paths are relative, so any folder or domain works.

## Layout

- **Sheet.** The sheet fills the window, with a soft shadow. The boundary shows as a dashed mint guide, as in the Illustrator panel.
- **Left panel.** Four tabs: **Grow** (node limit, speed and the forces), **Shape** (sheet size, boundary, start lines), **Style** (line width, colours and fill) and **File** (project and exports). A dot on File means unsaved changes.
- **Above the sheet.** The Draw, Erase and Pan tools on the left; Boundary, Nodes and zoom on the right. A caption explains the current tool.
- **Below the sheet.** Grow or Pause, Step and Reset, the status, and Undo and Redo.
- **Right.** Measurements: nodes, lines, steps, line length, average segment, the boundary and the growing speed.

On a narrow window the secondary buttons show icons only; on a tablet the panels move below the sheet; on a phone everything is one column.

## Help in the app

Every control describes itself on hover or keyboard focus, with its shortcut. Unavailable controls say why, for example "There are no lines to grow. Draw one, or choose a start shape on the Shape tab." A three-step quick start greets first visits, and **?** lists every shortcut. Discarding unsaved growth, by starting again, opening a file or importing, asks first.

## Workflow

1. **Grow.** Press **Grow** or Space. The default circle fills a 200 mm disc in a few seconds. Change any force while it grows; Pause when you like the look.
2. **Shape.** Choose a sheet size, a Rectangle or Ellipse boundary and a margin, or press **Import SVG…** (or drop an SVG on the window). Pick a start: Circle, Line, Circles, Cells, Outline, or Drawn lines. **Cells** fills the boundary with Voronoi cells, each a closed line that grows into its own piece; **Colour the cells** fills each one in its own colour from a rainbow.
3. **Style.** Choose **Colours: Gradient** on the Style tab to give each line its own colour, by where it starts: Rainbow, Sunset, Ocean, Viridis or your two colours, in any direction. With Fill on, each closed line is filled in its own colour too.
4. **Jigsaw.** Switch to **Jigsaw** at the top of the panel. The frame is cut into Voronoi cells, which relax by themselves, a round at a time, until they stop moving or you press **Auto relax** again (or Grow). Pick a **Look** on the Grow tab, set the **finger width** and your **board thickness**, and press **Grow**: the seams grow into fingers and stop by themselves once they have settled. For pieces that lock together, pick **Maze**; at Classic they hardly lock, so keep them in a tray or the frame. The narrowest part of any piece is checked against the board and ringed in red if it's too thin to cut. **Laser SVG** on the File tab writes every cut once, at real size, ready for the laser.
5. **Draw.** Drag on the sheet to draw a line to grow, end where you began to close it, or click between lines for a small circle. A drawn line stops where it meets another, and a circle shrinks to fit, so drawing never makes lines cross. Erase removes a line. Both work while lines grow.
6. **Export.** **SVG** and **DXF** are real size for Illustrator, plotters and lasers (an SVG of a px sheet is sized in pixels, so set the sheet in mm or inches to cut or plot it). **PNG** is an image at the sheet's pixels per inch, which places at real size too. **Save** writes a `.linegrowth.json` project you can reopen and keep growing.

### Working with Illustrator

The Illustrator panel captured a selection and inserted the result back into the document. Line Growth does the same through SVG:

1. In Illustrator, draw the boundary as a closed path, holes included as a compound path, and draw the lines to grow inside it. Save as SVG, or File › Export › Export As › SVG.
2. Import it. As with Capture, **the largest closed path is the boundary and every other path grows.** Lines wholly outside the boundary are left out, and the status says so. Hidden layers and other hidden elements are left out too, as Illustrator doesn't draw them.
3. Grow, then export SVG. The exported page is the same size as the imported file's artboard, so it lines up with your original artwork when you open it in Illustrator, select all, copy, and choose **Edit › Paste in Place** in your file (checked in Illustrator 2026: within 0.01 mm). File › Place doesn't line it up: it brings in the drawing sized to its own lines, not the page, wherever you drop it.

Illustrator writes SVG without a size, in points, so Line Growth reads such files at 72 points per inch and switches the units to points.

**One closed path, up to 32,000 nodes.** Illustrator can't hold a path of 32,767 points or more: its point count wraps around, so such a path opens empty or cut short and closed with a straight line (Gil's 82,406-node line opened as 16,870 points), and Join refuses to make one. A line of up to 32,000 nodes exports as one path, closed if the line is, in SVG and DXF; a longer one comes as a group of paths that meet end to end, and the File tab says so. For one closed path, keep each line at 32,000 nodes or fewer with Max nodes. Don't fill the pieces of a longer line in Illustrator: it fills an open path by closing it with a straight edge, which leaves solid wedges across the pattern. Turn on **Fill** on the Style tab instead. The fill is then its own group, `fill`, with one shape per closed line that fills exactly like the whole line, even when the line is in pieces: it's one compound path whose hidden edges cancel. Zoomed in, those edges can show as a faint hairline. When opening a DXF, choose Original Size in Illustrator's DXF dialog; by default it scales the drawing to fit the artboard.

Pictures have no lines to grow. When Illustrator can't write a shape's look as SVG, such as a freeform gradient, a mesh or an effect, it saves a picture of the shape, trimmed to its outline by a clipping mask. Line Growth then uses the clipping masks' outlines, and the status says so. A file that is only a picture, with no clipping mask, can't be used: select the shape in Illustrator, click Clear Appearance in the Appearance panel, add a stroke and export again.

## Feature reference

### Boundary and start

| Choice | What it does |
| --- | --- |
| Rectangle, Ellipse | The sheet, or the oval that fits it, inset by the margin. |
| Imported | The largest closed path of an imported SVG. Other closed paths in the same compound path are holes the lines keep out of. |
| Circle | A circle in the roomiest part of the boundary, so a hole in the middle is avoided. |
| Line | A straight line across the middle. |
| Circles | Several circles scattered by the seed. |
| Cells | Voronoi cells that fill the boundary, holes and all, each a closed line. Count sets how many, Gap how far apart neighbours start (a share of a cell's width). Size below 100 % fills a smaller copy of the outline, so cells can burst out of it, up to the boundary. Position puts that copy in the middle or against a side or corner, so they burst out only the other way: bottom left packs them against the left and bottom, bursting out at the top and right. The seed places them. |
| Outline | The boundary set in from every edge, holes and all, as an offset path is: a closed line for each ring of the set-in shape, which grows inward from the outline and outward from the holes. Where the shape is narrower than twice the inset, as at a narrow fissure or between close holes, it drops out or parts in two, so the start lines never cross the boundary, a hole or each other. |
| Drawn | Lines you drew or imported. Drawing on any start turns it into Drawn lines. |

### Jigsaw

| Choice | What it does |
| --- | --- |
| Frame | The puzzle's outline: Rectangle, Ellipse or an imported shape, holes and all. Pieces fill it around the holes, which are cut out. |
| Cells | About how many pieces (2–400). The seed scatters a point for each; each cell is the part of the frame nearer its point than any other, and its edges are the seams. A sliver too small to cut joins a neighbour, and a cell the frame cuts in two makes two pieces, so the count can come out a little different. |
| Relax rounds, Auto relax | Each round of Lloyd's method moves every point to the centre of its cell, so the pieces come out rounder and more alike, close to hexagons. **Auto relax** (P) runs one round about every 45 ms, so you can watch the cells even out, until you press it again or Grow; the hint says when they've settled (no point moved more than 1 % of a piece in the last round). Relax rounds sets the count by hand. New layout scatters new points from a new seed. |
| Inside corners | **Move**: the corners where three seams meet move as the seams grow, so the seams leave them evenly spread, about 120° apart, and the pieces keep rounder joints. **Fixed**: they stay where the cells put them, so pieces stay even in size. |
| Edge corners, Slide up to | Where a seam meets the frame. **Slide**: the corner slides along the frame, never off it, as the seams relax, up to Slide up to from where the cells put it, so the seam meets the frame squarely and the fingers beside the frame come out wider. Slide up to starts at one finger width and follows the finger width. **Fixed**: the corner stays where the cells put it. Much farther than a finger width, the seams beside a crowded frame drag their corners along it until they lie along the frame, and the pieces round the edge become strips (measured below). |
| Look | Waves, Classic, Coral and Maze: Growth at 5, 25, 50 and 100 %. Two pieces lock only where their seam hooks back, so they can't slide apart in any direction: no seams at Waves, up to 3 in 100 at Classic, about 1 in 5 at Coral and 5 in 6 at Maze (measured below). Below Maze, keep the pieces in a tray or the frame. |
| Growth | How far the seams grow, from gentle waves at 0 % to a shape filled with fingers at 100 %. It sets Max nodes, with or without Auto tune, and can change while the seams grow. |
| Finger width | The usual width of a finger and of the gap between two. Auto tune sets the forces from it: a repel radius of two finger widths and a segment length a tenth of that. |
| Board thickness | The board you'll cut. A finger or neck narrower than the board is thick tends to snap, so the narrowest part is checked against it once the seams stop moving, ringed in red when it's too thin, with a finger width to try (the narrowest part doesn't grow quite in step with the fingers, so check again). |

### Walk the line (experiment)

At the end of the Grow tab. Press **Walk the line**, hold the blue dot and follow the line with a finger or the pointer. The line grows only where you walk, and stops when you stop. So you decide where it folds: one cell among quiet ones, one end of a line, one side of a ring. New folds are angular at first; **Relax** smooths them.

| What | How it works |
| --- | --- |
| What you get | Ordinary lines, to grow on, relax, save and export. One Undo takes the whole walk back. |
| What grows | The line you're on, within 2.6 repel radii of the dot, most at the dot, by the same rules as Grow. The rest of it, and every other line, stay exactly where they are. It takes 14 growth steps for each repel radius walked, so only distance counts, not time. If you walk faster than the lines can grow, some steps are left out. |
| Following | The dot goes along its line, round the folds, not across to the next one. When new folds leave it more than 1.5 repel radii behind a finger that's on a line, it starts again under the finger. Lift and put your finger down elsewhere to start from another place or line. Zoom in to follow small folds. |
| By keyboard | ← and → walk along the line. |
| Ending it | **Done**, Esc, Space, the browser's Back, or another tool. |
| Where it's off | In a jigsaw, whose seams grow together so that the pieces fit. |

In his *Pedagogical Sketchbook* (1925), Paul Klee begins with "[an active line on a walk, moving freely, without goal](https://www.bauhaus-bookshelf.org/bauhaus_book_2_paul_klee_pedagogical_sketchbook_pdf_download.html)". People also follow [finger labyrinths](https://www.veriditas.org/Finger-Labyrinth), whose path stays as it is. We didn't find one that grows as it's followed.

### Exports

SVG, DXF and PNG hold what the view shows: the lines, plus the boundary and the nodes when those are shown (DXF leaves out the fill). The Laser SVG holds only the cuts.

| Export | Contents | Units |
| --- | --- | --- |
| SVG | One path per line, as smooth curves through every node (or straight segments with Smooth curves off), stroked at the line width. A line of more than 32,000 nodes is a group of paths of up to 32,000 that meet end to end. With Fill on, group `fill`, under the lines, holds one filled shape per closed line. With Colours set to Gradient, each line's path (or the group of its pieces) has its own stroke colour, and each fill its own fill colour. The boundary is a solid mint path in group `boundary`, an imported one with the curves it was drawn with; nodes are dots in group `nodes`. No background. | mm, in, pt or px, as the sheet's units |
| DXF | One smooth spline per line on layer `LINES`, through every node (past 32,000 nodes, splines that meet end to end), the boundary on `BOUNDARY`, nodes as points on `NODES`. An Ellipse boundary is a true circle or ellipse, and an imported one with curves is one closed spline, its corners sharp, with a joint where each of a jigsaw's seams ends; boundaries of straight sides are polylines. This is AutoCAD 2000's format, which holds splines and is old enough for nearly everything to read. With Smooth curves off, each line is a polyline in the older R12 format, which nearly everything reads. A jigsaw's seams and holes are on `LINES`, and its frame comes last, in orange on `FRAME`, so you can cut it last. Your line colours and the fill stay out. | mm, or in for inch sheets |
| Laser SVG (jigsaw) | Every cut once, as a hairline 0.01 mm wide with no fill: holes first, then the seams in an order that keeps the head's travel short, each from its nearer end, both in red (`#ff0000`, group `cut`), then the frame in orange (`#ff8000`, group `cut-last`), so the pieces stay put until the end. Set both colours to cut, with orange last: Line at cutting speed and power in LightBurn, Cut in Glowforge or xTool. Orange comes after red where software runs colours in order, such as LightBurn's list of layers (red 02, orange 05, with Order by Layer on); in xTool Studio choose By layer, as Auto Planning picks an order of its own. Check your software's preview. Epilog's driver cuts lines this thin. Universal and Trotec go by their own colours: make the frame red too, or their orange (`#ff6600`), where you can set it to cut, and Trotec's guide asks for lines of 0.001 mm. Cutting services have their own colours too: at Ponoko, blue cuts and red engraves. No kerf offset is needed: each seam is cut once, and the kerf becomes the play between pieces. | mm, or in for inch sheets |
| PNG | The design at the sheet's pixels per inch, in its colours, with the fill when it's on, optionally with a transparent background. The file records its pixels per inch, so Illustrator, InDesign and Photoshop place it at real size. | px |
| Project | Settings, the imported boundary, the start lines and every grown node, as `.linegrowth.json` (schema `line-growth/project`, version 1). A jigsaw also keeps its corners and, once the seams have stopped growing, the length they're held at, so it reopens and grows on exactly as it would have. | mm |

## Controls

| Control | Effect |
| --- | --- |
| Auto tune | Chooses the growth settings and line width from the boundary and start lines, now and whenever either changes, using the Illustrator panel's Capture rules. Max nodes then sets how fine the lines are. Off keeps your own. |
| Max nodes | Most points the lines can have (40–100,000), and with Auto tune on, how fine they are. Auto tune picks it as the panel did. Set it higher yourself and Auto tune keeps your number and scales the segment length, repel radius, step size and line width to suit it: four times the nodes, lines half as far apart, with the same forces. Lower than Auto tune's choice, it only caps the nodes. At the limit, lines keep settling. When lines fill the boundary before the limit, the status says so. |
| Speed | Growth steps per screen update (1–30). |
| Relax | Relax without growing (L): the lines keep pushing apart and smoothing, but add no nodes and get no longer, so they spread out evenly and smooth their kinks. It runs until you press Stop. |
| Segment length | Ideal distance between neighbouring nodes, and the spacing of the fixed boundary points. |
| Repel radius | How far nodes push each other, and the boundary pushes nodes, away. |
| Repulsion | How hard they push. The boundary pushes twice as hard. |
| Attraction | How strongly neighbours pull toward the segment length. |
| Alignment | How much each node moves toward the middle of its neighbours, smoothing the line. |
| Step size | How far nodes move per step. |
| Randomness | How far new nodes are nudged sideways (0–100 %). At 0 % growth follows the Illustrator panel's rules exactly, except that lines never cross. |
| Seed | The same seed and settings always grow the same lines. |
| Preset, Units, Width, Height | Sheet size. Units are mm, in, pt or px; switching converts the numbers. Grown lines stretch with the sheet. |
| Margin | Gap between the sheet edge and a Rectangle or Ellipse boundary. |
| Start from, Size, Count | The start lines, their size as a share of the boundary, and the number of circles. |
| Count, Size, Position, Gap (Cells) | How many cells, how much of the boundary they fill (10–100 %), where a smaller area sits (the middle, a side or a corner, picked on a grid of nine points), and how far apart neighbours start (0–50 % of a cell's width). |
| Line width, colours | Line width and colour, and the sheet colour for the preview and PNG. |
| Colours | One colour for every line, or Gradient: each line, its fill and its nodes take the gradient's colour at the middle of where the line started, so a line keeps its colour as it grows. The gradient runs from the line furthest back along the direction to the one furthest forward. |
| Gradient, Direction | Rainbow, Sunset, Ocean, Viridis, or your two colours (From and To); Direction 0° runs left to right, 90° top to bottom. |
| Fill | Fills the inside of each closed line with the fill colour, or with each line's own colour when Colours is Gradient. Open lines have no inside, so they stay lines. The boundary's holes stay clear: in SVG each hole is cut out of the fill's compound path. In the preview, SVG and PNG; DXF holds the lines only. |
| Boundary, Nodes | Show the boundary guide and the nodes, in the view and in exports. |
| Smooth curves | SVG and DXF lines as curves through the nodes, or straight segments. In the DXF the curves are splines. An imported boundary keeps the curves it was drawn with, or is written as short straight sides. |

Lengths that scale with the sheet (segment length, repel radius, step size) use the Illustrator panel's slider ranges, which were in a space where the larger side is 1,200 units, scaled to the sheet.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Space | Grow or pause (hold Space and drag to pan) |
| S | Grow one step |
| L | Relax without growing, until Stop |
| P | Jigsaw: Auto relax the cells on or off |
| ←, → | In Walk the line: along the line |
| R | Reset to the start lines |
| D, E, H | Draw, Erase and Pan tools |
| Scroll, pinch | Zoom |
| +, −, F | Zoom in, out, fit |
| 1, 2 | Boundary, nodes |
| ⌘Z, ⇧⌘Z | Undo, redo |
| ⌘S, ⌘O | Save, open project |
| Esc | Close a dialog or end a walk (the browser's Back does too), or go back to Draw |
| ? | Shortcuts and quick start |

## How it works

Each line is a chain of nodes. On every step, as in the Illustrator panel:

- **Splitting.** Edges longer than 1.25 segment lengths are split at their middle, depth first along each line, until the node budget is spent. When the budget runs short it is shared out one node at a time, line by line.
- **Repulsion.** Every node is pushed away from every node within the repel radius, on any line, by (1 − distance / radius) × repulsion.
- **The boundary.** Fixed points one segment length apart along the boundary push nodes away twice as hard, and a node that still crosses the boundary is put back on its nearest edge.
- **Attraction and alignment.** Each node is pulled toward the ideal spacing from its two neighbours, and toward the point midway between them.
- **Open ends** move at 15 % of the force, so open lines grow from their middles. The engine's `endDamping` setting (0 to 1, 1.5.0) changes that for apps that use the engine: 1 lets the ends move as freely as any node. The app itself keeps 15 %.
- **Movement.** All nodes move at once, by the total force times the step size.

What's new in the engine:

- **A spatial grid** finds the nodes within the repel radius, so a step costs about the same per node at any count. The panel compared every node with every other node.
- **A Web Worker** runs the growth, so drawing, editing and zooming stay smooth however slow a step gets. It sends the page one frame at a time, only after the page has drawn the last one.
- **Lines never cross.** Repulsion keeps lines apart, but a fast fold or a dense, stiff packing can carry one edge across another between steps, which the panel allowed: with a small segment length, its rules crossed lines within 100 steps. Now any node whose move would make two edges cross stays where it was, checked again until nothing crosses. Edges that already crossed before the move, as lines in an imported drawing can, aren't held back, so they never freeze in place. Moves that cross nothing are untouched, so ordinary growth is exactly the panel's.
- **Lines stay inside.** A node that leaves the shape goes back to its nearest edge, also after a held line is pulled back to its length. A line between two nodes that would run across a hole or a notch, by more than a fiftieth of a segment length, keeps its two nodes where they were for that step. One that starts out there, as a drawn line can, moves freely.
- **Randomness** nudges each new node sideways by up to randomness × a quarter of its edge, using a hash of the seed, step and node, so even shapes break into organic folds and every run is repeatable. The nudge is part of the node's first move, so it is checked for crossings too.
- **Determinism.** The same lines, settings and step count always give the same result, bit for bit. A test checks that a run saved half way, reopened and continued ends exactly where an uninterrupted run does, and another checks the engine against a copy of the panel's step.

**Cells.** The seed scatters a point for each cell inside the outline, two rounds of Lloyd's relaxation move each point to the middle of its cell, and each cell is the part of the outline nearer its own point than any other. [Clipper2](https://github.com/PolyClipping/Clipper2) clips each cell to the outline, as in Voronoi Studio, so the cells fill a circle, a rectangle or any imported shape to its edges. Each cell is set in by half the gap from its neighbours and from the outline. A smaller area is the outline's outer shape scaled down, trimmed to the outline so its holes stay out. Position slides it toward a corner until it meets the outline, then along each side, so it ends flush with both sides of a rectangle and touches a circle at the corner's angle. A cell the outline cuts in two becomes two lines, and a cell with a hole wholly inside it is first cut in two through the hole, since one line can't go round a hole and hold it out. Auto tune tunes the cells as one cell's line: tuned on all of them together, the panel's rules picked a 6.7 mm segment length for the default circle, so long that 30 cells grew from 361 nodes to 492 and stopped. Small cells are tuned finer, at least 7 segment lengths across, with more nodes to keep the look.

**Jigsaw.** The cells are cut as for the Cells start, with every corner where seams meet snapped together, and each seam becomes an open line whose ends are tied to its corners: a corner moves as the mean of its ends' moves, or not at all when it's fixed, so the seams stay joined. Each seam's node next to a corner is steered toward an even spread, three seams at 120°, so pieces have no spikes or cusps at their corners. A corner on the frame that slides moves as a free corner does, then goes back to the nearest point of the frame, so only the part of its move along the frame counts, and no farther from where it started than Slide up to; its seam is steered square to the frame where the corner is now. Each piece's stretch of frame is walked again from where the seams beside it end now, so the pieces still fill the frame exactly. A minimum gap of 0.65 finger widths pushes any two seams apart where they come closer, except near the corner they share. New nodes go at the middle of long edges picked at random when the node budget runs short, so no end of a seam grows first. Once the seams reach the length Growth asks for, they stop adding nodes and their edges act as ropes held near that length: the seams keep relaxing into smooth, even fingers but grow no further. Held exactly, the seams pull straight and their corners wander into spikes, so they're held near it: they settle a little longer than asked, which is part of the look. After 3,000 steps with no new node, Grow stops by itself. The recipe (forces in proportion to the finger width) came from a full factorial study of the forces, judged by sharp kinks, the narrowest part and how even the pieces are.

**Relax.** Relax holds the lines at the length they have when it starts, the same way, so they relax without growing; it runs until you stop it.

**Limits of the method.** Some settings are unstable: a repel radius of more than about five segment lengths (for example after halving only the segment length) packs so many nodes within reach that their pushes overwhelm the step, and lines judder in place, held back from crossing. The status warns when that happens. Scale the segment length, repel radius and step size together, or turn on Auto tune. Lines that cross in an imported drawing keep growing, but the check can't uncross them, so they may stay crossed. Lines that touch at the start, such as Voronoi edges meeting at a corner, would be held still where they touch, so before growth begins a closed line that touches another is set in by a quarter of the segment length, and an open line's touching end is drawn back by as much. A drawing with many short lines, such as a Voronoi export, can be packed closer than Auto tune's lengths suit; the status says so, and a higher Max nodes makes the lines finer, with room to move. Nodes are only added, never removed, so a line can't shorten. The boundary and imported curves are short straight segments, within 0.02 mm of the drawn curve. Auto tune's own choice follows the panel's rules, made for a node cap of 2,600; a higher Max nodes gives larger or more detailed designs finer lines. Lines that fill a shape use roughly its area divided by the square of the segment length, so the fill can land a little under Max nodes: Gil's pill with a hole filled at 17,637 of 20,000.

## Known limits

Measured on an Apple-silicon Mac, in Node 26 for the engine alone and in the app (Chrome, Code tab preview, 1280 × 800):

| Task | 2,600 nodes | 20,000 nodes | 50,000 nodes |
| --- | --- | --- | --- |
| One growth step, with the crossing check (Node) | 1.25 ms (the Illustrator panel's step: 28.3 ms) | 5.2 ms at 10,000 | 25.8 ms |
| Growing speed (app) | about 102 steps/s, Speed 2 | 83 steps/s, Speed 4 | 34–35 steps/s, Speed 4 |
| Time to fill (app) | about 5 s for the default 200 mm circle | 7 s | 21 s |
| Page delay while growing (a 50 ms timer, app) | — | at most 10.8 ms late | at most 3.5 ms late |
| Pause (app) | 8 ms | 12 ms | 54 ms |
| SVG, DXF, project save (app) | — | — | 58 ms, 42 ms, 10 ms; 2.2, 2.3 and 1.8 MB |

The crossing check costs about 10 % in ordinary growth. When settings are out of balance and thousands of nodes are held back each step, a step at 20,000 nodes takes about 46 ms, and the status says the lines are packed too tightly.

- Up to 100,000 nodes can be set. Beyond about 50,000, growth is slow and files are large.
- PNG export is limited to 16,384 px a side and 120 megapixels, which desktop browsers can draw; phones may manage less. Use SVG for larger work.
- The live design is kept in the browser's local storage, every 5 seconds while lines grow and whenever the page is hidden or closed. Local storage holds about 5 MB. Designs above roughly 100,000 nodes may not fit, so save a project file to keep work.
- Browsers slow a hidden tab's timers, even a worker's, to a few a second. Growth catches up by running longer batches, so it keeps going at about 90 steps per second at the default size in a background tab, but Pause can then take up to a quarter of a second.
- The Cells start takes 15 ms for 30 cells in the default circle and 60 ms for 200, and 109 ms for 200 in a 4,096-point outline (Node); at Size 60 % and a corner Position, 42 ms for 30 and 116 ms for 200 there. 30 cells in the default circle grow from 917 nodes to 2,160 in under a second, at 120 steps/s in the app.
- Colours follow the start lines. Cells are made the same way for the same settings, so a reopened project keeps its colours; a project whose grown lines don't match its start lines, made by hand or by a different version, gives the extra lines the gradient's middle colour.
- A jigsaw of 40 pieces in the default 200 mm disc (finger 5.5 mm, corners on the frame sliding up to a finger width, Node, to 3,000 steps with no new node):

  | Look | Time | Nodes | Seam length | Narrowest part | Piece size | Sharp kinks | Seams that lock |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | Waves, 5 % | 6.4 s | 1,727 | 2.38 m | 6.1 mm | 22–35 mm | 0 | 0 of 98 |
  | Classic, 25 % | 7.8 s | 1,967 | 2.92 m | 5.9 mm | 25–30 mm | 0 | 0–3 of 98 |
  | Coral, 50 % | 11.9 s | 2,613 | 3.85 m | 3.7 mm | 24–31 mm | 0 | 12–31 of 98 |
  | Maze, 100 % | 21.3 s | 3,905 | 5.34 m | 3.2 mm | 22–33 mm | 0 | 75–85 of 98 |

  With the corners on the frame fixed, as in 1.6, the narrowest part is 6.8, 4.4, 3.1 and 3.2 mm (1.6.1's table said 7.3, 6.3, 4.2 and 2.6 mm, measured on an earlier build of it).

  A seam locks when, in every direction, it hooks back by more than 0.3–0.5 mm, so neither piece can slide off the other; seeds 1, 3 and 7 (local/jigsaw-qa/r2/locks.ts). At Classic the deepest hooks are under 1 mm, close to the kerf. In the app, Classic grows and settles in 9.6 s at 240 steps/s. Auto relax stops counting once the cells are still, when no point moves 0.1 % of a piece in a round: round 102 at 40 cells, 5.6 s in, and about round 770 at 400 (Node). A round takes 3 ms at 40 cells and 17 ms at 400 (Node, every change the page makes for it). Seams held at their length settle about 10 % longer than asked, and stay there: three turns of 4 s of Relax and 4 s of Grow kept the cut at 3.52–3.54 m.
  The straight seams start a segment length apart, so at Waves, or with pieces only a few fingers wide, they start with more nodes than the limit (shown as, say, "1,728 (limit 1,449)") and grow by stretching, with no new nodes.
- Corners that slide one finger width along the frame, against fixed ones (40 pieces, finger 5.5 mm, a 200 mm disc and a 200 × 140 mm rectangle, Classic to Maze, seeds 1 and 2; local/jigsaw-qa/slide): the narrowest part came out wider in 5 of 7 puzzles and the same in the other 2 (Classic in the rectangle 3.9 to 5.9 mm, Maze 2.3 to 2.9 mm); only at Waves, where the fingers are widest, did it come out narrower, 6.1 mm against 6.8 in the disc, still twice a 3 mm board. At Classic the seams meet the frame closer to square (median 4–6° off, against 6–8°). The pieces still fill the frame to within a millionth of its area. Left free, at Maze the corners slid up to 60 mm and the pieces round the edge became strips along it; a pull spacing them evenly along the frame only turned the whole ring round the disc. Limits of 1.5 and 2 finger widths gave no wider fingers than one.
- DXF splines (1.9.0): 40-piece jigsaws at all four looks, exported from the app, open in Rhino 9 and in Fusion with 40 closed pieces each and no seams that cross, and at Maze they extrude into 40 solids that fill the disc. Over 48 more puzzles, both programs found as many pieces as the app made. Knots are spaced by the square root of the distance between nodes: evenly spaced, a seam went up to 0.06 mm past the frame in 8 of 32 Maze puzzles, and with these in none. A 2,160-node line opens in Illustrator 2027 as one closed path of 2,160 points, and its round boundary as 4 points, not 307. The splines pass through every node, and between nodes stay within about 0.3 mm of the SVG's curves (0.1 mm in jigsaws).
- Imported frames (1.10.0): jigsaws of about 40 pieces in ten imported frames (curved, sharp-cornered, straight-sided, with holes, in two parts), straight, at Classic and at Maze, with the edge corners fixed, and on a sheet three times the size. Fusion found every piece in 46 of 49 and Rhino 9 in 47 of 50, against 18 of 35 from 1.9.0 in Fusion. In the others, growth had pressed a seam against the frame, which happens now and then with fixed edge corners or on very large sheets. Of ten real drawings, icons and logos among them, nine came in exactly in both programs, and one had two slivers of 0.004 mm where a seam was pressed along a thin band. Seam ends move onto the frame's true curve, by up to 0.02 mm at the drawing's own size, and the frame's spline has a joint at each. A node less than half a step from the end of a seam on the frame is left out of the exported curve, which otherwise went up to 0.03 mm past it.
- Seams in thin and holed frames (1.10.0): nodes were always kept inside the frame, but not the lines between them. Over 20 frames, 4 seeds, 20 and 60 pieces, with sliding and fixed edge corners (320 puzzles, 800 steps each), a line ran outside the frame in 60, up to 1.8 mm, all in icon-like shapes. Now it's 8, by 0.04 mm at most (`local/dxf-splines/outside-rate.ts`). A step in a frame with holes or notches takes up to 16 % longer than in 1.9.0, up to about 80 % in thin icons (about 1 ms a step at 260 nodes), and no longer in rectangles and ellipses. A frame of 20,000 curved sides with 1,036 seams exports in 0.7 s.
- Jigsaws haven't been cut on a real laser yet. Check a test cut of a corner before cutting a whole board.
- A jigsaw's pieces are cut again from its settings when it's opened. If a project made by another version cuts them differently, its seams and Laser SVG are kept as saved, but its pieces aren't filled or measured, and the status says so.
- Frame rate in the browser wasn't measured, as the preview pane wasn't on screen during the long runs.

## Development

```bash
npm run dev         # development server
npm run lint        # ESLint, zero warnings expected
npm test            # Vitest
npm run build       # typecheck and production build
npm run preview     # serve the production build
```

```
src/
  App.tsx              layout, files, import and export, shortcuts
  useGrowth.ts         the design, undo history and the growth worker
  components/          panels, bars, stage, tooltip layer, dialogs
  growth/              the engine: growth step, boundary, start shapes, Voronoi cells, jigsaw pieces, auto tune, geometry
  lib/                 settings, units, design rules, line colours, drawing by hand, project files, SVG import, SVG, DXF and PNG export, the DXF's splines, imported outlines
  worker/              the growth worker and its messages
  wild/                the experiment Walk the line, loaded only when it's opened
  useBack.ts           the browser's Back closes what's open
docs/                  the demo GIF and pictures
test-fixtures/         small SVGs the tests use, including Gil's pill outlines
local/                 QA and timing scripts, not committed
```

The engine is plain TypeScript with no React, and every module has tests beside it.

## Credits

Rebuilt from Gil's Differential Growth panel for Adobe Illustrator. The UI components and SVG reader come from [Voronoi Studio](https://github.com/gil336699/voronoi-studio), and the worker pattern from [Growth Studio](https://github.com/gil336699/growth-studio). The Cells start and Jigsaw clip cells with [clipper2-ts](https://github.com/countertype/clipper2-ts), a port of Angus Johnson's Clipper2 (Boost Software License 1.0). The Viridis gradient is the colour map by Nathaniel J. Smith, Stéfan van der Walt and Eric Firing (CC0).

## License

MIT. See [LICENSE](LICENSE).
