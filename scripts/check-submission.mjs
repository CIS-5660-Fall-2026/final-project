import {readFile,stat} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";

// Packaging checks: links, current examples and unchanged credited art.
const root=fileURLToPath(new URL("..",import.meta.url));
const docs=["README.md","THIRD_PARTY_NOTICES.md",...[
  "algorithms.md","demo-script.md","submission.md","development-snapshot.md",
].map(f=>"docs/final-submission/"+f)];
for(const file of docs){
  const text=await readFile(resolve(root,file),"utf8");
  for(const [,target] of text.matchAll(/!?\[[^\]]*\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)){
    if(/^(https?:|mailto:|#)/.test(target))continue;
    const path=decodeURIComponent(target.split("#")[0]);
    if(path)await stat(resolve(dirname(resolve(root,file)),path)).catch(()=>{throw new Error(`${file}: missing link ${target}`)});
  }
}
const readme=await readFile(resolve(root,"README.md"),"utf8");
for(const heading of ["Final Results","Post Mortem","Milestone #1","Milestone #3"])
  assert.ok(readme.includes("## "+heading),`Missing required README section: ${heading}`);
const examples=JSON.parse(await readFile(resolve(root,"docs/final-submission/examples.json"),"utf8"));
assert.equal(examples.rows.length,3);
assert.ok(examples.rows.every(r=>r.validation.valid));
for(const row of examples.rows){
  const d=JSON.parse(await readFile(resolve(root,`docs/final-submission/map-${row.seed}.json`),"utf8"));
  assert.equal(d.parameters.seed,row.seed);
  assert.equal(d.parameters.rooms,20);
  assert.equal(d.planner.algorithm,"spatial-program-v2");
  assert.ok(d.geometry.floorContours.length);
  for(const extension of ["png","svg"])assert.ok((await stat(resolve(root,`docs/final-submission/map-${row.seed}.${extension}`))).size>1000);
}
for(const name of ["interface.png","playtest.png","verification.json"])
  assert.ok((await stat(resolve(root,"docs/final-submission/"+name))).size>0);
const manifest=JSON.parse(await readFile(resolve(root,"public/mossfire/asset-manifest.json"),"utf8"));
for(const [name,digest] of Object.entries(manifest.files))
  assert.equal(createHash("sha256").update(await readFile(resolve(root,"public/mossfire/"+name))).digest("hex"),digest,`Art changed: ${name}`);
console.log(`Submission checks passed: ${docs.length} documents, 3 current maps, required sections/images and asset checksums.`);
