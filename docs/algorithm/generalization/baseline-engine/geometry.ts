import type { Dungeon, Point, Room } from "./types.ts";
import clipping from "polygon-clipping";
import type { MultiPolygon, Polygon } from "polygon-clipping";
import { roomRings } from "./shapes.ts";
import { directions } from "./grid.ts";
import { key } from "./grid.ts";
import { passagePolygons } from "./passages.ts";
import { connectionPolygons } from "./connection-geometry.ts";
export interface Segment {
  a: Point;
  b: Point;
}
export function boundarySegments(floor: Point[]): Segment[] {
  const cells = new Set(floor.map(key));
  const rows = new Map<string, number[]>();
  const add = (axis: string, line: number, start: number) => {
    const k = axis + ":" + line;
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k)!.push(start);
  };
  for (const p of floor) {
    if (!cells.has(key({ x: p.x, y: p.y - 1 }))) add("h", p.y, p.x);
    if (!cells.has(key({ x: p.x, y: p.y + 1 }))) add("h", p.y + 1, p.x);
    if (!cells.has(key({ x: p.x - 1, y: p.y }))) add("v", p.x, p.y);
    if (!cells.has(key({ x: p.x + 1, y: p.y }))) add("v", p.x + 1, p.y);
  }
  const segments: Segment[] = [];
  for (const [k, values] of rows) {
    const [axis, n] = k.split(":"),
      line = Number(n),
      sorted = [...new Set(values)].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length; ) {
      const start = sorted[i];
      let end = start + 1;
      i++;
      while (i < sorted.length && sorted[i] === end) {
        end++;
        i++;
      }
      segments.push(
        axis === "h"
          ? { a: { x: start, y: line }, b: { x: end, y: line } }
          : { a: { x: line, y: start }, b: { x: line, y: end } },
      );
    }
  }
  return segments;
}
export const floorPath = (floor: Point[]) =>
  floor.map((p) => `M${p.x} ${p.y}h1v1h-1z`).join("");

export const roomPolygon = (r: Room): Polygon =>
  roomRings(r).map((ring) => ring.map((p) => [p.x, p.y]));
export const rectPolygon = (
  x: number,
  y: number,
  w: number,
  h: number,
): Polygon => [
  [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x, y],
  ],
];
export const polygonPath = (polygons: MultiPolygon | Polygon): string => {
  const multi =
    typeof polygons[0]?.[0]?.[0] === "number"
      ? [polygons as Polygon]
      : (polygons as MultiPolygon);
  return multi
    .flatMap((poly) =>
      poly.map(
        (ring) =>
          ring
            .map(
              (p, i) =>
                `${i ? "L" : "M"}${+p[0].toFixed(4)} ${+p[1].toFixed(4)}`,
            )
            .join("") + "Z",
      ),
    )
    .join("");
};
const geometryCache = new WeakMap<
  Dungeon,
  Map<string, { polygons: MultiPolygon; path: string; segments: Segment[] }>
>();
export function dungeonGeometry(d: Dungeon, stage = 4, showSecrets = true) {
  let cache = geometryCache.get(d);
  if (!cache) {
    cache = new Map();
    geometryCache.set(d, cache);
  }
  const signature = stage + ":" + showSecrets;
  if (cache.has(signature)) return cache.get(signature)!;
  const visible = new Set(
    d.rooms.filter((r) => showSecrets || !r.secret).map((r) => r.id),
  );
  const shapes: Polygon[] = d.rooms
    .filter(
      (r) =>
        visible.has(r.id) &&
        (!d.planner ||
          stage > 0 ||
          r.spaceType === "circulation" ||
          (d.program && r.access === "public") ||
          ["entry", "hall hub", "terminal encounter"].includes(r.motif ?? "")),
    )
    .map(roomPolygon);
  for (const e of d.connections) {
    if (
      (d.planner ? stage <= 1 : stage === 0) ||
      (stage === 1 && e.kind === "loop") ||
      !visible.has(e.from) ||
      !visible.has(e.to)
    )
      continue;
    if (e.type !== "junction") shapes.push(...connectionPolygons(e));
  }
  const polygons = shapes.length
    ? clipping.union(shapes[0], ...shapes.slice(1))
    : [];
  const segments: Segment[] = polygons.flatMap((poly) =>
    poly.flatMap((ring) =>
      ring.slice(1).map((p, i) => ({
        a: { x: ring[i][0], y: ring[i][1] },
        b: { x: p[0], y: p[1] },
      })),
    ),
  );
  const result = { polygons, path: polygonPath(polygons), segments };
  cache.set(signature, result);
  return result;
}
const waterCache = new WeakMap<Dungeon, string>();
export function waterPath(d: Dungeon): string {
  if (waterCache.has(d)) return waterCache.get(d)!;
  if (!d.water.length) return "";
  const cells = d.water.map((p) => rectPolygon(p.x, p.y, 1, 1)),
    polygons = clipping.union(cells[0], ...cells.slice(1));
  // Chaikin subdivision rounds the quantile contour, preserving closed shoreline rings.
  const smoothed: MultiPolygon = polygons.map((poly) =>
    poly.map((ring) => {
      let points = ring.slice(0, -1);
      for (let pass = 0; pass < 2; pass++)
        points = points.flatMap((a, i) => {
          const b = points[(i + 1) % points.length];
          return [
            [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
            [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
          ] as [number, number][];
        });
      return [...points, points[0]];
    }),
  );
  const path = polygonPath(smoothed);
  waterCache.set(d, path);
  return path;
}
