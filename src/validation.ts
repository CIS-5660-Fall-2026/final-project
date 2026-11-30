import type { Dungeon, Point, Validation } from "./types.ts";
import { center, directions, inside, key, roomCells, walk } from "./grid.ts";
import { inRoom } from "./shapes.ts";
import { propCells, traversable } from "./population.ts";

/** Check physical cell ownership as well as abstract graph connectivity. */
export function validateDungeon(d: Dungeon): Validation {
  const errors = new Set<string>();
  const rooms = new Map(d.rooms.map((room) => [room.id, room]));
  const edges = new Map(d.connections.map((edge) => [edge.id, edge]));
  const owners = new Map<
    string,
    { kind: "room" | "corridor"; id: number; index: number }
  >();
  const expected = new Set<string>();
  const inBounds = (p: Point) =>
    Number.isInteger(p.x) &&
    Number.isInteger(p.y) &&
    Math.abs(p.x) <= d.bound &&
    Math.abs(p.y) <= d.bound;
  if (!d.rooms.length) errors.add("Empty dungeon");
  if (rooms.size !== d.rooms.length) errors.add("Duplicate room ID");
  if (edges.size !== d.connections.length)
    errors.add("Duplicate connection ID");
  for (const room of d.rooms) {
    if (
      room.w <= 0 ||
      room.h <= 0 ||
      ![room.x, room.y, room.w, room.h].every(Number.isInteger)
    ) {
      errors.add("Invalid room geometry");
      continue;
    }
    for (const p of roomCells(room)) {
      if (owners.has(key(p))) errors.add("Overlapping room interiors");
      if (!inBounds(p)) errors.add("Room outside grid bounds");
      owners.set(key(p), { kind: "room", id: room.id, index: 0 });
      expected.add(key(p));
    }
  }
  const adjacency = new Map(
    d.rooms.map((room) => [room.id, new Set<number>()]),
  );
  const pairs = new Set<string>();
  for (const edge of d.connections) {
    const from = rooms.get(edge.from),
      to = rooms.get(edge.to);
    if (!from || !to || edge.from === edge.to) {
      errors.add("Invalid graph edge");
      continue;
    }
    const pair = [edge.from, edge.to].sort((a, b) => a - b).join(",");
    if (pairs.has(pair)) errors.add("Duplicate room connection");
    pairs.add(pair);
    adjacency.get(edge.from)!.add(edge.to);
    adjacency.get(edge.to)!.add(edge.from);
    if (!edge.cells.length) {
      errors.add("Empty corridor");
      continue;
    }
    const touches = (p: Point, room: typeof from) =>
      directions.some((v) => inside({ x: p.x + v.x, y: p.y + v.y }, room));
    if (!touches(edge.cells[0], from) || !touches(edge.cells.at(-1)!, to))
      errors.add("Corridor misses an endpoint room");
    edge.cells.forEach((p, index) => {
      const owner = owners.get(key(p));
      if (owner?.kind === "room")
        errors.add("Corridor crosses a room interior");
      if (owner?.kind === "corridor") errors.add("Overlapping corridor cells");
      if (!inBounds(p)) errors.add("Corridor outside grid bounds");
      if (
        index &&
        Math.abs(p.x - edge.cells[index - 1].x) +
          Math.abs(p.y - edge.cells[index - 1].y) !==
          1
      )
        errors.add("Broken corridor");
      if (!owner) owners.set(key(p), { kind: "corridor", id: edge.id, index });
      expected.add(key(p));
    });
    const doors = d.doors.filter((door) => door.connection === edge.id);
    if (doors.length !== 2) errors.add("Missing or duplicate door opening");
    for (const [room, endpoint] of [
      [from, edge.cells[0]],
      [to, edge.cells.at(-1)!],
    ] as const) {
      const matching = doors.filter((door) => door.room === room.id);
      if (matching.length !== 1) {
        errors.add("Missing or duplicate door opening");
        continue;
      }
      const door = matching[0],
        v = directions[door.direction];
      if (
        !v ||
        !inside({ x: endpoint.x - v.x, y: endpoint.y - v.y }, room) ||
        !inRoom({ x: door.x - v.x * 0.01, y: door.y - v.y * 0.01 }, room) ||
        inRoom({ x: door.x + v.x * 0.01, y: door.y + v.y * 0.01 }, room) ||
        (v.x === 0
          ? Math.abs(door.x - endpoint.x - 0.5) > 1e-6
          : Math.abs(door.y - endpoint.y - 0.5) > 1e-6)
      )
        errors.add("Door does not match corridor endpoint");
    }
  }
  if (
    d.doors.some((door) => !edges.has(door.connection) || !rooms.has(door.room))
  )
    errors.add("Orphan door");

  // A flood fill misses accidental junctions: they remain connected but create
  // shortcuts absent from the room graph. Audit every occupied-cell contact.
  for (const [cell, owner] of owners) {
    const [x, y] = cell.split(",").map(Number);
    for (const v of directions) {
      const neighbor = owners.get(key({ x: x + v.x, y: y + v.y }));
      if (!neighbor) continue;
      if (
        owner.kind === "room" &&
        neighbor.kind === "room" &&
        owner.id !== neighbor.id
      )
        errors.add("Unmodeled room contact");
      if (owner.kind !== "corridor") continue;
      const edge = edges.get(owner.id)!;
      if (neighbor.kind === "corridor") {
        if (neighbor.id !== owner.id) errors.add("Unmodeled corridor junction");
        else if (Math.abs(neighbor.index - owner.index) !== 1)
          errors.add("Self-touching corridor");
      } else if (!(
        (owner.index === 0 && neighbor.id === edge.from) ||
        (owner.index === edge.cells.length - 1 && neighbor.id === edge.to)
      ))
        errors.add("Unmodeled corridor-room contact");
    }
  }
  const floor = new Set(d.floor.map(key));
  if (
    floor.size !== d.floor.length ||
    floor.size !== expected.size ||
    [...expected].some((k) => !floor.has(k))
  )
    errors.add("Walkable grid disagrees with geometry");
  const reached = new Set<number>(),
    queue = d.rooms.length ? [d.rooms[0].id] : [];
  queue.forEach((id) => reached.add(id));
  for (let i = 0; i < queue.length; i++)
    for (const id of adjacency.get(queue[i]) ?? []) {
      if (!reached.has(id)) {
        reached.add(id);
        queue.push(id);
      }
    }
  if (reached.size !== d.rooms.length) errors.add("Disconnected room graph");
  let graphComponents = 0;
  const graphUnseen = new Set(rooms.keys());
  while (graphUnseen.size) {
    graphComponents++;
    const component = [graphUnseen.values().next().value!];
    graphUnseen.delete(component[0]);
    for (let i = 0; i < component.length; i++)
      for (const id of adjacency.get(component[i]) ?? []) {
        if (graphUnseen.delete(id)) component.push(id);
      }
  }
  const reachable = walk(d.entrance, floor).queue;
  if (reachable.length !== floor.size)
    errors.add("Disconnected floor geometry");
  const unseen = new Set(floor);
  let components = 0;
  while (unseen.size) {
    components++;
    const [x, y] = unseen.values().next().value!.split(",").map(Number);
    for (const p of walk({ x, y }, floor).queue) unseen.delete(key(p));
  }
  if (!floor.has(key(d.entrance)) || !floor.has(key(d.exit)))
    errors.add("Entrance or exit outside floor");
  if (
    !d.route.length ||
    key(d.route[0]) !== key(d.entrance) ||
    key(d.route.at(-1)!) !== key(d.exit)
  )
    errors.add("Invalid route endpoints");
  if (
    d.route.some(
      (p, i) =>
        !floor.has(key(p)) ||
        (i > 0 &&
          Math.abs(p.x - d.route[i - 1].x) +
            Math.abs(p.y - d.route[i - 1].y) !==
            1),
    )
  )
    errors.add("Route leaves walkable floor");
  if (d.rooms.some((room) => !floor.has(key(center(room)))))
    errors.add("Missing room center");
  const propOwners = new Set<string>();
  for (const prop of d.props) {
    const room = rooms.get(prop.room);
    for (const p of propCells(prop)) {
      if (!room || !inside(p, room)) errors.add("Prop outside its room");
      if (propOwners.has(key(p))) errors.add("Overlapping props");
      propOwners.add(key(p));
    }
  }
  const usable = traversable(d),
    reachableUsable = walk(d.entrance, usable).previous;
  if (d.rooms.some((r) => !reachableUsable.has(key(center(r)))))
    errors.add("Props block room access");
  if (d.route.some((p) => !usable.has(key(p))))
    errors.add("Route crosses a blocking prop");
  for (const door of d.doors.filter((q) => q.kind === "locked")) {
    const keyProp = d.props.find(
      (p) => p.keyId === door.keyId && p.kind === "key",
    );
    if (!keyProp) {
      errors.add("Locked door has no key");
      continue;
    }
    const reachable = new Set([0]),
      q = [0];
    for (let i = 0; i < q.length; i++)
      for (const e of d.connections) {
        if (e.id === door.connection) continue;
        const n = e.from === q[i] ? e.to : e.to === q[i] ? e.from : -1;
        if (n >= 0 && !reachable.has(n)) {
          reachable.add(n);
          q.push(n);
        }
      }
    if (!reachable.has(keyProp.room)) errors.add("Key is behind its own lock");
  }
  if (d.water.some((p) => !floor.has(key(p)) || p.depth < 0 || p.depth > 1))
    errors.add("Invalid water field");
  return {
    valid: !errors.size,
    errors: [...errors],
    reachableRooms: reached.size,
    reachableCells: reachable.length,
    components,
    loops: d.connections.length - d.rooms.length + graphComponents,
  };
}
