import clipping from "polygon-clipping";
import type { Polygon } from "polygon-clipping";
import { polygonArea } from "./planner.ts";

// Search polygons are immutable. Reuse their broad-phase bounds; exact clipping still decides overlap.
const boxes = new WeakMap<
  Polygon,
  { left: number; top: number; right: number; bottom: number }
>();
function bounds(p: Polygon) {
  let box = boxes.get(p);
  if (!box) {
    box = {
      left: Infinity,
      top: Infinity,
      right: -Infinity,
      bottom: -Infinity,
    };
    for (const ring of p)
      for (const [x, y] of ring) {
        box.left = Math.min(box.left, x);
        box.top = Math.min(box.top, y);
        box.right = Math.max(box.right, x);
        box.bottom = Math.max(box.bottom, y);
      }
    boxes.set(p, box);
  }
  return box;
}
export function overlapArea(a: Polygon, b: Polygon): number {
  const x = bounds(a),
    y = bounds(b);
  if (
    x.right <= y.left ||
    y.right <= x.left ||
    x.bottom <= y.top ||
    y.bottom <= x.top
  )
    return 0;
  return polygonArea(clipping.intersection(a, b));
}
