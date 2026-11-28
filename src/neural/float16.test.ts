import {describe, expect, it} from 'vitest';

import {float32ToFloat16Bits, toFloat16Array} from './float16';

describe('float32ToFloat16Bits', () => {
  it.each([
    [0, 0x0000],
    [-0, 0x8000],
    [1, 0x3c00],
    [-2, 0xc000],
    [0.5, 0x3800],
    [65504, 0x7bff], // largest finite f16
    [65520, 0x7c00], // rounds up to infinity
    [Infinity, 0x7c00],
    [-Infinity, 0xfc00],
    [2 ** -14, 0x0400], // smallest normal
    [2 ** -24, 0x0001], // smallest subnormal
    [2 ** -26, 0x0000], // underflows to zero
  ])('converts %d', (value, bits) => {
    expect(float32ToFloat16Bits(value)).toBe(bits);
  });

  it('rounds ties to even', () => {
    // 1 + 2^-11 is halfway between 1 and the next f16; the even neighbor is 1.
    expect(float32ToFloat16Bits(1 + 2 ** -11)).toBe(0x3c00);
    // 1 + 3 * 2^-11 is halfway between odd and even neighbors; rounds up.
    expect(float32ToFloat16Bits(1 + 3 * 2 ** -11)).toBe(0x3c02);
  });

  it('keeps NaN a NaN', () => {
    const bits = float32ToFloat16Bits(NaN);
    expect(bits & 0x7c00).toBe(0x7c00);
    expect(bits & 0x03ff).not.toBe(0);
  });
});

describe('toFloat16Array', () => {
  it('pads odd lengths so the byte length is a multiple of 4', () => {
    const halves = toFloat16Array(new Float32Array([1, 2, 3]));
    expect(halves.length).toBe(4);
    expect(Array.from(halves.subarray(0, 3))).toEqual([0x3c00, 0x4000, 0x4200]);
  });

  it('handles empty input', () => {
    expect(toFloat16Array(new Float32Array(0)).byteLength).toBe(0);
  });
});
