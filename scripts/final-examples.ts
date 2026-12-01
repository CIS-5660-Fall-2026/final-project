import {mkdir,writeFile,readFile,readdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import {generateDungeon} from "../src/generator.ts";
import {validateDungeon} from "../src/validation.ts";
import {exportJSON} from "../src/export.ts";
import {renderDungeon} from "../src/renderer.ts";
import {DEFAULT_PARAMETERS,DEFAULT_DRAWING} from "../src/types.ts";
import {geometryReview} from "./geometry-review.ts";

const directory=new URL("../docs/final-submission/",import.meta.url);
await mkdir(directory,{recursive:true});
const source=new URL("../src/",import.meta.url),hash=createHash("sha256");
for(const name of (await readdir(source)).filter(n=>n.endsWith(".ts")).sort())hash.update(name).update(await readFile(new URL(name,source)));
const sourceHash=hash.digest("hex"),rows=[];
for(const seed of ["1473","5660","2306"]){
  const started=performance.now();
  const d=generateDungeon({...DEFAULT_PARAMETERS,seed,rooms:20,props:0,water:0,secrets:0});
  const generationMs=performance.now()-started,validation=validateDungeon(d);
  if(!validation.valid)throw new Error(`${seed}: ${validation.errors.join("; ")}`);
  const drawing={...DEFAULT_DRAWING,showTitle:false,showExits:false,showComponents:false};
  await writeFile(new URL(`map-${seed}.json`,directory),exportJSON(d,drawing));
  await writeFile(new URL(`map-${seed}.svg`,directory),geometryReview(d));
  await writeFile(new URL(`roles-${seed}.svg`,directory),renderDungeon(d,drawing));
  rows.push({seed,parameters:d.parameters,generationMs,rooms:d.planner!.chamberCount,
    independentPassages:d.program!.evaluation.passages,loops:validation.loops,
    focalHall:d.rooms.filter(r=>r.regular).map(r=>r.shape),
    quarterCircles:d.connections.filter(e=>e.curves&&e.routeFamily!=="semicircle").length,
    diagonals:d.connections.filter(e=>e.routeFamily==="diagonal").length,
    validation,quality:d.program!.quality,composition:d.program!.composition});
  console.log(JSON.stringify(rows.at(-1)));
}
await writeFile(new URL("examples.json",directory),JSON.stringify({date:"2026-12-01",sourceHash,
  protocol:"Three established presentation seeds, identical 20-room settings. Curated examples, not a random success-rate sample. Generation timings exclude validation/export and depend on local load.",rows},null,2));
await writeFile(new URL("gallery.html",directory),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>2D Dungeon Generator · Final results</title><style>body{font:15px/1.6 system-ui,sans-serif;color:#293e36;background:#f3f6f3;max-width:1100px;margin:40px auto;padding:0 24px}h1{font-size:32px}h2{font-size:22px}a{color:#345c50}img{display:block;width:100%;background:white;border:1px solid #d1dcd5;border-radius:7px}article{margin:36px 0}small{color:#66796e}nav{display:flex;gap:20px}video{max-width:100%}</style></head><body><header><small>CIS 5660 · JINGYU FU · FINAL PROJECT</small><h1>2D Dungeon Generator</h1><p>Spatial requirements become room assemblies, real corridors and return routes. One validated floor feeds both the survey and the playable pixel-art explorer.</p><nav><a href="../">Open generator</a><a href="https://github.com/JingyuFu/final-project">Source & report</a></nav></header>${rows.map(r=>`<article><h2>Seed ${r.seed}</h2><p>${r.rooms} base spaces + ${r.independentPassages} independent passages · ${r.loops} loops · ${r.focalHall.join(", ")} hall</p><img src="map-${r.seed}.svg" alt="Actual generated geometry for seed ${r.seed}" loading="lazy"><p><a href="../?seed=${r.seed}&rooms=20&props=0&water=0&secrets=0">Generate this seed</a> · <a href="map-${r.seed}.json" download>Restore exact map (JSON)</a> · <a href="map-${r.seed}.svg">SVG</a> · <a href="roles-${r.seed}.svg">Spatial roles</a></p></article>`).join("")}<article><h2>Walk the same floor</h2><img src="playtest.png" alt="Pixel knight on a generated curved passage"><p>WASD / arrows to move; hold Space or Shift for 3× speed. Drag to pan, scroll to zoom. Geometry and collision share the same polygon union.</p></article><p><a href="https://github.com/JingyuFu/final-project#post-mortem">Limitations and post mortem</a> · Three curated examples; the repository also preserves an unfiltered 16-seed review.</p></body></html>`);
