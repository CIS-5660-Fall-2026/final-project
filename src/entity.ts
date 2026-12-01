import * as THREE from 'three';
import RAPIER, { RigidBodyDesc } from '@dimforge/rapier2d-compat';
import type { Engine, Ticks } from './engine';
import { groups, Layer, mul, Vec2 } from './physics';

export type ColliderShape =
  | { type: 'circle'; radius: number }
  | { type: 'rect'; width: number; height: number }
  | { type: 'polygon'; vertices: [number, number][] };

export const flat = (color: THREE.ColorRepresentation) => new THREE.MeshBasicMaterial({ color });

/**
 * object is a group of meshes to render.
 * ownedBodies is th elist of rigidbodies associated.
 * AddBody
 */
export abstract class Entity implements Ticks {
  readonly graphics = new THREE.Group();
  protected rb: RAPIER.RigidBody;
  protected collider: RAPIER.Collider;
  public dontTick: boolean = false;

  constructor(protected readonly engine: Engine) {}

  protected get world() {
    return this.engine.physics.world;
  }
  get rigidBody() {
    return this.rb;
  }
  protected createRigidBody(desc: RAPIER.RigidBodyDesc) {
    const body = this.world.createRigidBody(desc);
    body.userData = this;
    this.rb = body;
  }

  protected createCollider(desc: RAPIER.ColliderDesc, rbdesc: RAPIER.RigidBodyDesc | null = null) {
    if (rbdesc) {
      this.createRigidBody(rbdesc);
    }
    if (!this.rb) {
      throw new Error('RigidBody not initialized yet!');
    }
    this.collider = this.world.createCollider(desc, this.rb);
  }

  setCollisionGroup(memberBit: number, filterMask: number) {
    this.collider.setCollisionGroups(groups(memberBit, filterMask));
  }

  /** Add a THREE.Object3D to the current graphics of this object. */
  protected addMesh(mesh: THREE.Object3D) {
    this.graphics.add(mesh);
  }

  fixedUpdate(_dt: number): void {}

  static from(body: RAPIER.RigidBody | null | undefined): Entity | null {
    const data = body?.userData;
    return data instanceof Entity ? data : null;
  }

  /** syncs 3js visuals to physics */
  sync() {
    if (this.dontTick) {
      return;
    }
    const t = this.rb.translation();
    this.graphics.position.set(t.x, t.y, this.graphics.position.z);
    this.graphics.rotation.z = this.rb.rotation();
  }

  /** destroy all rigidbodies */
  dispose(): void {
    this.dontTick = true;
    this.graphics!.clear();
    if (this.rb) {
      this.world.removeRigidBody(this.rb);
      this.rb = null;
    }
  }

  protected static buildMesh(shape: ColliderShape, color: THREE.ColorRepresentation): THREE.Mesh {
    switch (shape.type) {
      case 'circle':
        return new THREE.Mesh(new THREE.CircleGeometry(shape.radius, 32), flat(color));
      case 'rect':
        return new THREE.Mesh(new THREE.PlaneGeometry(shape.width, shape.height), flat(color));
      case 'polygon': {
        const s = new THREE.Shape(shape.vertices.map(([x, y]) => new THREE.Vector2(x, y)));
        return new THREE.Mesh(new THREE.ShapeGeometry(s), flat(color));
      }
    }
  }

  protected static buildCollider(shape: ColliderShape): RAPIER.ColliderDesc {
    switch (shape.type) {
      case 'circle':
        return RAPIER.ColliderDesc.ball(shape.radius);
      case 'rect':
        return RAPIER.ColliderDesc.cuboid(shape.width / 2, shape.height / 2);
      case 'polygon': {
        const pts = new Float32Array(shape.vertices.flat());
        const desc = RAPIER.ColliderDesc.convexHull(pts);
        if (!desc) throw new Error('Failed to build convex hull from vertices');
        return desc;
      }
    }
  }
}




// - - - - - -- -  Collision shape helper functions - - - - -- - - - - - - - -





export function boundingRadius(shape: ColliderShape): number {
  switch (shape.type) {
    case 'rect':
      return Math.hypot(shape.width, shape.height) / 2;
    case 'polygon':
      return Math.max(...shape.vertices.map(([x, y]) => Math.hypot(x, y)));
    case 'circle': return shape.radius;
    default:
      throw new Error('unhandled shape');
  }
}

type V = [number, number];

export function colliderHull(c: RAPIER.Collider): V[] {
  const s = c.shape;
  switch (s.type) {
    case RAPIER.ShapeType.ConvexPolygon: {
      const v = (s as RAPIER.ConvexPolygon).vertices; // [x0,y0,x1,y1,...]
      const out: V[] = [];
      for (let i = 0; i < v.length; i += 2) out.push([v[i], v[i + 1]]);
      return out;
    }
    case RAPIER.ShapeType.Cuboid: {
      const { x, y } = (s as RAPIER.Cuboid).halfExtents;
      return [[-x, -y], [x, -y], [x, y], [-x, y]];
    }
    default:
      throw new Error('unhandled shape type ' + s.type);
  }
}

function shapeVertices(shape: ColliderShape): V[] {
  switch (shape.type) {
    case 'rect': {
      const w = shape.width / 2, h = shape.height / 2; // drop the /2 if these are already half-extents
      return [[-w, -h], [w, -h], [w, h], [-w, h]];
    }
    case 'polygon':
      return shape.vertices;
    default:
      throw new Error('unhandled shape');
  }
}

function convexHull(pts: V[]): V[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: V, a: V, b: V) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: V[] = [];
  for (const pt of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
    lower.push(pt);
  }
  const upper: V[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const pt = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
    upper.push(pt);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function localWidest(shape: ColliderShape): Vec2 {
  const h = convexHull(shapeVertices(shape));
  const n = h.length;

  // Widest: farthest pair of hull points
  let best = -1;
  let widest = { x: 1, y: 0 };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = h[j][0] - h[i][0], dy = h[j][1] - h[i][1];
      const d = Math.hypot(dx, dy);
      if (d > best) {
        best = d;
        widest = { x: dx, y: dy };
      }
    }
  }
  return widest
}

export function localThinnest(shape: ColliderShape): Vec2 {
  const h = convexHull(shapeVertices(shape));
  const n = h.length;
  // Thinnest: for each edge normal, measure the extent of the hull along it
  let minW = Infinity;
  let thinnest = { x: 0, y: 1 };
  for (let i = 0; i < n; i++) {
    const a = h[i], b = h[(i + 1) % n];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    const nx = -ey / len, ny = ex / len;
    let lo = Infinity, hi = -Infinity;
    for (const [x, y] of h) {
      const d = x * nx + y * ny;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    if (hi - lo < minW) {
      minW = hi - lo;
      thinnest = { x: nx, y: ny };
    }
  }
  return mul(thinnest, minW);
}