# Line Growth Changelog

## 1.11.0 2026-12-31

**An experiment: Walk the line**

- **Grow a line by following it.** Press **Walk the line** at the end of the Grow tab, hold the blue dot, and follow the line with a finger, the pointer or the ← and → keys. Only that line grows, only where you walk, and it stops when you stop, so you decide where it folds. What you get is an ordinary line, to grow on, save and export. One Undo takes the whole walk back.

**Fixed**

- **Slide up to works on seams that have started growing.** In a jigsaw, a new value did nothing until another setting changed or the seams were loaded again.
- **No false warning about thin parts.** With narrow fingers and a thicker board, a puzzle could be called too thin to cut at a width that was only as far as the app had looked. It now looks as far as the board is thick, up to ten fingers, and says "over" when nothing that close was found.
- **Back closes a dialog.** The browser's Back button left the page.
- **Phones.** The quick start covered up to seven buttons on smaller phones. It's now below the sheet. On large phones held sideways the sheet was tiny, and now has the full width. Buttons, fields and sliders are 44 px tall on touch screens, up from 22 to 40.
- **Tab stays inside dialogs in Safari**, and Esc in a dialog no longer changes the tool as well.
- **You're asked before a file replaces lines that are still growing.** Until you paused, dropping an SVG or opening a project replaced them at once, though Undo brought them back.
- **No empty files.** With no lines and the boundary hidden, SVG, DXF and PNG are off and say why.
- **Average segment is right for closed lines.** It read high: 3.72 mm for 3.57 at the default start.
- The advice to keep the repel radius under about 5 segment lengths came up from 4. It now comes up over 5.
- Tips that weren't right: a new seed starts Circles and Cells again; in a jigsaw, Grow stops by itself, an imported drawing's other paths aren't used, and a new width cuts new pieces; the PNG limits are this app's own, not every browser's. The Viridis credit now names Eric Firing too.
- Checked in Chrome and in WebKit, the engine Safari uses, by mouse, touch and keyboard. Grow gives the same lines as before, to the last bit, in 14 designs. There are 168 tests, 13 of them new.

## 1.10.0 2026-12-28

- **A boundary you import keeps its own curves.** With Smooth curves on, the DXF, SVG and Laser SVG now hold it as you drew it, with sharp corners still sharp, holes too. Before, it came out as short straight sides: the pill in the tests had about 260 points in Illustrator, and now has 6. In the DXF it's one closed spline. A boundary with only straight sides is still a polyline.
- **Import the SVG again to get this in an older project.** Projects saved before 1.10.0 hold only the short straight sides, so they open and export as before.
- **More jigsaws come into CAD with every piece closed.** In 1.9.0, seams could stop short of a round frame, by up to 0.008 mm, or a hair short of an imported one, mostly with Edge corners fixed or before growing. Some curved past an imported frame by up to 0.03 mm. The frame's curve also has a point wherever a seam meets it now, as Fusion could miss a seam that ended part way along a curve and take two pieces for one. Over the same kinds of puzzle in ten imported frames, Fusion found the right number in 18 of 35 files from 1.9.0, and now in 46 of 49. In the other 3, growth itself pressed a seam against the frame; the Measurements panel's Narrowest part shows that.
- **Seams stay inside thin and holed frames.** In icon-like shapes with narrow bands, sharp notches or holes, a seam could run straight across a hole or cut a corner outside the frame, by up to 1.8 mm. That happened in 60 of 320 test puzzles, and now a seam strays 0.04 mm at most. Ordinary shapes grow as before. Growing in frames with holes or notches takes up to about 16 % longer, and longer still in very thin ones.
- **You're told when the browser can't keep your work.** With its storage full or blocked, the last session was lost without a word when the page closed, and an older one could come back. Now a message says so, the File tab keeps a note, and the browser asks before the page closes.
- **Laser advice by program.** The File tab now has a line each for LightBurn, xTool, Glowforge, Universal, Trotec and Ponoko, checked against the makers' own help pages. Universal and Trotec cut only their own colours, so the orange frame needs changing there.
- Warnings are easier to read in light mode: the orange text was too pale, at a contrast of about 2 to 1, and is now over 4.5 to 1.
- A sheet in pixels now says on the File tab that its SVG has no real size, and to choose millimetres or inches for cutting.
- Where the end of a seam slid along the frame and left a node crowded against it, the exported curve leaves that one node out.
- With Smooth curves off, the file format is the same as before.
- Checked in Fusion, Rhino 9 and Illustrator 2027; in Chrome, in Safari on a Mac and on a simulated iPhone and two iPads; and with 1,137 real SVG files. AutoCAD, laser software and Firefox weren't at hand to try. There are 155 tests, 21 of them new.

## 1.9.0 2026-12-28

- **The DXF holds real curves.** Each line, or each seam of a jigsaw, is now one smooth spline through every node. Before, it was a polyline of short straight sides, even with Smooth curves on, which only the SVG followed. Direction and curvature both run on through every node, so a shape you extrude from it has smooth walls.
- **A round boundary is a true circle or ellipse.** It used to be a polygon of hundreds of short sides. Boundaries you import are still polylines.
- **Every piece of a jigsaw comes in closed.** Seams end exactly on the frame and stay inside it. In Fusion, the old file for a 40-piece puzzle gave 33 closed areas, because some seams stopped a hair short; now it gives all 40, ready to extrude.
- **If your software can't read splines,** turn **Smooth curves** off on the File tab. You then get the same DXF as before, straight sides in the older R12 format. Splines need a newer one, AutoCAD 2000's.
- Between nodes the DXF's curve and the SVG's are a little different, by up to about 0.3 mm on the designs measured (0.1 mm in jigsaws), as the SVG's keeps its direction but not its curvature. For a puzzle, cut all of it from one file.
- Checked in Illustrator 2027, Rhino 9 and Fusion, and by driving the app in Chrome and in WebKit, the engine Safari uses, at all four jigsaw looks. AutoCAD and laser software weren't at hand to try. There are 134 tests, 11 of them new.

## 1.8.3 2026-12-28

- **Pinching with the Erase tool no longer removes a line.** On a touch screen a line went as soon as the first finger landed, so zooming with two fingers could take one away. Now it goes when a single finger lifts. With a mouse it still goes on the press. The Erase caption now says that two fingers pan and zoom.
- **Auto relax says how to stop it by touch.** Once a jigsaw's cells are still or settled, the status said "press P to stop", also on screens without a keyboard. By touch it now says "tap Auto relax to stop".
- **Undo and Redo stay on the screen.** A long status made the bar under the sheet wider than its column, up to 313 px in the windows tried, which pushed Redo off the screen on an iPad and in a small laptop window. The status now wraps onto more lines instead.
- When a circle has no room, the message says "Try between the lines" instead of "Click", which suits a finger too.
- Checked in Chrome and in WebKit, the engine Safari uses, on nine simulated phone and tablet screens and in three window sizes with a mouse, and in Safari on a simulated iPad. There are 123 tests, 7 of them new.

## 1.8.2 2026-12-27

- **The caption over the sheet fits touch screens.** On tablets, and on a phone held sideways, it said "Click for a circle · Space+drag to pan · Scroll to zoom", which needs a mouse and keys. By touch it now reads "Tap for a circle · Two fingers pan and zoom", and Erase, Pan and Jigsaw have touch captions of their own. With a mouse they say what they did before. Phones held upright still show no caption.
- Checked with each tool and in Jigsaw, with a mouse in Chrome and in WebKit, the engine Safari uses, on six simulated touch screens, and in Safari on a simulated iPad. Everything the touch captions say was tried by touch on a simulated tablet, and works. Nothing else changed. There are 116 tests, 2 of them new.

## 1.8.1 2026-12-27

- **The quick start's first step works on touch screens.** It told everyone to press Space to grow and L to relax, also on phones and tablets, which have no keys to press. A touch screen now reads "tap **Grow**" and "tap **Relax**", with Relax's wave icon beside the word, because phones show only the icon on the button. With a mouse it says what it did before.
- Checked with a mouse in Chrome and in WebKit, the engine Safari uses, on five simulated phone and tablet screens, and in Safari on a simulated iPhone. On two of the phones, tapping Grow and then Relax did what the step says. Nothing else changed. There are 114 tests, 1 of them new.

## 1.8.0 2026-12-27

- **Cut a jigsaw's frame last.** In the Laser SVG the frame is now orange, and the seams and holes stay red. Before, everything was red, so laser software saw one job; if it cut the frame first, the pieces could move while their seams were still being cut. Now you can put orange last.
- **The DXF has the frame on a layer of its own.** It's orange, on `FRAME`, and comes last. It used to come first, on `LINES` with the seams. If your CAM picks up `LINES`, add `FRAME`. Holes in the frame stay with the seams, since they're cut first.
- **Your laser software now shows two colours to set up.** Set both to cut, with orange last. If your laser cuts only certain colours, such as red, change the frame to one of them. The File tab says so.
- Why orange: some programs run colours in a fixed order, and blue, the usual second colour, can come before red. In LightBurn's list, blue is 01, red 02 and orange 05. Voronoi Studio's cut files use the same colours.
- Nothing else in the files changed: on 24 designs, 12 of them jigsaws, every line is the same, and line drawings are the same to the last byte. In Illustrator the frame comes in orange from both files. LightBurn wasn't at hand to try, so look at its preview before the first cut. There are 113 tests, 2 of them new.

## 1.7.1 2026-12-27

- **The quick start fits touch screens.** It told everyone to "Hover over any control to see what it does", also on phones and tablets, where nothing can hover. A touch screen now reads "On the sheet, one finger uses the current tool, and two fingers pan and zoom." With a mouse it says what it did before.
- Checked with a mouse in Chrome and in WebKit, the engine Safari uses, on five simulated phone and tablet screens, and in Safari on a simulated iPhone. Nothing else changed. There are 111 tests, 2 of them new.

## 1.7.0 2026-12-20

- **Corners on the frame can slide.** The Cells section has a new choice, Edge corners: Slide or Fixed, beside Inside corners (Move or Fixed, which was Corners). A sliding corner moves along the frame and never off it, so its seam meets the frame squarely and the fingers beside the frame come out wider: at Classic in a rectangle the narrowest part went from 3.9 to 5.9 mm. Slide up to sets how far a corner can go, one finger width to start. Much farther, the seams beside a crowded frame drag their corners along until the pieces round the edge become strips. Slide is the new default; projects made before open with their corners fixed, as they were made. At Waves, where the fingers are widest, sliding makes the narrowest part a little narrower (6.8 to 6.1 mm in the default disc).
- **Pieces follow their seams to the frame.** Each piece's stretch of frame is drawn from where its seams end now, so the pieces still fill the frame exactly in the colour fills, the SVG fills and the measurements.
- **The README's jigsaw table is measured again.** 1.6.1's table came from an earlier build: its Classic puzzle's narrowest part was 4.4 mm, not 6.3. The new table is for sliding corners, with the fixed ones beside it.

## 1.6.1 2026-12-20

- **Honest about locking.** Only seams that hook back hold two pieces together. Measured on 40-piece puzzles, 1–3 seams in 100 lock at Classic, about 1 in 5 at Coral and 5 in 6 at Maze. The look tips, the Growth tip and the README now say so, and Classic suggests a tray or the frame. 1.6.0 said Classic pieces lock together.
- **Relax keeps the seams' length.** Switching between Relax and Grow used to lengthen the seams a little more each time (three turns lengthened them by a quarter). Now they stay at the length Growth sets.
- **Auto relax waits once the cells are still.** Once no point moves 0.1 % of a piece in a round (about round 100 at 40 cells), it stops counting rounds and says so, until you press Stop. A long Auto relax used to make a reload, an opened file or a new size freeze the page for seconds while every round was worked out again. A new frame now relaxes from the start while Auto relax is on, as a new cell count does.
- **No uncut patches.** In a rare layout (about 1 in 3,600, unrelaxed), a tiny piece could drop out of the cut, leaving a patch with no seam round it. It's kept now.
- **A frame of separate shapes cuts right.** In the Laser SVG, a second outline in an imported frame used to be cut first, as if it were a hole, so its pieces came loose early. Holes are cut first and every outline last.
- **No red warnings while the seams move.** As cells relax and seams grow, they pass close to each other and the frame for a moment, so the narrowest part dipped below the board's thickness and the red ring and warning flickered on and off. The narrowest part still updates, with "so far", and is checked against the board once the seams stop.
- **Clearer readouts and words.** Lengths keep their number and unit on one line when a hint wraps ("3 mm", not "3" and "mm" on two lines). Nodes reads "1,728 (limit 1,449)" when straight seams start with more nodes than they need, as at Waves, not "1,728 of 1,449". Switching modes asks "Leave the jigsaw?" or "Make a jigsaw?" and clears the last run's message. On phones a long status wraps instead of running off the edge. The Laser SVG tip has the cuts in the right order (holes first), LightBurn's Line mode, a kerf of 0.1–0.3 mm, and the narrowest part notes the wood is about one kerf narrower. The thin-part advice says "at least" and to check again, and the podocyte tip is more exact.

## 1.6.0 2026-12-20

- **Jigsaw mode.** Switch **Lines | Jigsaw** at the top of the panel. The frame (a rectangle, an ellipse or an imported shape, holes and all) is cut into Voronoi cells, one per piece, and the seams between them grow by differential growth into fingers that lock the pieces together, then stop by themselves once they've settled. Four looks on the Grow tab, **Waves**, **Classic**, **Coral** and **Maze**, set **Growth** at 5, 25, 50 and 100 %; **Finger width** sets how wide the fingers are, and every regular control still works. The recipe came from a full factorial study of the forces: at every look, 40 pieces in a 200 mm disc settle with no sharp kinks, pieces between 23 and 34 mm across, in 7 to 22 s.
- **Corners that move or stay.** Where three seams meet, the corner can move as they grow, so they leave it evenly spread, about 120° apart, with no spikes or cusps; or stay fixed, so pieces stay even in size.
- **Auto relax for the cells.** As in Voronoi Studio, the cells relax a round at a time (Lloyd's method), so you can watch scattered cells even out into rounder pieces, close to hexagons. It runs until you press **Auto relax** (P) again, or Grow; the hint says when the cells have settled. **Relax rounds** sets the count by hand, **Cells** how many pieces (2–400), and **New layout** scatters new ones.
- **Relax, in both modes.** A new **Relax** button (L) lets lines push apart and smooth their kinks without growing: no new nodes, and no longer. It runs until you press Stop. In a test, a grown line's sharp kinks went from 35 to 10.
- **Laser SVG.** The File tab writes a jigsaw ready to cut: every cut once, as a red hairline at real size, holes first, the seams in an order that keeps the laser's travel short, and the frame last, so pieces stay put until the end. The tab says which laser software reads red hairlines as cuts, and that no kerf offset is needed.
- **Checked against your board.** The measurements show the pieces' sizes, the cut length and the **narrowest part** of any piece, away from the corners where seams meet. Set **Board thickness**, and a finger narrower than the board is thick is ringed in red, with the finger width that would fix it.
- **Soft colours, one per piece.** Each piece is filled in its own soft colour, different from its neighbours, in the view, SVG and PNG.
- **New growth, more natural.** In a jigsaw, when there isn't room for every new node, nodes go at the middle of long edges picked at random, rather than the first along each seam, so no end grows first.
- **For apps using the engine.** `GrowthParams` has optional `maxLength`, `relax`, `randomSplits`, `jointSteer`, `minGap` and `settleSteps`, and `Grower` takes joints (line ends tied together) and a `hold`, the length lines that stopped growing are held at, so a run that is saved and continued ends exactly as one that never stopped. Left out, growth is unchanged, bit for bit.
- **Fixes.** After **New**, opening a file no longer asks to discard the empty design.

## 1.5.0 2026-12-14

- **Ends that move, for apps using the engine.** `GrowthParams` has an optional `endDamping`, from 0 to 1: how much an open line's two ends move against a node in its middle. Left out, it is 0.15 as before, bit for bit, so the app, saved projects and exports are unchanged. At 1 the ends move as freely as any node: in a test line across a square the two ends moved 108 mm between them in 300 steps, against 18 mm at 0.15, with no crossings. Gil's portfolio site uses it so the seams on its home page slide along the margin instead of staying pinned.

## 1.4.2 2026-11-10

- **Lining up in Illustrator, said right.** An export pasted in place lands on the figure it came from: open the SVG in Illustrator, select all, copy, and choose Edit › Paste in Place in your file. Checked in Illustrator 2026 with a coronal-section figure, it landed on the figure's outline within 0.01 mm. File › Place doesn't line it up: it brings the drawing in sized to its own lines, not the page, so placing it at the artboard's corner, as the File tab said, put it 7 mm right and 9.5 mm down. The File tab and README now say to paste in place.
- **Checked in Illustrator 2026.** Save a Copy as SVG writes a hidden layer as `class="st1"` with `.st1{display:none;}`: 1.4.0 imported its leader lines as 2 lines to grow, and 1.4.1 leaves them out. A 300 ppi PNG from 1.4.1 places at 199.98 × 170.01 mm on the 200 × 170 mm artboard, where 1.4.0's placed at 833 × 708 mm. The SVG opens on the same artboard, with each fill a compound path with the ventricles cut out.

## 1.4.1 2026-11-10

Fixes from three rounds of QA, the third of them real design jobs in the released app: a coronal-section figure from Illustrator with fine folds in the cortex, a laser-engraved 100 mm coaster, and an A5 pen-plotter print with a PNG to post.

- **The Outline start fits any outline.** It's now the boundary set in from every edge, holes and all, as an offset path is, so its lines never cross the boundary, a hole or each other. Before, each point moved in on its own. In the coronal section, with a narrow fissure and two close ventricles, points either side of the fissure landed up to 31 mm apart, and the lines round the ventricles overlapped the outline's: 5 crossings of the boundary and holes, 195 of each other. Growth was held back from the first step: "packed too tightly" for all of 150 s, jagged lines, 6,985 nodes, and lines through the ventricles. Now it's one clean line that fills the section in 4.8 s, with no crossings.
- **Fill keeps holes clear.** A closed line that goes round a hole in the boundary, like a ventricle, filled over the hole too. The preview, PNG and SVG now leave holes empty. In SVG each hole is cut out of the fill's compound path, so the fill stays one shape to recolour in Illustrator.
- **Hidden layers stay out.** Paths hidden by a class in the file's style sheet (`.st1{display:none}`), as SVG saved from Illustrator writes them, were imported and grew: a figure's hidden leader lines became 2 lines to grow, and 2 more were left out as outside. Elements hidden by a class, a style or an attribute are now left out, as Illustrator doesn't draw them.
- **PNGs place at real size.** A PNG now records its pixels per inch. Without it, Illustrator, InDesign and Photoshop read 72 pixels per inch, so the coaster at 300 ppi placed at 417 mm instead of 100 mm, and the figure at 833 × 708 mm instead of 200 × 170 mm.

## 1.4.0 2026-11-09

- **Position for cells.** A grid of nine points under Size, like Illustrator's reference point, puts a smaller area of cells in the middle or against a side or corner of the boundary, so the cells burst out only the other way. Bottom left gives Gil's sketch: cells packed against the left and bottom, bursting out at the top and right. In a rectangle the area sits flush with both sides; in a circle it touches the edge at the corner's angle. At Size 100 % the cells fill the whole boundary, so Position is unavailable and says why. Before, a smaller area always sat in the middle, so cells burst out on every side.
- **No made-up holes.** Below 100 %, the area for cells in an outline with a hole held a smaller copy of the hole where there was none, which the cells went round. It now keeps out only the outline's real holes.

## 1.3.0 2026-11-09

- **Coloured Voronoi cells.** A new **Cells** start on the Shape tab fills the boundary with Voronoi cells, each a closed line that grows into a branching piece of its own, packed against its neighbours like jigsaw pieces. The cells fill a circle, a rectangle or an imported outline to its edges, holes included: Gil's JHU ICE page fills around its ticket-shaped window. **Count** sets how many (2–200), **Gap** how far apart neighbours start, and the seed places them. **Size** below 100 % fills a smaller copy of the outline, so the cells burst out of it as they grow. **Colour the cells** fills each one in its own colour from a rainbow, purple on the left to red on the right.
- **A colour for each line.** **Colours: Gradient** on the Style tab gives every line, its fill and its nodes their own colour, from where the line started: Rainbow, Sunset, Ocean, Viridis, or your two colours, in any direction. A line keeps its colour as it grows. It works for every start, drawn and imported lines included. Before, every line was one colour. In SVG each path carries its own colour, with the fills still in their own group under the lines; PNG has the colours too; DXF holds the lines only, as before.
- **Auto tune suits cells.** Auto tune reads the Cells start as one cell's line. Tuned on all 30 cells together, the Illustrator panel's rules picked a 6.7 mm segment length, so long that the cells shrank and stopped: 361 nodes grew to 492. Now, at 2.6 mm, 30 cells in the default circle grow from 917 nodes to 2,160 in under a second. Small cells get finer lines, with more nodes.

## 1.2.1 2026-11-09

- **One closed path up to 32,000 nodes, and DXF opens whole in Illustrator.** Tested in Illustrator 2026: it keeps a path's point count in 16 bits, so a path of 32,767 points or more opens empty or cut short (an 82,406-point line opened as 16,870, an 80,000-point DXF polyline as 14,464), and Join refuses to make one (30,001 points joined, 40,001 didn't). Closed paths of 32,000 points open whole. SVG and DXF now write a line of up to 32,000 nodes as one path, closed if the line is; before, SVG split lines at 10,000. A longer line is pieces of up to 32,000 that meet end to end, now in DXF too, where it had been one polyline that Illustrator cut short. The File tab says when a line exports in pieces, and how to keep it whole. Checked by exporting from the app and opening in Illustrator: a 30,000-node circle opened as one closed path in SVG and DXF, and an 80,000-node line as 3 pieces holding every point, with its fill whole.

## 1.2.0 2026-11-09

- **Fill.** A new Fill switch and colour on the Style tab fill the inside of each closed line, for a two-tone pattern, in the preview, SVG and PNG. In SVG the fill is its own group, `fill`, under the lines, so either can be used or removed in Illustrator. Filling the split pieces of a long line in Illustrator closed each with a straight edge, leaving solid wedges across Gil's ticket design. Line Growth's fill is one compound path per line, of open pieces plus a part whose edges cancel theirs, so it fills exactly like the whole line. Checked in Illustrator 2026 by script: Gil's 82,406-node line opened with all 82,432 points (the line plus its 26 cuts) and filled cleanly. DXF holds the lines only.
- **Checked in Illustrator.** Illustrator 2026 kept only 16,870 of the 82,406 points of Gil's line written as one path, and lines split into pieces of up to 10,000 open whole. Straight and curved test paths of up to 16,871 points opened whole too, but took minutes each, so pieces stay at 10,000.

## 1.1.2 2026-11-08

- **Long lines open whole in Illustrator.** Illustrator cuts a path off at about 32,000 anchor points and closes what's left with a straight line back to the start. Gil's Voronoi ticket design, one line of 83,142 nodes, opened as a patch of coral with a diagonal line across the page. SVG export now writes a line of more than 10,000 nodes as a group of paths of up to 10,000 that meet end to end, with the same curves. Lines of up to 10,000 nodes are written as before.

## 1.1.1 2026-11-08

- **SVGs that are pictures can be imported.** When Illustrator can't write a shape's look as SVG, it saves a picture of the shape, trimmed to its outline by a clipping mask. Such a file has no paths, so importing it said "This SVG has no paths or shapes to use." Line Growth now uses the clipping mask's outline when a file has no shapes of its own, and the status says so. Gil's JHU ICE asset, a page with a ticket-shaped window, now imports, and lines grow around the window. A file that is only a picture, with no clipping mask, says so and how to fix it in Illustrator.

## 1.1.0 2026-11-08

- **Max nodes sets how fine the lines are.** With Auto tune on, raise Max nodes above Auto tune's choice and Auto tune keeps your number and scales the segment length, repel radius, step size and line width to suit it: four times the nodes, lines half as far apart, with the same forces and look. Before, lines filled the shape at the panel's lengths and stopped, so a higher Max nodes did nothing. The default circle at 9,000 nodes now fills to 9,000 in 6.5 s, and Gil's pill with a hole at 20,000 fills to 17,637. It works while lines grow, and a new shape or start keeps your number. Lower than Auto tune's choice, Max nodes only caps the nodes, as before. Turning Auto tune off and on again hands Max nodes back to Auto tune.
- **Detailed drawings grow freely.** Gil's Voronoi Studio export, packed too tightly at Auto tune's lengths, grows without the warning at 12,000 nodes. When lines are packed too tightly with Auto tune on, the status now suggests raising Max nodes.
- **A new icon.** White coral inside a mint ring, like the app's own sheet and boundary, grown by Line Growth's engine. There's also an icon for adding the site to an iPhone or iPad home screen.

## 1.0.2 2026-11-08

Fixes from three rounds of QA (functionality, UI/UX, and real use with Gil's files).

- **Lines that start out touching can grow.** In an imported drawing whose lines meet, such as the edges of a Voronoi pattern meeting at its corners, the crossing check held every touching node still, so the lines froze there. Before growth starts, a closed line that touches another is now set in by a quarter of the segment length, and an open line's touching end is drawn back by as much. In Gil's Voronoi Studio export, nodes held back per step fell from 611 to 168. In a honeycomb of separate edges, they fell from all of them to none.
- **The status says when lines have filled the shape.** Below Max nodes, lines stop adding nodes once they fill the boundary at the segment length. The status kept saying "Growing" while nothing grew. It now says "Filled at this segment length, settling", and the Max nodes and Nodes descriptions say a smaller segment length makes room for more.
- **Growth survives a reload.** The design was kept only while paused, so reloading or closing the tab mid-run lost the run (479 steps back to 0 in a test). It's now kept every 5 seconds while lines grow, and whenever the page is hidden or closed.
- **Better advice when lines are packed too tightly.** For a detailed drawing the status suggested a lower Repulsion, which made it worse with Gil's Voronoi export: 281 nodes held per step against 198. It now suggests a smaller segment length, repel radius and step size with a higher Max nodes, which brought it to 14.
- **A cut-off SVG** says it's cut short or damaged, rather than that it has no paths.
- **Measurements fit narrow windows.** A value that doesn't fit beside its label moves to its own line instead of breaking up.
- **A clearer README demo.** Its captions are larger and stay up long enough to read, and the mint boundary keeps its colour in the GIF.

## 1.0.1 2026-11-08

- **Drawn lines never cross other lines.** A line you draw stops where it meets another line, or itself, and the status says why. A clicked circle shrinks to fit between the lines round it, and a click on a line says there's no room. Before, a line drawn across grown lines crossed them.
- **Lines that cross no longer freeze.** The crossing check held back every node of two edges that already crossed, as lines drawn over each other or crossing in an imported drawing do, so those lines stopped moving there for good and the status wrongly said lines were packed too tightly. Now only moves that would make a new crossing are held back. Ordinary growth is unchanged, and so is its speed.
- **The "packed too tightly" warning** names the repel radius only when it's more than 4 segment lengths, and suggests Auto tune only when it's off. Before, it could say a repel radius of 2.6 segment lengths should be kept under 5.
- **A demo** at the top of the README, also as an MP4 video with the release.

## 1.0.0 2026-11-08

First release of Line Growth, rebuilt from Gil's Differential Growth panel for Illustrator as a browser app. The panel's growth rules, Auto tune, multiple growth paths, settling at the node limit, the boundary guide and its controls are all here, and:

- **Runs in the browser.** No Illustrator or install needed. Import an SVG instead of Capture: the largest closed path is the boundary and every other path grows, as before. Export SVG instead of Insert: the page matches the imported artboard, so the result lines up with your artwork.
- **Holes.** Closed paths drawn into the boundary as a compound path are holes the lines keep out of.
- **23× faster per step.** At the panel's 2,600-node cap a step takes 1.25 ms instead of 28 ms, and growth runs off the page, so the view stays smooth. Max nodes now goes to 100,000.
- **Start shapes.** Circle, Line, Circles and Outline, or lines you draw on the sheet, even while they grow. Click to add a small circle; Erase removes a line.
- **Lines never cross.** With a small segment length the panel's rules let lines cross during fast folding. Any move that would cross another line is now held back, so files are safe to plot and cut. Moves that cross nothing are unchanged. When settings are so out of balance that lines can barely move, the status says so.
- **Randomness and seed.** New nodes can be nudged sideways so even shapes break into organic folds; at 0 % growth follows the panel's rules. The same seed always grows the same lines.
- **Real sizes.** Sheets in mm, inches, points or pixels, with presets. SVG, DXF and PNG export at real size, with smooth curves in SVG. Exports hold what the view shows, including the boundary and nodes when they're shown.
- **Changing the segment length no longer restarts the growth.** It applies to the lines as they are; Reset starts again.
- **Turning Auto tune on** tunes straight away and keeps the lines grown so far.
- **Projects.** Save and open `.linegrowth.json` files with every node, and keep growing exactly where you left off. The current design also comes back after a reload.
- **Undo and redo** for every change, including each growth run.
- **Help in the app.** Every control describes itself on hover or keyboard focus, unavailable controls say why, a quick start greets first visits, and **?** lists every shortcut.
- Works at desktop, tablet and phone sizes, in light and dark mode, in the style of Apple's Liquid Glass. On touch screens one finger draws and two fingers pan and zoom.
