/**
 * Turns loaded rock models into WGSL evaluators and GPU buffers, for each
 * kernel variant of the network evaluator.
 */

import hashGridSource from '../shaders/neural/hashGrid.wgsl?raw';
import mlpSource from '../shaders/neural/mlp.wgsl?raw';
import positionalSource from '../shaders/neural/positional.wgsl?raw';
import {toFloat16Array} from './float16';
import type {NetworkArchitecture, RockModels} from './rockModels';
import {rockNeuralSdfWgsl} from './unrolledShader';

export type Precision = 'f32' | 'f16';
export type WeightLocation = 'storage' | 'workgroup';

/** How the evaluator stores and reads its parameters. */
export interface KernelVariant {
  /** Where the MLP weights are read from; the hash table always stays in storage. */
  readonly weights: WeightLocation;
  /** Storage precision of all parameters; arithmetic is always f32. */
  readonly precision: Precision;
  /** Loops over arrays, or straight-line code generated per network. */
  readonly unrolled: boolean;
}

export const KERNEL_VARIANTS = {
  naive: {weights: 'storage', precision: 'f32', unrolled: false},
  'shared weights': {weights: 'workgroup', precision: 'f32', unrolled: false},
  fp16: {weights: 'storage', precision: 'f16', unrolled: false},
  'fp16 + shared': {weights: 'workgroup', precision: 'f16', unrolled: false},
  unrolled: {weights: 'storage', precision: 'f32', unrolled: true},
  'unrolled + fp16': {weights: 'storage', precision: 'f16', unrolled: true},
} as const satisfies Readonly<Record<string, KernelVariant>>;

export type KernelName = keyof typeof KERNEL_VARIANTS;
export const KERNEL_NAMES = Object.keys(KERNEL_VARIANTS) as KernelName[];

const BYTES_PER_SCALAR: Readonly<Record<Precision, number>> = {f32: 4, f16: 2};
// A storage binding cannot be empty, so absent data gets a minimal buffer.
// storage 绑定不能为空，没有数据时用一个最小的 buffer。
const PLACEHOLDER_BYTES = 16;

export interface NetworkShader {
  /** `enable` directives; they must come before every other declaration. */
  readonly directives: string;
  /** Declares rockNeuralSdf() and nnPrepareWeights(). */
  readonly code: string;
}

export function sharedWeightBytes(
  models: RockModels,
  variant: KernelVariant,
): number {
  if (variant.weights !== 'workgroup') return 0;
  return (
    models.speciesCount *
    models.architecture.mlpFloats *
    BYTES_PER_SCALAR[variant.precision]
  );
}

export function isKernelSupported(
  models: RockModels,
  variant: KernelVariant,
  device: GPUDevice,
): boolean {
  if (variant.precision === 'f16' && !device.features.has('shader-f16')) {
    return false;
  }
  return (
    sharedWeightBytes(models, variant) <=
    device.limits.maxComputeWorkgroupStorageSize
  );
}

// The ray marcher inlines the rock SDF at several call sites, so an unrolled
// network multiplies shader size. The 64-wide positional MLP (6785 weights)
// already takes minutes to compile unrolled in a standalone kernel.
// 光线步进器会在多个调用点内联石头 SDF，展开后的网络会让 shader 体积成倍增长。
// 64 宽的位置编码 MLP（6785 个权重）即使在单独的 kernel 里展开编译也要几分钟。
const MAX_UNROLLED_MLP_FLOATS_FOR_RENDERING = 4096;

/** Supported, and small enough to compile into the full renderer. */
export function isKernelPracticalForRendering(
  models: RockModels,
  variant: KernelVariant,
  device: GPUDevice,
): boolean {
  return (
    isKernelSupported(models, variant, device) &&
    (!variant.unrolled ||
      models.architecture.mlpFloats <= MAX_UNROLLED_MLP_FLOATS_FOR_RENDERING)
  );
}

/**
 * WGSL for one network and kernel variant. `workgroupThreads` is the size of
 * the workgroup that calls nnPrepareWeights() at the start of its entry point.
 */
export function networkShader(
  models: RockModels,
  variant: KernelVariant,
  workgroupThreads: number,
): NetworkShader {
  const arch = models.architecture;
  const scalar = variant.precision;
  const constants = [
    `alias NnScalar = ${scalar};`,
    `const NN_SPECIES: u32 = ${models.speciesCount}u;`,
    `const NN_INPUT_DIM: u32 = ${arch.inputDim}u;`,
    `const NN_HIDDEN_WIDTH: u32 = ${arch.hiddenWidth}u;`,
    `const NN_HIDDEN_LAYERS: u32 = ${arch.hiddenLayers}u;`,
    `const NN_MLP_FLOATS: u32 = ${arch.mlpFloats}u;`,
    `const NN_ACTIVATION_SILU: bool = ${arch.activation === 'silu'};`,
    `const NN_WORKGROUP_THREADS: u32 = ${workgroupThreads}u;`,
    ...encodingConstants(arch),
  ];
  return {
    directives: scalar === 'f16' ? 'enable f16;' : '',
    code: [
      ...constants,
      weightAccess(variant),
      mlpSource,
      arch.encoding.type === 'positional' ? positionalSource : hashGridSource,
      rockNeuralSdfWgsl(arch, variant.unrolled),
    ].join('\n'),
  };
}

function encodingConstants(arch: NetworkArchitecture): string[] {
  const encoding = arch.encoding;
  if (encoding.type === 'positional') {
    return [`const NN_FREQUENCIES: u32 = ${encoding.numFrequencies}u;`];
  }
  const levels = encoding.levels;
  return [
    `const HG_LEVELS: u32 = ${levels}u;`,
    `const HG_TABLE_SIZE: u32 = ${2 ** encoding.log2TableSize}u;`,
    `const HG_BOX_HALF_EXTENT: f32 = ${wgslFloat(encoding.boxHalfExtent)};`,
    `const HG_RESOLUTIONS = array<u32, ${levels}>(` +
      `${encoding.resolutions.map(r => `${r}u`).join(', ')});`,
    `const HG_DENSE = array<bool, ${levels}>(${encoding.dense.join(', ')});`,
  ];
}

/** Defines nnWeight(), plus the workgroup copy for the shared variant. */
function weightAccess(variant: KernelVariant): string {
  const binding =
    '@group(0) @binding(2) var<storage, read> rockMlp: array<NnScalar>;';
  if (variant.weights === 'storage') {
    return `${binding}
fn nnPrepareWeights(localIndex: u32) {}
fn nnWeight(i: u32) -> f32 { return f32(rockMlp[i]); }`;
  }
  // Every thread of a workgroup reads the same weights, so the group copies
  // them once into on-chip memory and then reads them from there.
  // 同一个 workgroup 的线程读的是同一批权重，所以先一起拷贝到片上共享内存，再从那里读。
  return `${binding}
const NN_SHARED_COUNT: u32 = NN_SPECIES * NN_MLP_FLOATS;
var<workgroup> nnSharedWeights: array<NnScalar, NN_SHARED_COUNT>;
fn nnPrepareWeights(localIndex: u32) {
  for (var i = localIndex; i < NN_SHARED_COUNT; i += NN_WORKGROUP_THREADS) {
    nnSharedWeights[i] = rockMlp[i];
  }
  workgroupBarrier();
}
fn nnWeight(i: u32) -> f32 { return f32(nnSharedWeights[i]); }`;
}

/** A WGSL float literal; `String(2)` would be the integer literal "2". */
function wgslFloat(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : `${value}`;
}

export interface NetworkBuffers {
  /** Binding 2: MLP weights of all species. */
  readonly mlp: GPUBuffer;
  /** Binding 3: encoding data of all species (placeholder if there is none). */
  readonly encoding: GPUBuffer;
}

/** Uploads parameters on first use of each precision and keeps them. */
export class RockNetworkBuffers {
  private readonly device: GPUDevice;
  private readonly models: RockModels;
  private readonly cache = new Map<Precision, NetworkBuffers>();

  constructor(device: GPUDevice, models: RockModels) {
    this.device = device;
    this.models = models;
  }

  get(precision: Precision): NetworkBuffers {
    let buffers = this.cache.get(precision);
    if (!buffers) {
      buffers = {
        mlp: this.upload('rock MLP', this.models.mlpWeights, precision),
        encoding: this.upload(
          'rock encoding',
          this.models.encodingData,
          precision,
        ),
      };
      this.cache.set(precision, buffers);
    }
    return buffers;
  }

  destroy(): void {
    for (const {mlp, encoding} of this.cache.values()) {
      mlp.destroy();
      encoding.destroy();
    }
    this.cache.clear();
  }

  private upload(
    label: string,
    values: Float32Array,
    precision: Precision,
  ): GPUBuffer {
    const data = precision === 'f16' ? toFloat16Array(values) : values;
    const buffer = this.device.createBuffer({
      label: `${label} (${precision})`,
      size: Math.max(PLACEHOLDER_BYTES, data.byteLength),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }
}

/** Compiles the shader when no models are available; never evaluated. */
export const PLACEHOLDER_MODELS: RockModels = {
  architecture: {
    encoding: {type: 'positional', numFrequencies: 0},
    inputDim: 3,
    hiddenWidth: 1,
    hiddenLayers: 1,
    activation: 'silu',
    encodingFloats: 0,
    mlpFloats: 6,
  },
  speciesCount: 1,
  mlpWeights: new Float32Array(6),
  encodingData: new Float32Array(0),
};
