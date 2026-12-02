using System;
using System.Collections.Generic;
using System.Linq;
using System.Globalization;
using System.Text;
using Clipper2Lib;

namespace DungeonGen.Core
{
    public static class MapValidation
    {
        public static List<string> Validate(Map m)
        {
            var errors = new List<string>();
            if (m.rooms.Count(r => r.spec.spatial.circulation != "passage") != m.settings.rooms)
                errors.Add("Wrong requested room count");
            for (int i = 0; i < m.rooms.Count; i++)
            {
                var r = m.rooms[i];
                if (r.Id != i)
                    errors.Add("Invalid room identity");
                if (!G.Walkable(r.anchor, m.floor))
                    errors.Add("Room anchor has insufficient clearance: " + i);
                for (int j = 0; j < i; j++)
                if (G.Overlap(r.Polygon, m.rooms[j].Polygon) > 1e-4)
                    errors.Add("Overlapping rooms");
            }
            var seen = new HashSet<int> { 0 };
            bool changed = true;
            while (changed)
            {
                changed = false;
                foreach (var e in m.links)
                {
                    if (seen.Contains(e.from) && seen.Add(e.to))
                        changed = true;
                    if (seen.Contains(e.to) && seen.Add(e.from))
                        changed = true;
                }
            }
            if (seen.Count != m.rooms.Count)
                errors.Add("Disconnected room graph");
            foreach (var e in m.links)
            {
                if (e.path.Count < 2 || e.width < 1.99)
                    errors.Add("Invalid passage");
                for (int i = 1; i < e.path.Count; i++)
                {
                    var a = e.path[i - 1];
                    var b = e.path[i];
                    int steps = Math.Max(1, (int)Math.Ceiling(V.Distance(a, b) * 4));
                    for (int j = 0; j <= steps; j++)
                    if (!G.Walkable(a + (b - a) * (j / (double)steps), m.floor))
                    {
                        errors.Add("Passage clearance fails: " + e.from + "/" + e.to);
                        break;
                    }
                }
            }
            if (m.route.Count == 0)
                errors.Add("No player-sized route from entrance to exit");
            if (!m.quality.accepted)
                errors.Add("Composition limits failed");
            foreach (var r in m.rooms.Where(r => r.spec.access == "private"))
            if (m.links.Count(e => e.from == r.Id || e.to == r.Id) != 1)
                errors.Add("Destination is not single access");
            var union = G.Paths(m.floor);
            if (union.Count(p => Clipper.Area(p) > 0) != 1)
                errors.Add("Floor has disconnected components");
            return errors.Distinct().ToList();
        }
        public static string Svg(Map m, bool roles = false)
        {
            string F(double n) => n.ToString("0.####", CultureInfo.InvariantCulture);
            string Path(IEnumerable<Ring> rings) => string.Join("", rings.Select(r => string.Join("", r.points.Select((p, i) => (i == 0 ? "M" : "L") + F(p.x) + " " + F(p.y))) + "Z"));
            var b = G.Bounds(m.floor.SelectMany(r => r.points));
            string d = Path(m.floor);
            var s = new StringBuilder();
            s.Append($"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1200\" height=\"900\" viewBox=\"{F(b.x - 4)} {F(b.y - 4)} {F(b.w + 8)} {F(b.h + 8)}\"><rect x=\"{F(b.x - 4)}\" y=\"{F(b.y - 4)}\" width=\"{F(b.w + 8)}\" height=\"{F(b.h + 8)}\" fill=\"#f4f2e9\"/><defs><pattern id=\"grid\" width=\"1\" height=\"1\" patternUnits=\"userSpaceOnUse\"><path d=\"M1 0H0V1\" fill=\"none\" stroke=\"#8e9b97\" stroke-width=\".035\" stroke-dasharray=\".1 .1\"/></pattern></defs><path d=\"{d}\" fill=\"white\" fill-rule=\"evenodd\"/>");
            if (roles)
            foreach (var r in m.rooms)
            {
                string color = r.spec.purpose == "Hall" ? "#d5af77" : r.spec.spatial.circulation == "passage" ? "#dbca95" : r.spec.spatial.circulation == "gallery" ? "#98b995" : r.spec.access == "private" ? "#9fafba" : "#a89ab9";
                s.Append($"<path d=\"{Path(r.rings)}\" fill=\"{color}\" opacity=\".65\"/>");
            }
            s.Append($"<path d=\"{d}\" fill=\"url(#grid)\" stroke=\"#263b34\" stroke-width=\".13\" fill-rule=\"evenodd\"/>");
            foreach (var r in m.rooms)
                s.Append($"<text x=\"{F(r.anchor.x)}\" y=\"{F(r.anchor.y + .3)}\" font-family=\"sans-serif\" font-size=\".85\" text-anchor=\"middle\" fill=\"#34423d\">{r.Id + 1}</text>");
            return s.Append("</svg>").ToString();
        }
    }
}
