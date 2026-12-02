import { readFile, writeFile } from "node:fs/promises";
import { spatialQuality } from "../src/spatial-quality.ts";
import { validateDungeon } from "../src/validation.ts";
import type { Dungeon } from "../src/types.ts";

// Historical connection-only comparison. Use audit-generalization.ts for current full-layout changes.

const dir = new URL("../docs/algorithm/", import.meta.url);
const reports = [];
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
      new URL(`before-connection-expansion/program-${seed}.json`, dir),
      "utf8",
    ),
  ) as Dungeon;
  const after = JSON.parse(
    await readFile(new URL(`before-branch-feedback/program-${seed}.json`, dir), "utf8"),
  ) as Dungeon;
  const measure = (d: Dungeon) => ({
    quality: spatialQuality(d.rooms, d.connections, d.exitRoom),
    loops: d.connections.filter((e) => e.kind === "loop").length,
    passages: d.program!.evaluation.passages,
  });
  const report = {
    seed,
    before: measure(before),
    after: measure(after),
    roomsUnchanged:
      JSON.stringify(before.rooms) === JSON.stringify(after.rooms),
    newFamilies: after.connections
      .filter((e) => e.routeFamily)
      .map((e) => ({
        family: e.routeFamily,
        from: e.from,
        to: e.to,
        length: e.quality.length,
        planned: e.returnIntent !== undefined,
      })),
    validation: validateDungeon(after),
  };
  reports.push(report);
  console.log(JSON.stringify(report));
}
await writeFile(
  new URL("connection-comparison.json", dir),
  JSON.stringify(reports, null, 2),
);
if (
  reports.some(
    (r) =>
      !r.roomsUnchanged ||
      !r.validation.valid ||
      r.after.quality.maxBranchTravel > r.before.quality.maxBranchTravel + 1e-6,
  )
)
  process.exitCode = 1;
