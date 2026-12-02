import type { Direction, Point, Room } from "./types.ts";
import { center, directions, key } from "./grid.ts";
import { integer } from "./random.ts";

export interface PassageCandidate {
  from: Room;
  to: Room;
  fromSide: Direction;
  toSide: Direction;
  cells: Point[];
}

/** Rasterize a straight or one-bend path, including both outside door cells. */
function elbow(start: Point, end: Point, horizontalFirst: boolean): Point[] {
  const cells = [{ ...start }];
  const cursor = { ...start };
  for (const axis of horizontalFirst
    ? (["x", "y"] as const)
    : (["y", "x"] as const)) {
    while (cursor[axis] !== end[axis]) {
      cursor[axis] += Math.sign(end[axis] - cursor[axis]);
      cells.push({ ...cursor });
    }
  }
  return cells;
}

function port(room: Room, side: Direction, toward: Point): Point {
  const x = Math.max(room.x + 1, Math.min(room.x + room.w - 2, toward.x));
  const y = Math.max(room.y + 1, Math.min(room.y + room.h - 2, toward.y));
  return [
    { x, y: room.y - 1 },
    { x: room.x + room.w, y },
    { x, y: room.y + room.h },
    { x: room.x - 1, y },
  ][side];
}

export function passageCandidates(
  a: Room,
  b: Room,
  rng: () => number,
): PassageCandidate[] {
  const candidates: PassageCandidate[] = [];
  // Preserve a direct option when the rooms' interior projections overlap.
  for (const horizontal of [true, false]) {
    const from = horizontal ? (a.x < b.x ? a : b) : a.y < b.y ? a : b;
    const to = from === a ? b : a;
    const start = horizontal ? from.x + from.w : from.y + from.h;
    const end = horizontal ? to.x : to.y;
    const lo = horizontal
      ? Math.max(from.y, to.y) + 1
      : Math.max(from.x, to.x) + 1;
    const hi = horizontal
      ? Math.min(from.y + from.h, to.y + to.h) - 2
      : Math.min(from.x + from.w, to.x + to.w) - 2;
    if (end - start < 2 || end - start > 18 || lo > hi) continue;
    const line = integer(rng, lo, hi);
    const cells = Array.from({ length: end - start }, (_, i) =>
      horizontal ? { x: start + i, y: line } : { x: line, y: start + i },
    );
    candidates.push({
      from,
      to,
      fromSide: horizontal ? 1 : 2,
      toSide: horizontal ? 3 : 0,
      cells,
    });
  }

  // Perpendicular ports allow non-aligned rooms to connect around one corner.
  for (const fromSide of [0, 1, 2, 3] as Direction[]) {
    for (const toSide of [0, 1, 2, 3] as Direction[]) {
      if (fromSide % 2 === toSide % 2) continue;
      const start = port(a, fromSide, center(b)),
        end = port(b, toSide, center(a));
      const length = Math.abs(start.x - end.x) + Math.abs(start.y - end.y) + 1;
      if (length < 3 || length > 18) continue;
      const cells = elbow(start, end, fromSide % 2 === 1);
      const first = cells[1],
        beforeLast = cells.at(-2)!;
      const outward = directions[fromSide],
        inward = directions[toSide];
      // Leave and enter perpendicular to the wall, without grazing its edge.
      if (first.x - start.x !== outward.x || first.y - start.y !== outward.y)
        continue;
      if (
        beforeLast.x - end.x !== inward.x ||
        beforeLast.y - end.y !== inward.y
      )
        continue;
      candidates.push({ from: a, to: b, fromSide, toSide, cells });
    }
  }
  const seen = new Set<string>();
  return candidates
    .sort((a, b) => a.cells.length - b.cells.length)
    .filter((candidate) => {
      const signature = candidate.cells.map(key).join(";");
      if (seen.has(signature)) return false;
      seen.add(signature);
      return true;
    });
}

export function hasBend(cells: Point[]): boolean {
  return cells.some(
    (p, i) =>
      i > 1 &&
      (p.x - cells[i - 1].x !== cells[i - 1].x - cells[i - 2].x ||
        p.y - cells[i - 1].y !== cells[i - 1].y - cells[i - 2].y),
  );
}
