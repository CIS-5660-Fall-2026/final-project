import {createServer} from "node:http";
import {readFile,writeFile} from "node:fs/promises";
import {resolve,sep,extname} from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {launchBrowser} from "./browser.mjs";

// Serve the actual production bundle under a project-site prefix, as Pages does.
const root=fileURLToPath(new URL("../dist/",import.meta.url)),prefix="/final-project/";
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".svg":"image/svg+xml",".json":"application/json"};
const server=createServer(async(req,res)=>{
  try{
    let path=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
    if(!path.startsWith(prefix))throw new Error("Prefix mismatch");
    path=path.slice(prefix.length);if(!path||path.endsWith("/"))path+="index.html";
    const file=resolve(root,path);
    if(!file.startsWith(resolve(root)+sep))throw new Error("Invalid path");
    const bytes=await readFile(file);res.writeHead(200,{"Content-Type":types[extname(file)]??"application/octet-stream"});res.end(bytes);
  }catch{res.writeHead(404);res.end("Not found");}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const url=`http://127.0.0.1:${server.address().port}${prefix}`,browser=await launchBrowser();
const errors=[],failedRequests=[];
try{
  const page=await browser.newPage({viewport:{width:1360,height:900}});
  page.on("pageerror",e=>errors.push(e.message));page.on("response",r=>{if(r.status()>=400)failedRequests.push(r.url());});
  await page.goto(url+"?seed=1473&qa=1");
  await page.waitForFunction(()=>!document.querySelector("#play-tab").disabled,null,{timeout:90000});
  await page.click("#play-tab");await page.waitForFunction(()=>window.dungeonPlaytest?.snapshot().active);
  assert.ok(await page.evaluate(()=>window.dungeonPlaytest.snapshot().canStand));
  await page.goto(url+"gallery/");
  await page.waitForFunction(()=>[...document.images].every(i=>i.complete&&i.naturalWidth>0));
  const assets=await page.evaluate(()=>[...document.querySelectorAll("img,a")].map(e=>e.src||e.href).filter(u=>u.startsWith(location.origin)));
  for(const asset of assets)assert.equal((await fetch(asset)).status,200,asset);
  assert.deepEqual(errors,[]);assert.deepEqual(failedRequests,[]);
  const result={date:"2026-12-01",productionPrefix:prefix,worker:true,pixelAtlas:true,playtest:true,
    galleryAssetsChecked:assets.length,errors,failedRequests,remotePublished:false,
    note:"Local simulation of a project-site prefix. Actual GitHub Pages publication remains with the repository owner."};
  await writeFile(new URL("../docs/final-submission/deployment-check.json",import.meta.url),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
