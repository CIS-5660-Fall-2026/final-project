import type { PassageQuality, Point } from "./types.ts";
import type { Port } from "./room-modules.ts";
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const shift = (p: Point, n: Point, d: number) => ({
  x: p.x + n.x * d,
  y: p.y + n.y * d,
});
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const half = (v: number) => Math.round(v * 2) / 2;

/** Bounded straight/L/Z returns between real cardinal wall ports; never a long obstacle maze. */
export function returnRoutes(
  a: Port,
  b: Port,
  maxLength: number,
): { path: Point[]; quality: PassageQuality }[] {
  if (
    ![a, b].every((p) =>
      [p.normal.x, p.normal.y].every((n) => Math.abs(n - Math.round(n)) < 1e-6),
    )
  )
    return [];
  const u = a.normal,
    v = { x: -b.normal.x, y: -b.normal.y },
    delta = { x: b.point.x - a.point.x, y: b.point.y - a.point.y };
  const paths: Point[][] = [],
    forward = dot(delta, u),
    side = u.x * delta.y - u.y * delta.x;
  if (dot(a.normal, b.normal) < -0.999 && forward >= 0.5) {
    if (Math.abs(side) < 1e-6) paths.push([a.point, b.point]);
    else if (forward >= 4 && Math.abs(side) >= 2) {
      for (const fraction of [0.5, 0.33, 0.67]) {
        const lead = half(forward * fraction);
        if (lead < 1.5 || forward - lead < 1.5) continue;
        paths.push([
          a.point,
          shift(a.point, u, lead),
          shift(b.point, u, -(forward - lead)),
          b.point,
        ]);
      }
    }
  } else if (Math.abs(dot(a.normal, b.normal)) < 1e-6) {
    const last = dot(delta, v);
    if (forward >= 1.5 && last >= 1.5)
      paths.push([a.point, shift(a.point, u, forward), b.point]);
  }
  return paths.flatMap((points) => {
    const length = points
        .slice(1)
        .reduce((n, q, i) => n + distance(points[i], q), 0),
      directDistance = distance(a.point, b.point);
    if (
      length > maxLength + 1e-6 ||
      length / directDistance > 1.45 ||
      !points.every((p) =>
        [p.x, p.y].every((n) => Math.abs(n * 2 - Math.round(n * 2)) < 1e-6),
      )
    )
      return [];
    const path = [
      shift(a.point, a.normal, -1),
      ...points.slice(1, -1),
      shift(b.point, b.normal, -1),
    ];
    return [
      {
        path,
        quality: {
          length,
          directDistance,
          detourRatio: length / directDistance,
          bends: path.length - 2,
          diagonalSegments: 0,
          lengthLimit: maxLength,
        },
      },
    ];
  });
}
