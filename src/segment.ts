import * as THREE from 'three';
import RAPIER from '@dimforge/rapier2d-compat';
import { Entity, ColliderShape } from './entity';
import type { Engine } from './engine';
import type { Creature } from './creature';
import type { BodyPartTypes } from './bodypart';
import { GRAVITY, groups, Layer, mul, sub } from './physics';
import segmentVert from './shaders/segment-vert.glsl?raw';
import segmentFrag from './shaders/segment-frag.glsl?raw';

const NORMAL_Z_COMPONENT = 0.35;

export interface SegmentOptions {
  x: number;
  y: number;
  shape: ColliderShape;
  rotation?: number;
  color?: THREE.ColorRepresentation;
  density?: number;
  restitution?: number;
  friction?: number;
  angularDamping?: number;
  bodypart?: BodyPartTypes;
  flat?: boolean;
}

/**
 * body
 */
export class Segment extends Entity {
  readonly shape: ColliderShape;
  creature: Creature | null = null;
  bodypart: BodyPartTypes;

  constructor(engine: Engine, o: SegmentOptions) {
    super(engine);
    this.shape = o.shape;
    this.bodypart = o.bodypart ?? 'body';
    const color = o.color ?? 0x6699cc;

    const mesh = o.flat ? Entity.buildMesh(o.shape, color) : Segment.buildMesh(o.shape, color);
    mesh.position.z = 0.2;
    this.addMesh(mesh);

    this.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(o.x, o.y)
        .setRotation(o.rotation ?? 0)
        .setAngularDamping(o.angularDamping ?? 1.0),
    );

    const cd = Entity.buildCollider(o.shape);
    cd.setDensity(o.density ?? 1);
    cd.setRestitution(o.restitution ?? 0.2);
    cd.setFriction(o.friction ?? 1.0);
    // Default: PROP layer, collides with everything
    cd.setCollisionGroups(groups(Layer.PROP, 0xffff));

    this.createCollider(cd);
  }

  // fixedUpdate(_dt: number): void {
  //   super.fixedUpdate(_dt);
  //   this.suspend(_dt);
  // }

  suspend(dt: number, damping = 8, angdamp = 10, gravityScale = 0.94) {
    const force = mul(GRAVITY, gravityScale * dt * this.rigidBody.mass());
    const v = this.rigidBody.linvel();
    force.x += v.x * damping * dt * this.rigidBody.mass();
    force.y += v.y * damping * dt * this.rigidBody.mass();
    this.rigidBody.applyImpulse(sub({ x: 0, y: 0 }, force), true);
    const o = this.rigidBody.angvel();
    this.rigidBody.applyTorqueImpulse(
      -o * angdamp * dt * this.rigidBody.effectiveAngularInertia(),
      true,
    );
  }

  protected static override buildMesh(
    shape: ColliderShape,
    color: THREE.ColorRepresentation,
  ): THREE.Mesh {
    const { geometry, center } = buildShapeGeometry(shape);
    setOutwardNormals(geometry, center.x, center.y, NORMAL_Z_COMPONENT);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
      },
      vertexShader: segmentVert,
      fragmentShader: segmentFrag,
    });

    return new THREE.Mesh(geometry, material);
  }
}

function buildShapeGeometry(shape: ColliderShape): {
  geometry: THREE.BufferGeometry;
  center: { x: number; y: number };
} {
  switch (shape.type) {
    case 'circle':
      return {
        geometry: new THREE.CircleGeometry(shape.radius, 32),
        center: { x: 0, y: 0 },
      };
    case 'rect':
      return {
        geometry: new THREE.PlaneGeometry(shape.width, shape.height),
        center: { x: 0, y: 0 },
      };
    case 'polygon': {
      const s = new THREE.Shape(shape.vertices.map(([x, y]) => new THREE.Vector2(x, y)));
      let cx = 0;
      let cy = 0;
      if (shape.vertices.length > 0) {
        for (const [vx, vy] of shape.vertices) {
          cx += vx;
          cy += vy;
        }
        cx /= shape.vertices.length;
        cy /= shape.vertices.length;
      }
      return {
        geometry: new THREE.ShapeGeometry(s),
        center: { x: cx, y: cy },
      };
    }
  }
}

function setOutwardNormals(
  geometry: THREE.BufferGeometry,
  cx: number,
  cy: number,
  zComponent: number,
): void {
  const pos = geometry.getAttribute('position');
  const normals = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - cx;
    const dy = pos.getY(i) - cy;
    const radialLen = Math.hypot(dx, dy);

    if (radialLen > 1e-6) {
      const nx = dx / radialLen;
      const ny = dy / radialLen;
      const inv = 1 / Math.hypot(nx, ny, zComponent);
      normals[i * 3] = nx * inv;
      normals[i * 3 + 1] = ny * inv;
      normals[i * 3 + 2] = zComponent * inv;
    } else {
      normals[i * 3] = 0;
      normals[i * 3 + 1] = 0;
      normals[i * 3 + 2] = 1;
    }
  }

  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
}
