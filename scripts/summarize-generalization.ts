import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../docs/algorithm/generalization/", import.meta.url);
const phase = process.env.AUDIT_PHASE ?? "candidate";
const before = JSON.parse(await readFile(new URL("baseline/report.json", root), "utf8"));
const after = JSON.parse(await readFile(new URL(`${phase}/report.json`, root), "utf8"));
const quantile = (values: number[], q: number) => {
  const sorted = [...values].sort((a,b) => a-b), n = sorted.length;
  if (!n) return null;
  if (q === 0.5) return n % 2 ? sorted[Math.floor(n/2)] : (sorted[n/2-1] + sorted[n/2]) / 2;
  return sorted[Math.max(0, Math.ceil(n*q)-1)];
};
const summarize = (cases: any[]) => {
  const valid = cases.filter(c => c.validation?.valid);
  return { count: cases.length, valid: valid.length, branchAtMost24: valid.filter(c => c.quality.maxBranchTravel <= 24).length,
    branchMedian: quantile(valid.map(c=>c.quality.maxBranchTravel), .5), branchP95: quantile(valid.map(c=>c.quality.maxBranchTravel), .95),
    generationMedianMs: quantile(cases.filter(c=>c.timedOut || Number.isFinite(c.generationMs)).map(c=>c.timedOut ? 45000 : c.generationMs), .5),
    generationP95Ms: quantile(cases.filter(c=>c.timedOut || Number.isFinite(c.generationMs)).map(c=>c.timedOut ? 45000 : c.generationMs), .95),
    timeouts: cases.filter(c=>c.timedOut).length };
};
const splits = ["development", "holdout"].filter(s => after.cases.some((c:any)=>c.split===s));
const comparisons = splits.map(split => {
  const a = after.cases.filter((c:any)=>c.split===split);
  const b = before.cases.filter((c:any)=>a.some((r:any)=>r.seed===c.seed));
  const paired = a.filter((c:any)=>c.validation?.valid && b.find((r:any)=>r.seed===c.seed)?.validation?.valid);
  return { split, before: summarize(b), after: summarize(a),
    improved: paired.filter((c:any)=>c.quality.maxBranchTravel < b.find((r:any)=>r.seed===c.seed).quality.maxBranchTravel-1e-6).length,
    regressed: paired.filter((c:any)=>c.quality.maxBranchTravel > b.find((r:any)=>r.seed===c.seed).quality.maxBranchTravel+1e-6).length,
    rows: a.map((c:any)=>({ seed:c.seed, rooms:c.rooms,
      before: b.find((r:any)=>r.seed===c.seed)?.quality?.maxBranchTravel ?? null,
      after:c.quality?.maxBranchTravel ?? null, seconds:c.generationMs/1000, error:c.error, valid:c.validation?.valid })),
    byRoomCount: [20,24].map(rooms=>({rooms,before:summarize(b.filter((c:any)=>c.rooms===rooms)),after:summarize(a.filter((c:any)=>c.rooms===rooms))})) };
});
await writeFile(new URL(`${phase}/comparison.json`, root), JSON.stringify({ baselineHash:before.sourceHash, candidateHash:after.sourceHash, comparisons }, null, 2));
console.log(JSON.stringify(comparisons,null,2));
