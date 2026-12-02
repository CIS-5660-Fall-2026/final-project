> Historical v0.3 checkpoint. See the repository README and docs/algorithm for the current generator.

# 2D Dungeon Generator

**CIS 5660 Final Project · Individual project · Generator v0.3.0**

A procedural map generator built around architectural room geometry, spatial growth rules and constrained connectivity. The current implementation replaces the earlier rectangle-only prototype. The historical milestone reports and proposal are preserved below; their former cuts of circular rooms and additional styles no longer describe the current scope.

## Final generator — November 30, 2026

### Run the working copy

Requires Node.js 24 or later.

```sh
npm ci
npm run dev
npm test
npm run build
npm run examples
```

`npm run examples` writes the current [output gallery](gallery.html) and [validation report](validation-report.json). The previous milestone galleries remain historical snapshots. [Demo walkthrough](demo.md) · [Detailed algorithm notes](algorithms.md).

### What changed

| System | Current implementation |
| --- | --- |
| Room geometry | Eight actual footprints: rectangle, circle, hexagon, octagon, cross, apse, L and courtyard. Curves, holes, floor samples, ports and SVG contours share a geometric model. |
| Spatial organization | Axial, radial, clustered, organic and linear growth. Theme-dependent shape distributions, variable scales, local paired growth, compactness and lateral offsets. Linear dead ends use bounded backtracking. |
| Connections | Footprint-aware door ports, direct/elbow candidates and direction-aware A* around obstacles. Shortcuts favor graph-distant nearby rooms and recheck detour savings as the graph changes. |
| Population | Column rhythms, tomb/barracks rows, boundary-aware furnishings, sanctuary focal points, secret leaf chambers, door varieties and reachable keys. Reserved access paths and a connectivity check prevent blocking props from sealing a room. |
| Water | A coherent two-scale value-noise field, nested water thresholds and smoothed shoreline contours. Changing water does not move rooms. |
| Cartography | Five palettes; hatching, stonework, brickwork and dots; interior shadows; four grid styles; fine grid; editable colors, line weight, typeface and note size; automatic/manual rotation and zoom. |
| Inspection | Click a room for its role and note. View floor geometry, room graph and a usable route. Five pipeline stages expose the same generated model. |
| Annotations | Editable title, description and room notes; show/hide notes, drag boxes, rearrange them, vary details, and use floating/leader-line/legend/symbol/number modes. |
| Persistence and export | PNG, SVG, JSON, Markdown and VOX. JSON import restores custom notes and placement. Local save/restore and style files are supported. Recipe links restore generation/drawing settings. |

### Actual output

![Current generator output: eight room geometries, architectural props, water and ink](sanctuary.png)

*Seed 1473: 20 rooms, all eight room forms, seven shortcuts and one secret chamber. [SVG](sanctuary.svg) · [Restore JSON](sanctuary.json).*

![Eight procedural room footprints](room-geometries.svg)

| Radial rotundas | Clustered tombs |
| --- | --- |
| ![Radial layout](rotundas.svg) | ![Necropolis with annotations](necropolis.svg) |

| Polygonal citadel | Waterlogged ruins |
| --- | --- |
| ![Citadel blueprint](citadel.svg) | ![Ruins with coherent water](ruins.svg) |

| Same rooms, no shortcuts | Same rooms, high shortcut probability |
| --- | --- |
| ![Tree only](loops-none.svg) | ![Shortcuts](loops-full.svg) |

| Low water | High water, same geometry |
| --- | --- |
| ![Low water](water-low.svg) | ![High water](water-high.svg) |

### Validation and limits

The current suite contains 14 tests, including 200 cross-cutting map configurations spanning all five layout grammars, four shape policies, four themes and 8–48 rooms. Every fixture is regenerated and compared for deterministic equality. Checks cover geometry ownership, graph/floor connectivity, doorway alignment, blocking props, keys, routes, continuous polygon coverage, settings round-trips, JSON restoration, escaped SVG output and the VOX binary structure. The saved report records actual failures, shortfalls and timings; these cases are evidence, not proof for every possible seed.

Browser verification covers all six composition presets, all five styles and four shading methods, secret visibility, route overlays, generation stages, room-note editing and dragging, local restoration, typography, style files, zoom/rotation, JSON re-import and actual downloads of PNG/SVG/JSON/Markdown/VOX. [Browser observations](browser-checks.json) · [Interface screenshot](interface.jpg).

The engine uses conservative clearance and bounded searches. Symmetry is local and probabilistic. Water and elevation are map data/visual features, not fluid simulation or a fully navigable multi-floor game. Unit cells approximate curved geometry; exported continuous contours are available for a future character controller. This work focuses on the generator; characters and 3C remain a later integration.

Recipe links omit manual text/annotation edits; use JSON or local save for exact edited state. Single-sheet labels abbreviate long notes while Markdown and JSON preserve the full text. VOX is a coarse extrusion of the generated model. A localhost recipe needs the local app running.

### Development reflection

The earlier implementation established connectivity and validation but produced visually repetitive rooms. The main revision was replacing rectangle assumptions throughout geometry, ports and rendering, rather than drawing new shapes over an unchanged rectangular floor. The other substantial change was introducing spatial grammars and population constraints so that the result has architectural organization and usable interior space.

Validation exposed trapped linear-growth tips and stalled cluster connectors; progressive backtracking and fallback parent selection resolved the tested shortfalls. Visual review exposed undersized viewport rendering, stepped water boundaries, rotated room labels and secret-room hatching leaks. Those checks informed the current layout, shoreline, labeling and visibility logic.

Original code implements the growth grammars, routing, population, field sampling and renderer. `polygon-clipping` supplies Boolean polygon operations. Watabou is the design/algorithm reference; no Watabou code or artwork is redistributed. See the [algorithm notes and references](algorithms.md).

---

