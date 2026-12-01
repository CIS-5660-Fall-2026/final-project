import "./style.css";
import type { DrawingSettings, Dungeon, Parameters } from "./types.ts";
import { DEFAULT_DRAWING, DEFAULT_PARAMETERS } from "./types.ts";
import { normalizeParameters } from "./generator.ts";
import { validateDungeon } from "./validation.ts";
import {
  bestRotation,
  escapeXml,
  PALETTES,
  renderDungeon,
} from "./renderer.ts";
import { normalizeDrawing, readSettings, writeSettings } from "./settings.ts";
import { exportJSON, exportMarkdown, exportVOX, importJSON } from "./export.ts";
import { SHAPE_LABELS } from "./shapes.ts";
import { random } from "./random.ts";
import { roomCells } from "./grid.ts";

const initial = readSettings(location.search);
let parameters = normalizeParameters({ ...initial.parameters, layout: "program" }),
  drawing = initial.drawing,
  dungeon: Dungeon;
let selected: number | undefined,
  zoom = 1,
  viewCenter = { x: 600, y: 450 },
  generationMs = 0,
  edited = false,
  animation: ReturnType<typeof setInterval> | undefined;
const presets: Record<string, Parameters> = {
  program: { ...DEFAULT_PARAMETERS, seed: "1473", layout: "program" },
  branches: { ...DEFAULT_PARAMETERS, seed: "5660", layout: "program" },
  connections: { ...DEFAULT_PARAMETERS, seed: "2306", layout: "program" },
  wings: { ...DEFAULT_PARAMETERS, seed: "function-6", layout: "program" },
};
const options = (values: Record<string, string>) =>
  Object.entries(values)
    .map(([value, label]) => `<option value="${value}">${label}</option>`)
    .join("");
const select = (id: string, label: string, values: Record<string, string>) =>
  `<div class="field"><label for="${id}">${label}</label><select id="${id}">${options(values)}</select></div>`;
const range = (id: string, label: string, min = 0, max = 100, step = 5) =>
  `<label class="field range-label" for="${id}"><span>${label}</span><output id="${id}-value"></output></label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}"/>`;
const check = (id: string, label: string) =>
  `<label class="check"><input id="${id}" type="checkbox"/>${label}</label>`;
document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
<header class="masthead"><a class="brand" href="${location.pathname}"><span class="brand-mark">◈</span><span>2D Dungeon Generator<small>PROCEDURAL ROGUELIKE MAPS</small></span></a><div class="header-actions"><button id="load-map" class="quiet">Import map</button><button id="save-map" class="quiet">Save locally</button><button id="restore-map" class="quiet">Restore saved</button><a href="https://watabou.github.io/one-page-dungeon/" target="_blank" rel="noreferrer">Reference ↗</a></div></header>
<main class="workspace"><aside class="sidebar">
<div class="sidebar-heading"><span class="eyebrow">MAKE A PLACE WORTH EXPLORING</span><h1>Plan routes. Grow rooms.</h1><p>Generate galleries, chambers, curved passages and exploration loops.</p></div>
${select("preset", "Example seeds", { "": "Custom seed", program: "1473 · Hall and branches", branches: "5660 · Shared circulation", connections: "2306 · Connected groups", wings: "function-6 · Central hall" })}
<form id="seed-form"><label class="field" for="seed"><span>Seed</span></label><div class="seed-row"><input id="seed" maxlength="120" spellcheck="false" aria-label="Map seed"/><button id="randomize" type="button" title="Random seed" aria-label="Random seed">⤨</button><button class="primary" type="submit">Generate</button></div></form>
<nav class="control-tabs" aria-label="Generator controls"><button data-tab="layout" aria-selected="true">Layout</button><button data-tab="contents" aria-selected="false">Contents</button><button data-tab="drawing" aria-selected="false">Drawing</button></nav>
<section data-panel="layout">
<input id="layout" type="hidden" value="program"/>
<p class="hint" id="layout-help"></p>
${select("shapes", "Room geometry", { mixed: "Mixed architectural forms", rectangular: "Rectangular chambers", round: "Rotundas and apses", polygonal: "Hexagons and octagons" })}
${check("curves", "Curved shortcuts (¼ / ½ circle)")}${check("diagonals", "45° shortcuts")}${range("rooms", "Rooms", 4, 24, 1)}${range("compactness", "Compactness")}${range("loops", "Shortcut connections")}
<div hidden>${range("variety", "Shape & scale variety")}${range("symmetry", "Paired growth")}${range("winding", "Lateral offsets")}</div>
<p class="hint">Shortcuts use compatible doorway faces and clear space. A new connection must shorten an existing route; room positions stay fixed when these options change.</p>
</section><section data-panel="contents" hidden>
<div hidden>${select("theme", "Architectural theme", { temple: "Temple & sanctuary", crypt: "Tombs & catacombs", fortress: "Fortress & garrison", ruins: "Abandoned ruins" })}</div>
${range("props", "Furnishing density")}${range("water", "Water level")}<div hidden>${range("secrets", "Secret chambers")}</div>${range("danger", "Trap frequency")}
${check("colonnades", "Architectural columns")}<div hidden>${check("levels", "Stairs & elevation markers")}${check("backdoor", "Secondary entrance")}</div>
<div class="field"><label for="map-name">Map name</label><input id="map-name" maxlength="140"/></div><div class="field"><label for="map-story">Map description</label><textarea id="map-story" rows="4" maxlength="2000"></textarea></div><button id="apply-story" class="secondary full">Apply title & description</button>
</section><section data-panel="drawing" hidden>
${select("style", "Style preset", { parchment: "Parchment & ink", graphite: "Graphite survey", blueprint: "Blueprint", ancient: "Ancient manuscript", minimal: "Clean linework" })}
${select("shading", "Wall shading", { hatching: "Dyson-inspired hatching", stone: "Stonework", bricks: "Brickwork", dots: "Stippled dots", none: "None" })}${range("hatch", "Shading density")}${range("lineWidth", "Wall weight", 40, 250, 10)}
${select("gridMode", "Floor grid", { dotted: "Dotted", solid: "Solid", dashed: "Dashed", broken: "Broken flagstones" })}${check("showProgram", "Spatial roles & colors")}${check("showComponents", "Rectangular construction modules")}${check("grid", "Show floor grid")}${check("smallGrid", "Half-size floor tiles")}
${select("notes", "Annotations", { symbols: "Noted rooms only", numbers: "Number every room", floating: "Floating notes", tailed: "Notes with leader lines", legend: "Bottom legend", off: "No labels" })}${select("font", "Typography", { serif: "Book serif", sans: "Clean sans serif", mono: "Survey monospace" })}${range("fontSize", "Note text size", 11, 22, 1)}
<div class="color-fields"><label>Ink<input id="inkColor" type="color"/></label><label>Paper<input id="paperColor" type="color"/></label><label>Floor<input id="floorColor" type="color"/></label><label>Water<input id="waterColor" type="color"/></label></div>
${check("showProps", "Show furnishings")}${check("showWater", "Show water")}${check("showSecrets", "Reveal secret rooms")}${check("showTitle", "Title & description")}${check("showExits", "Entrance & exit stairs")}${check("shadows", "Interior wall shadows")}${check("monochrome", "Monochrome")}
<div class="button-pair"><button id="save-style" class="secondary">Save style</button><button id="load-style" class="secondary">Load style</button></div>
</section>
<section id="room-editor" class="room-editor" hidden><div class="editor-heading"><h2 id="room-heading"></h2><button id="close-room" aria-label="Close room details">×</button></div><p id="room-info" class="hint"></p><label class="field" for="room-role">Room name<input id="room-role" maxlength="100"/></label><label class="field" for="room-note">Room note<textarea id="room-note" maxlength="1500" rows="4"></textarea></label>${check("note-visible", "Include in map annotations")}<div class="button-pair"><button id="apply-note" class="primary">Save note</button><button id="delete-note" class="secondary">Delete note</button></div></section>
<button id="reset" class="text-button">Reset generation parameters</button><p class="sidebar-foot">Independent implementation · Inspired by Watabou<br/>Seeded spatial rules, shared circulation, verified geometry.</p>
</aside><section class="studio" aria-label="Generated dungeon">
<div class="studio-toolbar"><div class="view-switch" role="group" aria-label="Map view"><button data-view="ink">Illustrated map</button><button data-view="geometry">Floor geometry</button><button data-view="graph">Room graph</button></div><div class="toolbar-right">${check("route", "Trace route")}<button id="fullscreen" class="quiet" title="Toggle full-screen canvas">Expand</button></div></div>
<div class="map-tools"><span id="map-details"></span><div class="zoom-controls"><button id="rotate-left" aria-label="Rotate left">↶</button><button id="rotate-right" aria-label="Rotate right">↷</button><button id="auto-rotate">Best fit</button><button id="zoom-out" aria-label="Zoom out">−</button><output id="zoom-value">100%</output><button id="zoom-in" aria-label="Zoom in">+</button><button id="zoom-fit">Fit</button></div></div>
<div class="map-surface" id="map-surface" tabindex="0" aria-label="Dungeon map. Select a room to inspect it. Drag to pan when zoomed. Drag note boxes to rearrange them."></div>
<div class="pipeline"><span class="eyebrow">GENERATION STAGES</span><div class="stage-buttons"><button data-stage="0">Rooms</button><button data-stage="1">Tree</button><button data-stage="2">Shortcuts</button><button data-stage="3">Contents</button><button data-stage="4">Ink</button></div><button id="animate" class="quiet">Animate</button></div>
<div class="map-caption"><span id="map-summary" role="status"></span><span id="timing"></span></div>
<details id="layout-review" class="hint"><summary>Layout review</summary><p id="layout-quality"></p></details>
<div class="export-bar"><span class="hint">Click a room to inspect its role, shape and contents.</span><div class="export-actions"><select id="png-scale" aria-label="PNG resolution"><option value="1">1200 px</option><option value="2" selected>2400 px</option><option value="4">4800 px</option></select><button id="export-png" class="primary">PNG</button><button id="export-svg" class="secondary">SVG</button><button id="export-json" class="secondary">JSON</button><button id="export-md" class="secondary">Markdown</button><button id="export-vox" class="secondary">VOX</button><button id="copy-link" class="secondary">Copy recipe</button></div></div>
<div class="annotation-actions"><button id="rearrange-notes" class="text-button">Rearrange notes</button><button id="reroll-notes" class="text-button">Vary note details</button><span id="notice" role="status" aria-live="polite"></span></div>
</section></main><input id="map-file" type="file" accept="application/json,.json" hidden/><input id="style-file" type="file" accept="application/json,.json" hidden/>`;
const el = (id: string) => document.getElementById(id)!,
  input = (id: string) => el(id) as HTMLInputElement;
const numericParams = [
  "rooms",
  "variety",
  "symmetry",
  "compactness",
  "winding",
  "loops",
  "props",
  "water",
  "secrets",
  "danger",
] as const;
const selectParams = ["layout", "shapes", "theme"] as const,
  booleanParams = [
    "colonnades",
    "levels",
    "backdoor",
    "curves",
    "diagonals",
  ] as const;
const selectDrawing = [
    "style",
    "shading",
    "gridMode",
    "notes",
    "font",
  ] as const,
  booleanDrawing = [
    "showProgram",
    "showComponents",
    "grid",
    "smallGrid",
    "showProps",
    "showWater",
    "showSecrets",
    "showTitle",
    "showExits",
    "shadows",
    "monochrome",
    "route",
  ] as const;
const layoutHelp = {
  program:
    "Room uses and required adjacencies guide module assembly, placement search and public return routes.",
  mixed: "Shared galleries, rounded bypasses, a hall hub and an oblique wing.",
  gallery: "Rooms grow on both sides of galleries with aligned doorway bays.",
  arcade: "A true semicircular bypass with radially aligned chamber entrances.",
  axial:
    "A main spine with mirrored side chambers and larger ceremonial halls.",
  radial: "A central rotunda branches into outward-growing wings.",
  clusters: "Groups of chambers grow locally, linked by longer connectors.",
  organic: "Branching growth balances central infill and outward expansion.",
  string:
    "Each new room extends the last. Sparse optional shortcuts preserve the sequence.",
};
function syncControls() {
  input("preset").value =
    Object.entries(presets).find(
      ([, p]) =>
        JSON.stringify(normalizeParameters(p)) === JSON.stringify(parameters),
    )?.[0] ?? "";
  input("seed").value = parameters.seed;
  for (const name of numericParams) {
    const v = parameters[name] ?? 0;
    input(name).value = String(name === "rooms" ? v : Math.round(v * 100));
    el(name + "-value").textContent =
      input(name).value + (name === "rooms" ? "" : "%");
  }
  for (const name of selectParams) input(name).value = String(parameters[name]);
  for (const name of booleanParams)
    input(name).checked = parameters[name] === true;
  for (const name of selectDrawing) input(name).value = String(drawing[name]);
  for (const name of booleanDrawing)
    input(name).checked = drawing[name] === true;
  for (const name of ["hatch", "lineWidth", "fontSize"] as const) {
    input(name).value = String(
      (drawing[name] ?? 1) * (name === "fontSize" ? 1 : 100),
    );
    el(name + "-value").textContent =
      input(name).value + (name === "fontSize" ? " px" : "%");
  }
  const colors = PALETTES[drawing.style ?? "parchment"];
  for (const name of ["ink", "paper", "floor", "water"] as const)
    input(name + "Color").value = drawing[`${name}Color`] ?? colors[name];
  el("layout-help").textContent = layoutHelp[parameters.layout ?? "axial"];
  const shapeLabels =
    parameters.layout === "program"
      ? {
          mixed: "Rectangles + round / hex / octagonal hall",
          rectangular: "Rectangular assemblies only",
          round: "Eligible circular hall",
          polygonal: "Eligible regular octagonal hall",
        }
      : {
          mixed: "Mixed architectural forms",
          rectangular: "Rectangular chambers",
          round: "Rotundas and apses",
          polygonal: "Hexagons and octagons",
        };
  for (const option of (el("shapes") as HTMLSelectElement).options)
    option.text = shapeLabels[option.value as keyof typeof shapeLabels];
  for (const name of [
    "diagonals",
    "variety",
    "symmetry",
    "winding",
    "theme",
    "secrets",
    "levels",
    "backdoor",
  ]) {
    input(name).disabled = parameters.layout === "program";
    input(name).title =
      parameters.layout === "program"
        ? "Available in the earlier layout engines. The spatial program controls these choices through adjacency."
        : "";
  }
  document
    .querySelectorAll<HTMLButtonElement>("[data-view]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.view === drawing.view)),
    );
  document
    .querySelectorAll<HTMLButtonElement>("[data-stage]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(Number(b.dataset.stage) === drawing.stage),
      ),
    );
  const stageNames = dungeon.program
    ? ["Public spaces", "Room modules", "Doorways", "Contents", "Final"]
    : dungeon.planner
      ? ["Circulation", "Room frontages", "Doorways", "Contents", "Final"]
      : ["Rooms", "Tree", "Shortcuts", "Contents", "Final"];
  document.querySelectorAll<HTMLButtonElement>("[data-stage]").forEach((b) => {
    b.textContent = stageNames[Number(b.dataset.stage)];
  });
  input("map-name").value = dungeon.title;
  input("map-story").value = dungeon.story;
}
function address() {
  history.replaceState(
    null,
    "",
    location.pathname + "?" + writeSettings(parameters, drawing),
  );
}
function paint(sync = true) {
  if (!dungeon) return;
  const seedDraft = input("seed").value,
    start = performance.now();
  el("map-surface").innerHTML = renderDungeon(dungeon, {
    ...drawing,
    selectedRoom: selected,
  });
  const checks = validateDungeon(dungeon),
    ms = performance.now() - start;
  const secrets = dungeon.rooms.filter((r) => r.secret).length;
  el("map-summary").textContent = checks.valid
    ? `${dungeon.planner?.chamberCount ?? dungeon.rooms.length} rooms connected · ${checks.loops} shortcut${checks.loops === 1 ? "" : "s"} · ${dungeon.props.length} furnishings · ${secrets} secret room${secrets === 1 ? "" : "s"}`
    : "Validation: " + checks.errors.join("; ");
  el("map-summary").classList.toggle("error", !checks.valid);
  const bends = (cells: { x: number; y: number }[]) =>
    cells.reduce(
      (n, p, i) =>
        n +
        (i > 1 &&
        (p.x - cells[i - 1].x !== cells[i - 1].x - cells[i - 2].x ||
          p.y - cells[i - 1].y !== cells[i - 1].y - cells[i - 2].y)
          ? 1
          : 0),
      0,
    );
  el("map-details").textContent = dungeon.program
    ? `${dungeon.program.evaluation.passages ?? 0} passages · ${dungeon.connections.filter(e=>e.curves && e.routeFamily!=='semicircle').length} quarter-circle connections · ${dungeon.connections.filter(e=>e.routeFamily==='semicircle').length} semicircle connections · ${dungeon.planner?.diagonalCount ?? 0} diagonal shortcuts · ${dungeon.program.evaluation.composites} composite rooms${dungeon.program.composition ? ` · Map proportion ${dungeon.program.composition.aspectRatio.toFixed(2)}:1` : ''}`
    : dungeon.planner
      ? `${dungeon.planner.arcCount} curved passages · ${dungeon.planner.diagonalCount} oblique galleries · ${dungeon.planner.motifs.length} spatial rules`
      : `${new Set(dungeon.rooms.map((r) => r.shape)).size} room forms · ${dungeon.connections.filter((e) => bends(e.cells) > 1).length} multi-bend passages · ${dungeon.route.length - 1} route steps`;
  el("timing").textContent =
    `${Math.round(generationMs)} ms generation · ${Math.round(ms)} ms drawing/checks`;
  const quality=dungeon.program?.quality;
  el('layout-review').hidden=!quality;
  if(quality)el('layout-quality').textContent=
    `${dungeon.connections.filter(e=>e.returnIntent!==undefined).length} planned return links; `+
    `${Math.round(quality.cycleCoverage*100)}% of public spaces lie on a cycle. `+
    `Longest side excursion ≈ ${quality.maxBranchTravel.toFixed(1)} tiles; `+
    `largest empty block ≈ ${Math.round(quality.largestEmptyFraction*100)}% of map bounds. `+
    `Regional organization: ${[...new Set(dungeon.program!.regions?.map(r=>r.mode)??[])].join(', ')}. `+
    `These are layout heuristics; side-excursion length is estimated from the room graph.`;
  document.title = dungeon.title + " — 2D Dungeon Generator";
  address();
  if (sync) {
    syncControls();
    input("seed").value = seedDraft;
  }
  applyZoom();
}
let generationWorker: Worker | undefined;
let finishGeneration: (() => void) | undefined;
let pendingGeneration: Promise<void> | undefined;
function regenerate(): Promise<void> {
  parameters = normalizeParameters({ ...parameters, layout: "program" });
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  stopAnimation();
  generationWorker?.terminate();
  finishGeneration?.();
  selected = undefined;
  el("room-editor").hidden = true;
  const worker = new Worker(
    new URL("./generation-worker.ts", import.meta.url),
    { type: "module" },
  );
  generationWorker = worker;
  notice("Generating spatial alternatives and checking room frontages…");
  el("map-surface").setAttribute("aria-busy", "true");
  pendingGeneration = new Promise<void>((resolve) => {
    finishGeneration = resolve;
    const finish = () => {
      worker.terminate();
      if (generationWorker === worker) {
        generationWorker = undefined;
        finishGeneration = undefined;
        el("map-surface").setAttribute("aria-busy", "false");
      }
      resolve();
    };
    const fail = (message: string) => {
      if (dungeon) {
        parameters = normalizeParameters({ ...dungeon.parameters, layout: "program" });
        syncControls();
      }
      notice(message);
      finish();
    };
    worker.onerror = (event) => fail(event.message);
    worker.onmessage = (event) => {
      if (generationWorker !== worker) return;
      if (event.data.error) {
        fail(event.data.error);
        return;
      }
      dungeon = event.data.dungeon;
      generationMs = event.data.ms;
      parameters = normalizeParameters({ ...dungeon.parameters, layout: "program" });
      edited = false;
      zoom = 1;
      viewCenter = { x: 600, y: 450 };
      drawing.stage = 4;
      input("seed").value = parameters.seed;
      paint();
      notice(dungeon.warnings.join(" "));
      finish();
    };
    worker.postMessage(parameters);
  });
  return pendingGeneration;
}
function notice(message: string) {
  el("notice").textContent = message;
}
let timer: ReturnType<typeof setTimeout> | undefined;
function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    regenerate();
  }, 180);
}
async function flush() {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
    await regenerate();
  } else await pendingGeneration;
}

el("seed-form").addEventListener("submit", (e) => {
  e.preventDefault();
  parameters.seed = input("seed").value;
  regenerate();
});
el("randomize").addEventListener("click", async () => {
  parameters.seed = String(crypto.getRandomValues(new Uint32Array(1))[0]);
  regenerate();
});
for (const name of numericParams)
  input(name).addEventListener("input", () => {
    parameters = {
      ...parameters,
      [name]: Number(input(name).value) / (name === "rooms" ? 1 : 100),
    };
    el(name + "-value").textContent =
      input(name).value + (name === "rooms" ? "" : "%");
    schedule();
  });
for (const name of selectParams)
  input(name).addEventListener("change", async () => {
    parameters = { ...parameters, [name]: input(name).value };
    regenerate();
  });
for (const name of booleanParams)
  input(name).addEventListener("change", async () => {
    parameters = { ...parameters, [name]: input(name).checked };
    regenerate();
  });
for (const name of selectDrawing)
  input(name).addEventListener("change", async () => {
    const value = input(name).value;
    await flush();
    drawing = { ...drawing, [name]: value };
    if (name === "style") {
      delete drawing.inkColor;
      delete drawing.paperColor;
      delete drawing.floorColor;
      delete drawing.waterColor;
    }
    paint();
  });
for (const name of booleanDrawing)
  input(name).addEventListener("change", async () => {
    const checked = input(name).checked;
    await flush();
    drawing = { ...drawing, [name]: checked };
    paint();
  });
for (const name of ["hatch", "lineWidth", "fontSize"] as const)
  input(name).addEventListener("input", () => {
    drawing[name] = Number(input(name).value) / (name === "fontSize" ? 1 : 100);
    paint();
  });
for (const name of [
  "inkColor",
  "paperColor",
  "floorColor",
  "waterColor",
] as const)
  input(name).addEventListener("input", () => {
    drawing[name] = input(name).value;
    paint();
  });
input("preset").addEventListener("change", async () => {
  const p = presets[input("preset").value];
  if (p) {
    parameters = { ...p };
    drawing = { ...DEFAULT_DRAWING };
    regenerate();
  }
});
el("reset").addEventListener("click", async () => {
  parameters = { ...DEFAULT_PARAMETERS, seed: parameters.seed };
  drawing = { ...DEFAULT_DRAWING };
  regenerate();
});
document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) =>
  b.addEventListener("click", async () => {
    document
      .querySelectorAll<HTMLButtonElement>("[data-tab]")
      .forEach((tab) => tab.setAttribute("aria-selected", String(tab === b)));
    document
      .querySelectorAll<HTMLElement>("[data-panel]")
      .forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
  }),
);
document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((b) =>
  b.addEventListener("click", async () => {
    await flush();
    drawing.view = b.dataset.view as DrawingSettings["view"];
    paint();
  }),
);
function stopAnimation() {
  if (animation) clearInterval(animation);
  animation = undefined;
  el("animate").textContent = "Animate";
}
document.querySelectorAll<HTMLButtonElement>("[data-stage]").forEach((b) =>
  b.addEventListener("click", async () => {
    stopAnimation();
    drawing.stage = Number(b.dataset.stage);
    paint();
  }),
);
el("animate").addEventListener("click", async () => {
  if (animation) {
    stopAnimation();
    return;
  }
  drawing.stage = 0;
  paint();
  el("animate").textContent = "Pause";
  animation = setInterval(() => {
    drawing.stage = (drawing.stage ?? 0) + 1;
    paint();
    if (drawing.stage >= 4) stopAnimation();
  }, 1100);
});
function selectRoom(id: number) {
  selected = id;
  const r = dungeon.rooms[id],
    note = dungeon.notes.find((n) => n.room === id);
  el("room-editor").hidden = false;
  el("room-heading").textContent =
    r.spaceType === "circulation"
      ? "Shared passage"
      : `Room ${r.label ?? id + 1}`;
  el("room-info").textContent =
    `${r.spaceType === "circulation" ? r.motif : SHAPE_LABELS[r.shape ?? "rectangle"]} · ${roomCells(r).length} navigation samples · ${dungeon.connections.filter((e) => e.from === id || e.to === id).length} connections${r.secret ? " · Secret" : ""}`;
  input("room-role").value = r.role ?? "";
  input("room-note").value = note?.text ?? "";
  input("note-visible").checked = note?.visible ?? false;
  paint(false);
  el("room-editor").scrollIntoView({ block: "nearest", behavior: "smooth" });
}
el("close-room").addEventListener("click", async () => {
  selected = undefined;
  el("room-editor").hidden = true;
  paint();
});
el("apply-note").addEventListener("click", async () => {
  if (selected === undefined) return;
  dungeon.rooms[selected].role = input("room-role").value;
  let note = dungeon.notes.find((n) => n.room === selected);
  if (!note) {
    note = { room: selected, text: "", visible: true };
    dungeon.notes.push(note);
  }
  note.text = input("room-note").value;
  note.visible = input("note-visible").checked;
  edited = true;
  paint();
  notice("Room annotation saved. Export JSON to preserve edits.");
});
el("delete-note").addEventListener("click", async () => {
  if (selected === undefined) return;
  const n = dungeon.notes.find((n) => n.room === selected);
  if (n) {
    n.text = "";
    n.visible = false;
  }
  input("room-note").value = "";
  input("note-visible").checked = false;
  edited = true;
  paint();
});
el("apply-story").addEventListener("click", async () => {
  dungeon.title = input("map-name").value.trim() || "Untitled dungeon";
  dungeon.story = input("map-story").value;
  edited = true;
  paint();
});
el("rearrange-notes").addEventListener("click", async () => {
  dungeon.notes.forEach((n) => delete n.position);
  edited = true;
  paint();
});
let noteVariation = 0;
el("reroll-notes").addEventListener("click", async () => {
  const rng = random(parameters.seed + ":note-variation:" + ++noteVariation),
    details = [
      "A draft passes through the stonework.",
      "Old marks have been scratched into the walls.",
      "The air smells faintly of rain.",
      "A faded inscription survives above the doorway.",
      "Footsteps echo unusually far here.",
      "Dust preserves the tracks of a recent visitor.",
    ];
  for (const n of dungeon.notes)
    n.text =
      n.text.split("\n\n")[0] +
      "\n\n" +
      details[Math.floor(rng() * details.length)];
  edited = true;
  paint();
});
function download(data: BlobPart, type: string, extension: string) {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download =
    "dungeon-" +
    parameters.seed.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) +
    "." +
    extension;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice(extension.toUpperCase() + " exported.");
}
el("export-svg").addEventListener("click", async () => {
  await flush();
  download(renderDungeon(dungeon, drawing), "image/svg+xml", "svg");
});
el("export-json").addEventListener("click", async () => {
  await flush();
  download(exportJSON(dungeon, drawing), "application/json", "json");
});
el("export-md").addEventListener("click", async () => {
  await flush();
  download(
    exportMarkdown(dungeon, drawing, location.href),
    "text/markdown",
    "md",
  );
});
el("export-vox").addEventListener("click", async () => {
  await flush();
  const bytes = exportVOX(dungeon);
  download(bytes.buffer as ArrayBuffer, "application/octet-stream", "vox");
});
el("export-png").addEventListener("click", async () => {
  const button = el("export-png") as HTMLButtonElement;
  button.disabled = true;
  await flush();
  const svg = renderDungeon(dungeon, drawing),
    url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Number(input("png-scale").value),
      canvas = document.createElement("canvas");
    canvas.width = 1200 * scale;
    canvas.height = 900 * scale;
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error("PNG encoding failed");
    download(blob, "image/png", "png");
  } catch (e) {
    notice("PNG export failed: " + String(e));
  } finally {
    URL.revokeObjectURL(url);
    button.disabled = false;
  }
});
el("copy-link").addEventListener("click", async () => {
  await flush();
  try {
    await navigator.clipboard.writeText(location.href);
    notice(
      edited
        ? "Recipe copied. Save JSON to include your custom text and note positions."
        : "Generation recipe and drawing settings copied.",
    );
  } catch {
    notice("Copy the browser address to share this generation recipe.");
  }
});
function loadMap(text: string) {
  const imported = importJSON(text);
  generationWorker?.terminate();
  finishGeneration?.();
  generationWorker = undefined;
  finishGeneration = undefined;
  el("map-surface").setAttribute("aria-busy", "false");
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  stopAnimation();
  dungeon = imported.dungeon;
  parameters = normalizeParameters({ ...dungeon.parameters, layout: "program" });
  drawing = imported.drawing;
  generationMs = 0;
  zoom = 1;
  viewCenter = { x: 600, y: 450 };
  selected = undefined;
  edited = true;
  el("room-editor").hidden = true;
  input("seed").value = parameters.seed;
  paint();
}
el("load-map").addEventListener("click", () => input("map-file").click());
input("map-file").addEventListener("change", async () => {
  const file = input("map-file").files?.[0];
  if (!file) return;
  try {
    loadMap(await file.text());
    notice("Complete map restored, including edited notes.");
  } catch (e) {
    notice(String(e));
  }
  input("map-file").value = "";
});
el("save-map").addEventListener("click", async () => {
  await flush();
  try {
    localStorage.setItem(
      "dungeon-generator:saved",
      exportJSON(dungeon, drawing),
    );
    notice("Map saved in this browser.");
  } catch (e) {
    notice("Could not save locally: " + String(e));
  }
});
el("restore-map").addEventListener("click", async () => {
  try {
    const text = localStorage.getItem("dungeon-generator:saved");
    if (text) {
      loadMap(text);
      notice("Saved map restored.");
    } else notice("No saved map in this browser yet.");
  } catch (e) {
    notice(String(e));
  }
});
el("save-style").addEventListener("click", () =>
  download(
    JSON.stringify(
      { kind: "dungeon-style", drawing: normalizeDrawing(drawing) },
      null,
      2,
    ),
    "application/json",
    "style.json",
  ),
);
el("load-style").addEventListener("click", () => input("style-file").click());
input("style-file").addEventListener("change", async () => {
  try {
    const file = input("style-file").files?.[0];
    if (!file) return;
    const value = JSON.parse(await file.text());
    if (value.kind !== "dungeon-style" || !value.drawing)
      throw new Error("Choose a saved dungeon style.");
    drawing = normalizeDrawing(value.drawing);
    paint();
    notice("Drawing style loaded.");
  } catch (e) {
    notice(String(e));
  }
  input("style-file").value = "";
});
function applyZoom() {
  const w = 1200 / zoom,
    h = 900 / zoom;
  viewCenter.x = Math.max(w / 2, Math.min(1200 - w / 2, viewCenter.x));
  viewCenter.y = Math.max(h / 2, Math.min(900 - h / 2, viewCenter.y));
  el("map-surface")
    .querySelector("svg")
    ?.setAttribute(
      "viewBox",
      `${viewCenter.x - w / 2} ${viewCenter.y - h / 2} ${w} ${h}`,
    );
  el("zoom-value").textContent = Math.round(zoom * 100) + "%";
  el("map-surface").classList.toggle("zoomed", zoom > 1);
}
function changeZoom(delta: number) {
  zoom = Math.min(4, Math.max(1, zoom + delta));
  applyZoom();
}
el("zoom-in").addEventListener("click", () => changeZoom(0.5));
el("zoom-out").addEventListener("click", () => changeZoom(-0.5));
el("zoom-fit").addEventListener("click", async () => {
  zoom = 1;
  viewCenter = { x: 600, y: 450 };
  applyZoom();
});
for (const [id, delta] of [
  ["rotate-left", -15],
  ["rotate-right", 15],
] as const)
  el(id).addEventListener("click", async () => {
    drawing.rotate =
      (((drawing.autoRotate ? bestRotation(dungeon) : (drawing.rotate ?? 0)) +
        delta +
        540) %
        360) -
      180;
    drawing.autoRotate = false;
    paint();
  });
el("auto-rotate").addEventListener("click", async () => {
  const points = dungeon.floor;
  let best = Infinity,
    angle = 0;
  for (let deg = -90; deg <= 90; deg += 5) {
    const a = (deg * Math.PI) / 180,
      x = points.map((p) => p.x * Math.cos(a) - p.y * Math.sin(a)),
      y = points.map((p) => p.x * Math.sin(a) + p.y * Math.cos(a));
    const score = Math.max(
      (Math.max(...x) - Math.min(...x)) / 1085,
      (Math.max(...y) - Math.min(...y)) / 700,
    );
    if (score < best) {
      best = score;
      angle = deg;
    }
  }
  drawing.rotate = angle;
  drawing.autoRotate = true;
  paint();
});
el("fullscreen").addEventListener("click", async () => {
  document.body.classList.toggle("expanded");
  el("fullscreen").textContent = document.body.classList.contains("expanded")
    ? "Exit expanded"
    : "Expand";
});
function svgPoint(event: PointerEvent): { x: number; y: number } {
  const svg = el("map-surface").querySelector("svg")!,
    matrix = svg.getScreenCTM()!;
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(
    matrix.inverse(),
  );
}
let drag:
  | {
      x: number;
      y: number;
      center: { x: number; y: number };
      note?: number;
      pos?: { x: number; y: number };
      moved: boolean;
      room?: number;
    }
  | undefined;
el("map-surface").addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const target = event.target as Element,
    note = target.closest("[data-note]"),
    room = target.closest("[data-room]");
  const point = svgPoint(event);
  drag = {
    x: point.x,
    y: point.y,
    center: { ...viewCenter },
    moved: false,
    room: room ? Number(room.getAttribute("data-room")) : undefined,
  };
  if (note) {
    drag.note = Number(note.getAttribute("data-note"));
    const rect = note.querySelector(":scope > rect")!;
    drag.pos = {
      x: Number(rect.getAttribute("x")),
      y: Number(rect.getAttribute("y")),
    };
  }
  el("map-surface").setPointerCapture(event.pointerId);
});
el("map-surface").addEventListener("pointermove", (event) => {
  if (!drag) return;
  const q = svgPoint(event),
    dx = q.x - drag.x,
    dy = q.y - drag.y;
  if (Math.hypot(dx, dy) > 3) drag.moved = true;
  if (drag.note !== undefined) {
    const n = dungeon.notes.find((n) => n.room === drag!.note)!;
    n.position = {
      x: Math.max(0, Math.min(1020, drag.pos!.x + dx)),
      y: Math.max(120, Math.min(740, drag.pos!.y + dy)),
    };
    paint(false);
    edited = true;
  } else if (zoom > 1 && drag.moved) {
    viewCenter = { x: drag.center.x - dx, y: drag.center.y - dy };
    applyZoom();
    drag.x = q.x;
    drag.y = q.y;
    drag.center = { ...viewCenter };
  }
});
el("map-surface").addEventListener("pointerup", () => {
  if (drag && !drag.moved && drag.room !== undefined) selectRoom(drag.room);
  drag = undefined;
});
for (const event of ["pointercancel", "lostpointercapture"])
  el("map-surface").addEventListener(event, () => (drag = undefined));
el("map-surface").addEventListener("keydown", (event) => {
  if (event.key === "+" || event.key === "=") changeZoom(0.5);
  else if (event.key === "-") changeZoom(-0.5);
  else if (event.key === "0") {
    zoom = 1;
    applyZoom();
  } else if (event.key.startsWith("Arrow")) {
    viewCenter.x +=
      event.key === "ArrowRight"
        ? 35 / zoom
        : event.key === "ArrowLeft"
          ? -35 / zoom
          : 0;
    viewCenter.y +=
      event.key === "ArrowDown"
        ? 35 / zoom
        : event.key === "ArrowUp"
          ? -35 / zoom
          : 0;
    applyZoom();
  } else return;
  event.preventDefault();
});
regenerate();
