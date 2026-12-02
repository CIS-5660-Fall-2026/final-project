import clipping from "polygon-clipping";
import type { Dungeon } from "./types.ts";
import { rectPolygon, roomPolygon } from "./geometry.ts";
import { polygonArea } from "./planner.ts";
import { functionalPorts, roomPorts } from "./room-modules.ts";
import { auditQuarterTurn } from "./quarter-turns.ts";
import { curveLength } from "./curves.ts";
import { layoutQuality } from "./layout-quality.ts";
import { planReturns } from "./return-program.ts";
import { spatialQuality } from "./spatial-quality.ts";
import { auditExtendedRoute } from "./connection-candidates.ts";
import { connectionPolygons } from "./connection-geometry.ts";
import { passagePolygons } from "./passages.ts";

/** Audit architectural promises separately from connectivity and drawing. */
export function validateSpatialProgram(d: Dungeon): string[] {
  if (!d.program)
    return d.planner?.algorithm === "spatial-program-v2"
      ? ["Missing spatial program"]
      : [];
  const errors = new Set<string>(),
    fail = (condition: boolean, message: string) => {
      if (condition) errors.add(message);
    };
  const p = d.program,
    onHalf = (v: number) =>
      Number.isFinite(v) && Math.abs(v * 2 - Math.round(v * 2)) < 1e-6;
  if (
    !Array.isArray(p.rooms) ||
    p.rooms.length !== d.rooms.length ||
    !Array.isArray(p.required) ||
    !Array.isArray(p.optional)
  )
    return ["Invalid spatial program"];
  if (
    p.rooms.some(
      (r, i) =>
        r.id !== i ||
        (r.parent !== null &&
          (!Number.isInteger(r.parent) || r.parent < 0 || r.parent >= i)),
    )
  )
    return ["Invalid program parent ordering"];
  const componentInterfaces = p.interfaceRules === "component-ports-v1";
  fail(!!p.returnStage && !p.returns, "Missing pre-placement return program");
  if (p.quality) {
    const actual = spatialQuality(d.rooms, d.connections, d.exitRoom);
    fail(
      (Object.keys(actual) as (keyof typeof actual)[]).some(
        (k) =>
          !Number.isFinite(p.quality![k]) ||
          Math.abs(actual[k] - p.quality![k]) > 1e-6,
      ),
      "Spatial quality report disagrees with geometry and routes",
    );
  }
  if (p.returns) {
    fail(
      JSON.stringify(p.returns) !==
        JSON.stringify(planReturns(p.rooms, d.parameters, p.revision ?? 0, p.returns.policy)),
      "Return intent disagrees with the abstract program",
    );
    const realized = d.connections.filter((e) => e.returnIntent !== undefined);
    fail(
      realized.length < p.returns.minimum ||
        p.returnStage !== "before-destinations",
      "Required planned return was not realized",
    );
    for (const e of realized) {
      const intent = p.returns.alternatives.find(
        (i) => i.id === e.returnIntent,
      );
      fail(
        !intent ||
          intent.from !== e.from ||
          intent.to !== e.to ||
          e.kind !== "loop",
        "Return edge does not match its declared intent",
      );
    }
  }
  if (p.regions) {
    for (const region of p.regions) {
      const members = d.rooms.filter((r) => r.district === region.id);
      fail(
        !region.members.includes(region.anchor) ||
          members.length !== region.members.length ||
          members.some(
            (r) =>
              !region.members.includes(r.id) ||
              r.spatial?.organization !== region.mode ||
              r.spatial?.regionAxis !== region.axis,
          ),
        "Region organization disagrees with its spaces",
      );
    }
  }
  if (p.composition) {
    const actual = layoutQuality(d.rooms);
    actual.issues.forEach((message) => errors.add(message));
    fail(
      !p.composition.accepted ||
        p.composition.issues.length > 0 ||
        (["aspectRatio", "principalAspect", "occupancy"] as const).some(
          (k) =>
            !Number.isFinite(p.composition![k]) ||
            Math.abs(p.composition![k] - actual[k]) > 1e-6,
        ),
      "Layout composition report disagrees with geometry",
    );
  }
  fail(
    componentInterfaces && d.rooms.filter((r) => r.regular).length > 1,
    "Repeated focal rooms lack a hierarchy",
  );
  fail(p.objective !== d.exitRoom, "Program goal disagrees with exit");
  const pair = (a: number, b: number) => [a, b].sort((a, b) => a - b).join(":");
  const required = new Set(p.required.map((e) => pair(e.from, e.to)));
  fail(
    required.size !== d.rooms.length - 1 ||
      p.required.some(
        (e) =>
          !d.connections.some(
            (c) =>
              c.kind === "tree" && pair(c.from, c.to) === pair(e.from, e.to),
          ),
      ),
    "Required adjacency not realized",
  );
  fail(
    p.optional.some(
      (e) =>
        !d.connections.some(
          (c) => c.kind === "loop" && pair(c.from, c.to) === pair(e.from, e.to),
        ),
    ) ||
      p.optional.length !==
        d.connections.filter((e) => e.kind === "loop").length,
    "Optional adjacency disagrees with graph",
  );
  for (const r of d.rooms) {
    const spec = p.rooms[r.id];
    if (!spec?.spatial || !Array.isArray(spec.area) || !r.spatial) {
      errors.add("Missing room program");
      continue;
    }
    fail(
      r.purpose !== spec.purpose ||
        r.access !== spec.access ||
        r.parent !== spec.parent ||
        JSON.stringify(r.spatial) !== JSON.stringify(spec.spatial),
      "Room disagrees with its spatial program",
    );
    const doors =
        r.spaceType === "circulation"
          ? d.connections
              .filter((e) => e.from === r.id || e.to === r.id)
              .map((e) => {
                const points = e.from === r.id ? e.path : [...e.path].reverse(),
                  a = points[0],
                  b = points[1],
                  length = Math.hypot(b.x - a.x, b.y - a.y),
                  normal = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
                return {
                  x: a.x + normal.x,
                  y: a.y + normal.y,
                  normal,
                  room: r.id,
                  connection: e.id,
                };
              })
          : d.doors.filter((q) => q.room === r.id),
      treeDoors = doors.filter(
        (q) => d.connections[q.connection]?.kind === "tree",
      );
    fail(
      r.access === "private" && doors.length !== 1,
      "Terminal room became a through route",
    );
    fail(
      r.access === "public" && doors.length < 2,
      "Circulation space became a dead end",
    );
    const faces = new Set(
      treeDoors.map((q) => q.normal.x.toFixed(4) + "," + q.normal.y.toFixed(4)),
    );
    fail(
      faces.size < spec.spatial.minimumFaces,
      "Too few distinct doorway faces",
    );
    if (
      ["opposed", "orthogonal"].includes(spec.spatial.doorRelation) &&
      spec.construction !== "gallery" &&
      treeDoors.length === 2
    ) {
      const [a, b] = treeDoors,
        dot = a.normal.x * b.normal.x + a.normal.y * b.normal.y;
      fail(
        spec.spatial.doorRelation === "opposed"
          ? dot > -0.999
          : Math.abs(dot) > 0.001,
        "Door axes violate the circulation role",
      );
    }
    if (spec.construction === "gallery") {
      const vertical = r.h > r.w,
        side = (q: (typeof doors)[number]) =>
          vertical ? Math.abs(q.normal.x) > 0.9 : Math.abs(q.normal.y) > 0.9;
      const leaves = doors.filter((q) => {
        const e = d.connections[q.connection],
          other = d.rooms[e.from === r.id ? e.to : e.from];
        return other?.access === "private" && other.parent === r.id;
      });
      fail(
        leaves.some((q) => !side(q)),
        "Gallery destination is not on a side frontage",
      );
      fail(
        leaves.length >= 2 &&
          new Set(leaves.map((q) => (vertical ? q.normal.x : q.normal.y)))
            .size !== 2,
        "Gallery does not serve both sides",
      );
    }
    const area = polygonArea([roomPolygon(r)]);
    const expectedLayout =
      spec.construction === "wings"
        ? "paired-wings"
        : spec.construction === "annex"
          ? spec.access === "public"
            ? "turning-bays"
            : "recessed-end"
          : spec.access === "public" && spec.construction === "sequence"
            ? "offset-bays"
            : undefined;
    fail(
      componentInterfaces && spec.spatial.portLayout !== expectedLayout,
      "Room construction lacks its functional interfaces",
    );
    if (componentInterfaces && expectedLayout) {
      const sockets = functionalPorts(r);
      fail(
        sockets.length !==
          (expectedLayout === "paired-wings"
            ? 3
            : expectedLayout === "recessed-end"
              ? 1
              : 2) ||
          sockets.some(
            (socket) =>
              !treeDoors.some((q) => {
                const edge = d.connections[q.connection];
                const incoming = edge.from === r.parent || edge.to === r.parent;
                return (
                  incoming === (socket.socket === "entry") &&
                  Math.hypot(q.x - socket.point.x, q.y - socket.point.y) <
                    1e-6 &&
                  q.normal.x * socket.normal.x + q.normal.y * socket.normal.y >
                    0.999
                );
              }),
          ),
        "Required route does not use the room's component interfaces",
      );
    }
    if (componentInterfaces && spec.construction === "wings") {
      const children = d.rooms.filter((q) => q.parent === r.id);
      fail(
        r.access !== "public" ||
          treeDoors.length !== 3 ||
          children.length !== 2 ||
          children.some((q) => q.access !== "public"),
        "Winged room does not distribute to two onward branches",
      );
    }
    if (spec.construction === "passage") {
      fail(
        r.spaceType !== "circulation" ||
          !r.components?.every(
            (c) =>
              Math.min(c.w, c.h) === 2 &&
              Math.max(c.w, c.h) >= 6 &&
              Math.max(c.w, c.h) <= 12,
          ),
        "Passage does not retain its narrow circulation metric",
      );
      fail(
        d.props.some((p) => p.room === r.id),
        "Furnishings obstruct dedicated circulation",
      );
      const ends = treeDoors.filter((q) => {
        const edge = d.connections[q.connection],
          other = d.rooms[edge.from === r.id ? edge.to : edge.from];
        return other.access === "public";
      });
      if (ends.length === 2) {
        const dot =
          ends[0].normal.x * ends[1].normal.x +
          ends[0].normal.y * ends[1].normal.y;
        fail(
          spec.spatial.passageTurn ? Math.abs(dot) > 0.001 : dot > -0.999,
          "Passage entry/exit axes do not match its centerline",
        );
      }
    }
    fail(
      area < spec.area[0] || area > spec.area[1],
      "Room violates its area budget",
    );
    if (spec.construction === "regular") {
      if (!r.regular || r.purpose !== "Hall" || !r.rings?.[0]) {
        errors.add("Invalid regular focal space");
        continue;
      }
      const g = r.regular,
        ring = r.rings[0];
      fail(
        componentInterfaces &&
          (r.access !== "public" ||
            faces.size < 3 ||
            treeDoors.filter((q) => {
              const e = d.connections[q.connection];
              const neighbor = d.rooms[e.from === r.id ? e.to : e.from];
              return (
                neighbor.access === "public" ||
                neighbor.spatial?.routeTags.includes("entrance")
              );
            }).length < 2),
        "Focal hall does not distribute public circulation",
      );
      fail(
        ring.length !== g.sides ||
          ring.some(
            (q) =>
              Math.abs(
                Math.hypot(q.x - g.center.x, q.y - g.center.y) - g.radius,
              ) > 1e-5,
          ),
        "Focal space is not a true circle or regular polygon",
      );
      const expected = 2 * g.radius * Math.sin(Math.PI / g.sides);
      fail(
        ring.some(
          (q, i) =>
            Math.abs(
              Math.hypot(
                q.x - ring[(i + 1) % ring.length].x,
                q.y - ring[(i + 1) % ring.length].y,
              ) - expected,
            ) > 1e-5,
        ),
        "Focal polygon has unequal edges",
      );
    } else {
      if (
        !Array.isArray(r.components) ||
        r.components.length < 1 ||
        r.components.length > 4
      ) {
        errors.add("Missing rectangular room construction");
        continue;
      }
      if (
        r.components.some(
          (c) => ![c.x, c.y, c.w, c.h].every(onHalf) || c.w <= 0 || c.h <= 0,
        )
      ) {
        errors.add("Room modules leave the half-tile metric");
        continue;
      }
      const polys = r.components.map((c) => rectPolygon(c.x, c.y, c.w, c.h)),
        union = clipping.union(polys[0], ...polys.slice(1));
      fail(
        union.length !== 1 ||
          union[0].length !== 1 ||
          polygonArea(clipping.xor(union, roomPolygon(r))) > 1e-6,
        "Rectangle assembly disagrees with room contour",
      );
      const expected =
        spec.construction === "passage"
          ? spec.spatial.passageTurn
            ? 2
            : 1
          : spec.construction === "annex"
            ? 2
            : spec.construction === "wings"
              ? 3
              : spec.construction === "sequence"
                ? 3
                : 1;
      fail(
        r.components.length < expected ||
          r.components.length >
            expected + Number(spec.construction === "sequence"),
        "Construction does not match spatial demand",
      );
    }
  }
  for (const e of d.connections) {
    if (e.routeFamily) {
      auditExtendedRoute(e, d.parameters.maxCorridorLength ?? 12).forEach(
        (message) => errors.add(message),
      );
      fail(
        e.routeFamily === "diagonal" && d.parameters.diagonals === false,
        "Diagonal return is not enabled",
      );
      fail(
        e.routeFamily === "semicircle" && d.parameters.curves === false,
        "Curved return is not enabled",
      );
      const polygons = connectionPolygons(e),
        clearance = connectionPolygons({ ...e, width: 3 });
      for (const r of d.rooms) {
        if (r.id !== e.from && r.id !== e.to) {
          fail(
            clearance.some(
              (poly) =>
                polygonArea(clipping.intersection(poly, roomPolygon(r))) > 1e-6,
            ),
            "Extended connection loses clearance to an unrelated room",
          );
          continue;
        }
        const path = r.id === e.from ? e.path : [...e.path].reverse(),
          a = path[0],
          b = path[1],
          len = Math.hypot(b.x - a.x, b.y - a.y),
          normal = { x: (b.x - a.x) / len, y: (b.y - a.y) / len },
          point = { x: a.x + normal.x, y: a.y + normal.y };
        fail(
          !roomPorts(r).some(
            (port) =>
              Math.hypot(port.point.x - point.x, port.point.y - point.y) <
                1e-6 &&
              port.normal.x * normal.x + port.normal.y * normal.y > 0.999999,
          ),
          "Extended connection misses a real wall interface",
        );
        const stub = passagePolygons([a, point], 2)[0];
        fail(
          polygons.some(
            (poly) =>
              polygonArea(
                clipping.difference(
                  clipping.intersection(poly, roomPolygon(r)),
                  stub,
                ),
              ) > 1e-5,
          ),
          "Extended connection cuts through its endpoint room",
        );
      }
      fail(
        d.connections.some(
          (other) =>
            other.id !== e.id &&
            connectionPolygons(other).some((poly) =>
              clearance.some(
                (clear) =>
                  polygonArea(clipping.intersection(poly, clear)) > 1e-6,
              ),
            ),
        ),
        "Extended connection overlaps another passage",
      );
    } else if (e.type === "curved" && e.curves) {
      auditQuarterTurn(
        e.curves,
        e.path,
        e.width,
        d.parameters.maxCorridorLength ?? 12,
      ).forEach((message) => errors.add(message));
      fail(
        d.parameters.curves === false || e.kind !== "loop",
        "Curved return is not enabled",
      );
      const length = e.curves.reduce((sum, c) => sum + curveLength(c), 0) - 2;
      fail(
        Math.abs(e.quality.length - length) > 1e-6 ||
          e.quality.detourRatio > 1.35 ||
          e.quality.length > e.quality.lengthLimit,
        "Incorrect curved passage quality",
      );
    } else if (e.type === "return") {
      const length =
        e.path
          .slice(1)
          .reduce(
            (n, q, i) => n + Math.hypot(q.x - e.path[i].x, q.y - e.path[i].y),
            0,
          ) - 2;
      const first = e.path[0],
        second = e.path[1],
        last = e.path.at(-1)!,
        previous = e.path.at(-2)!;
      const move = (a: typeof first, b: typeof first) => {
        const n = Math.hypot(b.x - a.x, b.y - a.y);
        return { x: a.x + (b.x - a.x) / n, y: a.y + (b.y - a.y) / n };
      };
      const start = move(first, second),
        end = move(last, previous),
        direct = Math.hypot(end.x - start.x, end.y - start.y);
      fail(
        e.returnIntent === undefined ||
          e.curves !== undefined ||
          e.path.length > 4 ||
          e.path.some(
            (q, i) =>
              ![q.x, q.y].every(onHalf) ||
              (i > 0 &&
                Math.abs(q.x - e.path[i - 1].x) > 1e-6 &&
                Math.abs(q.y - e.path[i - 1].y) > 1e-6),
          ) ||
          !Number.isFinite(direct) ||
          direct <= 0 ||
          Math.abs(e.quality.directDistance - direct) > 1e-6 ||
          Math.abs(e.quality.detourRatio - length / direct) > 1e-6 ||
          e.quality.bends !== e.path.length - 2 ||
          e.quality.diagonalSegments !== 0 ||
          Math.abs(e.quality.length - length) > 1e-6 ||
          length > (d.parameters.maxCorridorLength ?? 12) + 1e-6 ||
          e.quality.detourRatio > 1.45,
        "Invalid planned return geometry",
      );
    } else if (e.type === "angled") {
      fail(
        !!e.curves ||
          e.path.length !== 3 ||
          e.quality.length > 7.01 ||
          e.quality.detourRatio > 1.2 ||
          ![d.rooms[e.from], d.rooms[e.to]].some((r) => r.regular?.sides === 6),
        "Invalid angled hexagonal-hall connection",
      );
    } else {
      fail(
        e.type !== "portal" ||
          !!e.curves ||
          e.path.length !== 2 ||
          e.quality.length > 5.01,
        "Program connection exceeds direct doorway budget",
      );
    }
    fail(
      e.kind === "loop" &&
        (d.rooms[e.from]?.access === "private" ||
          d.rooms[e.to]?.access === "private"),
      "Return route crosses a terminal room",
    );
  }
  return [...errors];
}
