export interface AntSettings {
  antCount: number;
  moveSpeed: number;
  maxLifetime: number;
  pheromoneDropDuration: number;
  pheromoneStrength: number;
  wanderStrength: number;
  steerStrength: number;
  obstacleAvoidStrength: number;
  useAntMan: boolean;
}

export const DEFAULT_ANT_SETTINGS: AntSettings = {
  antCount: 500,
  moveSpeed: 3.0,
  maxLifetime: 60.0,
  pheromoneDropDuration: 40.0,
  pheromoneStrength: 4.0,
  wanderStrength: 1.0,
  steerStrength: 8.0,
  obstacleAvoidStrength: 12.0,
  useAntMan: false,
};