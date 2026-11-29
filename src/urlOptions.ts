/**
 * Optional startup settings read from the page URL, so an exact view can be
 * shared or captured again:
 *   ?view=x,y,z,yaw,pitch   camera pose
 *   ?time=0.73              fixed time of day in [0, 1) (stops the day cycle)
 *   ?scale=0.75             render scale in [0.25, 1]
 *   ?fly=1                  start the fly-through
 *   ?grass=0                start without grass
 *   ?ui=0                   hide the panel and the stats overlay
 * Invalid values are ignored and reported in `warnings`.
 */

import type {CameraPose} from './camera';

const VIEW_COMPONENTS = 5;
const MIN_RENDER_SCALE = 0.25;
const MAX_RENDER_SCALE = 1;

export interface UrlOptions {
  readonly view?: CameraPose;
  readonly timeOfDay?: number;
  readonly renderScale?: number;
  readonly flyThrough?: boolean;
  readonly grass?: boolean;
  readonly hideUi: boolean;
  readonly warnings: readonly string[];
}

export function parseUrlOptions(search: string): UrlOptions {
  const params = new URLSearchParams(search);
  const warnings: string[] = [];
  const reject = (name: string) =>
    warnings.push(
      `Ignoring invalid URL parameter "${name}=${params.get(name)}".`,
    );

  let view: CameraPose | undefined;
  const viewText = params.get('view');
  if (viewText !== null) {
    const values = viewText.split(',').map(Number);
    if (values.length === VIEW_COMPONENTS && values.every(Number.isFinite)) {
      const [x, y, z, yaw, pitch] = values;
      view = {position: [x, y, z], yaw, pitch};
    } else {
      reject('view');
    }
  }

  let timeOfDay: number | undefined;
  const time = parseNumber(params.get('time'));
  if (time !== undefined && time >= 0 && time < 1) timeOfDay = time;
  else if (params.has('time')) reject('time');

  let renderScale: number | undefined;
  const scale = parseNumber(params.get('scale'));
  if (
    scale !== undefined &&
    scale >= MIN_RENDER_SCALE &&
    scale <= MAX_RENDER_SCALE
  ) {
    renderScale = scale;
  } else if (params.has('scale')) {
    reject('scale');
  }

  const flag = (name: string): boolean | undefined => {
    const value = params.get(name);
    if (value === null) return undefined;
    if (value === '1') return true;
    if (value === '0') return false;
    reject(name);
    return undefined;
  };

  return {
    view,
    timeOfDay,
    renderScale,
    flyThrough: flag('fly'),
    grass: flag('grass'),
    hideUi: flag('ui') === false,
    warnings,
  };
}

function parseNumber(text: string | null): number | undefined {
  if (text === null || text.trim() === '') return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}
