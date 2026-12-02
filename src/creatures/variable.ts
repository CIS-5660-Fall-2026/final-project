export type Rng = () => number;

/**
 * Deterministic PRNG (Mulberry32) for reproducible procedural generation.
 */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Variable =
  | number
  | readonly [number, number]
  | ((rng: Rng) => number)
  | { kind: 'uniform'; min: number; max: number }
  | { kind: 'normal'; mean: number; stdDev: number; min?: number; max?: number }
  | { kind: 'odds'; p: number; a: Variable; b: Variable }
  | { kind: 'weighted'; choices: ReadonlyArray<{ weight: number; value: Variable }> }
  | { kind: 'skew'; min: number; max: number; power: number }
  | { kind: 'clamp'; value: Variable; min: number; max: number };

/** Uniform (linear) distribution between `min` and `max`. */
export function uniform(min: number, max: number): Variable {
  return { kind: 'uniform', min, max };
}

/** Alias for `uniform(min, max)`. */
export const linear = uniform;

/** Alias for `uniform(min, max)`. */
export const range = uniform;

/**
 * Gaussian / normal distribution with optional `[min, max]` clamp bounds.
 */
export function normal(mean: number, stdDev: number, min?: number, max?: number): Variable {
  return { kind: 'normal', mean, stdDev, min, max };
}

/**
 * With probability `p` (0..1), samples `a`; otherwise samples `b`.
 * Both `a` and `b` can themselves be distributions or numbers.
 */
export function odds(p: number, a: Variable, b: Variable): Variable {
  return { kind: 'odds', p, a, b };
}

/**
 * Weighted random choice among multiple distributions or numbers.
 */
export function weighted(
  choices: ReadonlyArray<readonly [number, Variable] | { weight: number; value: Variable }>,
): Variable {
  return {
    kind: 'weighted',
    choices: choices.map((c) =>
      Array.isArray(c) ? { weight: c[0], value: c[1] } : (c as { weight: number; value: Variable }),
    ),
  };
}

/** Equal-probability choice among the given values/distributions. */
export function pick(...values: Variable[]): Variable {
  return weighted(values.map((value) => ({ weight: 1, value })));
}

/**
 * Power-skewed distribution over `[min, max]`.
 * `power > 1` biases toward `min`; `0 < power < 1` biases toward `max`.
 */
export function skew(min: number, max: number, power: number): Variable {
  return { kind: 'skew', min, max, power };
}

/** Clamps any `Variable` sample to `[min, max]`. */
export function clampVar(value: Variable, min: number, max: number): Variable {
  return { kind: 'clamp', value, min, max };
}

export function clamp(x: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, x));
}

/**
 * Evaluates a `Variable` into a concrete number using `rng` (defaults to `Math.random`).
 */
export function sampleVariable(v: Variable, rng: Rng = Math.random): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'function') return v(rng);
  if (!('kind' in v)) {
    return v[0] + (v[1] - v[0]) * rng();
  }

  switch (v.kind) {
    case 'uniform':
      return v.min + (v.max - v.min) * rng();

    case 'normal': {
      let val = v.mean;
      if (v.stdDev > 0) {
        const u1 = Math.max(1e-12, rng());
        const u2 = rng();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        val = v.mean + z * v.stdDev;
      }
      if (v.min !== undefined) val = Math.max(v.min, val);
      if (v.max !== undefined) val = Math.min(v.max, val);
      return val;
    }

    case 'odds': {
      const p = clamp(v.p, 0, 1);
      return sampleVariable(rng() < p ? v.a : v.b, rng);
    }

    case 'weighted': {
      if (v.choices.length === 0) return 0;
      let total = 0;
      for (const c of v.choices) {
        if (c.weight > 0) total += c.weight;
      }
      if (total <= 0) return sampleVariable(v.choices[0].value, rng);
      let r = rng() * total;
      for (const c of v.choices) {
        if (c.weight <= 0) continue;
        r -= c.weight;
        if (r <= 0) return sampleVariable(c.value, rng);
      }
      return sampleVariable(v.choices[v.choices.length - 1].value, rng);
    }

    case 'skew': {
      const t = Math.pow(rng(), Math.max(1e-4, v.power));
      return v.min + (v.max - v.min) * t;
    }

    case 'clamp':
      return clamp(sampleVariable(v.value, rng), v.min, v.max);
  }
}

/** Samples a `Variable` and clamps it to `[0, 1]`. */
export function sampleUnit(v: Variable, rng: Rng = Math.random): number {
  return clamp(sampleVariable(v, rng), 0, 1);
}

/** Samples a `Variable` and ensures it is at least `min` (default `0.05`). */
export function samplePositive(v: Variable, min = 0.05, rng: Rng = Math.random): number {
  return Math.max(min, sampleVariable(v, rng));
}
