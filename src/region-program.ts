import type { Dungeon } from "./types.ts";
import type { SpaceSpec } from "./spatial-program.ts";
import { random } from "./random.ts";
export type Region = NonNullable<
  NonNullable<Dungeon["program"]>["regions"]
>[number];

/** Local organization follows frontage and branching demands, independently of room shape names. */
export function organizeRegions(rooms: SpaceSpec[], seed: string): Region[] {
  return [
    ...new Set(rooms.filter((r) => r.id > 0).map((r) => r.district)),
  ].flatMap((id) => {
    const members = rooms.filter((r) => r.district === id),
      publicRooms = members.filter((r) => r.access === "public");
    if (!publicRooms.length) return [];
    const hall = publicRooms.find((r) => r.purpose === "Hall"),
      gallery = publicRooms.find((r) => r.construction === "gallery");
    const degree = (r: SpaceSpec) =>
      rooms.filter((c) => c.parent === r.id).length + Number(r.parent !== null);
    const anchor =
      hall ??
      gallery ??
      [...publicRooms].sort((a, b) => degree(b) - degree(a))[0];
    const mode: Region["mode"] = hall
      ? "hub"
      : gallery
        ? "gallery"
        : publicRooms.every((r) => degree(r) <= 2)
          ? "sequence"
          : "branching";
    const axis = random(seed + ":region-axis:" + id)() < 0.5 ? "x" : "y";
    for (const r of members) {
      r.spatial.organization = mode;
      r.spatial.regionAxis = axis;
    }
    return [
      { id, mode, axis, anchor: anchor.id, members: members.map((r) => r.id) },
    ];
  });
}
