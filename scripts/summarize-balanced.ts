import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../docs/algorithm/balanced-feedback/", import.meta.url);
const report = JSON.parse(await readFile(new URL("paired-report.json", root), "utf8"));
const median = (values: number[]) => {
  const v = values.sort((a,b)=>a-b), n = v.length;
  return n ? (v[Math.floor((n-1)/2)] + v[Math.floor(n/2)]) / 2 : null;
};
const statistics = (rows: any[], phase: string) => {
  const cases = rows.map(r=>r[phase]), valid = cases.filter(c=>c.validation?.valid);
  return {
    count: cases.length, valid: valid.length,
    branchAtMost24: valid.filter(c=>c.quality.maxBranchTravel<=24).length,
    branchMedian: median(valid.map(c=>c.quality.maxBranchTravel)),
    medianMs: median(cases.map(c=>c.generationMs)), maxMs: Math.max(...cases.map(c=>c.generationMs)),
    totalProbes: cases.reduce((n,c)=>n+(c.totalProbes??0),0),
    repairProbes: valid.reduce((n,c)=>n+c.repairProbes,0),
    occupancyMedian: median(valid.map(c=>c.composition.occupancy)),
    timeouts: cases.filter(c=>c.timedOut).length,
  };
};
const comparisons = ["regression","holdout"].map(split=>{
  const rows=report.cases.filter((r:any)=>r.split===split);
  const paired=rows.filter((r:any)=>r.baseline.validation?.valid&&r.current.validation?.valid);
  return {split,before:statistics(rows,"baseline"),after:statistics(rows,"current"),
    branchesShorter:paired.filter((r:any)=>r.current.quality.maxBranchTravel<r.baseline.quality.maxBranchTravel-1e-6).length,
    branchesLonger:paired.filter((r:any)=>r.current.quality.maxBranchTravel>r.baseline.quality.maxBranchTravel+1e-6).length,
    identicalRooms:0,
    acceptedRepairs:rows.filter((r:any)=>r.current.repair?.accepted).length,
    byRoomCount:[20,24].map(rooms=>({rooms,before:statistics(rows.filter((r:any)=>r.rooms===rooms),"baseline"),after:statistics(rows.filter((r:any)=>r.rooms===rooms),"current")})),
  };
});
const guardViolations: string[]=[];
for(const row of report.cases) {
  if(!row.current.validation?.valid)continue;
  const r=row.current.repair, a=r.compositionBefore, b=row.current.composition;
  if(b.occupancy+1e-9<a.occupancy*.9 || b.aspectRatio>Math.max(1.7,a.aspectRatio)+1e-9 || b.principalAspect>Math.max(1.8,a.principalAspect)+1e-9 || r.after>r.before+1e-9 || r.probes>r.probeBudget+10)guardViolations.push(row.seed);
  if(row.baseline.validation?.valid) {
    const before=JSON.parse(await readFile(new URL(`baseline/program-${row.seed}.json`,root),"utf8"));
    const after=JSON.parse(await readFile(new URL(`current/program-${row.seed}.json`,root),"utf8"));
    if(JSON.stringify(before.rooms)===JSON.stringify(after.rooms))comparisons.find(c=>c.split===row.split)!.identicalRooms++;
  }
}
const summary={hashes:report.hashes,comparisons,guardViolations};
await writeFile(new URL("summary.json",root),JSON.stringify(summary,null,2));
const escape=(value:unknown)=>String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
const number=(n:number|undefined,digits=1)=>n===undefined?"—":n.toFixed(digits);
const panels=report.cases.map((r:any)=>`<section><h2>${escape(r.seed)} · ${r.rooms} rooms · ${r.split}</h2><div class="pair">${["baseline","current"].map(phase=>{
  const c=r[phase];
  return `<article><h3>${phase}</h3>${c.error?`<p>${escape(c.error)}</p>`:`<p>Branch estimate ${number(c.quality.maxBranchTravel)} tiles · occupancy ${number(c.composition.occupancy*100)}% · principal aspect ${number(c.composition.principalAspect,2)} · ${(c.generationMs/1000).toFixed(2)} s</p><a href="${phase}/geometry-${r.seed}.svg"><img loading="lazy" src="${phase}/geometry-${r.seed}.svg" alt="${escape(r.seed)} ${phase} floor geometry"></a>`}</article>`;
}).join("")}</div></section>`).join("\n");
await writeFile(new URL("comparison.html",root),`<!doctype html><html lang="en"><meta charset="utf-8"><title>Balanced feedback — all paired maps</title><style>body{font:16px system-ui;margin:2rem;color:#223}h1{font-size:1.7rem}section{border-top:1px solid #ccc;margin-top:2rem}.pair{display:grid;grid-template-columns:1fr 1fr;gap:1rem}img{width:100%;height:auto}article{min-width:0}@media(max-width:800px){.pair{grid-template-columns:1fr}}</style><h1>Balanced feedback — all paired maps</h1><p>Fixed parameters, separate 20- and 24-room groups. Failures retained. Left: previous generator; right: composition guards and a shared repair budget. Metrics are project heuristics, not architectural certification.</p>${panels}</html>`);
console.log(JSON.stringify(summary,null,2));
if(guardViolations.length)process.exitCode=1;
