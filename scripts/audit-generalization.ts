import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { randomInt, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { DEFAULT_PARAMETERS, DEFAULT_DRAWING } from "../src/types.ts";
import type { Dungeon } from "../src/types.ts";
import { exportJSON } from "../src/export.ts";
import { geometryReview } from "./geometry-review.ts";

const root = new URL("../docs/algorithm/generalization/", import.meta.url);
await mkdir(root, { recursive: true });
const manifestFile = new URL("manifest.json", root);
let manifest;
try { manifest = JSON.parse(await readFile(manifestFile, "utf8")); }
catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  const used = new Set<string>();
  manifest = {
    created: new Date().toISOString(),
    protocol: "12 development + 12 held-out seeds, each six 20-room and six 24-room cases. Seeds fixed before algorithm edits. Baseline holdout metrics hidden until candidate is frozen. All cases reported, including 45-second timeout failures. Generation measured separately from validation/export in fresh serial Node processes. Branch <=24 is a quality target, not a validity assertion.",
    cases: ["development", "holdout"].flatMap(split => Array.from({ length: 12 }, (_, i) => {
      let seed: string;
      do { seed = String(randomInt(100000000, 2000000000)); } while (used.has(seed));
      used.add(seed);
      return { split, seed, rooms: i < 6 ? 20 : 24 };
    })),
  };
  await writeFile(manifestFile, JSON.stringify(manifest, null, 2));
}
const phase = process.env.AUDIT_PHASE ?? "baseline";
if (!/^[a-z0-9-]+$/.test(phase)) throw new Error("Invalid audit phase");
const directory = new URL(phase + "/", root);
await mkdir(directory, { recursive: true });
const index = process.argv.indexOf("--case");
if (index >= 0) {
  const engine = phase === "baseline" ? new URL("baseline-engine/", root) : new URL("../src/", import.meta.url);
  const { generateDungeon } = await import(new URL("generator.ts", engine).href);
  const { validateDungeon } = await import(new URL("validation.ts", engine).href);
  const entry = manifest.cases[Number(process.argv[index + 1])];
  const start = performance.now();
  try {
    const d: Dungeon = generateDungeon({ ...DEFAULT_PARAMETERS, seed: entry.seed, rooms: entry.rooms, props: 0, water: 0, secrets: 0 });
    const generationMs = performance.now() - start;
    const validationStart = performance.now();
    const validation = validateDungeon(d);
    const report = { ...entry, generationMs, validationMs: performance.now() - validationStart, validation,
      quality: d.program!.quality, composition: d.program!.composition, revision: d.program!.revision,
      loops: validation.loops, passages: d.program!.evaluation.passages, families: d.connections.filter(e => e.routeFamily).map(e => e.routeFamily) };
    const svg = geometryReview(d);
    await writeFile(new URL(`geometry-${entry.seed}.svg`, directory), svg);
    await writeFile(new URL(`geometry-${entry.seed}.html`, directory), `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}svg{display:block}</style>${svg}`);
    await writeFile(new URL(`program-${entry.seed}.json`, directory), exportJSON(d, DEFAULT_DRAWING));
    console.log(JSON.stringify(report));
  } catch (error) { console.log(JSON.stringify({ ...entry, generationMs: performance.now() - start, error: String(error) })); }
} else {
  const source = phase === "baseline" ? new URL("baseline-engine/", root) : new URL("../src/", import.meta.url), hash = createHash("sha256");
  for (const file of (await readdir(source)).filter(f => f.endsWith(".ts")).sort()) hash.update(file).update(await readFile(new URL(file, source)));
  const report: { phase: string; sourceHash: string; cases: any[] } = { phase, sourceHash: hash.digest("hex"), cases: [] };
  const filename = new URL("report.json", directory);
  try { const previous = JSON.parse(await readFile(filename, "utf8")); if (previous.sourceHash === report.sourceHash) report.cases = previous.cases; } catch {}
  for (const [i, entry] of manifest.cases.entries()) {
    if (process.env.AUDIT_SPLIT && entry.split !== process.env.AUDIT_SPLIT) continue;
    if (report.cases.some(r => r.seed === entry.seed)) continue;
    let result;
    try {
      const child = await promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), "--case", String(i)], { timeout: 45000, windowsHide: true, maxBuffer: 1024 * 1024 });
      result = JSON.parse(child.stdout.trim());
    } catch (error) { result = { ...entry, error: String(error), timedOut: Boolean((error as any).killed) }; }
    report.cases.push(result);
    await writeFile(filename, JSON.stringify(report, null, 2));
    console.log(entry.split === "holdout" && phase === "baseline" ? `Baseline holdout ${i - 11}/12 recorded; metrics withheld.` : JSON.stringify(result));
  }
  if (report.cases.some(r => r.error || !r.validation?.valid)) process.exitCode = 1;
}
