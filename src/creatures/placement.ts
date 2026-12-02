import { mul, Vec2 } from '../physics';
import { ColliderShape } from '../entity';
import { Segment } from '../segment';

export function boundingRadius(shape: ColliderShape): number {
  switch (shape.type) {
    case 'rect':
      return Math.hypot(shape.width, shape.height) / 2;
    case 'polygon':
      return Math.max(...shape.vertices.map(([x, y]) => Math.hypot(x, y)));
    case 'circle':
      return shape.radius;
    default:
      throw new Error('unhandled shape');
  }
}

type V = [number, number];

export function localWidest(shape: ColliderShape): Vec2 {
  if (shape.type === 'circle') {
    return { x: shape.radius * 2, y: 0 };
  }
  const h = convexHull(shapeVertices(shape));
  const n = h.length;

  // Widest: farthest pair of hull points
  let best = -1;
  let widest = { x: 1, y: 0 };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = h[j][0] - h[i][0],
        dy = h[j][1] - h[i][1];
      const d = Math.hypot(dx, dy);
      if (d > best) {
        best = d;
        widest = { x: dx, y: dy };
      }
    }
  }
  return widest;
}

export function localThinnest(shape: ColliderShape): Vec2 {
  if (shape.type === 'circle') {
    return { x: 0, y: shape.radius * 2 };
  }
  const h = convexHull(shapeVertices(shape));
  const n = h.length;
  // Thinnest: for each edge normal, measure the extent of the hull along it
  let minW = Infinity;
  let thinnest = { x: 0, y: 1 };
  for (let i = 0; i < n; i++) {
    const a = h[i],
      b = h[(i + 1) % n];
    const ex = b[0] - a[0],
      ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    const nx = -ey / len,
      ny = ex / len;
    let lo = Infinity,
      hi = -Infinity;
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

function l2w(seg: Segment, f: (a: ColliderShape) => Vec2): Vec2 {
  const e = f(seg.shape);
  const r = seg.rigidBody.rotation();
  const c = Math.cos(r),
    s = Math.sin(r);
  const rot = (v: Vec2): Vec2 => ({ x: v.x * c - v.y * s, y: v.x * s + v.y * c });
  return rot(e);
}

export function worldWidest(seg: Segment): Vec2 {
  return l2w(seg, localWidest);
}
export function worldThinnest(seg: Segment): Vec2 {
  return l2w(seg, localThinnest);
}

export function localSupportPoint(shape: ColliderShape, dir: Vec2): Vec2 {
  if (shape.type === 'circle') {
    const len = Math.hypot(dir.x, dir.y) || 1;
    return {
      x: (dir.x / len) * shape.radius,
      y: (dir.y / len) * shape.radius,
    };
  }

  const vertices = shapeVertices(shape);

  let maxDot = -Infinity;
  for (const [x, y] of vertices) {
    maxDot = Math.max(maxDot, x * dir.x + y * dir.y);
  }

  // Average vertices on the supporting edge.
  const eps = 1e-6;
  const points = vertices.filter(([x, y]) => maxDot - (x * dir.x + y * dir.y) < eps);

  return {
    x: points.reduce((s, p) => s + p[0], 0) / points.length,
    y: points.reduce((s, p) => s + p[1], 0) / points.length,
  };
}

export function worldSupportPoint(seg: Segment, dir: Vec2): Vec2 {
  const angle = seg.rigidBody.rotation();
  const c = Math.cos(angle);
  const s = Math.sin(angle);

  // Rotate direction into local space.
  const localDir = {
    x: dir.x * c + dir.y * s,
    y: -dir.x * s + dir.y * c,
  };

  const p = localSupportPoint(seg.shape, localDir);
  const pos = seg.rigidBody.translation();

  // Rotate support point back into world space.
  return {
    x: pos.x + p.x * c - p.y * s,
    y: pos.y + p.x * s + p.y * c,
  };
}
// - - - - --  -Helpers X- - - -

function shapeVertices(shape: ColliderShape): V[] {
  switch (shape.type) {
    case 'rect': {
      const w = shape.width / 2,
        h = shape.height / 2; // drop the /2 if these are already half-extents
      return [
        [-w, -h],
        [w, -h],
        [w, h],
        [-w, h],
      ];
    }
    case 'polygon':
      return shape.vertices;
    default:
      throw new Error('unhandled shape');
  }
}

function convexHull(pts: V[]): V[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: V, a: V, b: V) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: V[] = [];
  for (const pt of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0)
      lower.pop();
    lower.push(pt);
  }
  const upper: V[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const pt = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0)
      upper.pop();
    upper.push(pt);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}
