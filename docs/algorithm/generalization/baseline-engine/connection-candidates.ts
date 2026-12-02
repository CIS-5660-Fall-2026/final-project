import type { Connection, Curve, PassageQuality, Point } from "./types.ts";
import type { Port } from "./room-modules.ts";
import { curveLength, curvePoint, curveTangent } from "./curves.ts";
import { sampledCurvePath } from "./connection-geometry.ts";

export type RouteFamily = "diagonal" | "semicircle";
export interface ExtendedRoute {
  routeFamily: RouteFamily;
  path: Point[];
  curves?: Curve[];
  quality: PassageQuality;
}
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const delta = (a: Point, b: Point) => ({ x: b.x - a.x, y: b.y - a.y });
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const shift = (p: Point, n: Point, d: number) => ({
  x: p.x + n.x * d,
  y: p.y + n.y * d,
});
const onHalf = (v: number) =>
  Number.isFinite(v) && Math.abs(v * 2 - Math.round(v * 2)) < 1e-6;
const cardinal = (n: Point) =>
  Math.abs(Math.hypot(n.x, n.y) - 1) < 1e-6 &&
  [n.x, n.y].every((v) => Math.abs(v - Math.round(v)) < 1e-6);
const eligible = (p: Port) =>
  cardinal(p.normal) && [p.point.x, p.point.y].every(onHalf);

/** Two normal doorway leads joined by one genuine 45-degree strip. No raster routing. */
export function diagonalReturnCandidates(
  a: Port,
  b: Port,
  maxLength = 12,
): ExtendedRoute[] {
  if (!eligible(a) || !eligible(b) || length(a.point, b.point) > maxLength)
    return [];
  const u = a.normal,
    v = { x: -b.normal.x, y: -b.normal.y },
    offset = delta(a.point, b.point);
  const result: ExtendedRoute[] = [];
  for (const d of [
    { x: 1, y: 1 },
    { x: 1, y: -1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 },
  ]) {
    if (dot(u, d) < 0.99 || dot(v, d) < 0.99) continue; // Only two 45-degree bends, no reversal.
    for (const lead of [1.5, 2, 2.5, 3, 3.5, 4]) {
      const rest = shift(offset, u, -lead),
        determinant = cross(d, v);
      const span = cross(rest, v) / determinant,
        tail = cross(d, rest) / determinant;
      if (span < 1.5 || tail < 1.5 || !onHalf(span) || !onHalf(tail)) continue;
      const outside = lead + Math.SQRT2 * span + tail,
        direct = length(a.point, b.point);
      if (outside > maxLength + 1e-6 || outside / direct > 1.35) continue;
      result.push({
        routeFamily: "diagonal",
        path: [
          shift(a.point, u, -1),
          shift(a.point, u, lead),
          shift(b.point, b.normal, tail),
          shift(b.point, b.normal, -1),
        ],
        quality: {
          length: outside,
          directDistance: direct,
          detourRatio: outside / direct,
          bends: 2,
          diagonalSegments: 1,
          lengthLimit: maxLength,
        },
      });
    }
  }
  // Equal-length alternatives vary the lead split to fit nearby obstacles. Keep the search finite.
  return result
    .sort(
      (a, b) =>
        a.quality.length - b.quality.length ||
        Math.abs(length(a.path[0], a.path[1]) - length(a.path[2], a.path[3])) -
          Math.abs(length(b.path[0], b.path[1]) - length(b.path[2], b.path[3])),
    )
    .slice(0, 3);
}

/** Same-facing doors may share a short tangent half-circle outside their rooms. */
export function semicircleCandidates(
  a: Port,
  b: Port,
  maxLength = 12,
): ExtendedRoute[] {
  if (!eligible(a) || !eligible(b) || dot(a.normal, b.normal) < 0.999999)
    return [];
  const u = a.normal,
    normal = { x: -u.y, y: u.x },
    offset = delta(a.point, b.point),
    lateral = dot(offset, normal),
    advance = dot(offset, u);
  const radius = Math.abs(lateral) / 2,
    direct = length(a.point, b.point);
  if (radius < 2 || radius > 6 || !onHalf(radius) || direct > maxLength)
    return [];
  const result: ExtendedRoute[] = [];
  for (const clearance of [0.5, 1, 1.5]) {
    const lead = Math.max(0, advance) + clearance,
      tail = Math.max(0, -advance) + clearance;
    const outside = lead + Math.PI * radius + tail;
    if (outside > maxLength + 1e-6 || outside / direct > 1.85) continue;
    const start = shift(a.point, u, lead),
      center = shift(start, normal, lateral / 2);
    const arc: Curve = {
      kind: "arc",
      center,
      radius,
      start: Math.atan2(start.y - center.y, start.x - center.x),
      sweep: Math.sign(lateral) * Math.PI,
    };
    const curves: Curve[] = [
      { kind: "line", a: shift(a.point, u, -1), b: start },
      arc,
      { kind: "line", a: curvePoint(arc, 1), b: shift(b.point, b.normal, -1) },
    ];
    result.push({
      routeFamily: "semicircle",
      curves,
      path: sampledCurvePath(curves),
      quality: {
        length: outside,
        directDistance: direct,
        detourRatio: outside / direct,
        bends: 1,
        diagonalSegments: 0,
        lengthLimit: maxLength,
      },
    });
  }
  return result;
}

/** Recompute shape and travel independently; do not trust exported family/quality labels. */
export function auditExtendedRoute(e: Connection, maxLength: number): string[] {
  const errors: string[] = [];
  const fail = (bad: boolean, message: string) => {
    if (bad) errors.push(message);
  };
  fail(
    e.width !== 2 || e.kind !== "loop",
    "Extended connection must be a two-tile public return",
  );
  let measured = 0,
    bends = 0,
    diagonals = 0,
    limit = 1.35;
  if (e.routeFamily === "semicircle") {
    const c = e.curves;
    if (
      e.type !== "curved" ||
      !c ||
      c.length !== 3 ||
      c[0].kind !== "line" ||
      c[1].kind !== "arc" ||
      c[2].kind !== "line"
    )
      return [...errors, "Invalid semicircle primitive sequence"];
    const arc = c[1];
    fail(
      arc.radius < 2 ||
        arc.radius > 6 ||
        Math.abs(Math.abs(arc.sweep) - Math.PI) > 1e-6,
      "Invalid semicircle radius or sweep",
    );
    fail(
      ![
        arc.center.x,
        arc.center.y,
        arc.radius,
        ...[c[0].a, c[0].b, c[2].a, c[2].b].flatMap((p) => [p.x, p.y]),
      ].every(onHalf),
      "Semicircle anchors leave the half-tile metric",
    );
    fail(
      !cardinal(curveTangent(c[0], 0)) ||
        dot(curveTangent(c[0], 0), curveTangent(c[2], 1)) > -0.999999 ||
        curveLength(c[0]) < 1.5 - 1e-6 ||
        curveLength(c[2]) < 1.5 - 1e-6,
      "Semicircle doorway leads are invalid",
    );
    for (let i = 1; i < c.length; i++)
      fail(
        length(curvePoint(c[i - 1], 1), curvePoint(c[i], 0)) > 1e-6 ||
          dot(curveTangent(c[i - 1], 1), curveTangent(c[i], 0)) < 0.999999,
        "Semicircle joins are not tangent",
      );
    const expected = sampledCurvePath(c, e.width);
    fail(
      e.path.length !== expected.length ||
        e.path.some((p, i) => !expected[i] || length(p, expected[i]) > 1e-6),
      "Semicircle samples disagree with analytic curves",
    );
    measured = c.reduce((s, q) => s + curveLength(q), 0) - 2;
    bends = 1;
    limit = 1.85;
  } else if (e.routeFamily === "diagonal") {
    if (e.curves || e.type !== "return" || e.path.length !== 4)
      return [...errors, "Invalid diagonal primitive sequence"];
    const vectors = e.path.slice(1).map((p, i) => delta(e.path[i], p));
    const units = vectors.map((v) => ({
      x: v.x / Math.hypot(v.x, v.y),
      y: v.y / Math.hypot(v.x, v.y),
    }));
    fail(
      !e.path.every((p) => [p.x, p.y].every(onHalf)) ||
        !cardinal(units[0]) ||
        !cardinal(units[2]) ||
        Math.abs(Math.abs(vectors[1].x) - Math.abs(vectors[1].y)) > 1e-6 ||
        Math.abs(vectors[1].x) < 1.5 - 1e-6 ||
        length(e.path[0], e.path[1]) < 2.5 - 1e-6 ||
        length(e.path[2], e.path[3]) < 2.5 - 1e-6 ||
        [0, 1].some(
          (i) => Math.abs(dot(units[i], units[i + 1]) - Math.SQRT1_2) > 1e-6,
        ),
      "Diagonal route violates doorway leads, 45-degree direction or half-tile anchors",
    );
    measured = vectors.reduce((s, v) => s + Math.hypot(v.x, v.y), 0) - 2;
    bends = 2;
    diagonals = 1;
  } else return ["Unknown extended connection family"];
  const first = e.path[0],
    second = e.path[1],
    last = e.path.at(-1)!,
    previous = e.path.at(-2)!;
  const advance = (a: Point, b: Point) =>
    shift(a, delta(a, b), 1 / length(a, b));
  const direct = length(advance(first, second), advance(last, previous));
  fail(
    !Number.isFinite(measured) ||
      !Number.isFinite(direct) ||
      direct <= 0 ||
      measured > maxLength + 1e-6 ||
      measured / direct > limit + 1e-6 ||
      Math.abs(e.quality.length - measured) > 1e-6 ||
      Math.abs(e.quality.directDistance - direct) > 1e-6 ||
      Math.abs(e.quality.detourRatio - measured / direct) > 1e-6 ||
      e.quality.bends !== bends ||
      e.quality.diagonalSegments !== diagonals ||
      e.quality.lengthLimit > maxLength + 1e-6 ||
      measured > e.quality.lengthLimit + 1e-6,
    "Incorrect extended connection travel metrics",
  );
  return errors;
}
