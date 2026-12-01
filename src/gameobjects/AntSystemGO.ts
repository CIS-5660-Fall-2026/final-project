import { quat, mat4, vec3 } from 'gl-matrix';
import GameObject from './GameObject';
import ObjDrawable from '../drawables/ObjDrawable';
import InstancedTextureMaterial from '../materials/InstancedTextureMaterial';
import ComputeShader from '../compute/ComputeShader';
import { getDevice } from '../rendering/gpuDeviceRef';
import { getTime } from '../utils/time';
import * as Textures from '../utils/textures';
import PheromoneSystemGO, {
  MAX_PHEROMONES,
  PHEROMONE_GRID_X,
  PHEROMONE_GRID_Y,
  PHEROMONE_GRID_Z,
  PHEROMONE_CELL_SIZE,
  PHEROMONE_WORLD_HALF_X,
  PHEROMONE_WORLD_HALF_Z,
} from './pheromones/PheromoneSystemGO';

import antObj from '../assets/ant.obj?raw';
import antManObj from '../assets/antman.obj?raw';
import instancedAntShader from '../shaders/instancedant.wgsl?raw';
import antComputeShader from '../compute/antCompute.wgsl?raw';
import type FoodSystemGO from './FoodSystemGO';
import type ObstacleSystemGO from './ObstacleSystemGO';
import type { AntSettings } from '../types/AntSettings';

const MAX_ANTS = 10000;
const FLOATS_PER_INSTANCE = 20; // mat4x4 model (16) + vec4 color (4)
const ANT_STRIDE_FLOATS = 24;   // 96 bytes per Ant struct
const ANT_STRIDE_BYTES = ANT_STRIDE_FLOATS * 4;

export default class AntSystemGO extends GameObject {
  private instancedMaterial: InstancedTextureMaterial;
  private instanceData = new Float32Array(MAX_ANTS * FLOATS_PER_INSTANCE);

  private antCount = 0;
  private colonyPos = vec3.create();

  private moveSpeed = 3.0;
  private maxLifetime = 60.0;
  private pheromoneDropDuration = 40.0;
  private pheromoneStrength = 4.0;
  private wanderStrength = 1.0;
  private steerStrength = 8.0;
  private obstacleAvoidStrength = 12.0;

  // GPU buffers
  private paramsBuffer: GPUBuffer;
  private paramsData = new ArrayBuffer(96); // 24 x 4 bytes
  private paramsF32 = new Float32Array(this.paramsData);
  private paramsU32 = new Uint32Array(this.paramsData);

  private antsBuffer: GPUBuffer;
  //private foodsBuffer: GPUBuffer;
  //private foodActiveBuffer: GPUBuffer;

  private antCompute: ComputeShader;

  private pheromoneSystem: PheromoneSystemGO;
  private foodSystem: FoodSystemGO;
  private obstacleSystem: ObstacleSystemGO;

  private antObjDrawable: ObjDrawable;
  private antManObjDrawable: ObjDrawable;

  // tracking
  private antReadbackBuffer: GPUBuffer;
  private trackedAntIndex = -1;
  private isReadingAnt = false;
  private trackedAntMatrix: mat4 = mat4.create();

  setMoveSpeed(speed: number): void {
    this.moveSpeed = speed;
  }

  setMaxLifetime(seconds: number): void {
    this.maxLifetime = seconds;
  }

  setPheromoneDropDuration(seconds: number): void {
    this.pheromoneDropDuration = seconds;
  }

  setPheromoneStrength(strength: number): void {
    this.pheromoneStrength = strength;
  }

  setWanderStrength(strength: number): void {
    this.wanderStrength = strength;
  }

  setSteerStrength(strength: number): void {
    this.steerStrength = strength;
  }

  setObstacleAvoidStrength(strength: number): void {
    this.obstacleAvoidStrength = strength;
  }

  setColony(pos: vec3): void {
    vec3.copy(this.colonyPos, pos);
  }

  setAntCount(targetCount: number): void {
    const clamped = Math.max(0, Math.min(MAX_ANTS, Math.floor(targetCount)));
    if (clamped > this.antCount) {
      this.spawnAnts(clamped - this.antCount);
    } else {
      this.antCount = clamped;
      this.instancedMaterial.instanceCount = clamped;
    }
  }

  applySettings(settings: AntSettings): void {
    this.moveSpeed = settings.moveSpeed;
    this.maxLifetime = settings.maxLifetime;
    this.pheromoneDropDuration = settings.pheromoneDropDuration;
    this.pheromoneStrength = settings.pheromoneStrength;
    this.wanderStrength = settings.wanderStrength;
    this.steerStrength = settings.steerStrength;
    this.obstacleAvoidStrength = settings.obstacleAvoidStrength;
    this.setAntCount(settings.antCount);
  }

  private createComputeShader(): ComputeShader {
    return new ComputeShader(
      antComputeShader,
      [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 7, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 8, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      ],
      [
        { binding: 0, resource: { buffer: this.paramsBuffer } },
        { binding: 1, resource: { buffer: this.antsBuffer } },
        { binding: 2, resource: { buffer: this.instancedMaterial.instanceBuffer } },
        { binding: 3, resource: { buffer: this.pheromoneSystem.getGridBuffer() } },
        { binding: 4, resource: { buffer: this.foodSystem.getFoodsBuffer() } },
        { binding: 6, resource: { buffer: this.pheromoneSystem.getInstanceBuffer() } },
        { binding: 7, resource: { buffer: this.pheromoneSystem.getHeadBuffer() } },
        { binding: 8, resource: { buffer: this.obstacleSystem.getObstaclesBuffer() } },
      ],
    );
  }

  setToMan(): void {
    this.drawable = this.antManObjDrawable;
    const antManImage = Textures.getTexture('antMan');
    this.instancedMaterial = new InstancedTextureMaterial(
      this.instanceData,
      this.antCount,
      FLOATS_PER_INSTANCE,
      antManImage,
      instancedAntShader,
    );
    this.material = this.instancedMaterial;
    this.antCompute = this.createComputeShader();
  }

  setToAnt(): void {
    this.drawable = this.antObjDrawable;
    const antImage = Textures.getTexture('ant');
    this.instancedMaterial = new InstancedTextureMaterial(
      this.instanceData,
      this.antCount,
      FLOATS_PER_INSTANCE,
      antImage,
      instancedAntShader,
    );
    this.material = this.instancedMaterial;
    this.antCompute = this.createComputeShader();
  }

  constructor(
    pheromoneSystem: PheromoneSystemGO,
    foodSystem: FoodSystemGO,
    obstacleSystem: ObstacleSystemGO,
    colonyPos: vec3 = vec3.fromValues(0, 0, 0),
  ) {
    super(vec3.fromValues(0, 0, 0));
    this.pheromoneSystem = pheromoneSystem;
    this.foodSystem = foodSystem;
    this.obstacleSystem = obstacleSystem;

    vec3.copy(this.colonyPos, colonyPos);

    this.antObjDrawable = new ObjDrawable(antObj);
    this.antObjDrawable.create();
    
    this.antManObjDrawable = new ObjDrawable(antManObj);
    this.antManObjDrawable.create();
    
    this.drawable = this.antObjDrawable;
    this.setColor(vec3.fromValues(255 / 255, 66 / 255, 56 / 255));

    const antImage = Textures.getTexture('ant');
    this.instancedMaterial = new InstancedTextureMaterial(
      this.instanceData,
      0,
      FLOATS_PER_INSTANCE,
      antImage,
      instancedAntShader,
    );
    this.material = this.instancedMaterial;
    this.tag = 'ant_system';

    // SETUP COMPUTE SHADER
    const device = getDevice();

    this.paramsBuffer = device.createBuffer({
        size: 96,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });

    this.antsBuffer = device.createBuffer({
      size: MAX_ANTS * ANT_STRIDE_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });

    this.antReadbackBuffer = device.createBuffer({
      size: 16, // 4 floats: pos.xyz + rotationY
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });

    this.antCompute = this.createComputeShader();
  }

  spawnAnts(count: number, origin: vec3 = this.colonyPos): void {
    const toSpawn = Math.min(count, MAX_ANTS - this.antCount);
    if (toSpawn <= 0) return;

    const raw = new ArrayBuffer(toSpawn * ANT_STRIDE_BYTES);
    const f32 = new Float32Array(raw);
    const u32 = new Uint32Array(raw);

    for (let i = 0; i < toSpawn; i++) {
      const o = i * ANT_STRIDE_FLOATS;
      const angle = Math.random() * Math.PI * 2;
      const vx = Math.sin(angle) * this.moveSpeed;
      const vz = Math.cos(angle) * this.moveSpeed;

      f32[o + 0] = origin[0];
      f32[o + 1] = origin[1];
      f32[o + 2] = origin[2];
      f32[o + 3] = angle;

      f32[o + 4] = vx;
      f32[o + 5] = 0;
      f32[o + 6] = vz;
      u32[o + 7] = 0;

      f32[o + 8] = 0;
      f32[o + 9] = 0;
      f32[o + 10] = 0;
      f32[o + 11] = Math.random() * 0.5;

      f32[o + 12] = 0;
      f32[o + 13] = 0;
      f32[o + 14] = 0;
      f32[o + 15] = 0;

      f32[o + 16] = origin[0];
      f32[o + 17] = origin[1];
      f32[o + 18] = origin[2];
      f32[o + 19] = 0;

      f32[o + 20] = Math.random() * 5.0;
      u32[o + 21] = ((this.antCount + i + 1) * 747796405) >>> 0;
      u32[o + 22] = 1;
      u32[o + 23] = 0;
    }

    getDevice().queue.writeBuffer(
      this.antsBuffer,
      this.antCount * ANT_STRIDE_BYTES,
      raw,
    );

    this.antCount += toSpawn;
    this.instancedMaterial.instanceCount = this.antCount;
  }

  override start(): void {}

  override update(dt: number): void {
    if (this.antCount === 0) return;

    const device = getDevice();

    // Pack SimParams (80 bytes)
    this.paramsF32[0] = dt;
    this.paramsF32[1] = getTime().time;
    this.paramsU32[2] = this.antCount;
    this.paramsU32[3] = this.foodSystem.getFoodCount();

    this.paramsF32[4] = this.colonyPos[0];
    this.paramsF32[5] = this.colonyPos[1];
    this.paramsF32[6] = this.colonyPos[2];
    this.paramsF32[7] = this.pheromoneStrength;

    this.paramsU32[8] = PHEROMONE_GRID_X;
    this.paramsU32[9] = PHEROMONE_GRID_Y;
    this.paramsU32[10] = PHEROMONE_GRID_Z;
    this.paramsF32[11] = PHEROMONE_CELL_SIZE;

    this.paramsF32[12] = PHEROMONE_WORLD_HALF_X;
    this.paramsF32[13] = PHEROMONE_WORLD_HALF_Z;
    this.paramsU32[14] = MAX_PHEROMONES;
    this.paramsF32[15] = this.maxLifetime;

    this.paramsF32[16] = this.moveSpeed;
    this.paramsF32[17] = this.pheromoneSystem.getGridMax();
    this.paramsU32[18] = this.obstacleSystem.getObstacleCount();
    this.paramsF32[19] = this.pheromoneDropDuration;

    this.paramsF32[20] = this.wanderStrength;
    this.paramsF32[21] = this.steerStrength;
    this.paramsF32[22] = this.obstacleAvoidStrength;
    this.paramsF32[23] = 0.0; // padding

    device.queue.writeBuffer(this.paramsBuffer, 0, this.paramsData);

    const encoder = device.createCommandEncoder();
    this.antCompute.dispatch(encoder, this.antCount);

    const shouldRead =
      this.trackedAntIndex >= 0 &&
      this.trackedAntIndex < this.antCount &&
      !this.isReadingAnt;

    if (shouldRead) {
      encoder.copyBufferToBuffer(
        this.antsBuffer,
        this.trackedAntIndex * ANT_STRIDE_BYTES,
        this.antReadbackBuffer,
        0,
        16,
      );
    }

    device.queue.submit([encoder.finish()]);

    // Read back tracked ant position and rotation
    if (shouldRead) {
      this.isReadingAnt = true;
      this.antReadbackBuffer
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const f32 = new Float32Array(this.antReadbackBuffer.getMappedRange());
          const posX = f32[0];
          const posY = f32[1];
          const posZ = f32[2];
          const angle = f32[3];
          this.antReadbackBuffer.unmap();

          mat4.fromRotationTranslationScale(
            this.trackedAntMatrix,
            quat.setAxisAngle(quat.create(), [0, 1, 0], angle),
            [posX, posY, posZ],
            [1, 1, 1],
          );
          this.isReadingAnt = false;
        })
        .catch(() => {
          this.isReadingAnt = false;
        });
    }

    this.instancedMaterial.instanceCount = this.antCount;
  }

  setTrackedAnt(antIndex: number): void {
    this.trackedAntIndex = antIndex;
  }

  getAntModelMatrix(antIndex: number): mat4 {
    this.trackedAntIndex = antIndex;
    return this.trackedAntMatrix;
  }


}