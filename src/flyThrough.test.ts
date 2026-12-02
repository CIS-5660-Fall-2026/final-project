import {describe, expect, it} from 'vitest';

import {cameraHeight, flyThroughPose, slidingMax} from './flyThrough';
import {terrainHeight} from './terrainHeight';

describe('fly-through camera', () => {
  const STEP_SECONDS = 1 / 30;
  const LOOP_SECONDS = 60;

  it('stays above the ground under the camera', () => {
    for (let t = 0; t < LOOP_SECONDS; t += 0.25) {
      const [x, y, z] = flyThroughPose(t).position;
      expect(y).toBeGreaterThanOrEqual(terrainHeight(x, z) + 7);
    }
  });

  it('moves up and down without jolts', {timeout: 30_000}, () => {
    // Second differences of the height at video frame steps stay small, i.e.
    // the vertical velocity changes gradually. (A plain max of the ground
    // ahead gave 0.63 m here.)
    const heights: number[] = [];
    for (let t = 0; t <= LOOP_SECONDS; t += STEP_SECONDS) {
      heights.push(cameraHeight(t));
    }
    let worst = 0;
    for (let i = 1; i + 1 < heights.length; i++) {
      worst = Math.max(
        worst,
        Math.abs(heights[i + 1] - 2 * heights[i] + heights[i - 1]),
      );
    }
    expect(worst).toBeLessThan(0.02);
  });
});

describe('slidingMax', () => {
  it('matches a brute-force window max', () => {
    const values = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5];
    for (const width of [1, 2, 3, 5, values.length]) {
      const expected = values
        .slice(0, values.length - width + 1)
        .map((_, i) => Math.max(...values.slice(i, i + width)));
      expect(slidingMax(values, width)).toEqual(expected);
    }
  });
});
