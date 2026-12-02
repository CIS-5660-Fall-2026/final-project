# Circulation-first generation — v0.4

The project is a 2D dungeon generator for roguelikes. This revision changes how space is generated. A room-count target is filled around shared circulation, with short room-to-room clusters as a fallback. The result is not a traced castle floor plan or a set of authored map images.

## Reproduce the review

Run `npm ci`, `npm test`, `npm run build`, and `npm run examples`. The last command regenerates three SVGs, complete JSON maps and `review-report.json` in this directory. Open `gallery.html` for the comparison. Start `npm run dev -- --port 5173 --strictPort`, then run `node scripts/capture-review.mjs` to capture the PNGs and run the browser smoke checks. The capture script uses an isolated headless Chrome profile; set `CHROME_BIN` if Chrome is installed elsewhere.

## Algorithm

1. **Allocate a circulation program.** Reserve an entrance, a shared gallery and a junction hall. Depending on the selected grammar and room budget, attach a rounded return loop, a semicircular bypass, a cross gallery or an oblique branch terminating in another chamber. These footprints exist before side rooms are placed. The graph includes circulation spaces as nodes, so several rooms can share the same corridor.
2. **Construct actual passage geometry.** Lines and circular arcs are centerline primitives. Offset the arc radius by half the passage width to construct concentric walls. Quarter turns meet straight segments tangentially. Sharp turns get square joins with body clearance. Arc tessellation has at most 0.015 tile chord error at the outside wall. An oblique wing changes the local geometry; it is not a rotation of the final illustration.
3. **Allocate frontages.** Sample possible bays on both sides of each passage. Rank bays by their distance from existing doors and junctions, so a finite room budget serves otherwise empty stretches. Opposing bays can share dimensions and shapes according to the symmetry parameter. Move a complete bay or shrink its dimensions if clearance fails; never slide only the doorway to a random wall pixel.
4. **Admit rooms through constraints.** Require at least 1.12 tiles of separation from unrelated space contours. Place a two-tile opening on a centered face or a radial port. Reject portal strips that cut unrelated rooms or other reserved passages. If frontage placement cannot fill the requested budget, attach compact room groups at eligible face midpoints with short links. Attempts are bounded; a genuine budget shortfall produces a warning.
5. **Derive navigation from the complete floor.** Boolean-union the spaces and portal strips first, then sample tile centers. Sampling each primitive separately would omit centers exactly on shared boundaries. Choose a distant goal by an actual four-neighbor floor route. Populate rooms with reserved entrance paths and doorway footprints; assign keys outside their own locked branches.
6. **Render and audit.** Draw the merged floor boundary once, followed by the shared grid and doorway symbols. Do not stroke room and corridor polygons independently: that would reintroduce black seams. Validate the graph, continuous floor, sampled floor and usable route against one another.

The new grammar is parametric but deliberately bounded: it has a shared spine, optional bypasses, optional branches and constrained room growth. It is not a general architectural optimizer or an arbitrary mission-graph solver. `mixed`, `gallery` and `arcade` select these structural rules; the five earlier room-growth modes remain available separately.

## Tile contract

- One map unit is one tile. Grid origin is globally `(0, 0)`, including rooms, corridors and rotated wings. The default is a dashed unit grid; the half-size grid is an inspection option.
- Room widths/depths are whole-tile modules. Polygon bevels use half-tile positions in the room's local frame. Orthogonal frontage stations, normal wall positions and gaps use whole/half units. Shared passages are 3 or 4 tiles wide, ordinary openings are 2 tiles, and the normal door-to-corridor gap is 1.5 tiles. Bypass centers and radii use half-tile increments.
- `room.module` records the room's origin, dimensions and orientation. **An oblique or radially attached room has a local frame:** its transformed vertices are not all on the global half-grid. Curves also cut global tiles between their control points. Quantizing every sampled curve vertex would destroy smoothness and constant passage width; this implementation does not claim that every wall vertex is globally grid-snapped.
- JSON `geometry.tiles.full` lists fully covered unit squares. `geometry.tiles.partial` gives boundary-cell coordinates, covered area fraction, and the actual clipped polygon rings in global coordinates. This distinguishes half tiles, diagonal cuts and curved fragments. `geometry.floorContours` supplies the complete collision outline. Curves are exported as sampled contours plus their analytic centerline definitions.
- The top-level `floor` list is a set of **navigation-center samples**, not a list of completely walkable square tiles. A future controller should use the clipped polygons/contours and account for the player's radius. VOX remains a coarse visualization.

## Inspection and outputs

The five stages are Circulation, Room frontages, Doorways, Contents and Final. The graph overlay shows circulation centerlines as well as connections. Room numbers count chambers, while JSON space IDs also include circulation nodes. Procedural fan stairs mark the entry and goal in 2D; they do not generate another playable floor.

The three review maps deliberately show linework, tiles and room numbers. Furnishings and water remain available as separate controls. These images are generated from repository code, with no AI-generated map artwork or copied Watabou assets.

| Example | Seed | Chambers | Graph cycles | Curved passage primitives | Oblique galleries |
| --- | --- | --- | --- | --- | --- |
| Shared galleries | 5660 | 24 | 2 | 2 quarter turns | 0 |
| Mixed circulation | 1473 | 20 | 1 | 2 quarter turns | 1 |
| Semicircular bypass | 2306 | 18 | 1 | 1 semicircle | 0 |

`maxUninterruptedWalk` measures distance between successive doors/junctions along passage centerlines, using sampled projection. It is approximately 11–13 tiles in these three examples. It is a measured diagnostic, not a guaranteed cap for every seed or a gameplay pacing score. A shared gallery can be long overall because it serves many entrances.

## Validation and limits

The suite combines 200 configurations of the retained room-growth modes and 108 configurations of the new circulation modes. New fixtures cover 4–48 chambers, shape policies, curve/diagonal toggles, loops and dense props. Every fixture is regenerated to check determinism. Assertions include continuous and raster connectivity, room budgets, doorway width/orientation, intersection ownership, corridor-body clearance, route availability, lock/key order, exact JSON round-trip, stages and tile coverage. Mutated doorways and contours must fail validation. The TAP result is saved in `tests.tap`; the example-specific results are in `review-report.json`.

Local symmetry is a placement preference, so collisions and an odd budget can break a pair. Loops change the structural program and can also change the resulting room placement. With very small budgets, optional motifs are omitted. The new grammars currently choose rectangles, circles/ellipses, apses, hexagons and octagons; L/cross/courtyard forms remain in the older growth modes. Complete multi-floor generation, a character controller, encounters and mission progression are outside this revision.

## Design references and attribution

- [Watabou, One Page Dungeon](https://watabou.github.io/one-page-dungeon/): reference for legible one-page maps, varied rooms and globally consistent tile grids. No source or artwork from Watabou is redistributed.
- [Joel Burgess, Skyrim's modular approach to level design](https://www.gamedeveloper.com/design/skyrim-s-modular-approach-to-level-design): modular metrics and connectivity informed the tile and doorway constraints.
- [Joris Dormans, Adventures in Level Design](https://pcgworkshop.com/archive/dormans2010adventures.pdf): separation of structure and spatial realization informed the generation stages.
- [Ludomotion, Level generation](https://www.ludomotion.com/blogs/level-generation/): a reference for considering return routes and exploration structure as part of generation.
- [Merrell et al., Computer-Generated Residential Building Layouts](https://vladlen.info/papers/architecture.pdf): a reference for spatial programs and adjacency constraints; this project does not reproduce residential layouts or solve their optimization problem.

The grammar, placement rules, seeded generation, navigation and rendering are original project code. The `polygon-clipping` dependency supplies Boolean polygon operations.
