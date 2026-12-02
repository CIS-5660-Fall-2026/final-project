import type { Dungeon, Parameters } from "./types.ts";
import { random, integer, shuffle } from "./random.ts";
import { addCirculation } from "./traffic-program.ts";
import { planReturns } from "./return-program.ts";
import { organizeRegions } from "./region-program.ts";
import type { Region } from "./region-program.ts";
export type SpaceSpec = NonNullable<Dungeon["program"]>["rooms"][number];
export interface SpatialProgram {
  rooms: SpaceSpec[];
  objective: number;
  required: NonNullable<Dungeon["program"]>["required"];
  returns: NonNullable<NonNullable<Dungeon["program"]>["returns"]>;
  revision: number;
  regions: Region[];
  regionalRelaxed?: boolean;
}

/** Architectural circulation roles, without fictional room contents or occupation labels. */
export function makeProgram(
  p: Parameters,
  revision = 0,
  withTraffic = true,
  withOrganization = true,
  returnPolicy?: "branch-coverage-v1",
): SpatialProgram {
  const rng = random(p.seed + ":spatial-roles-v4:" + revision);
  // A seed defines the brief; retrying a spatial embedding must not erase its depth/branching preference.
  const brief = random(p.seed + ":spatial-brief"),
    depthBias = brief(),
    publicShare = 0.36 + brief() * 0.19 + (revision >= 36 ? 0.08 : 0);
  const publicCount = Math.max(
    2,
    Math.min(p.rooms - 2, Math.round(p.rooms * publicShare)),
  );
  const nodes: { parent: number | null; depth: number; goal?: boolean }[] = [
    { parent: null, depth: 0 },
    { parent: 0, depth: 1 },
  ];
  for (let i = 2; i <= publicCount; i++) {
    const parents = nodes
      .map((n, id) => ({
        id,
        depth: n.depth,
        children: nodes.filter((q) => q.parent === id).length,
      }))
      .filter((n) => n.id > 0 && n.children < 2);
    const wanted =
      1 +
      Math.round(depthBias * Math.max(...parents.map((n) => n.depth))) +
      integer(rng, -1, 1);
    parents.sort(
      (a, b) => Math.abs(a.depth - wanted) - Math.abs(b.depth - wanted),
    );
    const parent =
      revision >= 8
        ? [...parents].sort(
            (a, b) => a.depth - b.depth || a.children - b.children,
          )[integer(rng, 0, Math.min(1, parents.length - 1))]
        : parents[integer(rng, 0, Math.min(1, parents.length - 1))];
    nodes.push({ parent: parent.id, depth: parent.depth + 1 });
  }
  // Every circulation node must serve onward traffic or a destination, never be a mislabeled dead end.
  for (let id = 1; id <= publicCount && nodes.length < p.rooms; id++)
    if (!nodes.some((n) => n.parent === id))
      nodes.push({ parent: id, depth: nodes[id].depth + 1 });
  const publicIds = shuffle(
    Array.from({ length: publicCount }, (_, i) => i + 1),
    rng,
  );
  let cursor = 0;
  while (nodes.length < p.rooms) {
    const available = publicIds.filter(
      (id) => nodes.filter((n) => n.parent === id).length < 3,
    );
    const parent = available[cursor++ % available.length];
    nodes.push({ parent, depth: nodes[parent].depth + 1 });
  }
  const terminalIds = nodes
    .map((n, id) => ({ id, depth: n.depth }))
    .filter((n) => n.id > publicCount)
    .sort((a, b) => b.depth - a.depth);
  const goalId = terminalIds[0].id;
  nodes[goalId].goal = true;
  const subtree = (id: number): number =>
    1 +
    nodes.reduce((sum, n, i) => sum + (n.parent === id ? subtree(i) : 0), 0);
  const branchIds = nodes
    .map((n, id) => ({
      id,
      children: nodes
        .map((q, i) => ({ q, i }))
        .filter((v) => v.q.parent === id),
    }))
    .filter((n) => n.id > 0 && n.id <= publicCount && n.children.length >= 2);
  // The main hall is the busiest distributor, measured by traffic between the branches it serves.
  const traffic = (id: number) => {
    const groups = nodes
      .map((q, i) => (q.parent === id ? subtree(i) : 0))
      .filter(Boolean);
    groups.push(nodes.length - subtree(id));
    return groups.reduce(
      (sum, a, i) => sum + groups.slice(i + 1).reduce((s, b) => s + a * b, 0),
      0,
    );
  };
  branchIds.sort((a, b) => traffic(b.id) - traffic(a.id));
  const hallId = branchIds.find((n) =>
    n.children.some((v) => v.i <= publicCount),
  )?.id;
  const specs: SpaceSpec[] = nodes.map((node, id) => {
    const children = nodes
        .map((n, i) => ({ n, i }))
        .filter((v) => v.n.parent === id),
      degree = children.length + (node.parent === null ? 0 : 1);
    const terminal = id === 0 || id > publicCount,
      leaves = children.filter((v) => v.i > publicCount).length;
    let purpose = "Connecting room",
      construction: SpaceSpec["construction"] = "annex",
      area: [number, number] = [48, 130],
      parts = ["Main bay", "Turning bay"];
    if (terminal) {
      purpose = "Terminal room";
      const areaDemand =
          id === 0 ? 40 : node.goal ? 95 : 32 + integer(rng, 0, 50),
        capacity = areaDemand <= 50 ? 0 : areaDemand <= 75 ? 1 : 2;
      construction = capacity === 1 ? "annex" : "rectangle";
      area = capacity === 0 ? [30, 64] : capacity === 1 ? [48, 115] : [75, 115];
      parts =
        capacity === 0
          ? ["Single bay"]
          : capacity === 1
            ? ["Main bay", "Side bay"]
            : ["Large destination bay"];
    } else if (id === hallId) {
      purpose = "Hall";
      construction = "rectangle";
      area = [75, 150];
      parts = ["Open distribution space"];
      // A regular focal chamber requires genuinely multidirectional public traffic, not a dead-end shape lottery.
      if (
        degree >= 3 &&
        children.some((v) => v.i <= publicCount) &&
        p.shapes !== "rectangular"
      )
        construction = "regular";
    } else if (leaves >= 2) {
      purpose = "Corridor";
      construction = "gallery";
      area = [40, 128];
      parts = ["Shared circulation"];
    } else if (degree >= 3) {
      purpose = "Junction";
      construction = "rectangle";
      area = [42, 85];
      parts = ["Compact distribution space"];
    } else {
      const flow = integer(rng, 0, 2);
      if (flow === 0) {
        purpose = "Through room";
        construction = "rectangle";
        area = [40, 85];
        parts = ["Through bay"];
      }
      if (flow === 1) {
        construction = "sequence";
        area = [65, 140];
        parts = ["First bay", "Offset link", "Second bay"];
      }
    }
    const branch = (n: number): number =>
      nodes[n].parent === null || nodes[n].parent === 1
        ? n
        : branch(nodes[n].parent!);
    const mainPath = new Set<number>();
    for (let at: number | null = goalId; at !== null; at = nodes[at].parent)
      mainPath.add(at);
    const topology = terminal
      ? "terminal"
      : degree === 2
        ? "through"
        : degree === 3
          ? "branch"
          : "hub";
    const relation = terminal
      ? "any"
      : construction === "gallery"
        ? "opposed"
        : purpose === "Hall" || purpose === "Junction"
          ? "distributed"
          : construction === "annex"
            ? "orthogonal"
            : "opposed";
    if (purpose === "Connecting room")
      purpose = relation === "orthogonal" ? "Turning room" : "Offset room";
    return {
      id,
      purpose,
      access: terminal ? "private" : "public",
      district: id === 0 ? "Entry" : `Branch ${branch(id)}`,
      parent: node.parent,
      construction,
      focal:
        construction === "regular"
          ? p.shapes === "round"
            ? "circle"
            : p.shapes === "polygonal"
              ? "octagon"
              : (["circle", "hexagon", "octagon"] as const)[
                  (Math.floor(random(p.seed + ":focal-shape")() * 3) +
                    Math.floor(revision / 6)) %
                    3
                ]
          : undefined,
      area,
      parts,
      spatial: {
        topology,
        circulation: construction === "gallery" ? "gallery" : "room",
        doorRelation: relation,
        minimumFaces: terminal
          ? 1
          : purpose === "Hall" || purpose === "Junction"
            ? 3
            : 2,
        portLayout:
          construction === "annex"
            ? terminal
              ? "recessed-end"
              : "turning-bays"
            : !terminal && construction === "sequence"
              ? "offset-bays"
              : undefined,
        routeTags: [
          mainPath.has(id) ? "main-route" : "branch",
          ...(id === 0 ? ["entrance"] : node.goal ? ["goal"] : []),
        ],
      },
    };
  });
  // A winged distributor is justified by two comparable onward branches, not by terminal area.
  // One such local composition is enough for this map scale; many maps have no eligible node.
  const wingCandidates = branchIds
    .filter((n) => {
      const children = n.children.map((v) => v.i);
      if (
        specs[n.id].purpose !== "Junction" ||
        children.length !== 2 ||
        children.some((id) => id > publicCount)
      )
        return false;
      const sizes = children.map(subtree);
      return (
        Math.min(...sizes) >= 2 && Math.max(...sizes) / Math.min(...sizes) <= 2
      );
    })
    .sort((a, b) => {
      const imbalance = (n: typeof a) =>
        Math.abs(subtree(n.children[0].i) - subtree(n.children[1].i));
      return imbalance(a) - imbalance(b) || traffic(b.id) - traffic(a.id);
    });
  if (p.rooms >= 12 && wingCandidates.length) {
    const spec = specs[wingCandidates[0].id];
    spec.construction = "wings";
    spec.area = [80, 135];
    spec.parts = [
      "Distribution crossbar",
      "Left onward wing",
      "Right onward wing",
    ];
    spec.spatial.portLayout = "paired-wings";
  }
  for (const spec of specs)
    if (spec.construction === "gallery") {
      const frontages = specs.filter(
        (q) => q.parent === spec.id && q.access === "private",
      );
      const widths = frontages
          .map((q) =>
            q.construction === "wings"
              ? 10
              : q.construction === "annex"
                ? 9
                : 7,
          )
          .sort((a, b) => b - a),
        sides = [0, 0];
      for (const width of widths) {
        const side = sides[0] <= sides[1] ? 0 : 1;
        sides[side] += width + 1;
      }
      spec.spatial.frontageCount = frontages.length;
      spec.spatial.galleryLength = Math.max(
        12,
        Math.ceil((Math.max(...sides) + 2) / 2) * 2,
      );
    }
  const regions = withOrganization ? organizeRegions(specs, p.seed) : [];
  if (withTraffic) addCirculation(specs, p);
  // Reserve the public circulation first; terminal modules fill its remaining frontages afterwards.
  const ordered: SpaceSpec[] = [],
    queue = [specs[0]];
  for (let i = 0; i < queue.length; i++) {
    const r = queue[i];
    ordered.push(r);
    queue.push(
      ...specs
        .filter((q) => q.parent === r.id)
        .sort(
          (a, b) =>
            (a.access === "private" ? 0 : 1) - (b.access === "private" ? 0 : 1),
        ),
    );
  }
  ordered.sort(
    (a, b) =>
      (a.id === 0 ? -1 : a.access === "public" ? 0 : 1) -
      (b.id === 0 ? -1 : b.access === "public" ? 0 : 1),
  );
  const ids = new Map(ordered.map((r, i) => [r.id, i])),
    rooms = ordered.map((r, i) => ({
      ...r,
      id: i,
      parent: r.parent === null ? null : ids.get(r.parent)!,
    }));
  return {
    rooms,
    revision,
    regions: regions.map((r) => ({
      ...r,
      anchor: ids.get(r.anchor)!,
      members: rooms.filter((q) => q.district === r.id).map((q) => q.id),
    })),
    returns: planReturns(rooms, p, revision, returnPolicy),
    objective: ids.get(goalId)!,
    required: rooms
      .filter((r) => r.parent !== null)
      .map((r) => ({
        from: r.parent!,
        to: r.id,
        reason:
          r.access === "private"
            ? "Single-access destination"
            : "Through connection between circulation spaces",
      })),
  };
}
