import type { Room, Point, Connection } from "./types.ts";
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function circulationSpine(r: Room): Point[] {
  const pieces = r.components;
  if (!pieces?.length || r.spatial?.circulation === "room") return [];
  const ends = (c: (typeof pieces)[number]): Point[] =>
    c.h > c.w
      ? [
          { x: c.x + c.w / 2, y: c.y },
          { x: c.x + c.w / 2, y: c.y + c.h },
        ]
      : [
          { x: c.x, y: c.y + c.h / 2 },
          { x: c.x + c.w, y: c.y + c.h / 2 },
        ];
  if (pieces.length === 1) return ends(pieces[0]);
  const [a, b] = pieces,
    corner = {
      x: (Math.max(a.x, b.x) + Math.min(a.x + a.w, b.x + b.w)) / 2,
      y: (Math.max(a.y, b.y) + Math.min(a.y + a.h, b.y + b.h)) / 2,
    };
  const far = (c: typeof a) =>
    ends(c).sort((p, q) => distance(q, corner) - distance(p, corner))[0];
  return [far(a), corner, far(b)];
}

/** Longest run between attachments/end walls along the actual circulation centerline. */
export function longestCirculationRun(
  rooms: Room[],
  edges: Connection[],
): number {
  let maximum = 0;
  for (const room of rooms) {
    const path = circulationSpine(room);
    if (path.length < 2) continue;
    const total = path
        .slice(1)
        .reduce((n, p, i) => n + distance(path[i], p), 0),
      stations = [0, total];
    for (const edge of edges.filter(
      (e) => e.from === room.id || e.to === room.id,
    )) {
      const points =
          edge.from === room.id ? edge.path : [...edge.path].reverse(),
        a = points[0],
        b = points[1],
        len = distance(a, b),
        door = { x: a.x + (b.x - a.x) / len, y: a.y + (b.y - a.y) / len };
      let offset = 0,
        best = Infinity,
        position = 0;
      for (let i = 1; i < path.length; i++) {
        const u = path[i - 1],
          v = path[i],
          length = distance(u, v),
          t = Math.max(
            0,
            Math.min(
              1,
              ((door.x - u.x) * (v.x - u.x) + (door.y - u.y) * (v.y - u.y)) /
                (length * length),
            ),
          );
        const d = distance(door, {
          x: u.x + (v.x - u.x) * t,
          y: u.y + (v.y - u.y) * t,
        });
        if (d < best) {
          best = d;
          position = offset + length * t;
        }
        offset += length;
      }
      stations.push(position);
    }
    stations.sort((a, b) => a - b);
    for (let i = 1; i < stations.length; i++)
      maximum = Math.max(maximum, stations[i] - stations[i - 1]);
  }
  return maximum;
}
