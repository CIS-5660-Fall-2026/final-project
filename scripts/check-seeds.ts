import { writeFile, mkdir } from "node:fs/promises";
import { generateDungeon } from "../src/generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { DEFAULT_PARAMETERS } from "../src/types.ts";
import { DEFAULT_DRAWING } from "../src/types.ts";
import { exportJSON } from "../src/export.ts";
import { geometryReview } from "./geometry-review.ts";

const seeds = [
  "1094090848",
  "431373316",
  "1473",
  "5660",
  "2306",
  "function-6",
  "42",
  "2026",
  "1037",
  "82319",
  "90371",
  "827361",
  "function-1",
  "9841",
  "8117",
  "70001",
  "70002",
  ...Array.from({ length: 8 }, (_, i) => `composition-audit-${i}`),
];
const reports = [];
for (const seed of seeds) {
  const started = performance.now();
  try {
    const d = generateDungeon({
      ...DEFAULT_PARAMETERS,
      seed,
      rooms: 20,
      props: 0,
    });
    const validation = validateDungeon(d);
    const connections = d.connections
      .filter((e) => e.routeFamily)
      .map((e) => ({
        family: e.routeFamily,
        from: e.from,
        to: e.to,
        length: e.quality.length,
      }));
    if (connections.some((e) => e.family === "semicircle")) {
      const dir = new URL(
        "../docs/algorithm/connection-examples/",
        import.meta.url,
      );
      await mkdir(dir, { recursive: true });
      const svg = geometryReview(d);
      await writeFile(new URL(`geometry-${seed}.svg`, dir), svg);
      await writeFile(
        new URL(`geometry-${seed}.html`, dir),
        `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}svg{display:block}</style>${svg}`,
      );
      await writeFile(
        new URL(`program-${seed}.json`, dir),
        exportJSON(d, DEFAULT_DRAWING),
      );
    }
    reports.push({
      seed,
      ms: Math.round(performance.now() - started),
      connections,
      composition: d.program!.composition,
      shapes: d.rooms.filter((r) => r.regular).map((r) => r.shape),
      arcs: d.planner!.arcCount,
      wings: d.rooms.filter((r) => r.shape === "U").length,
      turningPassages: d.program!.evaluation.turningPassages,
      planned: d.connections.filter((e) => e.returnIntent !== undefined).length,
      returns: d.program!.returns,
      quality: d.program!.quality,
      regions: d.program!.regions?.map((r) => r.mode),
      revision: d.program!.revision,
      loops: validation.loops,
      errors: validation.errors,
    });
  } catch (error) {
    reports.push({
      seed,
      ms: Math.round(performance.now() - started),
      error: String(error),
    });
  }
  console.log(JSON.stringify(reports.at(-1)));
  await writeFile(
    new URL("../docs/algorithm/seed-checks.json", import.meta.url),
    JSON.stringify(reports, null, 2),
  );
}
if (reports.some((r) => "error" in r || r.errors!.length)) process.exitCode = 1;
