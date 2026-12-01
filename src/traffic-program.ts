import type { Parameters } from "./types.ts";
import type { SpaceSpec } from "./spatial-program.ts";
import { random, shuffle } from "./random.ts";

/** Insert real circulation between room groups without changing the room-construction grammar. */
export function addCirculation(specs: SpaceSpec[], p: Parameters): void {
  if (p.rooms < 6) return;
  const rng = random(p.seed + ":traffic"),
    original = [...specs];
  const publicEdges = original.filter(
    (r) =>
      r.parent !== null &&
      r.access === "public" &&
      original[r.parent].access === "public" &&
      r.construction !== "gallery" &&
      original[r.parent].construction !== "gallery",
  );
  const selected = shuffle(publicEdges, rng).slice(
    0,
    Math.max(1, Math.ceil(publicEdges.length * 0.65)),
  );
  for (const child of selected) {
    const parent = specs[child.parent!],
      turn = rng() < 0.4;
    const corridor: SpaceSpec = {
      id: specs.length,
      parent: parent.id,
      purpose: "Passage",
      access: "public",
      district: child.district,
      construction: "passage",
      area: [12, 72],
      parts: turn
        ? ["Approach passage", "Turning passage"]
        : ["Connecting passage"],
      spatial: {
        topology: "through",
        circulation: "passage",
        doorRelation: turn ? "orthogonal" : "opposed",
        minimumFaces: 2,
        passageTurn: turn,
        ...(child.spatial.organization
          ? {
              organization: child.spatial.organization,
              regionAxis: child.spatial.regionAxis,
              passageLength:
                child.spatial.organization === "hub" ||
                child.spatial.organization === "gallery"
                  ? 6
                  : 8,
            }
          : {}),
        routeTags: [
          ...child.spatial.routeTags.filter(
            (t) => t !== "goal" && t !== "entrance",
          ),
        ],
      },
    };
    specs.push(corridor);
    child.parent = corridor.id;
    // A spare fourth branch can move onto the passage: the original distributor keeps three faces.
    const parentChildren = specs.filter((r) => r.parent === parent.id);
    const leaf = parentChildren.find(
      (r) => r.access === "private" && !r.spatial.routeTags.includes("goal"),
    );
    if (
      leaf &&
      parentChildren.length + (parent.parent === null ? 0 : 1) >= 4 &&
      parent.construction !== "gallery"
    ) {
      leaf.parent = corridor.id;
      corridor.spatial.topology = "branch";
      corridor.spatial.minimumFaces = 3;
      parent.spatial.topology = "branch";
    }
  }
}
