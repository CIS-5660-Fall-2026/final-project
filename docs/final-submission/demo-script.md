# Classroom demonstration: 2D Dungeon Generator

Aim for about **five minutes**, with most time on generation. Open the app and keep the three saved final JSON files ready. They allow an exact restore if live generation is slow. This document is a presentation outline and speaker script, not a claim that a slide deck or recording has been submitted.

## 0:00–0:40 — What is the project?

Show seed **1473**, Map preview.

> This project generates connected 2D dungeon maps for roguelikes. The main question is how to make geometry follow spatial organization: a hall should distribute routes, a corridor should connect groups, and a complex room should have a reason for its shape. The playable knight is a way to inspect the generated result.

Mention Watabou as the reference. Do not claim that its implementation was copied or that this project reproduces every feature.

## 0:40–2:10 — Explain the algorithm with the map

Use **Preview appearance → Spatial role colors / Rectangle components**, then **View options → Graph** if helpful.

> A seed first defines adjacency and spatial requirements. The generator constructs rectangular assemblies and reserves compatible wall faces. It places public circulation, reserves return routes, and then fits terminal rooms using bounded search. Independent checks reject overlaps, disconnected floors and interfaces that do not serve the intended room role.

Point to a through/turning room, a shared gallery with side rooms, the focal hall and a separate narrow corridor. Describe why the doors and rectangular components are related; avoid listing fictional room occupations.

Show the small pipeline diagram in [algorithms.md](algorithms.md) when explaining data flow.

## 2:10–3:15 — Variation and control

Compare **5660** and **2306**, or open [the final gallery](gallery.html). All three final examples have identical 20-room settings except seed.

> These examples vary the room groups, return routes, composite outlines and focal hall. They do not share one hard-coded skeleton. The curve and diagonal switches enable compatible connection candidates; they do not guarantee that every seed contains those routes.

Show a quarter-circle connection and a 45-degree connection using the matching example. Briefly change room count or compactness if time permits. Explain that generation may take several seconds, and use the saved map if necessary.

## 3:15–4:10 — Traverse the actual output

Choose **Playtest**. Move with WASD, hold Space/Shift for 3× movement, demonstrate wall contact, then scroll out or drag the camera. Use Follow player to resume tracking.

> The survey and game view share the same floor union. Collision uses a finite foot radius against real boundaries, including curved and diagonal walls. The pixel art is reused from my separate Mossfire Knight project; the continuous-map renderer and collision adapter were added here.

Do not spend this section explaining combat: it is not part of this demo.

## 4:10–5:00 — Results and reflection

> The project passed 50 automated tests. An unfiltered 16-seed review produced 16 valid 20-room maps, and all their rooms and exits were reachable in the player-radius audit. A separate harder held-out set produced 10 valid maps out of 12, with two 24-room failures. Those failures remain in the report.
>
> My main pivot was from decorative room growth to planning spatial relationships first. The remaining weaknesses are search cost, occasional failure at larger room counts, and long branches or unused space in some layouts. A good connectivity score alone does not guarantee a good-looking map.

Close with the final gallery and repository. The report distinguishes curated presentation examples from the unfiltered review and historical tests of earlier engines.

## Demonstration checklist

- Launch the production build before class; keep the local server running.
- Open Map preview at Fit; verify keyboard focus before moving the knight.
- Keep `map-1473.json`, `map-5660.json` and `map-2306.json` ready for Import JSON.
- Keep the saved PNG/SVG gallery available if networking or live generation is slow.
- Prefer 20 rooms for the live demonstration. Discuss 24-room reliability honestly instead of repeatedly rerolling failures.
