import type { SpaceSpec } from "./spatial-program.ts";

/** Nominal travel demand before placement; final acceptance still measures the actual geometry. */
export function branchDemand(rooms: SpaceSpec[], objective: number, cyclePaths: number[][] = []) {
  const core = new Set(cyclePaths.flat());
  for (let at: number | null = objective; at !== null; at = rooms[at].parent) core.add(at);
  const span = (r: SpaceSpec) => r.construction === "passage"
    ? (r.spatial.passageLength ?? 8) + (r.spatial.passageTurn ? 2 : 0)
    : r.construction === "gallery" ? r.spatial.galleryLength ?? 12
    : Math.sqrt((r.area[0] + r.area[1]) / 2);
  const graph = rooms.map(() => [] as { id: number; weight: number }[]);
  for (const r of rooms) if (r.parent !== null) {
    const weight = (span(r) + span(rooms[r.parent])) / 2 + 0.5;
    graph[r.id].push({ id: r.parent, weight });
    graph[r.parent].push({ id: r.id, weight });
  }
  const distances = rooms.map(r => core.has(r.id) ? 0 : Infinity), visited = new Set<number>();
  while (visited.size < rooms.length) {
    let at = -1;
    for (const r of rooms) if (!visited.has(r.id) && (at < 0 || distances[r.id] < distances[at])) at = r.id;
    if (at < 0 || !Number.isFinite(distances[at])) break;
    visited.add(at);
    for (const edge of graph[at]) distances[edge.id] = Math.min(distances[edge.id], distances[at] + edge.weight);
  }
  const max = Math.max(0, ...distances), excess = distances.reduce((n, d) => n + Math.max(0, d - 24), 0);
  return { max, excess, score: max + excess * 0.15 };
}
