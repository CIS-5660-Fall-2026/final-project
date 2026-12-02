import type { DrawingSettings, Dungeon } from "./types.ts";
import { normalizeDrawing, writeSettings } from "./settings.ts";
import { validateDungeon } from "./validation.ts";
import { roomRings } from "./shapes.ts";
import { directions, key } from "./grid.ts";
import { propCells } from "./population.ts";
import { dungeonGeometry } from "./geometry.ts";
import { exportTiles } from "./tiles.ts";
export function exportJSON(d: Dungeon, drawing: DrawingSettings): string {
  return JSON.stringify(
    {
      ...d,
      drawing: normalizeDrawing(drawing),
      geometry: {
        coordinates:
          "1 map unit = 1 tile; x right, y down; origin (0,0). Floor entries are navigation-center samples, not full-square collision tiles.",
        metric: {
          tileSize: 1,
          placementStep: d.planner ? 0.5 : null,
          roomFrame:
            "module.origin / axis; oblique and curved boundaries clip the global grid",
        },
        roomContours: d.rooms.map((r) => ({ room: r.id, rings: roomRings(r) })),
        floorContours: dungeonGeometry(d).polygons,
        tiles: exportTiles(dungeonGeometry(d).polygons),
      },
    },
    null,
    2,
  );
}
export function importJSON(text: string): {
  dungeon: Dungeon;
  drawing: DrawingSettings;
} {
  if (text.length > 12_000_000)
    throw new Error("Map file is too large (12 MB maximum).");
  const value = JSON.parse(text) as Dungeon & { drawing?: DrawingSettings };
  if (value.version !== "0.4.0")
    throw new Error(
      "Import a map exported by generator v0.4.0. Older seeds can still be entered manually.",
    );
  if (
    !Array.isArray(value.rooms) ||
    value.rooms.length < 1 ||
    value.rooms.length > 100 ||
    !Array.isArray(value.floor) ||
    value.floor.length > 30000 ||
    !Array.isArray(value.props) ||
    value.props.length > 5000 ||
    !Array.isArray(value.notes) ||
    value.notes.length > 100 ||
    !Array.isArray(value.water) ||
    value.water.length > 30000 ||
    !Array.isArray(value.connections) ||
    value.connections.length > 200 ||
    !Array.isArray(value.doors) ||
    value.doors.length > 400
  )
    throw new Error("Invalid or oversized map structure.");
  if (
    value.rooms.some(
      (r, i) =>
        r.id !== i ||
        ![r.x, r.y, r.w, r.h].every(Number.isFinite) ||
        r.w < 1 ||
        r.h < 1 ||
        r.w > 180 ||
        r.h > 180 ||
        Math.abs(r.x) > 200 ||
        Math.abs(r.y) > 200,
    ) ||
    value.connections.some(
      (e, i) =>
        e.id !== i ||
        !Array.isArray(e.cells) ||
        e.cells.length > 400 ||
        !Array.isArray(e.path) ||
        e.path.length < 2 ||
        e.path.length > (e.type === "curved" ? 64 : 4),
    )
  )
    throw new Error("Invalid map geometry.");
  if(value.connections.some(e=>e.curves && (!Array.isArray(e.curves) || e.curves.length!==3 ||
    e.curves.some(c=>c.kind==="line" ? ![c.a?.x,c.a?.y,c.b?.x,c.b?.y].every(Number.isFinite)
      : c.kind!=="arc" || ![c.center?.x,c.center?.y,c.radius,c.start,c.sweep].every(Number.isFinite) || c.radius<2 || c.radius>6 || Math.abs(c.sweep)>(e.routeFamily==='semicircle'?Math.PI:Math.PI/2)+1e-6))))
    throw new Error("Invalid curved connection geometry.");
  if (
    value.rooms.some(
      (r) =>
        r.rings &&
        (!Array.isArray(r.rings) ||
          r.rings.length > 8 ||
          r.rings.some(
            (ring) =>
              !Array.isArray(ring) ||
              ring.length > 1000 ||
              ring.some(
                (q) =>
                  !Number.isFinite(q.x) ||
                  !Number.isFinite(q.y) ||
                  Math.abs(q.x) > 240 ||
                  Math.abs(q.y) > 240,
              ),
          )),
    )
  )
    throw new Error("Invalid room contour");
  if (
    typeof value.title !== "string" ||
    typeof value.story !== "string" ||
    value.title.length > 200 ||
    value.story.length > 3000 ||
    value.notes.some(
      (n) =>
        typeof n.text !== "string" ||
        n.text.length > 3000 ||
        !Number.isInteger(n.room) ||
        !value.rooms[n.room],
    )
  )
    throw new Error("Invalid map text.");
  if (
    value.props.some(
      (p) =>
        ![p.x, p.y, p.w, p.h, p.rotation].every(Number.isFinite) ||
        p.w < 1 ||
        p.h < 1 ||
        p.w > 5 ||
        p.h > 5,
    )
  )
    throw new Error("Invalid prop geometry.");
  const shapes = [
      "rectangle",
      "circle",
      "hexagon",
      "octagon",
      "cross",
      "apse",
      "L",
      "Z",
      "U",
      "courtyard",
    ],
    kinds = [
      "column",
      "altar",
      "statue",
      "chest",
      "sarcophagus",
      "table",
      "bed",
      "well",
      "rubble",
      "urn",
      "bookshelf",
      "trap",
      "key",
      "stairs-up",
      "stairs-down",
    ];
  if (
    value.rooms.some((r) => !shapes.includes(r.shape ?? "rectangle")) ||
    value.props.some((p) => !kinds.includes(p.kind)) ||
    value.doors.some(
      (p) =>
        ![
          "open",
          "door",
          "arch",
          "locked",
          "secret",
          "portcullis",
          "barred",
          "steps",
        ].includes(p.kind ?? "door"),
    )
  )
    throw new Error("Unknown room, prop or doorway type.");
  if (
    !value.parameters ||
    typeof value.parameters.seed !== "string" ||
    value.notes.some(
      (n) =>
        n.position &&
        (!Number.isFinite(n.position.x) || !Number.isFinite(n.position.y)),
    )
  )
    throw new Error("Invalid map settings or note positions.");
  if (
    value.stairs &&
    (!Array.isArray(value.stairs) ||
      value.stairs.length > 2 ||
      value.stairs.some(
        (s) =>
          !value.rooms[s.room] ||
          !["up", "down"].includes(s.direction) ||
          ![
            s.center?.x,
            s.center?.y,
            s.innerRadius,
            s.width,
            s.start,
            s.sweep,
            s.treads,
          ].every(Number.isFinite) ||
          s.innerRadius <= 0 ||
          s.width <= 0 ||
          s.innerRadius + s.width > 20 ||
          !Number.isInteger(s.treads) ||
          s.treads < 2 ||
          s.treads > 64,
      ))
  )
    throw new Error("Invalid staircase geometry");
  const result = validateDungeon(value);
  if (!result.valid)
    throw new Error(
      "Map failed validation: " + result.errors.slice(0, 3).join("; "),
    );
  const {
    drawing,
    geometry: _,
    ...dungeon
  } = value as typeof value & { geometry?: unknown };
  return { dungeon, drawing: normalizeDrawing(drawing ?? {}) };
}
export function exportMarkdown(
  d: Dungeon,
  drawing: DrawingSettings,
  url?: string,
): string {
  return (
    `# ${d.title}\n\n${d.story}\n\nSeed: ${d.parameters.seed} · Generator ${d.version}\n\n${url ? "[Regenerate the original layout](" + url.split("?")[0] + "?" + writeSettings(d.parameters, drawing) + ")\n\n" : ""}## Rooms\n\n` +
    d.notes
      .map(
        (n) =>
          `### ${d.rooms[n.room].label ?? n.room + 1}. ${d.rooms[n.room].role}\n\n${n.text}`,
      )
      .join("\n\n") +
    "\n\n*Save JSON to preserve custom annotations and the complete map state.*\n"
  );
}
/** MagicaVoxel 150: SIZE + XYZI + RGBA. Oversized maps are sampled to <= 254 cells. */
export function exportVOX(d: Dungeon): Uint8Array {
  const minX = Math.min(...d.floor.map((p) => p.x)) - 1,
    minY = Math.min(...d.floor.map((p) => p.y)) - 1;
  const width = Math.max(...d.floor.map((p) => p.x)) - minX + 2,
    height = Math.max(...d.floor.map((p) => p.y)) - minY + 2,
    step = Math.max(1, Math.ceil(Math.max(width, height) / 254));
  const floor = new Set(d.floor.map(key)),
    water = new Set(d.water.map(key)),
    voxels = new Map<string, number[]>();
  const add = (x: number, y: number, z: number, color: number) => {
    const a = Math.floor((x - minX) / step),
      b = Math.floor((y - minY) / step);
    voxels.set(`${a},${b},${z}`, [a, b, z, color]);
  };
  for (const p of d.floor) {
    add(p.x, p.y, 0, water.has(key(p)) ? 4 : 1);
    for (const v of directions) {
      const n = { x: p.x + v.x, y: p.y + v.y };
      if (!floor.has(key(n))) for (let z = 0; z < 4; z++) add(n.x, n.y, z, 2);
    }
  }
  for (const prop of d.props)
    for (const p of propCells(prop))
      for (let z = 1; z <= (prop.kind === "column" ? 3 : 1); z++)
        add(p.x, p.y, z, 3);
  const utf = new TextEncoder(),
    u32 = (n: number) => {
      const a = new Uint8Array(4);
      new DataView(a.buffer).setUint32(0, n, true);
      return a;
    };
  const join = (arrays: Uint8Array[]) => {
    const a = new Uint8Array(arrays.reduce((n, b) => n + b.length, 0));
    let offset = 0;
    for (const b of arrays) {
      a.set(b, offset);
      offset += b.length;
    }
    return a;
  };
  const chunk = (
    name: string,
    content: Uint8Array,
    children = new Uint8Array(),
  ) =>
    join([
      utf.encode(name),
      u32(content.length),
      u32(children.length),
      content,
      children,
    ]);
  const size = chunk(
    "SIZE",
    join([u32(Math.ceil(width / step)), u32(Math.ceil(height / step)), u32(4)]),
  );
  const xyzi = chunk(
    "XYZI",
    join([u32(voxels.size), new Uint8Array([...voxels.values()].flat())]),
  );
  const palette = new Uint8Array(1024);
  [
    [235, 223, 194, 255],
    [96, 85, 74, 255],
    [174, 139, 92, 255],
    [116, 167, 172, 255],
  ].forEach((rgba, i) => palette.set(rgba, i * 4));
  return join([
    utf.encode("VOX "),
    u32(150),
    chunk("MAIN", new Uint8Array(), join([size, xyzi, chunk("RGBA", palette)])),
  ]);
}
