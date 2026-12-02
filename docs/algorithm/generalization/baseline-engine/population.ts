import type { Dungeon, Point, Prop, PropKind, Room } from "./types.ts";
import {
  center,
  directions,
  findRoute,
  inside,
  key,
  roomCells,
  walk,
} from "./grid.ts";
import { integer, random, shuffle } from "./random.ts";
import { samplePassage } from "./passages.ts";
import { SHAPE_LABELS } from "./shapes.ts";

export const propCells = (p: Prop): Point[] =>
  Array.from({ length: p.w * p.h }, (_, i) => ({
    x: p.x + (i % p.w),
    y: p.y + Math.floor(i / p.w),
  }));
export function traversable(d: Dungeon): Set<string> {
  const floor = new Set(d.floor.map(key));
  for (const p of d.props)
    if (p.blocking) propCells(p).forEach((c) => floor.delete(key(c)));
  for (const door of d.doors)
    if (door.kind === "barred")
      d.connections[door.connection].cells.forEach((p) => floor.delete(key(p)));
  return floor;
}
function reachRooms(d: Dungeon, start: number, omit: number) {
  const seen = new Set([start]),
    q = [start];
  for (let i = 0; i < q.length; i++)
    for (const e of d.connections) {
      if (e.id === omit) continue;
      const n = e.from === q[i] ? e.to : e.to === q[i] ? e.from : -1;
      if (n >= 0 && !seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  return seen;
}
const roles = {
  temple: ["Vestry", "Reliquary", "Meditation chamber", "Offering hall"],
  crypt: ["Ossuary", "Burial chamber", "Embalming room", "Memorial chamber"],
  fortress: ["Guardroom", "Barracks", "Armory", "Storehouse"],
  ruins: [
    "Collapsed hall",
    "Abandoned workshop",
    "Old cistern",
    "Forgotten archive",
  ],
};
export function generatedTitle(seed: string, theme = "temple"): string {
  const rng = random(seed + ":title:3"),
    adjectives = [
      "Sunken",
      "Silent",
      "Obsidian",
      "Forgotten",
      "Ivory",
      "Ashen",
      "Twilight",
      "Hollow",
    ];
  const nouns: Record<string, string[]> = {
    temple: ["Sanctuary", "Temple", "Cloister"],
    crypt: ["Sepulchre", "Catacombs", "Necropolis"],
    fortress: ["Citadel", "Bastion", "Vault"],
    ruins: ["Labyrinth", "Archive", "Lost Halls"],
  };
  const names = nouns[theme] ?? nouns.temple;
  return (
    "The " +
    adjectives[integer(rng, 0, adjectives.length - 1)] +
    " " +
    names[integer(rng, 0, names.length - 1)]
  );
}
export function populateDungeon(d: Dungeon): void {
  const p = d.parameters,
    theme = p.theme ?? "temple",
    rng = random(p.seed + ":contents:3"),
    density = p.props ?? 0.7;
  d.title = generatedTitle(p.seed, theme);
  const stories = {
    temple:
      "An abandoned sanctuary of ceremonial halls and sheltered chapels. Side chambers guard offerings, while older passages lead toward an inner shrine.",
    crypt:
      "A buried complex of memorial halls and family tombs. The oldest chambers lie beyond the public passages; time has worn their names from the stonework.",
    fortress:
      "A fortified refuge with guard posts, stores and secluded vaults. Service passages connect its defenses, and the deepest chamber holds the garrison’s legacy.",
    ruins:
      "Several generations of builders left their mark on these halls. Broken masonry and forgotten shrines reveal the remains of a once-busy settlement.",
  };
  d.story = stories[theme];
  const degrees = new Map(
    d.rooms.map((r) => [
      r.id,
      d.connections.filter((e) => e.from === r.id || e.to === r.id).length,
    ]),
  );
  const leaves = shuffle(
    d.rooms.filter(
      (r) => r.id !== 0 && r.id !== d.exitRoom && degrees.get(r.id) === 1,
    ),
    rng,
  );
  const secretIds = new Set(d.rooms.filter((r) => r.secret).map((r) => r.id));
  const occupiedProps = new Set<string>(),
    blockingProps = new Set<string>(),
    reserved = new Set<string>();
  for (const r of d.rooms) {
    const c = center(r),
      floor = new Set(roomCells(r).map(key));
    reserved.add(key(c));
    for (const door of d.doors.filter((x) => x.room === r.id)) {
      const passage = d.connections[door.connection];
      for (const q of samplePassage(passage.path, passage.width + 0.8))
        if (inside(q, r)) reserved.add(key(q));
      const inner = door.inside;
      for (const cell of findRoute(c, inner, floor)) {
        reserved.add(key(cell));
        for (const n of directions)
          reserved.add(key({ x: cell.x + n.x, y: cell.y + n.y }));
      }
    }
    r.secret = secretIds.has(r.id);
    r.level = d.planner ? 0 : p.levels ? Math.min(3, Math.floor(r.id / 8)) : 0;
    if (!d.planner)
      r.role =
        r.id === 0
          ? "Entrance hall"
          : r.id === d.exitRoom
            ? theme === "temple"
              ? "Inner sanctuary"
              : theme === "crypt"
                ? "Royal tomb"
                : theme === "fortress"
                  ? "Treasury"
                  : "Heart of the ruins"
            : r.secret
              ? "Hidden reliquary"
              : r.shape === "courtyard"
                ? "Inner courtyard"
                : r.w * r.h >= 100
                  ? theme === "crypt"
                    ? "Hall of remembrance"
                    : "Great hall"
                  : roles[theme][integer(rng, 0, 3)];
  }
  const tryProp = (
    r: Room,
    kind: PropKind,
    x: number,
    y: number,
    w = 1,
    h = 1,
    blocking = true,
    force = false,
  ): Prop | null => {
    const prop: Prop = {
      id: "p" + d.props.length,
      room: r.id,
      kind,
      x,
      y,
      w,
      h,
      rotation: 0,
      blocking,
    };
    const cells = propCells(prop);
    if (
      cells.some(
        (c) =>
          !inside(c, r) ||
          occupiedProps.has(key(c)) ||
          (!force && reserved.has(key(c))),
      )
    )
      return null;
    if (blocking) {
      const floor = new Set(
        roomCells(r)
          .filter((c) => !blockingProps.has(key(c)))
          .map(key),
      );
      cells.forEach((c) => floor.delete(key(c)));
      if (walk(center(r), floor).queue.length !== floor.size) return null;
    }
    cells.forEach((c) => {
      occupiedProps.add(key(c));
      if (blocking) blockingProps.add(key(c));
    });
    d.props.push(prop);
    return prop;
  };
  for (const r of d.rooms) {
    if (r.spaceType === "circulation") continue;
    const c = center(r);
    if (r.id === 0 || (r.id === d.exitRoom && p.levels))
      tryProp(
        r,
        r.id === 0 ? "stairs-up" : "stairs-down",
        c.x,
        c.y,
        1,
        1,
        false,
        true,
      );
    // Architectural rhythm: paired columns along the long axis, or around rotundas.
    if (
      density > 0 &&
      p.colonnades &&
      r.w >= 7 &&
      r.h >= 7 &&
      r.shape !== "L" &&
      (!d.program || r.purpose === "Hall")
    ) {
      if (
        r.shape === "circle" ||
        r.shape === "hexagon" ||
        r.shape === "octagon"
      ) {
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4,
            x = Math.round(r.x + (r.w - 1) / 2 + Math.cos(a) * (r.w / 2 - 1.6)),
            y = Math.round(r.y + (r.h - 1) / 2 + Math.sin(a) * (r.h / 2 - 1.6));
          if (rng() < 0.5 + density * 0.5) tryProp(r, "column", x, y);
        }
      } else
        for (let offset = 2; offset < Math.max(r.w, r.h) - 2; offset += 3)
          for (const side of [1, Math.min(r.w, r.h) - 2]) {
            if (rng() > 0.45 + density * 0.55) continue;
            tryProp(
              r,
              "column",
              r.x + (r.h >= r.w ? side : offset),
              r.y + (r.h >= r.w ? offset : side),
            );
          }
    }
    const candidates = shuffle(roomCells(r), rng).filter((q) =>
      directions.every((v) => inside({ x: q.x + v.x, y: q.y + v.y }, r)),
    );
    const mainDoor = d.doors.find((door) => door.room === r.id),
      entry = mainDoor?.outside ?? c;
    // Distance-to-boundary field: furnishings use the architecture rather than uniform scatter.
    const depth = new Map<string, number>(),
      queue: Point[] = [];
    for (const q of roomCells(r))
      if (directions.some((v) => !inside({ x: q.x + v.x, y: q.y + v.y }, r))) {
        depth.set(key(q), 0);
        queue.push(q);
      }
    for (let i = 0; i < queue.length; i++)
      for (const v of directions) {
        const q = { x: queue[i].x + v.x, y: queue[i].y + v.y };
        if (inside(q, r) && !depth.has(key(q))) {
          depth.set(key(q), depth.get(key(queue[i]))! + 1);
          queue.push(q);
        }
      }
    const pick = (kind: PropKind, w = 1, h = 1, blocking = true) => {
      const ranked = [...candidates];
      if (kind === "altar" || kind === "statue")
        ranked.sort(
          (a, b) =>
            Math.hypot(b.x - entry.x, b.y - entry.y) -
            0.5 * (depth.get(key(b)) ?? 0) -
            (Math.hypot(a.x - entry.x, a.y - entry.y) -
              0.5 * (depth.get(key(a)) ?? 0)),
        );
      else if (["chest", "rubble", "urn", "bookshelf"].includes(kind))
        ranked.sort(
          (a, b) => (depth.get(key(a)) ?? 0) - (depth.get(key(b)) ?? 0),
        );
      for (const q of ranked)
        if (tryProp(r, kind, q.x, q.y, w, h, blocking)) return;
    };
    if (density > 0.05) {
      if (d.program) {
        if (r.access === "private" && r.id !== 0) pick("chest");
        if (r.purpose !== "Corridor" && rng() < density) pick("rubble");
        if (r.id !== 0 && rng() < (p.danger ?? 0.25)) pick("trap", 1, 1, false);
        continue;
      }
      if ((theme === "crypt" || theme === "fortress") && r.w >= 9 && r.h >= 7) {
        for (let x = r.x + 2; x < r.x + r.w - 2; x += 3)
          for (const y of [r.y + 1, r.y + r.h - 3])
            if (rng() < density)
              tryProp(
                r,
                theme === "crypt" ? "sarcophagus" : "bed",
                x,
                y,
                theme === "crypt" ? 1 : 2,
                theme === "crypt" ? 2 : 1,
              );
      }
      if (r.id === d.exitRoom || r.secret) {
        const vertical = mainDoor && mainDoor.direction % 2 === 1;
        if (theme === "fortress") pick("chest");
        else
          pick(
            theme === "crypt" ? "sarcophagus" : "altar",
            vertical ? 1 : 2,
            vertical ? 2 : 1,
          );
      }
      if (theme === "temple" && r.id % 3 === 0) pick("statue");
      if (theme === "crypt" && r.id % 2 === 0) pick("sarcophagus", 1, 2);
      if (theme === "fortress") {
        pick(r.id % 2 ? "table" : "bed", 2, 1);
        if (r.id % 3 === 0) pick("bookshelf", 2, 1);
      }
      if (r.role === "Old cistern" || r.shape === "courtyard") pick("well");
      const extras = Math.round((roomCells(r).length / 35) * density);
      const pool: PropKind[] =
        theme === "ruins"
          ? ["rubble", "rubble", "urn", "chest"]
          : theme === "crypt"
            ? ["urn", "sarcophagus", "rubble"]
            : ["chest", "urn", "statue", "rubble"];
      for (let i = 0; i < extras; i++)
        pick(pool[integer(rng, 0, pool.length - 1)]);
      if (rng() < (p.danger ?? 0.25) && r.id !== 0) pick("trap", 1, 1, false);
    }
  }
  const doorRng = random(p.seed + ":doors:3");
  for (const door of d.doors) {
    if (d.program) {
      door.kind = "arch";
      continue;
    }
    const r = d.rooms[door.room];
    const roll = doorRng();
    door.kind = r.secret
      ? "secret"
      : roll < 0.16
        ? "open"
        : roll < 0.34
          ? "arch"
          : roll < 0.4 && p.levels
            ? "steps"
            : roll < 0.46
              ? "portcullis"
              : "door";
    // Locked leaf chambers have a key placed on the entrance side of their edge.
    if (!r.secret && r.id !== 0 && degrees.get(r.id) === 1 && roll > 0.76) {
      const reachable = reachRooms(d, 0, door.connection),
        candidates = d.rooms.filter(
          (room) =>
            reachable.has(room.id) &&
            room.id !== r.id &&
            (room.id === 0 || (degrees.get(room.id) ?? 0) > 1),
        );
      let placed: Prop | null = null;
      for (const owner of shuffle(candidates, rng)) {
        for (const q of shuffle(roomCells(owner), rng)) {
          placed = tryProp(owner, "key", q.x, q.y, 1, 1, false);
          if (placed) break;
        }
        if (placed) break;
      }
      if (placed) {
        door.kind = "locked";
        door.keyId = "key-" + door.connection;
        placed.keyId = door.keyId;
      }
    }
    if (d.connections[door.connection].kind === "loop" && roll > 0.96)
      door.kind = "barred";
  }
  if (p.backdoor) {
    const r = leaves.find((r) => !r.secret) ?? d.rooms.at(-1)!;
    d.backdoor = center(r);
    tryProp(r, "stairs-up", d.backdoor.x, d.backdoor.y, 1, 1, false, true);
  }
  // Coherent value-noise elevation, thresholded by a quantile. Raising water reveals a nested field.
  const salt = integer(random(p.seed + ":water"), 0, 0x7fffffff);
  const hash = (x: number, y: number) => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ salt;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x: number, y: number) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      sx = x - ix,
      sy = y - iy,
      u = sx * sx * (3 - 2 * sx),
      v = sy * sy * (3 - 2 * sy);
    return (
      (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) +
      (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v
    );
  };
  const field = d.floor
    .map((c) => ({
      p: c,
      n: noise(c.x / 7, c.y / 7) * 0.75 + noise(c.x / 3, c.y / 3) * 0.25,
    }))
    .sort((a, b) => a.n - b.n);
  const count = Math.round(field.length * (p.water ?? 0.12) * 0.85),
    threshold = field[Math.max(0, count - 1)]?.n ?? 0;
  d.water = field.slice(0, count).map(({ p: q, n }) => ({
    ...q,
    depth: Math.min(1, 0.25 + (threshold - n) * 2.5),
  }));
  d.route = findRoute(d.entrance, d.exit, traversable(d));
  d.notes = d.rooms
    .filter((r) => r.spaceType !== "circulation")
    .map((r) => {
      const contents = d.props.filter(
        (prop) =>
          prop.room === r.id &&
          !["column", "stairs-up", "stairs-down"].includes(prop.kind),
      );
      const counts = new Map<string, number>();
      for (const prop of contents)
        counts.set(prop.kind, (counts.get(prop.kind) ?? 0) + 1);
      const items = [...counts]
        .slice(0, 3)
        .map(([kind, n]) => {
          const noun =
            kind === "rubble" ? "rubble heap" : kind.replaceAll("-", " ");
          return `${n} ${n === 1 ? noun : kind === "sarcophagus" ? "sarcophagi" : noun + "s"}`;
        })
        .join(", ");
      const wet = d.water.filter((q) => inside(q, r)).length;
      const keyProp = contents.find((q) => q.kind === "key");
      const text = `${r.role}. ${SHAPE_LABELS[r.shape ?? "rectangle"]}${items ? "; " + items : ". Bare flagstones and worn masonry"}.${wet > roomCells(r).length * 0.2 ? " Water gathers across the floor." : ""}${r.secret ? " Concealed behind a secret door." : ""}${keyProp ? " A key opens a locked chamber elsewhere in the dungeon." : ""}`;
      return {
        room: r.id,
        text,
        visible:
          r.id === 0 ||
          r.id === d.exitRoom ||
          !!r.secret ||
          r.w * r.h >= 100 ||
          r.id % 4 === 0,
      };
    });
}
