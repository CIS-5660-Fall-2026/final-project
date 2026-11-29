/**
 * Draws instanced grass blades over the ray-marched scene. Blades are hidden
 * behind scene surfaces by comparing distances with the scene pass output, and
 * rendered with 4x MSAA because thin triangles alias badly at reduced resolution.
 */

import {createShaderModule} from './gpu/shader';
import commonSource from './shaders/common.wgsl?raw';
import grassSource from './shaders/grass.wgsl?raw';
import noiseSource from './shaders/noise.wgsl?raw';
import skySource from './shaders/sky.wgsl?raw';
import terrainSource from './shaders/terrain.wgsl?raw';

// 400^2 = 160k blades over a 56 m square around the camera.
// 400^2 = 16 万根草，覆盖相机周围 56 米见方的区域。
const GRASS_GRID = 400;
const VERTICES_PER_BLADE = 3;
const SAMPLE_COUNT = 4;
const COLOR_FORMAT: GPUTextureFormat = 'rgba16float';
const DEPTH_FORMAT: GPUTextureFormat = 'depth24plus';

export interface GrassTargets {
  /** Premultiplied grass color with coverage in alpha, for the blit pass. */
  readonly resolvedView: GPUTextureView;
  readonly multisampledView: GPUTextureView;
  readonly depthView: GPUTextureView;
  readonly bindGroup: GPUBindGroup;
  destroy(): void;
}

export class GrassPass {
  private readonly device: GPUDevice;
  private readonly uniformBuffer: GPUBuffer;
  private readonly layout: GPUBindGroupLayout;
  private readonly pipeline: GPURenderPipeline;

  /** `uniformBuffer` holds FrameUniforms (common.wgsl). */
  constructor(device: GPUDevice, uniformBuffer: GPUBuffer) {
    this.device = device;
    this.uniformBuffer = uniformBuffer;
    this.layout = device.createBindGroupLayout({
      label: 'grass',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: {type: 'uniform'},
        },
        {
          binding: 1,
          visibility: GPUShaderStage.FRAGMENT,
          texture: {sampleType: 'unfilterable-float'},
        },
      ],
    });
    const module = createShaderModule(device, 'grass', [
      commonSource,
      noiseSource,
      terrainSource,
      skySource,
      grassSource,
    ]);
    this.pipeline = device.createRenderPipeline({
      label: 'grass',
      layout: device.createPipelineLayout({bindGroupLayouts: [this.layout]}),
      vertex: {
        module,
        entryPoint: 'grassVertex',
        constants: {GRASS_GRID},
      },
      fragment: {
        module,
        entryPoint: 'grassFragment',
        targets: [{format: COLOR_FORMAT}],
      },
      // Blades are seen from both sides.
      primitive: {topology: 'triangle-list', cullMode: 'none'},
      depthStencil: {
        format: DEPTH_FORMAT,
        depthWriteEnabled: true,
        depthCompare: 'less',
      },
      multisample: {count: SAMPLE_COUNT},
    });
  }

  /** `sceneInfo` is the scene pass's distance/visibility texture (rg32float). */
  createTargets(
    width: number,
    height: number,
    sceneInfo: GPUTextureView,
  ): GrassTargets {
    const texture = (
      label: string,
      format: GPUTextureFormat,
      sampleCount: number,
      usage: number,
    ) =>
      this.device.createTexture({
        label,
        size: [width, height],
        format,
        sampleCount,
        usage,
      });
    const multisampled = texture(
      'grass MSAA',
      COLOR_FORMAT,
      SAMPLE_COUNT,
      GPUTextureUsage.RENDER_ATTACHMENT,
    );
    const resolved = texture(
      'grass resolved',
      COLOR_FORMAT,
      1,
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    );
    const depth = texture(
      'grass depth',
      DEPTH_FORMAT,
      SAMPLE_COUNT,
      GPUTextureUsage.RENDER_ATTACHMENT,
    );
    return {
      resolvedView: resolved.createView(),
      multisampledView: multisampled.createView(),
      depthView: depth.createView(),
      bindGroup: this.device.createBindGroup({
        label: 'grass',
        layout: this.layout,
        entries: [
          {binding: 0, resource: {buffer: this.uniformBuffer}},
          {binding: 1, resource: sceneInfo},
        ],
      }),
      destroy: () => {
        multisampled.destroy();
        resolved.destroy();
        depth.destroy();
      },
    };
  }

  /**
   * Always clears the targets, so the blit sees no grass when `enabled` is
   * false; draws the blades only when it is true.
   */
  encode(
    encoder: GPUCommandEncoder,
    targets: GrassTargets,
    enabled: boolean,
    timestampWrites: GPURenderPassTimestampWrites | undefined,
  ): void {
    const pass = encoder.beginRenderPass({
      label: 'grass',
      colorAttachments: [
        {
          view: targets.multisampledView,
          resolveTarget: targets.resolvedView,
          loadOp: 'clear',
          storeOp: 'discard',
          clearValue: [0, 0, 0, 0],
        },
      ],
      depthStencilAttachment: {
        view: targets.depthView,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
        depthClearValue: 1,
      },
      timestampWrites,
    });
    if (enabled) {
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, targets.bindGroup);
      pass.draw(VERTICES_PER_BLADE, GRASS_GRID * GRASS_GRID);
    }
    pass.end();
  }
}
