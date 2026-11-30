import type { Point } from "./types.ts";
import { key } from "./grid.ts";
import { boundarySegments } from "./geometry.ts";
// Bridson (2007), 2D: spatial grid, active list, up to 30 annulus candidates.
export function poisson(
  width: number,
  height: number,
  radius: number,
  rng: () => number,
  cap = 16000,
): Point[] {
  const cell = radius / Math.SQRT2,
    cols = Math.ceil(width / cell),
    rows = Math.ceil(height / cell);
  const grid = new Int32Array(cols * rows).fill(-1),
    points: Point[] = [],
    active: number[] = [];
  function insert(p: Point) {
    grid[Math.floor(p.y / cell) * cols + Math.floor(p.x / cell)] =
      points.length;
    active.push(points.length);
    points.push(p);
  }
  insert({ x: rng() * width, y: rng() * height });
  while (active.length && points.length < cap) {
    const slot = Math.floor(rng() * active.length),
      p = points[active[slot]];
    let found = false;
    for (let k = 0; k < 30; k++) {
      const a = rng() * Math.PI * 2,
        r = radius * Math.sqrt(1 + 3 * rng()),
        q = { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
      if (q.x < 0 || q.y < 0 || q.x >= width || q.y >= height) continue;
      const cx = Math.floor(q.x / cell),
        cy = Math.floor(q.y / cell);
      let valid = true;
      for (
        let y = Math.max(0, cy - 2);
        y <= Math.min(rows - 1, cy + 2) && valid;
        y++
      )
        for (
          let x = Math.max(0, cx - 2);
          x <= Math.min(cols - 1, cx + 2);
          x++
        ) {
          const index = grid[y * cols + x];
          if (
            index >= 0 &&
            Math.hypot(q.x - points[index].x, q.y - points[index].y) < radius
          ) {
            valid = false;
            break;
          }
        }
      if (valid) {
        insert(q);
        found = true;
        break;
      }
    }
    if (!found) {
      active[slot] = active.at(-1)!;
      active.pop();
    }
  }
  return points;
}
export interface HatchSample extends Point {
  angle: number;
  distance: number;
}
export function hatchCenters(
  floor: Point[],
  density: number,
  rng: () => number,
  radius = 0.74,
): HatchSample[] {
  if (density <= 0 || !floor.length) return [];
  const cells = new Set(floor.map(key));
  const minX = Math.min(...floor.map((p) => p.x)) - 2,
    minY = Math.min(...floor.map((p) => p.y)) - 2;
  const width = Math.max(...floor.map((p) => p.x)) - minX + 3,
    height = Math.max(...floor.map((p) => p.y)) - minY + 3;
  const segments = boundarySegments(floor),
    result: HatchSample[] = [];
  // Sample one fixed dense field, then reveal a nested subset as density rises.
  // The layout and existing hatch clusters stay still while the slider changes.
  for (const local of poisson(width, height, radius, rng)) {
    const p = { x: local.x + minX, y: local.y + minY },
      roll = rng();
    if (cells.has(key({ x: Math.floor(p.x), y: Math.floor(p.y) }))) continue;
    let distance = Infinity,
      angle = 0;
    for (const { a, b } of segments) {
      const q = {
        x: Math.max(Math.min(a.x, b.x), Math.min(Math.max(a.x, b.x), p.x)),
        y: Math.max(Math.min(a.y, b.y), Math.min(Math.max(a.y, b.y), p.y)),
      };
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < distance) {
        distance = d;
        angle = Math.atan2(p.y - q.y, p.x - q.x);
      }
    }
    if (distance < 1.4 && roll < density * (1 - distance / 2.5))
      result.push({ ...p, angle, distance });
  }
  return result;
}
