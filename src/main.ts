import './style.css';
import { generateDungeon } from './generator.ts';
import { validateDungeon } from './validation.ts';
import { mapTitle, renderDungeon } from './renderer.ts';
import { DEFAULT_DRAWING, DEFAULT_PARAMETERS } from './types.ts';
import type { DrawingSettings, Dungeon, Parameters } from './types.ts';
import { readSettings, writeSettings } from './settings.ts';
import { hasBend } from './corridors.ts';

const icon=(name:string)=> {
 const paths:Record<string,string>={dice:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" stroke-width="3" stroke-linecap="round"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/>',
 arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',
 map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 reset:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>'};
 return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">'+paths[name]+'</svg>';
};
let {parameters,drawing}=readSettings(location.search);
let dungeon:Dungeon;
let generationMs=0;
const presets:Record<string,Parameters>={compact:{seed:'2306',rooms:8,symmetry:1,loops:.25},
 balanced:{...DEFAULT_PARAMETERS},winding:{seed:'5660',rooms:24,symmetry:.2,loops:.85}};
const app=document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML=`
<header class="masthead">
 <a class="brand" href="./" aria-label="Dungeon Atlas home"><span class="brand-mark">${icon('map')}</span><span>Dungeon Atlas<small>PROCEDURAL CARTOGRAPHY</small></span></a>
 <div class="edition">A study in rooms &amp; passages <span class="edition-number">CIS 5660 · Milestone 2</span></div>
</header>
<main class="workspace">
 <aside class="sidebar" aria-label="Map controls">
  <div class="side-intro"><p class="eyebrow">THE GENERATOR</p><h1>Every seed,<br>a new story.</h1><p>Shape a connected dungeon.<br>Give it a little character.</p></div>
  <label class="field-label" for="preset">Starting point</label><select id="preset" aria-label="Map preset"><option value="">Custom settings</option><option value="compact">Compact sanctuary</option><option value="balanced">Balanced chambers</option><option value="winding">Winding vaults</option></select>
  <form id="seed-form"><label class="field-label" for="seed">Map seed</label>
   <div class="seed-row"><input id="seed" name="seed" aria-label="Map seed" maxlength="120" autocomplete="off" spellcheck="false"/><button id="randomize" class="icon-button" type="button" title="Choose a new seed" aria-label="Choose a new seed">${icon('dice')}</button></div>
   <button class="primary" type="submit">Draw map</button>
  </form>
  <section class="control-section" aria-label="Layout parameters">
   <div class="section-label">LAYOUT</div>
   <label class="range-label" for="rooms">Chambers <output id="rooms-value" for="rooms"></output></label><input id="rooms" type="range" min="8" max="24" step="1"/>
   <div class="range-ends"><span>Small expedition</span><span>Deep exploration</span></div>
   <label class="range-label" for="symmetry">Symmetry <output id="symmetry-value" for="symmetry"></output></label><input id="symmetry" type="range" min="0" max="100" step="5"/><p class="control-hint">How often rooms grow in mirrored pairs.</p>
   <label class="range-label" for="loops">Extra passages <output id="loops-value" for="loops"></output></label><input id="loops" type="range" min="0" max="100" step="5"/><p class="control-hint">Straight or turning links where space allows.</p>
  </section>
  <section class="control-section appearance" aria-label="Drawing parameters">
   <div class="section-label">INK &amp; PAPER</div>
   <label class="range-label" for="hatch">Hatching <output id="hatch-value" for="hatch"></output></label><input id="hatch" type="range" min="0" max="100" step="5"/>
   <label class="check-label"><input id="grid" type="checkbox" checked/> Floor grid <span class="hint-inline">1 square = 1 unit</span></label>
  </section>
  <button id="reset" class="text-button" type="button">${icon('reset')} Reset parameters</button>
  <p class="sidebar-foot">Built with rules. Drawn with a seed.<br><a href="https://watabou.itch.io/one-page-dungeon" target="_blank" rel="noreferrer">Inspired by Watabou</a></p>
 </aside>
 <section class="studio" aria-label="Dungeon map">
  <div class="studio-toolbar">
   <div class="view-switch" role="group" aria-label="Map view"><button data-view="ink" aria-pressed="true">Ink plan</button><button data-view="geometry" aria-pressed="false">Floor plan</button><button data-view="graph" aria-pressed="false">Room graph</button></div>
   <label class="route-toggle"><input type="checkbox" id="route"/><span class="route-dot"></span> Trace route</label>
  </div>
  <div class="map-tools"><span id="map-details"></span><div class="zoom-controls" role="group" aria-label="Map zoom"><button id="zoom-out" aria-label="Zoom out">−</button><output id="zoom-value">100%</output><button id="zoom-in" aria-label="Zoom in">+</button><button id="zoom-fit">Fit map</button></div></div>
  <div class="map-surface" id="map-surface" tabindex="0" aria-label="Generated map. Zoom with plus or minus; reset with zero; use arrow keys or drag to pan."></div>
  <div class="map-caption"><div class="map-caption-left"><span class="live-dot"></span><span id="map-summary" role="status" aria-live="polite"></span></div><span id="timing" title="Generation and SVG serialization time; excludes browser painting"></span></div>
  <p class="map-hint">Zoom in to inspect ink and doorways. Drag or use arrow keys to pan.</p>
  <div class="export-bar"><div><p class="eyebrow">TAKE YOUR MAP WITH YOU</p><p class="export-description">The full drawing and its structure.</p></div><div class="export-actions"><button id="export-svg" class="secondary">${icon('download')} Export SVG</button><button id="export-json" class="secondary subtle">JSON</button><button id="copy-link" class="secondary subtle">Copy link</button></div></div>
  <input id="share-url" aria-label="Map link" readonly hidden/>
  <div id="notice" class="notice" role="status" aria-live="polite"></div>
 </section>
</main>`;
const input=(id:string)=>document.getElementById(id) as HTMLInputElement;
const el=(id:string)=>document.getElementById(id)!;
function syncControls(){
 input('rooms').value=String(parameters.rooms);
 input('symmetry').value=String(Math.round(parameters.symmetry*100));input('loops').value=String(Math.round(parameters.loops*100));
 input('hatch').value=String(Math.round(drawing.hatch*100));input('grid').checked=drawing.grid;input('route').checked=drawing.route;
 for(const id of ['rooms','symmetry','loops','hatch'])el(id+'-value').textContent=input(id).value+(id==='rooms'?'':'%');
 document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===drawing.view)));
 input('hatch').disabled=drawing.view!=='ink';input('grid').disabled=drawing.view==='graph';
 input('preset').value=Object.entries(presets).find(([,p])=>JSON.stringify(p)===JSON.stringify(parameters))?.[0]??'';
}
function updateAddress(){
 history.replaceState(null,'',location.pathname+'?'+writeSettings(parameters,drawing));
}
function paint(){
 const start=performance.now();const svg=renderDungeon(dungeon,drawing);
 el('map-surface').innerHTML=svg;
 const drawingMs=performance.now()-start, checkStart=performance.now(), checks=validateDungeon(dungeon), validationMs=performance.now()-checkStart;
 el('map-summary').textContent=checks.valid?`${dungeon.rooms.length} chambers connected · ${checks.loops} extra passage${checks.loops===1?'':'s'}`:'Validation issue: '+checks.errors.join('; ');
 el('map-summary').classList.toggle('error',!checks.valid);
 el('map-details').textContent=`${dungeon.connections.filter(e=>hasBend(e.cells)).length} turning passages · ${dungeon.route.length-1} steps to exit`;
 el('timing').textContent=Math.round(generationMs+drawingMs+validationMs)+' ms';
 Object.assign(el('timing').dataset,{generationMs:String(generationMs),drawingMs:String(drawingMs),validationMs:String(validationMs)});
 el('notice').textContent=dungeon.warnings.join(' ');
 document.title=mapTitle(parameters.seed)+' — Dungeon Atlas';
 updateAddress();syncControls();applyZoom();
}
function regenerate(){
 const start=performance.now();dungeon=generateDungeon(parameters);generationMs=performance.now()-start;parameters={...dungeon.parameters};input('seed').value=parameters.seed;zoom=1;viewCenter={x:500,y:370};paint();
}
let timer:ReturnType<typeof setTimeout>|undefined;
let pendingLayout=false;
function cancelPending(){if(timer)clearTimeout(timer);timer=undefined;pendingLayout=false;}
function schedule(layout:boolean){
 pendingLayout ||= layout;
 if(timer)clearTimeout(timer);
 timer=setTimeout(()=>{const needsLayout=pendingLayout;cancelPending();needsLayout?regenerate():paint();},100);
}
function flush(){if(timer){const needsLayout=pendingLayout;cancelPending();needsLayout?regenerate():paint();}}
el('seed-form').addEventListener('submit',event=>{event.preventDefault();cancelPending();parameters.seed=input('seed').value;regenerate();});
el('randomize').addEventListener('click',()=>{cancelPending();parameters.seed=String(crypto.getRandomValues(new Uint32Array(1))[0]);regenerate();});
for(const id of ['rooms','symmetry','loops'])input(id).addEventListener('input',()=>{
 const value=Number(input(id).value);parameters={...parameters,[id]:id==='rooms'?value:value/100};
 el(id+'-value').textContent=value+(id==='rooms'?'':'%');schedule(true);
});
input('hatch').addEventListener('input',()=>{drawing.hatch=Number(input('hatch').value)/100;el('hatch-value').textContent=input('hatch').value+'%';schedule(false);});
input('grid').addEventListener('change',()=>{const checked=input('grid').checked;flush();drawing.grid=checked;paint();});
input('route').addEventListener('change',()=>{const checked=input('route').checked;flush();drawing.route=checked;paint();});
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.addEventListener('click',()=>{flush();drawing.view=b.dataset.view as DrawingSettings['view'];paint();}));
el('reset').addEventListener('click',()=>{cancelPending();parameters={...DEFAULT_PARAMETERS,seed:parameters.seed};drawing={...DEFAULT_DRAWING};regenerate();});
input('preset').addEventListener('change',()=>{const selected=presets[input('preset').value];if(!selected)return;cancelPending();parameters={...selected};drawing={...DEFAULT_DRAWING};regenerate();});
function download(data:string,type:string,extension:string){
 const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='dungeon-'+parameters.seed.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,50)+'.'+extension;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);el('notice').textContent=extension.toUpperCase()+' exported for seed '+parameters.seed+'.';
}
el('export-svg').addEventListener('click',()=>{flush();download(renderDungeon(dungeon,drawing),'image/svg+xml;charset=utf-8','svg');});
el('export-json').addEventListener('click',()=>{flush();download(JSON.stringify({...dungeon,drawing},null,2),'application/json','json');});
el('copy-link').addEventListener('click',async()=>{
 flush();const url=location.href;
 try{await navigator.clipboard.writeText(url);el('notice').textContent='Map link copied with all drawing settings.';}
 catch{input('share-url').hidden=false;input('share-url').value=url;input('share-url').select();el('notice').textContent='Select and copy this map link.';}
});

// Zoom is a view-only transform: SVG downloads retain the complete map.
let zoom=1, viewCenter={x:500,y:370};
function applyZoom(){
 const width=1000/zoom,height=740/zoom;
 viewCenter.x=Math.max(width/2,Math.min(1000-width/2,viewCenter.x));
 viewCenter.y=Math.max(height/2,Math.min(740-height/2,viewCenter.y));
 el('map-surface').querySelector('svg')?.setAttribute('viewBox',`${viewCenter.x-width/2} ${viewCenter.y-height/2} ${width} ${height}`);
 el('zoom-value').textContent=Math.round(zoom*100)+'%';
 (el('zoom-out') as HTMLButtonElement).disabled=zoom<=1;
 (el('zoom-in') as HTMLButtonElement).disabled=zoom>=3;
 el('map-surface').classList.toggle('zoomed',zoom>1);
}
function changeZoom(delta:number){zoom=Math.max(1,Math.min(3,zoom+delta));applyZoom();}
el('zoom-out').addEventListener('click',()=>changeZoom(-.5));
el('zoom-in').addEventListener('click',()=>changeZoom(.5));
el('zoom-fit').addEventListener('click',()=>{zoom=1;applyZoom();});
el('map-surface').addEventListener('keydown',event=>{
 if(event.key==='+'||event.key==='=')changeZoom(.5);
 else if(event.key==='-')changeZoom(-.5);
 else if(event.key==='0'){zoom=1;applyZoom();}
 else if(event.key.startsWith('Arrow')){
  viewCenter.x+=event.key==='ArrowRight'?40/zoom:event.key==='ArrowLeft'?-40/zoom:0;
  viewCenter.y+=event.key==='ArrowDown'?40/zoom:event.key==='ArrowUp'?-40/zoom:0;applyZoom();
 }else return;
 event.preventDefault();
});
let drag:{x:number;y:number;center:{x:number;y:number}}|undefined;
el('map-surface').addEventListener('pointerdown',event=>{
 if(zoom<=1||event.button!==0)return;
 drag={x:event.clientX,y:event.clientY,center:{...viewCenter}};
 el('map-surface').setPointerCapture(event.pointerId);event.preventDefault();
});
el('map-surface').addEventListener('pointermove',event=>{
 if(!drag)return;
 const rect=el('map-surface').getBoundingClientRect();
 viewCenter={x:drag.center.x-(event.clientX-drag.x)*1000/(rect.width*zoom),
  y:drag.center.y-(event.clientY-drag.y)*740/(rect.height*zoom)};applyZoom();
});
for(const name of ['pointerup','pointercancel','lostpointercapture'])el('map-surface').addEventListener(name,()=>{drag=undefined;});
regenerate();
