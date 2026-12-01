import test from "node:test";
import assert from "node:assert/strict";
import { overlapArea } from "../src/search-geometry.ts";
import { rectPolygon } from "../src/geometry.ts";

test("search broad phase preserves exact overlap at concave recesses, touching walls and oblique boundaries", () => {
  const l = [
    [
      [0, 0],
      [6, 0],
      [6, 2],
      [2, 2],
      [2, 6],
      [0, 6],
      [0, 0],
    ],
  ] as [number, number][][];
  assert.equal(
    overlapArea(l, rectPolygon(3, 3, 2, 2)),
    0,
    "overlapping bounds do not mean overlapping L-room floors",
  );
  assert.equal(
    overlapArea(l, rectPolygon(6, 0, 2, 2)),
    0,
    "a shared boundary has no overlap area",
  );
  assert.equal(overlapArea(l, rectPolygon(1, 1, 2, 2)), 3);
  const triangle = [
    [
      [0, 0],
      [4, 0],
      [0, 4],
      [0, 0],
    ],
  ] as [number, number][][];
  assert.equal(overlapArea(triangle, rectPolygon(0, 0, 2, 2)), 4);
  assert.equal(overlapArea(triangle, rectPolygon(2, 0, 2, 2)), 2);
  assert.equal(overlapArea(triangle, rectPolygon(20, 20, 2, 2)), 0);
});
