import clipping from "polygon-clipping";
import type { MultiPolygon } from "polygon-clipping";
import type { Point } from "./types.ts";
import { inRing } from "./shapes.ts";

export function polygonBounds(polygons: MultiPolygon) {
  const points = polygons.flatMap((p) => p[0]);
  return {
    x: Math.floor(Math.min(...points.map((p) => p[0]))),
    y: Math.floor(Math.min(...points.map((p) => p[1]))),
    right: Math.ceil(Math.max(...points.map((p) => p[0]))),
    bottom: Math.ceil(Math.max(...points.map((p) => p[1]))),
  };
}
export function polygonContains(polygons: MultiPolygon): (p: Point) => boolean {
  const rings = polygons.map((poly) =>
    poly.map((ring) => ring.map(([x, y]) => ({ x, y }))),
  );
  return (q) =>
    rings.some(
      (poly) =>
        inRing(q, poly[0]) && !poly.slice(1).some((ring) => inRing(q, ring)),
    );
}
/** Sample the UNION, so internal joins cannot remove an entire row of navigation samples. */
export function sampleFloor(polygons: MultiPolygon): Point[] {
  const b = polygonBounds(polygons),
    inside = polygonContains(polygons),
    floor: Point[] = [];
  for (let y = b.y; y < b.bottom; y++)
    for (let x = b.x; x < b.right; x++)
      if (inside({ x: x + 0.5, y: y + 0.5 })) floor.push({ x, y });
  return floor;
}
function area(polygons: MultiPolygon): number {
  return polygons.reduce(
    (sum, poly) =>
      sum +
      poly.reduce(
        (total, ring, i) =>
          total +
          ((i ? -1 : 1) *
            Math.abs(
              ring
                .slice(1)
                .reduce(
                  (n, p, j) => n + ring[j][0] * p[1] - p[0] * ring[j][1],
                  0,
                ),
            )) /
            2,
        0,
      ),
    0,
  );
}
/** Global tile coordinates; partial tiles retain the actual clipped floor, including holes. */
export function exportTiles(polygons: MultiPolygon) {
  const b = polygonBounds(polygons),
    full: number[][] = [],
    partial: {
      x: number;
      y: number;
      coverage: number;
      polygons: MultiPolygon;
    }[] = [];
  for (let y = b.y; y < b.bottom; y++)
    for (let x = b.x; x < b.right; x++) {
      const clipped = clipping.intersection(polygons, [
        [
          [x, y],
          [x + 1, y],
          [x + 1, y + 1],
          [x, y + 1],
          [x, y],
        ],
      ]);
      const covered = area(clipped);
      if (covered < 1e-7) continue;
      if (covered > 1 - 1e-7) full.push([x, y]);
      else
        partial.push({
          x,
          y,
          coverage: +covered.toFixed(7),
          polygons: clipped.map((poly) =>
            poly.map((ring) =>
              ring.map(([px, py]) => [+px.toFixed(7), +py.toFixed(7)]),
            ),
          ),
        });
    }
  return { size: 1, origin: [0, 0], full, partial };
}
