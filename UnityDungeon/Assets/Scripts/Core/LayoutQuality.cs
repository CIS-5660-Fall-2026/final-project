using System;
using System.Collections.Generic;
using System.Linq;

namespace DungeonGen.Core
{
    public static class LayoutQuality
    {
        public static Quality Measure(List<Room> rooms, List<Link> links, int objective)
        {
            var b = G.Bounds(rooms.SelectMany(r => r.rings.SelectMany(ring => ring.points)));
            double area = rooms.Sum(r => G.Area(r.Polygon));
            var chambers = rooms.Where(r => r.spec.spatial.circulation != "passage").ToList();
            double mx = chambers.Average(r => r.Bounds.Center.x), my = chambers.Average(r => r.Bounds.Center.y), xx = 0, yy = 0, xy = 0;
            foreach (var r in chambers)
            {
                double dx = r.Bounds.Center.x - mx, dy = r.Bounds.Center.y - my;
                xx += dx * dx + r.Bounds.w * r.Bounds.w / 12;
                yy += dy * dy + r.Bounds.h * r.Bounds.h / 12;
                xy += dx * dy;
            }
            double delta = Math.Sqrt((xx - yy) * (xx - yy) + 4 * xy * xy);
            var q = new Quality { aspect = Math.Max(b.w, b.h) / Math.Max(1, Math.Min(b.w, b.h)), occupancy = area / (b.w * b.h), principalAspect = Math.Sqrt((xx + yy + delta) / Math.Max(1, xx + yy - delta)) };
            q.accepted = chambers.Count < 8 || q.aspect <= 2.8 && q.principalAspect <= 3.1 && q.occupancy >= .2;
            var adj = rooms.Select(r => new List<(int id, int edge, double weight)>()).ToArray();
            for (int i = 0; i < links.Count; i++)
            {
                var e = links[i];
                double weight = V.Distance(rooms[e.from].anchor, e.path[0]) + e.Length + V.Distance(rooms[e.to].anchor, e.path[e.path.Count - 1]);
                adj[e.from].Add((e.to, i, weight));
                adj[e.to].Add((e.from, i, weight));
            }
            var seen = Enumerable.Repeat(-1, rooms.Count).ToArray();
            var low = new int[rooms.Count];
            var bridges = new HashSet<int>();
            int clock = 0;
            void Visit(int id, int parentEdge)
            {
                seen[id] = low[id] = clock++;
                foreach (var n in adj[id])
                {
                    if (n.edge == parentEdge)
                        continue;
                    if (seen[n.id] < 0)
                    {
                        Visit(n.id, n.edge);
                        low[id] = Math.Min(low[id], low[n.id]);
                        if (low[n.id] > seen[id])
                            bridges.Add(n.edge);
                    }
                    else
                        low[id] = Math.Min(low[id], seen[n.id]);
                }
            }
            Visit(0, -1);
            var core = new HashSet<int>();
            for (int i = objective; i >= 0 && !core.Contains(i); i = rooms[i].spec.parent)
                core.Add(i);
            for (int i = 0; i < links.Count; i++)
            if (!bridges.Contains(i))
            {
                core.Add(links[i].from);
                core.Add(links[i].to);
            }
            var costs = rooms.Select(r => core.Contains(r.Id) ? 0 : double.PositiveInfinity).ToArray();
            var done = new bool[rooms.Count];
            for (int i = 0; i < rooms.Count; i++)
            {
                int at = -1;
                for (int j = 0; j < rooms.Count; j++)
                if (!done[j] && (at < 0 || costs[j] < costs[at]))
                    at = j;
                if (at < 0 || double.IsInfinity(costs[at]))
                    break;
                done[at] = true;
                foreach (var n in adj[at])
                    costs[n.id] = Math.Min(costs[n.id], costs[at] + n.weight);
            }
            q.maxBranchTravel = costs.Where(v => !double.IsInfinity(v)).DefaultIfEmpty().Max();
            var pub = rooms.Where(r => r.spec.access == "public").ToList();
            q.cycleCoverage = pub.Count == 0 ? 0 : pub.Count(r => adj[r.Id].Any(e => !bridges.Contains(e.edge))) / (double)pub.Count;
            string Signature(Room r) => r.spec.spatial.circulation + ":" + r.shape + ":" + Rng.Round(r.Bounds.w / 2) + ":" + Rng.Round(r.Bounds.h / 2);
            q.repetition = links.Count == 0 ? 0 : links.Count(e => rooms[e.from].spec.access == "public" && rooms[e.to].spec.access == "public" && Signature(rooms[e.from]) == Signature(rooms[e.to])) / (double)links.Count;
            int Run(int id) => rooms[id].spec.access == "public" && rooms[id].spec.parent >= 0 && adj[id].Count == 2 ? 1 + Run(rooms[id].spec.parent) : 0;
            q.serialRun = rooms.Max(r => Run(r.Id));
            var boxes = rooms.SelectMany(r => r.components.Count > 0 ? r.components : new List<Rect> { r.Bounds }).ToList();
            foreach (var e in links)
            for (int i = 1; i < e.path.Count; i++)
            {
                var a = e.path[i - 1];
                var c = e.path[i];
                boxes.Add(new Rect(Math.Min(a.x, c.x) - 1, Math.Min(a.y, c.y) - 1, Math.Abs(a.x - c.x) + 2, Math.Abs(a.y - c.y) + 2));
            }
            var heights = new int[24];
            int empty = 0;
            for (int row = 0; row < 24; row++)
            {
                for (int col = 0; col < 24; col++)
                {
                    var cell = new Rect(b.x + col * b.w / 24, b.y + row * b.h / 24, b.w / 24, b.h / 24);
                    heights[col] = boxes.Any(box => G.BoxesOverlap(box, cell)) ? 0 : heights[col] + 1;
                }
                for (int col = 0; col < 24; col++)
                {
                    int h = 24;
                    for (int end = col; end < 24; end++)
                    {
                        h = Math.Min(h, heights[end]);
                        empty = Math.Max(empty, h * (end - col + 1));
                    }
                }
            }
            q.largestEmptyFraction = empty / 576.0;
            q.score = Math.Max(0, q.maxBranchTravel - 24) * .7 + Math.Max(0, q.largestEmptyFraction - .18) * 100 + q.repetition * 18 + Math.Max(0, q.serialRun - 4) * 3 + (1 - q.cycleCoverage) * 8;
            q.score += Math.Max(0, q.aspect - 1.7) * 18 + Math.Max(0, q.principalAspect - 1.8) * 12 + (1 / q.occupancy - 1) * 20 + Math.Pow(Math.Max(0, q.maxBranchTravel - 24), 2);
            return q;
        }
        public static bool AcceptRepair(Quality original, Quality current, Quality next) => next.accepted && next.maxBranchTravel < current.maxBranchTravel - .1 && next.occupancy >= original.occupancy * .9 && next.aspect <= Math.Max(2, original.aspect + .2) && next.principalAspect <= Math.Max(2.2, original.principalAspect + .25) && next.largestEmptyFraction <= current.largestEmptyFraction + .04;
    }
}
