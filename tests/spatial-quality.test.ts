import test from "node:test";
import assert from "node:assert/strict";
import { returnRoutes } from "../src/return-routing.ts";
import { spatialQuality } from "../src/spatial-quality.ts";
import { makeProgram } from "../src/spatial-program.ts";
import { roomVariants } from "../src/room-modules.ts";
import { DEFAULT_PARAMETERS } from "../src/types.ts";
import type { Room, Point } from "../src/types.ts";
import { branchDemand } from "../src/branch-planning.ts";
import { planReturns } from "../src/return-program.ts";
import type { SpaceSpec } from "../src/spatial-program.ts";

test("return planning covers the distal branch instead of spending its only loop near the fork", () => {
  // Main route 0-1-2-3-4; side excursion 1-5-6-7-8. A closure to 5 leaves most of the excursion outside the cycle.
  const parents = [null, 0, 1, 2, 3, 1, 5, 6, 7];
  const rooms: SpaceSpec[] = parents.map((parent, id) => ({
    id, parent, purpose: "Through room", access: [0, 4, 8].includes(id) ? "private" : "public",
    district: id < 5 ? "main" : "side", construction: "rectangle", area: [64, 64], parts: ["bay"],
    spatial: { topology: "through", circulation: "room", doorRelation: "opposed", minimumFaces: 2, routeTags: id === 4 ? ["goal"] : [] },
  }));
  const near = branchDemand(rooms, 4, [[3, 2, 1, 5]]), distal = branchDemand(rooms, 4, [[3, 2, 1, 5, 6, 7]]);
  assert.ok(near.max > 24);
  assert.equal(distal.max, 8.5);
  for (const seed of ["coverage-a", "coverage-b", "coverage-c"]) {
    const plan = planReturns(rooms, { ...DEFAULT_PARAMETERS, seed }, 0, "branch-coverage-v1");
    assert.ok(plan.alternatives[0].treePath.includes(7));
    assert.ok(plan.alternatives.every(i => i.treePath.every(id => rooms[id].access === "public")));
  }
  assert.equal(planReturns(rooms, { ...DEFAULT_PARAMETERS, loops: 0 }, 0).target, 0);
});

test("planned straight, L and Z passages use real wall normals and stay within travel budgets", () => {
  for (let turn = 0; turn < 4; turn++)
    for (const mirror of [-1, 1]) {
      const rotate = (x: number, y: number) => {
        y *= mirror;
        for (let i = 0; i < turn; i++) [x, y] = [-y, x];
        return { x, y };
      };
      const a = {
        point: rotate(0, 0),
        normal: rotate(1, 0),
        bay: "center" as const,
      };
      for (const [point, normal, bends] of [
        [rotate(8, 0), rotate(-1, 0), 0],
        [rotate(5, 5), rotate(0, -1), 1],
        [rotate(6, 3), rotate(-1, 0), 2],
      ] as [Point, Point, number][]) {
        const routes = returnRoutes(a, { point, normal, bay: "center" }, 12);
        assert.ok(routes.length > 0);
        for (const r of routes) {
          assert.equal(r.quality.bends, bends);
          assert.ok(r.quality.length <= 12 && r.quality.detourRatio <= 1.45);
          assert.deepEqual(r.path[0], {
            x: a.point.x - a.normal.x,
            y: a.point.y - a.normal.y,
          });
          assert.deepEqual(r.path.at(-1), {
            x: point.x - normal.x,
            y: point.y - normal.y,
          });
        }
      }
      assert.equal(
        returnRoutes(
          a,
          { point: rotate(20, 0), normal: rotate(-1, 0), bay: "center" },
          12,
        ).length,
        0,
      );
      assert.equal(
        returnRoutes(
          a,
          { point: rotate(6, 6), normal: rotate(-1, 0), bay: "center" },
          11,
        ).length,
        0,
      );
    }
});

test("quality measures distinguish long dead branches, real cycles, repetition and wasted extent", () => {
  const room = (
    id: number,
    x: number,
    y: number,
    parent: number | null,
  ): Room =>
    ({
      id,
      x,
      y,
      w: 6,
      h: 6,
      shape: "rectangle",
      parent,
      heading: 0,
      anchor: { x: x + 3, y: y + 3 },
      access: "public",
      purpose: "Through room",
      spaceType: "chamber",
      rings: [
        [
          { x, y },
          { x: x + 6, y },
          { x: x + 6, y: y + 6 },
          { x, y: y + 6 },
        ],
      ],
      spatial: {
        topology: "through",
        circulation: "room",
        doorRelation: "opposed",
        minimumFaces: 2,
        routeTags: [],
      },
    }) as Room;
  const rooms = [
    room(0, 0, 0, null),
    room(1, 12, 0, 0),
    room(2, 24, 0, 1),
    room(3, 12, 12, 1),
    room(4, 12, 24, 3),
    room(5, 0, 24, 4),
  ];
  const edges = rooms
    .slice(1)
    .map((r) => ({
      from: r.parent!,
      to: r.id,
      kind: "tree" as const,
      path: [rooms[r.parent!].anchor!, r.anchor!],
    }));
  const tree = spatialQuality(rooms, edges, 2),
    loop = spatialQuality(
      rooms,
      [
        ...edges,
        {
          from: 5,
          to: 0,
          kind: "loop",
          path: [rooms[5].anchor!, rooms[0].anchor!],
        },
      ],
      2,
    );
  assert.ok(tree.maxBranchTravel > 30);
  assert.equal(tree.cycleCoverage, 0);
  assert.ok(
    loop.maxBranchTravel < tree.maxBranchTravel &&
      loop.cycleCoverage > 0.5 &&
      loop.score < tree.score,
  );
  assert.ok(tree.repetition > 0.9);
  const privateRooms = structuredClone(rooms);
  privateRooms.forEach((r) => (r.access = "private"));
  assert.equal(
    spatialQuality(privateRooms, edges, 2).repetition,
    0,
    "ordinary rectangular destinations are not punished",
  );
  const spread = [room(0, 0, 0, null), room(1, 72, 0, 0), room(2, 0, 72, 0)];
  const packed = Array.from({ length: 9 }, (_, i) =>
    room(i, (i % 3) * 7, Math.floor(i / 3) * 7, i ? 0 : null),
  );
  assert.ok(
    spatialQuality(spread, [], 0).largestEmptyFraction >
      spatialQuality(packed, [], 0).largestEmptyFraction + 0.2,
  );
});

test("regional planning changes passage geometry while preserving the approved chamber construction brief", () => {
  let shortened = 0;
  const modes = new Set<string>();
  for (const seed of ["1473", "5660", "2306", "function-6"])
    for (let revision = 0; revision < 3; revision++) {
      const p = { ...DEFAULT_PARAMETERS, seed },
        regional = makeProgram(p, revision, true, true),
        neutral = makeProgram(p, revision, true, false);
      const brief = (program: typeof regional) =>
        program.rooms
          .filter((r) => r.construction !== "passage")
          .map((r) => [r.purpose, r.construction, r.area, r.parts]);
      assert.deepEqual(brief(regional), brief(neutral));
      regional.regions.forEach((r) => modes.add(r.mode));
      for (const r of regional.rooms.filter(
        (r) => r.spatial.passageLength === 6,
      )) {
        const n = neutral.rooms[r.id];
        assert.equal(n.spatial.passageLength, undefined);
        const shortest = (spec: typeof r) =>
          Math.min(
            ...roomVariants(spec, seed).map((r) =>
              r.components!.reduce((n, c) => n + Math.max(c.w, c.h), 0),
            ),
          );
        assert.ok(shortest(r) < shortest(n));
        shortened++;
      }
    }
  assert.ok(shortened > 0);
  assert.ok(modes.has("hub") && modes.has("gallery"));
});
