/** IEEE 754 binary16 conversion for uploading weights to `f16` storage buffers. */

const F32_EXPONENT_BIAS = 127;
const F16_EXPONENT_BIAS = 15;
const F16_MAX_EXPONENT = 0x1f;
const F16_INFINITY = 0x7c00;
const F16_QUIET_NAN = 0x7e00;
// Below 2^-25 a value rounds to zero even as an f16 subnormal.
// 小于 2^-25 的值即使作为 f16 次正规数也会舍入成 0。
const MIN_SUBNORMAL_EXPONENT = -10;

const scratchFloat = new Float32Array(1);
const scratchBits = new Uint32Array(scratchFloat.buffer);

/** Rounds `value` to the nearest f16 (ties to even) and returns its 16 bits. */
export function float32ToFloat16Bits(value: number): number {
  scratchFloat[0] = value;
  const bits = scratchBits[0];
  const sign = (bits >>> 16) & 0x8000;
  const exponent = (bits >>> 23) & 0xff;
  const mantissa = bits & 0x7fffff;
  if (exponent === 0xff) {
    return sign | (mantissa === 0 ? F16_INFINITY : F16_QUIET_NAN);
  }
  const halfExponent = exponent - F32_EXPONENT_BIAS + F16_EXPONENT_BIAS;
  if (halfExponent >= F16_MAX_EXPONENT) return sign | F16_INFINITY;
  if (halfExponent <= 0) {
    if (halfExponent < MIN_SUBNORMAL_EXPONENT) return sign;
    // Subnormal: shift the mantissa, including its implicit leading 1.
    return sign | roundShift(mantissa | 0x800000, 14 - halfExponent);
  }
  // A carry out of the mantissa correctly bumps the exponent (or reaches infinity).
  // 尾数进位会正确地让指数加一（或者变成无穷大）。
  return sign | ((halfExponent << 10) + roundShift(mantissa, 13));
}

/** `value >> shift`, rounded to nearest with ties to even. */
function roundShift(value: number, shift: number): number {
  const truncated = value >>> shift;
  const remainder = value & ((1 << shift) - 1);
  const halfway = 1 << (shift - 1);
  const roundUp =
    remainder > halfway || (remainder === halfway && (truncated & 1) === 1);
  return truncated + (roundUp ? 1 : 0);
}

/** Converts every value; the result's byte length is padded to 4 for WebGPU. */
export function toFloat16Array(values: Float32Array): Uint16Array {
  const halves = new Uint16Array(values.length + (values.length % 2));
  for (let i = 0; i < values.length; i++) {
    halves[i] = float32ToFloat16Bits(values[i]);
  }
  return halves;
}
