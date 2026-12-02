using System;
using System.Collections.Generic;
using System.Linq;

namespace DungeonGen.Core
{
    public static class ConnectionRoutes
    {
        static bool OnHalf(double n) => Math.Abs(n * 2 - Math.Round(n * 2)) < 1e-6;
        static bool Cardinal(Port p) => Math.Abs(p.normal.Length - 1) < 1e-6 && Math.Abs(p.normal.x - Math.Round(p.normal.x)) < 1e-6 && Math.Abs(p.normal.y - Math.Round(p.normal.y)) < 1e-6 && OnHalf(p.point.x) && OnHalf(p.point.y);
        static Link Make(Port a, Port b, List<V> path, string type) => new Link { a = a, b = b, path = path, type = type, loop = true };
        public static List<Link> Orthogonal(Port a, Port b, double maxLength)
        {
            var result = new List<Link>();
            if (!Cardinal(a) || !Cardinal(b))
                return result;
            var u = a.normal;
            var v = -b.normal;
            var delta = b.point - a.point;
            double forward = V.Dot(delta, u), side = V.Cross(u, delta), dot = V.Dot(a.normal, b.normal);
            var paths = new List<List<V>>();
            if (dot < -.999 && forward >= .5)
            {
                if (Math.Abs(side) < 1e-6)
                    paths.Add(new List<V> { a.point, b.point });
                else if (forward >= 4 && Math.Abs(side) >= 2)
                foreach (double f in new[] { .5, .33, .67 })
                {
                    double lead = Rng.Half(forward * f);
                    if (lead < 1.5 || forward - lead < 1.5)
                        continue;
                    paths.Add(new List<V> { a.point, a.point + u * lead, b.point - u * (forward - lead), b.point });
                }
            }
            else if (Math.Abs(dot) < 1e-6 && forward >= 1.5 && V.Dot(delta, v) >= 1.5)
                paths.Add(new List<V> { a.point, a.point + u * forward, b.point });
            foreach (var path in paths)
            {
                double len = G.Length(path);
                if (len > maxLength + 1e-6 || len / delta.Length > 1.45 || path.Any(p => !OnHalf(p.x) || !OnHalf(p.y)))
                    continue;
                path[0] = a.point - a.normal;
                path[path.Count - 1] = b.point - b.normal;
                result.Add(Make(a, b, path, path.Count == 2 ? "straight" : path.Count == 3 ? "turn" : "offset"));
            }
            return result;
        }
        public static List<Link> Quarter(Port a, Port b, double maxLength)
        {
            var output = new List<Link>();
            if (!Cardinal(a) || !Cardinal(b) || Math.Abs(V.Dot(a.normal, b.normal)) > 1e-6)
                return output;
            var u = a.normal;
            var v = -b.normal;
            var d = b.point - a.point;
            double approach = V.Dot(d, u), departure = V.Dot(d, v), turn = Math.Sign(V.Cross(u, v));
            if (approach < 2.5 || departure < 2.5 || d.Length > maxLength)
                return output;
            for (double r = Math.Min(6, Math.Floor((Math.Min(approach, departure) - .5) * 2) / 2); r >= 2; r -= .5)
            {
                double len = approach + departure + (Math.PI / 2 - 2) * r;
                if (len > maxLength || len / d.Length > 1.35)
                    continue;
                var start = a.point + u * (approach - r);
                var center = start + v * r;
                double angle = Math.Atan2(start.y - center.y, start.x - center.x);
                var p = new List<V> { a.point - u, start };
                int segments = Math.Max(8, (int)Math.Ceiling(Math.PI * r / 2 / .35));
                for (int i = 1; i <= segments; i++)
                {
                    double t = angle + turn * Math.PI / 2 * i / segments;
                    p.Add(center + new V(Math.Cos(t), Math.Sin(t)) * r);
                }
                p.Add(b.point - b.normal);
                output.Add(Make(a, b, p, "quarter-circle"));
            }
            return output;
        }
        public static List<Link> Diagonal(Port a, Port b, double maxLength)
        {
            var output = new List<Link>();
            if (!Cardinal(a) || !Cardinal(b) || (b.point - a.point).Length > maxLength)
                return output;
            var u = a.normal;
            var v = -b.normal;
            var delta = b.point - a.point;
            foreach (var d in new[] { new V(1, 1), new V(1, -1), new V(-1, 1), new V(-1, -1) })
            {
                if (V.Dot(u, d) < .99 || V.Dot(v, d) < .99)
                    continue;
                foreach (double lead in new[] { 1.5, 2, 2.5, 3, 3.5, 4 })
                {
                    var rest = delta - u * lead;
                    double det = V.Cross(d, v), span = V.Cross(rest, v) / det, tail = V.Cross(d, rest) / det;
                    if (span < 1.5 || tail < 1.5 || !OnHalf(span) || !OnHalf(tail))
                        continue;
                    double len = lead + Math.Sqrt(2) * span + tail;
                    if (len > maxLength + 1e-6 || len / delta.Length > 1.35)
                        continue;
                    output.Add(Make(a, b, new List<V> { a.point - u, a.point + u * lead, b.point + b.normal * tail, b.point - b.normal }, "diagonal"));
                }
            }
            return output.OrderBy(e => e.Length).Take(3).ToList();
        }
        public static List<Link> Semicircle(Port a, Port b, double maxLength)
        {
            var output = new List<Link>();
            if (!Cardinal(a) || !Cardinal(b) || V.Dot(a.normal, b.normal) < .999999)
                return output;
            var u = a.normal;
            var normal = new V(-u.y, u.x);
            var offset = b.point - a.point;
            double lateral = V.Dot(offset, normal), advance = V.Dot(offset, u), r = Math.Abs(lateral) / 2;
            if (r < 2 || r > 6 || !OnHalf(r) || offset.Length > maxLength)
                return output;
            foreach (double clear in new[] { .5, 1, 1.5 })
            {
                double lead = Math.Max(0, advance) + clear, tail = Math.Max(0, -advance) + clear, len = lead + Math.PI * r + tail;
                if (len > maxLength || len / offset.Length > 1.85)
                    continue;
                var start = a.point + u * lead;
                var center = start + normal * (lateral / 2);
                double angle = Math.Atan2(start.y - center.y, start.x - center.x);
                var p = new List<V> { a.point - u, start };
                int count = Math.Max(16, (int)Math.Ceiling(Math.PI * r / .35));
                for (int i = 1; i <= count; i++)
                {
                    double t = angle + Math.Sign(lateral) * Math.PI * i / count;
                    p.Add(center + new V(Math.Cos(t), Math.Sin(t)) * r);
                }
                p.Add(b.point - b.normal);
                output.Add(Make(a, b, p, "semicircle"));
            }
            return output;
        }
        public static bool Available(int id, Port port, List<Link> links) => !links.Any(e => e.from == id && V.Distance(e.a.point, port.point) < 2.9 || e.to == id && V.Distance(e.b.point, port.point) < 2.9);
        public static bool Flow(Room room, Port port, List<Link> links)
        {
            var existing = links.Where(e => !e.loop && (e.from == room.Id || e.to == room.Id)).Select(e => e.from == room.Id ? e.a : e.b).ToList();
            if (existing.Count == 0)
                return true;
            if (room.spec.spatial.circulation == "gallery")
            {
                bool Side(Port p) => room.Bounds.h > room.Bounds.w ? Math.Abs(p.normal.x) > .9 : Math.Abs(p.normal.y) > .9;
                var served = existing.Where(Side).ToList();
                return !Side(port) || served.Count != 1 || V.Dot(served[0].normal, port.normal) < -.99;
            }
            if (room.spec.access == "private")
                return false;
            if (existing.Count == 1)
            {
                double dot = V.Dot(existing[0].normal, port.normal);
                if (room.spec.spatial.doorRelation == "opposed")
                    return dot < -.99;
                if (room.spec.spatial.doorRelation == "orthogonal")
                    return Math.Abs(dot) < .01;
            }
            var faces = existing.Select(e => e.normal.ToString()).Distinct().ToList();
            return faces.Count >= room.spec.spatial.minimumFaces || !faces.Contains(port.normal.ToString());
        }
        public static bool ChildPortFits(Room parent, Port port, Spec child)
        {
            var sp = parent.spec.spatial;
            if (sp.portLayout != "")
                return sp.portLayout == "paired-wings" ? port.socket == "left" || port.socket == "right" : port.socket == "exit";
            if (sp.circulation == "passage")
                return child.access == "private" ? !port.endcap : port.endcap;
            if (sp.circulation != "gallery")
                return true;
            bool side = parent.Bounds.h > parent.Bounds.w ? Math.Abs(port.normal.x) > .9 : Math.Abs(port.normal.y) > .9;
            return child.access == "private" ? side && (sp.frontageCount < 3 || port.paired) : !side;
        }
        public static bool EntryFits(Room room, Port port)
        {
            var s = room.spec;
            if (s.construction == "passage" && !port.endcap)
                return false;
            if (s.spatial.portLayout != "" && port.socket != "entry")
                return false;
            if (s.construction == "gallery" && (room.Bounds.h > room.Bounds.w ? Math.Abs(port.normal.x) > .9 : Math.Abs(port.normal.y) > .9))
                return false;
            return true;
        }
        public static bool Attach(Room parent, Room source, Port a, Port b, double gap, out V delta, out List<V> path)
        {
            delta = new V();
            path = null;
            double dot = V.Dot(a.normal, b.normal);
            if (dot > -.999)
            {
                if (dot > -.5 || parent.sides != 6 && source.sides != 6)
                    return false;
                double lead = Math.Max(1.5, gap);
                var ideal = a.point + a.normal * lead - b.normal * lead;
                delta = new V(Rng.Half(ideal.x - b.point.x), Rng.Half(ideal.y - b.point.y));
                var target = b.point + delta;
                var u = a.normal;
                var v = -b.normal;
                var d = target - a.point;
                double cross = V.Cross(u, v), first = V.Cross(d, v) / cross, last = V.Cross(u, d) / cross;
                if (first < .6 || last < .6 || first + last > 5)
                    return false;
                path = new List<V> { a.point - u, a.point + u * first, target - b.normal };
                return true;
            }
            delta = a.point + a.normal * gap - b.point;
            return true;
        }
    }
}
