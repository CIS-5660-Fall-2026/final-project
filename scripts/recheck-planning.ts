import { readFile, writeFile } from "node:fs/promises";
import { generateDungeon } from "../src/generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { DEFAULT_PARAMETERS } from "../src/types.ts";

// Rerun previously failing cases after a repair without discarding the earlier failure evidence.
for (const filename of ["seed-checks.json", "parameter-checks.json"]) {
  const path = new URL("../docs/algorithm/" + filename, import.meta.url);
  const reports = JSON.parse(await readFile(path, "utf8"));
  for (let i = 0; i < reports.length; i++) {
    const old = reports[i];
    if (!old.error) continue;
    const parameters = old.parameters ?? {
      seed: old.seed,
      rooms: 20,
      props: 0,
    };
    const t = performance.now();
    try {
      const d = generateDungeon({
        ...DEFAULT_PARAMETERS,
        props: 0.4,
        water: 0,
        ...parameters,
      });
      const validation = validateDungeon(d);
      reports[i] = {
        ...old,
        error: undefined,
        previousFailure: old.error,
        ms: Math.round(performance.now() - t),
        loops: validation.loops,
        errors: validation.errors,
        validation,
        composition: d.program!.composition,
        shapes: d.rooms.filter((r) => r.regular).map((r) => r.shape),
        arcs: d.planner!.arcCount,
        wings: d.rooms.filter((r) => r.shape === "U").length,
        turningPassages: d.program!.evaluation.turningPassages,
        planned: d.connections.filter((e) => e.returnIntent !== undefined)
          .length,
        returns: d.program!.returns,
        quality: d.program!.quality,
        regions: d.program!.regions?.map((r) => r.mode),
        revision: d.program!.revision,
        regionalRelaxed: d.program!.regionalRelaxed,
      };
    } catch (e) {
      reports[i] = {
        ...old,
        error: String(e),
        ms: Math.round(performance.now() - t),
      };
    }
    console.log(
      JSON.stringify({ file: filename, seed: parameters.seed, ...reports[i] }),
    );
    await writeFile(path, JSON.stringify(reports, null, 2));
  }
  if (
    reports.some(
      (r: {
        error?: string;
        errors?: string[];
        validation?: { valid: boolean };
      }) => r.error || r.errors?.length || r.validation?.valid === false,
    )
  )
    process.exitCode = 1;
}
