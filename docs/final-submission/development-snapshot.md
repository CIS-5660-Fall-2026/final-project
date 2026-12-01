> Historical working-copy snapshot before final-submission editing, December 1, 2026. Statements about future work and test counts below describe earlier stages. See the root README for final status.

# 2D Dungeon Generator

**CIS 5660 Final Project · Individual project · v0.4.0 / spatial-program-v2**

A seeded 2D dungeon generator for roguelikes. The default engine now generates adjacency and spatial requirements before fitting geometry. It constructs rooms from connected rectangles, reserves compatible doorway faces, sizes shared galleries from their side rooms, and searches for compact arrangements. Clean walls and a shared tile grid expose the result.

## Current working copy — December 1, 2026

Requires Node.js 24 or later:

```sh
npm ci
npm run dev
npm test
npm run build
npm run examples
```

Start with seed **1473**. The left sidebar exposes seed, room count, compactness, shortcut density, eligible focal-hall shapes and curved/diagonal connections. Sliders regenerate on release. **Map preview / Playtest** switch between the survey and a continuous walkable version of the same floor. Preview styles, graph view, generation stages, annotations and extra exports remain available in collapsed controls. Generation runs in a Web Worker; a replacement seed cancels pending work. Failed searches report an error and preserve the previous map.

On Windows, double-click **[Start-Generator.cmd](../../Start-Generator.cmd)** after dependencies are installed. It builds the current source, runs a hidden localhost preview and opens **http://127.0.0.1:4173/**. Development uses port 5173. All normal UI generation now uses the current algorithm, including random seeds and older layout URLs.

### Continuous pixel-art playtest

In **Map preview**, drag with the left or middle mouse button to pan at any zoom, and scroll to zoom around the mouse pointer (50–800%). Clicking a room still opens its details. **Fit** or **0** restores the full view; dragging annotation boxes still edits their positions.

Choose **Playtest**, click the scene, then use **WASD / arrow keys**. Hold **Space or either Shift** for **3× movement speed**; using both does not stack. Drag to inspect the map; moving the knight or clicking **Follow player** resumes the camera follow. Scroll to zoom, including a wide overview for demos. **R** or **Back to entrance** resets the knight. A small locator marks the player and exit. Switching tabs pauses and preserves position; generating or importing another map resets the explorer to that map's entrance. Movement and boost keys are cleared on focus loss and tab switches.

The character frames, muted stone textures and sparse animated torches come from the user's **Mossfire Knight / 苔火骑士** project. The original atlas and checksums are bundled in `public/mossfire`, and its asset-generation source is retained in `tools/mossfire`. This lightweight Canvas view reuses the art and animation conventions; it does not embed the original game's room-switching generator, combat, or full UI. It uses no CDN.

Rendering and collision use `dungeonGeometry`'s continuous floor union, including holes, diagonal edges and curved passages. Feet have a radius of **9/32 tile**. Boundary indexing, short movement substeps and tangent sliding prevent wall penetration; decorative wall coping is drawn outside the walkable floor. Map furniture/water/traps are illustration content, not gameplay obstacles in this traversal demo.

Verification: **50 tests pass**, including six finite-radius collision tests. The previous 16 random maps all have reachable room interiors and exits under a half-tile navigation audit using this player radius. Browser checks cover movement, wall contact, pause/resume, input focus, one regeneration per slider release, importing three maps with identical floor contours, and compact layouts. [Browser results](../../docs/algorithm/integration-review/browser-checks.json) · [Traversal audit](../../docs/algorithm/integration-review/walkable-audit.json).

This update preserves the approved layout engine. Search performance and occasional 24-room failures remain improvement targets; UI changes do not claim to solve those generation issues. Preview redraws reuse validation results for an unchanged map, and inactive playtests stop their animation loop.

### Planned circulation and regional organization

**Latest algorithm work:** [balanced whole-map feedback and paired verification](../../docs/algorithm/balanced-feedback/README.md). Candidate replacements now protect the original occupancy and overall proportions as well as shortening side excursions. Additional repairs are ordered by abstract return coverage and share a fixed probe budget. The audit includes known regressions and twelve fresh held-out seeds; all failures and tradeoffs remain in the report. No seed-specific geometry or generator branches are used. [The previous branch-only feedback audit](../../docs/algorithm/generalization/README.md) is preserved for comparison. The historical examples below document earlier stages, not a guarantee about every random seed.

Cycle candidates are selected on the public graph before coordinates. A feasible return passage is reserved before terminal rooms, and later footprints must respect it. When the graph has eligible public paths and loops are enabled, at least one planned closure is required; extra closures remain a soft target. Straight/L/Z returns use real wall ports, half-tile anchors, bounded travel and collision clearance. Suitable L returns may be rounded without moving rooms.

Candidate selection now considers estimated side-branch travel, large empty blocks, repeated public spaces, serial chains and cycle coverage. The expandable **Layout review** shows these measurements. Regional hub/gallery/sequence/branching demands influence passage lengths, gallery axes and hall proximity. They are soft spatial preferences, with disclosed relaxation when a crowded plan needs more clearance.

[Same-seed before/after measurements](../../docs/algorithm/planning-comparison.json) · [Visual review and remaining weaknesses](../../docs/algorithm/visual-review.md). All six comparison maps have returns. The function-6 branch regression is now repaired: the same travel evaluator reports **36.7 → 18.0 tiles**, below the earlier 22.5-tile baseline. These scores measure selected layout properties, not beauty or architectural compliance.

### Branch regression and generation speed

The old search stopped after three feasible candidates even when all had long side excursions. The search now prefers candidates within a 24-tile side-excursion budget, adds a quadratic penalty for excess travel, and explores up to eight more graph alternatives after the first success when necessary. This is a general selection rule; no seed-specific geometry is supplied. The repaired function-6 room layout retains 20 rooms and five independent passages; the connection extension now supplies three returns.

Repeated child-frontage checks, bounding boxes and passage polygons are cached during immutable search. Disjoint bounds skip expensive polygon intersections; potentially overlapping floors still receive exact tests. Near-complete plans with a reserved return receive an early bounded repair instead of waiting until dozens of unrelated graphs fail. The independent final validator remains unchanged. Two difficult 24-room cases now take about **10–11 seconds and 4–5 seconds**, versus about **62 and 48 seconds** in the diagnostic baseline. [Benchmark method and traces](../../docs/algorithm/search-performance/README.md) document profiling overhead and the limits of these local measurements.

### Extended wall-to-wall connections

Ordinary rooms and passages can now receive **45-degree shortcuts**, with normal doorway leads, half-tile anchors and a continuous two-tile-wide floor. The connection pass uses actual travel savings, role-compatible public endpoints and collision clearance. It can shorten an existing orthogonal return or close a new useful loop without moving rooms. Valid quarter-circle routes remain available. Both connection toggles preserve the room layout.

Same-facing wall ports also have a tangent **semicircle candidate** with independent radius/width/tangency validation. Its geometric requirements are strict: no semicircle passed the full selector in the current default-seed sample. It is supported and tested as a connection primitive, but is not yet demonstrated as a naturally selected default map feature. The actual examples below are not forced to include it.

With the same six saved room layouts, side excursions never increase. Seed 2306 improves **42.1 → 33.2 tiles**, and 431373316 improves **18.9 → 10.3**. Function-6 remains **18.0** and gains a third return. [Exact before/after comparison](../../docs/algorithm/connection-comparison.json) · [Geometry review](../../docs/algorithm/visual-review.md) · [Current serial timings and method](../../docs/algorithm/connection-performance/README.md).

### Whole-map self-check and focal halls

The reported long-chain fallback has been removed. The search now rejects excessively elongated bounds, one-axis chamber distributions (including diagonal chains), and excessive unused extent, then backtracks or tries another branching program. It also reserves mutually compatible doors for future children instead of letting several children count the same available opening. These checks are project heuristics, not architectural certification.

Circular, regular hexagonal and regular octagonal halls are available at the main distribution node. Hexagonal connections use real face centres and short angled approaches. Optional tangent quarter-circle returns now run in the current engine, with width, radius, length, tile-anchor and clearance checks. The curve toggle preserves the rooms. [The reported seed 1094090848 now has bounds aspect 1.43:1](../../docs/algorithm/geometry-1094090848.png). [25 checked seeds](../../docs/algorithm/seed-checks.json) all generated and passed validation in this run.

### Circulation correction and reference review

The approved room-construction grammar is retained. A separate traffic layer now inserts narrow straight/turning passages between room groups before spatial embedding, including side attachments and return connections where geometry allows. These are explicit circulation polygons and graph nodes, additional to the base room budget.

[Watabou comparison and remaining spatial differences](../../docs/algorithm/visual-review.md) · [Side-by-side inspection](../../docs/algorithm/comparison-5660.html). The geometry-only views omit labels, door symbols, stairs and furnishings.

### Shape must realize a spatial role

Complex outlines now reserve component-specific connections before placement. Public L rooms connect different bays at a turn; Z rooms connect the two offset ends. A terminal L retains an entrance into its main bay and a screened recess. Larger terminal area uses a larger rectangle instead of automatically creating two unused wings.

U/C rooms are reserved for a secondary distributor with two comparable onward branches. Its crossbar receives the approach, and both outer wings must connect at mirrored positions. At most one is selected at this map scale, and no qualifying node means none. Regular focal halls must actually distribute public circulation across at least three faces. These are project design rules, not universal architectural requirements.

The fixed review seeds have **0 terminal U/C rooms**, down from 3 / 2 / 2. [Seed 5660](../../docs/algorithm/geometry-5660.png) demonstrates a retained U/C room whose two wings actually serve separate branches. [Detailed shape review](../../docs/algorithm/visual-review.md).

### Algorithm changes

| Previous problem | Current mechanism |
| --- | --- |
| Every example inherited a gallery/bypass skeleton | A seed defines depth and branching preferences; alternative adjacency trees are fitted independently. No arch or U-shaped bypass is compulsory. |
| Shape was independent of function | Area, component-specific connections and branching demand select the construction. Terminals retain one connection; through and turning rooms require different door faces. |
| Every branch became a large hall | One main distributor is selected using traffic between graph branches. Other branch nodes use smaller junction footprints. |
| Composite rooms were cosmetic | Two to four overlapping rectangles are Boolean-unioned into L/Z/U forms. The components are saved and can be shown separately. |
| A fixed corridor could not fit its side rooms | Gallery length is estimated from both sides' frontage demand. Paired bays and two-sided access are explicit constraints. |
| Arbitrary doors and drawing seams | Ports use wall-face centers or regular paired bays. Connections have two-tile openings and 0.5–2.5-tile wall gaps. The merged floor is outlined once. |
| Labels did not prove the promised behavior | Independent checks audit required adjacency, terminal degree, door relations, gallery frontages, area budgets, module unions and regular focal geometry. |

Current visible roles include terminal, through, turning, offset, junction, hall and corridor. These are implementation labels, **not an exhaustive architectural taxonomy**. Topology, doorway relationships, route tags and construction are separate properties. A return route is a graph edge, not a room shape. Circular, regular hexagonal or regular octagonal focal geometry is eligible at the main hall with multidirectional circulation.

### Three actual outputs — identical settings, different seeds

All three use the same 20-space base budget and identical settings except seed. The circulation layer adds independent narrow passages. The drawings below show only the actual floor boundary and tile grid; the annotated versions remain in the gallery.

![Spatial program, seed 1473](../../docs/algorithm/geometry-1473.png)

*Seed **1473** · 6 independent passages · 3 return routes · [Geometry SVG](../../docs/algorithm/geometry-1473.svg) · [JSON](../../docs/algorithm/program-1473.json).*

![Spatial program, seed 5660](../../docs/algorithm/geometry-5660.png)

*Seed **5660** · 4 independent passages · 2 return routes, including one quarter-circle · [Geometry SVG](../../docs/algorithm/geometry-5660.svg) · [JSON](../../docs/algorithm/program-5660.json).*

![Spatial program, seed 2306](../../docs/algorithm/geometry-2306.png)

*Seed **2306** · 6 independent passages · 2 return routes, including a 45-degree shortcut · [Geometry SVG](../../docs/algorithm/geometry-2306.svg) · [JSON](../../docs/algorithm/program-2306.json).*

[Gallery](../../docs/algorithm/gallery.html) · [Measured output](../../docs/algorithm/review-report.json) · [Algorithm and tile format](../../docs/algorithm/spatial-program.md) · [Test results](../../docs/algorithm/tests.tap) · [Browser checks](../../docs/algorithm/browser-checks.json).

### Validation and limits

All **39 automated tests pass**; results are linked above. The retained suites cover 200 earlier growth configurations and 108 circulation configurations. Current tests cover the review seeds, both reported failures, 4/8/12/20/24-room cases with population, determinism, regular focal geometry, JSON restoration, doorway rendering, preplanned returns, synthetic quality regressions and regional module changes. The function-6 regression is compared with the earlier saved map using the unchanged evaluator; the new overlap test covers concave recesses, touching boundaries and oblique polygons. A separate [parameter report](../../docs/algorithm/parameter-checks.json) samples density, shape and cycle settings. Synthetic vertical/diagonal chains must fail composition checks; quarter-circle tests cover eight orientations and unchanged rooms when disabled. Canonical rooted-tree encodings distinguish the three examples. Mutation checks reject false role declarations, altered modules, missing required adjacencies and connections that fail to traverse the intended subspaces. Earlier saved maps restore under their historical audit rules.

This is bounded search over a parametric grammar, not an unrestricted architectural optimizer. **4–24 spaces is the reviewed practical range.** Some larger cases work; the UI keeps the previous map when a request exhausts the search budget. The repaired slow cases take seconds rather than a minute, but generation is not instantaneous and these samples are not a universal latency guarantee. Search considers 36 base graph alternatives, repairs up to three near-complete plans early, and retains a final fallback with additional public distributors at the same room budget or relaxed regional preferences. Every pass has finite expansion/probe limits. At least one eligible planned return is required; additional loops remain a soft target. Warnings disclose shortfalls and preference relaxation. Passing composition thresholds does not guarantee every map is equally attractive: some remain sparse or have long peripheral branches.

Older engines remain for historical exports and regression tests; they are no longer choices in the main generation controls. The current engine includes quarter-circle returns, ordinary 45-degree shortcuts, bounded semicircle candidates and angled hexagonal-hall approaches. Arbitrary-angle networks remain outside this engine; natural semicircle placement remains limited. Narrative room professions, secret-room generation and multi-level logic are omitted. Character controls and a playable demo remain later integration work.

One map unit is one tile. Rectangular components and orthogonal doors use whole/half units. True circles and regular polygons clip boundary tiles; JSON retains contours and clipped-cell coverage. Navigation samples are not fully walkable square collision tiles. PNG/SVG/JSON and the earlier export formats remain available.

No Watabou engine code or artwork is used in these generated outputs. `polygon-clipping` supplies Boolean operations. [Design references](../../docs/algorithm/spatial-program.md#references) document the sources and the specific ideas adopted. The earlier [circulation report](../../docs/algorithm/circulation-v1-report.md) and milestone sections below are historical snapshots.

---

## Milestone #3

**Milestone 2: Implementation part 2 · due November 23 · progress recorded November 24, 2026**

Dungeon Atlas now implements all of the proposal's core features: reproducible room growth, collision-checked corridors and loops, independent structural validation, procedural ink rendering, parameter controls, structural views, and SVG/JSON export. This checkpoint extends the generator with one-bend passages, strengthens geometric checks, and makes the working browser version easier to inspect and demonstrate.

### Working copy and reproduction

Requires **Node.js 24 or later**. In this repository:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Select **Compact sanctuary**, **Balanced chambers**, or **Winding vaults** for repeatable demonstrations. **Ink plan**, **Floor plan**, and **Room graph** show the same model at different stages. **Trace route** follows a shortest path through the actual walkable cells. Zoom buttons and keyboard `+` / `-` / `0` inspect the drawing; dragging or arrow keys pan it. SVG export always saves the full drawing, even while the viewport is zoomed.

**Copy link** preserves the seed, layout parameters, view, hatching, grid, and route visibility. A localhost link requires the app to be running on that machine; it is not a public hosted demo. JSON includes both the generated model and drawing settings. Seeds reproduce output within a generator version: v0.2.0 changes loop placement and ink rendering compared with Milestone 1.

```sh
npm test          # 10 tests, including 500 deterministic layouts
npm run build    # Type checking and production build
npm run preview  # Run the production build locally
npm run examples # Rebuild the Milestone 2 gallery and Node timing report
```

The [class demonstration guide](../../docs/milestone2/demo.md) gives a short walkthrough. The [gallery](../../docs/milestone2/gallery.html) can be opened locally after downloading the repository; its images and JSON files are also linked below. Once dependencies are installed, generation and export work without network access.

### Progress since Milestone 1

| Area | Development and resulting behavior |
| --- | --- |
| **Turning passages** | The old loop pass only connected aligned rooms. The new [candidate search](../../src/corridors.ts) considers direct and one-bend routes between nearby room pairs, capped at 18 corridor cells. Short candidates are considered first; each accepted route uses free wall ports and must pass occupancy and clearance checks. |
| **Physical correctness** | The [validator](../../src/validation.ts) now audits cell ownership and every neighboring-cell contact. It rejects overlapping corridors, accidental corridor junctions, unintended room contacts, and self-touching paths. These problems can pass a simple connectivity test while still making the drawing disagree with the graph. |
| **Doors** | Each connection must have exactly one correctly positioned and oriented door at each endpoint room. The renderer uses clearer door symbols. The validator now catches displaced or duplicate doors, rather than merely counting all doors together. |
| **Hatching and ink** | A fixed Poisson field supplies spaced exterior clusters, oriented using the nearest wall. Increasing density reveals additional clusters without moving the existing ones. Five tapered strokes form each cluster, and short curve segments give long walls subtle ink variation. An SVG mask clips hatching out of the floor. |
| **State restoration** | Milestone 1 links omitted the selected view, floor grid, and route visibility. [URL serialization](../../src/settings.ts) now round-trips every drawing setting and normalizes malformed numeric inputs. Changing appearance also preserves an unsubmitted seed in the input field. |
| **Inspection and presentation** | Added three reproducible presets, 100–300% zoom, drag/keyboard panning, fit-to-map, larger controls, and visible counts of turning passages and route steps. Zoom changes only the viewport, not exported geometry. |
| **Evaluation** | Expanded the shared fixture set to 100 seeds across five presets, added regression tests for bends, invalid contacts, displaced doors, stable hatching, and URL state, and saved controlled parameter comparisons. |

The room-growth stream remains independent of loop insertion and drawing. The loop-density comparison below therefore keeps room locations and sizes fixed; only the extra passages and the resulting graph change.

### Detailed output

All images in this section are actual v0.2.0 output or screenshots of this repository's app.

![Milestone 2 working interface](../../docs/milestone2/interface.jpg)

*The working interface with the default 18-room map. [SVG](../../docs/milestone2/balanced.svg) · [JSON](../../docs/milestone2/balanced.json).*

![Twenty-four-room dungeon with straight and turning passages](../../docs/milestone2/winding.svg)

*Seed **5660**, 24 rooms, symmetry 20%, extra-passage probability 85%: **34 connections**, including **11 extra passages**, of which **7 turn a corner**. The entrance-to-exit route has 73 steps. [JSON](../../docs/milestone2/winding.json).*

![Zoomed wall, doorway, and hatching detail](../../docs/milestone2/detail.jpg)

*Browser detail at 200% zoom and 100% hatching. The exterior mask keeps the stroke clusters out of walkable rooms and corridors.*

| Symmetry 0% | Symmetry 100% |
| --- | --- |
| ![Low-symmetry layout](../../docs/milestone2/symmetry-low.svg) | ![High-symmetry layout](../../docs/milestone2/symmetry-high.svg) |

*Same seed **5660**, 18 rooms, extra passages 50%, hatching 55%. Only the symmetry parameter changes. Paired room growth creates local groupings; later collisions and fallback growth can break global symmetry.*

| No additional passages | Extra-passage probability 100% |
| --- | --- |
| ![Tree with no extra connections](../../docs/milestone2/loops-none.svg) | ![Same rooms with added loops](../../docs/milestone2/loops-full.svg) |

*Same seed **1473**, 18 rooms, symmetry 65%. The first graph is a tree with **17 connections**. The second has **30 connections**, including **13 extra passages** and **7 bends**. Green lines are tree connections; dashed terracotta lines are extra passages. Room geometry stays identical. The control is an acceptance probability for eligible room-pair candidates, not a guaranteed loop count.*

| Hatching 20% | Hatching 100% |
| --- | --- |
| ![Sparse hatching](../../docs/milestone2/hatch-sparse.svg) | ![Dense hatching on the same map](../../docs/milestone2/hatch-dense.svg) |

*Same layout and seed **1473**. Increasing density reveals more clusters in the same fixed sample field; existing clusters and walls do not move.*

The gallery also includes a [small eight-room map](../../docs/milestone2/compact.svg) and the [default map's graph with its walkable route](../../docs/milestone2/structure.svg).

### Validation and performance

The [test suite](../../tests/core.test.ts) passes **10 tests**. Its fixed-seed run covers **500 layouts**: the original three presets plus small/high-symmetry and large/asymmetric cases with maximum loop probability. All 500 pass validation and reach the target room count. The generated set contains **4,053 extra passages**, including **1,867 with bends**. Separate regression cases deliberately corrupt doors, room contact, corridor occupancy, and floor connectivity to verify that the checks detect those failures.

The [Node report](../../docs/milestone2/validation-report.json) records every preset and gallery sample. On this development machine with Node 24.20.0, generation averaged **1.08 ms**, with **2.07 ms at the 95th percentile** and a **2.71 ms maximum** across the 500-layout batch. Gallery ink SVG serialization took approximately **23–64 ms**; graph views took less than 1 ms. Node times exclude DOM insertion and browser painting and should not be treated as frame-rate measurements.

Browser checks exercise all three presets and views, dense hatching, route/grid settings, zoom and pan, copied-link restoration after reload, and both downloads. A 24-room map at maximum hatching took approximately **90 ms** for measured generation, SVG/DOM update, and validation in one observed run; this excludes browser painting and is a smoke measurement, not a statistical benchmark. The [browser check record](../../docs/milestone2/browser-checks.json) contains the observations and separate phase timings. Type checking and the production build also pass.

### Scope decisions and remaining work

All six core features in the proposal's specification are implemented. I am cutting the **circular-room** and **second-style** stretch goals from this project so that the final week can focus on the existing generator's reliability and visual consistency. Multi-floor navigation, gameplay, and narrative generation were already outside the original core scope.

The final engine uses rectangular rooms and straight or one-bend corridors. It does not perform general obstacle-avoiding, multi-bend routing. A finite placement budget and conservative clearance rules can limit room or loop placement; the UI reports actual room counts and any shortfall. Symmetry remains local and probabilistic, rather than a guarantee of a globally mirrored map. The 500-seed checks provide evidence for these tested cases, not a proof for every seed.

The remaining work for November 30 is visual polish, a short demonstration recording, and the final results/post-mortem write-up. There are no unfinished core engine features on which the current working copy depends.

---

## Milestone #1

**Implementation part 1 · due November 11 · progress recorded November 12, 2026**

*Historical v0.1.0 snapshot, preserved at commit `9ef4ada`. The current `npm run examples` generates Milestone 2 output; reproducing this earlier gallery requires that earlier commit.*

The core generator now runs in the browser. It grows a connected dungeon from a seed, rejects collisions, adds valid extra passages, and renders the result as an SVG map. The examples in this section are generated by this repository's implementation. Watabou's output appears only in the separately labeled reference section of the proposal.

### Run the project

Use **Node.js 24 or later** and npm. From the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Enter a seed and select **Draw map**, or use the dice button for a new seed. The sliders adjust room count, mirrored-growth probability, eligible extra passages, and hatch density. **Ink plan**, **Floor plan**, and **Room graph** expose different stages of the same map; **Trace route** shows a walkable entrance-to-exit path. **Export SVG** saves the current view; **JSON** saves the layout and drawing settings.

```sh
npm test          # Determinism, geometry, connectivity, sampling, and SVG checks
npm run build    # Type checking and production bundle in dist/
npm run preview  # Serve the production build locally
npm run examples # Regenerate the gallery and measured validation report
```

### Progress toward the project goals

| Goal | Implemented for Milestone 1 |
| --- | --- |
| Seeded layout generation | A seeded random stream grows 8–24 rectangular rooms. Paired proposals create local symmetry; rejected pairs fall back to individual growth. Symmetry is a probability, not a guarantee that the whole map is mirrored. |
| Collision-free connectivity | Grid occupancy and clearance checks reject overlapping rooms, intersecting corridors, and unintended contact with other floor cells. Each new room has a parent corridor, so the initial room graph is a tree. Growth has a fixed attempt budget and reports any room-count shortfall. |
| Extra passages | A separate random stream selects nearby aligned room pairs. Valid straight corridors add cycles without changing the base room placement. The percentage controls eligible candidates; it does not prescribe a fixed number of loops. |
| Structural checks | A graph traversal checks room reachability and chooses a distant exit. A separate grid flood fill checks the actual walkable geometry. A shortest grid path supports the route overlay. |
| Geometry and SVG | Shared cell edges are removed and collinear exterior edges are merged. Door symbols mark room–corridor boundaries. Plain geometry, graph, and ink views use the same generated model. |
| Initial ink renderer | Seeded line variation, a floor grid, and short hatch clusters are implemented. A Bridson-style Poisson disk sampler spaces clusters, and an exterior mask keeps strokes out of the floor. Drawing settings do not regenerate room geometry. |
| Controls and export | A browser interface exposes the parameters and views, with SVG and JSON downloads. No external generation service or runtime asset downloads are required. |

The implementation is split between [layout generation](../../src/generator.ts), [validation](../../src/validation.ts), [boundary extraction](../../src/geometry.ts), [hatch sampling](../../src/hatching.ts), [SVG rendering](../../src/renderer.ts), and [browser controls](../../src/main.ts). Layout, loop insertion, ink variation, and hatching use independent seeded streams.

### Output examples

![Dungeon Atlas interface with the generated seed 1473 map](../../docs/milestone1/interface.jpg)

*The working browser interface. The following maps are reproducible with `npm run examples`.*

![Generated 18-room dungeon, seed 1473](../../docs/milestone1/sable-archive.svg)

*Seed **1473**: 18 rooms, symmetry 65%, extra-passage probability 50%. The result has 19 connections, including 2 extra passages. [Layout JSON](../../docs/milestone1/sable-archive.json).*

![Room graph and walkable route for seed 1473](../../docs/milestone1/structure.svg)

*The same layout in graph view: green tree connections, dashed terracotta extra connections, and a solid terracotta route through the walkable grid. Room 01 is the entrance; room 12 is the exit.*

| Small map | Larger map |
| --- | --- |
| ![Generated 8-room map](../../docs/milestone1/small-sanctuary.svg) | ![Generated 24-room map](../../docs/milestone1/large-vaults.svg) |
| Seed **2306** · 8 rooms · symmetry 100% · extra passages 25% · 0 accepted loops. [JSON](../../docs/milestone1/small-sanctuary.json) | Seed **5660** · 24 rooms · symmetry 20% · extra passages 85% · 4 accepted loops. [JSON](../../docs/milestone1/large-vaults.json) |

### Validation and current results

The [test suite](../../tests/core.test.ts) passes all **6 tests**. It checks **100 fixed seeds across 3 parameter presets (300 layouts)** for deterministic regeneration, room overlap, bounds, graph and floor connectivity, valid routes, and bounded generation. All 300 layouts pass validation and reach their requested room counts. Additional tests check loop/drawing independence, deliberate invalid layouts, merged boundaries, minimum Poisson sample spacing, parameter limits, and escaped SVG metadata. This is evidence for the tested cases, not a proof for every possible seed.

The [recorded report](../../docs/milestone1/validation-report.json) contains the presets, sample counts, and timings. On the development machine with Node 24.20.0, the 300-layout run averaged approximately **0.64 ms** for generation, with a **1.53 ms** maximum. The three gallery examples took approximately **12–25 ms** to serialize their ink SVGs. These are Node measurements and exclude browser painting; they are not end-to-end frame-time claims. The production build passes TypeScript checking. Browser checks cover seed changes, slider updates, all three views, the route overlay, exports, reset, and a narrow mobile layout.

### Problems, limitations, and next steps

The main geometric challenge was keeping the room graph consistent with the visible floor: a corridor passing next to unrelated floor can create an unintended connection. The current placement checks reserve clearance around new rooms and reject passages adjacent to unrelated occupied cells. This conservative rule reduces the number of eligible loops, particularly in crowded maps.

- **Geometry:** Rooms are rectangular and extra passages are straight. Bent corridors and circular rooms are not implemented. The core generator does not depend on those extensions.
- **Symmetry:** Mirrored growth is local. Collision checks and fallback growth can break symmetry later, even with the control at 100%.
- **Appearance:** The initial hatching and wall variation work, but still look regular at some scales. Before Milestone 2, I will refine stroke grouping, line weight, and door readability, and compare low/high hatching on the same layout.
- **Evaluation:** The fixed-seed checks are in place early. Further work will add curated visual comparisons and examine browser rendering cost at the densest settings.
- **Scope:** This remains a single-floor map-generation tool. Combat, character movement, and multi-floor gameplay remain outside the proposal's scope.

The bulk of the proposed generator is implemented for this checkpoint. The next stage is visual refinement and parameter tuning, followed by the feature-complete Milestone 2 review on November 23.

---

The following sections preserve the **November 4 design proposal**.

## Introduction

Hand-drawn dungeon maps combine readable spatial structure with expressive visual detail. I am interested in how a procedural system can produce maps that feel intentionally designed: rooms form recognizable groups, corridors connect them coherently, and imperfect ink strokes give the result a consistent visual identity.

Inspired by Watabou's One Page Dungeon, I will build a browser-based generator that combines partially symmetric layouts with procedural pen-and-paper rendering. The project fits the course's **A RE-IMPLEMENTATION** and **A FORGERY** directions. My implementation will focus on the generation and drawing algorithms.

## Goal

Create a controllable generator for connected, single-floor dungeon maps with a hand-drawn appearance. Different seeds should produce visibly different layouts; reusing a seed and the same parameters should reproduce the same result.

The main technical goals are:

- Generate varied room-and-corridor layouts with adjustable symmetry and additional loops.
- Convert the layout into clean walls, door openings, and floor boundaries.
- Render those boundaries with procedural ink variation and exterior hatching.
- Expose the generation stages so the relationship between parameters, structure, and final appearance is easy to demonstrate.

The intended scale is approximately 1.5 homework assignments. The final deliverable will be an interactive map-generation tool, an example gallery, and documented results.

## Inspiration/reference

### Watabou — One Page Dungeon

- [Live generator](https://watabou.github.io/one-page-dungeon/)
- [Project page and author's explanation of the layout algorithm](https://watabou.itch.io/one-page-dungeon)
- [Video that introduced the reference](https://www.bilibili.com/video/BV1Z6Jf6UEVs/)
- [Reference map with seed 1467063380](https://watabou.github.io/one-page-dungeon/?seed=1467063380)

![Reference output from Watabou's One Page Dungeon: connected rooms, corridors, and hand-drawn wall hatching](../../docs/references/watabou-seed-1467063380.png)

*Figure 1. Reference output generated with One Page Dungeon by Oleg Dolya / Watabou, seed 1467063380, exported on November 4, 2026. This is reference material, not output from my implementation. The [author's FAQ](https://watabou.github.io/faq.html) permits use of generated map images.*

I will study its room groupings, door placement, wall treatment, and visual hierarchy. A small number of exported maps may serve as reference fixtures while developing the renderer. The final maps will come from my own generator.

### Technical references

1. **Oleg Dolya, One Page Dungeon — author discussion of layout generation.** On the [project page](https://watabou.itch.io/one-page-dungeon), the author describes growing a partly symmetric room tree and then adding connections to create loops. This is the starting point for my layout approach.
2. **Oleg Dolya, [Hatching in 1PDG](https://www.patreon.com/watawatabou/posts/hatching-in-1pdg-31716880), 2019.** Explains how spaced clusters of short strokes approximate hand-drawn dungeon shading.
3. **Robert Bridson, [Fast Poisson Disk Sampling in Arbitrary Dimensions](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph07-poissondisk.pdf), SIGGRAPH Sketches, 2007.** Provides the sampling method I will adapt for distributing hatch clusters.

These sources inform an independent implementation. The reference application's compiled JavaScript will not be used as the project's generation engine.

## Specification

### Core features

| Feature | Planned behavior |
| --- | --- |
| Reproducible generation | A seed controls layout and visual variation through separate random streams. Changing drawing settings preserves the layout. |
| Connected layouts | Generate approximately 8–24 rectangular rooms, corridors, and door openings on a bounded grid. |
| Layout controls | Adjust target room count, probability of symmetric growth, and the proportion of eligible extra connections. |
| Hand-drawn rendering | Slightly irregular wall strokes, a floor grid, paper-and-ink colors, and exterior hatch clusters with adjustable density. |
| Structural visualization | Switch between the room graph, plain geometry, and final drawing; highlight an entrance-to-exit route. |
| Export | Save the final drawing as SVG and the generated layout and parameters as JSON. |

The entrance will be associated with the root room; an exit will be selected from a room far from it in graph distance. The route overlay demonstrates connectivity without requiring a gameplay system.

### Scope and success criteria

The core project covers one floor, rectangular room geometry, and one coherent drawing style. Combat, platforming physics, full narrative generation, multi-floor buildings, and world-map generation are outside this scope. If the core is complete early, I may add circular rooms or a second visual preset.

I will evaluate the generator using a fixed set of 100 seeds across supported parameter presets. Checks will cover room-interior overlap, floor connectivity, entrance-to-exit reachability, deterministic output, and bounded termination. If a layout cannot reach the requested room count within its placement budget, the interface will report the actual count.

A small visual gallery will compare seeds and parameter settings, especially low/high symmetry and sparse/dense hatching. I will also record generation and drawing times, aiming for roughly one second or less for a typical 24-room map on my development laptop.

## Techniques

### 1. Seeded, partially symmetric room growth

Following the idea described in reference 1, begin with a root room and grow children relative to each parent's entrance direction. Symmetric proposals place children on opposing sides; asymmetric proposals vary their size or keep only one child. A grid occupancy check rejects room overlaps and invalid corridor placements.

Use a finite placement budget to prevent stalled growth from running indefinitely. Each accepted child is connected to its parent, establishing a connected base layout.

### 2. Loop creation and structural validation

After tree growth, consider spatially nearby room pairs for additional connections. Add a door or a short orthogonal corridor only when the geometry permits it. The loop parameter controls how many eligible connections are attempted.

Maintain both a room adjacency graph and a walkable-cell grid. Breadth-first search checks graph reachability and selects the exit; flood fill checks the actual floor geometry. Keeping both representations helps detect a graph edge whose corridor was drawn incorrectly.

### 3. Boundary extraction and ink rendering

Extract the exterior edges of occupied floor cells, merge collinear edges, and preserve gaps for door openings. This avoids drawing internal walls between adjacent floor cells.

Draw the resulting geometry as SVG paths. Small seeded perturbations of curve control points and stroke widths create an ink effect while preserving the underlying collision-free layout. Geometry and drawing randomness remain independent.

### 4. Procedural hatching

Following references 2 and 3, distribute hatch-cluster centers with a two-dimensional Poisson disk sampler. Draw several short, slightly curved strokes around each center with controlled orientation and size variation.

Restrict the strokes to a narrow exterior band around the floor footprint using an SVG mask. This keeps hatching out of rooms and passages. Minimum sample spacing and a cap on cluster count will control drawing cost.

## Design

**Tools:** TypeScript for the algorithms and data model, SVG for rendering and vector export, HTML/CSS for controls, and Vite for local development and the browser build. The implementation does not require a game engine or external generation service.

![System diagram showing parameters, layout generation, validation, geometry extraction, rendering, and export](../../docs/system-design.svg)

*Figure 2. Planned system structure. The same validated layout feeds the renderer, structural views, and JSON export.*

The main modules will be:

- **Parameters and RNG:** store the seed and settings; provide separate layout and drawing random streams.
- **Layout generator:** create rooms, corridors, doors, and the adjacency graph.
- **Validator:** check occupancy and reachability; return validation results and the highlighted route.
- **Geometry builder:** extract floor boundaries, door gaps, and the hatch mask.
- **SVG renderer:** draw walls, floor grid, hatching, symbols, and the optional debug overlay.
- **Controls and export:** regenerate, switch views, and save SVG/JSON.

The shared data model will contain rooms, connections, door positions, a walkable grid, generation parameters, and the seed. Validation failures will be surfaced in the debug view rather than hidden by the final drawing.

The main risks are crowded layouts and excessive SVG path counts. Bounded placement attempts, a modest room limit, merged wall segments, and capped hatch density address those risks. Circular rooms and extra styles will be cut first if time is limited.

## Timeline

This is an individual project. I am responsible for all research, algorithms, rendering, interface work, evaluation, and documentation.

| Dates | My responsibilities | Deliverable |
| --- | --- | --- |
| **Nov. 4 — Proposal** | Finalize references, scope, architecture, and schedule; obtain instructor/TA approval of the topic and scope before submission. | Design doc in README, reference image, and system diagram; submit through a PR to the course repository after approval. |
| **Nov. 5–11 — Milestone 1** | Implement seeded room growth, collision checks, corridors, loop insertion, basic connectivity checks, and plain SVG output. Build an initial hatching prototype. | A working core generator with sample outputs and a README progress report by **Nov. 11**. |
| **Nov. 12–18 — Rendering and interaction** | Finish boundary extraction, door drawing, hand-drawn strokes, exterior hatching, parameter controls, structural views, and export. | Integrated generator and renderer; initial comparisons of seeds and visual settings. |
| **Nov. 19–23 — Milestone 2** | Run the fixed-seed checks, fix geometric failures, measure generation time, tune defaults, and finish all core features. Cut unfinished extensions. | A feature-complete working copy for the **Nov. 23** critique, with documented results. |
| **Nov. 24–30 — Final** | Apply critique feedback, polish line quality and composition, curate the gallery, record a short demonstration, and write the post mortem. | Final code, images, demonstration, and README results by **Nov. 30**; a live browser demo if feasible. |

---

The original course brief is preserved in [docs/assignment.md](../../docs/assignment.md).
