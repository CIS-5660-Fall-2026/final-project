// Uses an isolated headless browser. Never connects to the user's desktop browser.
import {launchBrowser, reviewURL} from "./browser.mjs";
import {readFile,writeFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {resolve} from "node:path";
const browser=await launchBrowser();
const out="docs/algorithm/integration-review",checks=[],errors=[],requests=[];
const check=(name,detail={})=>{checks.push({name,...detail});console.log(name);};
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.on("pageerror",e=>errors.push(e.message));
  page.on("response",r=>{if(r.status()>=400)requests.push({url:r.url(),status:r.status()})});
  let workers=0;page.on("worker",()=>workers++);
  await page.goto(new URL("?seed=1473&qa=1",reviewURL).href);
  const ready=()=>page.waitForFunction(()=>!document.querySelector("#play-tab").disabled&&document.querySelector("#map-surface").getAttribute("aria-busy")==="false",null,{timeout:120000});
  await ready();
  assert.equal(await page.locator("#diagonals").isEnabled(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:`${out}/preview-ui.png`});
  check("Preview fits the viewport; current connection controls are enabled");
  await page.click("#play-tab");
  await page.waitForFunction(()=>window.dungeonPlaytest?.snapshot().active);
  const snapshot=()=>page.evaluate(()=>window.dungeonPlaytest.snapshot());
  const before=await snapshot();
  await page.keyboard.down("KeyD");await page.waitForTimeout(600);await page.keyboard.up("KeyD");
  const after=await snapshot();
  assert.ok(after.player.x>before.player.x+1);assert.ok(after.canStand);
  await page.keyboard.down("KeyD");await page.waitForTimeout(1300);await page.keyboard.up("KeyD");
  const wall=await snapshot();assert.ok(wall.canStand);
  assert.ok(wall.player.x<6 && wall.player.x>5.5);
  check("Keyboard movement and real wall collision",{before,after,wall});
  await page.screenshot({path:`${out}/playtest-ui.png`});
  const workerCount=workers;
  await page.keyboard.down("KeyW");
  await page.click("#preview-tab");
  const paused=await snapshot();await page.waitForTimeout(350);
  assert.deepEqual((await snapshot()).player,paused.player);
  await page.keyboard.up("KeyW");
  await page.click("#play-tab");await page.waitForTimeout(150);
  assert.deepEqual((await snapshot()).player,paused.player);
  assert.equal(workers,workerCount);
  await page.locator("#seed").focus();
  await page.keyboard.down("KeyD");await page.waitForTimeout(200);await page.keyboard.up("KeyD");
  assert.deepEqual((await snapshot()).player,paused.player);
  await page.locator("#seed").fill("1473");
  await page.click("#reset-player");
  assert.deepEqual((await snapshot()).player,before.spawn);
  check("Tab switching preserves position without generation; sidebar input cannot move the knight");
  // A sequence of live input events must not start disposable workers mid-drag.
  await page.evaluate(()=>{const s=document.querySelector("#rooms");for(const n of [15,16,17,18]){s.value=String(n);s.dispatchEvent(new Event("input",{bubbles:true}));}});
  await page.waitForTimeout(350);assert.equal(workers,workerCount);
  await page.evaluate(()=>document.querySelector("#rooms").dispatchEvent(new Event("change",{bubbles:true})));
  await page.waitForFunction(()=>document.querySelector("#map-surface").getAttribute("aria-busy")==="true");
  await ready();
  await page.waitForFunction(()=>window.dungeonPlaytest?.snapshot().active);
  assert.equal(workers,workerCount+1);
  assert.match(await page.locator("#map-summary").textContent(),/^18 rooms/);
  assert.ok((await snapshot()).canStand);
  check("Slider release starts one generation and refreshes the active playtest");
  for(const index of [1,6,14]){
    const file=`docs/algorithm/random-review-2026-12-01/map-${String(index).padStart(2,"0")}.json`;
    const d=JSON.parse(await readFile(file,"utf8"));
    await page.locator("#map-file").setInputFiles(resolve(file));
    await page.waitForFunction(seed=>window.dungeonPlaytest?.snapshot().seed===seed,d.parameters.seed);
    assert.ok((await snapshot()).canStand);
    const geometryMatches=await page.evaluate(polygons=>JSON.stringify(window.dungeonPlaytest.world.polygons)===JSON.stringify(polygons),d.geometry.floorContours);
    assert.ok(geometryMatches);
    check("Imported map uses exactly its exported floor contours",{seed:d.parameters.seed});
    if(index===14){
      // Inspect a curved connection from a valid position on its centerline.
      const onArc=await page.evaluate(()=>{const g=window.dungeonPlaytest;const arc=g.map.connections.flatMap(e=>e.curves??[]).find(c=>c.kind==="arc");if(arc){const a=arc.start+arc.sweep/2,p={x:arc.center.x+arc.radius*Math.cos(a),y:arc.center.y+arc.radius*Math.sin(a)};if(g.world.canStand(p)){g.player=p;g.camera={...p};return true;}}return false;});
      assert.ok(onArc);
      await page.waitForTimeout(120);await page.screenshot({path:`${out}/playtest-curves.png`});
    }
  }
  await page.click("#preview-tab");
  await page.setViewportSize({width:1000,height:760});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:`${out}/preview-compact.png`});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:`${out}/preview-mobile.png`,fullPage:true});
  check("Compact and mobile layouts have no horizontal overflow");
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  await writeFile(`${out}/browser-checks.json`,JSON.stringify({checks,errors,failedRequests:requests},null,2));
}finally{await browser.close();}
