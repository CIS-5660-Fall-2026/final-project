import type { Direction, Point, Room, PassageQuality } from "./types.ts";
import { center, directions, inside, key, roomCells, walk } from "./grid.ts";
import {
  distance,
  unit,
  simplifyPath,
  samplePassage,
  passageQuality,
  PASSAGE_WIDTH,
  MAX_BENDS,
  MAX_DETOUR,
} from "./passages.ts";

export interface Port {
  outside: Point;
  inside: Point;
  side: Direction;
}
export interface PassageRoute {
  cells: Point[];
  path: Point[];
  width: number;
  quality: PassageQuality;
  from: Port;
  to: Port;
}
export interface RoutingStats {
  routingSearches: number;
  routingExpanded: number;
  routingFailures: number;
  rejectedLength?: number;
  rejectedDetour?: number;
  rejectedBends?: number;
  rejectedCollision?: number;
}
export interface RoutingOptions {
  diagonals?: boolean;
  maxLength?: number;
}
const atCenter = (p: Point): Point => ({ x: p.x + 0.5, y: p.y + 0.5 });
export function ports(room: Room, toward: Point, side?: Direction): Port[] {
  const result: Port[] = [];
  for (const p of roomCells(room))
    for (let d = 0; d < 4; d++) {
      if (side !== undefined && d !== side) continue;
      const v = directions[d],
        q = { x: p.x + v.x, y: p.y + v.y };
      if (inside(q, room)) continue;
      if (
        directions.filter((n) => inside({ x: q.x + n.x, y: q.y + n.y }, room))
          .length !== 1
      )
        continue;
      const tangent = { x: -v.y, y: v.x };
      if (
        !inside({ x: p.x + tangent.x, y: p.y + tangent.y }, room) ||
        !inside({ x: p.x - tangent.x, y: p.y - tangent.y }, room)
      )
        continue;
      result.push({ outside: q, inside: p, side: d as Direction });
    }
  const c = center(room);
  return result.sort((a, b) => score(a) - score(b));
  function score(p: Port) {
    return distance(p.outside, toward) + 0.45 * distance(p.inside, c);
  }
}
interface Node extends Point {
  dir: number;
  g: number;
  f: number;
  length: number;
  turns: number;
  parent?: Node;
}
class Heap {
  items: Node[] = [];
  push(n: Node) {
    let i = this.items.length;
    this.items.push(n);
    while (i) {
      const j = (i - 1) >> 1;
      if (this.items[j].f <= n.f) break;
      this.items[i] = this.items[j];
      i = j;
    }
    this.items[i] = n;
  }
  pop() {
    const first = this.items[0],
      last = this.items.pop()!;
    if (this.items.length) {
      let i = 0;
      while (i * 2 + 1 < this.items.length) {
        let j = i * 2 + 1;
        if (j + 1 < this.items.length && this.items[j + 1].f < this.items[j].f)
          j++;
        if (last.f <= this.items[j].f) break;
        this.items[i] = this.items[j];
        i = j;
      }
      this.items[i] = last;
    }
    return first;
  }
}
/** Prefer a short visible segment; only use a bounded directional search for modest detours. */
export function routeRooms(
  a: Room,
  b: Room,
  occupied: Map<string, number>,
  stats: RoutingStats,
  sides?: [Direction, Direction],
  options: RoutingOptions = {},
): PassageRoute | null {
  const diagonal = options.diagonals !== false,
    maxLength = options.maxLength ?? 12;
  const pa = ports(a, center(b), sides?.[0])
      .filter((p) => !occupied.has(key(p.outside)))
      .slice(0, 8),
    pb = ports(b, center(a), sides?.[1])
      .filter((p) => !occupied.has(key(p.outside)))
      .slice(0, 8);
  const pairs = pa
    .flatMap((from) =>
      pb.map((to) => ({
        from,
        to,
        score:
          distance(from.inside, to.inside) +
          0.45 *
            (distance(from.inside, center(a)) + distance(to.inside, center(b))),
      })),
    )
    .sort((x, y) => x.score - y.score);
  const reject = (
    why:
      | "rejectedLength"
      | "rejectedDetour"
      | "rejectedBends"
      | "rejectedCollision",
  ) => {
    stats[why] = (stats[why] ?? 0) + 1;
    return null;
  };
  const candidate = (
    points: Point[],
    from: Port,
    to: Port,
  ): PassageRoute | null => {
    const path = simplifyPath(points);
    if (path.length < 2) return null;
    const outward = unit(path[0], path[1]),
      inward = unit(path.at(-1)!, path.at(-2)!),
      u = directions[from.side],
      v = directions[to.side];
    if (
      outward.x * u.x + outward.y * u.y < 0.65 ||
      inward.x * v.x + inward.y * v.y < 0.65
    )
      return null;
    const quality = passageQuality(path, a, b, maxLength);
    if (quality.length > quality.lengthLimit + 1e-6)
      return reject("rejectedLength");
    if (quality.detourRatio > MAX_DETOUR + 1e-6)
      return reject("rejectedDetour");
    if (quality.bends > MAX_BENDS) return reject("rejectedBends");
    const sampled = samplePassage(path),
      cells = sampled.filter((p) => !inside(p, a) && !inside(p, b));
    if (
      !cells.length ||
      !cells.some((p) => key(p) === key(from.outside)) ||
      !cells.some((p) => key(p) === key(to.outside))
    )
      return reject("rejectedCollision");
    // Endpoint room contacts belong to the doorway neighborhood; unrelated paths cannot merge silently.
    for (const p of sampled)
      if (
        (inside(p, a) && distance(p, from.inside) > 2) ||
        (inside(p, b) && distance(p, to.inside) > 2)
      )
        return reject("rejectedCollision");
    for (const p of cells) {
      if (occupied.has(key(p))) return reject("rejectedCollision");
      for (const delta of directions) {
        const q = { x: p.x + delta.x, y: p.y + delta.y },
          owner = occupied.get(key(q));
        if (inside(q, a)) {
          if (distance(q, from.inside) > 2.5)
            return reject("rejectedCollision");
        } else if (inside(q, b)) {
          if (distance(q, to.inside) > 2.5) return reject("rejectedCollision");
        } else if (owner !== undefined) return reject("rejectedCollision");
      }
    }
    const local = new Set(
      [...roomCells(a), ...roomCells(b), ...cells].map(key),
    );
    if (walk(center(a), local).queue.length !== local.size)
      return reject("rejectedCollision");
    return { cells, path, width: PASSAGE_WIDTH, quality, from, to };
  };
  // Direct visibility is tested before elbows. World-space segments may have arbitrary angles.
  for (const { from, to } of pairs) {
    const start = atCenter(from.inside),
      end = atCenter(to.inside);
    if (!diagonal && start.x !== end.x && start.y !== end.y) continue;
    const result = candidate([start, end], from, to);
    if (result) return result;
  }
  for (const { from, to } of pairs.slice(0, 16)) {
    const start = atCenter(from.inside),
      end = atCenter(to.inside);
    for (const corner of [
      { x: start.x, y: end.y },
      { x: end.x, y: start.y },
    ]) {
      const result = candidate([start, corner, end], from, to);
      if (result) return result;
    }
  }
  const travel = diagonal
    ? [
        ...directions,
        { x: 1, y: -1 },
        { x: 1, y: 1 },
        { x: -1, y: 1 },
        { x: -1, y: -1 },
      ]
    : directions;
  for (const { from, to } of pairs.slice(0, 3)) {
    if (distance(from.outside, to.outside) > maxLength + 1) continue;
    stats.routingSearches++;
    const start = from.outside,
      end = to.outside,
      padding = 3,
      minX = Math.min(start.x, end.x) - padding,
      maxX = Math.max(start.x, end.x) + padding,
      minY = Math.min(start.y, end.y) - padding,
      maxY = Math.max(start.y, end.y) + padding;
    const allowed = (q: Point) => {
      if (
        q.x < minX ||
        q.x > maxX ||
        q.y < minY ||
        q.y > maxY ||
        occupied.has(key(q)) ||
        inside(q, b)
      )
        return false;
      return directions.every((delta) => {
        const n = { x: q.x + delta.x, y: q.y + delta.y };
        if (inside(n, a)) return distance(q, start) < 1.5;
        if (inside(n, b)) return distance(q, end) < 1.5;
        return !occupied.has(key(n));
      });
    };
    if (!allowed(start) || !allowed(end)) continue;
    const heap = new Heap(),
      best = new Map<string, number>();
    heap.push({
      ...start,
      dir: from.side,
      g: 0,
      f: distance(start, end),
      length: 0,
      turns: 0,
    });
    let expanded = 0;
    while (heap.items.length && expanded++ < 1000) {
      const n = heap.pop();
      stats.routingExpanded++;
      if (n.x === end.x && n.y === end.y) {
        const route: Point[] = [];
        let q: Node | undefined = n;
        while (q) {
          route.push(atCenter(q));
          q = q.parent;
        }
        route.reverse();
        const result = candidate(
          [atCenter(from.inside), ...route, atCenter(to.inside)],
          from,
          to,
        );
        if (result) return result;
        continue;
      }
      for (let dir = 0; dir < travel.length; dir++) {
        const v = travel[dir],
          q = { x: n.x + v.x, y: n.y + v.y };
        if (!allowed(q)) continue;
        if (
          v.x &&
          v.y &&
          (!allowed({ x: n.x + v.x, y: n.y }) ||
            !allowed({ x: n.x, y: n.y + v.y }))
        )
          continue;
        const length = n.length + Math.hypot(v.x, v.y),
          turns = n.turns + (dir === n.dir ? 0 : 1),
          g = length + turns * 1.5,
          id = key(q) + "," + dir + "," + turns;
        if (
          length + distance(q, end) > maxLength + 1 ||
          turns > MAX_BENDS ||
          g >= (best.get(id) ?? Infinity)
        )
          continue;
        best.set(id, g);
        heap.push({
          ...q,
          dir,
          g,
          f: g + distance(q, end),
          length,
          turns,
          parent: n,
        });
      }
    }
  }
  stats.routingFailures++;
  return null;
}
