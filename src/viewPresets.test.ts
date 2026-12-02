import {describe, expect, it} from 'vitest';

import {BENCHMARK_TIME_OF_DAY} from './dayCycle';
import {BENCHMARK_POSE, labeledPresets, presetForKey} from './viewPresets';

describe('presetForKey', () => {
  it('maps keys 1-5 to presets with a valid time of day', () => {
    for (const digit of [1, 2, 3, 4, 5]) {
      const preset = presetForKey(`Digit${digit}`);
      expect(preset).toBeDefined();
      expect(preset!.timeOfDay).toBeGreaterThanOrEqual(0);
      expect(preset!.timeOfDay).toBeLessThan(1);
    }
  });

  it('keeps the benchmark view on key 4', () => {
    const preset = presetForKey('Digit4');
    expect(preset?.pose).toBe(BENCHMARK_POSE);
    expect(preset?.timeOfDay).toBe(BENCHMARK_TIME_OF_DAY);
  });

  it.each(['Digit0', 'Digit6', 'KeyW', 'toString', ''])(
    'returns undefined for %j',
    code => {
      expect(presetForKey(code)).toBeUndefined();
    },
  );
});

describe('labeledPresets', () => {
  it('lists the presets in key order with their key in the label', () => {
    const entries = labeledPresets();
    expect(entries).toHaveLength(5);
    entries.forEach(({label, preset}, index) => {
      expect(label).toBe(`${index + 1}: ${preset.name}`);
      expect(presetForKey(`Digit${index + 1}`)).toBe(preset);
    });
  });
});
