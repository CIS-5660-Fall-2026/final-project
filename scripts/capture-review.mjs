// Isolated headless browser: never attaches to the user's running browser or desktop.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const executable =
  process.env.CHROME_BIN ??
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const profile = await mkdtemp(join(tmpdir(), "dungeon-review-"));
const chrome = spawn(
  executable,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { windowsHide: true, stdio: "ignore" },
);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 100; i++) {
    try {
      port = Number(
        (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split(
          "\n",
        )[0],
      );
      break;
    } catch {
      await pause(100);
    }
  }
  if (!port) throw new Error("Headless Chrome did not start");
  const targets = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  socket = new WebSocket(
    targets.find((t) => t.type === "page").webSocketDebuggerUrl,
  );
  await new Promise((r, j) => {
    socket.onopen = r;
    socket.onerror = j;
  });
  let sequence = 0;
  const pending = new Map(),
    events = [];
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error
        ? p.reject(new Error(JSON.stringify(m.error)))
        : p.resolve(m.result);
    } else events.push(m);
  };
  const command = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await command("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const navigate = async (url) => {
    events.length = 0;
    await command("Page.navigate", { url });
    for (let i = 0; i < 100; i++) {
      if (events.some((e) => e.method === "Page.loadEventFired")) return;
      await pause(50);
    }
    throw new Error("Page load timed out: " + url);
  };
  await command("Page.enable");
  await command("Runtime.enable");
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1200,
    height: 900,
    deviceScaleFactor: 1.5,
    mobile: false,
  });
  for (const name of process.env.REVIEW_NAMES?.split(",") ?? [
    "geometry-1473",
    "geometry-5660",
    "geometry-2306",
    "geometry-function-6",
    "geometry-1094090848",
    "geometry-431373316",
    "program-1473",
    "program-5660",
    "program-2306",
    "program-function-6",
  ]) {
    await navigate(
      pathToFileURL(resolve("docs/algorithm", name + ".html")).href,
    );
    await evaluate("document.fonts.ready.then(()=>true)");
    await evaluate(
      "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))",
    );
    const result = await command("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
    });
    await writeFile(
      resolve("docs/algorithm", name + ".png"),
      Buffer.from(result.data, "base64"),
    );
    console.log("Captured", name);
  }
  if (process.env.CAPTURE_ONLY) process.exitCode = 0;
  if (process.env.BENCHMARK_UI) {
    const measurements = [];
    for (const [seed, rooms] of [['function-6',20],['large-default',24],['program-check-0',24]]) {
      const url = new URL(process.env.REVIEW_URL ?? 'http://127.0.0.1:4173/');
      for (const [name,value] of Object.entries({seed,rooms,props:0,water:0,secrets:0,view:'geometry',showProgram:0,showProps:0,showExits:0,showComponents:0})) url.searchParams.set(name,String(value));
      const started = performance.now();
      await navigate(url.href);
      let state;
      for (let i=0;i<2400;i++) {
        state = await evaluate(`({busy:document.querySelector('#map-surface')?.getAttribute('aria-busy'),map:!!document.querySelector('#map-surface svg'),summary:document.querySelector('#map-summary')?.textContent,notice:document.querySelector('#notice')?.textContent,review:document.querySelector('#layout-quality')?.textContent})`);
        if(state.map && state.busy !== 'true') break;
        if(state.notice?.includes('No spatial embedding')) throw new Error(JSON.stringify(state));
        await pause(50);
      }
      if(!state?.map || state.busy==='true' || !state.summary.startsWith(`${rooms} rooms connected`)) throw new Error(JSON.stringify(state));
      const result={seed,rooms,pageLoadGenerationValidationRenderMs:performance.now()-started,...state};
      measurements.push(result);
      console.log(JSON.stringify(result));
      if(events.some(e=>e.method==='Runtime.exceptionThrown')) throw new Error('Browser runtime error');
      if(seed==='function-6') {
        const label=await evaluate(`document.querySelector('#preset option[value=wings]').textContent`);
        if(!label.includes('Central hall')) throw new Error('Stale function-6 preset label');
      }
    }
    const benchmarkDirectory=resolve('docs/algorithm',process.env.BENCH_DIRECTORY??'search-performance');
    await mkdir(benchmarkDirectory,{recursive:true});
    await writeFile(resolve(benchmarkDirectory,'browser.json'),JSON.stringify(measurements,null,2));
  } else if (!process.env.CAPTURE_ONLY) {
    await command("Emulation.setDeviceMetricsOverride", {
      width: 1600,
      height: 1050,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await navigate(process.env.REVIEW_URL ?? "http://127.0.0.1:5173/");
    for (let i = 0; i < 1200; i++) {
      if (await evaluate('Boolean(document.querySelector("#map-surface svg"))'))
        break;
      await pause(50);
    }
    const checks = await evaluate(
      `({title:document.title,svgCount:document.querySelectorAll('svg').length,selects:[...document.querySelectorAll('select')].map(e=>({id:e.id,value:e.value,options:[...e.options].map(o=>o.value)})),checkboxes:[...document.querySelectorAll('input[type=checkbox]')].map(e=>({id:e.id,checked:e.checked})),errors:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent)})`,
    );
    const interactions = [];
    const waitIdle = async () => {
      for (let i = 0; i < 2400; i++) {
        if (
          await evaluate(
            `document.querySelector('#map-surface').getAttribute('aria-busy')!=='true'`,
          )
        )
          return;
        await pause(50);
      }
      throw new Error("Generation did not settle");
    };
    const change = async (id, value) => {
      await evaluate(
        `(()=>{const e=document.getElementById(${JSON.stringify(id)});${typeof value === "boolean" ? "e.checked" : "e.value"}=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
      );
      await pause(20);
      await waitIdle();
      return evaluate(`document.querySelector('#map-summary').textContent`);
    };
    await waitIdle();
    if(!process.env.IMPORT_ONLY){
      const review=await evaluate(`({hidden:document.querySelector('#layout-review').hidden,text:document.querySelector('#layout-quality').textContent})`);
      if(review.hidden || !review.text.includes('planned return links') || !review.text.includes('Regional organization'))throw new Error(JSON.stringify(review));
      interactions.push({check:'layout quality diagnostics are visible and describe estimates',...review});
    }
    if(!process.env.IMPORT_ONLY) {
    for (const preset of ["branches", "connections", "wings", "program"]) {
      const summary = await change("preset", preset);
      if (!summary.includes("rooms connected"))
        throw new Error(preset + ": " + summary);
      interactions.push({
        check: "preset " + preset,
        summary,
        details: await evaluate(
          'document.querySelector("#map-details").textContent',
        ),
      });
    }
    await change('preset','branches');
    const roomContours = await evaluate(`[...document.querySelectorAll('[data-room]')].map(e=>e.getAttribute('d'))`);
    if(await evaluate(`document.querySelector('#curves').disabled`)) throw new Error('Curve control is disabled');
    await change("curves", false);
    const straightDetails = await evaluate('document.querySelector("#map-details").textContent');
    if (!straightDetails.includes("0 quarter-circle connections")) throw new Error(straightDetails);
    if(JSON.stringify(roomContours)!==JSON.stringify(await evaluate(`[...document.querySelectorAll('[data-room]')].map(e=>e.getAttribute('d'))`))) throw new Error('Curve toggle moved rooms');
    interactions.push({check:'quarter-circle toggle preserves room contours',details:straightDetails});
    await change("curves", true);
    const curvedDetails=await evaluate('document.querySelector("#map-details").textContent');
    if(!curvedDetails.includes('1 quarter-circle connections')) throw new Error(curvedDetails);
    await change('preset','wings');
    const diagonalContours=await evaluate(`[...document.querySelectorAll('[data-room]')].map(e=>e.getAttribute('d'))`);
    const diagonalDetails=await evaluate(`document.querySelector('#map-details').textContent`);
    if(diagonalDetails.includes('0 diagonal shortcuts'))throw new Error('Expected function-6 diagonal shortcut');
    await change('diagonals',false);
    const noDiagonals=await evaluate(`document.querySelector('#map-details').textContent`);
    if(!noDiagonals.includes('0 diagonal shortcuts') || JSON.stringify(diagonalContours)!==JSON.stringify(await evaluate(`[...document.querySelectorAll('[data-room]')].map(e=>e.getAttribute('d'))`)))throw new Error('Diagonal toggle moved rooms or retained diagonal shortcuts');
    await change('diagonals',true);
    interactions.push({check:'45-degree shortcut toggle preserves room contours',enabled:diagonalDetails,disabled:noDiagonals});
    if(await evaluate(`document.querySelector('#layout').value!=='program' || [...document.querySelector('#preset').options].some(e=>['mixed','gallery','arcade','sanctuary','pilgrimage'].includes(e.value))`)) throw new Error('Legacy generation remains in the main controls');
    for(const seed of ['431373316','1094090848']) {
    await change('seed',seed);
    await evaluate(`document.querySelector('#seed-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))`);
    await pause(20); await waitIdle();
    const reportedSeed = await evaluate(`({seed:document.querySelector('#seed').value,layout:document.querySelector('#layout').value,summary:document.querySelector('#map-summary').textContent})`);
    if(reportedSeed.seed!==seed || reportedSeed.layout!=='program' || !reportedSeed.summary.includes('rooms connected')) throw new Error(JSON.stringify(reportedSeed));
    interactions.push({check:'user-reported seed runs current algorithm',...reportedSeed});
    }
    await evaluate(`document.querySelector('#randomize').click()`); await pause(20); await waitIdle();
    if(await evaluate(`document.querySelector('#layout').value!=='program'`))throw new Error('Random seed switched algorithms');
    const randomResult=await evaluate(`({seed:document.querySelector('#seed').value,notice:document.querySelector('#notice').textContent,summary:document.querySelector('#map-summary').textContent})`);
    if(!randomResult.summary.includes('rooms connected') || randomResult.notice.includes('No spatial embedding') || randomResult.seed==='1094090848')throw new Error(JSON.stringify(randomResult));
    interactions.push({check:'random seed stays in current algorithm',...randomResult});
    await change("preset", "program");
    const stagePaths = [];
    for (let stage = 0; stage < 5; stage++)
      stagePaths.push(
        await evaluate(
          `(()=>{document.querySelector('[data-stage="${stage}"]').click();return document.querySelector('#floor-clip path').getAttribute('d')})()`,
        ),
      );
    if (new Set(stagePaths).size < 3)
      throw new Error("Pipeline stages did not change floor geometry");
    interactions.push({
      check: "pipeline geometry stages",
      distinctFloorContours: new Set(stagePaths).size,
    });
    await change("grid", false);
    if (
      await evaluate(
        `!!document.querySelector('path[fill="url(#floor-grid)"]')`,
      )
    )
      throw new Error("Grid stayed visible");
    await change("grid", true);
    await change("smallGrid", true);
    if (
      (await evaluate(
        'document.querySelector("#floor-grid").getAttribute("width")',
      )) !== ".5" &&
      (await evaluate(
        'document.querySelector("#floor-grid").getAttribute("width")',
      )) !== "0.5"
    )
      throw new Error("Half-grid failed");
    await change("smallGrid", false);
    await change("route", true);
    if (!(await evaluate('!!document.querySelector("[data-layer=route]")')))
      throw new Error("Route overlay missing");
    interactions.push({
      check: "grid visibility, half-grid and route overlay",
      passed: true,
    });
    }
    const mapText = await readFile(
      resolve("docs/algorithm/program-2306.json"),
      "utf8",
    );
    await evaluate(
      `(()=>{const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify(mapText)}],'review.json',{type:'application/json'}));const input=document.querySelector('#map-file');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
    let imported = "";
    for (let i = 0; i < 100; i++) {
      const state=await evaluate(`({summary:document.querySelector('#map-summary').textContent,seed:document.querySelector('#seed').value,notice:document.querySelector('#notice').textContent})`);
      imported=state.summary;
      if (imported.startsWith("20 rooms connected") && state.seed==='2306' && state.notice.includes('Complete map restored')) break;
      await pause(50);
    }
    const importState=await evaluate(`({seed:document.querySelector('#seed').value,notice:document.querySelector('#notice').textContent})`);
    if (!imported.startsWith("20 rooms connected") || importState.seed!=='2306' || !importState.notice.includes('Complete map restored'))
      throw new Error("JSON import failed: " + imported+' '+JSON.stringify(importState));
    interactions.push({
      check: "JSON import including tile geometry",
      summary: imported,
      ...importState,
    });
    if(!process.env.IMPORT_ONLY) {
    await change("preset", "program");
    await change("showComponents", true);
    const componentCount = await evaluate(
      `document.querySelectorAll('[data-component]').length`,
    );
    if (!componentCount) throw new Error("No rectangle assemblies rendered");
    await change("showProgram", false);
    if (
      await evaluate(`document.querySelectorAll('[data-purpose-label]').length`)
    )
      throw new Error("Role overlay remained visible");
    await change("showProgram", true);
    interactions.push({
      check: "spatial roles and rectangle construction overlays",
      componentCount,
    });
    await evaluate(
      "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))",
    );
    const beforeFailure=await evaluate(`document.querySelector('#map-surface').innerHTML`);
  await evaluate(`(()=>{const n=document.querySelector('#rooms');n.max='48';n.value='48';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#seed').value='program-check-1';document.querySelector('#seed-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()`);
  const responsive=await evaluate(`new Promise(r=>requestAnimationFrame(()=>r(document.querySelector('#map-surface').getAttribute('aria-busy')==='true')))`);
  if(!responsive)throw new Error('Expected a responsive frame during generation');
  await waitIdle();
  const failureNotice=await evaluate(`document.querySelector('#notice').textContent`);
  if(!failureNotice.includes('No spatial embedding'))throw new Error('Expected bounded search failure: '+failureNotice);
  if(await evaluate(`document.querySelector('#map-surface').innerHTML`)!==beforeFailure)throw new Error('Failure replaced the previous map');
  interactions.push({check:'worker remains responsive; bounded failure preserves previous map',responsive,message:failureNotice});
    }
  const errors = events.filter((e) => e.method === "Runtime.exceptionThrown");
    if (errors.length) throw new Error(JSON.stringify(errors));
    const shot = await command("Page.captureScreenshot", { format: "png" });
    await writeFile(
      resolve("docs/algorithm/interface.png"),
      Buffer.from(shot.data, "base64"),
    );
    await writeFile(
      resolve(process.env.IMPORT_ONLY?"docs/algorithm/import-checks.json":"docs/algorithm/browser-checks.json"),
      JSON.stringify(
        { ...checks, interactions, runtimeErrors: errors },
        null,
        2,
      ),
    );
    console.log(JSON.stringify({ interactions, runtimeErrors: errors }));
  }
} finally {
  if (socket?.readyState === 1) socket.close();
  chrome.kill();
}
