// Extracts the geometry the pitch deck draws from the saved generator outputs
// (../map-<seed>.json). Run from the repository root:
//   node docs/final-submission/pitch/build-data.mjs
// Writes data/maps.js as a plain script so index.html also works from file://.
import { readFileSync, writeFileSync } from "node:fs";
import clipping from "polygon-clipping";

const seeds = ["1473", "5660", "2306"];
const here = new URL(".", import.meta.url);
const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => (Array.isArray(p) ? [r3(p[0]), r3(p[1])] : [r3(p.x), r3(p.y)]);

const out = {};
for (const seed of seeds) {
  const j = JSON.parse(readFileSync(new URL(`../map-${seed}.json`, here), "utf8"));
  const byId = new Map(j.rooms.map((r) => [r.id, r]));
  const depth = (id) => {
    let d = 0;
    for (let r = byId.get(id); r && r.parent != null; r = byId.get(r.parent)) d++;
    return d;
  };

  const floor = j.geometry.floorContours.flatMap((poly) => poly.map((ring) => ring.map(pt)));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of floor)
    for (const [x, y] of ring) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }

  const hall = j.rooms.find((r) => r.role === "Hall");
  out[seed] = {
    seed,
    engine: j.planner.algorithm,
    settings: {
      rooms: j.parameters.rooms,
      compactness: j.parameters.compactness,
      loops: j.parameters.loops,
      curves: j.parameters.curves,
      diagonals: j.parameters.diagonals,
    },
    bounds: { minX, minY, maxX, maxY },
    gridOrigin: j.geometry.tiles.origin,
    floor,
    rooms: j.rooms.map((r) => ({
      id: r.id,
      label: r.label,
      role: r.role,
      shape: r.shape,
      parent: r.parent,
      depth: depth(r.id),
      district: r.district,
      topology: r.spatial?.topology ?? null,
      circulation: r.spatial?.circulation ?? null,
      anchor: pt(r.anchor),
      rings: r.rings.map((ring) => ring.map(pt)),
      parts: (r.components ?? []).map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h, use: c.use })),
    })),
    connections: j.connections.map((c) => ({
      id: c.id, from: c.from, to: c.to, type: c.type, kind: c.kind, width: c.width,
      planned: c.returnIntent !== undefined,
      path: c.path.map(pt),
    })),
    doors: j.doors.map((d) => ({ room: d.room, connection: d.connection, at: pt(d), normal: pt(d.normal), inside: pt(d.inside) })),
    // The room plan before any shapes: who hangs from whom, and each space's job.
    plan: j.program.rooms.map((r) => ({
      id: r.id, parent: r.parent, access: r.access, purpose: r.purpose, construction: r.construction,
      area: r.area, goal: r.spatial.routeTags.includes("goal"),
    })),
    returns: j.program.returns.alternatives.map((a) => ({ from: a.from, to: a.to, path: a.treePath })),
    entrance: pt(j.entrance),
    exit: pt(j.exit),
    exitRoom: j.exitRoom,
    route: j.route.map(pt),
    // Whole-floor check stored with the output: longest walk from the main route / loops to a room.
    farthest: j.program.quality.maxBranchTravel,
    repair: { tried: j.program.branchRepair.attempted, kept: !j.program.branchRepair.accepted },
    stats: {
      spaces: j.planner.requestedRooms,
      passages: j.rooms.filter((r) => r.spaceType === "circulation").length,
      loops: j.connections.filter((c) => c.kind === "loop").length,
      hall: hall?.shape ?? null,
      arcs: j.planner.arcCount,
      diagonals: j.planner.diagonalCount,
    },
  };
}

// The first version (Milestone 1, v0.1.0, same seed 1473): rectangular rooms grown as a tree,
// joined by one-cell corridors. Its floor cells are merged into the same contour format.
const first = JSON.parse(readFileSync(new URL("../../milestone1/sable-archive.json", here), "utf8"));
const cellSquares = first.floor.map(({ x, y }) => [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]]);
const merged = clipping.union(...cellSquares);
const firstFloor = merged.flatMap((poly) => poly.map((ring) => ring.slice(0, -1).map(pt)));
let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
for (const ring of firstFloor) for (const [x, y] of ring) { fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x); fy0 = Math.min(fy0, y); fy1 = Math.max(fy1, y); }
const firstDepth = (id) => { let d = 0; for (let r = first.rooms[id]; r && r.parent != null; r = first.rooms[r.parent]) d++; return d; };
const firstMap = {
  seed: first.parameters.seed,
  version: first.version,
  bounds: { minX: fx0, minY: fy0, maxX: fx1, maxY: fy1 },
  floor: firstFloor,
  rooms: first.rooms.map((r) => ({
    id: r.id, role: "", shape: "rectangle", parent: r.parent, depth: firstDepth(r.id), parts: [],
    anchor: [r.x + r.w / 2, r.y + r.h / 2],
    rings: [[[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]],
  })),
  connections: [],
  entrance: [first.entrance.x + 0.5, first.entrance.y + 0.5],
  exit: [first.exit.x + 0.5, first.exit.y + 0.5],
  route: first.route.map((p) => [p.x + 0.5, p.y + 0.5]),
};

const banner = "// Generated by build-data.mjs from ../map-<seed>.json and ../../milestone1/sable-archive.json (actual generator output). Do not edit by hand.\n";
writeFileSync(
  new URL("./data/maps.js", here),
  `${banner}window.PITCH_MAPS = ${JSON.stringify(out)};\nwindow.PITCH_FIRST = ${JSON.stringify(firstMap)};\n`,
);
console.log(`Wrote data/maps.js for seeds ${seeds.join(", ")} + first version (${firstFloor.length} floor rings)`);
