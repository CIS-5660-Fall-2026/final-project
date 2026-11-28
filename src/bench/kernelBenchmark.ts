/**
 * Times the rock network evaluator on its own, outside the ray marcher, where it
 * is only a small part of the frame and its speed-ups are hard to see.
 */

import {createShaderModule} from '../gpu/shader';
import {
  KERNEL_VARIANTS,
  networkShader,
  RockNetworkBuffers,
  type KernelName,
} from '../neural/rockNetwork';
import type {RockModels} from '../neural/rockModels';

const WORKGROUP_THREADS = 64;
// Each thread evaluates several points, like a ray that queries the network at
// many steps; this amortizes the shared-weights copy as the renderer does.
// 每个线程计算多个点，就像一条光线在多个步长处查询网络；这样共享内存拷贝的开销
// 会像在渲染器里一样被摊薄。
const POINTS_PER_THREAD = 16;

export interface BenchmarkOptions {
  readonly sampleCount: number;
  /**
   * Several dispatches per measurement so timestamp quantization (about 0.1 ms
   * in Chrome) stays small relative to the measured time.
   * 每次测量包含多次 dispatch，让时间戳的量化误差（Chrome 里约 0.1 ms）相对很小。
   */
  readonly dispatchesPerTrial: number;
  readonly trials: number;
}

export const DEFAULT_BENCHMARK_OPTIONS: BenchmarkOptions = {
  sampleCount: 1 << 18,
  dispatchesPerTrial: 10,
  trials: 5,
};
const SAMPLE_SEED = 20261128;
// Samples lie in a shell around the unit sphere, where rays query the network.
// 采样点分布在单位球附近的壳层里，也就是光线真正会查询网络的区域。
const MIN_SAMPLE_RADIUS = 0.7;
const MAX_SAMPLE_RADIUS = 1.3;
const BYTES_PER_TIMESTAMP = 8;
const NANOSECONDS_PER_MILLISECOND = 1e6;

export interface KernelBenchmarkResult {
  readonly kernel: KernelName;
  /** Median GPU time of one dispatch over `sampleCount` points. */
  readonly msPerDispatch: number;
  readonly evaluationsPerSecond: number;
  /** Largest output difference from the first kernel (the reference). */
  readonly maxAbsDifference: number;
  /** True if timed with timestamp queries, false if with CPU wall time. */
  readonly gpuTimed: boolean;
}

/**
 * Benchmarks `kernels` in order; the first one is the accuracy reference.
 * The caller must not submit other GPU work meanwhile, or timings include it.
 */
export async function benchmarkKernels(
  device: GPUDevice,
  models: RockModels,
  kernels: readonly KernelName[],
  options: BenchmarkOptions = DEFAULT_BENCHMARK_OPTIONS,
): Promise<KernelBenchmarkResult[]> {
  validateOptions(options);
  if (kernels.length === 0) return [];
  const resources = new BenchmarkResources(device, models, options);
  try {
    const results: KernelBenchmarkResult[] = [];
    let reference: Float32Array | null = null;
    for (const kernel of kernels) {
      const {msPerDispatch, gpuTimed, output} = await resources.run(kernel);
      reference ??= output;
      results.push({
        kernel,
        msPerDispatch,
        evaluationsPerSecond: (options.sampleCount / msPerDispatch) * 1000,
        maxAbsDifference: maxAbsDifference(output, reference),
        gpuTimed,
      });
    }
    return results;
  } finally {
    resources.destroy();
  }
}

/** Owns every GPU object of one benchmark run so it can be freed at once. */
class BenchmarkResources {
  private readonly device: GPUDevice;
  private readonly models: RockModels;
  private readonly networkBuffers: RockNetworkBuffers;
  private readonly samples: GPUBuffer;
  private readonly distances: GPUBuffer;
  private readonly readback: GPUBuffer;
  private readonly layout: GPUBindGroupLayout;
  private readonly timestamps: {
    querySet: GPUQuerySet;
    resolve: GPUBuffer;
    readback: GPUBuffer;
  } | null;
  private readonly owned: {destroy(): void}[] = [];
  private readonly options: BenchmarkOptions;

  constructor(
    device: GPUDevice,
    models: RockModels,
    options: BenchmarkOptions,
  ) {
    this.device = device;
    this.models = models;
    this.options = options;
    this.networkBuffers = new RockNetworkBuffers(device, models);
    const points = makeSamples(options.sampleCount, models.speciesCount);
    this.samples = this.buffer(
      points.byteLength,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    );
    device.queue.writeBuffer(this.samples, 0, points);
    this.distances = this.buffer(
      options.sampleCount * 4,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    );
    this.readback = this.buffer(
      options.sampleCount * 4,
      GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    );
    this.timestamps = device.features.has('timestamp-query')
      ? this.createTimestamps()
      : null;
    const storage = (type: GPUBufferBindingType, binding: number) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: {type},
    });
    this.layout = device.createBindGroupLayout({
      label: 'kernel benchmark',
      entries: [
        storage('read-only-storage', 0),
        storage('storage', 1),
        storage('read-only-storage', 2),
        storage('read-only-storage', 3),
      ],
    });
  }

  async run(kernel: KernelName): Promise<{
    msPerDispatch: number;
    gpuTimed: boolean;
    output: Float32Array;
  }> {
    const variant = KERNEL_VARIANTS[kernel];
    const pipeline = await this.createPipeline(kernel);
    const buffers = this.networkBuffers.get(variant.precision);
    const bindGroup = this.device.createBindGroup({
      layout: this.layout,
      entries: [
        {binding: 0, resource: {buffer: this.samples}},
        {binding: 1, resource: {buffer: this.distances}},
        {binding: 2, resource: {buffer: buffers.mlp}},
        {binding: 3, resource: {buffer: buffers.encoding}},
      ],
    });
    await this.measure(pipeline, bindGroup); // Warm-up: caches, clocks.
    const trials: number[] = [];
    for (let i = 0; i < this.options.trials; i++) {
      trials.push(await this.measure(pipeline, bindGroup));
    }
    return {
      msPerDispatch: median(trials) / this.options.dispatchesPerTrial,
      gpuTimed: this.timestamps !== null,
      output: await this.readDistances(),
    };
  }

  destroy(): void {
    for (const object of this.owned) object.destroy();
    this.networkBuffers.destroy();
  }

  private async createPipeline(
    kernel: KernelName,
  ): Promise<GPUComputePipeline> {
    const shader = networkShader(
      this.models,
      KERNEL_VARIANTS[kernel],
      WORKGROUP_THREADS,
    );
    const module = createShaderModule(this.device, `benchmark ${kernel}`, [
      shader.directives,
      shader.code,
      EVALUATE_ENTRY_POINT,
    ]);
    // The async variant rejects on compile errors instead of returning an
    // invalid pipeline.
    return this.device.createComputePipelineAsync({
      label: `benchmark ${kernel}`,
      layout: this.device.createPipelineLayout({
        bindGroupLayouts: [this.layout],
      }),
      compute: {module, entryPoint: 'evaluate'},
    });
  }

  /** Milliseconds for `dispatchesPerTrial` dispatches. */
  private async measure(
    pipeline: GPUComputePipeline,
    bindGroup: GPUBindGroup,
  ): Promise<number> {
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginComputePass({
      timestampWrites: this.timestamps
        ? {
            querySet: this.timestamps.querySet,
            beginningOfPassWriteIndex: 0,
            endOfPassWriteIndex: 1,
          }
        : undefined,
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    const workgroups = Math.ceil(
      this.options.sampleCount / (WORKGROUP_THREADS * POINTS_PER_THREAD),
    );
    for (let i = 0; i < this.options.dispatchesPerTrial; i++) {
      pass.dispatchWorkgroups(workgroups);
    }
    pass.end();
    if (!this.timestamps) {
      const start = performance.now();
      this.device.queue.submit([encoder.finish()]);
      await this.device.queue.onSubmittedWorkDone();
      return performance.now() - start;
    }
    const {querySet, resolve, readback} = this.timestamps;
    encoder.resolveQuerySet(querySet, 0, 2, resolve, 0);
    encoder.copyBufferToBuffer(resolve, 0, readback, 0, resolve.size);
    this.device.queue.submit([encoder.finish()]);
    await readback.mapAsync(GPUMapMode.READ);
    try {
      const [begin, end] = new BigUint64Array(readback.getMappedRange());
      if (end <= begin) throw new Error('GPU returned invalid timestamps.');
      return Number(end - begin) / NANOSECONDS_PER_MILLISECOND;
    } finally {
      readback.unmap();
    }
  }

  private async readDistances(): Promise<Float32Array> {
    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(
      this.distances,
      0,
      this.readback,
      0,
      this.readback.size,
    );
    this.device.queue.submit([encoder.finish()]);
    await this.readback.mapAsync(GPUMapMode.READ);
    try {
      return new Float32Array(this.readback.getMappedRange()).slice();
    } finally {
      this.readback.unmap();
    }
  }

  private createTimestamps() {
    const querySet = this.device.createQuerySet({type: 'timestamp', count: 2});
    this.owned.push(querySet);
    const size = 2 * BYTES_PER_TIMESTAMP;
    return {
      querySet,
      resolve: this.buffer(
        size,
        GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      ),
      readback: this.buffer(
        size,
        GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      ),
    };
  }

  private buffer(size: number, usage: number): GPUBuffer {
    const buffer = this.device.createBuffer({size, usage});
    this.owned.push(buffer);
    return buffer;
  }
}

const EVALUATE_ENTRY_POINT = /* wgsl */ `
@group(0) @binding(0) var<storage, read> samples: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> distances: array<f32>;

@compute @workgroup_size(${WORKGROUP_THREADS})
fn evaluate(@builtin(workgroup_id) group: vec3u,
            @builtin(local_invocation_index) localIndex: u32) {
  nnPrepareWeights(localIndex);
  let first = group.x * ${POINTS_PER_THREAD}u * ${WORKGROUP_THREADS}u + localIndex;
  // Consecutive threads read consecutive points (coalesced loads).
  for (var k = 0u; k < ${POINTS_PER_THREAD}u; k++) {
    let i = first + k * ${WORKGROUP_THREADS}u;
    if (i < arrayLength(&distances)) {
      let s = samples[i];
      distances[i] = rockNeuralSdf(s.xyz, u32(s.w));
    }
  }
}`;

/** xyz in local rock space, w = species; species are in contiguous blocks. */
function makeSamples(count: number, speciesCount: number): Float32Array {
  const random = mulberry32(SAMPLE_SEED);
  const samples = new Float32Array(count * 4);
  const perSpecies = Math.ceil(count / speciesCount);
  for (let i = 0; i < count; i++) {
    // Uniform direction: z uniform in [-1, 1] and a uniform azimuth.
    const z = 2 * random() - 1;
    const azimuth = 2 * Math.PI * random();
    const ring = Math.sqrt(1 - z * z);
    const radius =
      MIN_SAMPLE_RADIUS + (MAX_SAMPLE_RADIUS - MIN_SAMPLE_RADIUS) * random();
    samples.set(
      [
        radius * ring * Math.cos(azimuth),
        radius * ring * Math.sin(azimuth),
        radius * z,
        Math.floor(i / perSpecies),
      ],
      i * 4,
    );
  }
  return samples;
}

/** Small seeded PRNG so every run uses the same points. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function validateOptions(options: BenchmarkOptions): void {
  const {sampleCount, dispatchesPerTrial, trials} = options;
  if (
    ![sampleCount, dispatchesPerTrial, trials].every(
      n => Number.isInteger(n) && n > 0,
    )
  ) {
    throw new Error('Benchmark options must be positive integers.');
  }
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function maxAbsDifference(a: Float32Array, b: Float32Array): number {
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    max = Math.max(max, Math.abs(a[i] - b[i]));
  }
  return max;
}
