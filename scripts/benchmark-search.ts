import { mkdir, readFile, writeFile } from "node:fs/promises";
import { generateProgramDungeon } from "../src/program-generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { DEFAULT_PARAMETERS } from "../src/types.ts";
import type { SearchAttempt } from "../src/program-generator.ts";
import { geometryReview } from "./geometry-review.ts";

const cases = [
  ...(process.env.BENCH_REVIEW
    ? [
        { seed: "1473", rooms: 20 },
        { seed: "5660", rooms: 20 },
        { seed: "2306", rooms: 20 },
        { seed: "1094090848", rooms: 20 },
        { seed: "431373316", rooms: 20 },
      ]
    : []),
  { seed: "function-6", rooms: 20 },
  { seed: "large-default", rooms: 24 },
  { seed: "program-check-0", rooms: 24 },
];
const directory = new URL(
  `../docs/algorithm/${process.env.BENCH_DIRECTORY ?? "search-performance"}/`,
  import.meta.url,
);
await mkdir(directory, { recursive: true });
const reports = [];
for (const parameters of cases.filter(
  (p) => !process.env.BENCH_SEED || p.seed === process.env.BENCH_SEED,
)) {
  const started = performance.now(),
    attempts: SearchAttempt[] = [];
  try {
    const d = generateProgramDungeon(
      { ...DEFAULT_PARAMETERS, ...parameters, props: 0, water: 0, secrets: 0 },
      (r) => attempts.push(r),
    );
    const generationMs = performance.now() - started,
      t = performance.now(),
      validation = validateDungeon(d);
    const validationMs = performance.now() - t;
    const svg = geometryReview(d);
    await writeFile(new URL(`geometry-${parameters.seed}.svg`, directory), svg);
    await writeFile(
      new URL(`geometry-${parameters.seed}.html`, directory),
      `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}svg{display:block}</style>${svg}`,
    );
    let referenceFloorMatches: boolean | undefined;
    if (parameters.seed === "large-default") {
      const before = await readFile(
        new URL("../repair-large.svg", directory),
        "utf8",
      );
      const floor = (text: string) =>
        text.match(/<clipPath id="floor"><path d="([^"]+)"/)?.[1];
      referenceFloorMatches =
        Boolean(floor(before)) && floor(before) === floor(svg);
    }
    reports.push({
      parameters,
      generationMs,
      validationMs,
      referenceFloorMatches,
      validation,
      attempts,
      revision: d.program!.revision,
      quality: d.program!.quality,
      composition: d.program!.composition,
      loops: validation.loops,
      connectionFamilies: d.connections
        .filter((e) => e.routeFamily)
        .map((e) => ({
          family: e.routeFamily,
          from: e.from,
          to: e.to,
          length: e.quality.length,
        })),
      candidates: d.program!.candidates,
    });
  } catch (error) {
    reports.push({
      parameters,
      error: String(error),
      generationMs: performance.now() - started,
      attempts,
    });
  }
  await writeFile(
    new URL((process.env.BENCH_LABEL ?? "current") + ".json", directory),
    JSON.stringify(reports, null, 2),
  );
  const report = reports.at(-1)!;
  console.log(JSON.stringify({ ...report, attempts: report.attempts.length }));
}
if (reports.some((r) => "error" in r || !r.validation?.valid))
  process.exitCode = 1;
