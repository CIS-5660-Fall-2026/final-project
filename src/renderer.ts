import type {CameraState} from './camera';
import type {Vec3} from './math';
import type {GpuContext} from './gpu/context';
import {GpuTimer} from './gpu/gpuTimer';
import {GrassPass, type GrassTargets} from './grassPass';
import {createShaderModule} from './gpu/shader';
import {
  isKernelPracticalForRendering,
  KERNEL_NAMES,
  KERNEL_VARIANTS,
  networkShader,
  PLACEHOLDER_MODELS,
  RockNetworkBuffers,
  type KernelName,
} from './neural/rockNetwork';
import type {RockModels} from './neural/rockModels';
import blitSource from './shaders/blit.wgsl?raw';
import commonSource from './shaders/common.wgsl?raw';
import noiseSource from './shaders/noise.wgsl?raw';
import rockFieldSource from './shaders/rockField.wgsl?raw';
import rocksSource from './shaders/rocks.wgsl?raw';
import sceneSource from './shaders/scene.wgsl?raw';
import skySource from './shaders/sky.wgsl?raw';
import terrainSource from './shaders/terrain.wgsl?raw';

const WORKGROUP_SIZE = 8;
const HDR_FORMAT: GPUTextureFormat = 'rgba16float';
// Per pixel: distance to the visible surface and its sun visibility (scene.wgsl).
const SCENE_INFO_FORMAT: GPUTextureFormat = 'rg32float';
const TIMED_PASSES = ['scene', 'grass', 'blit'] as const;

/** Float offsets into FrameUniforms (common.wgsl); each vec3 is padded to 16 bytes. */
const FRAME_UNIFORM_LAYOUT = {
  resolution: 0,
  time: 2,
  tanHalfFovY: 3,
  cameraPosition: 4,
  cameraForward: 8,
  cameraRight: 12,
  cameraUp: 16,
  sunDirection: 20,
  floatCount: 24,
} as const;

export type NetworkKind = 'mlp' | 'hashGrid';
export type RockMode = 'procedural' | NetworkKind;
export type TimedPass = (typeof TIMED_PASSES)[number];

export interface FrameInput {
  readonly timeSeconds: number;
  readonly tanHalfFovY: number;
  readonly camera: CameraState;
  /** Unit vector toward the sun (see dayCycle.ts). */
  readonly sunDirection: Readonly<Vec3>;
}

interface RenderTarget {
  readonly texture: GPUTexture;
  readonly view: GPUTextureView;
  readonly sceneInfo: GPUTexture;
  readonly sceneInfoView: GPUTextureView;
  readonly grass: GrassTargets;
  readonly width: number;
  readonly height: number;
  /** Keyed by `${RockMode}:${Precision}`; created on first use. */
  readonly sceneBindGroups: Map<string, GPUBindGroup>;
  readonly blitBindGroup: GPUBindGroup;
}

interface RockNetwork {
  readonly models: RockModels;
  readonly buffers: RockNetworkBuffers;
}

/**
 * Ray-marches the scene into an HDR texture at a reduced resolution, then
 * upscales and tone-maps it to the canvas.
 */
export class Renderer {
  private readonly device: GPUDevice;
  private readonly context: GPUCanvasContext;
  private readonly uniformBuffer: GPUBuffer;
  private readonly uniformData = new Float32Array(
    FRAME_UNIFORM_LAYOUT.floatCount,
  );
  private readonly sceneLayout: GPUBindGroupLayout;
  private readonly scenePipelineLayout: GPUPipelineLayout;
  private readonly blitLayout: GPUBindGroupLayout;
  /** 'procedural' maps to placeholder data that only fills the bindings. */
  private readonly networks: ReadonlyMap<RockMode, RockNetwork>;
  /** Keyed by `${RockMode}:${KernelName}`; compiled on first use. */
  private readonly scenePipelines = new Map<string, GPUComputePipeline>();
  private rockMode: RockMode = 'procedural';
  private kernel: KernelName = 'naive';
  private readonly blitPipeline: GPURenderPipeline;
  private readonly sampler: GPUSampler;
  private readonly grassPass: GrassPass;
  private grassEnabled = true;
  private readonly timer: GpuTimer<TimedPass> | null;
  private target: RenderTarget | null = null;

  /** Procedural rocks are always available; `networks` adds neural ones. */
  constructor(gpu: GpuContext, networks: ReadonlyMap<NetworkKind, RockModels>) {
    this.device = gpu.device;
    this.context = gpu.context;
    const entries: [RockMode, RockModels][] = [
      ['procedural', PLACEHOLDER_MODELS],
      ...networks,
    ];
    this.networks = new Map(
      entries.map(([mode, models]) => [
        mode,
        {models, buffers: new RockNetworkBuffers(this.device, models)},
      ]),
    );

    this.uniformBuffer = this.device.createBuffer({
      label: 'frame uniforms',
      size: this.uniformData.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    this.sceneLayout = this.device.createBindGroupLayout({
      label: 'scene',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          storageTexture: {access: 'write-only', format: HDR_FORMAT},
        },
        {
          binding: 1,
          visibility: GPUShaderStage.COMPUTE,
          buffer: {type: 'uniform'},
        },
        {
          binding: 2,
          visibility: GPUShaderStage.COMPUTE,
          buffer: {type: 'read-only-storage'},
        },
        {
          binding: 3,
          visibility: GPUShaderStage.COMPUTE,
          buffer: {type: 'read-only-storage'},
        },
        {
          binding: 4,
          visibility: GPUShaderStage.COMPUTE,
          storageTexture: {access: 'write-only', format: SCENE_INFO_FORMAT},
        },
      ],
    });
    this.scenePipelineLayout = this.device.createPipelineLayout({
      bindGroupLayouts: [this.sceneLayout],
    });
    this.blitLayout = this.device.createBindGroupLayout({
      label: 'blit',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.FRAGMENT,
          texture: {sampleType: 'float'},
        },
        {
          binding: 1,
          visibility: GPUShaderStage.FRAGMENT,
          sampler: {type: 'filtering'},
        },
        {
          binding: 2,
          visibility: GPUShaderStage.FRAGMENT,
          texture: {sampleType: 'float'},
        },
      ],
    });

    const blitModule = createShaderModule(this.device, 'blit', [blitSource]);
    this.blitPipeline = this.device.createRenderPipeline({
      label: 'blit',
      layout: this.device.createPipelineLayout({
        bindGroupLayouts: [this.blitLayout],
      }),
      vertex: {module: blitModule, entryPoint: 'fullscreenVertex'},
      fragment: {
        module: blitModule,
        entryPoint: 'tonemapFragment',
        targets: [{format: gpu.format}],
      },
    });

    this.sampler = this.device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
    });

    this.grassPass = new GrassPass(this.device, this.uniformBuffer);

    this.timer = gpu.features.has('timestamp-query')
      ? new GpuTimer(this.device, TIMED_PASSES)
      : null;
  }

  /** Per-pass GPU timer, or null without the 'timestamp-query' feature. */
  get gpuTimer(): GpuTimer<TimedPass> | null {
    return this.timer;
  }

  /** Render resolution in pixels, or [0, 0] before the first resize. */
  get renderSize(): readonly [number, number] {
    return this.target ? [this.target.width, this.target.height] : [0, 0];
  }

  /** Kernel variants this device can run for `mode`. */
  supportedKernels(mode: RockMode): KernelName[] {
    const network = this.network(mode);
    return KERNEL_NAMES.filter(name =>
      isKernelPracticalForRendering(
        network.models,
        KERNEL_VARIANTS[name],
        this.device,
      ),
    );
  }

  setRockMode(mode: RockMode): void {
    this.network(mode);
    this.rockMode = mode;
  }

  setGrassEnabled(enabled: boolean): void {
    this.grassEnabled = enabled;
  }

  /** Applies to neural rock modes; procedural rocks have no network kernel. */
  setKernel(kernel: KernelName): void {
    this.kernel = kernel;
  }

  /** Recreates the HDR target for a new output size or render scale. */
  resize(outputWidth: number, outputHeight: number, renderScale: number): void {
    const width = Math.max(1, Math.floor(outputWidth * renderScale));
    const height = Math.max(1, Math.floor(outputHeight * renderScale));
    if (this.target?.width === width && this.target.height === height) return;

    this.destroyTarget();
    const storageTexture = (label: string, format: GPUTextureFormat) =>
      this.device.createTexture({
        label,
        size: [width, height],
        format,
        usage:
          GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
    const texture = storageTexture('scene HDR', HDR_FORMAT);
    const sceneInfo = storageTexture('scene info', SCENE_INFO_FORMAT);
    const view = texture.createView();
    const sceneInfoView = sceneInfo.createView();
    const grass = this.grassPass.createTargets(width, height, sceneInfoView);
    this.target = {
      texture,
      view,
      sceneInfo,
      sceneInfoView,
      grass,
      width,
      height,
      sceneBindGroups: new Map(),
      blitBindGroup: this.device.createBindGroup({
        layout: this.blitLayout,
        entries: [
          {binding: 0, resource: view},
          {binding: 1, resource: this.sampler},
          {binding: 2, resource: grass.resolvedView},
        ],
      }),
    };
  }

  render(frame: FrameInput): void {
    const target = this.target;
    if (!target) return;

    this.writeUniforms(frame, target);
    const encoder = this.device.createCommandEncoder({label: 'frame'});

    const scenePass = encoder.beginComputePass({
      label: 'scene',
      timestampWrites: this.timer?.timestampWrites('scene'),
    });
    const kernel = this.activeKernel();
    scenePass.setPipeline(this.scenePipeline(this.rockMode, kernel));
    scenePass.setBindGroup(
      0,
      this.sceneBindGroup(target, this.rockMode, kernel),
    );
    scenePass.dispatchWorkgroups(
      Math.ceil(target.width / WORKGROUP_SIZE),
      Math.ceil(target.height / WORKGROUP_SIZE),
    );
    scenePass.end();

    this.grassPass.encode(
      encoder,
      target.grass,
      this.grassEnabled,
      this.timer?.timestampWrites('grass'),
    );

    const blitPass = encoder.beginRenderPass({
      label: 'blit',
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 1],
        },
      ],
      timestampWrites: this.timer?.timestampWrites('blit'),
    });
    blitPass.setPipeline(this.blitPipeline);
    blitPass.setBindGroup(0, target.blitBindGroup);
    blitPass.draw(3);
    blitPass.end();

    this.timer?.resolve(encoder);
    this.device.queue.submit([encoder.finish()]);
    this.timer?.startReadback();
  }

  private destroyTarget(): void {
    if (!this.target) return;
    this.target.texture.destroy();
    this.target.sceneInfo.destroy();
    this.target.grass.destroy();
    this.target = null;
  }

  private network(mode: RockMode): RockNetwork {
    const network = this.networks.get(mode);
    if (!network) throw new Error(`Rock models for "${mode}" were not loaded.`);
    return network;
  }

  /** Falls back to the naive kernel where the chosen one is unsupported. */
  private activeKernel(): KernelName {
    if (this.rockMode === 'procedural') return 'naive';
    return this.supportedKernels(this.rockMode).includes(this.kernel)
      ? this.kernel
      : 'naive';
  }

  private scenePipeline(
    mode: RockMode,
    kernel: KernelName,
  ): GPUComputePipeline {
    const key = `${mode}:${kernel}`;
    let pipeline = this.scenePipelines.get(key);
    if (!pipeline) {
      const shader = networkShader(
        this.network(mode).models,
        KERNEL_VARIANTS[kernel],
        WORKGROUP_SIZE * WORKGROUP_SIZE,
      );
      const module = createShaderModule(this.device, `scene ${key}`, [
        shader.directives,
        commonSource,
        noiseSource,
        terrainSource,
        rocksSource,
        shader.code,
        rockFieldSource,
        skySource,
        sceneSource,
      ]);
      // USE_NEURAL_ROCKS lets the compiler drop the unused rock evaluator entirely.
      // USE_NEURAL_ROCKS 让编译器彻底去掉用不到的那种石头求值。
      pipeline = this.device.createComputePipeline({
        label: `scene ${key}`,
        layout: this.scenePipelineLayout,
        compute: {
          module,
          entryPoint: 'renderScene',
          constants: {
            WORKGROUP_SIZE,
            USE_NEURAL_ROCKS: mode === 'procedural' ? 0 : 1,
          },
        },
      });
      this.scenePipelines.set(key, pipeline);
    }
    return pipeline;
  }

  private sceneBindGroup(
    target: RenderTarget,
    mode: RockMode,
    kernel: KernelName,
  ): GPUBindGroup {
    const precision = KERNEL_VARIANTS[kernel].precision;
    const key = `${mode}:${precision}`;
    let bindGroup = target.sceneBindGroups.get(key);
    if (!bindGroup) {
      const buffers = this.network(mode).buffers.get(precision);
      bindGroup = this.device.createBindGroup({
        label: `scene ${key}`,
        layout: this.sceneLayout,
        entries: [
          {binding: 0, resource: target.view},
          {binding: 1, resource: {buffer: this.uniformBuffer}},
          {binding: 2, resource: {buffer: buffers.mlp}},
          {binding: 3, resource: {buffer: buffers.encoding}},
          {binding: 4, resource: target.sceneInfoView},
        ],
      });
      target.sceneBindGroups.set(key, bindGroup);
    }
    return bindGroup;
  }

  private writeUniforms(frame: FrameInput, target: RenderTarget): void {
    const data = this.uniformData;
    const layout = FRAME_UNIFORM_LAYOUT;
    data.set([target.width, target.height], layout.resolution);
    data[layout.time] = frame.timeSeconds;
    data[layout.tanHalfFovY] = frame.tanHalfFovY;
    data.set(frame.camera.position, layout.cameraPosition);
    data.set(frame.camera.forward, layout.cameraForward);
    data.set(frame.camera.right, layout.cameraRight);
    data.set(frame.camera.up, layout.cameraUp);
    data.set(frame.sunDirection, layout.sunDirection);
    this.device.queue.writeBuffer(this.uniformBuffer, 0, data);
  }
}
