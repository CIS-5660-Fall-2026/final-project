# Final implementation: spatial planning to playable geometry

The project generates **one connected 2D dungeon floor** from a seed and parameters. It is a bounded, constraint-based procedural generator. The walkable pixel view demonstrates its output; combat is not the contribution.

## Data and stages

```mermaid
flowchart TD
  A[Seed and parameters] --> B[Adjacency, spatial roles and regional demands]
  B --> C[Rectangle assemblies, focal hall and compatible wall ports]
  C --> D[Place public spaces and reserve useful return routes]
  D --> E[Fit terminal rooms with bounded backtracking]
  E --> F[Evaluate composition and refine connections]
  F --> G[Union room and passage polygons]
  G --> H[Independent structural and geometric validation]
  H --> I[SVG survey and graph views]
  H --> J[JSON contours and clipped tiles]
  G --> K[Pixel rendering and finite-radius collision]
```

### 1. Plan relationships before choosing shapes

`spatial-program.ts` constructs a seeded abstract tree with depth and branching preferences. Spatial demand is represented by independent properties: terminal/through/branch/hub topology, room/gallery/passage circulation, doorway-face relationships, area range and regional membership. The implementation names are not an exhaustive architectural taxonomy.

`traffic-program.ts` inserts actual narrow circulation spaces between groups. `region-program.ts` supplies hub, gallery, sequence or branching preferences to local groups. These affect dimensions and placement costs, rather than selecting one fixed whole-map template. `return-program.ts` selects useful public closures before terminal footprints occupy the site.

### 2. Construct rooms that can satisfy the plan

`room-modules.ts` builds most rooms from one to four rectangles. Component overlap and Boolean union produce rectangular, L, Z and occasional U/C footprints. A turning or offset room reserves interfaces in different parts of its outline. A U/C distributor needs two comparable onward wings; it is not assigned to an ordinary dead end. Gallery length and doorway bays depend on the demand on its two sides.

One eligible main distributor can use circular, regular hexagonal or regular octagonal geometry. Ports align with actual wall faces or regular paired bays. These are project design constraints informed by level-design references, not universal building regulations.

### 3. Fit the plan into space

`program-generator.ts` explores alternative graphs and placements under finite budgets. It checks actual footprint overlap, corridor clearance, compatible door assignment and space for future children. It places public spaces and reserves returns before filling terminal rooms. Shared immutable bounds, polygon and interface caches avoid repeated calculations; disjoint bounding boxes skip unnecessary exact clipping.

The engine may backtrack, try another graph, repair a nearly complete plan, or disclose relaxed regional preferences. It reports failure if no valid map is found within its search bounds. The UI retains the previous valid map. There are no per-seed coordinate patches.

### 4. Evaluate the whole map and add useful connections

`layout-quality.ts` measures bounding and principal-axis proportions and floor occupancy. `spatial-quality.ts` considers estimated side excursions, empty regions, repetition, long chains and cycle coverage. These are measurable proxies for readable layouts, not a universal beauty score.

Additional branch repairs share a finite probe budget. `layout-improvement.ts` accepts a replacement only if it improves the branch estimate without excessive loss of the original map's packing or proportions. In particular, occupancy must remain at least 90% of the original incumbent's occupancy. Repeated repairs cannot accumulate small density concessions.

Straight and bent passages use compatible wall ports. Quarter-circle fillets preserve tangent joins and width. `connection-candidates.ts` also proposes 45-degree shortcuts and tangent semicircles. A candidate must have physical clearance and sufficient travel benefit. Quarter circles and diagonals appear in final outputs; semicircles are a tested primitive but have not appeared naturally in the reviewed default-seed sample. Connection toggles preserve the selected room geometry; changing loop demand can alter the overall chosen layout.

### 5. Use one geometric source of truth

`geometry.ts` unions all rooms and connections using `polygon-clipping`. Drawing one union boundary eliminates internal black seams between room and corridor layers. **One map unit is one tile.** Orthogonal module dimensions and port anchors use whole/half units. True circular and regular-polygon boundaries clip the grid instead of being distorted to fit square cells.

`tiles.ts` provides navigation-center samples and exact clipped-cell coverage. A sample inside a tile does not mean that the entire square tile is walkable. JSON exports preserve continuous contours as well as the samples.

`walkable.ts` tests the player's 9/32-tile foot radius against the same union, including holes. It indexes boundary segments spatially, subdivides movement to prevent tunnelling and projects blocked movement along wall tangents. The playtest remains continuous across rooms; no replacement room generator is used.

### 6. Keep interaction separate from generation

`generation-worker.ts` generates and validates before replacing the displayed map. A newer request cancels the older worker. Slider changes generate on release; drawing/camera changes do not regenerate. The preview caches validation for an unchanged map. `playtest.ts` caches its static floor texture and stops its animation loop while hidden.

The final UI provides Map preview / Playtest, scoped keyboard controls, pointer-centered preview zoom, panning, 3× sprint and exports. Pixel art comes from the separate Mossfire Knight project, with provenance in [the asset notice](../../public/mossfire/NOTICE.txt).

## Evidence and limitations

- [Three final examples](examples.json): established presentation seeds; these are curated, not a random sample.
- [Sixteen preselected random seeds](../algorithm/random-review-2026-12-01/README.md): all 16 valid, with both strengths and shortcomings retained.
- [Held-out 20/24-room audit](../algorithm/balanced-feedback/README.md): 10/12 valid; both failures were 24-room requests. This remains an open limitation.
- [Finite-radius traversal](../algorithm/integration-review/walkable-audit.json): all room interiors and exits reachable for the 16 stored maps on a half-tile lattice with the actual player radius. This is sampled navigation evidence, not a proof for every possible seed/radius.
- [Interaction checks](../algorithm/interaction-review/checks.json): pan/zoom, sprint, wall contact and input focus.

Initial embedding is still the dominant performance cost. Some maps retain long peripheral branches, repeated gallery rhythms or unused space. The original approximately one-second 24-room goal was not met. Arbitrary mission graphs, multi-floor navigation and combat are outside the final scope.

## References and what was adopted

- [Watabou / Oleg Dolya, One Page Dungeon](https://watabou.github.io/one-page-dungeon/): visual and interaction reference for readable rooms, corridors and a consistent tile metric. No Watabou code or artwork is used as generated project output.
- [Joris Dormans, Adventures in Level Design (2010)](https://pcgworkshop.com/archive/dormans2010adventures.pdf): separating abstract level structure from its spatial realization.
- [Merrell et al., Computer-Generated Residential Building Layouts (2010)](https://vladlen.info/papers/architecture.pdf): spatial programs and adjacency as design inputs. This project generates game dungeons, not residential plans.
- [DunGen connection rules](https://dungen-docs.aegongames.com/latest/advanced-features/connection-rules/): compatible doorway interfaces and conditional connections. No DunGen code or prefab assets are imported.
- [Robert Bridson, Fast Poisson Disk Sampling in Arbitrary Dimensions (2007)](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph07-poissondisk.pdf): spacing of hatch clusters in the retained optional illustration renderer.

The [development notes](../algorithm/spatial-program.md) and [visual review](../algorithm/visual-review.md) retain the detailed implementation history and comparisons.
