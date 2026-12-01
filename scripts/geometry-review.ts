import type { Dungeon } from "../src/types.ts";
import { dungeonGeometry } from "../src/geometry.ts";

/** Geometry-only acceptance view: the exact floor, its tile metric, no room labels or symbols. */
export function geometryReview(d: Dungeon): string {
  const g = dungeonGeometry(d),
    points = g.segments.flatMap((e) => [e.a, e.b]);
  const left = Math.min(...points.map((p) => p.x)),
    right = Math.max(...points.map((p) => p.x)),
    top = Math.min(...points.map((p) => p.y)),
    bottom = Math.max(...points.map((p) => p.y));
  const w = right - left,
    h = bottom - top,
    turn =
      Math.min(1100 / (h + 4), 760 / (w + 4)) >
      Math.min(1100 / (w + 4), 760 / (h + 4))
        ? 90
        : 0;
  const scale = Math.min(
    1100 / ((turn ? h : w) + 4),
    760 / ((turn ? w : h) + 4),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="white"/>
  <defs><clipPath id="floor"><path d="${g.path}"/></clipPath><pattern id="tiles" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#a2a8ad" stroke-width=".045" stroke-dasharray=".14 .1"/></pattern></defs>
  <g transform="translate(600 430) scale(${scale}) rotate(${turn}) translate(${-(left + right) / 2} ${-(top + bottom) / 2})"><path d="${g.path}" fill="url(#tiles)"/><path d="${g.path}" fill="none" stroke="#28323a" stroke-width=".14" stroke-linejoin="miter"/></g>
  <text x="55" y="854" font-family="Arial,sans-serif" font-size="15" fill="#35434d">SEED ${d.parameters.seed.replace(/[^a-zA-Z0-9_-]/g, "")} · ${d.planner?.chamberCount ?? d.rooms.length} ROOMS + ${d.program?.evaluation.passages ?? 0} PASSAGES · ONE SQUARE = ONE TILE</text>
  <text x="1145" y="854" text-anchor="end" font-family="Arial,sans-serif" font-size="13" fill="#65737d">GEOMETRY REVIEW</text></svg>`;
}
