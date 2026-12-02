import type { Dungeon, Parameters } from "./types.ts";
import type { SpaceSpec } from "./spatial-program.ts";
import { random } from "./random.ts";
import { branchDemand } from "./branch-planning.ts";

export type ReturnProgram = NonNullable<
  NonNullable<Dungeon["program"]>["returns"]
>;

/** Choose candidate cycle closures on the abstract public graph, before any coordinates exist. */
export function planReturns(
  rooms: SpaceSpec[],
  p: Parameters,
  revision: number,
  policy?: "branch-coverage-v1",
): ReturnProgram {
  const publicRooms = rooms.filter((r) => r.access === "public");
  const target =
    p.loops <= 0
      ? 0
      : Math.max(1, Math.round(p.loops * Math.max(1, publicRooms.length / 3)));
  if (!target) return { ...(policy ? { policy } : {}), minimum: 0, target: 0, alternatives: [] };
  const rng = random(p.seed + ":return-program:" + revision),
    choices: { from: number; to: number; treePath: number[]; score: number }[] =
      [];
  const objective = rooms.find(r => r.spatial.routeTags.includes("goal"))!.id;
  const ancestry = (id: number) => {
    const result: number[] = [];
    for (let at: number | null = id; at !== null; at = rooms[at].parent)
      result.push(at);
    return result;
  };
  for (let i = 0; i < publicRooms.length; i++)
    for (let j = 0; j < i; j++) {
      const a = publicRooms[j],
        b = publicRooms[i],
        aa = ancestry(a.id),
        bb = ancestry(b.id),
        lca = aa.find((id) => bb.includes(id))!;
      const path = [
        ...aa.slice(0, aa.indexOf(lca) + 1),
        ...bb.slice(0, bb.indexOf(lca)).reverse(),
      ];
      if (
        path.length < 4 ||
        path.length > 8 ||
        path.some((id) => rooms[id].access !== "public")
      )
        continue;
      // Return to a different branch, or bypass a substantial portion of the main route.
      const crossBranch = a.district !== b.district;
      choices.push({
        from: a.id,
        to: b.id,
        treePath: path,
        score:
          (policy ? branchDemand(rooms, objective, [path]).score * 2 : 0) +
          Math.abs(path.length - 5) * 1.5 - (crossBranch ? 1 : 0) + rng() * 2,
      });
    }
  choices.sort((a, b) => a.score - b.score);
  const use = new Map<number, number>();
  const preferred = choices
    .filter((c) => {
      if ((use.get(c.from) ?? 0) >= 3 || (use.get(c.to) ?? 0) >= 3)
        return false;
      use.set(c.from, (use.get(c.from) ?? 0) + 1);
      use.set(c.to, (use.get(c.to) ?? 0) + 1);
      return true;
    })
    .slice(0, 10);
  // Start with distributed short closures; harder revisions may explore additional public pairs.
  const alternatives = [
    ...preferred,
    ...choices.filter((c) => !preferred.includes(c)),
  ]
    .slice(0, 24)
    .map(({ from, to, treePath }, id) => ({ id, from, to, treePath }));
  return { ...(policy ? { policy } : {}), minimum: alternatives.length ? 1 : 0, target, alternatives };
}
