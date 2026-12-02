import clipping from "polygon-clipping";
import type { Dungeon, Point, Validation } from "./types.ts";
import { center, key, roomCells, walk } from "./grid.ts";
import { inRoom, inRing, roomRings, cleanRing } from "./shapes.ts";
import {
  curveOutline,
  curveLength,
  curvePoint,
  curveTangent,
  length,
} from "./curves.ts";
import { polygonArea } from "./planner.ts";
import { dungeonGeometry, roomPolygon } from "./geometry.ts";
import { passagePolygons, samplePassage } from "./passages.ts";
import { propCells, traversable } from "./population.ts";
import { polygonBounds, polygonContains } from "./tiles.ts";
import { connectionCells, connectionPolygons } from "./connection-geometry.ts";

/** An independent audit of the declared graph against continuous footprints and the sampled navigation floor. */
export function validatePlannedDungeon(d: Dungeon): Validation {
  const errors = new Set<string>(),
    expected = new Set<string>(),
    graph = d.rooms.map(() => new Set<number>());
  const fail = (condition: boolean, message: string) => {
    if (condition) errors.add(message);
  };
  const finite = (p: Point) =>
    !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
  fail(d.rooms.length === 0, "Empty dungeon");
  for (const [i, r] of d.rooms.entries()) {
    fail(
      r.id !== i ||
        ![r.x, r.y, r.w, r.h].every(Number.isInteger) ||
        r.w <= 0 ||
        r.h <= 0,
      "Invalid space bounds",
    );
    fail(
      !r.rings?.length ||
        roomRings(r).some(
          (ring) => ring.length < 3 || ring.some((q) => !finite(q)),
        ),
      "Invalid space contour",
    );
    for (const q of roomCells(r)) {
      expected.add(key(q));
      fail(
        Math.abs(q.x) > d.bound || Math.abs(q.y) > d.bound,
        "Space outside map bounds",
      );
    }
    if (r.curve) {
      const c = r.curve;
      fail(
        !Number.isFinite(r.passageWidth) || r.passageWidth! < 2,
        "Invalid circulation width",
      );
      if (c.kind === "arc") {
        fail(
          c.radius <= r.passageWidth! / 2 + 0.4,
          "Arc inner radius is too small",
        );
        fail(d.parameters.curves === false, "Arc in straight-only mode");
      }
      if (c.kind === "line" && d.parameters.diagonals === false)
        fail(
          Math.abs(c.a.x - c.b.x) > 1e-5 && Math.abs(c.a.y - c.b.y) > 1e-5,
          "Oblique circulation in orthogonal mode",
        );
      const expectedRing = cleanRing(curveOutline(c, r.passageWidth!));
      fail(
        expectedRing.length !== r.rings![0].length ||
          expectedRing.some(
            (q, j) => !r.rings![0][j] || length(q, r.rings![0][j]) > 1e-6,
          ),
        "Circulation walls disagree with centerline",
      );
    }
  }
  const pairs = new Set<string>();
  for (const [i, e] of d.connections.entries()) {
    const a = d.rooms[e.from],
      b = d.rooms[e.to];
    if (!a || !b || a === b) {
      errors.add("Invalid graph edge");
      continue;
    }
    const pair =
      [e.from, e.to].sort((x, y) => x - y).join(":") +
      (e.type === "junction"
        ? ":" +
          e.path.map((q) => q.x.toFixed(3) + "," + q.y.toFixed(3)).join(";")
        : "");
    fail(e.id !== i || pairs.has(pair), "Duplicate graph edge");
    pairs.add(pair);
    graph[e.from].add(e.to);
    graph[e.to].add(e.from);
    fail(
      e.path.length < 2 || e.path.some((q) => !finite(q)),
      "Invalid portal centerline",
    );
    if (e.type === "junction") {
      fail(
        a.spaceType !== "circulation" || b.spaceType !== "circulation",
        "Junction does not join circulation spaces",
      );
      const combined = clipping.union(roomPolygon(a), roomPolygon(b));
      fail(combined.length !== 1, "Declared junction has no physical opening");
      continue;
    }
    fail(e.width < 1.8 || e.width > 3.5, "Invalid portal width");
    fail(
      !inRoom(e.path[0], a) || !inRoom(e.path.at(-1)!, b),
      "Portal endpoint misses its space",
    );
    const samples = connectionCells(e).filter(
        (q) => !d.rooms.some((r) => inRoom({ x: q.x + 0.5, y: q.y + 0.5 }, r)),
      ),
      sampled = new Set(samples.map(key));
    fail(
      sampled.size !== e.cells.length ||
        e.cells.some((q) => !sampled.has(key(q))),
      "Portal cells disagree with geometry",
    );
    e.cells.forEach((q) => expected.add(key(q)));
    for (const other of d.rooms) {
      if (other === a || other === b) continue;
      fail(
        connectionPolygons(e).some(
          (poly) =>
            polygonArea(clipping.intersection(poly, roomPolygon(other))) > 1e-5,
        ),
        "Portal intersects an unrelated space",
      );
    }
    const attached = d.doors.filter((q) => q.connection === e.id);
    fail(
      attached.length !==
        [a, b].filter((r) => r.spaceType === "chamber").length,
      "Missing or duplicate door opening",
    );
    for (const door of attached) {
      const r = d.rooms[door.room],
        n = door.normal;
      if (!r || !finite(door) || !finite(n)) {
        errors.add("Invalid door");
        continue;
      }
      fail(Math.abs(Math.hypot(n.x, n.y) - 1) > 1e-5, "Invalid door normal");
      fail(
        !inRoom({ x: door.x - n.x * 0.05, y: door.y - n.y * 0.05 }, r) ||
          inRoom({ x: door.x + n.x * 0.05, y: door.y + n.y * 0.05 }, r),
        "Door is not on the room boundary",
      );
      const points = door.room === e.from ? e.path : [...e.path].reverse(),
        v = { x: points[1].x - points[0].x, y: points[1].y - points[0].y };
      fail(
        Math.abs(v.x * n.y - v.y * n.x) > 1e-5 ||
          Math.abs(
            (door.x - points[0].x) * v.y - (door.y - points[0].y) * v.x,
          ) > 1e-5,
        "Door axis disagrees with passage",
      );
      // Check usable width through the threshold, not just a single navigable point.
      const polys = connectionPolygons(e);
      for (const t of [-0.7, 0, 0.7]) {
        const q = { x: door.x - n.y * t, y: door.y + n.x * t };
        fail(
          !polys.some((poly) =>
            inRing(
              q,
              poly[0].map(([x, y]) => ({ x, y })),
            ),
          ),
          "Door threshold has a seam",
        );
      }
    }
  }
  for (let i = 0; i < d.rooms.length; i++)
    for (let j = 0; j < i; j++) {
      const a = d.rooms[i],
        b = d.rooms[j];
      if (
        a.x > b.x + b.w ||
        b.x > a.x + a.w ||
        a.y > b.y + b.h ||
        b.y > a.y + a.h
      )
        continue;
      const overlap = polygonArea(
        clipping.intersection(roomPolygon(a), roomPolygon(b)),
      );
      if (overlap < 1e-5) continue;
      fail(
        a.spaceType !== "circulation" ||
          b.spaceType !== "circulation" ||
          !graph[i].has(j),
        "Unmodeled overlapping spaces",
      );
    }
  const floor = new Set(d.floor.map(key));
  const geom = dungeonGeometry(d),
    extents = polygonBounds(geom.polygons),
    contains = polygonContains(geom.polygons);
  // Interior joins belong to the floor even when the center lies on both primitive boundaries.
  expected.clear();
  for (let y = extents.y; y < extents.bottom; y++)
    for (let x = extents.x; x < extents.right; x++)
      if (contains({ x: x + 0.5, y: y + 0.5 })) expected.add(key({ x, y }));
  fail(
    floor.size !== d.floor.length ||
      floor.size !== expected.size ||
      [...expected].some((q) => !floor.has(q)),
    "Walkable grid disagrees with geometry",
  );
  const reached = new Set([0]),
    queue = [0];
  for (let i = 0; i < queue.length; i++)
    for (const n of graph[queue[i]] ?? [])
      if (!reached.has(n)) {
        reached.add(n);
        queue.push(n);
      }
  fail(reached.size !== d.rooms.length, "Disconnected space graph");
  const reachable = walk(d.entrance, floor).queue;
  fail(reachable.length !== floor.size, "Disconnected floor geometry");
  fail(geom.polygons.length !== 1, "Disconnected continuous floor");
  for (const q of d.floor)
    fail(
      !geom.polygons.some(
        (poly) =>
          inRing(
            { x: q.x + 0.5, y: q.y + 0.5 },
            poly[0].map(([x, y]) => ({ x, y })),
          ) &&
          !poly.slice(1).some((ring) =>
            inRing(
              { x: q.x + 0.5, y: q.y + 0.5 },
              ring.map(([x, y]) => ({ x, y })),
            ),
          ),
      ),
      "Navigation sample outside continuous floor",
    );
  const onFloor = (q: Point) =>
    geom.polygons.some(
      (poly) =>
        inRing(
          q,
          poly[0].map(([x, y]) => ({ x, y })),
        ) &&
        !poly.slice(1).some((ring) =>
          inRing(
            q,
            ring.map(([x, y]) => ({ x, y })),
          ),
        ),
    );
  for (const r of d.rooms.filter((r) => r.curve)) {
    const c = r.curve!;
    for (let j = 0; j <= 20; j++) {
      const q = curvePoint(c, j / 20);
      // Exposed endpoints are end walls; interior samples must admit a finite-radius body.
      if (j === 0 || j === 20) continue;
      for (let k = 0; k < 8; k++)
        fail(
          !onFloor({
            x: q.x + 0.45 * Math.cos((k * Math.PI) / 4),
            y: q.y + 0.45 * Math.sin((k * Math.PI) / 4),
          }),
          "Insufficient corridor body clearance",
        );
    }
  }
  const usable = traversable(d),
    seen = walk(d.entrance, usable).previous;
  fail(
    d.rooms.some((r) => !seen.has(key(center(r)))),
    "Props block access to a space",
  );
  fail(
    !d.route.length ||
      key(d.route[0]) !== key(d.entrance) ||
      key(d.route.at(-1)!) !== key(d.exit),
    "Invalid route endpoints",
  );
  fail(
    d.route.some(
      (q, i) =>
        !usable.has(key(q)) ||
        (i > 0 &&
          Math.abs(q.x - d.route[i - 1].x) +
            Math.abs(q.y - d.route[i - 1].y) !==
            1),
    ),
    "Invalid walkable route",
  );
  for (const prop of d.props)
    fail(
      !d.rooms[prop.room] ||
        propCells(prop).some(
          (q) => !roomCells(d.rooms[prop.room]).some((c) => key(c) === key(q)),
        ),
      "Prop outside its room",
    );
  for (const door of d.doors.filter((q) => q.kind === "locked")) {
    const keyProp = d.props.find(
      (p) => p.kind === "key" && p.keyId === door.keyId,
    );
    if (!keyProp) {
      errors.add("Locked door has no key");
      continue;
    }
    const accessible = new Set([0]),
      q = [0];
    for (let i = 0; i < q.length; i++)
      for (const e of d.connections) {
        if (e.id === door.connection) continue;
        const n = e.from === q[i] ? e.to : e.to === q[i] ? e.from : -1;
        if (n >= 0 && !accessible.has(n)) {
          accessible.add(n);
          q.push(n);
        }
      }
    fail(!accessible.has(keyProp.room), "Key is behind its own lock");
  }
  fail(
    d.water.some((q) => !floor.has(key(q)) || q.depth < 0 || q.depth > 1),
    "Invalid water field",
  );
  fail(
    d.planner!.chamberCount !==
      d.rooms.filter((r) => r.spaceType === "chamber").length,
    "Incorrect chamber count",
  );
  return {
    valid: errors.size === 0,
    errors: [...errors],
    reachableRooms: reached.size,
    reachableCells: reachable.length,
    components: reachable.length === floor.size ? 1 : 2,
    loops: d.connections.length - d.rooms.length + 1,
  };
}
