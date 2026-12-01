import clipping from "polygon-clipping";
import type { Polygon } from "polygon-clipping";
import type {
  Connection,
  Curve,
  Direction,
  Door,
  Dungeon,
  Parameters,
  Point,
  Room,
  Shape,
} from "./types.ts";
import { center, directions, findRoute, key, roomCells, walk } from "./grid.ts";
import { inRoom, roomRings, cleanRing } from "./shapes.ts";
import { random, integer, shuffle } from "./random.ts";
import { populateDungeon, traversable } from "./population.ts";
import { sampleFloor } from "./tiles.ts";
import { passagePolygons, samplePassage } from "./passages.ts";
import {
  add,
  left,
  length,
  direction,
  curveLength,
  curvePoint,
  curveTangent,
  curveOutline,
  curveSamples,
  filletPath,
  pointSegmentDistance,
} from "./curves.ts";

const polygon = (r: Room): Polygon =>
  roomRings(r).map((ring) => ring.map((p) => [p.x, p.y]));
const half = (n: number) => Math.round(n * 2) / 2;
const orthogonal = (angle: number) => Math.abs(Math.sin(angle * 2)) < 1e-7;
/** Snap a station along an orthogonal gallery, retaining its centerline. */
function metricStation(curve: Curve, t: number): Point {
  const p = curvePoint(curve, t);
  return curve.kind === "line" &&
    orthogonal(Math.atan2(curve.b.y - curve.a.y, curve.b.x - curve.a.x))
    ? { x: half(p.x), y: half(p.y) }
    : p;
}
export const polygonArea = (
  polys: ReturnType<typeof clipping.intersection>,
): number =>
  polys.reduce(
    (sum, p) =>
      sum +
      p.reduce(
        (n, ring, i) =>
          n +
          ((i ? -1 : 1) *
            Math.abs(
              ring.reduce((s, a, j) => {
                const b = ring[(j + 1) % ring.length];
                return s + a[0] * b[1] - a[1] * b[0];
              }, 0),
            )) /
            2,
        0,
      ),
    0,
  );
function bounds(ring: Point[]) {
  const x = Math.floor(Math.min(...ring.map((p) => p.x))),
    y = Math.floor(Math.min(...ring.map((p) => p.y)));
  return {
    x,
    y,
    w: Math.ceil(Math.max(...ring.map((p) => p.x))) - x,
    h: Math.ceil(Math.max(...ring.map((p) => p.y))) - y,
  };
}
function boxApart(a: Room, b: Room, gap: number): boolean {
  return (
    a.x + a.w + gap < b.x ||
    b.x + b.w + gap < a.x ||
    a.y + a.h + gap < b.y ||
    b.y + b.h + gap < a.y
  );
}
export function separated(a: Room, b: Room, gap: number): boolean {
  if (boxApart(a, b, gap)) return true;
  if (polygonArea(clipping.intersection(polygon(a), polygon(b))) > 1e-6)
    return false;
  const ra = roomRings(a)[0],
    rb = roomRings(b)[0];
  for (const [one, two] of [
    [ra, rb],
    [rb, ra],
  ])
    for (const p of one)
      for (let j = 0; j < two.length; j++)
        if (
          pointSegmentDistance(p, two[j], two[(j + 1) % two.length]) <
          gap - 1e-6
        )
          return false;
  return true;
}
function nearestCell(room: Room, p: Point): Point {
  return roomCells(room).reduce((a, b) =>
    length(add(b, { x: 0.5, y: 0.5 }), p) <
    length(add(a, { x: 0.5, y: 0.5 }), p)
      ? b
      : a,
  );
}
function chamber(
  centerPoint: Point,
  width: number,
  depth: number,
  axis: number,
  shape: Shape,
  role: string,
  motif: string,
): Room {
  const template: Room = {
    id: -1,
    x: -width / 2,
    y: -depth / 2,
    w: width,
    h: depth,
    heading: 0,
    parent: null,
    shape,
  };
  const curved = shape === "circle" || shape === "apse";
  const rings = roomRings(template).map((ring) =>
    cleanRing(
      ring.map((p) => {
        // Polygon bevels use half-tile modules; never quantize samples of a smooth curve.
        const x = curved ? p.x : half(p.x),
          y = curved ? p.y : half(p.y);
        return {
          x: centerPoint.x + x * Math.cos(axis) - y * Math.sin(axis),
          y: centerPoint.y + x * Math.sin(axis) + y * Math.cos(axis),
        };
      }),
    ),
  );
  return {
    ...bounds(rings[0]),
    id: -1,
    heading: 0,
    parent: null,
    shape,
    rings,
    axis,
    role,
    motif,
    spaceType: "chamber",
    level: 0,
    module: { origin: centerPoint, width, depth, axis },
  };
}
const isCirculation = (r: Room) => r.spaceType === "circulation";

/** Plan a circulation grammar first; fill its frontages with constrained, oriented chamber footprints. */
export function generatePlannedDungeon(p: Parameters): Dungeon {
  const rng = random(p.seed + ":circulation-grammar-v1"),
    rooms: Room[] = [],
    connections: Connection[] = [],
    doors: Door[] = [];
  const coreRooms: Room[] = [],
    passages: Room[] = [],
    motifs = new Set<string>();
  let attempts = 0,
    rejected = 0,
    chamberCount = 0;
  const width = (p.compactness ?? 0.65) > 0.85 ? 4 : 3,
    gap = 1.5;
  const shape = (major = false): Shape => {
    if (p.shapes === "rectangular") return "rectangle";
    if (p.shapes === "round") return major || rng() < 0.65 ? "circle" : "apse";
    if (p.shapes === "polygonal")
      return major ? "octagon" : rng() < 0.5 ? "hexagon" : "octagon";
    if (major) return rng() < 0.5 ? "octagon" : "circle";
    const choices: Shape[] =
      p.theme === "crypt"
        ? ["rectangle", "apse", "rectangle", "hexagon"]
        : ["rectangle", "rectangle", "hexagon", "octagon", "circle", "apse"];
    return rng() > (p.variety ?? 0.8)
      ? "rectangle"
      : choices[integer(rng, 0, choices.length - 1)];
  };
  const addRoom = (r: Room) => {
    r.id = rooms.length;
    if (!isCirculation(r)) {
      r.label = ++chamberCount;
      coreRooms.push(r);
    }
    rooms.push(r);
    r.anchor = nearestCell(r, { x: r.x + r.w / 2, y: r.y + r.h / 2 });
    return r;
  };
  function edge(
    from: Room,
    to: Room,
    path: Point[],
    portalWidth: number,
    type: "portal" | "junction",
  ) {
    const total = path.slice(1).reduce((n, q, i) => n + length(q, path[i]), 0),
      direct = length(path[0], path.at(-1)!);
    const e: Connection = {
      id: connections.length,
      from: from.id,
      to: to.id,
      path,
      width: portalWidth,
      cells:
        type === "junction"
          ? []
          : samplePassage(path, portalWidth).filter(
              (q) => !rooms.some((r) => inRoom(add(q, { x: 0.5, y: 0.5 }), r)),
            ),
      type,
      kind: "tree",
      quality: {
        length: total,
        directDistance: direct,
        detourRatio: total / Math.max(0.01, direct),
        bends: path.length - 2,
        diagonalSegments: path
          .slice(1)
          .filter(
            (q, i) =>
              Math.abs(q.x - path[i].x) > 0.01 &&
              Math.abs(q.y - path[i].y) > 0.01,
          ).length,
        lengthLimit: 12,
      },
    };
    connections.push(e);
    return e;
  }
  function corridor(curve: Curve, motif: string, w = width): Room {
    const ring = cleanRing(curveOutline(curve, w));
    const r = addRoom({
      ...bounds(ring),
      id: -1,
      heading: 0,
      parent: null,
      shape: "rectangle",
      rings: [ring],
      spaceType: "circulation",
      curve,
      passageWidth: w,
      role: motif,
      motif,
      zone: 0,
    });
    r.anchor = nearestCell(r, curvePoint(curve, 0.5));
    passages.push(r);
    motifs.add(motif);
    return r;
  }
  function junction(a: Room, b: Room, point: Point) {
    edge(
      a,
      b,
      [
        add(point, curveTangent(a.curve!, 1), -0.2),
        add(point, curveTangent(b.curve!, 0), 0.2),
      ],
      Math.min(a.passageWidth!, b.passageWidth!),
      "junction",
    );
  }
  function chain(curves: Curve[], motif: string) {
    // Square corner joins require the outside quadrant too; butt caps would pinch the turn.
    for (let i = 1; i < curves.length; i++) {
      const a = curves[i - 1],
        b = curves[i];
      if (a.kind === "line" && b.kind === "line") {
        a.capEnd = width / 2;
        b.capStart = width / 2;
      }
    }
    const parts = curves.map((c) => corridor(c, motif));
    for (let i = 1; i < parts.length; i++)
      junction(parts[i - 1], parts[i], curvePoint(curves[i], 0));
    return parts;
  }
  function portal(
    r: Room,
    target: Room,
    doorPoint: Point,
    outward: Point,
    targetPoint: Point,
  ) {
    const path = [add(doorPoint, outward, -1), targetPoint],
      e = edge(r, target, path, 2, "portal");
    const dir = directions.reduce<number>(
      (best, v, i) =>
        v.x * outward.x + v.y * outward.y >
        directions[best].x * outward.x + directions[best].y * outward.y
          ? i
          : best,
      0,
    ) as Direction;
    doors.push({
      ...doorPoint,
      direction: dir,
      normal: outward,
      inside: nearestCell(r, path[0]),
      outside: {
        x: Math.floor(add(doorPoint, outward, 0.7).x),
        y: Math.floor(add(doorPoint, outward, 0.7).y),
      },
      room: r.id,
      connection: e.id,
      kind: "arch",
    });
    r.parent = target.id;
    return e;
  }
  const span =
    Math.round(Math.max(22, Math.min(82, 12 + p.rooms * 1.65))) +
    integer(rng, -2, 3);
  const entrance = addRoom(
    chamber(
      { x: -6 - gap, y: 0 },
      12,
      10,
      0,
      "rectangle",
      "Entry chamber",
      "entry",
    ),
  );
  const spine = corridor(
    { kind: "line", a: { x: 0, y: 0 }, b: { x: span, y: 0 } },
    "double-loaded gallery",
  );
  portal(entrance, spine, { x: -gap, y: 0 }, { x: 1, y: 0 }, { x: 0.7, y: 0 });
  const hubSize = 10 + integer(rng, 0, 2) * 2,
    hubCenter = { x: span + hubSize / 2 + gap, y: 0 };
  const hub = addRoom(
    chamber(
      hubCenter,
      hubSize,
      hubSize,
      0,
      shape(true),
      "Junction hall",
      "hall hub",
    ),
  );
  portal(
    hub,
    spine,
    { x: span + gap, y: 0 },
    { x: -1, y: 0 },
    { x: span - 0.7, y: 0 },
  );
  motifs.add("hall hub");
  if ((p.loops ?? 0.55) > 0 && p.rooms >= 8) {
    const start = Math.round(Math.max(5, span * 0.17)),
      finish = span - start;
    if (p.layout === "arcade") {
      const radius = (finish - start) / 2,
        c = { x: (start + finish) / 2, y: 0 };
      const curves: Curve[] =
        p.curves !== false
          ? [{ kind: "arc", center: c, radius, start: Math.PI, sweep: Math.PI }]
          : filletPath(
              [
                { x: start, y: 0 },
                { x: start, y: -radius },
                { x: finish, y: -radius },
                { x: finish, y: 0 },
              ],
              0,
            );
      const loop = chain(curves, "semicircular bypass");
      junction(spine, loop[0], { x: start, y: 0 });
      junction(loop.at(-1)!, spine, { x: finish, y: 0 });
      if ((p.loops ?? 0) > 0.66 && p.rooms >= 16) {
        const top = { x: c.x, y: -radius };
        const owner = loop.reduce(
          (best, r) =>
            length(curvePoint(r.curve!, 0.5), top) <
            length(curvePoint(best.curve!, 0.5), top)
              ? r
              : best,
          loop[0],
        );
        const cross = corridor(
          { kind: "line", a: top, b: { x: c.x, y: 0 } },
          "radial cross-link",
          width,
        );
        junction(owner, cross, top);
        junction(cross, spine, { x: c.x, y: 0 });
      }
    } else {
      const depth =
          ((p.loops ?? 0) > 0.66 && p.rooms >= 16 ? 25 : 18) +
          Math.round((p.winding ?? 0.55) * 5) +
          integer(rng, 0, 2),
        radius =
          p.curves === false
            ? 0
            : Math.min(
                half(3.8 + rng() * 1.7),
                Math.floor((finish - start) * 0.8) / 2,
              );
      const loop = chain(
        filletPath(
          [
            { x: start, y: 0 },
            { x: start, y: -depth },
            { x: finish, y: -depth },
            { x: finish, y: 0 },
          ],
          radius,
        ),
        "rounded return loop",
      );
      junction(spine, loop[0], { x: start, y: 0 });
      junction(loop.at(-1)!, spine, { x: finish, y: 0 });
      if ((p.loops ?? 0) > 0.66 && p.rooms >= 16) {
        const cross = corridor(
          {
            kind: "line",
            a: { x: start, y: -depth / 2 },
            b: { x: finish, y: -depth / 2 },
          },
          "cross gallery",
          width,
        );
        junction(loop[0], cross, { x: start, y: -depth / 2 });
        junction(cross, loop.at(-1)!, { x: finish, y: -depth / 2 });
      }
    }
  }
  // A differently oriented wing is geometry in its own coordinate frame, not a drawing rotation.
  if (p.rooms >= 12 && p.layout !== "arcade") {
    const a =
      p.diagonals === false || p.layout === "gallery"
        ? Math.PI / 2
        : Math.PI / 4;
    const v = { x: Math.cos(a), y: Math.sin(a) },
      far = add(hubCenter, v, hubSize / 2 + gap + half(14 + p.rooms * 0.18));
    let lo = 0,
      hi = hubSize;
    for (let i = 0; i < 30; i++) {
      const t = (lo + hi) / 2;
      if (inRoom(add(hubCenter, v, t), hub)) lo = t;
      else hi = t;
    }
    const boundary = add(hubCenter, v, lo),
      near = add(boundary, v, gap);
    const wing = corridor(
      { kind: "line", a: near, b: far },
      "branch gallery",
      width,
    );
    portal(hub, wing, boundary, v, add(near, v, 0.6));
    const endShape = shape(true),
      endSize = 9,
      endCenter = add(far, v, endSize / 2 + gap);
    const end = addRoom(
      chamber(
        endCenter,
        endSize,
        endSize,
        a - Math.PI / 2,
        endShape,
        "Deep chamber",
        "terminal encounter",
      ),
    );
    portal(
      end,
      wing,
      add(endCenter, v, -endSize / 2),
      { x: -v.x, y: -v.y },
      add(far, v, -0.6),
    );
  }
  const candidateFrontages: {
    hall: Room;
    point: Point;
    normal: Point;
    axis: number;
    paired: number;
  }[] = [];
  for (const hall of passages) {
    const curve = hall.curve!,
      len = curveLength(curve);
    if (len < 5) continue;
    const count = Math.max(1, Math.floor((len - 3) / 9.5));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count,
        q = metricStation(curve, t),
        tangent = curveTangent(curve, t),
        normal = left(tangent);
      for (const side of [-1, 1])
        candidateFrontages.push({
          hall,
          point: q,
          normal: { x: normal.x * side, y: normal.y * side },
          axis: Math.atan2(tangent.y, tangent.x) + (side === 1 ? 0 : Math.PI),
          paired: i,
        });
    }
  }
  // Shared bays align opposing doors. Seeded priority distributes chambers across the motifs.
  const candidates = (
    (p.symmetry ?? 0.65) > 0.5
      ? candidateFrontages
      : shuffle(candidateFrontages, rng)
  ).sort((a, b) => (a.hall === spine ? -1 : 0) - (b.hall === spine ? -1 : 0));
  function canPlace(r: Room, target: Room, path: Point[], w: number): boolean {
    if (rooms.some((other) => !separated(r, other, 1.12))) return false;
    const polys = passagePolygons(path, w);
    for (const other of rooms) {
      if (other.id === target.id) continue;
      if (
        polys.some(
          (poly) =>
            polygonArea(clipping.intersection(poly, polygon(other))) > 0.00001,
        )
      )
        return false;
    }
    for (const existing of connections.filter((e) => e.type === "portal"))
      if (
        passagePolygons(existing.path, existing.width).some(
          (poly) =>
            polygonArea(clipping.intersection(poly, polygon(r))) > 0.00001,
        )
      )
        return false;
    return true;
  }
  const bayDimensions = new Map<
    string,
    { depth: number; breadth: number; shape: Shape }
  >();
  function fillSlot(slot: (typeof candidates)[number]): boolean {
    const { hall, point, normal, axis } = slot,
      bayKey = hall.id + ":" + slot.paired;
    let dimensions = bayDimensions.get(bayKey);
    if (
      !dimensions ||
      random(p.seed + ":pair:" + bayKey)() > (p.symmetry ?? 0.65)
    )
      dimensions = {
        depth: 5.5 + rng() * (2 + (p.variety ?? 0.8) * 2),
        breadth: 5.8 + rng() * 2.8,
        shape: shape(),
      };
    bayDimensions.set(bayKey, dimensions);
    const d = dimensions.depth,
      w = dimensions.breadth,
      chosenShape = dimensions.shape;
    for (const factor of [1, 0.86, 0.74]) {
      attempts++;
      const depth = Math.max(5, Math.round(d * factor)),
        breadth = Math.max(5, Math.round(w * factor));
      const doorPoint = add(point, normal, hall.passageWidth! / 2 + gap),
        c = add(doorPoint, normal, depth / 2);
      const r = chamber(
        c,
        breadth,
        depth,
        axis,
        chosenShape,
        p.theme === "crypt"
          ? "Burial chamber"
          : p.theme === "fortress"
            ? "Side chamber"
            : "Exploration chamber",
        "frontage chamber",
      );
      const path = [add(doorPoint, normal, 1), point];
      if (!canPlace(r, hall, path, 2)) {
        rejected++;
        continue;
      }
      addRoom(r);
      r.zone = hall === spine ? 1 : hall.motif === "branch gallery" ? 3 : 2;
      portal(r, hall, doorPoint, { x: -normal.x, y: -normal.y }, point);
      return true;
    }
    return false;
  }
  // Fill the least-served stretches first. A shared long corridor must not become an empty connector.
  const groups = new Map<string, typeof candidates>();
  for (const slot of candidates) {
    const k = slot.hall.id + ":" + slot.paired;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(slot);
  }
  const frontageGroups = [...groups.values()];
  const station = (hall: Room, q: Point) => {
    const c = hall.curve!;
    let t = 0,
      best = Infinity;
    for (let i = 0; i <= 80; i++) {
      const d = length(curvePoint(c, i / 80), q);
      if (d < best) {
        best = d;
        t = i / 80;
      }
    }
    return t * curveLength(c);
  };
  const uncovered = (slot: (typeof candidates)[number]) => {
    const h = slot.hall,
      at = station(h, slot.point),
      stops = [0, curveLength(h.curve!)];
    for (const e of connections.filter(
      (e) => e.from === h.id || e.to === h.id,
    )) {
      const q =
        e.type === "portal"
          ? e.path.at(-1)!
          : {
              x: (e.path[0].x + e.path[1].x) / 2,
              y: (e.path[0].y + e.path[1].y) / 2,
            };
      stops.push(station(h, q));
    }
    return Math.min(...stops.map((s) => Math.abs(s - at)));
  };
  while (frontageGroups.length && chamberCount < p.rooms) {
    frontageGroups.sort((a, b) => uncovered(b[0]) - uncovered(a[0]));
    const group = frontageGroups.shift()!;
    for (const slot of group) {
      if (chamberCount >= p.rooms) break;
      if (fillSlot(slot)) continue;
      if (slot.hall !== spine && slot.hall.curve!.kind === "line") {
        const c = slot.hall.curve!;
        for (const t of [0.72, 0.28])
          if (fillSlot({ ...slot, point: metricStation(c, t) })) break;
      }
    }
  }
  // Extend compact room groups from existing frontage rooms, using centered faces, never arbitrary wall pixels.
  for (let pass = 0; chamberCount < p.rooms && pass < 8; pass++) {
    for (const parent of shuffle([...coreRooms], rng)) {
      if (chamberCount >= p.rooms) break;
      const rings = roomRings(parent)[0],
        c = {
          x: rings.reduce((n, q) => n + q.x, 0) / rings.length,
          y: rings.reduce((n, q) => n + q.y, 0) / rings.length,
        };
      const facePorts: { point: Point; normal: Point; angle: number }[] = [];
      if (parent.shape === "circle") {
        for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
          const angle = a + (parent.axis ?? 0),
            n = { x: Math.cos(angle), y: Math.sin(angle) };
          let lo = 0,
            hi = Math.max(parent.w, parent.h) * 2;
          for (let k = 0; k < 28; k++) {
            const t = (lo + hi) / 2;
            if (inRoom(add(c, n, t), parent)) lo = t;
            else hi = t;
          }
          facePorts.push({ point: add(c, n, lo), normal: n, angle });
        }
      } else {
        for (let i = 0; i < rings.length; i++) {
          const a = rings[i],
            b = rings[(i + 1) % rings.length];
          if (length(a, b) < 3.2) continue;
          const point = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          let n = left(direction(a, b));
          if (inRoom(add(point, n, 0.1), parent)) n = { x: -n.x, y: -n.y };
          facePorts.push({ point, normal: n, angle: Math.atan2(n.y, n.x) });
        }
      }
      for (const port of shuffle(facePorts, rng)) {
        if (chamberCount >= p.rooms) break;
        const n = port.normal,
          angle = port.angle,
          parentDoor = port.point,
          size = Math.round(5.5 + rng() * 2);
        const newDoor = add(parentDoor, n, gap),
          newCenter = add(newDoor, n, size / 2);
        const child = chamber(
          newCenter,
          size,
          size,
          angle - Math.PI / 2,
          shape(),
          "Side vault",
          "compact chamber group",
        );
        const path = [add(newDoor, n, 1), add(parentDoor, n, -1)];
        attempts++;
        if (!canPlace(child, parent, path, 2)) {
          rejected++;
          continue;
        }
        addRoom(child);
        child.zone = parent.zone;
        motifs.add("compact chamber group");
        const e = portal(child, parent, newDoor, { x: -n.x, y: -n.y }, path[1]);
        doors.push({
          ...parentDoor,
          direction: 0,
          normal: n,
          inside: nearestCell(parent, path[1]),
          room: parent.id,
          connection: e.id,
          kind: "arch",
        });
        break;
      }
    }
  }
  // Classify graph edges by an actual spanning forest; geometric rings remain explicit graph cycles.
  const roots = rooms.map((r) => r.id);
  const root = (x: number): number =>
    roots[x] === x ? x : (roots[x] = root(roots[x]));
  for (const e of connections) {
    const a = root(e.from),
      b = root(e.to);
    if (a === b) {
      e.kind = "loop";
      e.detourSaved = 2;
    } else roots[a] = b;
  }
  const all = new Map<string, Point>();
  rooms.flatMap(roomCells).forEach((q) => all.set(key(q), q));
  connections.flatMap((e) => e.cells).forEach((q) => all.set(key(q), q));
  const footprints = [
    ...rooms.map(polygon),
    ...connections
      .filter((e) => e.type !== "junction")
      .flatMap((e) => passagePolygons(e.path, e.width)),
  ];
  const floor = sampleFloor(
    clipping.union(footprints[0], ...footprints.slice(1)),
  );
  all.clear();
  floor.forEach((q) => all.set(key(q), q));
  const distances = walk(center(entrance), new Set(all.keys())).previous;
  const farthest = coreRooms.reduce(
    (best, r) =>
      findRoute(center(entrance), center(r), new Set(all.keys())).length >
      findRoute(center(entrance), center(best), new Set(all.keys())).length
        ? r
        : best,
    hub,
  );
  farthest.role = "Goal chamber";
  const d: Dungeon = {
    version: "0.4.0",
    parameters: p,
    rooms,
    connections,
    doors,
    floor,
    entrance: center(entrance),
    exit: center(farthest),
    exitRoom: farthest.id,
    route: [],
    attempts,
    bound: 200,
    warnings: [],
    title: "",
    story: "",
    notes: [],
    props: [],
    water: [],
    metrics: {
      routingSearches: 0,
      routingExpanded: 0,
      routingFailures: 0,
      rejectedLength: 0,
      rejectedDetour: 0,
      rejectedBends: 0,
      rejectedCollision: rejected,
    },
    planner: {
      algorithm: "circulation-grammar-v1",
      motifs: [...motifs],
      chamberCount,
      arcCount: passages.filter((r) => r.curve?.kind === "arc").length,
      diagonalCount: passages.filter(
        (r) =>
          r.curve?.kind === "line" &&
          Math.abs(r.curve.a.x - r.curve.b.x) > 0.01 &&
          Math.abs(r.curve.a.y - r.curve.b.y) > 0.01,
      ).length,
      maxUninterruptedWalk: 0,
      rejectedPlacements: rejected,
      requestedRooms: p.rooms,
    },
  };
  if (chamberCount < p.rooms)
    d.warnings.push(
      `Placed ${chamberCount}/${p.rooms} chambers; remaining frontages failed clearance checks.`,
    );
  if (distances.size !== floor.length)
    d.warnings.push("Raster connectivity requires review.");
  // Quantify empty travel between doors and junctions along each circulation primitive.
  for (const hall of passages) {
    const curve = hall.curve!,
      len = curveLength(curve),
      stops = [0, len];
    for (const e of connections.filter(
      (e) => e.from === hall.id || e.to === hall.id,
    )) {
      const q =
        e.type === "portal"
          ? e.path.at(-1)!
          : {
              x: (e.path[0].x + e.path[1].x) / 2,
              y: (e.path[0].y + e.path[1].y) / 2,
            };
      let best = 0,
        dist = Infinity;
      for (let i = 0; i <= 100; i++) {
        const next = length(curvePoint(curve, i / 100), q);
        if (next < dist) {
          best = i / 100;
          dist = next;
        }
      }
      stops.push(best * len);
    }
    stops.sort((a, b) => a - b);
    d.planner!.maxUninterruptedWalk = Math.max(
      d.planner!.maxUninterruptedWalk,
      ...stops.slice(1).map((v, i) => v - stops[i]),
    );
  }
  for (const r of coreRooms) {
    if (
      r.id !== 0 &&
      r.id !== d.exitRoom &&
      connections.filter((e) => e.from === r.id || e.to === r.id).length ===
        1 &&
      rng() < (p.secrets ?? 0) * 0.35
    )
      r.secret = true;
  }
  populateDungeon(d);
  if (p.levels) {
    d.stairs = [];
    for (const [r, up] of [
      [entrance, true],
      [farthest, false],
    ] as const) {
      const q = center(r),
        stair = {
          room: r.id,
          center: { x: q.x + 0.5, y: q.y + 0.5 },
          innerRadius: 1,
          width: 1.5,
          start: up ? 0 : Math.PI,
          sweep: up ? Math.PI / 2 : Math.PI,
          treads: up ? 8 : 12,
          direction: up ? ("up" as const) : ("down" as const),
        };
      const outline = curveOutline(
        {
          kind: "arc",
          center: stair.center,
          radius: stair.innerRadius + stair.width / 2,
          start: stair.start,
          sweep: stair.sweep,
        },
        stair.width,
      );
      if (outline.every((point) => inRoom(point, r))) {
        d.stairs.push(stair);
        d.props = d.props.filter(
          (prop) =>
            prop.room !== r.id ||
            !["stairs-up", "stairs-down"].includes(prop.kind),
        );
      }
    }
  }
  d.route = findRoute(d.entrance, d.exit, traversable(d));
  d.story =
    "Shared galleries, aligned doorways and planned return routes. Rooms grow from the circulation structure.";
  // The public model is a JSON value: normalize signed zero and omit undefined fields at this boundary.
  return JSON.parse(JSON.stringify(d)) as Dungeon;
}
