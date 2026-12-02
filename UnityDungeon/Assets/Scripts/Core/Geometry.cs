using System;
using System.Collections.Generic;
using System.Linq;
using Clipper2Lib;

namespace DungeonGen.Core
{
    public static class G
    {
        public static PathD Path(IEnumerable<V> points) => new PathD(points.Select(p => new PointD(p.x, p.y)));
        public static PathsD Paths(IEnumerable<Ring> rings) => new PathsD(rings.Select(r => Path(r.points)));
        public static List<Ring> Rings(PathsD paths) => paths.Select(p => new Ring(p.Select(v => new V(v.x, v.y)))).ToList();
        public static Rect Bounds(IEnumerable<V> points)
        {
            var a = points.ToArray();
            double x = a.Min(p => p.x), y = a.Min(p => p.y);
            return new Rect(x, y, a.Max(p => p.x) - x, a.Max(p => p.y) - y);
        }
        public static PathsD RectPoly(Rect r) => new PathsD { new PathD { new PointD(r.x, r.y), new PointD(r.x + r.w, r.y), new PointD(r.x + r.w, r.y + r.h), new PointD(r.x, r.y + r.h) } };
        public static double Area(PathsD p) => Math.Abs(Clipper.Area(p));
        public static PathsD Union(PathsD p) => Clipper.Union(p, new PathsD(), FillRule.NonZero, 4);
        public static bool BoxesOverlap(Rect a, Rect b, double gap = 0) => !(a.x + a.w + gap <= b.x + 1e-6 || b.x + b.w + gap <= a.x + 1e-6 || a.y + a.h + gap <= b.y + 1e-6 || b.y + b.h + gap <= a.y + 1e-6);
        public static double Overlap(PathsD a, PathsD b)
        {
            if (!BoxesOverlap(Bounds(a.SelectMany(r => r).Select(p => new V(p.x, p.y))), Bounds(b.SelectMany(r => r).Select(p => new V(p.x, p.y)))))
                return 0;
            return Area(Clipper.Intersect(a, b, FillRule.NonZero, 4));
        }
        public static PathsD Stroke(List<V> p, double width) => Clipper.InflatePaths(new PathsD { Path(p) }, width / 2, JoinType.Miter, EndType.Butt, 2, 4, .02);
        public static bool InRing(V p, IReadOnlyList<V> r)
        {
            bool inside = false;
            for (int i = 0, j = r.Count - 1; i < r.Count; j = i++)
            {
                var a = r[i];
                var b = r[j];
                if ((a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x)
                    inside = !inside;
            }
            return inside;
        }
        public static bool Inside(V p, IEnumerable<Ring> rings)
        {
            bool yes = false;
            foreach (var ring in rings)
            if (InRing(p, ring.points))
                yes = !yes;
            return yes;
        }
        public static double SegmentDistance(V p, V a, V b)
        {
            var d = b - a;
            double t = Math.Max(0, Math.Min(1, V.Dot(p - a, d) / Math.Max(1e-12, V.Dot(d, d))));
            return V.Distance(p, a + d * t);
        }
        public static bool Walkable(V p, List<Ring> floor, double radius = .28125)
        {
            if (!Inside(p, floor))
                return false;
            foreach (var r in floor)
            for (int i = 0; i < r.points.Count; i++)
            if (SegmentDistance(p, r.points[i], r.points[(i + 1) % r.points.Count]) < radius - 1e-6)
                return false;
            return true;
        }
        public static bool SpacesClear(Room a, Room b, double gap = .5)
        {
            if (!BoxesOverlap(a.Bounds, b.Bounds, gap))
                return true;
            var aa = a.components.Count > 0 ? a.components : new List<Rect> { a.Bounds };
            var bb = b.components.Count > 0 ? b.components : new List<Rect> { b.Bounds };
            return aa.All(p => bb.All(q => !BoxesOverlap(p, q, gap)));
        }
        public static double Length(IReadOnlyList<V> p)
        {
            double n = 0;
            for (int i = 1; i < p.Count; i++)
                n += V.Distance(p[i - 1], p[i]);
            return n;
        }
        public static List<V> Route(Map m, V start, V end, double radius = .28125)
        {
            var box = Bounds(m.floor.SelectMany(r => r.points));
            int left = (int)Math.Floor(box.x * 2) - 1, top = (int)Math.Floor(box.y * 2) - 1, w = (int)Math.Ceiling(box.w * 2) + 4, h = (int)Math.Ceiling(box.h * 2) + 4;
            var walk = new bool[w * h];
            int first = -1, last = -1;
            double firstD = double.MaxValue, lastD = double.MaxValue;
            for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int i = y * w + x;
                var p = new V((left + x) * .5, (top + y) * .5);
                if (!(walk[i] = Walkable(p, m.floor, radius)))
                    continue;
                double a = V.Distance(p, start), b = V.Distance(p, end);
                if (a < firstD)
                {
                    firstD = a;
                    first = i;
                }
                if (b < lastD)
                {
                    lastD = b;
                    last = i;
                }
            }
            if (first < 0 || last < 0)
                return new List<V>();
            var previous = Enumerable.Repeat(-2, walk.Length).ToArray();
            previous[first] = -1;
            var q = new Queue<int>();
            q.Enqueue(first);
            while (q.Count > 0)
            {
                int id = q.Dequeue();
                if (id == last)
                    break;
                foreach (int d in new[] { -1, 1, -w, w })
                {
                    int j = id + d;
                    if (j < 0 || j >= walk.Length || ((d == 1 || d == -1) && Math.Abs(j % w - id % w) > 1) || !walk[j] || previous[j] != -2)
                        continue;
                    previous[j] = id;
                    q.Enqueue(j);
                }
            }
            if (previous[last] == -2)
                return new List<V>();
            var route = new List<V>();
            for (int i = last; i >= 0; i = previous[i])
                route.Add(new V((left + i % w) * .5, (top + i / w) * .5));
            route.Reverse();
            return route;
        }
    }
}
