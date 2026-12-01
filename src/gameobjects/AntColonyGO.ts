import { vec3 } from 'gl-matrix';
import GameObject from './GameObject';
import Cube from '../drawables/Cube';
import AntSystemGO from './AntSystemGO';
import PheromoneSystemGO from './pheromones/PheromoneSystemGO';
import FoodSystemGO from './FoodSystemGO';
import ObstacleSystemGO from './ObstacleSystemGO';

export default class AntColonyGO extends GameObject {
  colonyRadius = 1.5;
  antSystem: AntSystemGO | null = null;
  obstacleSystem: ObstacleSystemGO | null = null;
  pheromoneSystem: PheromoneSystemGO | null = null;
  foodSystem: FoodSystemGO | null = null;

  foodCollected = 0;

  constructor(position: vec3) {
    super(position);

    const cube = new Cube(vec3.fromValues(1, 1, 1), vec3.fromValues(0, 0, 0));
    cube.create();

    this.drawable = cube;
    this.tag = 'colony';
    this.collider = { type: 'sphere', radius: this.colonyRadius };

    this.setColor(vec3.fromValues(0.9, 0.5, 0.5));
  }

  override start(): void {
    this.pheromoneSystem = this.sceneRef?.spawnObject(new PheromoneSystemGO()) || null;
    if (!this.pheromoneSystem) {
      console.error('Failed to spawn PheromoneSystemGO');
      return;
    }
    this.foodSystem = this.sceneRef?.spawnObject(new FoodSystemGO()) || null;
    if (!this.foodSystem) {
      console.error('Failed to spawn FoodSystemGO');
      return;
    }
    this.obstacleSystem = this.sceneRef?.spawnObject(new ObstacleSystemGO()) || null;
    if (!this.obstacleSystem) {
      console.error('Failed to spawn ObstacleSystemGO');
      return;
    }

    this.antSystem = this.sceneRef?.spawnObject(
      new AntSystemGO(this.pheromoneSystem, this.foodSystem, this.obstacleSystem, this.position),
    ) || null;
  }

  override update(dt: number): void { dt;}

  spawnAnts(count: number): void {
    this.antSystem?.spawnAnts(count, this.position);
  }

  addCollectedFood(amount = 1): void {
    this.foodCollected += amount;
  }
}