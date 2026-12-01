/// <reference types="@webgpu/types" />

import type ObjectManager from '../ObjectManager';
import type GameObject from '../gameobjects/GameObject';

// helpers
let activeScene: Scene | null = null;

export function setScene(scene: Scene): void {
  activeScene = scene;
}

export function getScene(): Scene {
  if (!activeScene) {
    throw new Error('Scene has not been initialized');
  }
  return activeScene;
}

export function clearScene(scene: Scene): void {
  if (activeScene === scene) activeScene = null;
}

export default abstract class Scene {
    private objectManagerRef: ObjectManager;

    constructor(objectManager: ObjectManager) {
        this.objectManagerRef = objectManager;
    }

    async setupScene(): Promise<void>
    {

    }

    updateScene(dt: number): void
    { dt; }

    destroyScene(): void
    { }


    // scene helpers
    get objectManager(): ObjectManager {
        return this.objectManagerRef;
    }

    spawnObject<T extends GameObject>(object: T): T {        
        return this.objectManagerRef.add(object);
    }

    destroyObject(object: GameObject): void {
        this.objectManagerRef.destroy(object);
    }
}



