import {describe, expect, it} from 'vitest';

import {BENCHMARK_TIME_OF_DAY, sunDirection, wrapTimeOfDay} from './dayCycle';

describe('sunDirection', () => {
  it('matches the old fixed sun at the benchmark time', () => {
    const [x, y, z] = sunDirection(BENCHMARK_TIME_OF_DAY);
    const old = [-0.8, 0.45, -0.3];
    const length = Math.hypot(...old);
    expect(x).toBeCloseTo(old[0] / length, 6);
    expect(y).toBeCloseTo(old[1] / length, 6);
    expect(z).toBeCloseTo(old[2] / length, 6);
  });

  it('is on the horizon at sunrise and sunset and at the zenith at noon', () => {
    expect(sunDirection(0.25)[1]).toBeCloseTo(0, 9);
    expect(sunDirection(0.75)[1]).toBeCloseTo(0, 9);
    expect(sunDirection(0.5)[1]).toBeCloseTo(1, 9);
    expect(sunDirection(0)[1]).toBeCloseTo(-1, 9);
  });

  it('returns unit vectors', () => {
    for (const t of [0, 0.1, 0.37, 0.9]) {
      expect(Math.hypot(...sunDirection(t))).toBeCloseTo(1, 9);
    }
  });
});

describe('wrapTimeOfDay', () => {
  it('wraps into [0, 1)', () => {
    expect(wrapTimeOfDay(1.25)).toBeCloseTo(0.25, 12);
    expect(wrapTimeOfDay(-0.25)).toBeCloseTo(0.75, 12);
    expect(wrapTimeOfDay(0)).toBe(0);
  });
});
