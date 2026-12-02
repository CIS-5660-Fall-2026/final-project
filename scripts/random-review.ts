import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { createHash, randomInt } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { DEFAULT_PARAMETERS, DEFAULT_DRAWING } from "../src/types.ts";
import { normalizeParameters } from "../src/generator.ts";
import { generateProgramDungeon } from "../src/program-generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { exportJSON } from "../src/export.ts";
import { geometryReview } from "./geometry-review.ts";

const root = new URL("../docs/algorithm/random-review-2026-12-01/", import.meta.url);
await mkdir(root, { recursive: true });
const hash = createHash("sha256"), source = new URL("../src/", import.meta.url);
for (const name of (await readdir(source)).filter(n=>n.endsWith(".ts")).sort()) hash.update(name).update(await readFile(new URL(name,source)));
const sourceHash=hash.digest("hex");
let manifest: { sourceHash: string; parameters: typeof DEFAULT_PARAMETERS; cases: {number:number; seed:string; name:string}[]; [key:string]:unknown };
try { manifest=JSON.parse(await readFile(new URL("manifest.json",root),"utf8")); }
catch(error) {
  if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;
  const used=new Set<string>();
  for(const previous of ["balanced-feedback/manifest.json","generalization/manifest.json"]) {
    const old=JSON.parse(await readFile(new URL("../docs/algorithm/"+previous,import.meta.url),"utf8"));
    for(const c of old.cases??[])used.add(c.seed);
  }
  const cases=[];
  for(let i=1;i<=16;i++) {
    let seed:string;do{seed=String(randomInt(100000000,2000000000));}while(used.has(seed));
    used.add(seed);cases.push({number:i,seed,name:`map-${String(i).padStart(2,"0")}`});
  }
  manifest={created:new Date().toISOString(),sourceHash,
    protocol:"Sixteen random seeds fixed before generation; identical 20-base-space settings. Sequential fresh Node processes, 45-second timeout. All failures retained, no replacement or attractiveness filtering. No generator changes during this review.",
    parameters:{...DEFAULT_PARAMETERS,seed:"",rooms:20,props:0,water:0,secrets:0},cases};
  await writeFile(new URL("manifest.json",root),JSON.stringify(manifest,null,2));
}
if(manifest.sourceHash!==sourceHash)throw new Error("Generator source changed since this sample list was fixed; keep this batch immutable.");
const caseIndex=process.argv.indexOf("--case");
if(caseIndex>=0) {
  const c=manifest.cases[Number(process.argv[caseIndex+1])],started=performance.now();
  try {
    const d=generateProgramDungeon(normalizeParameters({...manifest.parameters,seed:c.seed}));
    const generationMs=performance.now()-started, v=validateDungeon(d), svg=geometryReview(d);
    await writeFile(new URL(`${c.name}.svg`,root),svg);
    await writeFile(new URL(`${c.name}.html`,root),`<!doctype html><meta charset="utf-8"><title>Sample ${c.number} / ${c.seed}</title><style>html,body{margin:0}svg{display:block}</style>${svg}`);
    await writeFile(new URL(`${c.name}.json`,root),exportJSON(d,DEFAULT_DRAWING));
    console.log(JSON.stringify({...c,status:v.valid?"ok":"invalid",generationMs,validation:v,
      quality:d.program!.quality,composition:d.program!.composition,passages:d.program!.evaluation.passages,
      regularForms:d.rooms.filter(r=>r.regular).map(r=>r.shape),
      connections:d.connections.map(e=>({type:e.type,routeFamily:e.routeFamily})),repair:d.program!.branchRepair}));
  }catch(error){console.log(JSON.stringify({...c,status:"failed",generationMs:performance.now()-started,error:String(error)}));}
} else {
  const file=new URL("report.json",root);
  let report:{sourceHash:string;cases:any[]}={sourceHash,cases:[]};
  try {report=JSON.parse(await readFile(file,"utf8"));}catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
  if(report.sourceHash!==sourceHash)throw new Error("Report source mismatch");
  for(const [i,c] of manifest.cases.entries()) {
    if(report.cases.some(r=>r.number===c.number))continue;
    let row;
    try {
      const result=await promisify(execFile)(process.execPath,[fileURLToPath(import.meta.url),"--case",String(i)],{timeout:45000,windowsHide:true,maxBuffer:1024*1024});
      row=JSON.parse(result.stdout.trim());
    }catch(error){row={...c,status:(error as any).killed?"timeout":"failed",generationMs:45000,error:String(error)};}
    report.cases.push(row);await writeFile(file,JSON.stringify(report,null,2));
    console.log(JSON.stringify({number:row.number,seed:row.seed,status:row.status,seconds:row.generationMs/1000,branch:row.quality?.maxBranchTravel,occupancy:row.composition?.occupancy,error:row.error}));
  }
}
