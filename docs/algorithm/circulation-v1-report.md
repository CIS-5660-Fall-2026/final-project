# 2D Dungeon Generator

**CIS 5660 Final Project · Individual project · Generator v0.4.0**

A seeded 2D dungeon generator for roguelikes. The current revision plans shared circulation first, then grows constrained room frontages and compact chamber groups. It replaces the default room-first arrangement with double-loaded galleries, planned return loops, tangent circular passages and a real oblique wing. Clean linework and a common tile grid expose the generated geometry.

## Current working copy — November 30, 2026

Requires Node.js 24 or later.

```sh
npm ci
npm run dev
npm test
npm run build
npm run examples
```

Open the local URL printed by Vite. Start with **Mixed galleries & oblique wing**, **Double-loaded galleries**, or **Semicircular passage**. The five stages show Circulation → Room frontages → Doorways → Contents → Final. The older growth modes, props, water, annotations, style controls and PNG/SVG/JSON/Markdown/VOX exports remain available.

`npm run examples` regenerates the [current gallery](gallery.html), SVGs, JSON maps and [example validation report](review-report.json). [Algorithm and tile format](README.md) · [Browser checks](browser-checks.json) · [Test results](tests.tap). The earlier [v0.3 report](../final/README-v0.3.md) and milestone sections below are historical snapshots.

### Changes in this revision

| Concern | Implemented behavior |
| --- | --- |
| Shared circulation | Reserve passage geometry before allocating rooms. Multiple rooms connect on both sides of the same gallery. Junction halls and compact room groups supplement the circulation program. |
| Empty detours | Prefer bays on underserved stretches. Ordinary room links are short centered portals. Return routes are planned as graph cycles rather than added through long obstacle-avoiding paths. |
| Curves and diagonals | Constant-width annular passages, tangent quarter turns, a semicircular bypass, a real 45° wing and procedural fan-stair markers. |
| Door placement and walls | Centered faces/radial ports, explicit opening widths and collision checks. One merged floor contour prevents room/corridor drawing-order seams. |
| Tile metrics | Whole-tile room dimensions, half-tile orthogonal placement, 3/4-tile galleries, 2-tile openings and a shared dashed grid. Oblique/curved boundaries export actual clipped boundary tiles. |
| Inspection | Circulation graph nodes, centerline overlays, stages, room numbering, reproducible presets and saved JSON geometry. |

### Actual generated examples

![Shared galleries with a unit tile grid](01-gallery.png)

*Seed 5660 · 24 chambers · 2 cycles. Rooms share several galleries, including frontages on both sides. [SVG](01-gallery.svg) · [JSON](01-gallery.json).*

![Mixed circulation with rounded turns and an oblique wing](02-mixed.png)

*Seed 1473 · 20 chambers · 1 cycle. Quarter-circle corners, a junction hall, mixed room shapes and an actual diagonal branch. [SVG](02-mixed.svg) · [JSON](02-mixed.json).*

![Semicircular passage with polygonal room frontages](03-arcade.png)

*Seed 2306 · 18 chambers · 1 cycle. A constant-width semicircular bypass supports radial room frontages. [SVG](03-arcade.svg) · [JSON](03-arcade.json).*

These are code-generated maps. The shared grid has one tile per unit and a global origin. Orthogonal walls follow whole/half units; oblique local frames and smooth curves can cut the global grid. JSON distinguishes fully covered tiles from partial tiles and includes their clipped polygons, so it does not misrepresent a curved edge as a fully walkable square.

### Validation and remaining limits

The automated suite covers 200 legacy-mode configurations plus 108 circulation-mode configurations, with deterministic regeneration, floor/graph connectivity, room budgets, doorway geometry, clearance, props, keys, routes, serialization and tile coverage. Dedicated regressions exercise broken geometry and internal joins landing exactly on tile centers. See the saved test results rather than treating these cases as proof for all seeds.

The three shown maps have a measured longest uninterrupted passage stretch of approximately 11–13 tiles between doors/junctions. This is a diagnostic, not a universal bound. The planner uses a finite set of parametric circulation rules, not unrestricted architectural optimization. Symmetry is local; failed placements can break pairs. Curved stairs are 2D entrance/exit markers, not additional playable levels. Character controls, 3C and combat are later integration work.

No Watabou code or artwork is redistributed. The project implements its own generation and rendering; `polygon-clipping` supplies Boolean operations. Design sources and implementation details are documented in the [algorithm notes](README.md).

---

