import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { createHash, randomInt } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import type { Dungeon } from "../src/types.ts";
import { DEFAULT_DRAWING } from "../src/types.ts";
import { exportJSON } from "../src/export.ts";
import { geometryReview } from "./geometry-review.ts";

const root = new URL("../docs/algorithm/balanced-feedback/", import.meta.url);
await mkdir(root, { recursive: true });
let manifest: { cases: { seed: string; rooms: number; split: string }[]; [key: string]: unknown };
try { manifest = JSON.parse(await readFile(new URL("manifest.json", root), "utf8")); }
catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  const cases = [
    { seed: "154926808", rooms: 20 }, { seed: "218919407", rooms: 20 },
    { seed: "1125744847", rooms: 20 }, { seed: "function-6", rooms: 20 },
    { seed: "large-default", rooms: 24 }, { seed: "284238087", rooms: 24 },
  ].map(c => ({ ...c, split: "regression" }));
  const used = new Set(cases.map(c=>c.seed));
  for (let i=0;i<12;i++) {
    let seed: string;
    do { seed = String(randomInt(100000000, 2000000000)); } while (used.has(seed));
    used.add(seed); cases.push({ seed, rooms: i<6?20:24, split: "holdout" });
  }
  manifest = { created: new Date().toISOString(),
    protocol: "Six known regressions, twelve new held-out seeds (six 20-room, six 24-room). Same parameters except seed/room count. First three held-out 20-room maps are preselected previews. Each before/after pair runs sequentially in fresh Node processes, with order alternated by case. Forty-five-second timeout failures retained. No held-out generation before source freeze.", cases };
  await writeFile(new URL("manifest.json", root), JSON.stringify(manifest,null,2));
}
const option = (name: string) => { const i=process.argv.indexOf(name); return i<0?undefined:process.argv[i+1]; };
const phase = option("--phase") ?? "current";
if (!["baseline","current"].includes(phase)) throw new Error("Invalid phase");
const engine = phase === "baseline" ? new URL("baseline-engine/", root) : new URL("../src/", import.meta.url);
const caseIndex = option("--case");
if (caseIndex !== undefined) {
  const entry=manifest.cases[Number(caseIndex)];
  const {generateProgramDungeon}=await import(new URL("program-generator.ts",engine).href);
  const {normalizeParameters}=await import(new URL("generator.ts",engine).href);
  const {DEFAULT_PARAMETERS}=await import(new URL("types.ts",engine).href);
  const {validateDungeon}=await import(new URL("validation.ts",engine).href);
  const trace: any[]=[];
  const started=performance.now();
  try {
    const d: Dungeon=generateProgramDungeon(normalizeParameters({...DEFAULT_PARAMETERS,seed:entry.seed,rooms:entry.rooms,props:0,water:0,secrets:0}), (r:any)=>trace.push(r));
    const generationMs=performance.now()-started, validationStart=performance.now(), validation=validateDungeon(d);
    const repair=d.program!.branchRepair;
    const report={...entry,phase,generationMs,validationMs:performance.now()-validationStart,validation,
      quality:d.program!.quality,composition:d.program!.composition,repair,revision:d.program!.revision,
      totalProbes:trace.reduce((n,r)=>n+r.probes,0),repairProbes:(repair?.attempted?trace.slice(-repair.attempted):[]).reduce((n,r)=>n+r.probes,0),
      passages:d.program!.evaluation.passages,loops:validation.loops};
    const dir=new URL(phase+"/",root); await mkdir(dir,{recursive:true});
    const svg=geometryReview(d);
    await writeFile(new URL(`geometry-${entry.seed}.svg`,dir),svg);
    await writeFile(new URL(`geometry-${entry.seed}.html`,dir),`<!doctype html><meta charset="utf-8"><style>html,body{margin:0}svg{display:block}</style>${svg}`);
    await writeFile(new URL(`program-${entry.seed}.json`,dir),exportJSON(d,DEFAULT_DRAWING));
    console.log(JSON.stringify(report));
  } catch(error) { console.log(JSON.stringify({...entry,phase,generationMs:performance.now()-started,error:String(error),totalProbes:trace.reduce((n,r)=>n+r.probes,0)})); }
} else {
  const hashes: Record<string,string>={};
  for (const label of ["baseline","current"]) {
    const source=label==="baseline"?new URL("baseline-engine/",root):new URL("../src/",import.meta.url),hash=createHash("sha256");
    for(const f of (await readdir(source)).filter(f=>f.endsWith('.ts')).sort())hash.update(f).update(await readFile(new URL(f,source)));
    hashes[label]=hash.digest('hex');
  }
  const file=new URL("paired-report.json",root);
  let report: {hashes:Record<string,string>;cases:any[]}={hashes,cases:[]};
  try {const old=JSON.parse(await readFile(file,'utf8'));if(JSON.stringify(old.hashes)===JSON.stringify(hashes))report=old;}catch{}
  const split=process.env.AUDIT_SPLIT??"regression";
  if(split==="holdout") {
    const frozen=JSON.parse(await readFile(new URL("freeze.json",root),'utf8'));
    if(frozen.sourceHash!==hashes.current)throw new Error("Generator changed after holdout freeze");
  }
  for(const [i,entry] of manifest.cases.entries()) {
    if(entry.split!==split || report.cases.some(r=>r.seed===entry.seed))continue;
    const row:any={...entry};
    for(const label of i%2?["current","baseline"]:["baseline","current"]) {
      try {
        const result=await promisify(execFile)(process.execPath,[fileURLToPath(import.meta.url),"--case",String(i),"--phase",label],{timeout:45000,windowsHide:true,maxBuffer:1024*1024});
        row[label]=JSON.parse(result.stdout.trim());
      }catch(error){row[label]={error:String(error),timedOut:Boolean((error as any).killed),generationMs:45000};}
    }
    report.cases.push(row); await writeFile(file,JSON.stringify(report,null,2));
    console.log(JSON.stringify({seed:row.seed,rooms:row.rooms,before:row.baseline.quality?.maxBranchTravel,after:row.current.quality?.maxBranchTravel,
      occupancy:[row.baseline.composition?.occupancy,row.current.composition?.occupancy],principal:[row.baseline.composition?.principalAspect,row.current.composition?.principalAspect],
      ms:[row.baseline.generationMs,row.current.generationMs],repairProbes:[row.baseline.repairProbes,row.current.repairProbes],error:row.current.error,valid:row.current.validation?.valid,repair:row.current.repair}));
  }
  if(report.cases.some(r=>r.current.error || !r.current.validation?.valid))process.exitCode=1;
}
