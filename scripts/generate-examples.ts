import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { generateDungeon } from '../src/generator.ts';
import { validateDungeon } from '../src/validation.ts';
import { renderDungeon, mapTitle } from '../src/renderer.ts';
import { hasBend } from '../src/corridors.ts';
import { DEFAULT_DRAWING, DEFAULT_PARAMETERS } from '../src/types.ts';
import type { DrawingSettings, Parameters } from '../src/types.ts';
import { VALIDATION_PRESETS, VALIDATION_SEEDS } from './fixtures.ts';

const directory = new URL('../docs/milestone2/', import.meta.url);
await mkdir(directory, { recursive: true });
const example = (name: string, label: string, parameters: Parameters, drawing: Partial<DrawingSettings> = {}) => ({ name, label, parameters, drawing: { ...DEFAULT_DRAWING, ...drawing } });
const examples = [
  example('balanced', 'Balanced chambers', DEFAULT_PARAMETERS),
  example('compact', 'Compact sanctuary', { seed: '2306', rooms: 8, symmetry: 1, loops: .25 }),
  example('winding', 'Winding vaults', { seed: '5660', rooms: 24, symmetry: .2, loops: .85 }),
  example('structure', 'Connections and walkable route', DEFAULT_PARAMETERS, { view: 'graph', route: true }),
  example('symmetry-low', 'Symmetry 0%', { ...DEFAULT_PARAMETERS, seed: '5660', symmetry: 0 }),
  example('symmetry-high', 'Symmetry 100%', { ...DEFAULT_PARAMETERS, seed: '5660', symmetry: 1 }),
  example('loops-none', 'No additional passages', { ...DEFAULT_PARAMETERS, loops: 0 }, { view: 'graph' }),
  example('loops-full', 'All eligible passage candidates', { ...DEFAULT_PARAMETERS, loops: 1 }, { view: 'graph' }),
  example('hatch-sparse', 'Hatching 20%', DEFAULT_PARAMETERS, { hatch: .2 }),
  example('hatch-dense', 'Hatching 100%', DEFAULT_PARAMETERS, { hatch: 1 }),
];
const samples = [];
for (const { name, label, parameters, drawing } of examples) {
  const start = performance.now(), d = generateDungeon(parameters), generationMs = performance.now() - start;
  const svgStart = performance.now(), svg = renderDungeon(d, drawing), svgMs = performance.now() - svgStart;
  const validation = validateDungeon(d);
  if (!validation.valid) throw new Error(name + ': ' + validation.errors.join(', '));
  await writeFile(new URL(name + '.svg', directory), svg);
  await writeFile(new URL(name + '.json', directory), JSON.stringify({ ...d, drawing }, null, 2) + '\n');
  samples.push({ name, label, title: mapTitle(parameters.seed), parameters, drawing, rooms: d.rooms.length,
    connections: d.connections.length, loops: validation.loops, bentPassages: d.connections.filter(e => hasBend(e.cells)).length,
    floorCells: d.floor.length, routeSteps: d.route.length - 1, generationMs: +generationMs.toFixed(2),
    svgSerializationMs: +svgMs.toFixed(2), svgBytes: Buffer.byteLength(svg), validation });
}
const timings: number[] = [], failures: unknown[] = [];
let shortfalls = 0, loops = 0, bentPassages = 0;
for (const preset of VALIDATION_PRESETS) for (const seed of VALIDATION_SEEDS) {
  const start = performance.now(), d = generateDungeon({ ...preset, seed });
  timings.push(performance.now() - start);
  const result = validateDungeon(d);
  if (!result.valid) failures.push({ seed, preset, errors: result.errors });
  if (d.rooms.length < preset.rooms) shortfalls++;
  loops += result.loops;
  bentPassages += d.connections.filter(e => hasBend(e.cells)).length;
}
timings.sort((a, b) => a - b);
const percentile = (p: number) => +timings[Math.ceil(p * timings.length) - 1].toFixed(2);
const report = { milestone: 2, readmeHeading: 'Milestone #3', generatorVersion: '0.2.0', progressDate: '2026-11-24',
  measuredAt: new Date().toISOString(), runtime: process.version, sampleCount: timings.length, failures, shortfalls,
  additionalPassages: loops, bentPassages, meanGenerationMs: +(timings.reduce((a, b) => a + b, 0) / timings.length).toFixed(2),
  p50GenerationMs: percentile(.5), p95GenerationMs: percentile(.95), maxGenerationMs: percentile(1),
  timingNote: 'Node generation and SVG serialization only; no DOM insertion or browser paint. Machine and runtime dependent.',
  presets: VALIDATION_PRESETS, seedPattern: 'validation-0 through validation-99', samples };
await writeFile(new URL('validation-report.json', directory), JSON.stringify(report, null, 2) + '\n');
await writeFile(new URL('gallery.html', directory), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dungeon Atlas — Milestone 2 Gallery</title><style>body{margin:0;padding:32px;font:16px/1.5 system-ui;background:#f4f1e7;color:#344230}h1{font:36px Georgia}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr));gap:24px}figure{margin:0;background:#fff;border:1px solid #d2d7c7;padding:18px}img{width:100%;height:auto}figcaption{margin-top:12px}a{color:#395e32}small{font-size:14px}</style><h1>Dungeon Atlas</h1><p>Milestone 2 · November 24, 2026 · Actual output from generator v0.2.0</p><p>One variable changes in each comparison pair. Layout, loops, and ink use separate seeded streams.</p><main>${samples.map(s => `<figure><a href="${s.name}.svg"><img src="${s.name}.svg" alt="${s.label}" loading="lazy"></a><figcaption><strong>${s.label}</strong><br><small>Seed ${s.parameters.seed} · ${s.rooms} rooms · ${s.loops} extra passages · ${s.bentPassages} bends<br>Symmetry ${s.parameters.symmetry * 100}% · Extra passages ${s.parameters.loops * 100}% · Hatching ${s.drawing.hatch * 100}% · <a href="${s.name}.json">JSON</a></small></figcaption></figure>`).join('')}</main></html>`);
console.log(JSON.stringify({ ...report, samples: samples.map(({ validation, drawing, parameters, ...sample }) => sample) }, null, 2));
if (failures.length) throw new Error('Validation failed; inspect validation-report.json');
