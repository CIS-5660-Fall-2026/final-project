import test from "node:test";
import assert from "node:assert/strict";
import { generateDungeon } from "../src/generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { DEFAULT_PARAMETERS, DEFAULT_DRAWING } from "../src/types.ts";
import type { Dungeon } from "../src/types.ts";
import { exportJSON, importJSON } from "../src/export.ts";
import { makeProgram } from "../src/spatial-program.ts";
import { renderDungeon } from "../src/renderer.ts";
import { validateSpatialProgram } from "../src/program-validation.ts";
import { inRoom } from "../src/shapes.ts";
import { roomCells } from "../src/grid.ts";
import { readFileSync } from "node:fs";
import { layoutQuality } from "../src/layout-quality.ts";
import {
  quarterTurnCandidates,
  auditQuarterTurn,
} from "../src/quarter-turns.ts";
import { roomPorts } from "../src/room-modules.ts";
import { planReturns } from "../src/return-program.ts";
import { spatialQuality } from "../src/spatial-quality.ts";

const maps = new Map<string, Dungeon>();
const get = (seed: string) => {
  let d = maps.get(seed);
  if (!d) {
    d = generateDungeon({ ...DEFAULT_PARAMETERS, seed, rooms: 20, props: 0 });
    maps.set(seed, d);
  }
  return d;
};
const treeCode = (d: Dungeon, id = 0): string =>
  "(" +
  d.rooms
    .filter((r) => r.parent === id)
    .map((r) => treeCode(d, r.id))
    .sort()
    .join("") +
  ")";

test("function-6 no longer accepts the long side-branch regression", () => {
  const before = JSON.parse(
    readFileSync(
      new URL(
        "../docs/algorithm/before-cycle-planning/program-function-6.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as Dungeon;
  const d = get("function-6");
  assert.ok(
    d.program!.quality!.maxBranchTravel <=
      spatialQuality(before.rooms, before.connections, before.exitRoom)
        .maxBranchTravel,
  );
  assert.equal(d.planner!.chamberCount, 20);
  assert.ok((d.program!.evaluation.passages ?? 0) >= 4);
  assert.ok(d.connections.some((e) => e.returnIntent !== undefined));
  assert.deepEqual(validateDungeon(d).errors, []);
});

test("balanced feedback protects the original composition and bounds additional search", () => {
  for (const seed of ["154926808", "1125744847", "function-6", "2306"]) {
    const d = get(seed), repair = d.program!.branchRepair!;
    const actual = layoutQuality(d.rooms), reference = repair.compositionBefore!;
    assert.equal(repair.policy, "balanced-feedback-v1");
    assert.ok(actual.occupancy >= reference.occupancy * 0.9 - 1e-9);
    assert.ok(actual.aspectRatio <= Math.max(1.7, reference.aspectRatio) + 1e-9);
    assert.ok(actual.principalAspect <= Math.max(1.8, reference.principalAspect) + 1e-9);
    assert.equal(repair.compositionAfter!.occupancy, actual.occupancy);
    assert.ok(repair.attempted <= 3);
    assert.ok(repair.probes! <= repair.probeBudget! + 10);
    assert.ok(repair.after <= repair.before + 1e-6);
    assert.deepEqual(validateDungeon(d).errors, []);
  }
  const sparse = get("154926808");
  assert.ok((sparse.program!.branchRepair!.rejections!["density-loss"] ?? 0) > 0);
  // A quick failed attempt must not discard later useful plans while budget remains.
  assert.ok(get("1125744847").program!.quality!.maxBranchTravel <= 24);
});

test("spatial programs change topology, doorway relations and rectangular assemblies across three equal-size seeds", () => {
  const codes = new Set<string>(),
    roles = new Set<string>();
  for (const seed of ["1473", "5660", "2306"]) {
    const d = get(seed),
      v = validateDungeon(d);
    assert.deepEqual(v.errors, [], seed);
    assert.equal(d.planner!.chamberCount, 20);
    assert.equal(d.program!.evaluation.privateThroughRooms, 0);
    assert.ok(d.program!.evaluation.composites >= 4);
    assert.ok(d.rooms.filter((r) => r.regular).length <= 1);
    assert.ok(
      d.connections.every(
        (e) =>
          e.width === 2 &&
          e.quality.length <=
            (e.curves || e.type === "return"
              ? 12
              : e.type === "angled"
                ? 7
                : 5),
      ),
    );
    codes.add(treeCode(d));
    d.rooms.forEach((r) => roles.add(r.purpose!));
  }
  assert.equal(
    codes.size,
    3,
    "A rotation, mirror or room-shape shuffle must not count as a different topology",
  );
  for (const role of [
    "Terminal room",
    "Through room",
    "Turning room",
    "Offset room",
    "Junction",
    "Hall",
    "Corridor",
  ])
    assert.ok(roles.has(role), role);
  assert.deepEqual(
    generateDungeon({
      ...DEFAULT_PARAMETERS,
      seed: "1473",
      rooms: 20,
      props: 0,
    }),
    get("1473"),
  );
});

test("coverage repair never lengthens reviewed branches and connection toggles preserve the selected rooms", () => {
  let diagonals = 0;
  for (const seed of [
    "1473",
    "5660",
    "2306",
    "function-6",
    "1094090848",
    "431373316",
  ]) {
    const before = JSON.parse(
      readFileSync(
        new URL(
          `../docs/algorithm/before-connection-expansion/program-${seed}.json`,
          import.meta.url,
        ),
        "utf8",
      ),
    ) as Dungeon;
    const after = get(seed);
    // Re-planning may move rooms; connector toggles must still leave the selected spatial program unchanged.
    assert.ok(
      after.program!.quality!.maxBranchTravel <=
        before.program!.quality!.maxBranchTravel + 1e-6,
      seed,
    );
    const added = after.connections.filter((e) => e.routeFamily);
    diagonals += added.filter((e) => e.routeFamily === "diagonal").length;
    assert.ok(
      added.every(
        (e) =>
          e.kind === "loop" &&
          e.width === 2 &&
          e.quality.length <= 12 &&
          after.rooms[e.from].access === "public" &&
          after.rooms[e.to].access === "public",
      ),
    );
    assert.deepEqual(
      importJSON(exportJSON(after, DEFAULT_DRAWING)).dungeon,
      after,
    );
    assert.deepEqual(validateDungeon(after).errors, []);
  }
  assert.ok(diagonals >= 3);
  const d = get("function-6");
  const disabled = generateDungeon({ ...d.parameters, diagonals: false });
  assert.deepEqual(disabled.rooms, d.rooms);
  assert.ok(disabled.connections.every((e) => e.routeFamily !== "diagonal"));
  assert.deepEqual(validateDungeon(disabled).errors, []);
  const corrupt = structuredClone(d),
    e = corrupt.connections.find((e) => e.routeFamily === "diagonal")!;
  e.path[1].x += 0.5;
  assert.ok(
    validateSpatialProgram(corrupt).includes(
      "Diagonal route violates doorway leads, 45-degree direction or half-tile anchors",
    ),
  );
  const crossing = structuredClone(d),
    edge = crossing.connections.find((e) => e.routeFamily === "diagonal")!;
  crossing.connections.push({
    ...structuredClone(edge),
    id: crossing.connections.length,
  });
  assert.ok(
    validateSpatialProgram(crossing).includes(
      "Extended connection overlaps another passage",
    ),
  );
});

test("program geometry remains valid at small and medium room budgets with population enabled", () => {
  for (const rooms of [4, 8, 12, 20, 24]) {
    const d = generateDungeon({
      ...DEFAULT_PARAMETERS,
      seed: "program-check-0",
      rooms,
      props: 0.5,
      water: 0.2,
    });
    assert.deepEqual(validateDungeon(d).errors, [], String(rooms));
    assert.equal(d.planner!.chamberCount, rooms);
    assert.ok(
      d.props.every(
        (p) => !["bed", "bookshelf", "sarcophagus"].includes(p.kind),
      ),
    );
  }
});

test("semantic audit rejects dishonest role labels, module outlines and required adjacencies", () => {
  const source = get("1473");
  const footprint = structuredClone(source),
    part = footprint.rooms.find((r) => (r.components?.length ?? 0) > 1)!;
  part.components![0].w += 1;
  assert.ok(
    validateDungeon(footprint).errors.includes(
      "Rectangle assembly disagrees with room contour",
    ),
  );
  const role = structuredClone(source);
  role.rooms.find((r) => r.access === "public")!.access = "private";
  assert.ok(
    validateDungeon(role).errors.includes(
      "Terminal room became a through route",
    ),
  );
  const adjacency = structuredClone(source);
  adjacency.program!.required[0].to = 19;
  assert.ok(
    validateDungeon(adjacency).errors.includes(
      "Required adjacency not realized",
    ),
  );
  const polygon = structuredClone(get("5660"));
  polygon.rooms.find((r) => r.regular)!.regular!.radius += 0.4;
  assert.ok(
    validateDungeon(polygon).errors.includes(
      "Focal space is not a true circle or regular polygon",
    ),
  );
  assert.throws(
    () => importJSON(exportJSON(role, DEFAULT_DRAWING)),
    /Invalid|Terminal|Room/,
  );
});

test("circle preference produces a true focal circle and tile exports round-trip the full spatial program", () => {
  const d = generateDungeon({
    ...DEFAULT_PARAMETERS,
    seed: "5660",
    rooms: 20,
    shapes: "round",
    props: 0,
  });
  assert.deepEqual(validateDungeon(d).errors, []);
  assert.ok(d.rooms.some((r) => r.shape === "circle" && r.purpose === "Hall"));
  const source = get("2306"),
    text = exportJSON(source, DEFAULT_DRAWING),
    json = JSON.parse(text);
  assert.deepEqual(importJSON(text).dungeon, source);
  assert.ok(json.geometry.tiles.partial.length > 0);
  const drawing = {
    ...DEFAULT_DRAWING,
    showComponents: true,
    showProgram: true,
    showExits: false,
  };
  const svg = renderDungeon(source, drawing);
  assert.ok(svg.includes("data-component="));
  assert.ok(svg.includes("data-purpose-label="));
  assert.equal(
    (svg.match(/data-door=/g) ?? []).length,
    source.connections.filter((e) =>
      source.doors.some((q) => q.connection === e.id),
    ).length,
  );
  assert.equal(
    (svg.match(/data-return=/g) ?? []).length,
    source.connections.filter(
      (e) =>
        e.kind === "loop" && source.doors.some((q) => q.connection === e.id),
    ).length,
  );
});

test("traffic adds independent narrow passages while preserving the approved room-construction demands", () => {
  let turning = 0;
  for (const seed of ["1473", "5660", "2306"]) {
    const p = { ...DEFAULT_PARAMETERS, seed };
    const describe = (traffic: boolean) =>
      makeProgram(p, 0, traffic)
        .rooms.filter((r) => r.construction !== "passage")
        .map((r) =>
          JSON.stringify([r.purpose, r.area, r.construction, r.focal, r.parts]),
        )
        .sort();
    assert.deepEqual(describe(true), describe(false));
    const d = get(seed),
      passages = d.rooms.filter((r) => r.spatial?.circulation === "passage");
    assert.ok(passages.length >= 3);
    turning += passages.filter((r) => r.spatial?.passageTurn).length;
    assert.ok(d.program!.evaluation.corridorFraction >= 0.1);
    assert.ok(
      passages.every(
        (r) =>
          r.spaceType === "circulation" &&
          r.components!.every((c) => Math.min(c.w, c.h) === 2),
      ),
    );
    const broken = structuredClone(d),
      corridor = broken.rooms.find(
        (r) => r.spatial?.circulation === "passage",
      )!;
    corridor.components![0].w += 1;
    assert.ok(!validateDungeon(broken).valid);
  }
  assert.ok(
    turning > 0,
    "Turning passages remain available; a turn is not mandatory in every map",
  );
});

test("complex outlines serve their component routes instead of dressing up terminal rooms", () => {
  let specifiedWings = 0,
    routedComponents = 0;
  for (let i = 0; i < 40; i++) {
    const program = makeProgram({
      ...DEFAULT_PARAMETERS,
      seed: `function-${i}`,
    });
    const wings = program.rooms.filter((r) => r.construction === "wings");
    assert.ok(wings.length <= 1);
    for (const r of program.rooms) {
      if (r.access === "private")
        assert.ok(["rectangle", "annex"].includes(r.construction));
      if (r.construction === "wings") {
        specifiedWings++;
        const children = program.rooms.filter((q) => q.parent === r.id);
        assert.equal(children.length, 2);
        assert.ok(children.every((q) => q.access === "public"));
      }
    }
  }
  assert.ok(
    specifiedWings > 0,
    "Wing construction remains available when the graph justifies it",
  );
  for (const seed of ["1473", "5660", "2306", "function-6"]) {
    const d = get(seed);
    assert.ok(d.rooms.every((r) => r.shape !== "U" || r.access === "public"));
    for (const r of d.rooms.filter((r) => r.spatial?.portLayout)) {
      routedComponents++;
      const tree = d.doors.filter(
        (q) => q.room === r.id && d.connections[q.connection].kind === "tree",
      );
      const inside = (
        q: (typeof tree)[number],
        c: NonNullable<typeof r.components>[number],
      ) => {
        const x = q.x - q.normal.x * 0.5,
          y = q.y - q.normal.y * 0.5;
        return x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h;
      };
      const first = r.components![0],
        last = r.components!.at(-1)!;
      assert.ok(tree.some((q) => inside(q, first) && !inside(q, last)));
      if (r.spatial?.portLayout === "recessed-end") {
        assert.equal(tree.length, 1);
        const origin = {
          x: tree[0].x - tree[0].normal.x * 0.5,
          y: tree[0].y - tree[0].normal.y * 0.5,
        };
        assert.ok(
          roomCells(r).some((q) => {
            const target = { x: q.x + 0.5, y: q.y + 0.5 };
            return Array.from({ length: 19 }, (_, i) => (i + 1) / 20).some(
              (t) =>
                !inRoom(
                  {
                    x: origin.x + (target.x - origin.x) * t,
                    y: origin.y + (target.y - origin.y) * t,
                  },
                  r,
                ),
            );
          }),
          "An L destination must have a genuine screened recess from its entrance",
        );
        continue;
      }
      assert.ok(tree.some((q) => inside(q, last) && !inside(q, first)));
      if (r.shape === "U") {
        const arms = r.components!.slice(1),
          openings = arms.map((c) => tree.find((q) => inside(q, c))!);
        assert.ok(openings.every(Boolean));
        assert.equal(
          openings[0].normal.x * openings[1].normal.x +
            openings[0].normal.y * openings[1].normal.y,
          -1,
        );
        assert.equal(
          (openings[0].x + openings[1].x) / 2,
          (arms[0].x + arms[0].w / 2 + arms[1].x + arms[1].w / 2) / 2,
        );
        assert.equal(
          (openings[0].y + openings[1].y) / 2,
          (arms[0].y + arms[0].h / 2 + arms[1].y + arms[1].h / 2) / 2,
        );
      }
      const broken = structuredClone(d);
      const outgoing = broken.doors.find(
        (q) =>
          q.room === r.id &&
          broken.connections[q.connection].kind === "tree" &&
          broken.connections[q.connection].from === r.id,
      )!;
      const entry = tree.find((q) => d.connections[q.connection].to === r.id)!;
      outgoing.x = entry.x;
      outgoing.y = entry.y;
      outgoing.normal = { ...entry.normal };
      assert.ok(
        validateSpatialProgram(broken).includes(
          "Required route does not use the room's component interfaces",
        ),
      );
    }
    for (const r of d.rooms.filter((q) => q.regular)) {
      const branches = d.connections.filter(
        (e) => e.from === r.id || e.to === r.id,
      );
      assert.ok(
        branches.filter((e) => {
          const neighbor = d.rooms[e.from === r.id ? e.to : e.from];
          return (
            neighbor.access === "public" ||
            neighbor.spatial?.routeTags.includes("entrance")
          );
        }).length >= 2,
      );
    }
  }
  assert.ok(routedComponents >= 3);
  assert.equal(get("5660").rooms.filter((r) => r.shape === "U").length, 1);
});

test("composition audit rejects vertical and diagonal chains, while reported seeds regenerate with transverse spread", () => {
  const room = (x: number, y: number) => ({
    ...structuredClone(get("1473").rooms[0]),
    x,
    y,
    w: 6,
    h: 6,
    spaceType: "chamber" as const,
    rings: [
      [
        { x, y },
        { x: x + 6, y },
        { x: x + 6, y: y + 6 },
        { x, y: y + 6 },
      ],
    ],
  });
  const vertical = Array.from({ length: 10 }, (_, i) => room(0, i * 12));
  const diagonal = Array.from({ length: 10 }, (_, i) => room(i * 10, i * 10));
  assert.ok(!layoutQuality(vertical).accepted);
  assert.ok(layoutQuality(diagonal).aspectRatio < 1.01);
  assert.ok(
    layoutQuality(diagonal).issues.includes(
      "Rooms collapse into one dominant axis",
    ),
  );
  assert.ok(
    layoutQuality(
      Array.from({ length: 9 }, (_, i) =>
        room((i % 3) * 12, Math.floor(i / 3) * 12),
      ),
    ).accepted,
  );
  for (const seed of ["1094090848", "431373316", "42"]) {
    const d = get(seed);
    assert.deepEqual(validateDungeon(d).errors, [], seed);
    assert.ok(d.program!.composition!.accepted);
    assert.ok(d.program!.composition!.aspectRatio <= 2.8);
    assert.ok(d.program!.composition!.principalAspect <= 3.1);
  }
  const tampered = structuredClone(get("1094090848"));
  tampered.program!.composition!.aspectRatio = 1;
  assert.ok(
    validateSpatialProgram(tampered).includes(
      "Layout composition report disagrees with geometry",
    ),
  );
});

test("quarter-circle routes are tangent, half-tile anchored and optional without moving rooms", () => {
  for (const mirror of [-1, 1])
    for (let turn = 0; turn < 4; turn++) {
      const rotate = (x: number, y: number) => {
        for (let i = 0; i < turn; i++) [x, y] = [-y, x];
        return { x, y };
      };
      const a = {
        point: rotate(0, 0),
        normal: rotate(1, 0),
        bay: "center" as const,
      };
      const b = {
        point: rotate(5, 5 * mirror),
        normal: rotate(0, -mirror),
        bay: "center" as const,
      };
      const routes = quarterTurnCandidates(a, b);
      assert.ok(routes.length > 0);
      for (const route of routes)
        assert.deepEqual(auditQuarterTurn(route.curves, route.path, 2, 12), []);
      const invalid = structuredClone(routes[0]);
      if (invalid.curves[1].kind === "arc") invalid.curves[1].radius += 0.25;
      assert.ok(
        auditQuarterTurn(invalid.curves, invalid.path, 2, 12).length > 0,
      );
      assert.equal(
        quarterTurnCandidates(a, { ...b, normal: a.normal }).length,
        0,
      );
    }
  const curved = get("5660");
  assert.ok(curved.connections.some((e) => e.curves));
  const straight = generateDungeon({ ...curved.parameters, curves: false });
  assert.deepEqual(straight.rooms, curved.rooms);
  assert.ok(straight.connections.every((e) => !e.curves));
  assert.deepEqual(validateDungeon(straight).errors, []);
  assert.deepEqual(
    importJSON(exportJSON(curved, DEFAULT_DRAWING)).dungeon,
    curved,
  );
});

test("hexagonal halls use true face centres and retain equal edges; mixed hall types remain eligible", () => {
  const d = get("5660"),
    r = d.rooms.find((r) => r.shape === "hexagon")!;
  assert.ok(r && r.purpose === "Hall");
  const ports = roomPorts(r),
    ring = r.rings![0];
  assert.equal(ports.length, 6);
  for (const [i, p] of ports.entries()) {
    assert.ok(
      Math.abs(p.point.x - (ring[i].x + ring[(i + 1) % 6].x) / 2) < 1e-6,
    );
    assert.ok(
      Math.abs(p.point.y - (ring[i].y + ring[(i + 1) % 6].y) / 2) < 1e-6,
    );
  }
  assert.ok(d.connections.some((e) => e.type === "angled"));
  const types = new Set<string>();
  for (let revision = 0; revision < 18; revision++)
    for (const spec of makeProgram(
      { ...DEFAULT_PARAMETERS, seed: "1473" },
      revision,
    ).rooms)
      if (spec.focal) types.add(spec.focal);
  assert.deepEqual([...types].sort(), ["circle", "hexagon", "octagon"]);
});

test("earlier saved maps retain their original geometry under the previous interface rules", () => {
  const source = readFileSync(
    new URL(
      "../docs/algorithm/before-room-function/program-5660.json",
      import.meta.url,
    ),
    "utf8",
  );
  const restored = importJSON(source).dungeon;
  assert.deepEqual(restored.rooms, JSON.parse(source).rooms);
  assert.equal(restored.program!.interfaceRules, undefined);
  assert.ok(
    restored.rooms.some((r) => r.shape === "U" && r.access === "private"),
  );
  assert.deepEqual(validateDungeon(restored).errors, []);
});

test("preplanned cycles survive physical validation and corrupted intent or scores are rejected", () => {
  for (const seed of ["1473", "5660", "2306", "1094090848", "431373316"]) {
    const d = get(seed),
      p = d.program!,
      planned = d.connections.filter((e) => e.returnIntent !== undefined);
    assert.deepEqual(
      p.returns,
      planReturns(
        makeProgram(d.parameters, p.revision).rooms,
        d.parameters,
        p.revision!,
        p.returns!.policy,
      ),
    );
    assert.equal(p.returns!.minimum, 1);
    assert.ok(planned.length >= 1);
    for (const e of planned) {
      const intent = p.returns!.alternatives.find(
        (i) => i.id === e.returnIntent,
      )!;
      assert.ok(
        intent.treePath.length >= 4 &&
          intent.treePath.every((id) => d.rooms[id].access === "public"),
      );
      assert.equal(e.kind, "loop");
    }
    const missing = structuredClone(d);
    missing.connections.forEach((e) => delete e.returnIntent);
    assert.ok(
      validateSpatialProgram(missing).includes(
        "Required planned return was not realized",
      ),
    );
    const score = structuredClone(d);
    score.program!.quality!.maxBranchTravel = 0;
    assert.ok(
      validateSpatialProgram(score).includes(
        "Spatial quality report disagrees with geometry and routes",
      ),
    );
    const region = structuredClone(d);
    region.program!.regions![0].members = [];
    assert.ok(
      validateSpatialProgram(region).includes(
        "Region organization disagrees with its spaces",
      ),
    );
    const bad = structuredClone(d),
      route = bad.connections.find((e) => e.type === "return");
    if (route) {
      route.quality.directDistance += 2;
      assert.ok(
        validateSpatialProgram(bad).includes(
          route.routeFamily
            ? "Incorrect extended connection travel metrics"
            : "Invalid planned return geometry",
        ),
      );
    }
  }
  const tree = generateDungeon({
    ...DEFAULT_PARAMETERS,
    seed: "5660",
    rooms: 12,
    loops: 0,
    props: 0,
  });
  assert.equal(tree.program!.returns!.target, 0);
  assert.ok(tree.connections.every((e) => e.kind === "tree"));
  assert.deepEqual(validateDungeon(tree).errors, []);
  const historical = readFileSync(
    new URL(
      "../docs/algorithm/before-cycle-planning/program-5660.json",
      import.meta.url,
    ),
    "utf8",
  );
  assert.deepEqual(
    importJSON(historical).dungeon.rooms,
    JSON.parse(historical).rooms,
  );
});
