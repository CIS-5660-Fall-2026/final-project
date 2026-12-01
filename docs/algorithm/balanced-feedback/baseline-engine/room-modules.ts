import clipping from "polygon-clipping";
import type { Room, Point, Shape } from "./types.ts";
import type { SpaceSpec } from "./spatial-program.ts";
import { cleanRing, inRoom, roomRings } from "./shapes.ts";
import { rectPolygon, roomPolygon } from "./geometry.ts";
import { polygonArea } from "./planner.ts";
import { center } from "./grid.ts";
import { integer, random } from "./random.ts";
export type Rect = NonNullable<Room["components"]>[number];
export interface Port {
  point: Point;
  normal: Point;
  bay: "center" | "paired";
  endcap?: boolean;
  socket?: "entry" | "exit" | "left" | "right";
}
export const half = (v: number) => Math.round(v * 2) / 2;

export function fromComponents(
  spec: SpaceSpec,
  components: Rect[],
  shape: Shape,
): Room {
  const polys = components.map((r) => rectPolygon(r.x, r.y, r.w, r.h));
  const result = clipping.union(polys[0], ...polys.slice(1));
  if (result.length !== 1 || result[0].length !== 1)
    throw new Error(
      "Room components must form one connected space without an accidental hole",
    );
  return finish(
    spec,
    result[0].map((r) => cleanRing(r.map(([x, y]) => ({ x, y })))),
    shape,
    components,
  );
}
function finish(
  spec: SpaceSpec,
  rings: Point[][],
  shape: Shape,
  components?: Rect[],
): Room {
  const points = rings.flat(),
    x = Math.floor(Math.min(...points.map((q) => q.x))),
    y = Math.floor(Math.min(...points.map((q) => q.y)));
  const r: Room = {
    id: spec.id,
    x,
    y,
    w: Math.ceil(Math.max(...points.map((q) => q.x))) - x,
    h: Math.ceil(Math.max(...points.map((q) => q.y))) - y,
    parent: spec.parent,
    heading: 0,
    shape,
    rings,
    components,
    spatial: spec.spatial,
    spaceType: spec.construction === "passage" ? "circulation" : "chamber",
    role: spec.purpose,
    purpose: spec.purpose,
    access: spec.access,
    district: spec.district,
    label: spec.id + 1,
    motif: spec.id === 0 ? "entry" : "program room",
    level: 0,
  };
  r.anchor = center(r);
  return r;
}
/** Functional subareas generate the outline; each candidate is later fitted to adjacency/site constraints. */
export function roomVariants(spec: SpaceSpec, seed: string): Room[] {
  const variants: Room[] = [];
  for (let variant = 0; variant < 3; variant++) {
    const rng = random(seed + ":modules:" + spec.id + ":" + variant),
      pieces: Rect[] = [];
    const piece = (x: number, y: number, w: number, h: number, use: string) =>
      pieces.push({ x, y, w, h, use });
    let shape: Shape = "rectangle";
    if (spec.construction === "regular") {
      const sides =
          spec.focal === "hexagon" ? 6 : spec.focal === "circle" ? 64 : 8,
        radius =
          sides === 6
            ? (5 + variant * 0.5) / Math.cos(Math.PI / 6)
            : sides === 8
              ? (5 + variant * 0.5) / Math.cos(Math.PI / 8)
              : 5 + variant * 0.5,
        offset = sides === 8 ? Math.PI / 8 : 0;
      const points = Array.from({ length: sides }, (_, i) => ({
        x: radius * Math.cos(offset + (i * 2 * Math.PI) / sides),
        y: radius * Math.sin(offset + (i * 2 * Math.PI) / sides),
      }));
      const r = finish(
        spec,
        [cleanRing(points)],
        sides === 6 ? "hexagon" : sides === 8 ? "octagon" : "circle",
      );
      r.regular = { center: { x: 0, y: 0 }, radius, sides };
      variants.push(r);
      continue;
    }
    if (spec.construction === "passage") {
      const length = (spec.spatial.passageLength ?? 8) + variant * 2;
      piece(0, 0, 2, length, spec.parts[0]);
      if (spec.spatial.passageTurn) {
        piece(0, length - 2, 6 + variant * 2, 2, spec.parts[1]);
        shape = "L";
      }
    } else if (spec.construction === "gallery") {
      piece(
        0,
        0,
        4,
        (spec.spatial.galleryLength ?? 12) + variant * 2,
        spec.parts[0],
      );
    } else if (spec.construction === "rectangle") {
      const hall = spec.purpose === "Hall",
        publicRoom = spec.access === "public",
        largeDestination = !publicRoom && spec.area[0] >= 75;
      piece(
        0,
        0,
        hall
          ? 10 + variant
          : largeDestination
            ? 8 + variant
            : publicRoom
              ? 7 + variant
              : 5 + variant,
        hall ? 8 + variant : largeDestination ? 10 : 6 + Number(publicRoom),
        spec.parts[0],
      );
    } else if (spec.construction === "annex") {
      const w = 8 + variant,
        h = 5 + integer(rng, 0, 1),
        wing = 4 + integer(rng, 0, 1);
      piece(0, 0, w, h, spec.parts[0]);
      piece(
        variant % 2 ? 0 : w - wing,
        h - 2,
        wing,
        5 + (variant % 2),
        spec.parts[1],
      );
      shape = "L";
    } else if (spec.construction === "sequence") {
      const w = 8 + variant,
        h = 4,
        bridge = 4 + (variant % 2);
      piece(0, 0, w, h, spec.parts[0]);
      piece(w - bridge, h - 2, bridge, 6, spec.parts[1]);
      piece(w - bridge, h + 2, w, 4, spec.parts[2]);
      shape = "Z";
    } else {
      const w = 12 + variant,
        h = 9 + variant,
        arm = 4;
      piece(0, 0, w, 4, spec.parts[0]);
      piece(0, 2, arm, h - 2, spec.parts[1]);
      piece(w - arm, 2, arm, h - 2, spec.parts[2]);
      shape = "U";
    }
    const base = fromComponents(spec, pieces, shape);
    for (let rotation = 0; rotation < 4; rotation++)
      variants.push(rotateRoom(base, rotation));
  }
  return variants.filter((r) => {
    const a = polygonArea([roomPolygon(r)]);
    return a >= spec.area[0] && a <= spec.area[1];
  });
}
function rotateRoom(r: Room, turns: number): Room {
  const point = (p: Point) => {
    let { x, y } = p;
    for (let i = 0; i < turns; i++) [x, y] = [-y, x];
    return { x, y };
  };
  const components = r.components!.map((c) => {
    const p = [point(c), point({ x: c.x + c.w, y: c.y + c.h })];
    return {
      x: Math.min(p[0].x, p[1].x),
      y: Math.min(p[0].y, p[1].y),
      w: turns % 2 ? c.h : c.w,
      h: turns % 2 ? c.w : c.h,
      use: c.use,
    };
  });
  const rings = r.rings!.map((r) => r.map(point));
  return transformRoom({ ...r, components, rings, anchor: undefined }, 0, 0);
}
export function transformRoom(r: Room, dx: number, dy: number): Room {
  const rings = r.rings!.map((r) =>
      cleanRing(r.map((q) => ({ x: q.x + dx, y: q.y + dy }))),
    ),
    points = rings.flat(),
    x = Math.floor(Math.min(...points.map((q) => q.x))),
    y = Math.floor(Math.min(...points.map((q) => q.y)));
  const next = {
    ...r,
    x,
    y,
    w: Math.ceil(Math.max(...points.map((q) => q.x))) - x,
    h: Math.ceil(Math.max(...points.map((q) => q.y))) - y,
    rings,
    anchor: undefined,
    components: r.components?.map((c) => ({ ...c, x: c.x + dx, y: c.y + dy })),
    regular: r.regular
      ? {
          ...r.regular,
          center: { x: r.regular.center.x + dx, y: r.regular.center.y + dy },
        }
      : undefined,
  };
  const part = next.components?.reduce((a, b) =>
    a.w * a.h > b.w * b.h ? a : b,
  );
  // A module-center witness is guaranteed inside; do not rasterize every rejected placement candidate.
  const witness = part
    ? { x: part.x + part.w / 2, y: part.y + part.h / 2 }
    : next.regular?.center;
  return {
    ...next,
    anchor: witness
      ? { x: Math.floor(witness.x), y: Math.floor(witness.y) }
      : center(next),
  };
}
const portCache = new WeakMap<Room, Port[]>();
/** Required interfaces are attached to subspaces, so the route must actually use the shape. */
export function functionalPorts(r: Room): Port[] {
  const layout = r.spatial?.portLayout,
    c = r.components;
  if (!layout || !c || c.length < 2) return [];
  const middle = (p: Rect) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2 });
  const face = (p: Rect, normal: Point, socket: Port["socket"]): Port => ({
    point: {
      x: p.x + p.w / 2 + (normal.x * p.w) / 2,
      y: p.y + p.h / 2 + (normal.y * p.h) / 2,
    },
    normal,
    socket,
    bay: "center",
  });
  const a = middle(c[0]),
    b = middle(c[1]);
  if (layout === "paired-wings") {
    if (c.length !== 3) return [];
    const right = middle(c[2]),
      side = { x: Math.sign(right.x - b.x), y: Math.sign(right.y - b.y) },
      outward = {
        x: Math.sign((b.x + right.x) / 2 - a.x),
        y: Math.sign((b.y + right.y) / 2 - a.y),
      };
    return [
      face(c[0], { x: -outward.x, y: -outward.y }, "entry"),
      face(c[1], { x: -side.x, y: -side.y }, "left"),
      face(c[2], side, "right"),
    ];
  }
  if (layout === "offset-bays") {
    if (c.length < 3) return [];
    const last = middle(c[2]),
      normal =
        c[0].w > c[0].h
          ? { x: Math.sign(last.x - a.x), y: 0 }
          : { x: 0, y: Math.sign(last.y - a.y) };
    return [
      face(c[0], { x: -normal.x, y: -normal.y }, "entry"),
      face(c[2], normal, "exit"),
    ];
  }
  const extensions = [
    { n: { x: -1, y: 0 }, d: c[0].x - c[1].x },
    { n: { x: 1, y: 0 }, d: c[1].x + c[1].w - c[0].x - c[0].w },
    { n: { x: 0, y: -1 }, d: c[0].y - c[1].y },
    { n: { x: 0, y: 1 }, d: c[1].y + c[1].h - c[0].y - c[0].h },
  ].sort((a, b) => b.d - a.d);
  const normal = extensions[0].n,
    side = { x: Math.abs(normal.y), y: Math.abs(normal.x) },
    direction = Math.sign((b.x - a.x) * side.x + (b.y - a.y) * side.y) || 1;
  const entry = face(
    c[0],
    { x: -side.x * direction, y: -side.y * direction },
    "entry",
  );
  return layout === "recessed-end"
    ? [entry]
    : [entry, face(c[1], normal, "exit")];
}
export function roomPorts(r: Room): Port[] {
  const cached = portCache.get(r);
  if (cached) return cached;
  if (r.regular?.sides === 6) {
    const ring = r.rings![0],
      ports: Port[] = ring.map((p, i) => {
        const q = ring[(i + 1) % ring.length],
          point = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
          dx = point.x - r.regular!.center.x,
          dy = point.y - r.regular!.center.y,
          len = Math.hypot(dx, dy);
        return { point, normal: { x: dx / len, y: dy / len }, bay: "center" };
      });
    portCache.set(r, ports);
    return ports;
  }
  if (r.shape === "circle") {
    const ports = [0, 1, 2, 3].map((i) => {
      const n = {
        x: Math.round(Math.cos((i * Math.PI) / 2)),
        y: Math.round(Math.sin((i * Math.PI) / 2)),
      };
      return {
        point: {
          x: r.regular!.center.x + n.x * r.regular!.radius,
          y: r.regular!.center.y + n.y * r.regular!.radius,
        },
        normal: n,
        bay: "center" as const,
      };
    });
    portCache.set(r, ports);
    return ports;
  }
  const ports: Port[] = [],
    ring = roomRings(r)[0];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy);
    if (
      len < (r.spatial?.circulation === "passage" ? 1.99 : 3.9) ||
      (Math.abs(dx) > 1e-6 && Math.abs(dy) > 1e-6)
    )
      continue;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let normal = { x: -dy / len, y: dx / len };
    if (inRoom({ x: mid.x + normal.x * 0.1, y: mid.y + normal.y * 0.1 }, r))
      normal = { x: -normal.x, y: -normal.y };
    const distances = [0];
    if (len >= 7) distances.push(-half(len / 4), half(len / 4));
    if (r.shape === "hexagon" && len >= 5.7) distances.push(-1.5, 1.5);
    for (const d of distances) {
      const point = { x: mid.x + (dx / len) * d, y: mid.y + (dy / len) * d };
      if (
        (r.spatial?.circulation === "passage"
          ? [-0.9, 0, 0.9]
          : [-1, 0, 1]
        ).every((t) =>
          inRoom(
            {
              x: point.x - normal.x * 0.8 - normal.y * t,
              y: point.y - normal.y * 0.8 + normal.x * t,
            },
            r,
          ),
        )
      )
        ports.push({
          point,
          normal,
          bay: d === 0 ? "center" : "paired",
          endcap: r.spatial?.circulation === "passage" && len <= 2.01,
        });
    }
  }
  for (const port of functionalPorts(r)) {
    const existing = ports.find(
      (p) =>
        Math.hypot(p.point.x - port.point.x, p.point.y - port.point.y) < 1e-6,
    );
    if (existing) existing.socket = port.socket;
    else ports.push(port);
  }
  portCache.set(r, ports);
  return ports;
}
const collisionBoxes = new WeakMap<
  Room,
  { x: number; y: number; w: number; h: number }[]
>();
/** Immutable search footprints only; model validation independently inspects current polygons. */
export function spacesClear(a: Room, b: Room, gap = 0.5): boolean {
  const fallback = (r: Room) => {
    const saved = collisionBoxes.get(r);
    if (saved) return saved;
    const pts = r.rings!.flat(),
      x = Math.min(...pts.map((p) => p.x)),
      y = Math.min(...pts.map((p) => p.y));
    const result = [
      {
        x,
        y,
        w: Math.max(...pts.map((p) => p.x)) - x,
        h: Math.max(...pts.map((p) => p.y)) - y,
      },
    ];
    collisionBoxes.set(r, result);
    return result;
  };
  const ax = a.components ?? fallback(a),
    bx = b.components ?? fallback(b);
  return ax.every((p) =>
    bx.every(
      (q) =>
        p.x + p.w + gap <= q.x + 1e-6 ||
        q.x + q.w + gap <= p.x + 1e-6 ||
        p.y + p.h + gap <= q.y + 1e-6 ||
        q.y + q.h + gap <= p.y + 1e-6,
    ),
  );
}
