import type { Direction, Point, Room } from "./types.ts";
import { center, directions, inside, key, roomCells } from "./grid.ts";
export interface Port {
  outside: Point;
  inside: Point;
  side: Direction;
}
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
    return (
      Math.hypot(p.outside.x - toward.x, p.outside.y - toward.y) +
      0.35 * Math.hypot(p.inside.x - c.x, p.inside.y - c.y)
    );
  }
}
export function pathIsClear(
  cells: Point[],
  a: Room,
  b: Room,
  occupied: Map<string, number>,
): boolean {
  const path = new Map(cells.map((p, i) => [key(p), i]));
  if (!cells.length || path.size !== cells.length) return false;
  return cells.every(
    (p, i) =>
      !occupied.has(key(p)) &&
      !inside(p, b) &&
      directions.every((v) => {
        const q = { x: p.x + v.x, y: p.y + v.y },
          owner = occupied.get(key(q));
        if (inside(q, a)) return i === 0;
        if (inside(q, b)) return i === cells.length - 1;
        const j = path.get(key(q));
        return (
          owner === undefined && (j === undefined || Math.abs(j - i) === 1)
        );
      }),
  );
}
function elbow(a: Point, b: Point, horizontal: boolean) {
  const path = [{ ...a }],
    p = { ...a };
  for (const axis of horizontal ? (["x", "y"] as const) : (["y", "x"] as const))
    while (p[axis] !== b[axis]) {
      p[axis] += Math.sign(b[axis] - p[axis]);
      path.push({ ...p });
    }
  return path;
}
interface Node extends Point {
  dir: number;
  g: number;
  f: number;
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
export interface RoutingStats {
  routingSearches: number;
  routingExpanded: number;
  routingFailures: number;
}
/** Direction-aware A*: empty cells cost 1, bends cost 1.8; occupied neighbors are forbidden. */
export function routeRooms(
  a: Room,
  b: Room,
  occupied: Map<string, number>,
  stats: RoutingStats,
  sides?: [Direction, Direction],
  maxLength = 48,
): Point[] | null {
  const pa = ports(a, center(b), sides?.[0])
    .filter((p) => !occupied.has(key(p.outside)))
    .slice(0, 5);
  const pb = ports(b, center(a), sides?.[1])
    .filter((p) => !occupied.has(key(p.outside)))
    .slice(0, 5);
  const pairs = pa
    .flatMap((from) =>
      pb.map((to) => ({
        from,
        to,
        d:
          Math.abs(from.outside.x - to.outside.x) +
          Math.abs(from.outside.y - to.outside.y),
      })),
    )
    .sort((x, y) => x.d - y.d);
  for (const { from, to, d } of pairs.slice(0, 12)) {
    if (d > maxLength) continue;
    for (const horizontal of [true, false]) {
      const p = elbow(from.outside, to.outside, horizontal);
      if (pathIsClear(p, a, b, occupied)) return p;
    }
  }
  for (const { from, to, d } of pairs.slice(0, 4)) {
    if (d > maxLength) continue;
    stats.routingSearches++;
    const start = from.outside,
      end = to.outside;
    const minX = Math.min(start.x, end.x) - 10,
      maxX = Math.max(start.x, end.x) + 10,
      minY = Math.min(start.y, end.y) - 10,
      maxY = Math.max(start.y, end.y) + 10;
    const allowed = (p: Point) => {
      if (occupied.has(key(p)) || inside(p, b)) return false;
      return directions.every((v) => {
        const n = { x: p.x + v.x, y: p.y + v.y };
        if (inside(n, a)) return key(p) === key(start);
        if (inside(n, b)) return key(p) === key(end);
        return !occupied.has(key(n));
      });
    };
    if (!allowed(start) || !allowed(end)) continue;
    const heap = new Heap(),
      best = new Map<string, number>();
    heap.push({ ...start, dir: from.side, g: 0, f: d });
    let expanded = 0;
    while (heap.items.length && expanded++ < 2200) {
      const p = heap.pop();
      stats.routingExpanded++;
      if (p.x === end.x && p.y === end.y) {
        const path: Point[] = [];
        let n: Node | undefined = p;
        while (n) {
          path.push({ x: n.x, y: n.y });
          n = n.parent;
        }
        path.reverse();
        if (path.length <= maxLength && pathIsClear(path, a, b, occupied))
          return path;
        break;
      }
      for (let dir = 0; dir < 4; dir++) {
        const v = directions[dir],
          q = { x: p.x + v.x, y: p.y + v.y };
        if (q.x < minX || q.x > maxX || q.y < minY || q.y > maxY || !allowed(q))
          continue;
        const g = p.g + 1 + (dir === p.dir ? 0 : 1.8),
          id = key(q) + "," + dir;
        if (g > maxLength * 2 || g >= (best.get(id) ?? Infinity)) continue;
        best.set(id, g);
        heap.push({
          ...q,
          dir,
          g,
          f: g + Math.abs(q.x - end.x) + Math.abs(q.y - end.y),
          parent: p,
        });
      }
    }
  }
  stats.routingFailures++;
  return null;
}
