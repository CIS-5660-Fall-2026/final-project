import { VALIDATION_CASES } from "../scripts/fixtures.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { generateDungeon, normalizeParameters } from "../src/generator.ts";
import { validateDungeon } from "../src/validation.ts";
import { boundarySegments, dungeonGeometry } from "../src/geometry.ts";
import { hatchCenters, poisson } from "../src/hatching.ts";
import { random } from "../src/random.ts";
import { renderDungeon } from "../src/renderer.ts";
import {
  DEFAULT_DRAWING,
  DEFAULT_PARAMETERS as APP_PARAMETERS,
} from "../src/types.ts";
import type { Layout, Parameters, Room, Shape } from "../src/types.ts";
import { center, inside, key, roomCells, walk } from "../src/grid.ts";
import { inRing } from "../src/shapes.ts";
import { routeRooms } from "../src/routing.ts";
import {
  normalizeDrawing,
  readSettings,
  writeSettings,
} from "../src/settings.ts";
import {
  exportJSON,
  exportMarkdown,
  exportVOX,
  importJSON,
} from "../src/export.ts";
import { propCells, traversable } from "../src/population.ts";

const DEFAULT_PARAMETERS: Parameters = {
  ...APP_PARAMETERS,
  layout: "axial",
  props: 0.7,
  water: 0.12,
};
const geometry = (d: ReturnType<typeof generateDungeon>) =>
  d.rooms.map(({ x, y, w, h, shape, rotation, parent, zone }) => ({
    x,
    y,
    w,
    h,
    shape,
    rotation,
    parent,
    zone,
  }));
const fixtures = VALIDATION_CASES;

test("200 varied maps: reproducibility, physical connectivity, doorway geometry and safe population", () => {
  let shortfalls = 0,
    loops = 0,
    multiBends = 0;
  for (const p of fixtures) {
    const d = generateDungeon(p),
      result = validateDungeon(d);
    assert.equal(
      result.valid,
      true,
      JSON.stringify({ p, errors: result.errors }),
    );
    assert.deepEqual(generateDungeon(p), d);
    assert.equal(result.components, 1);
    assert.ok(d.attempts <= 1600);
    assert.ok(d.rooms.length <= p.rooms);
    if (d.rooms.length < p.rooms) shortfalls++;
    loops += result.loops;
    assert.equal(
      d.connections.filter((e) => e.kind === "tree").length,
      d.rooms.length - 1,
    );
    if (p.loops === 0) assert.equal(result.loops, 0);
    const cells = d.rooms.flatMap(roomCells).map(key);
    assert.equal(new Set(cells).size, cells.length);
    for (const e of d.connections) {
      let turns = 0;
      for (let i = 2; i < e.cells.length; i++)
        if (
          e.cells[i].x - e.cells[i - 1].x !==
            e.cells[i - 1].x - e.cells[i - 2].x ||
          e.cells[i].y - e.cells[i - 1].y !==
            e.cells[i - 1].y - e.cells[i - 2].y
        )
          turns++;
      if (turns > 1) multiBends++;
    }
  }
  assert.equal(
    shortfalls,
    0,
    "bounded backtracking should reach the requested count in these fixtures",
  );
  assert.ok(loops > 30);
  assert.ok(multiBends > 0);
  console.log(
    JSON.stringify({ layouts: fixtures.length, shortfalls, loops, multiBends }),
  );
});

test("all eight room footprints are connected and reflect their continuous geometry", () => {
  for (const shape of [
    "rectangle",
    "circle",
    "hexagon",
    "octagon",
    "cross",
    "apse",
    "L",
    "courtyard",
  ] as Shape[])
    for (let rotation = 0; rotation < 4; rotation++) {
      const r: Room = {
          id: 0,
          x: -5,
          y: -5,
          w: 11,
          h: 11,
          parent: null,
          heading: 0,
          shape,
          rotation,
        },
        cells = roomCells(r),
        floor = new Set(cells.map(key));
      assert.equal(walk(center(r), floor).queue.length, cells.length);
      assert.ok(cells.length > 20);
      if (shape !== "rectangle") assert.ok(cells.length < 121);
      if (shape === "courtyard") assert.equal(inside({ x: 0, y: 0 }, r), false);
    }
  const d = generateDungeon(DEFAULT_PARAMETERS);
  assert.equal(new Set(d.rooms.map((r) => r.shape)).size, 8);
});

test("continuous union covers all cell centers and creates a single connected floor", () => {
  for (const layout of [
    "axial",
    "radial",
    "clusters",
    "string",
    "organic",
  ] as Layout[]) {
    const d = generateDungeon({ ...DEFAULT_PARAMETERS, layout }),
      g = dungeonGeometry(d);
    assert.equal(g.polygons.length, 1);
    for (const p of d.floor) {
      const q = { x: p.x + 0.5, y: p.y + 0.5 };
      assert.ok(
        g.polygons.some(
          (poly) =>
            inRing(
              q,
              poly[0].map(([x, y]) => ({ x, y })),
            ) &&
            !poly.slice(1).some((h) =>
              inRing(
                q,
                h.map(([x, y]) => ({ x, y })),
              ),
            ),
        ),
        `missing continuous floor at ${key(p)}`,
      );
    }
  }
});

test("local routing rejects oversized detours and produces usable short passages", () => {
  const a: Room = { id: 0, x: 0, y: 0, w: 7, h: 7, parent: null, heading: 1 };
  const b: Room = { ...a, id: 1, x: 24 };
  const occupied = new Map([
    ...roomCells(a).map((p) => [key(p), 0] as const),
    ...roomCells(b).map((p) => [key(p), 1] as const),
  ]);
  const stats = { routingSearches: 0, routingExpanded: 0, routingFailures: 0 };
  assert.equal(
    routeRooms(a, b, occupied, stats, undefined, { maxLength: 12 }),
    null,
  );
  const near = { ...b, x: 10 };
  const local = new Map([
    ...roomCells(a).map((p) => [key(p), 0] as const),
    ...roomCells(near).map((p) => [key(p), 1] as const),
  ]);
  const route = routeRooms(a, near, local, stats, undefined, { maxLength: 12 });
  assert.ok(route);
  assert.ok(route.quality.length <= 12);
  assert.equal(new Set(route.cells.map(key)).size, route.cells.length);
  assert.ok(route.cells.every((p) => !local.has(key(p))));
});

test("loop controls preserve room geometry and connect graph-distant rooms", () => {
  const a = generateDungeon({ ...DEFAULT_PARAMETERS, loops: 0 }),
    b = generateDungeon({ ...DEFAULT_PARAMETERS, loops: 1 });
  assert.deepEqual(geometry(a), geometry(b));
  assert.ok(b.connections.length > a.connections.length);
  assert.ok(
    b.connections
      .filter((e) => e.kind === "loop")
      .every((e) => (e.detourSaved ?? 0) >= 2),
  );
});

test("layout grammars and themes change geometry rather than only labels", () => {
  const results = (
    ["axial", "radial", "clusters", "organic", "string"] as Layout[]
  ).map((layout) => generateDungeon({ ...DEFAULT_PARAMETERS, layout }));
  assert.equal(
    new Set(results.map((d) => JSON.stringify(geometry(d)))).size,
    5,
  );
  const linear = generateDungeon({
    ...DEFAULT_PARAMETERS,
    layout: "string",
    loops: 0,
  });
  assert.ok(linear.rooms.slice(1).every((r, i) => r.parent === i));
  const temple = generateDungeon({ ...DEFAULT_PARAMETERS, theme: "temple" }),
    crypt = generateDungeon({ ...DEFAULT_PARAMETERS, theme: "crypt" });
  assert.notDeepEqual(geometry(temple), geometry(crypt));
  assert.ok(crypt.props.some((p) => p.kind === "sarcophagus"));
});

test("water levels are nested and contents never move base room geometry", () => {
  const dry = generateDungeon({ ...DEFAULT_PARAMETERS, water: 0, props: 0 }),
    wet = generateDungeon({ ...DEFAULT_PARAMETERS, water: 0.3, props: 1 }),
    flooded = generateDungeon({ ...DEFAULT_PARAMETERS, water: 0.8, props: 1 });
  assert.deepEqual(geometry(dry), geometry(wet));
  assert.deepEqual(geometry(wet), geometry(flooded));
  assert.equal(dry.water.length, 0);
  assert.ok(wet.water.length > 0);
  const full = new Set(flooded.water.map(key));
  assert.ok(wet.water.every((p) => full.has(key(p))));
  assert.ok(wet.props.length > dry.props.length);
});

test("doors, keys and blocking furniture preserve usable access", () => {
  for (let i = 0; i < 15; i++) {
    const d = generateDungeon({
        ...DEFAULT_PARAMETERS,
        seed: "keys-" + i,
        props: 1,
        water: 1,
        secrets: 0.6,
        rooms: 30,
      }),
      floor = traversable(d),
      seen = walk(d.entrance, floor).previous;
    assert.ok(d.rooms.every((r) => seen.has(key(center(r)))));
    assert.ok(d.route.every((p) => floor.has(key(p))));
    for (const prop of d.props)
      assert.ok(propCells(prop).every((p) => inside(p, d.rooms[prop.room])));
    for (const door of d.doors.filter((p) => p.kind === "locked"))
      assert.ok(
        d.props.some((p) => p.kind === "key" && p.keyId === door.keyId),
      );
  }
});

test("validator rejects corrupted doors, overlaps, false contacts and missing keys", () => {
  const door = generateDungeon(DEFAULT_PARAMETERS);
  door.doors[0].x += 0.5;
  assert.ok(
    validateDungeon(door).errors.includes(
      "Door does not match corridor endpoint",
    ),
  );
  const overlap = generateDungeon(DEFAULT_PARAMETERS);
  overlap.rooms[1] = { ...overlap.rooms[0], id: 1 };
  assert.ok(
    validateDungeon(overlap).errors.includes("Overlapping room interiors"),
  );
  const damaged = generateDungeon(DEFAULT_PARAMETERS);
  damaged.floor = damaged.floor.filter((p) => key(p) !== key(damaged.entrance));
  assert.equal(validateDungeon(damaged).valid, false);
  const prop = generateDungeon(DEFAULT_PARAMETERS);
  prop.props[0].x = 999;
  assert.ok(validateDungeon(prop).errors.includes("Prop outside its room"));
  const locked = generateDungeon(DEFAULT_PARAMETERS);
  locked.doors[0].kind = "locked";
  locked.doors[0].keyId = "missing";
  assert.ok(validateDungeon(locked).errors.includes("Locked door has no key"));
});

test("JSON round-trip preserves edited notes, positions, titles, style and exact geometry", () => {
  const d = generateDungeon(DEFAULT_PARAMETERS);
  d.title = "Custom <title> & map";
  d.notes[0].text = "An edited room.";
  d.notes[0].position = { x: 42, y: 300 };
  const drawing = {
    ...DEFAULT_DRAWING,
    style: "blueprint" as const,
    notes: "tailed" as const,
  };
  const restored = importJSON(exportJSON(d, drawing));
  assert.deepEqual(restored.dungeon, d);
  assert.deepEqual(restored.drawing, drawing);
  assert.throws(() => importJSON('{"version":"0.2.0"}'), /v0.4.0/);
  const malformed = JSON.parse(exportJSON(d, drawing));
  malformed.props[0].kind = '"><script>';
  assert.throws(() => importJSON(JSON.stringify(malformed)), /Unknown/);
});

test("shared URLs restore all controls and normalize malformed values", () => {
  const parameters = normalizeParameters({
    ...DEFAULT_PARAMETERS,
    seed: "A & B / 地牢",
    rooms: 36,
    layout: "clusters",
    water: 0.8,
    backdoor: true,
  });
  const drawing = normalizeDrawing({
    ...DEFAULT_DRAWING,
    style: "blueprint",
    notes: "tailed",
    grid: false,
    rotate: 35,
    autoRotate: false,
    inkColor: "#aaffee",
  });
  assert.deepEqual(readSettings(writeSettings(parameters, drawing)), {
    parameters,
    drawing,
  });
  const invalid = readSettings(
    "?rooms=Infinity&symmetry=-8&loops=9&hatch=NaN&view=unknown&seed=",
  );
  assert.equal(invalid.parameters.rooms, 20);
  assert.equal(invalid.parameters.symmetry, 0);
  assert.equal(invalid.parameters.loops, 1);
  assert.equal(invalid.drawing.hatch, 0.8);
  assert.equal(invalid.drawing.view, "ink");
});

test("SVG styles and stages are deterministic, escaped and do not mutate the map", () => {
  const d = generateDungeon({
    ...DEFAULT_PARAMETERS,
    seed: '<script>alert("x")</script>',
  });
  d.title = "<script> & title";
  d.notes[0].text = '<img onerror="x"> & notes';
  const before = JSON.stringify(d);
  for (const shading of [
    "hatching",
    "stone",
    "bricks",
    "dots",
    "none",
  ] as const) {
    const s = { ...DEFAULT_DRAWING, shading, notes: "floating" as const },
      svg = renderDungeon(d, s);
    assert.equal(renderDungeon(d, s), svg);
    assert.ok(!svg.includes("<script>"));
    assert.doesNotMatch(
      svg,
      /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/,
    );
  }
  const rooms = renderDungeon(d, { ...DEFAULT_DRAWING, stage: 0 }),
    ink = renderDungeon(d, {
      ...DEFAULT_DRAWING,
      view: "ink",
      hatch: 0.8,
      shading: "hatching",
    });
  assert.notEqual(rooms, ink);
  assert.ok(!rooms.includes("data-prop="));
  assert.ok(ink.includes('mask="url(#exterior)"'));
  assert.equal(JSON.stringify(d), before);
});

test("VOX contains valid chunk sizes, in-bounds unique voxels, and a palette", () => {
  const d = generateDungeon(DEFAULT_PARAMETERS),
    bytes = exportVOX(d),
    view = new DataView(bytes.buffer),
    decoder = new TextDecoder();
  assert.equal(decoder.decode(bytes.slice(0, 4)), "VOX ");
  assert.equal(view.getUint32(4, true), 150);
  assert.equal(view.getUint32(16, true), bytes.length - 20);
  let offset = 20,
    size: number[] = [],
    voxels = 0;
  const chunks: string[] = [];
  while (offset < bytes.length) {
    const id = decoder.decode(bytes.slice(offset, offset + 4)),
      length = view.getUint32(offset + 4, true);
    chunks.push(id);
    if (id === "SIZE")
      size = [0, 1, 2].map((i) => view.getUint32(offset + 12 + i * 4, true));
    if (id === "XYZI") {
      voxels = view.getUint32(offset + 12, true);
      assert.equal(length, 4 + voxels * 4);
      const seen = new Set();
      for (let i = 0; i < voxels; i++) {
        const p = bytes.slice(offset + 16 + i * 4, offset + 20 + i * 4);
        assert.ok(
          p[0] < size[0] && p[1] < size[1] && p[2] < size[2] && p[3] > 0,
        );
        seen.add(p.slice(0, 3).join(","));
      }
      assert.equal(seen.size, voxels);
    }
    offset += 12 + length;
  }
  assert.deepEqual(chunks, ["SIZE", "XYZI", "RGBA"]);
  assert.ok(voxels > d.floor.length);
  assert.equal(offset, bytes.length);
  assert.ok(exportMarkdown(d, DEFAULT_DRAWING).includes(d.notes[0].text));
});

test("Poisson spacing, stable hatch subsets and merged cell boundaries remain valid", () => {
  const points = poisson(15, 12, 0.9, random("sampler"));
  for (let i = 0; i < points.length; i++)
    for (let j = 0; j < i; j++)
      assert.ok(
        Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) >=
          0.9 - 1e-10,
      );
  const d = generateDungeon(DEFAULT_PARAMETERS),
    a = hatchCenters(d.floor, 0.2, random("hatch")),
    b = hatchCenters(d.floor, 1, random("hatch")),
    keys = new Set(b.map(key));
  assert.ok(a.length > 0 && b.length > a.length);
  assert.ok(a.every((p) => keys.has(key(p))));
  assert.equal(
    boundarySegments([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]).length,
    4,
  );
});
