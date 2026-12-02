import {launchBrowser,reviewURL} from "./browser.mjs";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {fileURLToPath,pathToFileURL} from "node:url";
const directory=new URL("../docs/final-submission/",import.meta.url);
await mkdir(directory,{recursive:true});
const browser=await launchBrowser(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.on("pageerror",e=>errors.push(e.message));
  for(const seed of ["1473","5660","2306"]){
    await page.setViewportSize({width:1200,height:900});
    await page.goto(pathToFileURL(fileURLToPath(new URL(`map-${seed}.svg`,directory))).href);
    await page.screenshot({path:fileURLToPath(new URL(`map-${seed}.png`,directory))});
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(new URL("?seed=1473&qa=1&props=0&water=0&secrets=0",reviewURL).href);
  await page.waitForFunction(()=>document.querySelector("#map-surface svg")&&!document.querySelector("#play-tab").disabled,null,{timeout:90000});
  await page.screenshot({path:fileURLToPath(new URL("interface.png",directory))});
  await page.click("#play-tab");await page.waitForFunction(()=>window.dungeonPlaytest?.snapshot().active);
  const map=JSON.parse(await readFile(new URL("map-1473.json",directory),"utf8"));
  const arc=map.connections.flatMap(e=>e.curves??[]).find(c=>c.kind==="arc");
  if(!arc)throw new Error("Presentation seed has no curved connection to inspect");
  const actual=await page.evaluate(arc=>{
    const game=window.dungeonPlaytest,a=arc.start+arc.sweep/2;
    const p={x:arc.center.x+arc.radius*Math.cos(a),y:arc.center.y+arc.radius*Math.sin(a)};
    if(!game.world.canStand(p))throw new Error("Unsafe screenshot camera position");
    game.player=p;game.followPlayer();return game.snapshot();
  },arc);
  await page.waitForTimeout(200);
  await page.screenshot({path:fileURLToPath(new URL("playtest.png",directory))});
  if(errors.length)throw new Error(errors.join("\n"));
  await writeFile(new URL("capture.json",directory),JSON.stringify({date:"2026-12-01",seed:"1473",actual,
    note:"Actual application captures. Playtest screenshot positions the knight at a valid arc midpoint for inspection; it is not a claim of a recorded entrance-to-exit traversal.",errors},null,2));
}finally{await browser.close();}
