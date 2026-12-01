import type { Point, Room } from "./types.ts";
import { roomRings } from "./shapes.ts";

export interface QualityEdge {
  from: number;
  to: number;
  path: Point[];
  kind: "tree" | "loop";
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (r: Room) =>
  r.anchor ?? { x: r.x + r.w / 2, y: r.y + r.h / 2 };

/** Inspect route structure and spatial distribution. Scores are heuristics, not building standards. */
export function spatialQuality(
  rooms: Room[],
  edges: QualityEdge[],
  objective: number,
) {
  const points = rooms.flatMap((r) => roomRings(r).flat());
  const left = Math.min(...points.map((p) => p.x)),
    top = Math.min(...points.map((p) => p.y));
  const width = Math.max(...points.map((p) => p.x)) - left,
    height = Math.max(...points.map((p) => p.y)) - top;
  const adjacent = rooms.map(
    () => [] as { id: number; edge: number; weight: number }[],
  );
  edges.forEach((e, index) => {
    const weight =
      distance(midpoint(rooms[e.from]), e.path[0]) +
      distance(midpoint(rooms[e.to]), e.path.at(-1)!) +
      e.path.slice(1).reduce((n, q, i) => n + distance(e.path[i], q), 0);
    adjacent[e.from].push({ id: e.to, edge: index, weight });
    adjacent[e.to].push({ id: e.from, edge: index, weight });
  });
  // Bridge detection identifies the cycle core independently of 'loop' labels.
  const seen = rooms.map(() => -1),
    low = rooms.map(() => 0),
    bridges = new Set<number>();
  let clock = 0;
  function visit(id: number, parentEdge = -1) {
    seen[id] = low[id] = clock++;
    for (const next of adjacent[id]) {
      if (next.edge === parentEdge) continue;
      if (seen[next.id] < 0) {
        visit(next.id, next.edge);
        low[id] = Math.min(low[id], low[next.id]);
        if (low[next.id] > seen[id]) bridges.add(next.edge);
      } else low[id] = Math.min(low[id], seen[next.id]);
    }
  }
  if (rooms.length) visit(0);
  const core = new Set<number>();
  for (
    let at: number | null = objective;
    at !== null && rooms[at] && !core.has(at);
    at = rooms[at].parent
  )
    core.add(at);
  edges.forEach((e, i) => {
    if (!bridges.has(i)) {
      core.add(e.from);
      core.add(e.to);
    }
  });
  const costs = rooms.map((_, i) => (core.has(i) ? 0 : Infinity)),
    done = new Set<number>();
  while (done.size < rooms.length) {
    let at = -1;
    for (let i = 0; i < rooms.length; i++)
      if (!done.has(i) && (at < 0 || costs[i] < costs[at])) at = i;
    if (at < 0 || !Number.isFinite(costs[at])) break;
    done.add(at);
    for (const n of adjacent[at])
      costs[n.id] = Math.min(costs[n.id], costs[at] + n.weight);
  }
  const maxBranchTravel = Math.max(0, ...costs.filter(Number.isFinite));
  const publicIds = rooms.filter((r) => r.access === "public").map((r) => r.id);
  const cycleCoverage = publicIds.length
    ? publicIds.filter((id) => adjacent[id].some((e) => !bridges.has(e.edge)))
        .length / publicIds.length
    : 0;
  // Only consecutive public spaces count as repetition; ordinary rectangular destinations are not penalized.
  const signature = (r: Room) =>
    [
      r.spatial?.circulation,
      r.shape,
      Math.round(Math.min(r.w, r.h) / 2),
      Math.round(Math.max(r.w, r.h) / 2),
    ].join(":");
  const publicEdges = edges.filter(
    (e) => rooms[e.from].access === "public" && rooms[e.to].access === "public",
  );
  const repetition = publicEdges.length
    ? publicEdges.filter(
        (e) => signature(rooms[e.from]) === signature(rooms[e.to]),
      ).length / publicEdges.length
    : 0;
  let serialRun = 0;
  for (const start of publicIds)
    for (const next of adjacent[start].filter(
      (e) => rooms[e.id].access === "public",
    )) {
      let previous = start,
        current = next.id,
        run = 1;
      const visited = new Set([start]);
      while (!visited.has(current)) {
        visited.add(current);
        const outgoing = adjacent[current].filter(
          (e) => rooms[e.id].access === "public" && e.id !== previous,
        );
        if (outgoing.length !== 1 || rooms[current].purpose === "Hall") break;
        run++;
        previous = current;
        current = outgoing[0].id;
      }
      serialRun = Math.max(serialRun, run);
    }
  // Coarse conservative floor coverage: component boxes preserve L/Z/U recesses, edges include full width.
  const boxes = rooms.flatMap(
    (r) => r.components ?? [{ x: r.x, y: r.y, w: r.w, h: r.h }],
  );
  for (const e of edges)
    for (let i = 1; i < e.path.length; i++) {
      const a = e.path[i - 1],
        b = e.path[i];
      boxes.push({
        x: Math.min(a.x, b.x) - 1,
        y: Math.min(a.y, b.y) - 1,
        w: Math.abs(a.x - b.x) + 2,
        h: Math.abs(a.y - b.y) + 2,
      });
    }
  const size = 24,
    heights = Array(size).fill(0);
  let emptyArea = 0;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const x = left + (col * width) / size,
        y = top + (row * height) / size;
      const occupied = boxes.some(
        (b) =>
          b.x < x + width / size &&
          b.x + b.w > x &&
          b.y < y + height / size &&
          b.y + b.h > y,
      );
      heights[col] = occupied ? 0 : heights[col] + 1;
    }
    for (let col = 0; col < size; col++) {
      let h = Infinity;
      for (let end = col; end < size; end++) {
        h = Math.min(h, heights[end]);
        emptyArea = Math.max(emptyArea, h * (end - col + 1));
      }
    }
  }
  const largestEmptyFraction = emptyArea / (size * size);
  const score =
    Math.max(0, maxBranchTravel - 24) * 0.7 +
    Math.max(0, largestEmptyFraction - 0.18) * 100 +
    repetition * 18 +
    Math.max(0, serialRun - 4) * 3 +
    (1 - cycleCoverage) * 8;
  return {
    maxBranchTravel,
    largestEmptyFraction,
    repetition,
    serialRun,
    cycleCoverage,
    score,
  };
}
