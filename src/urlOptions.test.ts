import {describe, expect, it} from 'vitest';

import {parseUrlOptions} from './urlOptions';

describe('parseUrlOptions', () => {
  it('returns defaults for an empty query', () => {
    const options = parseUrlOptions('');
    expect(options.view).toBeUndefined();
    expect(options.timeOfDay).toBeUndefined();
    expect(options.hideUi).toBe(false);
    expect(options.warnings).toEqual([]);
  });

  it('parses every option', () => {
    const options = parseUrlOptions(
      '?view=1,2,3,0.5,-0.2&time=0.73&scale=0.75&fly=1&grass=0&ui=0',
    );
    expect(options.view).toEqual({position: [1, 2, 3], yaw: 0.5, pitch: -0.2});
    expect(options.timeOfDay).toBe(0.73);
    expect(options.renderScale).toBe(0.75);
    expect(options.flyThrough).toBe(true);
    expect(options.grass).toBe(false);
    expect(options.hideUi).toBe(true);
    expect(options.warnings).toEqual([]);
  });

  it.each([
    ['view=1,2,3', 'view'],
    ['view=1,2,3,a,5', 'view'],
    ['time=1', 'time'],
    ['time=-0.1', 'time'],
    ['time=', 'time'],
    ['scale=2', 'scale'],
    ['fly=yes', 'fly'],
  ])('ignores %s', (query, name) => {
    const options = parseUrlOptions(`?${query}`);
    expect(options.warnings).toHaveLength(1);
    expect(options.warnings[0]).toContain(`"${name}=`);
  });
});
