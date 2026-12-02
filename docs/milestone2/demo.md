# Milestone 2 working-copy demonstration

Use Node.js 24 or later. Run `npm ci` once while online, then `npm run dev` and open the local URL printed by Vite. No external generation service, fonts, or image assets are needed at runtime. For a production demonstration, run `npm run build` followed by `npm run preview`.

1. Select **Balanced chambers**. Explain seeded room growth and the 18 connected rooms. Re-enter seed `1473` and select **Draw map** to reproduce the result.
2. Switch to **Room graph**. Green connections form the base tree; dashed terracotta connections add loops. Move **Extra passages** to 0%, then 100%. Room rectangles stay fixed while the connections change. The endpoint selected as the exit can change with graph distance.
3. Select **Winding vaults**. The preset has 24 rooms, 11 added passages, and 7 turning passages. Check **Trace route** to show a path through actual floor cells. Explain the 18-cell corridor limit and collision/clearance rejection.
4. Select **Ink plan**. Change **Hatching** from 0% to 100%; the floor layout stays fixed. At intermediate densities, existing clusters remain in place. Zoom to 200% to inspect doors and strokes; drag or use arrow keys to pan. **Fit map** resets the view.
5. Select **Copy link**, then reload. View, grid, route, and all parameter settings should persist. The zoom viewport intentionally resets. Local links require the local server to be running.
6. Export **SVG** and **JSON**. The SVG contains the full map even if the viewport was zoomed. JSON contains parameters, rooms, corridors, doors, walkable cells, route, and drawing settings.
7. Open `docs/milestone2/gallery.html` for controlled symmetry, loop, and hatching comparisons. Run `npm test` to demonstrate the 10 tests and 500-layout validation.

Current scope is one floor, rectangular rooms, and straight or one-bend passages. Circular rooms and a second rendering style are cut stretch goals. The README uses **Milestone #3** because that is the heading requested by the Milestone 2 assignment.
