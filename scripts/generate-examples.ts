import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { generateDungeon } from "../src/generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { escapeXml, renderDungeon } from "../src/renderer.ts";
import { DEFAULT_DRAWING, DEFAULT_PARAMETERS } from "../src/types.ts";
import type { DrawingSettings, Parameters, Room, Shape } from "../src/types.ts";
import { exportJSON, exportMarkdown, exportVOX } from "../src/export.ts";
import { polygonPath, roomPolygon } from "../src/geometry.ts";
import { SHAPE_LABELS } from "../src/shapes.ts";
import { VALIDATION_CASES } from "./fixtures.ts";

const directory = new URL("../docs/final/", import.meta.url);
await mkdir(directory, { recursive: true });
const example = (
  name: string,
  label: string,
  parameters: Parameters,
  drawing: Partial<DrawingSettings> = {},
) => ({ name, label, parameters, drawing: { ...DEFAULT_DRAWING, ...drawing } });
const examples = [
  example(
    "sanctuary",
    "Eight room forms in an axial sanctuary",
    DEFAULT_PARAMETERS,
  ),
  example("rotundas", "Radial rotundas and apsidal chapels", {
    ...DEFAULT_PARAMETERS,
    seed: "2306",
    layout: "radial",
    shapes: "round",
    rooms: 18,
    water: 0,
  }),
  example(
    "necropolis",
    "Clustered tombs and hidden chambers",
    {
      ...DEFAULT_PARAMETERS,
      seed: "5660",
      theme: "crypt",
      layout: "clusters",
      rooms: 24,
      water: 0.23,
      secrets: 0.6,
    },
    { notes: "tailed", style: "graphite" },
  ),
  example(
    "citadel",
    "Hexagonal and octagonal fortress",
    {
      ...DEFAULT_PARAMETERS,
      seed: "8117",
      theme: "fortress",
      layout: "axial",
      shapes: "polygonal",
      rooms: 22,
      water: 0,
      backdoor: true,
    },
    { style: "blueprint", shading: "bricks" },
  ),
  example(
    "ruins",
    "Coherent water in an organic ruin",
    {
      ...DEFAULT_PARAMETERS,
      seed: "9841",
      theme: "ruins",
      layout: "organic",
      rooms: 26,
      symmetry: 0.15,
      water: 0.45,
      compactness: 0.8,
    },
    { style: "ancient", shading: "stone" },
  ),
  example(
    "pilgrimage",
    "Linear growth with bounded backtracking",
    {
      ...DEFAULT_PARAMETERS,
      seed: "path-42",
      layout: "string",
      rooms: 15,
      symmetry: 0,
      winding: 0.8,
      loops: 0.1,
    },
    { notes: "legend", shading: "dots" },
  ),
  example("graph", "Room graph and usable route", DEFAULT_PARAMETERS, {
    view: "graph",
    route: true,
  }),
  example("notes", "Editable room descriptions", DEFAULT_PARAMETERS, {
    notes: "tailed",
  }),
  example("geometry", "Continuous floor geometry", DEFAULT_PARAMETERS, {
    view: "geometry",
    notes: "numbers",
    showProps: false,
    showWater: false,
  }),
  example(
    "loops-none",
    "Controlled comparison: tree only",
    { ...DEFAULT_PARAMETERS, loops: 0 },
    { view: "graph" },
  ),
  example(
    "loops-full",
    "Controlled comparison: detour-reducing shortcuts",
    { ...DEFAULT_PARAMETERS, loops: 1 },
    { view: "graph" },
  ),
  example("water-low", "Controlled comparison: low water", {
    ...DEFAULT_PARAMETERS,
    water: 0.1,
  }),
  example("water-high", "Controlled comparison: high water", {
    ...DEFAULT_PARAMETERS,
    water: 0.6,
  }),
];
const bendCount = (cells: { x: number; y: number }[]) =>
  cells.reduce(
    (n, p, i) =>
      n +
      (i > 1 &&
      (p.x - cells[i - 1].x !== cells[i - 1].x - cells[i - 2].x ||
        p.y - cells[i - 1].y !== cells[i - 1].y - cells[i - 2].y)
        ? 1
        : 0),
    0,
  );
const samples = [];
for (const { name, label, parameters, drawing } of examples) {
  const start = performance.now(),
    d = generateDungeon(parameters),
    generationMs = performance.now() - start,
    drawStart = performance.now(),
    svg = renderDungeon(d, drawing),
    svgMs = performance.now() - drawStart;
  const validation = validateDungeon(d);
  if (!validation.valid)
    throw new Error(name + ": " + validation.errors.join("; "));
  await writeFile(new URL(name + ".svg", directory), svg);
  await writeFile(new URL(name + ".json", directory), exportJSON(d, drawing));
  if (name === "sanctuary") {
    await writeFile(
      new URL(name + ".md", directory),
      exportMarkdown(d, drawing),
    );
    await writeFile(new URL(name + ".vox", directory), exportVOX(d));
  }
  samples.push({
    name,
    label,
    title: d.title,
    parameters: d.parameters,
    drawing,
    rooms: d.rooms.length,
    shapeTypes: [...new Set(d.rooms.map((r) => r.shape))],
    loops: validation.loops,
    multiBendPassages: d.connections.filter((e) => bendCount(e.cells) > 1)
      .length,
    props: d.props.length,
    secrets: d.rooms.filter((r) => r.secret).length,
    waterCells: d.water.length,
    routeSteps: d.route.length - 1,
    generationMs: +generationMs.toFixed(2),
    svgSerializationMs: +svgMs.toFixed(2),
    validation,
  });
}
const timing: number[] = [],
  failures: unknown[] = [];
let shortfalls = 0,
  loops = 0,
  multiBends = 0;
for (const parameters of VALIDATION_CASES) {
  const start = performance.now(),
    d = generateDungeon(parameters);
  timing.push(performance.now() - start);
  const result = validateDungeon(d);
  if (!result.valid) failures.push({ parameters, errors: result.errors });
  if (d.rooms.length < parameters.rooms) shortfalls++;
  loops += result.loops;
  multiBends += d.connections.filter((e) => bendCount(e.cells) > 1).length;
}
timing.sort((a, b) => a - b);
const percentile = (p: number) =>
  +timing[Math.max(0, Math.ceil(p * timing.length) - 1)].toFixed(2);
const report = {
  generatorVersion: "0.3.0",
  progressDate: "2026-11-30",
  measuredAt: new Date().toISOString(),
  runtime: process.version,
  sampleCount: timing.length,
  failures,
  shortfalls,
  additionalPassages: loops,
  multiBendPassages: multiBends,
  meanGenerationMs: +(
    timing.reduce((a, b) => a + b, 0) / timing.length
  ).toFixed(2),
  p50GenerationMs: percentile(0.5),
  p95GenerationMs: percentile(0.95),
  maxGenerationMs: percentile(1),
  timingNote:
    "Aggregate timings measure Node generation only across 200 cross-cutting cases, 8–48 rooms. Gallery samples report generation and SVG serialization separately. All timings exclude DOM and paint and are machine dependent.",
  samples,
};
await writeFile(
  new URL("validation-report.json", directory),
  JSON.stringify(report, null, 2),
);
const shapes: Shape[] = [
  "rectangle",
  "circle",
  "hexagon",
  "octagon",
  "cross",
  "apse",
  "L",
  "courtyard",
];
const atlas = shapes
  .map((shape, i) => {
    const r: Room = {
      id: i,
      x: 0,
      y: 0,
      w: 11,
      h: 11,
      heading: 0,
      parent: null,
      shape,
    };
    return `<g transform="translate(${40 + (i % 4) * 275} ${85 + Math.floor(i / 4) * 260})"><g transform="scale(15)"><path d="${polygonPath(roomPolygon(r))}" fill="#faf3e4" stroke="#342c27" stroke-width=".14"/></g><text x="82" y="195" text-anchor="middle" font-family="Georgia,serif" font-size="17">${SHAPE_LABELS[shape]}</text></g>`;
  })
  .join("");
await writeFile(
  new URL("room-geometries.svg", directory),
  `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="610" viewBox="0 0 1120 610"><rect width="1120" height="610" fill="#eee3ce"/><text x="560" y="43" font-family="Georgia,serif" font-size="28" text-anchor="middle">One room model, eight procedural footprints</text>${atlas}</svg>`,
);
await writeFile(
  new URL("gallery.html", directory),
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>2D Dungeon Generator — Final Gallery</title><style>body{margin:0;padding:35px;font:16px/1.6 system-ui;background:#f0eee6;color:#344335}h1{font:38px Georgia}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,540px),1fr));gap:25px}figure{margin:0;background:#fafbf7;border:1px solid #cbd2c1;padding:18px}img{width:100%;height:auto}a{color:#396345}small{font-size:14px}.intro{max-width:850px;margin-bottom:30px}</style><h1>2D Dungeon Generator</h1><p class="intro">Actual v0.3.0 output. Eight room footprints, five spatial grammars, direction-aware A* routing, graph-guided shortcuts, architectural population and coherent water. ${report.sampleCount} validation cases; ${report.failures.length} failures and ${shortfalls} room-count shortfalls. SVGs open at full resolution; JSON files restore the exact model and annotations.</p><main><figure><img src="room-geometries.svg" alt="Eight continuous room geometries"><figcaption>Room footprints are real geometry, shared by connectivity, doors and rendering.</figcaption></figure>${samples.map((s) => `<figure><a href="${s.name}.svg"><img src="${s.name}.svg" alt="${escapeXml(s.label)}" loading="lazy"></a><figcaption><strong>${s.label}</strong><br><small>Seed ${s.parameters.seed} · ${s.rooms} rooms · ${s.shapeTypes.length} shapes · ${s.loops} loops · ${s.multiBendPassages} multi-bend passages · ${s.props} furnishings<br><a href="${s.name}.svg">SVG</a> · <a href="${s.name}.json">Restore JSON</a></small></figcaption></figure>`).join("")}</main></html>`,
);
console.log(
  JSON.stringify(
    {
      ...report,
      samples: samples.map(({ validation, drawing, parameters, ...s }) => s),
    },
    null,
    2,
  ),
);
if (failures.length || shortfalls)
  throw new Error("Inspect validation-report.json");
