import * as THREE from 'three';
import RAPIER from '@dimforge/rapier2d-compat';
import { Entity, ColliderShape } from './entity';
import type { Engine } from './engine';
import { Layer, groups } from './physics';

export interface GroundOptions {
  x: number;
  y: number;
  shape: ColliderShape;
  rotation?: number;
  color?: THREE.ColorRepresentation;
  friction?: number;
  restitution?: number;
}

export class Ground extends Entity {
  constructor(engine: Engine, o: GroundOptions) {
    super(engine);

    const g = Math.random()*0.2 + 0.88
    const mesh = Ground.buildMesh(o.shape, o.color ?? new THREE.Color(g,g,g));
    mesh.position.z = 0.05;
    this.addMesh(mesh);

    // static: sync() is skipped, so place the graphics once here
    this.dontTick = true;
    this.graphics.position.set(o.x, o.y, 0);
    this.graphics.rotation.z = o.rotation ?? 0;

    this.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(o.x, o.y)
        .setRotation(o.rotation ?? 0),
    );

    const cd = Ground.buildCollider(o.shape);
    cd.setFriction(o.friction ?? 1.0);
    cd.setRestitution(o.restitution ?? 0.0);
    cd.setCollisionGroups(groups(Layer.GROUND, 0xffff));
    this.createCollider(cd);
  }

  lifeTime = 0;
  fixedUpdate(_dt: number): void {
    this.lifeTime += _dt;
    if (this.engine.inputs.justPressed('f')) {
      this.dispose();
    }
  }
}
