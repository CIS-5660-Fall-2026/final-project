using System;
using System.Collections.Generic;
using System.Linq;
using Clipper2Lib;

namespace DungeonGen.Core
{
    public static class RoomModules
    {
        public static List<Room> Variants(Spec spec, string seed)
        {
            var result = new List<Room>();
            for (int variant = 0; variant < 3; variant++)
            {
                var rng = new Rng(seed + ":modules:" + spec.id + ":" + variant);
                var pieces = new List<Rect>();
                string shape = "rectangle";
                void Piece(double x, double y, double w, double h) => pieces.Add(new Rect(x, y, w, h));
                if (spec.construction == "regular")
                {
                    int sides = spec.focal == "hexagon" ? 6 : spec.focal == "circle" ? 64 : 8;
                    double radius = (5 + variant * .5) / (sides == 6 ? Math.Cos(Math.PI / 6) : sides == 8 ? Math.Cos(Math.PI / 8) : 1), angle = sides == 8 ? Math.PI / 8 : 0;
                    var ring = new Ring(Enumerable.Range(0, sides).Select(i => new V(radius * Math.Cos(angle + i * 2 * Math.PI / sides), radius * Math.Sin(angle + i * 2 * Math.PI / sides))));
                    result.Add(new Room { spec = spec, shape = spec.focal, rings = new List<Ring> { ring }, anchor = new V(0, 0), regularCenter = new V(0, 0), radius = radius, sides = sides });
                    continue;
                }
                if (spec.construction == "passage")
                {
                    double length = spec.spatial.passageLength + variant * 2;
                    Piece(0, 0, 2, length);
                    if (spec.spatial.passageTurn)
                    {
                        Piece(0, length - 2, 6 + variant * 2, 2);
                        shape = "L";
                    }
                }
                else if (spec.construction == "gallery")
                    Piece(0, 0, 4, spec.spatial.galleryLength + variant * 2);
                else if (spec.construction == "rectangle")
                {
                    bool hall = spec.purpose == "Hall", pub = spec.access == "public", large = !pub && spec.minArea >= 75;
                    Piece(0, 0, hall ? 10 + variant : large ? 8 + variant : pub ? 7 + variant : 5 + variant, hall ? 8 + variant : large ? 10 : 6 + (pub ? 1 : 0));
                }
                else if (spec.construction == "annex")
                {
                    int w = 8 + variant, h = 5 + rng.Int(0, 1), wing = 4 + rng.Int(0, 1);
                    Piece(0, 0, w, h);
                    Piece(variant % 2 == 1 ? 0 : w - wing, h - 2, wing, 5 + variant % 2);
                    shape = "L";
                }
                else if (spec.construction == "sequence")
                {
                    int w = 8 + variant, bridge = 4 + variant % 2;
                    Piece(0, 0, w, 4);
                    Piece(w - bridge, 2, bridge, 6);
                    Piece(w - bridge, 6, w, 4);
                    shape = "Z";
                }
                else
                {
                    int w = 12 + variant, h = 9 + variant;
                    Piece(0, 0, w, 4);
                    Piece(0, 2, 4, h - 2);
                    Piece(w - 4, 2, 4, h - 2);
                    shape = "U";
                }
                var polygons = new PathsD();
                foreach (var c in pieces)
                    polygons.AddRange(G.RectPoly(c));
                var union = G.Union(polygons);
                if (union.Count != 1)
                    throw new InvalidOperationException("Disconnected room components");
                var room = new Room { spec = spec, shape = shape, components = pieces, rings = G.Rings(union) };
                if (G.Area(union) < spec.minArea || G.Area(union) > spec.maxArea)
                    continue;
                for (int turn = 0; turn < 4; turn++)
                    result.Add(Rotate(room, turn));
            }
            return result;
        }
        static Room Rotate(Room r, int turns)
        {
            V Turn(V p)
            {
                for (int i = 0; i < turns; i++)
                    p = new V(-p.y, p.x);
                return p;
            }
            var pieces = r.components.Select(c => { var a = Turn(new V(c.x, c.y)); var b = Turn(new V(c.x + c.w, c.y + c.h)); return new Rect(Math.Min(a.x, b.x), Math.Min(a.y, b.y), turns % 2 == 1 ? c.h : c.w, turns % 2 == 1 ? c.w : c.h); }).ToList();
            return Shift(new Room { spec = r.spec, shape = r.shape, components = pieces, rings = r.rings.Select(ring => new Ring(ring.points.Select(Turn))).ToList() }, new V(0, 0));
        }
        public static Room Shift(Room r, V d)
        {
            var room = new Room { spec = r.spec, shape = r.shape, sides = r.sides, radius = r.radius, regularCenter = r.regularCenter + d, components = r.components.Select(c => new Rect(c.x + d.x, c.y + d.y, c.w, c.h)).ToList(), rings = r.rings.Select(ring => new Ring(ring.points.Select(p => p + d))).ToList() };
            var part = room.components.OrderByDescending(c => c.w * c.h).LastOrDefault(c => c.w * c.h == room.components.Max(q => q.w * q.h));
            var center = part == null ? room.regularCenter : part.Center;
            room.anchor = new V(Math.Floor(center.x), Math.Floor(center.y));
            if (!G.Walkable(room.anchor, room.rings))
                room.anchor = center;
            return room;
        }
        public static List<Port> Ports(Room r)
        {
            if (r.ports != null)
                return r.ports;
            var ports = new List<Port>();
            r.ports = ports;
            var ring = r.rings[0].points;
            if (r.sides == 6)
            {
                for (int i = 0; i < ring.Count; i++)
                {
                    var p = (ring[i] + ring[(i + 1) % ring.Count]) * .5;
                    ports.Add(new Port { point = p, normal = (p - r.regularCenter).Unit });
                }
                return ports;
            }
            if (r.shape == "circle")
            {
                foreach (var n in new[] { new V(1, 0), new V(0, 1), new V(-1, 0), new V(0, -1) })
                    ports.Add(new Port { point = r.regularCenter + n * r.radius, normal = n });
                return ports;
            }
            bool passage = r.spec.spatial.circulation == "passage";
            for (int i = 0; i < ring.Count; i++)
            {
                var a = ring[i];
                var b = ring[(i + 1) % ring.Count];
                var d = b - a;
                double len = d.Length;
                if (len < (passage ? 1.99 : 3.9) || (Math.Abs(d.x) > 1e-6 && Math.Abs(d.y) > 1e-6))
                    continue;
                var mid = (a + b) * .5;
                var n = new V(-d.y / len, d.x / len);
                if (G.Inside(mid + n * .1, r.rings))
                    n = -n;
                var positions = new List<double> { 0 };
                if (len >= 7)
                {
                    positions.Add(-Rng.Half(len / 4));
                    positions.Add(Rng.Half(len / 4));
                }
                foreach (double offset in positions)
                {
                    var p = mid + d * (offset / len);
                    double span = passage ? .9 : 1;
                    if (new[] { -span, 0, span }.All(t => G.Inside(p - n * .8 + new V(-n.y, n.x) * t, r.rings)))
                        ports.Add(new Port { point = p, normal = n, paired = offset != 0, endcap = passage && len <= 2.01 });
                }
            }
            foreach (var p in FunctionalPorts(r))
            {
                var existing = ports.FirstOrDefault(q => V.Distance(q.point, p.point) < 1e-6);
                if (existing != null)
                    existing.socket = p.socket;
                else
                    ports.Add(p);
            }
            return ports;
        }
        static List<Port> FunctionalPorts(Room r)
        {
            string layout = r.spec.spatial.portLayout;
            var c = r.components;
            var output = new List<Port>();
            if (layout == "" || c.Count < 2)
                return output;
            Port Face(Rect p, V n, string socket) => new Port { point = p.Center + new V(n.x * p.w / 2, n.y * p.h / 2), normal = n, socket = socket };
            var a = c[0].Center;
            var b = c[1].Center;
            if (layout == "paired-wings")
            {
                var right = c[2].Center;
                var side = new V(Math.Sign(right.x - b.x), Math.Sign(right.y - b.y));
                var outward = new V(Math.Sign((b.x + right.x) / 2 - a.x), Math.Sign((b.y + right.y) / 2 - a.y));
                return new List<Port> { Face(c[0], -outward, "entry"), Face(c[1], -side, "left"), Face(c[2], side, "right") };
            }
            if (layout == "offset-bays")
            {
                var last = c[2].Center;
                var n = c[0].w > c[0].h ? new V(Math.Sign(last.x - a.x), 0) : new V(0, Math.Sign(last.y - a.y));
                return new List<Port> { Face(c[0], -n, "entry"), Face(c[2], n, "exit") };
            }
            var ext = new[] { (n: new V(-1, 0), d: c[0].x - c[1].x), (n: new V(1, 0), d: c[1].x + c[1].w - c[0].x - c[0].w), (n: new V(0, -1), d: c[0].y - c[1].y), (n: new V(0, 1), d: c[1].y + c[1].h - c[0].y - c[0].h) }.OrderByDescending(v => v.d).First();
            var normal = ext.n;
            var axis = new V(Math.Abs(normal.y), Math.Abs(normal.x));
            int dir = Math.Sign(V.Dot(b - a, axis));
            if (dir == 0)
                dir = 1;
            output.Add(Face(c[0], axis * -dir, "entry"));
            if (layout != "recessed-end")
                output.Add(Face(c[1], normal, "exit"));
            return output;
        }
    }
}
