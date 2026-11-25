import { normalizeParameters } from './generator.ts';
import { DEFAULT_DRAWING, DEFAULT_PARAMETERS } from './types.ts';
import type { DrawingSettings, Parameters } from './types.ts';

/** URL state is a reproducible recipe for this generator version. */
export function readSettings(search: string): { parameters: Parameters; drawing: DrawingSettings } {
  const query = new URLSearchParams(search);
  const number = (name: string, fallback: number) => {
    const value = query.get(name);
    return value !== null && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback;
  };
  const view = query.get('view');
  return {
    parameters: normalizeParameters({ seed: query.get('seed') ?? DEFAULT_PARAMETERS.seed,
      rooms: number('rooms', 18), symmetry: number('symmetry', .65), loops: number('loops', .5) }),
    drawing: { ...DEFAULT_DRAWING, hatch: Math.max(0, Math.min(1, number('hatch', .55))),
      view: view === 'graph' || view === 'geometry' ? view : 'ink',
      grid: query.get('grid') !== '0', route: query.get('route') === '1' },
  };
}

export function writeSettings(parameters: Parameters, drawing: DrawingSettings): string {
  return new URLSearchParams({ v: '0.2', seed: parameters.seed, rooms: String(parameters.rooms),
    symmetry: String(parameters.symmetry), loops: String(parameters.loops), hatch: String(drawing.hatch),
    view: drawing.view, grid: drawing.grid ? '1' : '0', route: drawing.route ? '1' : '0' }).toString();
}
