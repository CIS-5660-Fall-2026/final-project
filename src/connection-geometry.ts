import clipping from "polygon-clipping";
import type { Polygon } from "polygon-clipping";
import type { Connection, Curve, Point } from "./types.ts";
import { curveOutline, curveSamples } from "./curves.ts";
import { passagePolygons, samplePassage } from "./passages.ts";
import { sampleFloor } from "./tiles.ts";

type Route = Pick<Connection, "path" | "width" | "curves">;
export function sampledCurvePath(curves: Curve[], width = 2): Point[] {
  const points: Point[] = [];
  for (const curve of curves)
    for (const p of curveSamples(curve, width))
      if (!points.length || Math.hypot(p.x - points.at(-1)!.x, p.y - points.at(-1)!.y) > 1e-7)
        points.push({ x: +p.x.toFixed(7), y: +p.y.toFixed(7) });
  return points;
}
/** Both the floor and collision audit use offset circles, rather than smoothing raster cells. */
export function connectionPolygons(e: Route): Polygon[] {
  if (!e.curves) return passagePolygons(e.path, e.width);
  return e.curves.map((c) => {
    const ring = curveOutline(c, e.width).map((p): [number,number] => [+p.x.toFixed(7), +p.y.toFixed(7)]);
    return [[...ring, ring[0]]];
  });
}
export function connectionCells(e: Route): Point[] {
  if (!e.curves) return samplePassage(e.path, e.width);
  const polygons = connectionPolygons(e);
  return sampleFloor(clipping.union(polygons[0], ...polygons.slice(1)));
}
