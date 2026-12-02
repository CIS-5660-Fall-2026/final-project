import type { DrawingSettings, Dungeon, Point } from "./types.ts";
import { DEFAULT_DRAWING } from "./types.ts";
import { center, roomCells } from "./grid.ts";
import {
  dungeonGeometry,
  floorPath,
  polygonPath,
  roomPolygon,
  waterPath,
} from "./geometry.ts";
import { hatchCenters } from "./hatching.ts";
import { random } from "./random.ts";
import { generatedTitle } from "./population.ts";
import { curveSamples, curveOutline } from "./curves.ts";
import { propSymbol } from "./symbols.ts";
export const escapeXml = (s: string) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export const mapTitle = (seed: string) => generatedTitle(seed);
const f = (n: number) => +n.toFixed(3);
export const PALETTES = {
  parchment: {
    paper: "#eee3ce",
    floor: "#faf3e4",
    ink: "#342c27",
    shade: "#514639",
    water: "#9bb8b5",
    accent: "#a75439",
  },
  graphite: {
    paper: "#f2f0e9",
    floor: "#fffdf8",
    ink: "#292c30",
    shade: "#666c72",
    water: "#bccbd4",
    accent: "#a65336",
  },
  blueprint: {
    paper: "#17394b",
    floor: "#20485b",
    ink: "#d5e8e7",
    shade: "#7fa7b5",
    water: "#33778c",
    accent: "#efb877",
  },
  ancient: {
    paper: "#d4bd8c",
    floor: "#eddbaf",
    ink: "#493729",
    shade: "#776142",
    water: "#94a797",
    accent: "#913e2b",
  },
  minimal: {
    paper: "#ffffff",
    floor: "#ffffff",
    ink: "#32393d",
    shade: "#78838b",
    water: "#c2dce0",
    accent: "#ae563c",
  },
};
function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  const words = text
    .split(/\s+/)
    .flatMap((word) => word.match(new RegExp(`.{1,${max}}`, "gu")) ?? []);
  for (const word of words) {
    if ((line + " " + word).length > max && line) {
      lines.push(line);
      line = word;
    } else line += (line ? " " : "") + word;
  }
  if (line) lines.push(line);
  return lines;
}
const hatchCache = new WeakMap<
  Dungeon,
  Map<string, ReturnType<typeof hatchCenters>>
>();
export function bestRotation(d: Dungeon): number {
  let best = Infinity,
    angle = 0;
  const points = d.rooms.flatMap((r) => [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x, y: r.y + r.h },
    { x: r.x + r.w, y: r.y + r.h },
  ]);
  for (let deg = -90; deg <= 90; deg += 5) {
    const a = (deg * Math.PI) / 180,
      x = points.map((p) => p.x * Math.cos(a) - p.y * Math.sin(a)),
      y = points.map((p) => p.x * Math.sin(a) + p.y * Math.cos(a));
    const score = Math.max(
      (Math.max(...x) - Math.min(...x)) / 1085,
      (Math.max(...y) - Math.min(...y)) / 700,
    );
    if (score < best) {
      best = score;
      angle = deg;
    }
  }
  return angle;
}
export function renderDungeon(d: Dungeon, input: DrawingSettings): string {
  const s = { ...DEFAULT_DRAWING, ...input },
    base = PALETTES[s.style ?? "parchment"],
    color = (v: string | undefined, fallback: string) =>
      v && /^#[\da-f]{6}$/i.test(v) ? v : fallback;
  if (s.autoRotate) s.rotate = bestRotation(d);
  const font =
    s.font === "sans"
      ? "Arial,sans-serif"
      : s.font === "mono"
        ? "Consolas,monospace"
        : "Georgia,serif";
  const c = {
    ...base,
    ink: color(s.inkColor, base.ink),
    paper: color(s.paperColor, base.paper),
    floor: color(s.floorColor, base.floor),
    water: color(s.waterColor, base.water),
  };
  if (s.monochrome) {
    c.paper = "#fff";
    c.floor = "#fff";
    c.ink = "#151515";
    c.shade = "#555";
    c.water = "#c2c2c2";
    c.accent = "#333";
  }
  const stage = s.stage ?? 4,
    graph = s.view === "graph",
    ink = s.view === "ink",
    visible = d.rooms.filter(
      (r) =>
        (s.showSecrets || !r.secret) &&
        (!d.planner ||
          stage > 0 ||
          r.spaceType === "circulation" ||
          (d.program && r.access === "public") ||
          ["entry", "hall hub", "terminal encounter"].includes(r.motif ?? "")),
    ),
    ids = new Set(visible.map((r) => r.id));
  const geometry = dungeonGeometry(d, stage, s.showSecrets),
    path = geometry.path;
  const all = geometry.segments.flatMap((e) => [e.a, e.b]);
  const minX = Math.min(...all.map((p) => p.x)),
    minY = Math.min(...all.map((p) => p.y)),
    maxX = Math.max(...all.map((p) => p.x)),
    maxY = Math.max(...all.map((p) => p.y));
  const cx = (minX + maxX) / 2,
    cy = (minY + maxY) / 2,
    angle = ((s.rotate ?? 0) * Math.PI) / 180;
  const rotated = (p: Point) => ({
    x: (p.x - cx) * Math.cos(angle) - (p.y - cy) * Math.sin(angle),
    y: (p.x - cx) * Math.sin(angle) + (p.y - cy) * Math.cos(angle),
  });
  const rp = all.map(rotated),
    rw = Math.max(...rp.map((p) => p.x)) - Math.min(...rp.map((p) => p.x)),
    rh = Math.max(...rp.map((p) => p.y)) - Math.min(...rp.map((p) => p.y));
  const floating = ["floating", "tailed"].includes(s.notes ?? ""),
    legend = s.notes === "legend",
    top = s.showTitle ? 135 : 35,
    bottom = legend ? 235 : 65;
  const width = floating ? 770 : 1085,
    height = 900 - top - bottom,
    scale = Math.min(width / (rw + 5), height / (rh + 5)),
    tx = 600,
    ty = top + height / 2;
  const project = (p: Point) => {
    const q = rotated({ x: p.x + 0.5, y: p.y + 0.5 });
    return { x: tx + q.x * scale, y: ty + q.y * scale };
  };
  const gridSize = s.smallGrid ? 0.5 : 1,
    lineWidth = 0.15 * (s.lineWidth ?? 1);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" width="1200" height="900" role="img" aria-labelledby="map-title map-description">
<title id="map-title">${escapeXml(d.title)}</title><desc id="map-description">${d.planner?.chamberCount ?? d.rooms.length} rooms, ${new Set(d.rooms.map((r) => r.shape)).size} room shapes. Seed ${escapeXml(d.parameters.seed)}. ${escapeXml(s.view)} view.</desc>
<defs><clipPath id="floor-clip"><path d="${path}"/></clipPath><mask id="exterior" maskUnits="userSpaceOnUse" x="${minX - 5}" y="${minY - 5}" width="${maxX - minX + 10}" height="${maxY - minY + 10}"><rect x="${minX - 5}" y="${minY - 5}" width="${maxX - minX + 10}" height="${maxY - minY + 10}" fill="white"/><path d="${path}" fill="black"/></mask>
<pattern id="floor-grid" width="${gridSize}" height="${gridSize}" patternUnits="userSpaceOnUse"><path d="M${gridSize} 0H0V${gridSize}" fill="none" stroke="${c.shade}" stroke-width=".06" ${s.gridMode === "dotted" ? 'stroke-dasharray=".025 .14" stroke-linecap="round"' : s.gridMode === "dashed" ? 'stroke-dasharray=".15 .1"' : s.gridMode === "broken" ? 'stroke-dasharray=".3 .07 .09 .08"' : ""}/></pattern>
<pattern id="masonry" width="1.3" height=".9" patternUnits="userSpaceOnUse"><path d="M0 0H1.3M0 .45H1.3M.65 0V.45M0 .45V.9M1.3 .45V.9" stroke="${c.shade}" stroke-width=".05" fill="none"/></pattern>
<pattern id="stonework" width="1.4" height="1.2" patternUnits="userSpaceOnUse"><path d="M.08 .08L.68 .02.78 .48.05 .55ZM.86 .07L1.32 .15 1.28 .68.88 .56ZM.15 .67L.71 .63.65 1.12.04 1.05ZM.83 .78L1.34 .77 1.32 1.15.8 1.12Z" stroke="${c.shade}" stroke-width=".045" fill="none"/></pattern></defs>
<rect width="1200" height="900" fill="${c.paper}"/>
<g transform="translate(${f(tx)} ${f(ty)}) scale(${f(scale)}) rotate(${s.rotate ?? 0}) translate(${-cx} ${-cy})">`,
  ];
  if (ink && s.shading !== "none" && s.hatch > 0 && stage >= 4) {
    if (s.shading === "stone" || s.shading === "bricks")
      parts.push(
        `<path data-layer="hatching" d="${path}" fill="none" stroke="url(#${s.shading === "stone" ? "stonework" : "masonry"})" stroke-width="${1.2 + s.hatch * 2}" mask="url(#exterior)"/>`,
      );
    else {
      let fields = hatchCache.get(d);
      if (!fields) {
        fields = new Map();
        hatchCache.set(d, fields);
      }
      const fieldKey = String(s.showSecrets);
      let samples = fields.get(fieldKey);
      if (!samples) {
        const floor = s.showSecrets
          ? d.floor
          : [
              ...visible.flatMap(roomCells),
              ...d.connections
                .filter((e) => ids.has(e.from) && ids.has(e.to))
                .flatMap((e) => e.cells),
            ];
        samples = hatchCenters(
          floor,
          1,
          random(d.parameters.seed + ":hatchfield:3"),
          0.52,
        );
        fields.set(fieldKey, samples);
      }
      const lines: string[] = [],
        dots: string[] = [];
      for (const p of samples) {
        const rng = random(d.parameters.seed + ":brush:" + p.x + "," + p.y);
        if (rng() > s.hatch) continue;
        if (s.shading === "dots") {
          for (let j = 0; j < 5; j++)
            dots.push(
              `<circle cx="${f(p.x + (rng() - 0.5) * 0.6)}" cy="${f(p.y + (rng() - 0.5) * 0.6)}" r="${f(0.025 + rng() * 0.075)}"/>`,
            );
          continue;
        }
        const a = p.angle + (rng() - 0.5) * 2.3,
          len = 0.75 + rng() * 0.4,
          dx = Math.cos(a),
          dy = Math.sin(a);
        for (let j = -1; j <= 1; j++) {
          const px = p.x - dy * j * 0.21,
            py = p.y + dx * j * 0.21,
            l = len * (0.85 + rng() * 0.3),
            bend = (rng() - 0.5) * 0.11,
            thick = 0.05 + rng() * 0.02;
          const x1 = px - (dx * l) / 2,
            y1 = py - (dy * l) / 2,
            x2 = px + (dx * l) / 2,
            y2 = py + (dy * l) / 2;
          lines.push(
            `M${f(x1)} ${f(y1)}Q${f(px - dy * (bend + thick))} ${f(py + dx * (bend + thick))} ${f(x2)} ${f(y2)}Q${f(px - dy * (bend - thick))} ${f(py + dx * (bend - thick))} ${f(x1)} ${f(y1)}Z`,
          );
        }
      }
      parts.push(
        `<g data-layer="hatching" fill="${c.shade}" mask="url(#exterior)" opacity=".85"><path d="${lines.join("")}"/>${dots.join("")}</g>`,
      );
    }
  }
  parts.push(`<path d="${path}" fill="${c.floor}"/>`);
  const useColors: Record<string, string> = {
    "Terminal room": "#93a7b5",
    "Through room": "#74a99d",
    "Turning room": "#74a99d",
    "Offset room": "#74a99d",
    Junction: "#ba91ba",
    Corridor: "#d6b677",
    Passage: "#d6b677",
    Hall: "#d38a67",
  };
  if (d.program && s.showProgram && !graph)
    for (const r of visible) {
      parts.push(
        `<path data-use="${escapeXml(r.purpose ?? "")}" d="${polygonPath(roomPolygon(r))}" fill="${useColors[r.purpose ?? ""] ?? "#aab5bd"}" opacity=".24"/>`,
      );
    }
  if (d.program && (s.showComponents || stage === 1) && !graph)
    for (const r of visible)
      for (const part of r.components ?? []) {
        parts.push(
          `<rect data-component="${escapeXml(part.use)}" x="${part.x}" y="${part.y}" width="${part.w}" height="${part.h}" fill="none" stroke="${useColors[r.purpose ?? ""] ?? "#788b98"}" stroke-width=".09" stroke-dasharray=".3 .16" opacity=".9"/>`,
        );
      }
  if (s.showWater && stage >= 3 && d.water.length && !graph) {
    parts.push(
      `<g clip-path="url(#floor-clip)"><path data-layer="water" d="${waterPath(d)}" fill="${c.water}" opacity=".65"/>`,
    );
    const waves = d.water
      .filter((_, i) => i % 4 === 0)
      .map((p) => `M${p.x + 0.15} ${p.y + 0.55}q.15-.12 .3 0t.3 0`)
      .join("");
    parts.push(
      `<path d="${waves}" fill="none" stroke="${c.ink}" stroke-width=".025" opacity=".26"/></g>`,
    );
  }
  if (s.grid && !graph)
    parts.push(`<path d="${path}" fill="url(#floor-grid)" opacity=".75"/>`);
  if (s.shadows && ink && stage >= 4)
    parts.push(
      `<g clip-path="url(#floor-clip)"><path d="${path}" transform="translate(.2 .22)" fill="none" stroke="${c.ink}" stroke-width=".5" opacity=".13"/></g>`,
    );
  parts.push(
    `<path data-layer="walls" d="${path}" fill="none" stroke="${c.ink}" stroke-width="${lineWidth}" stroke-linejoin="round"/>`,
  );
  if (ink && stage >= 4)
    parts.push(
      `<path d="${path}" transform="translate(-.045 .035)" fill="none" stroke="${c.ink}" stroke-width=".025" opacity=".45"/>`,
    );
  if (graph) {
    for (const r of visible.filter((r) => r.curve))
      parts.push(
        `<polyline data-centerline="${r.id}" points="${curveSamples(r.curve!)
          .map((q) => `${q.x},${q.y}`)
          .join(
            " ",
          )}" fill="none" stroke="#397c76" stroke-width=".17" stroke-dasharray=".5 .25"/>`,
      );
    const colors = ["#b67e5c", "#6c9c98", "#a69c64", "#9383a6", "#8ca37c"];
    for (const r of visible)
      parts.push(
        `<path d="${polygonPath(roomPolygon(r))}" fill="${colors[(r.zone ?? 0) % 5]}" opacity=".23"/>`,
      );
    for (const e of d.connections) {
      if (
        stage === 0 ||
        (stage === 1 && e.kind === "loop") ||
        !ids.has(e.from) ||
        !ids.has(e.to)
      )
        continue;
      const points = e.path.map((p) => ({ x: p.x - 0.5, y: p.y - 0.5 }));
      parts.push(
        `<polyline points="${points.map((p) => `${p.x + 0.5},${p.y + 0.5}`).join(" ")}" fill="none" stroke="${e.kind === "loop" ? c.accent : "#397c76"}" stroke-width=".2" ${e.kind === "loop" ? 'stroke-dasharray=".5 .28"' : ""}/>`,
      );
    }
  } else if (stage >= (d.planner ? 2 : 1)) {
    for (const door of d.doors) {
      const e = d.connections[door.connection];
      if (d.program) {
        if (
          door !== d.doors.find((q) => q.connection === e.id) ||
          !ids.has(e.from) ||
          !ids.has(e.to)
        )
          continue;
        if (e.curves || e.type==='angled' || e.type==='return') {
          const openings=d.doors.filter(q=>q.connection===e.id);
          parts.push(`<g data-door="arch" fill="none" stroke="${e.kind==='loop'?c.accent:c.ink}" stroke-width=".1">${openings.map((q,i)=>`<g transform="translate(${f(q.x)} ${f(q.y)}) rotate(${Math.atan2(q.normal.y,q.normal.x)*180/Math.PI+90})"><path d="M-1-.23V.23M1-.23V.23"/>${i===0 && e.kind==='loop'?'<path data-return="true" d="M-.7 0H.7" stroke-dasharray=".18 .12"/>':''}</g>`).join('')}</g>`);
          continue;
        }
        const other =
          d.doors.find((q) => q.connection === e.id && q.room !== door.room) ??
          door;
        const mid = { x: (door.x + other.x) / 2, y: (door.y + other.y) / 2 },
          turn =
            (Math.atan2(door.normal.y, door.normal.x) * 180) / Math.PI + 90;
        parts.push(
          `<g data-door="arch" transform="translate(${f(mid.x)} ${f(mid.y)}) rotate(${turn})" fill="none" stroke="${e.kind === "loop" ? c.accent : c.ink}" stroke-width=".1"><path d="M-1-.23V.23M1-.23V.23"/>${e.kind === "loop" ? '<path data-return="true" d="M-.7 0H.7" stroke-dasharray=".18 .12"/>' : ""}</g>`,
        );
        continue;
      }
      if (
        (stage === 1 && e.kind === "loop") ||
        !ids.has(e.from) ||
        !ids.has(e.to)
      )
        continue;
      const turn = door.normal
          ? (Math.atan2(door.normal.y, door.normal.x) * 180) / Math.PI + 90
          : door.direction % 2 === 0
            ? 0
            : 90,
        k = door.kind;
      let symbol =
        k === "open"
          ? ""
          : k === "arch"
            ? '<path d="M-.43-.23V.23M.43-.23V.23"/>'
            : k === "secret"
              ? '<path d="M-.35-.1Q.25-.42.25-.12T-.2 .15Q-.2 .4.35 .12"/>'
              : k === "steps"
                ? '<path d="M-.45-.3H.45M-.35-.1H.35M-.25 .1H.25M-.15 .3H.15"/>'
                : k === "portcullis" || k === "barred"
                  ? '<path d="M-.45 0H.45M-.3-.25V.25M0-.25V.25M.3-.25V.25"/>'
                  : `<rect x="-.45" y="-.13" width=".9" height=".26" fill="${c.floor}"/>${k === "locked" ? '<circle r=".075" fill="currentColor"/>' : ""}`;
      parts.push(
        `<g data-door="${k}" transform="translate(${f(door.x)} ${f(door.y)}) rotate(${turn}) scale(${e.width / 0.9} 1)" stroke="${c.ink}" color="${c.ink}" stroke-width=".09" fill="none">${symbol}</g>`,
      );
    }
  }
  if (stage >= 3 && !graph)
    for (const prop of d.props)
      if (
        ids.has(prop.room) &&
        (["stairs-up", "stairs-down"].includes(prop.kind)
          ? s.showExits
          : s.showProps)
      )
        parts.push(propSymbol(prop, c.ink, c.floor));
  if (s.showExits && stage >= 3 && !graph)
    for (const stair of d.stairs ?? []) {
      if (!ids.has(stair.room)) continue;
      const curve = {
        kind: "arc" as const,
        center: stair.center,
        radius: stair.innerRadius + stair.width / 2,
        start: stair.start,
        sweep: stair.sweep,
      };
      const outline = curveOutline(curve, stair.width);
      const treads = Array.from({ length: stair.treads + 1 }, (_, i) => {
        const a = stair.start + (stair.sweep * i) / stair.treads,
          ux = Math.cos(a),
          uy = Math.sin(a);
        return `M${stair.center.x + ux * stair.innerRadius} ${stair.center.y + uy * stair.innerRadius}L${stair.center.x + ux * (stair.innerRadius + stair.width)} ${stair.center.y + uy * (stair.innerRadius + stair.width)}`;
      }).join("");
      parts.push(
        `<g data-stair="${stair.direction}" stroke="${c.ink}" stroke-width=".065" fill="none"><path d="M${outline.map((q) => `${q.x},${q.y}`).join("L")}Z"/><path d="${treads}"/></g>`,
      );
    }
  if (s.route && stage >= 2)
    parts.push(
      `<polyline data-layer="route" points="${d.route.map((p) => `${p.x + 0.5},${p.y + 0.5}`).join(" ")}" fill="none" stroke="${c.accent}" stroke-width=".24" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`,
    );
  for (const r of visible) {
    const roomPath = polygonPath(roomPolygon(r));
    if (s.selectedRoom === r.id)
      parts.push(
        `<path d="${roomPath}" fill="${c.accent}" fill-opacity=".12" stroke="${c.accent}" stroke-width=".16" stroke-dasharray=".4 .2"/>`,
      );
    parts.push(
      `<path data-room="${r.id}" d="${roomPath}" fill="none" stroke="none" pointer-events="all" style="cursor:pointer"><title>${escapeXml(r.role ?? "Room")} · ${r.shape}</title></path>`,
    );
    if (
      (graph ||
        s.notes === "numbers" ||
        (s.notes !== "off" &&
          d.notes.some((n) => n.room === r.id && n.visible))) &&
      r.spaceType !== "circulation"
    ) {
      const largest = r.components?.reduce((a, b) =>
          a.w * a.h > b.w * b.h ? a : b,
        ),
        q =
          d.program && largest
            ? {
                x: largest.x + largest.w / 2 - 0.5,
                y: largest.y + largest.h / 2 - 0.5,
              }
            : center(r),
        stair =
          s.showExits && stage >= 3
            ? d.stairs?.find((v) => v.room === r.id)
            : undefined,
        y =
          q.y +
          0.5 +
          (stair
            ? stair.direction === "down"
              ? 1.2
              : -1.2
            : r.id === 0 || r.id === d.exitRoom
              ? -1.15
              : 0);
      if (d.program && s.showProgram) {
        const words = wrap(r.purpose ?? "", 12).slice(0, 2),
          baseY = q.y + 0.5 - (words.length === 2 ? 0.65 : 0.35);
        parts.push(
          `<g data-purpose-label="${r.id}" transform="rotate(${-(s.rotate ?? 0)} ${q.x + 0.5} ${q.y + 0.5})" font-family="${font}" text-anchor="middle" fill="${c.ink}" pointer-events="none"><text x="${q.x + 0.5}" y="${baseY - 0.45}" font-size=".52" opacity=".65">${r.label ?? r.id + 1}${r.id === 0 ? " · ENTRY" : r.id === d.exitRoom ? " · GOAL" : ""}</text>${words.map((word, i) => `<text x="${q.x + 0.5}" y="${baseY + 0.4 + i * 0.7}" font-size=".64" font-weight="600" stroke="${c.floor}" stroke-width=".035" paint-order="stroke">${escapeXml(word)}</text>`).join("")}</g>`,
        );
      } else
        parts.push(
          `<text transform="rotate(${-(s.rotate ?? 0)} ${q.x + 0.5} ${y})" x="${q.x + 0.5}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-family="${font}" font-style="italic" font-size="${graph ? 1.15 : 1.05}" fill="${c.ink}" stroke="none" pointer-events="none">${r.label ?? r.id + 1}${r.secret ? "*" : ""}</text>`,
        );
    }
  }
  parts.push("</g>");
  if (s.showTitle) {
    parts.push(
      `<text x="600" y="57" text-anchor="middle" font-family="${font}" font-size="${Math.min(35, 1050 / Math.max(1, d.title.length * 0.58))}" font-weight="bold" fill="${c.ink}">${escapeXml(d.title)}</text>`,
    );
    for (const [i, line] of wrap(d.story, 105).slice(0, 3).entries())
      parts.push(
        `<text x="600" y="${85 + i * 18}" text-anchor="middle" font-family="${font}" font-size="15" font-style="italic" fill="${c.ink}" opacity=".8">${escapeXml(line)}</text>`,
      );
    if (d.program && s.showProgram && !graph) {
      const legend = [
        ["Terminal", "#93a7b5"],
        ["Through / turn / offset", "#74a99d"],
        ["Junction", "#ba91ba"],
        ["Gallery", "#d6b677"],
        ["Hall", "#d38a67"],
      ];
      parts.push(
        `<g font-family="Arial,sans-serif" font-size="11" fill="${c.ink}">${legend.map(([label, color], i) => `<rect x="${235 + i * 155}" y="105" width="10" height="10" rx="2" fill="${color}"/><text x="${250 + i * 155}" y="114">${label}</text>`).join("")}</g>`,
      );
    }
  }
  const notes = d.notes.filter((n) => n.visible && ids.has(n.room));
  if (floating) {
    const byX = [...notes].sort(
        (a, b) =>
          project(center(d.rooms[a.room])).x -
          project(center(d.rooms[b.room])).x,
      ),
      middle = Math.ceil(byX.length / 2),
      sides = [byX.slice(0, middle), byX.slice(middle)];
    for (let side = 0; side < 2; side++) {
      const list = sides[side].sort(
        (a, b) =>
          project(center(d.rooms[a.room])).y -
          project(center(d.rooms[b.room])).y,
      );
      for (const [i, n] of list.entries()) {
        const slot = Math.min(140, (height - 40) / Math.max(1, list.length)),
          lineHeight = Math.max(13, (s.fontSize ?? 15) + 2);
        const pos = n.position ?? {
          x: side ? 1000 : 20,
          y: top + 20 + i * slot,
        };
        const allLines = wrap(
            `${n.room + 1}. ${n.text}`,
            Math.floor(160 / ((s.fontSize ?? 15) * 0.62)),
          ),
          maxLines = Math.max(1, Math.floor((slot - 22) / lineHeight)),
          lines = allLines.slice(0, maxLines);
        if (allLines.length > maxLines)
          lines[lines.length - 1] = lines.at(-1)!.slice(0, -1) + "…";
        const h = lines.length * lineHeight + 17,
          target = project(center(d.rooms[n.room]));
        if (s.notes === "tailed")
          parts.push(
            `<path d="M${side ? pos.x : pos.x + 180} ${pos.y + h / 2}L${f(target.x)} ${f(target.y)}" stroke="${c.shade}" stroke-width=".7" fill="none" opacity=".7"/>`,
          );
        parts.push(
          `<g data-note="${n.room}" style="cursor:move"><title>${escapeXml(n.text)}</title><clipPath id="note-clip-${n.room}"><rect x="${pos.x + 5}" y="${pos.y}" width="170" height="${h}"/></clipPath><rect x="${pos.x}" y="${pos.y}" width="180" height="${h}" rx="4" fill="${c.paper}" stroke="${c.shade}" stroke-width=".9"/><g clip-path="url(#note-clip-${n.room})">${lines.map((line, j) => `<text x="${pos.x + 10}" y="${pos.y + 20 + j * lineHeight}" font-family="${font}" font-size="${s.fontSize}" fill="${c.ink}">${escapeXml(line)}</text>`).join("")}</g></g>`,
        );
      }
    }
  } else if (legend) {
    const columns = notes.length > 18 ? 4 : 3,
      rows = Math.ceil(notes.length / columns),
      spacing = Math.min(42, 170 / Math.max(1, rows));
    for (const [i, n] of notes.entries()) {
      const col = i % columns,
        row = Math.floor(i / columns),
        x = 40 + (col * 1120) / columns,
        y = 680 + row * spacing;
      parts.push(
        `<text data-legend-note="${n.room}" x="${x}" y="${y}" font-family="${font}" font-size="${Math.min(13, spacing - 2)}" fill="${c.ink}"><title>${escapeXml(n.text)}</title><tspan font-weight="bold">${n.room + 1}. ${escapeXml(d.rooms[n.room].role ?? "Chamber")}</tspan>${
          spacing > 30
            ? wrap(n.text, columns === 4 ? 38 : 51)
                .slice(1, 2)
                .map(
                  (line) =>
                    `<tspan x="${x}" dy="16">${escapeXml(line)}…</tspan>`,
                )
                .join("")
            : ""
        }</text>`,
      );
    }
  }
  parts.push(
    `<path d="M40 853H1160" stroke="${c.shade}" stroke-width=".6" opacity=".4"/><g font-family="Arial,sans-serif" font-size="12" fill="${c.ink}" opacity=".8"><text x="40" y="878">${d.planner?.chamberCount ?? d.rooms.length} ROOMS · ${d.connections.filter((e) => e.kind === "loop").length} LOOPS · ${d.program ? "SPATIAL PROGRAM · 1 SQUARE = 1 TILE" : escapeXml(d.parameters.theme ?? "temple").toUpperCase() + " / " + escapeXml(d.parameters.layout ?? "axial").toUpperCase()}</text><text x="1160" y="878" text-anchor="end">SEED ${escapeXml(d.parameters.seed.slice(0, 35))} · 2D DUNGEON GENERATOR</text></g></svg>`,
  );
  return parts.join("\n");
}
