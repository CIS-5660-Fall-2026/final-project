# Spatial programs and rectangular assembly

The default `program` engine is identified by `planner.algorithm = spatial-program-v2`. Main UI controls always use this engine. The [earlier circulation planner](circulation-v1.md) remains in code for historical exports and regression tests.

## Reproduce

Use Node.js 24+. Run `npm ci`, `npm test`, `npm run build`, and `npm run examples`. The last command generates three fixed review maps, a winged-junction example and the two reported-seed regressions, each with 20 base spaces plus independent narrow passages with identical settings except seed, including SVG, restorable JSON and `review-report.json`. Start `npm run dev -- --port 5173 --strictPort`, then run `node scripts/capture-review.mjs` for actual PNGs and browser checks. Chrome uses a separate headless profile. Set `CHROME_BIN` if needed. `CAPTURE_ONLY=1` skips UI checks; `REVIEW_NAMES` selects comma-separated example names.

## Circulation layer added after geometry review

The approved room grammar is unchanged. Before embedding, `traffic-program.ts` inserts independent two-tile-wide straight/turning circulation spaces along selected public connections, and transfers a spare branch onto a passage side when the original distributor can retain three faces. These nodes are additional to the room budget. Public circulation is fitted with the rooms; it is not a drawn line over existing geometry. Narrow passage end caps carry the through route, while side frontages can receive terminal attachments. The actual corridor polygons participate in collision, navigation and semantic checks.

[Visual comparison with Watabou](visual-review.md) documents both improvements and remaining differences. `scripts/geometry-review.ts` draws only the floor union and grid. `circulation-metrics.ts` measures the longest run between circulation attachments.

## Pipeline

1. **Brief and graph.** The seed determines preferred depth and the fraction of circulation spaces. Alternative adjacency trees vary the branch arrangement. Every circulation node serves onward traffic or a destination. Entrance, goal and main-route tags are independent of geometry. The deepest terminal is the goal.
2. **Structural demands.** Estimate traffic between branches to choose the main hall. Other branch nodes become smaller junctions or galleries serving several destinations. Two-door spaces choose opposed or orthogonal door relations. Large terminal area is handled by a larger rectangle; medium L destinations reserve a main-bay entrance with a screened recess. A secondary distributor with two comparable public branches can use paired wings, at most once per map. These are game-space heuristics, not building-code requirements.
3. **Construct modules.** Union one rectangle, a two-bay L, a three-bay offset Z, or a three-bay U. Each family has dimension variants and quarter rotations. A regular main hall requires at least three occupied faces and onward public circulation. Round mode prefers a circle; polygonal mode prefers a regular octagon; mixed mode searches circle/hexagon/octagon alternatives. Hexagons use six real face-centred ports. No anisotropic scaling or ellipses are used. `spatial.portLayout` reserves the actual component interfaces: `turning-bays`, `offset-bays`, `paired-wings`, or `recessed-end`. Public L/Z rooms traverse separate components; U rooms receive the approach at the crossbar and connect both mirrored outer wings onward.
4. **Reserve circulation.** Independent narrow straight/turning passages connect selected room groups before embedding.  Galleries are four tiles wide. Their length is estimated by distributing terminal frontage demand between both sides. Three-terminal galleries use paired bays. Public circulation is placed before terminal rooms. Forward checks use actual child footprints to reject placements that obstruct all remaining frontages.
5. **Search placements.** Align opposing ports and move complete rectangular modules on the half-grid. Consider wall gaps of 0.5, 1.5 and 2.5 tiles. Hexagonal faces also admit short angled connections with perpendicular approaches. Reject overlap, portals through unrelated rooms, blocked existing portals and incompatible doorway relations. Future children reserve mutually compatible openings; an opening or required face cannot be double-counted. Rank by area growth, aspect, branch proximity, return contacts, bay regularity and gap length. Search is bounded at 80 expansions and one million probe candidates per alternative, with at most 36 programs. Compare up to three feasible alternatives. Later alternatives prefer shallower branching, not a chain.
6. **Check composition and add return links.** At each completed embedding, reject excessive bounds aspect, principal-axis concentration or sparse occupancy; rejected layouts backtrack. The final candidate score also penalizes elongation. Aligned public ports may add short returns. Afterwards, eligible perpendicular public ports may add tangent line/quarter-arc/line returns with collision clearance. Terminal rooms are excluded. Loop demand is a soft target and shortages are reported. The curve toggle preserves room geometry.
7. **Floor, navigation and rendering.** Union rooms and connection polygons before sampling tile centers. Populate generic rewards/obstacles after reserving access paths. Draw one floor boundary. Direct short thresholds use one shared symbol; angled/curved connections draw their actual endpoint openings. Orange dashed thresholds identify extra return links. A worker validates the complete model before replacing the current UI map.

## Independent spatial properties

`program.rooms` stores required area, construction, parent adjacency and component descriptions. `rooms[].spatial` separately stores topology, room/gallery/passage circulation, door relation, minimum distinct faces, optional frontage count/length, and route tags. Visible labels summarize those properties: terminal, through, turning, offset, junction, hall, shared corridor and narrow passage. They are not narrative occupations such as bedrooms or archives. A return route is an edge; a U room is a shape; neither is itself a room function.

This is a finite parametric grammar, not arbitrary polygon synthesis. Rectangle assembly uses L/Z/U families. Circular boundaries are sampled at 64 equally spaced points on an exact circle; hexagons/octagons have equal edges and a common circumradius. Orthogonal ports are face centers or paired bays. Composite-room collision checks use component rectangles, so concave footprints are not rejected solely because bounding boxes overlap.

For at least eight chambers, `layout-quality.ts` rejects bounds aspect above 2.8, principal-axis spread ratio above 3.1 and occupancy below 0.20. Principal spread uses the eigenvalues of chamber-centre covariance with room-size variance. It detects diagonal chains that evade an axis-aligned bounds check. These thresholds are explicit project heuristics. `program.composition` stores the measurements, and validation recalculates them rather than trusting an acceptance flag. Synthetic chain rejection and tampered-metric tests complement the [25-seed report](seed-checks.json).

`quarter-turns.ts` proposes perpendicular routes with radius 2–6 tiles, two-tile width, tangent leads, half-tile anchors and default outside length at most 12 tiles. A 1.35 detour limit and widened collision envelope reject long or obstructed returns. Connection curves and canonical samples are both exported; independent checks verify their agreement. There is no mandatory arc count.

## Audit and evidence

`program-validation.ts` supplements the continuous/raster audit with required adjacency realization, terminal degree, circulation minimum degree, door-face count, opposed/orthogonal tree-door relations, two-sided gallery frontages, area budgets, rectangle-union equality and regular focal geometry. Tests deliberately mutate declarations and geometry. Three canonical rooted-tree encodings must differ, so rotating or reskinning a shared graph cannot satisfy the diversity assertion.

The full suite retains 200 earlier room-growth configurations and 108 earlier circulation configurations. The new suite covers the three review seeds, 4/8/12/20/24-room cases with props and water, deterministic regeneration, circular focal geometry, JSON restoration and visible doorway counts. The component-interface audit also rejects unused wings and required routes that miss their intended bays. Saved programs marked `interfaceRules = component-ports-v1` use these rules; earlier files retain their historical audit and restore without geometry changes. The completed result is in `tests.tap`; example-specific measurements are in `review-report.json`. Timings are local smoke measurements, not controlled performance benchmarks.

## Tile contract

- One map unit equals one tile, with global origin `(0,0)`.
- Rectangular coordinates and dimensions use whole/half units. Shared galleries are four tiles wide; narrow passages and openings are two tiles wide. Door positions are derived from their wall faces.
- Regular focal geometry clips tiles. Snapping its vertices independently would deform it, so the exported contour retains the regular geometry.
- `rooms[].components` records subrectangles; `rooms[].rings` records their final union; `rooms[].regular` records focal center, radius and segment count.
- JSON `geometry.floorContours` supplies collision polygons. `geometry.tiles.full` and `geometry.tiles.partial` distinguish full squares from boundary cells with covered area and clipped polygons.
- Top-level `floor` contains navigation-center samples, **not completely walkable square tiles**. Game integration should use contours/clipped polygons and a character-radius clearance model. VOX is a coarse visualization.

## Limits

4–24 spaces is the reviewed practical range. Some larger requests work; others exhaust search. Failures preserve the current browser map, and a Web Worker keeps input responsive. Loop demand can change which whole candidate wins, so it can also change the geometry. No arbitrary mission-graph input or architectural optimality is claimed.

The current engine includes rectangular turns, optional quarter-circle returns and angled approaches to hexagonal halls. Arbitrary oblique networks, semicircular corridors and curved stair markers remain outside this solver. It does not generate secret-room mission logic, playable multi-floor navigation, encounters or a character controller. Hall selection and terminal area demand remain graph/space heuristics. Some accepted maps still have sparse quadrants, long peripheral branches or no optional return. See the [visual review](visual-review.md) for observed shortcomings against Watabou.

## References

- [DunGen: Tile Connection Rules](https://dungen-docs.aegongames.com/latest/advanced-features/connection-rules/) separates tags, doorway compatibility and conditional adjacency. This informed independent attributes and connection constraints instead of a fixed list of named rooms. No DunGen code or assets are imported.
- [DunGen: Getting Started](https://dungen-docs.aegongames.com/latest/getting-started/) separates modules, doorways and flow. Here the modules are constructed from rectangles, rather than authored prefab meshes.
- [Joel Burgess: Skyrim's modular approach to level design](https://www.gamedeveloper.com/design/skyrim-s-modular-approach-to-level-design) informed module metrics and doorway interfaces, not copied castle floor plans.
- [Joris Dormans: Adventures in Level Design](https://pcgworkshop.com/archive/dormans2010adventures.pdf) informed separating abstract structure from spatial realization.
- [Ludomotion: Level generation](https://www.ludomotion.com/blogs/level-generation/) informed attention to return routes. This implementation does not reproduce Unexplored's full cyclic generator.
- [Merrell et al.: Computer-Generated Residential Building Layouts](https://vladlen.info/papers/architecture.pdf) is a reference for spatial programs and adjacency constraints, not a claim of residential design compliance.
- [Watabou: One Page Dungeon](https://watabou.github.io/one-page-dungeon/) remains the visual/interaction reference. The current examples contain no copied Watabou artwork.

Dimensional choices and classifications in this repository are project design decisions, not asserted architectural standards.
