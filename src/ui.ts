const select = (id:string,label:string,values:Record<string,string>) => `<div class="field"><label for="${id}">${label}</label><select id="${id}">${Object.entries(values).map(([v,l])=>`<option value="${v}">${l}</option>`).join("")}</select></div>`;
const range = (id:string,label:string,min=0,max=100,step=5) => `<label class="field range-label" for="${id}"><span>${label}</span><output id="${id}-value"></output></label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}"/>`;
const check = (id:string,label:string) => `<label class="check"><input id="${id}" type="checkbox"/>${label}</label>`;

export function renderShell() { return `
<header class="masthead"><h1>2D Dungeon Generator</h1><span class="project-label">PROCEDURAL MAP LAB</span><button id="fullscreen" class="quiet">Expand</button></header>
<main class="workspace"><aside class="sidebar" aria-label="Generator parameters">
<h2>Generate a map</h2>
<form id="seed-form"><label class="field" for="seed">Seed</label><div class="seed-row"><input id="seed" maxlength="120" spellcheck="false" aria-label="Map seed"/><button id="randomize" type="button" title="Generate a random seed" aria-label="Random seed">⤨</button></div><button id="generate" class="primary full" type="submit">Generate map</button></form>
${range("rooms","Rooms",4,24,1)}${range("compactness","Compactness")}${range("loops","Shortcut connections")}
<p class="hint">Release a slider to regenerate.</p>
${select("shapes","Focal hall shape",{mixed:"Round / hexagonal / octagonal",rectangular:"Rectangular",round:"Circular",polygonal:"Octagonal"})}
${check("curves","Curved shortcuts")}${check("diagonals","45° shortcuts")}
<p class="hint">Shortcuts appear where the geometry allows them. Ordinary rooms use rectangular assemblies.</p>
<details class="side-detail"><summary>Example seeds & map files</summary>
${select("preset","Example seeds",{"":"Custom seed",program:"1473 · Hall and branches",branches:"5660 · Shared circulation",connections:"2306 · Connected groups",wings:"function-6 · Central hall"})}
<div class="button-pair"><button id="load-map" class="secondary">Import JSON</button><button id="save-map" class="secondary">Save locally</button></div><button id="restore-map" class="text-button">Restore saved map</button>
</details>
<details class="side-detail"><summary>Preview appearance</summary>
${check("grid","Tile grid")}${check("showProgram","Spatial role colors")}${check("showComponents","Rectangle components")}${check("route","Entrance-to-exit route")}
${select("gridMode","Grid lines",{dashed:"Dashed",dotted:"Dotted",solid:"Solid",broken:"Flagstones"})}${check("smallGrid","Half-tile grid")}
${select("notes","Room labels",{numbers:"Room numbers",off:"None",symbols:"Noted rooms",floating:"Floating notes",tailed:"Leader lines",legend:"Bottom legend"})}
${select("style","Palette",{minimal:"Clean linework",graphite:"Graphite",blueprint:"Blueprint",parchment:"Parchment",ancient:"Manuscript"})}
${select("shading","Wall shading",{none:"None",stone:"Stone",bricks:"Bricks",dots:"Dots",hatching:"Hatching"})}${range("hatch","Shading density")}${range("lineWidth","Wall weight",40,250,10)}
${check("showTitle","Map title")}${check("showExits","Entrance & exit markers")}${check("shadows","Wall shadows")}${check("monochrome","Monochrome")}
<details><summary>Text & colors</summary>${select("font","Typeface",{sans:"Sans serif",serif:"Serif",mono:"Monospace"})}${range("fontSize","Label size",11,22,1)}
<div class="color-fields"><label>Ink<input id="inkColor" type="color"/></label><label>Paper<input id="paperColor" type="color"/></label><label>Floor<input id="floorColor" type="color"/></label><label>Water<input id="waterColor" type="color"/></label></div><div class="button-pair"><button id="save-style" class="secondary">Save style</button><button id="load-style" class="secondary">Load style</button></div></details>
</details>
<details class="side-detail"><summary>Illustration & annotations</summary><p class="hint">These options affect the illustrated export. Playtest uses the floor geometry.</p>
${range("props","Furnishing density")}${range("water","Water")}${range("danger","Traps")}${check("colonnades","Columns")}${check("showProps","Show furnishings")}${check("showWater","Show water")}${check("showSecrets","Reveal secret rooms")}
<div class="field"><label for="map-name">Map name</label><input id="map-name" maxlength="140"/></div><div class="field"><label for="map-story">Description</label><textarea id="map-story" rows="3" maxlength="2000"></textarea></div><button id="apply-story" class="secondary full">Apply text</button>
<div class="button-pair"><button id="rearrange-notes" class="text-button">Rearrange notes</button><button id="reroll-notes" class="text-button">Vary notes</button></div>
</details>
<section id="room-editor" class="room-editor" hidden><div class="editor-heading"><h2 id="room-heading"></h2><button id="close-room" aria-label="Close room details">×</button></div><p id="room-info" class="hint"></p><label class="field" for="room-role">Room name<input id="room-role" maxlength="100"/></label><label class="field" for="room-note">Note<textarea id="room-note" maxlength="1500" rows="3"></textarea></label>${check("note-visible","Show annotation")}<div class="button-pair"><button id="apply-note" class="primary">Save</button><button id="delete-note" class="secondary">Delete</button></div></section>
<button id="reset" class="text-button reset">Reset parameters</button>
<p class="sidebar-foot">CIS 5660 · Procedural generation<br/>Pixel art from Mossfire Knight</p>
<div hidden><input id="layout" value="program"/><p id="layout-help"></p>${range("variety","Variety")}${range("symmetry","Symmetry")}${range("winding","Winding")}${range("secrets","Secrets")}${check("levels","Levels")}${check("backdoor","Backdoor")}${select("theme","Theme",{temple:"Temple",crypt:"Crypt",fortress:"Fortress",ruins:"Ruins"})}</div>
</aside>
<section class="studio" aria-label="Generated dungeon">
<div class="studio-toolbar"><div class="mode-switch" role="tablist" aria-label="Workspace view"><button id="preview-tab" role="tab" data-mode="preview" aria-selected="true" aria-controls="preview-pane">Map preview</button><button id="play-tab" role="tab" tabindex="-1" data-mode="play" aria-selected="false" aria-controls="play-pane" disabled>Playtest</button></div><span id="current-seed" class="seed-badge"></span></div>
<section id="preview-pane" class="view-pane" role="tabpanel" aria-labelledby="preview-tab">
<div class="map-tools"><details class="preview-options"><summary>View options</summary><div class="options-popover"><div class="view-switch"><button data-view="geometry">Geometry</button><button data-view="graph">Graph</button><button data-view="ink">Illustrated</button></div><div class="zoom-controls"><button id="rotate-left" aria-label="Rotate left">↶</button><button id="rotate-right" aria-label="Rotate right">↷</button><button id="auto-rotate">Best fit</button></div><div class="pipeline"><div class="stage-buttons"><button data-stage="0">Rooms</button><button data-stage="1">Tree</button><button data-stage="2">Links</button><button data-stage="3">Contents</button><button data-stage="4">Final</button></div><button id="animate" class="quiet">Animate</button></div></div></details><span class="hint map-help">Drag to pan · wheel to zoom</span><div class="zoom-controls"><button id="zoom-out" aria-label="Zoom out">−</button><output id="zoom-value">100%</output><button id="zoom-in" aria-label="Zoom in">+</button><button id="zoom-fit">Fit</button></div></div>
<div class="map-surface" id="map-surface" tabindex="0" aria-label="Generated map. Drag to pan, scroll to zoom at the pointer. Click a room to inspect. Fit or 0 resets the view."><p class="empty-message">Generating your map…</p></div>
</section>
<section id="play-pane" class="view-pane" role="tabpanel" aria-labelledby="play-tab" hidden>
<div class="map-tools"><span class="hint play-help">WASD / arrows · hold Space / Shift: 3× speed<br/>Drag to pan · wheel to zoom · R: entrance</span><div class="play-actions"><button id="follow-player" class="quiet">Follow player</button><button id="reset-player" class="quiet">Back to entrance</button></div></div>
<div class="play-surface"><canvas id="play-canvas" tabindex="0" aria-label="Playable dungeon. Move with WASD or arrow keys. Hold Space or Shift for triple speed. Drag to pan, scroll to zoom. Movement resumes camera follow."></canvas><div id="play-loading" class="play-loading" hidden>Loading pixel ruins…</div></div>
<p id="play-status" class="hint" role="status"></p>
</section>
<div class="map-caption"><span id="map-summary" role="status"></span><span id="timing"></span></div>
<div class="studio-bottom"><details class="diagnostics"><summary>Generation details</summary><p id="map-details"></p><details id="layout-review"><summary>Layout quality</summary><p id="layout-quality"></p></details></details>
<div class="export-actions"><button id="export-png" class="secondary">PNG</button><button id="export-json" class="secondary">JSON</button><details class="more-exports"><summary>More</summary><div class="options-popover"><label for="png-scale">PNG size</label><select id="png-scale"><option value="1">1200 px</option><option value="2" selected>2400 px</option><option value="4">4800 px</option></select><button id="export-svg" class="secondary">SVG</button><button id="export-md" class="secondary">Markdown</button><button id="export-vox" class="secondary">VOX</button><button id="copy-link" class="secondary">Copy recipe</button></div></details></div></div>
<p id="notice" role="status" aria-live="polite"></p>
</section></main><input id="map-file" type="file" accept="application/json,.json" hidden/><input id="style-file" type="file" accept="application/json,.json" hidden/>`; }
