import type { Point, Room, PassageQuality } from "./types.ts";
import type { Polygon } from "polygon-clipping";
import { inRing, inRoom } from "./shapes.ts";

export const PASSAGE_WIDTH = 1.6;
export const MAX_DETOUR = 1.35;
export const MAX_BENDS = 2;
export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);
export const unit = (a: Point, b: Point): Point => {
  const n = distance(a, b);
  return { x: (b.x - a.x) / n, y: (b.y - a.y) / n };
};
export function simplifyPath(path: Point[]): Point[] {
  const result: Point[] = [];
  for (const p of path) {
    if (result.length && distance(result.at(-1)!, p) < 1e-8) continue;
    while (result.length > 1) {
      const a = result.at(-2)!,
        b = result.at(-1)!,
        u = unit(a, b),
        v = unit(b, p);
      if (Math.abs(u.x - v.x) + Math.abs(u.y - v.y) > 1e-7) break;
      result.pop();
    }
    result.push({ ...p });
  }
  return result;
}
/** Sweep the actual centerline. Diagonal walls are continuous strips, never a stair-step drawing trick. */
export function passagePolygons(
  path: Point[],
  width = PASSAGE_WIDTH,
): Polygon[] {
  const half = width / 2,
    polygons: Polygon[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      v = unit(a, b),
      n = { x: -v.y * half, y: v.x * half };
    polygons.push([
      [
        [a.x + n.x, a.y + n.y],
        [b.x + n.x, b.y + n.y],
        [b.x - n.x, b.y - n.y],
        [a.x - n.x, a.y - n.y],
        [a.x + n.x, a.y + n.y],
      ],
    ]);
  }
  for (const p of path.slice(1, -1)) {
    const ring = Array.from(
      { length: 16 },
      (_, i) =>
        [
          p.x + half * Math.cos((i * Math.PI) / 8),
          p.y + half * Math.sin((i * Math.PI) / 8),
        ] as [number, number],
    );
    polygons.push([[...ring, ring[0]]]);
  }
  return polygons.map((poly) =>
    poly.map((ring) => ring.map(([x, y]) => [+x.toFixed(7), +y.toFixed(7)])),
  );
}
export function samplePassage(path: Point[], width = PASSAGE_WIDTH): Point[] {
  const rings = passagePolygons(path, width).map((poly) =>
    poly[0].map(([x, y]) => ({ x, y })),
  );
  const minX = Math.floor(Math.min(...path.map((p) => p.x)) - width),
    maxX = Math.ceil(Math.max(...path.map((p) => p.x)) + width),
    minY = Math.floor(Math.min(...path.map((p) => p.y)) - width),
    maxY = Math.ceil(Math.max(...path.map((p) => p.y)) + width);
  const cells: Point[] = [];
  for (let y = minY; y <= maxY; y++)
    for (let x = minX; x <= maxX; x++)
      if (rings.some((r) => inRing({ x: x + 0.5, y: y + 0.5 }, r)))
        cells.push({ x, y });
  return cells;
}
/** The first continuous boundary crossing along a departing segment. */
export function boundaryCrossing(a: Point, b: Point, room: Room): Point {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 32; i++) {
    const t = (lo + hi) / 2,
      p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    if (inRoom(p, room)) lo = t;
    else hi = t;
  }
  return {
    x: a.x + ((b.x - a.x) * (lo + hi)) / 2,
    y: a.y + ((b.y - a.y) * (lo + hi)) / 2,
  };
}
export function passageQuality(
  path: Point[],
  a: Room,
  b: Room,
  maxLength = 12,
): PassageQuality {
  const first = boundaryCrossing(path[0], path[1], a),
    last = boundaryCrossing(path.at(-1)!, path.at(-2)!, b),
    outside = [first, ...path.slice(1, -1), last];
  const length = outside
      .slice(1)
      .reduce((n, p, i) => n + distance(p, outside[i]), 0),
    directDistance = distance(first, last);
  return {
    length,
    directDistance,
    detourRatio: length / Math.max(0.01, directDistance),
    bends: path.length - 2,
    diagonalSegments: path
      .slice(1)
      .filter(
        (p, i) =>
          Math.abs(p.x - path[i].x) > 0.01 && Math.abs(p.y - path[i].y) > 0.01,
      ).length,
    lengthLimit: Math.min(
      maxLength,
      (1.5 * (Math.min(a.w, a.h) + Math.min(b.w, b.h))) / 2,
    ),
  };
}
