# Project review instructions

- This is a procedural 2D roguelike dungeon generator. Evaluate geometry and spatial organization before rendering decoration.
- The user has approved the rectangular / L / Z / U room-construction direction. Preserve that room grammar when fixing circulation, unless a later request changes it.
- After every structural generator change, produce at least three outputs with identical settings and different seeds. Inspect their actual rendered geometry against `docs/references/watabou-seed-1467063380.png` (a smaller inspection copy is `watabou-review.jpg`). Do not treat unit tests alone as visual acceptance.
- Use the geometry-only review output to inspect room-to-passage scale, independent circulation, branches, return routes, room-group separation, tile alignment and unnecessary detours. Keep previous outputs for comparison. Record observed shortcomings as well as improvements in `docs/algorithm/visual-review.md`.
- Circulation must exist in the generated geometry and connectivity model. Calling a broad room a corridor, changing labels, decorating thresholds or adding stair symbols does not satisfy circulation requirements.
- Reference maps are for analysis. The submitted output must come from this repository's generator, not traced or AI-generated map images.

- Treat shape feedback as guidance about spatial function. Audit related shapes too: connections must use the intended components, winged distribution must serve both wings, and local symmetry must not force a global template. Do not turn example room names or user examples into an exhaustive taxonomy.
