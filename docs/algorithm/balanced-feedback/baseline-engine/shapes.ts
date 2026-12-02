import type { Point, Room, Shape } from "./types.ts";
/** Canonical precision removes microscopic duplicate vertices before Boolean geometry operations. */
export function cleanRing(points: Point[]): Point[] {
  const result: Point[] = [];
  for (const p of points) {
    const q = { x: +p.x.toFixed(7), y: +p.y.toFixed(7) },
      previous = result.at(-1);
    if (!previous || previous.x !== q.x || previous.y !== q.y) result.push(q);
  }
  if (
    result.length > 1 &&
    result[0].x === result.at(-1)!.x &&
    result[0].y === result.at(-1)!.y
  )
    result.pop();
  return result;
}
/** Continuous contours are the source of truth; cells sample their interiors. */
export function roomRings(r: Room): Point[][] {
  if (r.rings) return r.rings;
  const shape = r.shape ?? "rectangle";
  let outline: number[][];
  if (shape === "circle")
    outline = Array.from({ length: 64 }, (_, i) => [
      0.5 + 0.5 * Math.cos((i * Math.PI) / 32),
      0.5 + 0.5 * Math.sin((i * Math.PI) / 32),
    ]);
  else if (shape === "hexagon")
    outline = [
      [0.25, 0],
      [0.75, 0],
      [1, 0.5],
      [0.75, 1],
      [0.25, 1],
      [0, 0.5],
    ];
  else if (shape === "octagon")
    outline = [
      [0.3, 0],
      [0.7, 0],
      [1, 0.3],
      [1, 0.7],
      [0.7, 1],
      [0.3, 1],
      [0, 0.7],
      [0, 0.3],
    ];
  else if (shape === "cross") {
    const a = Math.floor(r.w / 3) / r.w,
      b = Math.floor(r.h / 3) / r.h;
    outline = [
      [a, 0],
      [1 - a, 0],
      [1 - a, b],
      [1, b],
      [1, 1 - b],
      [1 - a, 1 - b],
      [1 - a, 1],
      [a, 1],
      [a, 1 - b],
      [0, 1 - b],
      [0, b],
      [a, b],
    ];
  } else if (shape === "L")
    outline = [
      [0, 0],
      [0.55, 0],
      [0.55, 0.45],
      [1, 0.45],
      [1, 1],
      [0, 1],
    ];
  else if (shape === "apse")
    outline = [
      [0, 1],
      [0, 0.5],
      ...Array.from({ length: 33 }, (_, i) => [
        0.5 + 0.5 * Math.cos(Math.PI + (i * Math.PI) / 32),
        0.5 + 0.5 * Math.sin(Math.PI + (i * Math.PI) / 32),
      ]),
      [1, 1],
    ];
  else
    outline = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
  const rotate = (p: number[]) => {
    let [x, y] = p;
    for (let i = 0; i < (r.rotation ?? 0) % 4; i++) [x, y] = [1 - y, x];
    return { x: r.x + x * r.w, y: r.y + y * r.h };
  };
  const rings = [outline.map(rotate)];
  if (shape === "courtyard")
    rings.push(
      [
        [0.32, 0.32],
        [0.68, 0.32],
        [0.68, 0.68],
        [0.32, 0.68],
      ].map(rotate),
    );
  return rings.map(cleanRing);
}
export function inRing(p: Point, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      cross = (p.x - a.x) * dy - (p.y - a.y) * dx;
    if (
      Math.abs(cross) < 1e-8 * Math.max(1, Math.hypot(dx, dy)) &&
      p.x >= Math.min(a.x, b.x) - 1e-8 &&
      p.x <= Math.max(a.x, b.x) + 1e-8 &&
      p.y >= Math.min(a.y, b.y) - 1e-8 &&
      p.y <= Math.max(a.y, b.y) + 1e-8
    )
      return false;
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
export function inRoom(p: Point, r: Room): boolean {
  const rings = roomRings(r);
  return inRing(p, rings[0]) && !rings.slice(1).some((h) => inRing(p, h));
}
const cache = new WeakMap<
  Room,
  { signature: string; cells: Point[]; keys: Set<string> }
>();
export function footprint(r: Room) {
  const signature = [
    r.x,
    r.y,
    r.w,
    r.h,
    r.shape,
    r.rotation,
    r.rings ? JSON.stringify(r.rings) : "",
  ].join(",");
  let saved = cache.get(r);
  if (saved?.signature === signature) return saved;
  const rings = roomRings(r),
    cells: Point[] = [];
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      const p = { x: x + 0.5, y: y + 0.5 };
      if (inRing(p, rings[0]) && !rings.slice(1).some((h) => inRing(p, h)))
        cells.push({ x, y });
    }
  saved = {
    signature,
    cells,
    keys: new Set(cells.map((p) => p.x + "," + p.y)),
  };
  cache.set(r, saved);
  return saved;
}
export const SHAPE_LABELS: Record<Shape, string> = {
  rectangle: "Rectangular chamber",
  circle: "Rotunda",
  hexagon: "Hexagonal hall",
  octagon: "Octagonal hall",
  cross: "Cruciform hall",
  apse: "Apsidal chamber",
  L: "L-shaped chamber",
  Z: "Z-shaped composite room",
  U: "U-shaped composite room",
  courtyard: "Courtyard",
};
