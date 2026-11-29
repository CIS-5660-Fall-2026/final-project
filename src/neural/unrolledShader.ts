/**
 * Generates WGSL for the network with every loop unrolled. All indices become
 * compile-time constants, so the encoded features and hidden activations can
 * live in registers instead of arrays the compiler may place in slower local
 * memory. This is the main idea behind fully fused MLPs (tiny-cuda-nn).
 */

import type {NetworkArchitecture} from './rockModels';

/** Defines rockNeuralSdf() using the given evaluation style. */
export function rockNeuralSdfWgsl(
  arch: NetworkArchitecture,
  unrolled: boolean,
): string {
  if (!unrolled) {
    const encoding =
      arch.encoding.type === 'positional'
        ? 'positionalEncoding(x)'
        : 'hashGridEncoding(x, species)';
    return `fn rockNeuralSdf(x: vec3f, species: u32) -> f32 {
  return mlpForward(${encoding}, species);
}`;
  }
  return [
    'fn rockNeuralSdf(x: vec3f, species: u32) -> f32 {',
    ...unrolledEncoding(arch),
    '  let base = species * NN_MLP_FLOATS;',
    ...unrolledMlp(arch),
    '}',
  ].join('\n');
}

/** Declares `let f0 ... f{inputDim-1}`, the encoded features. */
function unrolledEncoding(arch: NetworkArchitecture): string[] {
  const lines: string[] = [];
  if (arch.encoding.type === 'positional') {
    lines.push('  let features = positionalEncoding(x);');
    for (let i = 0; i < arch.inputDim; i++) {
      lines.push(`  let f${i} = features[${i}];`);
    }
    return lines;
  }
  lines.push('  let unit = hashGridUnit(x);');
  for (let level = 0; level < arch.encoding.levels; level++) {
    lines.push(
      `  let e${level} = hashGridLevel(unit, ${level}u, ` +
        `hashGridLevelBase(species, ${level}u));`,
      `  let f${2 * level} = e${level}.x;`,
      `  let f${2 * level + 1} = e${level}.y;`,
    );
  }
  return lines;
}

/**
 * One `let` per neuron. Offsets follow the export layout: per layer, row-major
 * weights [out][in], then the bias.
 */
function unrolledMlp(arch: NetworkArchitecture): string[] {
  const lines: string[] = [];
  let inputs = Array.from({length: arch.inputDim}, (_, i) => `f${i}`);
  let offset = 0;
  for (let layer = 0; layer <= arch.hiddenLayers; layer++) {
    const isOutput = layer === arch.hiddenLayers;
    const outputs = isOutput ? 1 : arch.hiddenWidth;
    const biasOffset = offset + outputs * inputs.length;
    const names: string[] = [];
    for (let o = 0; o < outputs; o++) {
      const terms = inputs.map(
        (input, i) =>
          `nnWeight(base + ${offset + o * inputs.length + i}u) * ${input}`,
      );
      const sum = [`nnWeight(base + ${biasOffset + o}u)`, ...terms].join(' + ');
      if (isOutput) {
        lines.push(`  return ${sum};`);
      } else {
        const name = `h${layer}_${o}`;
        lines.push(`  let ${name} = activate(${sum});`);
        names.push(name);
      }
    }
    offset = biasOffset + outputs;
    inputs = names;
  }
  if (offset !== arch.mlpFloats) {
    throw new Error('Unrolled MLP does not cover every weight.');
  }
  return lines;
}
