import type { Curve, Point } from "./types.ts";

export const add = (a: Point, b: Point, scale = 1): Point => ({
  x: a.x + b.x * scale,
  y: a.y + b.y * scale,
});
export const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const direction = (a: Point, b: Point): Point => {
  const n = length(a, b);
  return { x: (b.x - a.x) / n, y: (b.y - a.y) / n };
};
export const left = (v: Point): Point => ({ x: -v.y, y: v.x });
export const curveLength = (c: Curve) =>
  c.kind === "line" ? length(c.a, c.b) : Math.abs(c.sweep) * c.radius;
export function curvePoint(c: Curve, t: number): Point {
  if (c.kind === "line")
    return add(c.a, { x: c.b.x - c.a.x, y: c.b.y - c.a.y }, t);
  const a = c.start + c.sweep * t;
  return add(c.center, { x: Math.cos(a), y: Math.sin(a) }, c.radius);
}
export function curveTangent(c: Curve, t: number): Point {
  if (c.kind === "line") return direction(c.a, c.b);
  const a = c.start + c.sweep * t,
    s = Math.sign(c.sweep);
  return { x: -Math.sin(a) * s, y: Math.cos(a) * s };
}
/** Tessellation is bounded by 0.015 map units at the outside wall, independent of zoom. */
export function curveSamples(c: Curve, width = 0): Point[] {
  const steps =
    c.kind === "line"
      ? 1
      : Math.max(
          2,
          Math.ceil(
            Math.abs(c.sweep) /
              (2 * Math.acos(1 - 0.015 / (c.radius + width / 2))),
          ),
        );
  return Array.from({ length: steps + 1 }, (_, i) => curvePoint(c, i / steps));
}
/** Exact offset construction: circular walls retain constant width instead of smoothing a grid. */
export function curveOutline(c: Curve, width: number): Point[] {
  if (c.kind === "line") {
    const t = curveTangent(c, 0),
      n = left(t),
      a = add(c.a, t, -(c.capStart ?? 0)),
      b = add(c.b, t, c.capEnd ?? 0);
    return [
      add(a, n, width / 2),
      add(b, n, width / 2),
      add(b, n, -width / 2),
      add(a, n, -width / 2),
    ];
  }
  if (c.radius <= width / 2)
    throw new Error("Arc inside radius must be positive");
  const count = curveSamples(c, width).length - 1;
  const ring = (r: number) =>
    Array.from({ length: count + 1 }, (_, i) => {
      const a = c.start + (c.sweep * i) / count;
      return add(c.center, { x: Math.cos(a), y: Math.sin(a) }, r);
    });
  return [
    ...ring(c.radius + width / 2),
    ...ring(c.radius - width / 2).reverse(),
  ];
}
/** Round an arbitrary polyline by replacing corners with tangent arcs. */
export function filletPath(points: Point[], radius: number): Curve[] {
  const curves: Curve[] = [];
  let previous = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      p = points[i],
      b = points[i + 1],
      u = direction(a, p),
      v = direction(p, b);
    const turn = Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
    if (Math.abs(turn) < 1e-6 || radius <= 0) {
      curves.push({ kind: "line", a: previous, b: p });
      previous = p;
      continue;
    }
    const setback = Math.min(
      radius * Math.tan(Math.abs(turn) / 2),
      length(a, p) * 0.4,
      length(p, b) * 0.4,
    );
    const r = setback / Math.tan(Math.abs(turn) / 2),
      start = add(p, u, -setback),
      end = add(p, v, setback);
    const center = add(start, left(u), r * Math.sign(turn));
    if (length(previous, start) > 0.01)
      curves.push({ kind: "line", a: previous, b: start });
    curves.push({
      kind: "arc",
      center,
      radius: r,
      start: Math.atan2(start.y - center.y, start.x - center.x),
      sweep: turn,
    });
    previous = end;
  }
  if (length(previous, points.at(-1)!) > 0.01)
    curves.push({ kind: "line", a: previous, b: points.at(-1)! });
  return curves;
}
export function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return length(p, { x: a.x + t * dx, y: a.y + t * dy });
}
