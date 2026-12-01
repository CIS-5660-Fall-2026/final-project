import test from "node:test";
import assert from "node:assert/strict";
import { generateDungeon } from "../src/generator.ts";
import { validateDungeon } from "../src/validation.ts";
import {
  DEFAULT_PARAMETERS as APP_DEFAULT_PARAMETERS,
  DEFAULT_DRAWING,
} from "../src/types.ts";
import {
  curveOutline,
  curvePoint,
  curveTangent,
  filletPath,
  length,
} from "../src/curves.ts";
import { exportJSON, importJSON } from "../src/export.ts";
import { renderDungeon } from "../src/renderer.ts";
import { exportTiles, sampleFloor } from "../src/tiles.ts";
import { rectPolygon } from "../src/geometry.ts";
import clipping from "polygon-clipping";

const DEFAULT_PARAMETERS = {
  ...APP_DEFAULT_PARAMETERS,
  layout: "mixed" as const,
};

export const PLANNED_CASES = (["mixed", "gallery", "arcade"] as const).flatMap(
  (layout) =>
    Array.from({ length: 36 }, (_, i) => ({
      ...DEFAULT_PARAMETERS,
      layout,
      seed: "planned-" + i,
      rooms: [4, 8, 12, 20, 32, 48][i % 6],
      shapes: (["mixed", "rectangular", "round", "polygonal"] as const)[i % 4],
      props: (i % 3) / 2,
      water: (i % 3) / 3,
      loops: (i % 4) / 3,
      curves: i % 5 !== 0,
      diagonals: i % 3 !== 0,
    })),
);

test("108 circulation plans preserve continuous/raster connectivity, clear portals and requested chamber budgets", () => {
  const fingerprints = new Set<string>();
  for (const p of PLANNED_CASES) {
    const d = generateDungeon(p),
      v = validateDungeon(d);
    assert.deepEqual(v.errors, [], JSON.stringify(p));
    assert.equal(d.planner!.chamberCount, p.rooms, JSON.stringify(p));
    assert.deepEqual(generateDungeon(p), d);
    if (!p.curves) assert.equal(d.planner!.arcCount, 0);
    if (p.loops === 0) assert.equal(v.loops, 0);
    assert.ok(
      d.connections
        .filter((e) => e.type === "portal")
        .every((e) => e.quality.length < 8),
    );
    fingerprints.add(JSON.stringify(d.rooms.map((r) => r.rings)));
  }
  assert.ok(
    fingerprints.size >= 36,
    "Different seeds must produce different room and corridor geometry",
  );
});

test("shared galleries attach several chamber doors on both sides, and arc/oblique rules are real geometry", () => {
  const d = generateDungeon(DEFAULT_PARAMETERS),
    spine = d.rooms.find((r) => r.motif === "double-loaded gallery")!;
  const doors = d.doors.filter((door) => {
    const e = d.connections[door.connection];
    return e.from === spine.id || e.to === spine.id;
  });
  assert.ok(doors.length >= 6);
  assert.ok(doors.filter((q) => q.normal.y > 0.9).length >= 2);
  assert.ok(doors.filter((q) => q.normal.y < -0.9).length >= 2);
  assert.ok(
    d.rooms.some(
      (r) =>
        r.curve?.kind === "arc" && Math.abs(r.curve.sweep - Math.PI / 2) < 1e-6,
    ),
  );
  assert.ok(d.planner!.diagonalCount > 0);
  const semicircle = generateDungeon({
    ...DEFAULT_PARAMETERS,
    layout: "arcade",
  });
  assert.ok(
    semicircle.rooms.some(
      (r) =>
        r.curve?.kind === "arc" && Math.abs(r.curve.sweep - Math.PI) < 1e-6,
    ),
  );
  assert.ok(d.stairs!.some((s) => s.sweep === Math.PI / 2));
});

test("fillets have tangent joins and annular passages maintain their specified width", () => {
  const parts = filletPath(
    [
      { x: 0, y: 0 },
      { x: 14, y: 0 },
      { x: 14, y: 14 },
    ],
    4,
  );
  assert.equal(parts.length, 3);
  for (let i = 1; i < parts.length; i++) {
    assert.ok(
      length(curvePoint(parts[i - 1], 1), curvePoint(parts[i], 0)) < 1e-8,
    );
    assert.ok(
      length(curveTangent(parts[i - 1], 1), curveTangent(parts[i], 0)) < 1e-8,
    );
  }
  const c = parts[1];
  assert.equal(c.kind, "arc");
  if (c.kind !== "arc") return;
  for (const q of curveOutline(c, 3))
    assert.ok(
      Math.min(
        Math.abs(length(q, c.center) - 2.5),
        Math.abs(length(q, c.center) - 5.5),
      ) < 1e-7,
    );
  assert.throws(() => curveOutline({ ...c, radius: 1 }, 3));
});

test("planned maps round-trip geometry and curved stairs, with independent stage outputs", () => {
  const d = generateDungeon(DEFAULT_PARAMETERS),
    restored = importJSON(exportJSON(d, DEFAULT_DRAWING));
  assert.deepEqual(restored.dungeon, d);
  const stages = Array.from({ length: 5 }, (_, stage) =>
    renderDungeon(d, { ...DEFAULT_DRAWING, stage, showProps: true }),
  );
  assert.ok(new Set(stages).size >= 4);
  assert.ok(stages[4].includes("data-stair="));
  assert.ok(
    renderDungeon(d, { ...DEFAULT_DRAWING, view: "graph" }).includes(
      "data-centerline=",
    ),
  );
});

test("validation catches broken door thresholds, altered curved walls and disconnected portals", () => {
  const door = generateDungeon(DEFAULT_PARAMETERS);
  door.doors[0].y += 0.5;
  assert.ok(!validateDungeon(door).valid);
  const curve = generateDungeon(DEFAULT_PARAMETERS);
  curve.rooms.find((r) => r.curve?.kind === "arc")!.rings![0][0].x += 1;
  assert.ok(
    validateDungeon(curve).errors.includes(
      "Circulation walls disagree with centerline",
    ),
  );
  const portal = generateDungeon(DEFAULT_PARAMETERS);
  portal.connections.find((e) => e.type === "portal")!.path[0].x += 5;
  assert.ok(!validateDungeon(portal).valid);
});

test("tile metrics constrain orthogonal modules and retain half tiles and clipped geometry", () => {
  const onHalf = (v: number) => Math.abs(v * 2 - Math.round(v * 2)) < 1e-6;
  const d = generateDungeon({
    ...DEFAULT_PARAMETERS,
    layout: "gallery",
    shapes: "rectangular",
    rooms: 24,
    seed: "5660",
  });
  for (const r of d.rooms) {
    if (r.module) {
      assert.ok(
        Number.isInteger(r.module.width) && Number.isInteger(r.module.depth),
      );
      if (Math.abs(Math.sin(r.module.axis * 2)) < 1e-6)
        assert.ok(r.rings!.flat().every((q) => onHalf(q.x) && onHalf(q.y)));
    }
    if (r.curve) {
      assert.ok(Number.isInteger(r.passageWidth));
      if (r.curve.kind === "arc")
        assert.ok(
          onHalf(r.curve.radius) &&
            onHalf(r.curve.center.x) &&
            onHalf(r.curve.center.y),
        );
    }
  }
  assert.ok(
    d.connections
      .filter((e) => e.type === "portal")
      .every((e) => e.width === 2),
  );
  const tiles = exportTiles([rectPolygon(0.5, 0.5, 3, 3)]);
  assert.equal(tiles.full.length, 4);
  assert.equal(tiles.partial.length, 12);
  assert.equal(
    tiles.full.length + tiles.partial.reduce((n, t) => n + t.coverage, 0),
    9,
  );
  assert.equal(tiles.partial.filter((t) => t.coverage === 0.25).length, 4);
  assert.equal(tiles.partial.filter((t) => t.coverage === 0.5).length, 8);
  // A cell center on the shared primitive seam is still inside the union floor.
  const united = clipping.union(
    rectPolygon(0, 0, 3, 1.5),
    rectPolygon(0, 1.5, 3, 1.5),
  );
  assert.equal(sampleFloor(united).length, 9);
});
