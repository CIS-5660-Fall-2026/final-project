import { mkdir, writeFile } from "node:fs/promises";
import { generateDungeon } from "../src/generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { renderDungeon } from "../src/renderer.ts";
import { exportJSON } from "../src/export.ts";
import { DEFAULT_PARAMETERS, DEFAULT_DRAWING } from "../src/types.ts";
import type { Parameters } from "../src/types.ts";
import { geometryReview } from "./geometry-review.ts";

const directory = new URL("../docs/algorithm/", import.meta.url);
await mkdir(directory, { recursive: true });
const fixtures: { name: string; caption: string; p: Partial<Parameters> }[] = [
  "1473",
  "5660",
  "2306",
  "function-6",
  "1094090848",
  "431373316",
].map((seed) => ({
  name: "program-" + seed,
  caption: "Spatial roles / rectangular assembly / seed " + seed,
  p: { seed, rooms: 20, layout: "program" },
}));
const reports = [];
for (const f of fixtures) {
  const started = performance.now();
  const d = generateDungeon({
    ...DEFAULT_PARAMETERS,
    ...f.p,
    props: 0,
    water: 0,
    secrets: 0,
  });
  const validation = validateDungeon(d);
  if (!validation.valid)
    throw new Error(f.name + ": " + validation.errors.join("; "));
  d.title = "2D Dungeon Generator";
  d.story = `${d.program!.evaluation.composites} rectangle assemblies · ${validation.loops} return routes · ${d.rooms.filter((r) => r.purpose === "Hall").length} main hall`;
  const drawing = {
    ...DEFAULT_DRAWING,
    grid: true,
    gridMode: "dashed" as const,
    corridorMetrics: false,
    showProgram: true,
    showComponents: true,
    showProps: false,
    showExits: false,
    autoRotate: true,
  };
  const svg = renderDungeon(d, drawing);
  const geometric = geometryReview(d),
    geometryName = "geometry-" + d.parameters.seed;
  await writeFile(new URL(geometryName + ".svg", directory), geometric);
  await writeFile(
    new URL(geometryName + ".html", directory),
    `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}svg{display:block}</style>${geometric}`,
  );
  await writeFile(new URL(f.name + ".svg", directory), svg);
  await writeFile(new URL(f.name + ".json", directory), exportJSON(d, drawing));
  await writeFile(
    new URL(f.name + ".html", directory),
    `<!doctype html><meta charset="utf-8"><title>${f.name}</title><style>html,body{margin:0;background:white}svg{display:block;width:1200px;height:900px}</style>${svg}`,
  );
  reports.push({
    name: f.name,
    seed: d.parameters.seed,
    parameters: d.parameters,
    planner: d.planner,
    program: d.program,
    generationValidationAndExportMs: Math.round(performance.now() - started),
    validation,
  });
  console.log(
    f.name,
    JSON.stringify({
      rooms: d.rooms.length,
      ms: Math.round(performance.now() - started),
      composition: d.program!.composition,
      focal: d.rooms.filter(r=>r.regular).map(r=>r.shape),
      validation,
    }),
  );
}
await writeFile(
  new URL("review-report.json", directory),
  JSON.stringify(reports, null, 2),
);
await writeFile(
  new URL("gallery.html", directory),
  `<!doctype html><meta charset="utf-8"><title>2D Dungeon Generator — geometry review</title><style>body{max-width:1200px;margin:32px auto;font:16px system-ui;color:#182334}img{width:100%}article{margin:45px 0}a{margin-right:20px}</style><h1>2D Dungeon Generator</h1><p>Actual seeded geometry. Three fixed comparison seeds, the function-6 branch regression and two reported-seed regressions, all using identical settings except seed. One square = one tile. These views isolate room groups, connecting passages and return routes.</p><p><a href="comparison-5660.html">Compare with Watabou</a><a href="visual-review.md">Observations and remaining differences</a></p>${fixtures.map((f) => `<article><h2>Seed ${f.p.seed}</h2><img src="geometry-${f.p.seed}.svg" alt="Generated floor geometry, seed ${f.p.seed}"><p><a href="${f.name}.json">Restore JSON + clipped tiles</a><a href="geometry-${f.p.seed}.svg">Geometry SVG</a><a href="${f.name}.svg">Construction overlay</a></p></article>`).join("")}`,
);
