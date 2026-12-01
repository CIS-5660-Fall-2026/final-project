import type {
  Connection,
  Direction,
  Door,
  Dungeon,
  Parameters,
  Point,
  Room,
  Shape,
} from "./types.ts";
import { DEFAULT_PARAMETERS } from "./types.ts";
import {
  center,
  directions,
  findRoute,
  inside,
  key,
  roomCells,
} from "./grid.ts";
import { integer, random, shuffle } from "./random.ts";
import { routeRooms } from "./routing.ts";
import type { PassageRoute } from "./routing.ts";
import { boundaryCrossing, unit } from "./passages.ts";
import { generatePlannedDungeon } from "./planner.ts";
import { generateProgramDungeon } from "./program-generator.ts";
import { populateDungeon } from "./population.ts";

const BOUND = 160,
  MAX_ATTEMPTS = 1600;
const opposite = (d: Direction) => ((d + 2) % 4) as Direction;
export function normalizeParameters(input: Parameters): Parameters {
  const p = { ...DEFAULT_PARAMETERS, ...input },
    clamp = (n: unknown, lo: number, hi: number, f: number) =>
      Math.max(
        lo,
        Math.min(hi, typeof n === "number" && Number.isFinite(n) ? n : f),
      );
  const oneOf = <T extends string>(
    v: unknown,
    choices: readonly T[],
    fallback: T,
  ): T => (choices.includes(v as T) ? (v as T) : fallback);
  return {
    seed: String(p.seed).trim().slice(0, 120) || "1473",
    rooms: Math.round(clamp(p.rooms, 4, 48, 20)),
    symmetry: clamp(p.symmetry, 0, 1, 0.65),
    loops: clamp(p.loops, 0, 1, 0.55),
    layout: oneOf(
      p.layout,
      [
        "program",
        "mixed",
        "gallery",
        "arcade",
        "organic",
        "axial",
        "radial",
        "clusters",
        "string",
      ] as const,
      "axial",
    ),
    theme: oneOf(
      p.theme,
      ["temple", "crypt", "fortress", "ruins"] as const,
      "temple",
    ),
    shapes: oneOf(
      p.shapes,
      ["mixed", "rectangular", "round", "polygonal"] as const,
      "mixed",
    ),
    variety: clamp(p.variety, 0, 1, 0.8),
    compactness: clamp(p.compactness, 0, 1, 0.65),
    winding: clamp(p.winding, 0, 1, 0.55),
    props: clamp(p.props, 0, 1, 0.7),
    water: clamp(p.water, 0, 1, 0.12),
    secrets: clamp(p.secrets, 0, 1, 0.2),
    danger: clamp(p.danger, 0, 1, 0.25),
    levels: p.levels !== false,
    backdoor: p.backdoor === true,
    colonnades: p.colonnades !== false,
    diagonals: p.diagonals !== false,
    maxCorridorLength: clamp(p.maxCorridorLength, 4, 16, 12),
    curves: p.curves !== false,
  };
}
export function roomDistances(
  rooms: Room[],
  edges: Connection[],
  start: number,
  omit = -1,
): Map<number, number> {
  const dist = new Map<number, number>([[start, 0]]),
    queue = [start];
  for (let i = 0; i < queue.length; i++)
    for (const e of edges) {
      if (e.id === omit) continue;
      const n = e.from === queue[i] ? e.to : e.to === queue[i] ? e.from : -1;
      if (n >= 0 && !dist.has(n)) {
        dist.set(n, dist.get(queue[i])! + 1);
        queue.push(n);
      }
    }
  return dist;
}
export function generateDungeon(input: Parameters): Dungeon {
  const normalized = normalizeParameters(input);
  if(normalized.layout==='program')return generateProgramDungeon(normalized);
  if (["mixed", "gallery", "arcade"].includes(normalized.layout!))
    return generatePlannedDungeon(normalized);
  const parameters = normalizeParameters(input),
    p = parameters,
    rng = random(p.seed + ":layout:3");
  const rooms: Room[] = [],
    connections: Connection[] = [],
    occupied = new Map<string, number>();
  const metrics = {
    routingSearches: 0,
    routingExpanded: 0,
    routingFailures: 0,
    rejectedLength: 0,
    rejectedDetour: 0,
    rejectedBends: 0,
    rejectedCollision: 0,
  };
  const routingOptions = {
    diagonals: p.diagonals,
    maxLength: p.maxCorridorLength,
  };
  const degree = new Map<number, number>();
  let attempts = 0,
    spine = 0,
    lastAccepted = 0,
    furthest = 1,
    backtracks = 0;
  function chooseShape(major: boolean): Shape {
    if (p.shapes === "rectangular") return "rectangle";
    if (p.shapes === "round") return rng() < 0.75 ? "circle" : "apse";
    if (p.shapes === "polygonal") return rng() < 0.55 ? "hexagon" : "octagon";
    if (rng() > (p.variety ?? 0.8)) return "rectangle";
    const themed: Record<string, Shape[]> = {
      temple: [
        "circle",
        "hexagon",
        "cross",
        "apse",
        "rectangle",
        "octagon",
        "courtyard",
        "L",
      ],
      crypt: [
        "rectangle",
        "apse",
        "cross",
        "octagon",
        "rectangle",
        "L",
        "circle",
        "hexagon",
      ],
      fortress: [
        "rectangle",
        "hexagon",
        "octagon",
        "courtyard",
        "rectangle",
        "L",
      ],
      ruins: [
        "L",
        "courtyard",
        "cross",
        "rectangle",
        "circle",
        "apse",
        "hexagon",
      ],
    };
    const choices: Shape[] = major
      ? ["cross", "circle", "hexagon", "courtyard", "apse"]
      : themed[p.theme ?? "temple"];
    return choices[integer(rng, 0, choices.length - 1)];
  }
  function size(shape: Shape, major: boolean): [number, number] {
    const spread = Math.round(2 * (p.variety ?? 0.8));
    let w = (major ? 11 : 7) + integer(rng, -spread, spread) * 2,
      h = (major ? 11 : 7) + integer(rng, -spread, spread) * 2;
    w = Math.max(5, Math.min(13, w));
    h = Math.max(5, Math.min(13, h));
    if (major) {
      w = Math.max(9, w);
      h = Math.max(9, h);
    }
    if (["circle", "hexagon", "octagon", "cross", "courtyard"].includes(shape))
      h = w;
    if (shape === "courtyard") {
      w = Math.max(w, 11);
      h = w;
    }
    if (shape === "L") {
      w = Math.max(w, 7);
      h = Math.max(h, 7);
    }
    return [w, h];
  }
  const rootShape: Shape =
    p.shapes === "rectangular" || p.variety === 0
      ? "rectangle"
      : p.layout === "radial"
        ? "circle"
        : p.shapes === "polygonal"
          ? "hexagon"
          : p.shapes === "round"
            ? "circle"
            : "cross";
  const root: Room = {
    id: 0,
    x: -5,
    y: -5,
    w: 11,
    h: 11,
    shape: rootShape,
    rotation: 0,
    heading: 0,
    parent: null,
    zone: 0,
    role: "Entrance hall",
    level: 0,
    secret: false,
  };
  rooms.push(root);
  degree.set(0, 0);
  roomCells(root).forEach((c) => occupied.set(key(c), 0));
  function parentRoom(): Room {
    if (p.layout === "string") return rooms.at(-1)!;
    if (attempts - lastAccepted > 8)
      return rooms[integer(rng, 0, rooms.length - 1)];
    if (p.layout === "axial" && rooms.length % 3 === 1) return rooms[spine];
    if (p.layout === "radial" && (degree.get(0) ?? 0) < 4) return root;
    if (p.layout === "clusters") {
      const zone = Math.floor((rooms.length - 1) / 6) + 1;
      const local = rooms.filter(
        (r) => r.zone === zone && (degree.get(r.id) ?? 0) < 4,
      );
      if (local.length) return local[integer(rng, 0, local.length - 1)];
      const available = rooms
        .filter((r) => (degree.get(r.id) ?? 0) < 4)
        .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))
        .slice(0, 6);
      return available[integer(rng, 0, available.length - 1)] ?? root;
    }
    const available = rooms.filter((r) => (degree.get(r.id) ?? 0) < 4);
    if (!available.length) return rooms[integer(rng, 0, rooms.length - 1)];
    if (rng() < (p.compactness ?? 0.65)) {
      const candidates = shuffle(available, rng).slice(0, 4);
      return candidates.sort(
        (a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y),
      )[0];
    }
    return available[integer(rng, 0, available.length - 1)];
  }
  function place(
    parent: Room,
    side: Direction,
    shape: Shape,
    w: number,
    h: number,
    rotation: number,
    offset: number,
    gap: number,
  ): Room {
    const c = center(parent);
    let x = c.x - Math.floor(w / 2),
      y = c.y - Math.floor(h / 2);
    if (side === 0) {
      y = parent.y - gap - h;
      x += offset;
    }
    if (side === 2) {
      y = parent.y + parent.h + gap;
      x += offset;
    }
    if (side === 1) {
      x = parent.x + parent.w + gap;
      y += offset;
    }
    if (side === 3) {
      x = parent.x - gap - w;
      y += offset;
    }
    const zone =
      p.layout === "clusters"
        ? Math.floor((rooms.length - 1) / 6) + 1
        : parent.id === 0
          ? rooms.length
          : parent.zone;
    return {
      id: rooms.length,
      x,
      y,
      w,
      h,
      shape,
      rotation,
      heading: side,
      parent: parent.id,
      zone,
      level: 0,
      secret: false,
      role: "Chamber",
    };
  }
  function roomClear(r: Room): boolean {
    if (
      r.x < -BOUND + 2 ||
      r.y < -BOUND + 2 ||
      r.x + r.w > BOUND - 2 ||
      r.y + r.h > BOUND - 2
    )
      return false;
    // Continuous bounding rectangles cannot overlap. Grid clearance also protects tunnels.
    if (
      rooms.some(
        (a) =>
          r.x < a.x + a.w + 1 &&
          r.x + r.w + 1 > a.x &&
          r.y < a.y + a.h + 1 &&
          r.y + r.h + 1 > a.y,
      )
    )
      return false;
    for (let y = r.y - 1; y <= r.y + r.h; y++)
      for (let x = r.x - 1; x <= r.x + r.w; x++)
        if (occupied.has(key({ x, y }))) return false;
    return roomCells(r).length >= 10;
  }
  function accept(r: Room, parent: Room, route: PassageRoute) {
    lastAccepted = attempts;
    r.id = rooms.length;
    rooms.push(r);
    roomCells(r).forEach((c) => occupied.set(key(c), r.id));
    connections.push({
      id: connections.length,
      from: parent.id,
      to: r.id,
      cells: route.cells,
      path: route.path,
      width: route.width,
      quality: route.quality,
      kind: "tree",
    });
    route.cells.forEach((c) => occupied.set(key(c), -1));
    degree.set(parent.id, (degree.get(parent.id) ?? 0) + 1);
    degree.set(r.id, 1);
    if (rooms.length > furthest) {
      furthest = rooms.length;
      backtracks = 0;
    }
  }
  while (rooms.length < p.rooms && attempts++ < MAX_ATTEMPTS) {
    if (
      p.layout === "string" &&
      attempts - lastAccepted > 16 &&
      rooms.length > 1
    ) {
      // Repeated dead ends require deeper backtracking, not endless replacement of the tip.
      backtracks++;
      const count = Math.min(rooms.length - 1, 1 + Math.floor(backtracks / 2));
      for (let i = 0; i < count; i++) {
        const removed = rooms.pop()!,
          edge = connections.pop()!;
        roomCells(removed).forEach((c) => occupied.delete(key(c)));
        edge.cells.forEach((c) => occupied.delete(key(c)));
        degree.delete(removed.id);
        degree.set(edge.from, (degree.get(edge.from) ?? 1) - 1);
      }
      lastAccepted = attempts;
    }
    const parent = parentRoom(),
      major = rooms.length % 6 === 0,
      shape = chooseShape(major),
      [w, h] = size(shape, major),
      rotation = integer(rng, 0, 3);
    let gap =
      1 + Math.round((1 - (p.compactness ?? 0.65)) * 2) + integer(rng, 0, 1);
    if (
      p.layout === "clusters" &&
      parent.zone !== Math.floor((rooms.length - 1) / 6) + 1
    )
      gap += 1;
    const offset = Math.round((rng() - 0.5) * 8 * (p.winding ?? 0.55));
    const side = ((parent.heading + 1) % 4) as Direction;
    if (
      p.layout !== "string" &&
      rooms.length + 2 <= p.rooms &&
      rng() < p.symmetry
    ) {
      const a = place(parent, side, shape, w, h, rotation, 0, gap),
        b = place(
          parent,
          opposite(side),
          shape,
          w,
          h,
          (4 - rotation) % 4,
          0,
          gap,
        );
      if (roomClear(a) && roomClear(b)) {
        const ap = routeRooms(
          parent,
          a,
          occupied,
          metrics,
          [side, opposite(side)],
          routingOptions,
        );
        if (ap) {
          accept(a, parent, ap);
          const bp = roomClear(b)
            ? routeRooms(
                parent,
                b,
                occupied,
                metrics,
                [opposite(side), side],
                routingOptions,
              )
            : null;
          if (bp) accept(b, parent, bp);
          continue;
        }
      }
    }
    let candidates = shuffle([0, 1, 2, 3] as Direction[], rng);
    if (p.layout === "axial" && parent.id === spine && rooms.length % 3 === 1)
      candidates = [0, 1, 3, 2];
    else if (p.layout === "radial" && parent.id !== 0)
      candidates = [
        parent.heading,
        side,
        opposite(side),
        opposite(parent.heading),
      ];
    else if (p.layout === "string")
      candidates =
        rng() < (p.winding ?? 0.55)
          ? [side, opposite(side), parent.heading, opposite(parent.heading)]
          : [parent.heading, side, opposite(side), opposite(parent.heading)];
    for (const dir of candidates) {
      const r = place(parent, dir, shape, w, h, rotation, offset, gap);
      // Oblique growth is geometry, separate from presentation rotation.
      if (p.diagonals && p.layout !== "axial" && rng() < 0.3) {
        if (dir === 0 || dir === 2)
          r.x = rng() < 0.5 ? parent.x + parent.w + gap : parent.x - gap - w;
        else r.y = rng() < 0.5 ? parent.y + parent.h + gap : parent.y - gap - h;
      }
      if (!roomClear(r)) continue;
      const cells = routeRooms(
        parent,
        r,
        occupied,
        metrics,
        [dir, opposite(dir)],
        routingOptions,
      );
      if (!cells) continue;
      accept(r, parent, cells);
      if (p.layout === "axial" && parent.id === spine && dir === 0)
        spine = r.id;
      break;
    }
  }
  // Score candidate shortcuts by graph detour removed per geometric distance.
  // Seeded rolls are independent of room growth, so loop comparisons keep all rooms fixed.
  const treeDistances = roomDistances(rooms, connections, 0);
  const treeExit = [...treeDistances].sort((a, b) => b[1] - a[1])[0]?.[0];
  const secretCandidates = shuffle(
    rooms.filter(
      (r) => r.id !== 0 && r.id !== treeExit && degree.get(r.id) === 1,
    ),
    random(p.seed + ":secrets:3"),
  );
  for (const r of secretCandidates.slice(
    0,
    Math.ceil(secretCandidates.length * (p.secrets ?? 0.2) * 0.6),
  ))
    r.secret = true;
  const loopRng = random(p.seed + ":loops:3"),
    pairs: { a: Room; b: Room; score: number; roll: number; detour: number }[] =
      [];
  for (const a of rooms) {
    const dist = roomDistances(rooms, connections, a.id);
    for (const b of rooms) {
      if (a.id >= b.id || a.secret || b.secret || (dist.get(b.id) ?? 0) <= 2)
        continue;
      const ac = center(a),
        bc = center(b),
        length = Math.hypot(ac.x - bc.x, ac.y - bc.y) - Math.max(a.w, b.w) / 2;
      if (length > 28) continue;
      const detour = dist.get(b.id)!;
      pairs.push({
        a,
        b,
        score: detour / Math.max(2, length),
        roll: loopRng(),
        detour,
      });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  const limit = Math.ceil(
    p.rooms * p.loops * (p.layout === "string" ? 0.12 : 0.65),
  );
  let loops = 0;
  for (const pair of pairs.slice(0, p.rooms * 4)) {
    if (loops >= limit) break;
    if (pair.roll >= p.loops) continue;
    const currentDetour =
      roomDistances(rooms, connections, pair.a.id).get(pair.b.id) ?? 0;
    if (currentDetour <= 2) continue;
    const route = routeRooms(
      pair.a,
      pair.b,
      occupied,
      metrics,
      undefined,
      routingOptions,
    );
    if (!route) continue;
    const oldFloor = new Set(occupied.keys()),
      start = center(pair.a),
      end = center(pair.b);
    const oldLength = findRoute(start, end, oldFloor).length - 1;
    const newLength =
      findRoute(start, end, new Set([...oldFloor, ...route.cells.map(key)]))
        .length - 1;
    const walkSaved = oldLength - newLength;
    if (walkSaved < 3 || newLength > oldLength * 0.85) continue;
    connections.push({
      id: connections.length,
      from: pair.a.id,
      to: pair.b.id,
      cells: route.cells,
      path: route.path,
      width: route.width,
      quality: route.quality,
      kind: "loop",
      detourSaved: currentDetour - 1,
      walkSaved,
    });
    route.cells.forEach((c) => occupied.set(key(c), -1));
    degree.set(pair.a.id, (degree.get(pair.a.id) ?? 0) + 1);
    degree.set(pair.b.id, (degree.get(pair.b.id) ?? 0) + 1);
    loops++;
  }
  const doors: Door[] = [];
  for (const edge of connections)
    for (const atEnd of [false, true]) {
      const id = atEnd ? edge.to : edge.from,
        room = rooms[id],
        anchor = atEnd ? edge.path.at(-1)! : edge.path[0],
        next = atEnd ? edge.path.at(-2)! : edge.path[1];
      const inner = { x: Math.floor(anchor.x), y: Math.floor(anchor.y) },
        normal = unit(anchor, next),
        point = boundaryCrossing(anchor, next, room);
      const candidates = directions
        .map((v, direction) => ({
          outside: { x: inner.x + v.x, y: inner.y + v.y },
          direction: direction as Direction,
          score: v.x * normal.x + v.y * normal.y,
        }))
        .filter((q) => edge.cells.some((p) => key(p) === key(q.outside)))
        .sort((a, b) => b.score - a.score);
      const port = candidates[0];
      if (!port) throw new Error("Accepted corridor has no navigable doorway");
      doors.push({
        ...point,
        direction: port.direction,
        normal,
        inside: inner,
        room: id,
        connection: edge.id,
        outside: port.outside,
        kind: "door",
      });
    }
  const dist = roomDistances(rooms, connections, 0);
  let exitRoom = 0;
  for (const [id, n] of dist)
    if (!rooms[id].secret && n > (dist.get(exitRoom) ?? 0)) exitRoom = id;
  const entrance = center(root),
    exit = center(rooms[exitRoom]);
  const floor = [...occupied.keys()]
    .map((k) => {
      const [x, y] = k.split(",").map(Number);
      return { x, y };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const dungeon: Dungeon = {
    version: "0.4.0",
    parameters: p,
    rooms,
    connections,
    doors,
    floor,
    entrance,
    exit,
    exitRoom,
    route: findRoute(entrance, exit, new Set(occupied.keys())),
    attempts: Math.min(attempts, MAX_ATTEMPTS),
    bound: BOUND,
    warnings:
      rooms.length < p.rooms
        ? [
            `Placed ${rooms.length} of ${p.rooms} rooms; placement budget reached.`,
          ]
        : [],
    title: "",
    story: "",
    notes: [],
    props: [],
    water: [],
    metrics,
  };
  populateDungeon(dungeon);
  return dungeon;
}
