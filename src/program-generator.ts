import clipping from "polygon-clipping";
import type {
  Connection,
  Direction,
  Door,
  Dungeon,
  Parameters,
  Point,
  Room,
  Curve,
  PassageQuality,
} from "./types.ts";
import { makeProgram } from "./spatial-program.ts";
import type { SpatialProgram, SpaceSpec } from "./spatial-program.ts";
import {
  roomVariants,
  roomPorts,
  transformRoom,
  spacesClear,
  half,
} from "./room-modules.ts";
import type { Port } from "./room-modules.ts";
import { random, shuffle } from "./random.ts";
import { center, directions, findRoute, roomCells } from "./grid.ts";
import { inRoom } from "./shapes.ts";
import { roomPolygon } from "./geometry.ts";
import { sampleFloor } from "./tiles.ts";
import { passagePolygons, samplePassage } from "./passages.ts";
import { polygonArea } from "./planner.ts";
import { populateDungeon, traversable } from "./population.ts";
import { longestCirculationRun } from "./circulation-metrics.ts";
import { connectionCells, connectionPolygons } from "./connection-geometry.ts";
import { quarterTurnCandidates } from "./quarter-turns.ts";
import { layoutQuality } from "./layout-quality.ts";
import { returnRoutes } from "./return-routing.ts";
import { spatialQuality } from "./spatial-quality.ts";
import { overlapArea } from "./search-geometry.ts";
import type { Polygon } from "polygon-clipping";
import {
  diagonalReturnCandidates,
  semicircleCandidates,
} from "./connection-candidates.ts";
import type { RouteFamily } from "./connection-candidates.ts";
import { branchDemand } from "./branch-planning.ts";
import { planReturns } from "./return-program.ts";
import { assessImprovement, compositionRegressions, projectedBranchDemand } from "./layout-improvement.ts";

interface Link {
  from: number;
  to: number;
  a: Port;
  b: Port;
  kind: "tree" | "loop";
  curves?: Curve[];
  path?: Point[];
  quality?: PassageQuality;
  returnIntent?: number;
  routeFamily?: RouteFamily;
}
interface Candidate {
  rooms: Room[];
  links: Link[];
  score: number;
  attempts: number;
  backtracks: number;
  revision: number;
  program: SpatialProgram;
  quality: ReturnType<typeof spatialQuality>;
}
export interface SearchAttempt {
  stage?: "composition-repair";
  revision: number;
  expansions: number;
  probes: number;
  rejectedCompositions: number;
  accepted: boolean;
  deepest?: number;
  reservations?: number;
  score?: number;
  quality?: ReturnType<typeof spatialQuality>;
}
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const searchCenter = (r: Room) => r.anchor ?? center(r);
const shifted = (p: Point, n: Point, d: number) => ({
  x: p.x + n.x * d,
  y: p.y + n.y * d,
});
const line = (link: Link) =>
  link.path ?? [
    shifted(link.a.point, link.a.normal, -1),
    shifted(link.b.point, link.b.normal, -1),
  ];
// These caches only see immutable search objects, never mutable imported/editor geometry.
const roomGeometryCache = new WeakMap<Room, Polygon>();
function searchPolygon(room: Room) {
  let p = roomGeometryCache.get(room);
  if (!p) {
    p = roomPolygon(room);
    roomGeometryCache.set(room, p);
  }
  return p;
}
const linkGeometryCache = new WeakMap<Link, Map<number, Polygon[]>>();
function linkPolygons(link: Link, width = 2) {
  let byWidth = linkGeometryCache.get(link);
  if (!byWidth) {
    byWidth = new Map();
    linkGeometryCache.set(link, byWidth);
  }
  let polygons = byWidth.get(width);
  if (!polygons) {
    polygons = connectionPolygons({
      path: line(link),
      curves: link.curves,
      width,
    });
    byWidth.set(width, polygons);
  }
  return polygons;
}
const touchesLink = (r: Room, e: Link) => {
  const points = line(e);
  return !(
    r.x + r.w < Math.min(...points.map((p) => p.x)) - 1 ||
    r.x > Math.max(...points.map((p) => p.x)) + 1 ||
    r.y + r.h < Math.min(...points.map((p) => p.y)) - 1 ||
    r.y > Math.max(...points.map((p) => p.y)) + 1
  );
};
function attachPorts(
  parent: Room,
  source: Room,
  a: Port,
  b: Port,
  gap: number,
) {
  const dot = a.normal.x * b.normal.x + a.normal.y * b.normal.y,
    angled = dot > -0.999;
  if (
    angled &&
    (dot > -0.5 || (parent.regular?.sides !== 6 && source.regular?.sides !== 6))
  )
    return;
  if (!angled) {
    const target = shifted(a.point, a.normal, gap);
    return { dx: target.x - b.point.x, dy: target.y - b.point.y, target };
  }
  const lead = Math.max(1.5, gap),
    ideal = shifted(shifted(a.point, a.normal, lead), b.normal, -lead),
    dx = half(ideal.x - b.point.x),
    dy = half(ideal.y - b.point.y),
    target = { x: b.point.x + dx, y: b.point.y + dy },
    u = a.normal,
    v = { x: -b.normal.x, y: -b.normal.y },
    delta = { x: target.x - a.point.x, y: target.y - a.point.y },
    cross = u.x * v.y - u.y * v.x,
    first = (delta.x * v.y - delta.y * v.x) / cross,
    last = (u.x * delta.y - u.y * delta.x) / cross;
  if (first < 0.6 || last < 0.6 || first + last > 5) return;
  const path = [
    shifted(a.point, u, -1),
    shifted(a.point, u, first),
    shifted(target, b.normal, -1),
  ];
  return { dx, dy, target, path };
}
const doorAvailable = (id: number, port: Port, links: Link[]) => {
  for (const e of links)
    if (
      (e.from === id && dist(e.a.point, port.point) < 2.9) ||
      (e.to === id && dist(e.b.point, port.point) < 2.9)
    )
      return false;
  return true;
};
function flowPort(room: Room, port: Port, links: Link[]): boolean {
  const existing: Port[] = [];
  for (const e of links)
    if (e.kind === "tree") {
      if (e.from === room.id) existing.push(e.a);
      else if (e.to === room.id) existing.push(e.b);
    }
  if (!existing.length) return true;
  if (room.spatial?.circulation === "gallery") {
    const side = (p: Port) =>
      room.h > room.w ? Math.abs(p.normal.x) > 0.9 : Math.abs(p.normal.y) > 0.9;
    const served = existing.filter(side);
    // A double-loaded gallery must actually serve both sides before repeating a frontage.
    return (
      !side(port) ||
      served.length !== 1 ||
      served[0].normal.x * port.normal.x + served[0].normal.y * port.normal.y <
        -0.99
    );
  }
  if (room.access === "private") return false;
  const relation = room.spatial?.doorRelation;
  if (existing.length === 1) {
    const dot =
      existing[0].normal.x * port.normal.x +
      existing[0].normal.y * port.normal.y;
    if (relation === "opposed") return dot < -0.99;
    if (relation === "orthogonal") return Math.abs(dot) < 0.01;
  }
  const faces = new Set(existing.map((p) => p.normal.x + "," + p.normal.y));
  return (
    faces.size >= (room.spatial?.minimumFaces ?? 2) ||
    !faces.has(port.normal.x + "," + port.normal.y)
  );
}
function passageClear(link: Link, rooms: Room[], links: Link[]): boolean {
  const polys = linkPolygons(link);
  for (const other of rooms) {
    if (other.id === link.from || other.id === link.to) continue;
    if (!touchesLink(other, link)) continue;
    if (polys.some((poly) => overlapArea(poly, searchPolygon(other)) > 1e-6))
      return false;
  }
  for (const other of links) {
    if (
      other.from === link.from ||
      other.to === link.from ||
      other.from === link.to ||
      other.to === link.to
    )
      continue;
    if (
      polys.some((poly) =>
        linkPolygons(other).some((p) => overlapArea(poly, p) > 1e-6),
      )
    )
      return false;
  }
  return true;
}
function bounds(rooms: Room[]) {
  return {
    x: Math.min(...rooms.map((r) => r.x)),
    y: Math.min(...rooms.map((r) => r.y)),
    right: Math.max(...rooms.map((r) => r.x + r.w)),
    bottom: Math.max(...rooms.map((r) => r.y + r.h)),
  };
}
function nearbyLinks(a: Room, b: Room, links: Link[], maxGap = 3): Link[] {
  const result: Link[] = [];
  for (const pa of roomPorts(a))
    for (const pb of roomPorts(b)) {
      if (pa.normal.x * pb.normal.x + pa.normal.y * pb.normal.y > -0.999)
        continue;
      const dx = pb.point.x - pa.point.x,
        dy = pb.point.y - pa.point.y,
        gap = dx * pa.normal.x + dy * pa.normal.y;
      if (
        gap < 0.49 ||
        gap > maxGap ||
        Math.abs(dx * pa.normal.y - dy * pa.normal.x) > 1e-6
      )
        continue;
      if (
        doorAvailable(a.id, pa, links) &&
        doorAvailable(b.id, pb, links) &&
        flowPort(a, pa, links) &&
        flowPort(b, pb, links)
      )
        result.push({ from: a.id, to: b.id, a: pa, b: pb, kind: "loop" });
    }
  return result;
}
function returnClear(link: Link, rooms: Room[], links: Link[]): boolean {
  const polygons = linkPolygons(link);
  const clearance = linkPolygons(link, 3);
  for (const r of rooms) {
    if (r.id !== link.from && r.id !== link.to) {
      if (clearance.some((poly) => overlapArea(poly, searchPolygon(r)) > 1e-6))
        return false;
    } else {
      const port = r.id === link.from ? link.a : link.b;
      const stub = passagePolygons(
        [shifted(port.point, port.normal, -1), port.point],
        2,
      )[0];
      if (
        polygons.some(
          (poly) =>
            polygonArea(
              clipping.difference(
                clipping.intersection(poly, searchPolygon(r)),
                stub,
              ),
            ) > 1e-5,
        )
      )
        return false;
    }
  }
  return !links.some((e) =>
    linkPolygons(e).some((old) =>
      clearance.some((poly) => overlapArea(poly, old) > 1e-6),
    ),
  );
}
/** Realize a predeclared return on the public layout, before destination footprints fill the site. */
function reserveReturns(
  program: SpatialProgram,
  rooms: Room[],
  links: Link[],
  p: Parameters,
): Link[][] {
  const proposals: Link[] = [];
  const reserved = links.filter(e => e.returnIntent !== undefined).map(e => program.returns.alternatives.find(i => i.id === e.returnIntent)!).filter(Boolean);
  const costs = new Map(program.returns.alternatives.map(i => [i.id,
    program.returns.policy ? branchDemand(program.rooms, program.objective, [...reserved.map(r => r.treePath), i.treePath]).score : 0]));
  const pendingPublic = program.rooms.some(r => r.access === "public" && !rooms[r.id]);
  const bestDemand = Math.min(...costs.values());
  for (const intent of program.returns.alternatives) {
    if (reserved.some(i => i.id === intent.id)) continue;
    // Do not spend the cycle budget on an easy proximal closure while a much more useful distal endpoint is still unplaced.
    if (program.returns.policy && pendingPublic && costs.get(intent.id)! > bestDemand + 2) continue;
    const a = rooms[intent.from],
      b = rooms[intent.to];
    if (!a || !b) continue;
    for (const pa of roomPorts(a))
      for (const pb of roomPorts(b)) {
        if (!doorAvailable(a.id, pa, links) || !doorAvailable(b.id, pb, links))
          continue;
        for (const route of returnRoutes(pa, pb, p.maxCorridorLength ?? 12))
          proposals.push({
            from: a.id,
            to: b.id,
            a: pa,
            b: pb,
            kind: "loop",
            returnIntent: intent.id,
            ...route,
          });
      }
  }
  proposals.sort(
    (a, b) =>
      costs.get(a.returnIntent!)! - costs.get(b.returnIntent!)! ||
      a.quality!.length - b.quality!.length ||
      a.returnIntent! - b.returnIntent!,
  );
  const choices: Link[][] = [];
  for (const candidate of proposals) {
    if (!returnClear(candidate, rooms, links)) continue;
    if (
      choices.some(
        (c) =>
          c[0].from === candidate.from &&
          c[0].to === candidate.to &&
          dist(c[0].a.point, candidate.a.point) < 0.01,
      )
    )
      continue;
    const chosen = [candidate];
    for (const other of proposals) {
      if (chosen.length + reserved.length >= program.returns.target) break;
      if (
        chosen.some((e) => e.returnIntent === other.returnIntent) ||
        !doorAvailable(other.from, other.a, [...links, ...chosen]) ||
        !doorAvailable(other.to, other.b, [...links, ...chosen])
      )
        continue;
      if (returnClear(other, rooms, [...links, ...chosen])) chosen.push(other);
    }
    choices.push(chosen);
    if (choices.length >= 3) break;
  }
  return choices;
}

function returnAttraction(
  program: SpatialProgram,
  rooms: Room[],
  links: Link[],
): number {
  if (!program.returns.minimum) return 0;
  if (links.some((e) => e.returnIntent !== undefined)) return 0;
  let best = Infinity;
  const priorities = returnPriorities(program);
  for (const intent of program.returns.alternatives) {
    const a = rooms[intent.from],
      b = rooms[intent.to];
    if (a && b) {
      const dx = Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w),
        dy = Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h);
      let routeLength = Infinity;
      if (Math.hypot(dx, dy) <= 12)
        for (const pa of roomPorts(a))
          for (const pb of roomPorts(b)) {
            if (
              !doorAvailable(a.id, pa, links) ||
              !doorAvailable(b.id, pb, links)
            )
              continue;
            for (const route of returnRoutes(pa, pb, 12)) {
              if (
                returnClear(
                  {
                    from: a.id,
                    to: b.id,
                    a: pa,
                    b: pb,
                    kind: "loop",
                    ...route,
                  },
                  rooms,
                  links,
                )
              )
                return -40 + priorities.get(intent.id)!;
              routeLength = Math.min(routeLength, route.quality.length);
            }
          }
      best = Math.min(
        best,
        Number.isFinite(routeLength)
          ? routeLength * 0.15 + priorities.get(intent.id)!
          : 4 + Math.hypot(dx, dy) + priorities.get(intent.id)!,
      );
    }
  }
  return Number.isFinite(best) ? Math.max(0, best - 2) * 5 : 0;
}
const returnPriorityCache = new WeakMap<SpatialProgram, Map<number, number>>();
function returnPriorities(program: SpatialProgram) {
  let result = returnPriorityCache.get(program);
  if (!result) {
    const scores = program.returns.alternatives.map(i => program.returns.policy ? branchDemand(program.rooms, program.objective, [i.treePath]).score : 0);
    const best = Math.min(...scores);
    result = new Map(program.returns.alternatives.map((i, index) => [i.id, (scores[index] - best) * 2]));
    returnPriorityCache.set(program, result);
  }
  return result;
}
function regionPlacementCost(
  r: Room,
  parent: Room,
  rooms: Room[],
  program: SpatialProgram,
): number {
  if (program.regionalRelaxed) return 0;
  const region = program.regions.find((q) => q.id === r.district);
  if (!region || r.access !== "public") return 0;
  const anchor = rooms[region.anchor],
    a = searchCenter(parent),
    b = searchCenter(r);
  if (region.mode === "gallery" && r.spatial?.circulation === "gallery")
    return r.w > r.h === (region.axis === "x") ? 0 : 12;
  if (region.mode === "hub" && anchor)
    return dist(b, searchCenter(anchor)) * 0.18;
  if (region.mode === "sequence") {
    const primary =
      region.axis === "x" ? Math.abs(b.x - a.x) : Math.abs(b.y - a.y);
    const secondary =
      region.axis === "x" ? Math.abs(b.y - a.y) : Math.abs(b.x - a.x);
    return Math.max(0, secondary - primary) * 0.5;
  }
  return 0;
}
function privatePortFits(parent: Room, port: Port, child: SpaceSpec) {
  if (parent.spatial?.portLayout)
    return parent.spatial.portLayout === "paired-wings"
      ? port.socket === "left" || port.socket === "right"
      : port.socket === "exit";
  if (parent.spatial?.circulation === "passage")
    return child.access === "private" ? !port.endcap : !!port.endcap;
  if (parent.purpose !== "Corridor") return true;
  const vertical = parent.h > parent.w;
  // Destination doors line the long sides; public traffic enters through the ends.
  const side = vertical
    ? Math.abs(port.normal.x) > 0.9
    : Math.abs(port.normal.y) > 0.9;
  return child.purpose === "Terminal room"
    ? side &&
        ((parent.spatial?.frontageCount ?? 0) < 3 || port.bay === "paired")
    : !side;
}
function placementOptions(
  spec: SpaceSpec,
  variants: Room[],
  rooms: Room[],
  links: Link[],
  salt: string,
  program: SpatialProgram,
  programDensity: number,
  allVariants: Room[][],
  budget: { remaining: number },
): { room: Room; link: Link; score: number }[] {
  const parent = rooms[spec.parent!],
    options: { room: Room; link: Link; score: number }[] = [],
    rng = random(salt + ":place:" + spec.id);
  const pp = shuffle(
    roomPorts(parent).filter(
      (p) =>
        doorAvailable(parent.id, p, links) &&
        flowPort(parent, p, links) &&
        privatePortFits(parent, p, spec),
    ),
    rng,
  );
  const occupiedBounds = bounds(rooms),
    oldArea =
      (occupiedBounds.right - occupiedBounds.x) *
      (occupiedBounds.bottom - occupiedBounds.y);
  const preferredAngle =
    random(salt + ":district:" + spec.district)() * Math.PI * 2;
  const future = program.rooms.filter(
    (q) => q.id > spec.id && q.parent !== null && q.parent <= spec.id,
  );
  const owners = [...new Set(future.map((q) => q.parent!))];
  const frontageCache = new Map<Port, Map<number, Room[]>>();
  // Existing rooms do not move while these placement candidates are compared.
  // Compile each future attachment once against that prefix; only the proposed new room can invalidate it.
  const frontageCandidates = (
    owner: Room,
    child: SpaceSpec,
    port: Port,
  ): Room[] => {
    const stable = owner.id !== spec.id;
    let cached = frontageCache.get(port);
    if (stable && cached?.has(child.id)) return cached.get(child.id)!;
    const probes: Room[] = [],
      obstacles = stable ? rooms : [...rooms, owner];
    for (const source of allVariants[child.id])
      for (const entry of roomPorts(source)) {
        if (
          child.construction === "gallery" &&
          (source.h > source.w
            ? Math.abs(entry.normal.x) > 0.9
            : Math.abs(entry.normal.y) > 0.9)
        )
          continue;
        if (child.construction === "passage" && !entry.endcap) continue;
        if (child.spatial.portLayout && entry.socket !== "entry") continue;
        for (const margin of [0.5, 2.5]) {
          const attachment = attachPorts(owner, source, port, entry, margin);
          if (!attachment) continue;
          if (--budget.remaining < 0) return [];
          const { dx, dy } = attachment;
          const probe = {
            ...source,
            x: source.x + dx,
            y: source.y + dy,
            components: source.components?.map((c) => ({
              ...c,
              x: c.x + dx,
              y: c.y + dy,
            })),
            rings: source.components
              ? source.rings
              : source.rings!.map((ring) =>
                  ring.map((q) => ({ x: q.x + dx, y: q.y + dy })),
                ),
          };
          if (obstacles.every((other) => spacesClear(probe, other, 0.49)))
            probes.push(probe);
          if (!stable && probes.length) return probes;
        }
      }
    if (stable) {
      if (!cached) {
        cached = new Map();
        frontageCache.set(port, cached);
      }
      cached.set(child.id, probes);
    }
    return probes;
  };
  for (const source of shuffle(variants, rng))
    for (const pa of pp)
      for (const pb of roomPorts(source))
        for (const gap of [0.5, 1.5, 2.5]) {
          const attachment = attachPorts(parent, source, pa, pb, gap);
          if (!attachment) continue;
          if (--budget.remaining < 0) return [];
          if (spec.construction === "passage" && !pb.endcap) continue;
          if (spec.spatial.portLayout && pb.socket !== "entry") continue;
          if (spec.purpose === "Corridor") {
            const vertical = source.h > source.w,
              side = vertical
                ? Math.abs(pb.normal.x) > 0.9
                : Math.abs(pb.normal.y) > 0.9;
            if (side) continue;
          }
          const { target, dx, dy } = attachment;
          const r = transformRoom(source, dx, dy),
            link: Link = {
              from: parent.id,
              to: r.id,
              a: pa,
              b: { ...pb, point: target },
              kind: "tree",
              ...(attachment.path ? { path: attachment.path } : {}),
            };
          if (
            Math.abs(r.x) > 150 ||
            Math.abs(r.y) > 150 ||
            rooms.some((other) => !spacesClear(r, other))
          )
            continue;
          if (!passageClear(link, [...rooms, r], links)) continue;
          // No new footprint may cover a previously reserved opening.
          if (
            links.some(
              (e) =>
                touchesLink(r, e) &&
                linkPolygons(e, e.returnIntent === undefined ? 2 : 3).some(
                  (poly) => overlapArea(poly, searchPolygon(r)) > 1e-6,
                ),
            )
          )
            continue;
          const placed = [...rooms, r],
            nextLinks = [...links, link];
          let enough = true;
          for (const ownerId of owners) {
            const owner = placed[ownerId],
              children = future.filter((q) => q.parent === ownerId);
            if (
              ownerId !== r.id &&
              (r.x > owner.x + owner.w + 18 ||
                r.x + r.w < owner.x - 18 ||
                r.y > owner.y + owner.h + 18 ||
                r.y + r.h < owner.y - 18)
            )
              continue;
            const available = roomPorts(owner).filter(
              (port) =>
                doorAvailable(ownerId, port, nextLinks) &&
                flowPort(owner, port, nextLinks),
            );
            // Look ahead using actual child footprints. A 5x5 placeholder cannot reserve a future U or Z room.
            const reservations: Port[][] = [];
            for (const child of children) {
              const suitable: Port[] = [];
              for (const port of available) {
                if (!privatePortFits(owner, port, child)) continue;
                const probes = frontageCandidates(owner, child, port);
                if (budget.remaining < 0) return [];
                if (
                  ownerId === r.id
                    ? probes.length > 0
                    : probes.some((probe) => {
                        budget.remaining--;
                        return spacesClear(probe, r, 0.49);
                      })
                )
                  suitable.push(port);
                if (suitable.length && children.length === 1) break;
              }
              if (!suitable.length) {
                enough = false;
                break;
              }
              reservations.push(suitable);
            }
            // Independent feasibility is insufficient: two children cannot reserve the same doorway.
            const assign = (index: number, chosen: Port[]): boolean =>
              index === reservations.length ||
              reservations[index].some(
                (port) =>
                  chosen.every(
                    (other) => dist(port.point, other.point) >= 2.9,
                  ) &&
                  flowPort(owner, port, [
                    ...nextLinks,
                    ...chosen.map((a) => ({
                      from: owner.id,
                      to: -1,
                      a,
                      b: a,
                      kind: "tree" as const,
                    })),
                  ]) &&
                  assign(index + 1, [...chosen, port]),
              );
            if (enough && !assign(0, [])) enough = false;
            if (!enough) break;
          }
          if (!enough) continue;
          const b = bounds([...rooms, r]),
            area = (b.right - b.x) * (b.bottom - b.y);
          const peers = rooms.filter((other) => other.district === r.district),
            q = r.anchor!;
          const districtDistance = peers.length
            ? peers.reduce((n, other) => n + dist(q, searchCenter(other)), 0) /
              peers.length
            : 0;
          const contacts = rooms.filter(
            (other) =>
              other.access === "public" &&
              r.access === "public" &&
              other.id !== parent.id &&
              nearbyLinks(r, other, [...links, link], 0.51).length > 0,
          ).length;
          const flow =
            pa.normal.x * Math.cos(preferredAngle) +
            pa.normal.y * Math.sin(preferredAngle);
          const score =
            regionPlacementCost(r, parent, rooms, program) +
            returnAttraction(program, [...rooms, r], nextLinks) +
            Math.max(
              0,
              Math.max(
                (b.right - b.x) / (b.bottom - b.y),
                (b.bottom - b.y) / (b.right - b.x),
              ) - 2.2,
            ) **
              2 *
              12 +
            (area - oldArea) * (0.025 + 0.1 * programDensity) +
            districtDistance * 0.5 -
            contacts * 24 +
            (pa.bay === "paired" ? 1.5 : 0) +
            (pb.bay === "paired" ? 2 : 0) +
            gap * 5 -
            flow * 8 +
            rng() * 2;
          options.push({ room: r, link, score });
        }
  options.sort((a, b) => a.score - b.score);
  const seen = new Map<string, number>();
  return options
    .filter((o) => {
      const k = JSON.stringify(o.link.a.point),
        count = seen.get(k) ?? 0;
      if (count >= 2) return false;
      seen.set(k, count + 1);
      return true;
    })
    .slice(0, 10);
}
function solve(
  program: SpatialProgram,
  p: Parameters,
  attempt: number,
  report: SearchAttempt,
  returnLimit = 10,
  workScale = 1,
): Candidate | null {
  const searchProgram = {
    ...program,
    returns: {
      ...program.returns,
      alternatives: program.returns.alternatives.slice(0, returnLimit),
    },
  };
  const salt = p.seed + ":embedding:" + attempt,
    variants = program.rooms.map((spec) => {
      const standard = roomVariants(spec, salt);
      if (workScale <= 1 || spec.spatial.passageLength !== 6) return standard;
      const extended = roomVariants(
        { ...spec, spatial: { ...spec.spatial, passageLength: 8 } },
        salt,
      ).map((r) => ({ ...r, spatial: spec.spatial }));
      return [...standard, ...extended];
    });
  if (variants.some((v) => !v.length))
    throw new Error(
      "A functional area budget has no valid module construction",
    );
  const rooms: Room[] = [
      transformRoom(variants[0][attempt % variants[0].length], 0, 0),
    ],
    links: Link[] = [];
  let expansions = 0,
    backtracks = 0;
  const probeLimit = 1000000 * workScale,
    expansionLimit = 80 * workScale;
  const budget = { remaining: probeLimit };
  const firstDestination = program.rooms.findIndex(
    (r) => r.id > 0 && r.access === "private",
  );
  const visit = (index: number, reserved = false, supplemented = false): boolean => {
    report.deepest = Math.max(report.deepest ?? 0, index);
    if (index === program.rooms.length) {
      const accepted = layoutQuality(rooms).accepted;
      if (!accepted) report.rejectedCompositions++;
      return accepted;
    }
    if (expansions > expansionLimit || budget.remaining <= 0) return false;
    // Once all public rooms exist, use remaining cycle capacity before terminal footprints occupy the available land.
    if (program.returns.policy && reserved && !supplemented && index === firstDestination && links.filter(e => e.returnIntent !== undefined).length < program.returns.target) {
      const before = links.length;
      for (const choice of reserveReturns(searchProgram, rooms, links, p)) {
        links.push(...choice);
        if (visit(index, true, true)) return true;
        links.length = before;
      }
    }
    if (
      !reserved &&
      program.returns.minimum &&
      (index === firstDestination ||
        searchProgram.returns.alternatives.some(
          (i) => Math.max(i.from, i.to) === index - 1,
        ))
    ) {
      const before = links.length;
      for (const choice of reserveReturns(searchProgram, rooms, links, p)) {
        report.reservations = (report.reservations ?? 0) + 1;
        links.push(...choice);
        if (visit(index, true)) return true;
        links.length = before;
      }
      if (index === firstDestination) return false;
    }
    const options = placementOptions(
      program.rooms[index],
      variants[index],
      rooms,
      links,
      salt,
      searchProgram,
      p.compactness ?? 0.5,
      variants,
      budget,
    );
    for (const o of options) {
      expansions++;
      rooms.push(o.room);
      links.push(o.link);
      if (visit(index + 1, reserved)) return true;
      rooms.pop();
      links.pop();
      backtracks++;
      if (expansions > expansionLimit) break;
    }
    return false;
  };
  const success = visit(1);
  report.expansions = expansions;
  report.probes = probeLimit - budget.remaining;
  report.accepted = success;
  if (!success) return null;
  const composition = layoutQuality(rooms);
  if (!composition.accepted) return null;
  // Select shortcuts only from actual admissible public adjacencies; destinations never become through rooms.
  const publicRooms = rooms.filter((r) => r.access === "public");
  const desired =
    p.loops === 0
      ? 0
      : Math.max(1, Math.round(p.loops * Math.max(1, publicRooms.length / 3)));
  const optional: Link[] = [];
  for (let i = 0; i < publicRooms.length; i++)
    for (let j = 0; j < i; j++) {
      const a = publicRooms[i],
        b = publicRooms[j];
      if (
        links.some(
          (e) =>
            (e.from === a.id && e.to === b.id) ||
            (e.from === b.id && e.to === a.id),
        )
      )
        continue;
      optional.push(...nearbyLinks(a, b, links, 3));
    }
  optional.sort(
    (a, b) => dist(a.a.point, a.b.point) - dist(b.a.point, b.b.point),
  );
  for (const link of optional) {
    if (links.filter((e) => e.kind === "loop").length >= desired) break;
    if (
      links.some(
        (e) =>
          (e.from === link.from && e.to === link.to) ||
          (e.from === link.to && e.to === link.from),
      )
    )
      continue;
    if (
      !doorAvailable(link.from, link.a, links) ||
      !doorAvailable(link.to, link.b, links) ||
      !passageClear(link, rooms, links)
    )
      continue;
    links.push(link);
  }
  const box = bounds(rooms),
    occupied = rooms.reduce((n, r) => n + polygonArea([roomPolygon(r)]), 0),
    extent = (box.right - box.x) * (box.bottom - box.y),
    cycles = links.filter((e) => e.kind === "loop").length;
  const groupDistance = rooms.reduce(
    (n, r) =>
      n +
      (r.parent === null
        ? 0
        : dist(searchCenter(r), searchCenter(rooms[r.parent]))),
    0,
  );
  const quality = spatialQuality(
    rooms,
    links.map((e) => ({ ...e, path: line(e) })),
    program.objective,
  );
  const score =
    quality.score +
    Math.max(0, composition.aspectRatio - 1.7) * 18 +
    Math.max(0, composition.principalAspect - 1.8) * 12 +
    ((extent - occupied) / Math.max(1, occupied)) * 20 +
    groupDistance / rooms.length +
    Math.max(0, desired - cycles) * 8 +
    Math.max(0, quality.maxBranchTravel - 24) ** 2;
  report.score = score;
  report.quality = quality;
  return {
    rooms,
    links,
    score,
    attempts: expansions,
    backtracks,
    revision: attempt,
    program,
    quality,
  };
}
/** Add geometric return routes after choosing the room layout, so the curve toggle preserves rooms. */
function addCurvedReturns(candidate: Candidate, p: Parameters) {
  if (p.curves === false || p.loops <= 0) return;
  // A reserved L return may be rounded only if the same endpoints and all clearances survive.
  for (let i = 0; i < candidate.links.length; i++) {
    const link = candidate.links[i];
    if (link.returnIntent === undefined || link.path?.length !== 3) continue;
    for (const route of quarterTurnCandidates(
      link.a,
      link.b,
      p.maxCorridorLength ?? 12,
    )) {
      const curved = { ...link, ...route };
      if (
        returnClear(
          curved,
          candidate.rooms,
          candidate.links.filter((_, j) => j !== i),
        )
      ) {
        candidate.links[i] = curved;
        break;
      }
    }
  }
  const { rooms, links } = candidate,
    publicRooms = rooms.filter((r) => r.access === "public"),
    desired = Math.max(
      1,
      Math.round(p.loops * Math.max(1, publicRooms.length / 3)),
    ),
    options: Link[] = [];
  const hops = (from: number, to: number) => {
    const queue = [from],
      distance = new Map([[from, 0]]);
    for (let i = 0; i < queue.length; i++)
      for (const e of links) {
        const next =
          e.from === queue[i] ? e.to : e.to === queue[i] ? e.from : -1;
        if (next < 0 || distance.has(next)) continue;
        distance.set(next, distance.get(queue[i])! + 1);
        queue.push(next);
      }
    return distance.get(to) ?? 0;
  };
  for (let i = 0; i < publicRooms.length; i++)
    for (let j = 0; j < i; j++) {
      const a = publicRooms[i],
        b = publicRooms[j];
      if (hops(a.id, b.id) < 3) continue;
      for (const pa of roomPorts(a))
        for (const pb of roomPorts(b)) {
          if (
            !doorAvailable(a.id, pa, links) ||
            !doorAvailable(b.id, pb, links) ||
            !flowPort(a, pa, links) ||
            !flowPort(b, pb, links)
          )
            continue;
          for (const route of quarterTurnCandidates(
            pa,
            pb,
            p.maxCorridorLength ?? 12,
          ))
            options.push({
              from: a.id,
              to: b.id,
              a: pa,
              b: pb,
              kind: "loop",
              ...route,
            });
        }
    }
  options.sort((a, b) => a.quality!.length - b.quality!.length);
  for (const link of options) {
    if (links.filter((e) => e.kind === "loop").length >= desired) break;
    if (
      hops(link.from, link.to) < 3 ||
      !doorAvailable(link.from, link.a, links) ||
      !doorAvailable(link.to, link.b, links)
    )
      continue;
    const polygons = connectionPolygons({
        path: line(link),
        curves: link.curves,
        width: 2,
      }),
      clearance = connectionPolygons({
        path: line(link),
        curves: link.curves,
        width: 3,
      });
    const blocked = rooms.some((r) => {
      if (r.id !== link.from && r.id !== link.to)
        return clearance.some(
          (poly) =>
            polygonArea(clipping.intersection(poly, roomPolygon(r))) > 1e-6,
        );
      const port = r.id === link.from ? link.a : link.b,
        stub = passagePolygons(
          [shifted(port.point, port.normal, -1), port.point],
          2,
        )[0];
      return polygons.some(
        (poly) =>
          polygonArea(
            clipping.difference(
              clipping.intersection(poly, roomPolygon(r)),
              stub,
            ),
          ) > 1e-5,
      );
    });
    if (
      blocked ||
      links.some((e) =>
        connectionPolygons({ path: line(e), curves: e.curves, width: 2 }).some(
          (old) =>
            clearance.some(
              (poly) => polygonArea(clipping.intersection(poly, old)) > 1e-6,
            ),
        ),
      )
    )
      continue;
    links.push(link);
  }
}
/** Expand the chosen layout's connection vocabulary without restarting spatial search or moving rooms. */
function extendConnections(candidate: Candidate, p: Parameters) {
  if (p.loops <= 0) return;
  const { rooms, links } = candidate,
    maxLength = p.maxCorridorLength ?? 12;
  const quality = () =>
    spatialQuality(
      rooms,
      links.map((e) => ({ ...e, path: line(e) })),
      candidate.program.objective,
    );
  // Replace an existing return only with a strictly shorter route through the same wall interfaces.
  if (p.diagonals !== false)
    for (let i = 0; i < links.length; i++) {
      const old = links[i];
      // An already tangent arc is a valid spatial solution; do not erase it for a marginal length saving.
      if (old.kind !== "loop" || old.curves || !old.quality) continue;
      for (const route of diagonalReturnCandidates(old.a, old.b, maxLength)) {
        if (route.quality.length >= (old.quality?.length ?? Infinity) - 0.25)
          continue;
        const { curves: unused, ...base } = old;
        const replacement = { ...base, ...route };
        if (
          returnClear(
            replacement,
            rooms,
            links.filter((_, j) => i !== j),
          )
        ) {
          links[i] = replacement;
          break;
        }
      }
    }
  const publicRooms = rooms.filter((r) => r.access === "public"),
    target = Math.max(
      1,
      Math.round(p.loops * Math.max(1, publicRooms.length / 3)),
    );
  if (links.filter((e) => e.kind === "loop").length >= target) return;
  // Distances are estimates between room anchors, using actual existing connection centerlines.
  const n = rooms.length,
    costs = rooms.map((_, i) => rooms.map((_, j) => (i === j ? 0 : Infinity))),
    hops = costs.map((r) => [...r]);
  const travel = (link: Link) =>
    dist(searchCenter(rooms[link.from]), line(link)[0]) +
    dist(searchCenter(rooms[link.to]), line(link).at(-1)!) +
    line(link)
      .slice(1)
      .reduce((s, q, i) => s + dist(line(link)[i], q), 0);
  for (const e of links) {
    costs[e.from][e.to] = costs[e.to][e.from] = travel(e);
    hops[e.from][e.to] = hops[e.to][e.from] = 1;
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        costs[i][j] = Math.min(costs[i][j], costs[i][k] + costs[k][j]);
        hops[i][j] = Math.min(hops[i][j], hops[i][k] + hops[k][j]);
      }
  const options: { link: Link; saving: number }[] = [];
  const ports = new Map(
    publicRooms.map((r) => [
      r.id,
      roomPorts(r).filter(
        (port) => doorAvailable(r.id, port, links) && flowPort(r, port, links),
      ),
    ]),
  );
  for (let i = 0; i < publicRooms.length; i++)
    for (let j = 0; j < i; j++) {
      const a = publicRooms[i],
        b = publicRooms[j];
      if (
        hops[a.id][b.id] < 3 ||
        Math.hypot(
          Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w),
          Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h),
        ) > maxLength
      )
        continue;
      for (const pa of ports.get(a.id)!)
        for (const pb of ports.get(b.id)!) {
          const routes = [
            ...(p.diagonals === false
              ? []
              : diagonalReturnCandidates(pa, pb, maxLength)),
            ...(p.curves === false
              ? []
              : semicircleCandidates(pa, pb, maxLength)),
          ];
          for (const route of routes) {
            const link: Link = {
                from: a.id,
                to: b.id,
                a: pa,
                b: pb,
                kind: "loop",
                ...route,
              },
              saving = costs[a.id][b.id] - travel(link);
            if (saving >= Math.max(6, travel(link) * 0.25))
              options.push({ link, saving });
          }
        }
    }
  options.sort(
    (a, b) =>
      b.saving / (b.link.quality!.length + 4) -
      a.saving / (a.link.quality!.length + 4),
  );
  let tested = 0;
  while (
    links.filter((e) => e.kind === "loop").length < target &&
    options.length &&
    tested < 96
  ) {
    const before = quality();
    let best: { link: Link; score: number } | undefined;
    const batch = options.splice(0, Math.min(32, 96 - tested));
    for (const { link } of batch) {
      tested++;
      const saving = costs[link.from][link.to] - travel(link);
      if (
        hops[link.from][link.to] < 3 ||
        saving < Math.max(6, travel(link) * 0.25) ||
        links.some(
          (e) =>
            (e.from === link.from && e.to === link.to) ||
            (e.from === link.to && e.to === link.from),
        ) ||
        !doorAvailable(link.from, link.a, links) ||
        !doorAvailable(link.to, link.b, links) ||
        !flowPort(rooms[link.from], link.a, links) ||
        !flowPort(rooms[link.to], link.b, links) ||
        !returnClear(link, rooms, links)
      )
        continue;
      links.push(link);
      const after = quality();
      links.pop();
      if (after.maxBranchTravel > before.maxBranchTravel + 1e-6) continue;
      const score =
        (before.maxBranchTravel - after.maxBranchTravel) * 4 +
        Math.min(saving, 40) -
        link.quality!.length;
      if (!best || score > best.score) best = { link, score };
    }
    if (best) {
      links.push(best.link);
      // A first shortcut may make a second one redundant; measure savings against the updated graph.
      const { from, to } = best.link;
      costs[from][to] = costs[to][from] = travel(best.link);
      hops[from][to] = hops[to][from] = 1;
      for (let k = 0; k < n; k++)
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            costs[i][j] = Math.min(costs[i][j], costs[i][k] + costs[k][j]);
            hops[i][j] = Math.min(hops[i][j], hops[i][k] + hops[k][j]);
          }
      options.unshift(...batch.filter((q) => q.link !== best!.link));
    }
  }
}

export function generateProgramDungeon(
  p: Parameters,
  observe?: (report: SearchAttempt) => void,
): Dungeon {
  const candidates: Candidate[] = [];
  const failures: SearchAttempt[] = [];
  let failed = 0,
    firstSuccess = -1;
  const recovered = new Set<number>();
  // Bounded alternative graphs that share the seeded brief, each with local spatial backtracking.
  for (let attempt = 0; attempt < 36; attempt++) {
    const report: SearchAttempt = {
      revision: attempt,
      expansions: 0,
      probes: 0,
      rejectedCompositions: 0,
      accepted: false,
    };
    const program = makeProgram(p, attempt);
    let candidate = solve(program, p, attempt, report);
    if (!candidate && program.returns.alternatives.length > 10) {
      const broad: SearchAttempt = {
        revision: attempt,
        expansions: 0,
        probes: 0,
        rejectedCompositions: 0,
        accepted: false,
      };
      candidate = solve(program, p, attempt, broad, 24);
      report.expansions += broad.expansions;
      report.probes += broad.probes;
      report.rejectedCompositions += broad.rejectedCompositions;
      report.accepted = broad.accepted;
      report.deepest = Math.max(report.deepest ?? 0, broad.deepest ?? 0);
      report.reservations =
        (report.reservations ?? 0) + (broad.reservations ?? 0);
      if (broad.accepted) {
        report.score = broad.score;
        report.quality = broad.quality;
      }
    }
    // A nearly embedded public plan deserves local repair before dozens of unrelated graph retries.
    if (
      !candidate &&
      !candidates.length &&
      recovered.size < 3 &&
      (report.deepest ?? 0) >= program.rooms.length * 0.7 &&
      (report.reservations ?? 0) > 0
    ) {
      recovered.add(attempt);
      for (const relax of [false, true]) {
        const repairProgram = makeProgram(p, attempt, true, true, program.returns.policy);
        if (relax) {
          repairProgram.regionalRelaxed = true;
          for (const s of repairProgram.rooms)
            if (s.construction === "passage") s.spatial.passageLength = 8;
          repairProgram.returns = planReturns(repairProgram.rooms, p, attempt, program.returns.policy);
        }
        const repair: SearchAttempt = {
          revision: attempt,
          expansions: 0,
          probes: 0,
          rejectedCompositions: 0,
          accepted: false,
        };
        candidate = solve(repairProgram, p, attempt, repair, 24, 3);
        report.expansions += repair.expansions;
        report.probes += repair.probes;
        report.rejectedCompositions += repair.rejectedCompositions;
        report.deepest = Math.max(report.deepest ?? 0, repair.deepest ?? 0);
        if (candidate) {
          report.accepted = true;
          report.score = repair.score;
          report.quality = repair.quality;
          break;
        }
      }
    }
    observe?.(report);
    if (candidate) {
      candidates.push(candidate);
      if (firstSuccess < 0) firstSuccess = attempt;
    } else {
      failed++;
      failures.push(report);
    }
    if (
      (candidates.length >= 3 &&
        candidates.some((c) => c.quality.maxBranchTravel <= 24)) ||
      (firstSuccess >= 0 && attempt >= firstSuccess + 8)
    )
      break;
  }
  // A congested frontage brief can be repaired with more public distributors at the same total room budget.
  if (!candidates.length)
    for (let attempt = 36; attempt < 44; attempt++) {
      const report: SearchAttempt = {
        revision: attempt,
        expansions: 0,
        probes: 0,
        rejectedCompositions: 0,
        accepted: false,
      };
      const candidate = solve(makeProgram(p, attempt), p, attempt, report, 24);
      observe?.(report);
      if (candidate) {
        candidates.push(candidate);
        break;
      } else {
        failed++;
        failures.push(report);
      }
    }
  // Retry the most nearly realized programs with deeper backtracking, retaining every spatial constraint.
  if (!candidates.length)
    for (const previous of failures
      .filter((r) => !recovered.has(r.revision))
      .sort((a, b) => (b.deepest ?? 0) - (a.deepest ?? 0))
      .slice(0, 3)) {
      const report: SearchAttempt = {
        revision: previous.revision,
        expansions: 0,
        probes: 0,
        rejectedCompositions: 0,
        accepted: false,
      };
      const relaxed = makeProgram(p, previous.revision);
      relaxed.regionalRelaxed = true;
      for (const spec of relaxed.rooms)
        if (spec.construction === "passage") spec.spatial.passageLength = 8;
      relaxed.returns = planReturns(relaxed.rooms, p, previous.revision, relaxed.returns.policy);
      let candidate = solve(relaxed, p, previous.revision, report, 24, 3);
      observe?.(report);
      if (!candidate) {
        const expanded: SearchAttempt = {
          revision: previous.revision,
          expansions: 0,
          probes: 0,
          rejectedCompositions: 0,
          accepted: false,
        };
        candidate = solve(
          makeProgram(p, previous.revision),
          p,
          previous.revision,
          expanded,
          24,
          3,
        );
        observe?.(expanded);
      }
      if (candidate) {
        candidates.push(candidate);
        break;
      } else failed++;
    }
  // A separate bounded coverage search also gets a chance when the original layout search has no feasible incumbent.
  if (!candidates.length)
    for (const revision of failures.slice().sort((a,b) => (b.deepest ?? 0) - (a.deepest ?? 0)).map(r=>r.revision).filter((v,i,a)=>a.indexOf(v)===i).slice(0,3)) {
      const report: SearchAttempt = { revision, expansions: 0, probes: 0, rejectedCompositions: 0, accepted: false };
      const recovered = solve(makeProgram(p, revision, true, true, "branch-coverage-v1"), p, revision, report, 24);
      observe?.(report);
      if (recovered) { candidates.push(recovered); break; }
    }
  if (!candidates.length)
    throw new Error(
      "No spatial embedding satisfies the program; change seed or reduce room count.",
    );
  candidates.sort(
    (a, b) =>
      Number(a.quality.maxBranchTravel > 24) -
        Number(b.quality.maxBranchTravel > 24) || a.score - b.score,
  );
  // Retain a feasible incumbent. Re-plan actual geometry only for excessive branches, and accept measured improvement.
  // Evaluate with identical connector capabilities regardless of UI toggles, so those toggles cannot move rooms.
  const evaluated = new Map<Candidate, { refined: Candidate; quality: ReturnType<typeof spatialQuality> }>();
  const measure = (candidate: Candidate) => {
    const cached = evaluated.get(candidate);
    if (cached) return cached.quality;
    const copy = { ...candidate, links: [...candidate.links] };
    const controls = { ...p, curves: true, diagonals: true };
    addCurvedReturns(copy, controls);
    extendConnections(copy, controls);
    const quality = spatialQuality(copy.rooms, copy.links.map(e=>({...e,path:line(e)})), copy.program.objective);
    evaluated.set(candidate, { refined: copy, quality });
    return quality;
  };
  let chosen = candidates[0], measured = measure(chosen);
  const referenceComposition = layoutQuality(chosen.rooms);
  const branchRepair = {
    policy: "balanced-feedback-v1" as const,
    attempted: 0, accepted: false,
    before: measured.maxBranchTravel, after: measured.maxBranchTravel,
    considered: 0, probeBudget: 1_500_000, probes: 0,
    rejections: {} as Record<string, number>,
    compositionBefore: referenceComposition,
    compositionAfter: referenceComposition,
  };
  const reject = (reasons: string[]) => {
    for (const reason of reasons) branchRepair.rejections[reason] = (branchRepair.rejections[reason] ?? 0) + 1;
  };
  const consider = (candidate: Candidate) => {
    branchRepair.considered++;
    const composition = layoutQuality(candidate.rooms);
    const regressions = compositionRegressions(referenceComposition, composition);
    if (regressions.length) { reject(regressions); return; }
    const quality = measure(candidate);
    const decision = assessImprovement(referenceComposition, measured, { composition, quality });
    if (!decision.accepted) { reject(decision.reasons); return; }
    chosen = candidate;
    measured = quality;
    branchRepair.accepted = true;
    branchRepair.after = quality.maxBranchTravel;
    branchRepair.compositionAfter = composition;
  };
  if (measured.maxBranchTravel > 24 && p.loops > 0) {
    // Rank already solved alternatives after their real return geometry is present, instead of discarding them on an earlier score.
    for (const candidate of candidates.slice(1)) consider(candidate);
  }
  if (measured.maxBranchTravel > 24 && p.loops > 0) {
    const revisions = [...new Set([chosen.revision, ...candidates.map(c=>c.revision), chosen.revision + 1])].slice(0,3);
    // Rank cheap abstract opportunities first; all repairs share a total budget instead of each receiving a full budget.
    const plans = revisions
      .filter(revision => !candidates.some(c => c.revision === revision && c.program.returns.policy === "branch-coverage-v1"))
      .map(revision => {
        const program = makeProgram(p, revision, true, true, "branch-coverage-v1");
        return { program, demand: projectedBranchDemand(program) };
      })
      .sort((a,b) => a.demand.score - b.demand.score || a.program.revision - b.program.revision);
    for (const { program } of plans) {
      const remaining = branchRepair.probeBudget - branchRepair.probes;
      if (remaining < 100_000) break;
      const revision = program.revision;
      branchRepair.attempted++;
      const report: SearchAttempt = { stage: "composition-repair", revision, expansions: 0, probes: 0, rejectedCompositions: 0, accepted: false };
      const candidate = solve(program, p, revision, report, 24, Math.min(1, remaining / 1_000_000));
      branchRepair.probes += report.probes;
      observe?.(report);
      if (candidate) consider(candidate);
      else reject(["repair-search-failed"]);
      if (measured.maxBranchTravel <= 24) break;
    }
  }
  if (p.curves !== false && p.diagonals !== false) chosen = evaluated.get(chosen)!.refined;
  else {
    addCurvedReturns(chosen, p);
    extendConnections(chosen, p);
  }
  const
    program = chosen.program,
    rooms = chosen.rooms,
    connections: Connection[] = [],
    doors: Door[] = [];
  for (const link of chosen.links) {
    const path = line(link),
      length = path.slice(1).reduce((sum, q, i) => sum + dist(path[i], q), 0),
      e: Connection = {
        id: connections.length,
        from: link.from,
        to: link.to,
        path,
        ...(link.curves ? { curves: link.curves } : {}),
        ...(link.routeFamily ? { routeFamily: link.routeFamily } : {}),
        width: 2,
        type: link.curves
          ? "curved"
          : link.returnIntent !== undefined || link.routeFamily
            ? "return"
            : path.length > 2
              ? "angled"
              : "portal",
        ...(link.returnIntent !== undefined
          ? { returnIntent: link.returnIntent }
          : {}),
        kind: link.kind,
        cells: connectionCells({ path, width: 2, curves: link.curves }).filter(
          (q) => !rooms.some((r) => inRoom({ x: q.x + 0.5, y: q.y + 0.5 }, r)),
        ),
        quality: link.quality ?? {
          length,
          directDistance: dist(path[0], path.at(-1)!),
          detourRatio: length / dist(path[0], path.at(-1)!),
          bends: path.length - 2,
          diagonalSegments: path.length > 2 ? 1 : 0,
          lengthLimit: path.length > 2 ? 7 : 5,
        },
      };
    connections.push(e);
    for (const [id, port] of [
      [link.from, link.a],
      [link.to, link.b],
    ] as const) {
      if (rooms[id].spaceType === "circulation") continue;
      const inner = shifted(port.point, port.normal, -1),
        cells = roomCells(rooms[id]);
      const inside = cells.reduce((a, b) =>
        dist({ x: b.x + 0.5, y: b.y + 0.5 }, inner) <
        dist({ x: a.x + 0.5, y: a.y + 0.5 }, inner)
          ? b
          : a,
      );
      const direction = directions.reduce<number>(
        (best, n, i) =>
          n.x * port.normal.x + n.y * port.normal.y >
          directions[best].x * port.normal.x +
            directions[best].y * port.normal.y
            ? i
            : best,
        0,
      ) as Direction;
      doors.push({
        ...port.point,
        normal: port.normal,
        direction,
        inside,
        room: id,
        connection: e.id,
        kind: "arch",
      });
    }
  }
  const footprints = [
    ...rooms.map(roomPolygon),
    ...connections.flatMap(connectionPolygons),
  ];
  const floor = sampleFloor(
      clipping.union(footprints[0], ...footprints.slice(1)),
    ),
    box = bounds(rooms),
    cycles = connections.length - rooms.length + 1;
  const evaluation = {
    compactness:
      rooms.reduce((n, r) => n + polygonArea([roomPolygon(r)]), 0) /
      ((box.right - box.x) * (box.bottom - box.y)),
    corridorFraction:
      (rooms
        .filter((r) => r.spatial?.circulation !== "room")
        .reduce((n, r) => n + polygonArea([roomPolygon(r)]), 0) +
        connections
          .filter((e) => e.curves || e.type === "return")
          .reduce(
            (sum, e) =>
              sum +
              connectionPolygons(e).reduce(
                (n, poly) =>
                  n +
                  polygonArea(
                    clipping.difference(poly, ...rooms.map(roomPolygon)),
                  ),
                0,
              ),
            0,
          )) /
      polygonArea(clipping.union(footprints[0], ...footprints.slice(1))),
    meanLinkLength:
      connections.reduce(
        (n, e) =>
          n + e.quality.length - (e.curves || e.type === "return" ? 0 : 2),
        0,
      ) / connections.length,
    cycles,
    privateThroughRooms: rooms.filter(
      (r) =>
        r.access === "private" &&
        connections.filter((e) => e.from === r.id || e.to === r.id).length > 1,
    ).length,
    composites: rooms.filter(
      (r) => r.spaceType === "chamber" && (r.components?.length ?? 0) > 1,
    ).length,
    passages: rooms.filter((r) => r.spatial?.circulation === "passage").length,
    turningPassages: rooms.filter((r) => r.spatial?.passageTurn).length,
    branchingPassages: rooms.filter(
      (r) =>
        r.spatial?.circulation === "passage" &&
        connections.filter((e) => e.from === r.id || e.to === r.id).length >= 3,
    ).length,
    specials: rooms.filter((r) => r.regular).length,
    topology: rooms
      .map(
        (r) =>
          `${r.purpose}:${connections.filter((e) => e.from === r.id || e.to === r.id).length}:${r.parent === null ? "root" : rooms[r.parent].purpose}`,
      )
      .sort()
      .join("|"),
  };
  const d: Dungeon = {
    version: "0.4.0",
    parameters: p,
    rooms,
    connections,
    doors,
    floor,
    entrance: center(rooms[0]),
    exit: center(rooms[program.objective]),
    exitRoom: program.objective,
    route: [],
    attempts: candidates.reduce((n, c) => n + c.attempts, 0),
    bound: 200,
    warnings: [],
    title: "2D Dungeon Generator",
    story:
      "Function and adjacency drive the plan. Rectangular subspaces form each room.",
    notes: [],
    props: [],
    water: [],
    planner: {
      algorithm: "spatial-program-v2",
      motifs: [...new Set(rooms.map((r) => r.district!))],
      chamberCount: rooms.filter((r) => r.spaceType === "chamber").length,
      arcCount: connections.filter((e) => e.type === "curved").length,
      diagonalCount: connections.filter((e) => e.routeFamily === "diagonal")
        .length,
      maxUninterruptedWalk: Math.max(
        longestCirculationRun(rooms, connections),
        ...connections
          .filter((e) => e.curves || e.type === "return")
          .map((e) => e.quality.length),
      ),
      rejectedPlacements: failed,
      requestedRooms: p.rooms,
    },
    program: {
      ...program,
      branchRepair,
      interfaceRules: "component-ports-v1",
      returnStage: "before-destinations",
      composition: layoutQuality(rooms),
      quality: spatialQuality(rooms, connections, program.objective),
      optional: chosen.links
        .filter((e) => e.kind === "loop")
        .map((e) => ({
          from: e.from,
          to: e.to,
          reason:
            e.returnIntent !== undefined
              ? "Preplanned public cycle; passage reserved before destinations"
              : e.routeFamily === "semicircle"
                ? "Tangent semicircular public return with useful travel saving"
                : e.routeFamily === "diagonal"
                  ? "Short 45-degree public return with normal doorway leads"
                  : e.curves
                    ? "Tangent quarter-circle public return route"
                    : "Short public return route; private rooms excluded",
        })),
      candidates: candidates.length,
      rejected: failed,
      backtracks: candidates.reduce((n, c) => n + c.backtracks, 0),
      score: chosen.score,
      evaluation,
    },
    metrics: {
      routingSearches: 0,
      routingExpanded: 0,
      routingFailures: failed,
      rejectedLength: 0,
      rejectedDetour: 0,
      rejectedBends: 0,
      rejectedCollision: chosen.backtracks,
    },
  };
  populateDungeon(d);
  d.route = findRoute(d.entrance, d.exit, traversable(d));
  // A loop's usefulness is a traversable alternate route, never a random barred opening.
  for (const door of d.doors) if (door.kind === "barred") door.kind = "arch";
  d.route = findRoute(d.entrance, d.exit, traversable(d));
  d.notes = rooms.map((r) => ({
    room: r.id,
    text: `${r.purpose}. ${r.district}. ${r.access === "private" ? "Destination; no through traffic." : "Public circulation."} ${r.components?.map((c) => c.use).join(" + ") ?? "Regular focal space"}.`,
    visible: true,
  }));
  d.title = "2D Dungeon Generator";
  d.story = "Uses → adjacency → module assembly → constrained spatial search.";
  const desired =
    p.loops === 0
      ? 0
      : Math.max(
          1,
          Math.round(
            p.loops *
              Math.max(
                1,
                rooms.filter((r) => r.access === "public").length / 3,
              ),
          ),
        );
  if (cycles < desired)
    d.warnings.push(
      `Placed ${cycles} of ${desired} desired return routes; no extra corridors were forced through occupied space.`,
    );
  if (chosen.revision >= 8)
    d.warnings.push(
      "An alternative branching program was selected after earlier spatial placements failed.",
    );
  if (program.regionalRelaxed)
    d.warnings.push(
      "Regional axis and clustering preferences were relaxed, with longer passage variants, to retain valid circulation and frontages.",
    );
  return JSON.parse(JSON.stringify(d));
}
