import { readFile, writeFile } from "node:fs/promises";
import { generateDungeon } from "../src/generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { spatialQuality } from "../src/spatial-quality.ts";
import { DEFAULT_PARAMETERS } from "../src/types.ts";
import type { Parameters } from "../src/types.ts";

const directory = new URL("../docs/algorithm/", import.meta.url);
const cases: Partial<Parameters>[] = [
  { seed: "small-tree", rooms: 4, loops: 0 },
  { seed: "small-cycle", rooms: 8, loops: 1 },
  { seed: "sparse-small", rooms: 8, compactness: 0.25, loops: 0.2 },
  { seed: "dense-small", rooms: 8, compactness: 0.9, shapes: "rectangular" },
  { seed: "round-middle", rooms: 12, shapes: "round" },
  { seed: "poly-middle", rooms: 12, shapes: "polygonal" },
  { seed: "tree-middle", rooms: 12, loops: 0 },
  { seed: "loop-middle", rooms: 12, loops: 1, compactness: 0.9 },
  { seed: "loose-twenty", rooms: 20, compactness: 0.25 },
  { seed: "dense-twenty", rooms: 20, compactness: 0.9, curves: false },
  { seed: "rectangle-twenty", rooms: 20, shapes: "rectangular" },
  { seed: "round-twenty", rooms: 20, shapes: "round" },
  { seed: "large-default", rooms: 24 },
  { seed: "large-tree", rooms: 24, loops: 0 },
];
const reports = [];
for (const parameters of cases) {
  const start = performance.now();
  try {
    const d = generateDungeon({
      ...DEFAULT_PARAMETERS,
      ...parameters,
      props: 0.4,
      water: 0,
    });
    const validation = validateDungeon(d),
      planned = d.connections.filter(
        (e) => e.returnIntent !== undefined,
      ).length;
    if (planned < d.program!.returns!.minimum)
      throw new Error("Missing planned cycle");
    reports.push({
      parameters,
      ms: Math.round(performance.now() - start),
      validation,
      planned,
      quality: d.program!.quality,
    });
  } catch (e) {
    reports.push({
      parameters,
      ms: Math.round(performance.now() - start),
      error: String(e),
    });
  }
  console.log(JSON.stringify(reports.at(-1)));
  await writeFile(
    new URL("parameter-checks.json", directory),
    JSON.stringify(reports, null, 2),
  );
}
const comparison = [];
for (const seed of [
  "1473",
  "5660",
  "2306",
  "function-6",
  "1094090848",
  "431373316",
]) {
  const before = JSON.parse(
    await readFile(
      new URL(`before-cycle-planning/program-${seed}.json`, directory),
      "utf8",
    ),
  );
  const after = JSON.parse(
    await readFile(new URL(`program-${seed}.json`, directory), "utf8"),
  );
  const measure = (d: typeof after) => ({
    loops: d.connections.filter((e: { kind: string }) => e.kind === "loop")
      .length,
    ...spatialQuality(d.rooms, d.connections, d.exitRoom),
  });
  comparison.push({ seed, before: measure(before), after: measure(after) });
}
await writeFile(
  new URL("planning-comparison.json", directory),
  JSON.stringify(comparison, null, 2),
);
if (reports.some((r) => "error" in r || !r.validation?.valid))
  process.exitCode = 1;
