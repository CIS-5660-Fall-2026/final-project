/**
 * Sun direction over a day. Time of day t is in [0, 1): 0.25 is sunrise,
 * 0.5 noon (sun at the zenith), 0.75 sunset, and the sun is below the horizon
 * for the other half.
 */

import type {Vec3} from './math';

// Horizontal direction of sunrise. The sun moves in the vertical plane through it.
// 日出的水平方向；太阳在经过这个方向的竖直平面内运动。
const SUNRISE_AZIMUTH: Readonly<Vec3> = normalize([-0.8, 0, -0.3]);
const SUNRISE_TIME = 0.25;
// The previous fixed sun, 27.8° above the horizon, so benchmarks keep their lighting.
// 以前固定的太阳高度角（27.8°），让测速时的光照和以前一致。
const BENCHMARK_SUN_ELEVATION = Math.asin(0.45 / Math.hypot(0.8, 0.45, 0.3));
export const BENCHMARK_TIME_OF_DAY =
  SUNRISE_TIME + BENCHMARK_SUN_ELEVATION / (2 * Math.PI);

export function sunDirection(timeOfDay: number): Vec3 {
  const angle = 2 * Math.PI * (timeOfDay - SUNRISE_TIME);
  const horizontal = Math.cos(angle);
  return [
    SUNRISE_AZIMUTH[0] * horizontal,
    Math.sin(angle),
    SUNRISE_AZIMUTH[2] * horizontal,
  ];
}

/** Wraps any real number into [0, 1). */
export function wrapTimeOfDay(timeOfDay: number): number {
  return timeOfDay - Math.floor(timeOfDay);
}

function normalize(v: Readonly<Vec3>): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
}
