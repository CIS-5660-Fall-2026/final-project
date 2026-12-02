/**
 * Saved views for live demos: number keys 1-5 jump to a camera pose and a time
 * of day, so a presentation does not depend on flying there by hand.
 */

import type {CameraPose} from './camera';
import {BENCHMARK_TIME_OF_DAY} from './dayCycle';

export interface ViewPreset {
  readonly name: string;
  readonly pose: CameraPose;
  readonly timeOfDay: number;
}

// All performance numbers are measured from this view so they stay comparable.
// 所有性能数据都在这个固定视角下测量，保证可以互相比较。
export const BENCHMARK_POSE: CameraPose = {
  position: [10, 9, -30],
  yaw: 0.15,
  pitch: -0.2,
};

// Indexed by KeyboardEvent.code, so they work on any keyboard layout.
// 用 KeyboardEvent.code（物理按键）作为索引，任何键盘布局都能用。
const PRESETS_BY_KEY: Readonly<Record<string, ViewPreset>> = {
  Digit1: {
    name: 'noon panorama',
    pose: {position: [-305, 0.5, 150], yaw: 1.12, pitch: 0.07},
    timeOfDay: 0.45,
  },
  Digit2: {
    name: 'sunset over the range',
    pose: {position: [-160, 35, 230], yaw: 1.212, pitch: -0.06},
    timeOfDay: 0.742,
  },
  Digit3: {
    name: 'night sky',
    pose: {position: [-305, 0.5, 150], yaw: 1.12, pitch: 0.4},
    timeOfDay: 0.96,
  },
  Digit4: {
    name: 'neural rocks (benchmark view)',
    pose: BENCHMARK_POSE,
    timeOfDay: BENCHMARK_TIME_OF_DAY,
  },
  Digit5: {
    name: 'grass at golden hour',
    pose: {position: [-300, -2.6, 165], yaw: 1.21, pitch: 0.06},
    timeOfDay: 0.728,
  },
};

/** The preset for a key, or undefined if the key has none. */
export function presetForKey(code: string): ViewPreset | undefined {
  return Object.hasOwn(PRESETS_BY_KEY, code) ? PRESETS_BY_KEY[code] : undefined;
}

/** Presets in key order, each with a label such as "1: noon panorama". */
export function labeledPresets(): Array<{label: string; preset: ViewPreset}> {
  return Object.entries(PRESETS_BY_KEY).map(([code, preset]) => ({
    label: `${code.replace('Digit', '')}: ${preset.name}`,
    preset,
  }));
}
