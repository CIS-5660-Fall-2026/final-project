import * as THREE from 'three';
import RAPIER from '@dimforge/rapier2d-compat';
import { Entity, flat } from './entity';
import type { Engine } from './engine';
import { Layer, groups } from './physics';

export class Terrain extends Entity {
  constructor(
    engine: Engine,
    x: number, // world position of terrain center (x)
    y: number, // world y of the baseline (height 0)
    width: number,
    heightFn: (x: number) => number, // x in local space, [-width/2, width/2]
    samples = 200,
    depth = 20, // how far the fill extends below the baseline (visual only)
    color: THREE.ColorRepresentation = 0x555b66,
  ) {
    super(engine);

    // sample the function at evenly spaced points
    const heights = new Float32Array(samples + 1);
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= samples; i++) {
      const lx = -width / 2 + (i / samples) * width;
      const h = heightFn(lx);
      heights[i] = h;
      pts.push(new THREE.Vector2(lx, h));
    }

    // visual: closed polygon (non-convex is fine, ShapeGeometry triangulates it)
    const shape = new THREE.Shape([
      new THREE.Vector2(-width / 2, -depth),
      ...pts,
      new THREE.Vector2(width / 2, -depth),
    ]);
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), flat(color));
    mesh.position.z = 0.05;
    this.addMesh(mesh);

    this.dontTick = true; // static, no sync needed
    this.graphics.position.set(x, y, 0);

    this.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y));
    this.createCollider(
      // scale.x = total width, scale.y = multiplier on the heights
      RAPIER.ColliderDesc.heightfield(heights, new RAPIER.Vector2(width, 1)).setCollisionGroups(
        groups(Layer.GROUND, 0xffff),
      ),
    );
  }
}
