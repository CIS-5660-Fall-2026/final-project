import { vec3 } from 'gl-matrix';
import GameObject from './GameObject';
import InstancedMaterial from '../materials/InstancedMaterial';
import ComputeShader from '../compute/ComputeShader';
import { getDevice } from '../rendering/gpuDeviceRef';
import Cube from '../drawables/Cube';

import obstacleComputeShader from '../compute/obstacleCompute.wgsl?raw';

export const MAX_OBSTACLES = 10000;
const FLOATS_PER_INSTANCE = 8; // vec4(x, y, z, scale) + vec4(r, g, b, a)

export default class ObstacleSystemGO extends GameObject {
  private instanceData = new Float32Array(MAX_OBSTACLES * FLOATS_PER_INSTANCE);
  private instancedMaterial: InstancedMaterial;

  private obstacleCount = 0;
  private obstacleScale = 1.0;

  // GPU buffers
  private obstaclesBuffer: GPUBuffer;
  //private obstacleActiveBuffer: GPUBuffer;
  private obstacleIndirectBuffer: GPUBuffer;

  private paramsBuffer: GPUBuffer;
  private paramsData = new ArrayBuffer(16);
  private paramsU32 = new Uint32Array(this.paramsData);
  private paramsF32 = new Float32Array(this.paramsData);

  private zeroU32 = new Uint32Array([0]);
  private obstacleCompute: ComputeShader;

  constructor() {
    super(vec3.fromValues(0, 0, 0));

    // Subdivision 1 (80 tris) keeps instanced food fast
    const cube = new Cube(vec3.fromValues(1, 1, 1), vec3.fromValues(0, 0, 0));
    cube.create();
    this.drawable = cube;

    this.instancedMaterial = new InstancedMaterial(
      this.instanceData,
      MAX_OBSTACLES,
      FLOATS_PER_INSTANCE,
    );
    this.setMaterial(this.instancedMaterial);
    this.tag = 'obstacle_system';

    const device = getDevice();

    this.obstaclesBuffer = device.createBuffer({
      size: MAX_OBSTACLES * 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });

    // this.obstacleActiveBuffer = device.createBuffer({
    //   size: MAX_OBSTACLES * 4,
    //   usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    // });

    this.paramsBuffer = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    this.obstacleIndirectBuffer = device.createBuffer({
      size: 20,
      usage:
        GPUBufferUsage.INDIRECT |
        GPUBufferUsage.STORAGE |
        GPUBufferUsage.COPY_DST,
    });

    const initialIndirect = new Uint32Array([cube.indexCount, 0, 0, 0, 0]);
    device.queue.writeBuffer(this.obstacleIndirectBuffer, 0, initialIndirect);

    this.obstacleCompute = new ComputeShader(
      obstacleComputeShader,
      [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        // { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
      [
        { binding: 0, resource: { buffer: this.paramsBuffer } },
        { binding: 1, resource: { buffer: this.obstaclesBuffer } },
        // { binding: 2, resource: { buffer: this.obstacleActiveBuffer } },
        { binding: 2, resource: { buffer: this.instancedMaterial.instanceBuffer } },
        { binding: 3, resource: { buffer: this.obstacleIndirectBuffer } },
      ],
    );
  }

  getObstaclesBuffer(): GPUBuffer {
    return this.obstaclesBuffer;
  }

  // getObstacleActiveBuffer(): GPUBuffer {
  //   return this.obstacleActiveBuffer;
  // }

  getObstacleCount(): number {
    return this.obstacleCount;
  }

  addObstacle(position: vec3): void {
    if (this.obstacleCount >= MAX_OBSTACLES) return;

    const raw = new ArrayBuffer(32);
    const f32 = new Float32Array(raw);
    const u32 = new Uint32Array(raw);

    f32[0] = position[0];
    f32[1] = position[1];
    f32[2] = position[2];
    u32[3] = 1; // activated
    f32[4] = 0.5; // extents.x
    f32[5] = 0.5; // extents.y
    f32[6] = 0.5; // extents.z
    f32[7] = 0; // pad2

    getDevice().queue.writeBuffer(this.obstaclesBuffer, this.obstacleCount * 32, raw);
    this.obstacleCount++;
  }

  setObstacles(positions: vec3[]): void {
    const count = Math.min(positions.length, MAX_OBSTACLES);
    this.obstacleCount = count;
    if (count === 0) return;

    const obstacleData = new Float32Array(count * 8); // position + extents
    const activeData = new Uint32Array(count);

    for (let i = 0; i < count; i++) {
      obstacleData[i * 8 + 0] = positions[i][0];
      obstacleData[i * 8 + 1] = positions[i][1];
      obstacleData[i * 8 + 2] = positions[i][2];
      obstacleData[i * 8 + 3] = 1; // active
      obstacleData[i * 8 + 4] = 0.5;
      obstacleData[i * 8 + 5] = 0.5;
      obstacleData[i * 8 + 6] = 0.5;
      obstacleData[i * 8 + 7] = 0;
      activeData[i] = 1;
    }

    const device = getDevice();
    device.queue.writeBuffer(this.obstaclesBuffer, 0, obstacleData);
   // device.queue.writeBuffer(this.obstacleActiveBuffer, 0, activeData);
  }

  override start(): void {}

  override update(_dt: number): void {
    _dt;
    const device = getDevice();

    // Always reset indirect instanceCount so empty food draws 0 instances
    device.queue.writeBuffer(this.obstacleIndirectBuffer, 4, this.zeroU32);

    if (this.obstacleCount === 0) return;

    // set the obstacle count and obstacle scale for the compute shader (positions 2 and 3 are padding)
    this.paramsU32[0] = this.obstacleCount;
    this.paramsF32[1] = this.obstacleScale;
    this.paramsU32[2] = 0;
    this.paramsU32[3] = 0;
    device.queue.writeBuffer(this.paramsBuffer, 0, this.paramsData);

    const encoder = device.createCommandEncoder();
    this.obstacleCompute.dispatch(encoder, this.obstacleCount);
    device.queue.submit([encoder.finish()]);
  }

  override draw(pass: GPURenderPassEncoder): void {
    if (this.drawable) {
      this.drawable.drawIndirect(pass, this.obstacleIndirectBuffer, 0);
    }
  }
}