import test from "node:test";
import assert from "node:assert/strict";
import {
  diagonalReturnCandidates,
  semicircleCandidates,
  auditExtendedRoute,
} from "../src/connection-candidates.ts";
import { curvePoint, curveTangent, curveLength } from "../src/curves.ts";
import { connectionPolygons } from "../src/connection-geometry.ts";
import type { Connection, Point } from "../src/types.ts";

test("45-degree connectors preserve normal leads, half-grid anchors and short travel in eight orientations", () => {
  for (const mirror of [-1, 1])
    for (let turn = 0; turn < 4; turn++) {
      const rotate = (x: number, y: number): Point => {
        y *= mirror;
        for (let i = 0; i < turn; i++) [x, y] = [-y, x];
        return { x, y };
      };
      const a = {
        point: rotate(0, 0),
        normal: rotate(1, 0),
        bay: "center" as const,
      };
      for (const b of [
        { point: rotate(7, 3), normal: rotate(-1, 0), bay: "center" as const },
        { point: rotate(5, 5), normal: rotate(0, -1), bay: "center" as const },
      ]) {
        const routes = diagonalReturnCandidates(a, b);
        assert.ok(routes.length > 0 && routes.length <= 3);
        for (const route of routes) {
          const e = {
            ...route,
            id: 0,
            from: 0,
            to: 1,
            type: "return",
            kind: "loop",
            width: 2,
            cells: [],
          } as Connection;
          assert.deepEqual(auditExtendedRoute(e, 12), []);
          assert.ok(route.quality.length < 10);
          const first = route.path[0],
            next = route.path[1];
          assert.ok(
            (next.x - first.x) * a.normal.x + (next.y - first.y) * a.normal.y >
              0,
          );
          const broken = structuredClone(e);
          broken.path[1].x += 0.25;
          assert.ok(auditExtendedRoute(broken, 12).length > 0);
          const metric = structuredClone(e);
          metric.quality.length -= 1;
          assert.ok(auditExtendedRoute(metric, 12).length > 0);
        }
      }
      assert.equal(
        diagonalReturnCandidates(a, { ...a, point: rotate(0, 6) }).length,
        0,
      );
      assert.equal(
        diagonalReturnCandidates(a, {
          ...a,
          normal: rotate(-1, 0),
          point: rotate(30, 4),
        }).length,
        0,
      );
    }
});

test("half-circles join same-facing doors with tangent constant-width arcs and bounded tile metrics", () => {
  for (const mirror of [-1, 1])
    for (let turn = 0; turn < 4; turn++) {
      const rotate = (x: number, y: number): Point => {
        y *= mirror;
        for (let i = 0; i < turn; i++) [x, y] = [-y, x];
        return { x, y };
      };
      const a = {
        point: rotate(0, 0),
        normal: rotate(1, 0),
        bay: "center" as const,
      };
      const b = {
        point: rotate(0.5, 6),
        normal: rotate(1, 0),
        bay: "center" as const,
      };
      const routes = semicircleCandidates(a, b);
      assert.ok(routes.length > 0);
      for (const route of routes) {
        const e = {
          ...route,
          id: 0,
          from: 0,
          to: 1,
          type: "curved",
          kind: "loop",
          width: 2,
          cells: [],
        } as Connection;
        assert.deepEqual(auditExtendedRoute(e, 12), []);
        const arc = route.curves![1];
        assert.equal(arc.kind, "arc");
        if (arc.kind !== "arc") continue;
        const ring = connectionPolygons(e)[1][0];
        for (const [x, y] of ring)
          assert.ok(
            [arc.radius - 1, arc.radius + 1].some(
              (r) =>
                Math.abs(Math.hypot(x - arc.center.x, y - arc.center.y) - r) <
                1e-6,
            ),
          );
        for (let i = 1; i < 3; i++) {
          const u = curveTangent(route.curves![i - 1], 1),
            v = curveTangent(route.curves![i], 0);
          assert.ok(u.x * v.x + u.y * v.y > 0.999999);
          const p = curvePoint(route.curves![i - 1], 1),
            q = curvePoint(route.curves![i], 0);
          assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 1e-6);
        }
        assert.ok(
          Math.abs(
            route.curves!.reduce((s, c) => s + curveLength(c), 0) -
              2 -
              route.quality.length,
          ) < 1e-6,
        );
        const broken = structuredClone(e);
        if (broken.curves![1].kind === "arc")
          broken.curves![1].sweep = Math.PI / 2;
        assert.ok(auditExtendedRoute(broken, 12).length > 0);
        const bad = structuredClone(e);
        bad.quality.detourRatio = 1;
        assert.ok(auditExtendedRoute(bad, 12).length > 0);
      }
      assert.equal(
        semicircleCandidates(a, { ...b, normal: rotate(-1, 0) }).length,
        0,
      );
      assert.equal(
        semicircleCandidates(a, { ...b, point: rotate(0, 20) }).length,
        0,
      );
      assert.equal(
        semicircleCandidates(a, { ...b, point: rotate(0, 6.5) }).length,
        0,
      );
    }
});
