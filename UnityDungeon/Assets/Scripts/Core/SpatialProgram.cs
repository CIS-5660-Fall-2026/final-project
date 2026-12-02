using System;
using System.Collections.Generic;
using System.Linq;

namespace DungeonGen.Core
{
    // Port of spatial-program.ts, traffic-program.ts, region-program.ts and return-program.ts.
    public static class SpatialProgram
    {
        class Node
        {
            public int parent = -1, depth; public bool goal;
        }
        public static ProgramPlan Make(Settings p, int revision = 0)
        {
            var rng = new Rng(p.seed + ":spatial-roles-v4:" + revision);
            var brief = new Rng(p.seed + ":spatial-brief");
            double depthBias = brief.Next(), share = .36 + brief.Next() * .19 + (revision >= 36 ? .08 : 0);
            int publicCount = Math.Max(2, Math.Min(p.rooms - 2, Rng.Round(p.rooms * share)));
            var nodes = new List<Node> { new Node(), new Node { parent = 0, depth = 1 } };
            for (int i = 2; i <= publicCount; i++)
            {
                var parents = Enumerable.Range(1, nodes.Count - 1).Where(id => nodes.Count(n => n.parent == id) < 2).ToList();
                int wanted = 1 + Rng.Round(depthBias * parents.Max(id => nodes[id].depth)) + rng.Int(-1, 1);
                parents = parents.OrderBy(id => Math.Abs(nodes[id].depth - wanted)).ToList();
                if (revision >= 8)
                    parents = parents.OrderBy(id => nodes[id].depth).ThenBy(id => nodes.Count(n => n.parent == id)).ToList();
                int parent = parents[rng.Int(0, Math.Min(1, parents.Count - 1))];
                nodes.Add(new Node { parent = parent, depth = nodes[parent].depth + 1 });
            }
            for (int id = 1; id <= publicCount && nodes.Count < p.rooms; id++)
            if (!nodes.Any(n => n.parent == id))
                nodes.Add(new Node { parent = id, depth = nodes[id].depth + 1 });
            var publicIds = rng.Shuffle(Enumerable.Range(1, publicCount));
            int cursor = 0;
            while (nodes.Count < p.rooms)
            {
                var available = publicIds.Where(id => nodes.Count(n => n.parent == id) < 3).ToList();
                int parent = available[cursor++ % available.Count];
                nodes.Add(new Node { parent = parent, depth = nodes[parent].depth + 1 });
            }
            int goal = Enumerable.Range(publicCount + 1, nodes.Count - publicCount - 1).OrderByDescending(id => nodes[id].depth).First();
            nodes[goal].goal = true;
            int Subtree(int id) => 1 + Enumerable.Range(0, nodes.Count).Where(i => nodes[i].parent == id).Sum(Subtree);
            List<int> Children(int id) => Enumerable.Range(0, nodes.Count).Where(i => nodes[i].parent == id).ToList();
            double Traffic(int id)
            {
                var groups = Children(id).Select(Subtree).ToList();
                groups.Add(nodes.Count - Subtree(id));
                double n = 0;
                for (int i = 0; i < groups.Count; i++)
                for (int j = i + 1; j < groups.Count; j++)
                    n += groups[i] * groups[j];
                return n;
            }
            var branches = Enumerable.Range(1, publicCount).Where(id => Children(id).Count >= 2).OrderByDescending(Traffic).ToList();
            int hall = branches.FirstOrDefault(id => Children(id).Any(i => i <= publicCount));
            if (hall == 0)
                hall = -1;
            var main = new HashSet<int>();
            for (int i = goal; i >= 0; i = nodes[i].parent)
                main.Add(i);
            int Branch(int id) => nodes[id].parent < 0 || nodes[id].parent == 1 ? id : Branch(nodes[id].parent);
            var specs = new List<Spec>();
            for (int id = 0; id < nodes.Count; id++)
            {
                var n = nodes[id];
                var children = Children(id);
                int degree = children.Count + (n.parent < 0 ? 0 : 1), leaves = children.Count(i => i > publicCount);
                bool terminal = id == 0 || id > publicCount;
                var s = new Spec { id = id, parent = n.parent, purpose = "Connecting room", construction = "annex", minArea = 48, maxArea = 130, access = terminal ? "private" : "public", district = id == 0 ? "Entry" : "Branch " + Branch(id) };
                if (terminal)
                {
                    s.purpose = "Terminal room";
                    double demand = id == 0 ? 40 : n.goal ? 95 : 32 + rng.Int(0, 50);
                    int capacity = demand <= 50 ? 0 : demand <= 75 ? 1 : 2;
                    s.construction = capacity == 1 ? "annex" : "rectangle";
                    s.minArea = capacity == 0 ? 30 : capacity == 1 ? 48 : 75;
                    s.maxArea = capacity == 0 ? 64 : 115;
                }
                else if (id == hall)
                {
                    s.purpose = "Hall";
                    s.construction = degree >= 3 && children.Any(i => i <= publicCount) && p.shapes != "rectangular" ? "regular" : "rectangle";
                    s.minArea = 75;
                    s.maxArea = 150;
                }
                else if (leaves >= 2)
                {
                    s.purpose = "Corridor";
                    s.construction = "gallery";
                    s.minArea = 40;
                    s.maxArea = 128;
                }
                else if (degree >= 3)
                {
                    s.purpose = "Junction";
                    s.construction = "rectangle";
                    s.minArea = 42;
                    s.maxArea = 85;
                }
                else
                {
                    int flow = rng.Int(0, 2);
                    if (flow == 0)
                    {
                        s.purpose = "Through room";
                        s.construction = "rectangle";
                        s.minArea = 40;
                        s.maxArea = 85;
                    }
                    if (flow == 1)
                    {
                        s.construction = "sequence";
                        s.minArea = 65;
                        s.maxArea = 140;
                    }
                }
                var sp = s.spatial;
                sp.topology = terminal ? "terminal" : degree == 2 ? "through" : degree == 3 ? "branch" : "hub";
                sp.circulation = s.construction == "gallery" ? "gallery" : "room";
                sp.doorRelation = terminal ? "any" : s.construction == "gallery" ? "opposed" : s.purpose == "Hall" || s.purpose == "Junction" ? "distributed" : s.construction == "annex" ? "orthogonal" : "opposed";
                sp.minimumFaces = terminal ? 1 : s.purpose == "Hall" || s.purpose == "Junction" ? 3 : 2;
                sp.goal = n.goal;
                sp.mainRoute = main.Contains(id);
                sp.portLayout = s.construction == "annex" ? (terminal ? "recessed-end" : "turning-bays") : !terminal && s.construction == "sequence" ? "offset-bays" : "";
                if (s.purpose == "Connecting room")
                    s.purpose = sp.doorRelation == "orthogonal" ? "Turning room" : "Offset room";
                if (s.construction == "regular")
                    s.focal = p.shapes == "round" ? "circle" : p.shapes == "polygonal" ? "octagon" : new[] { "circle", "hexagon", "octagon" }[((int)(new Rng(p.seed + ":focal-shape").Next() * 3) + revision / 6) % 3];
                specs.Add(s);
            }
            var wings = branches.Where(id => specs[id].purpose == "Junction" && Children(id).Count == 2 && Children(id).All(i => i <= publicCount) && Children(id).Min(Subtree) >= 2 && Children(id).Max(Subtree) / (double)Children(id).Min(Subtree) <= 2).OrderBy(id => Math.Abs(Subtree(Children(id)[0]) - Subtree(Children(id)[1]))).ThenByDescending(Traffic).ToList();
            if (p.rooms >= 12 && wings.Count > 0)
            {
                var s = specs[wings[0]];
                s.construction = "wings";
                s.minArea = 80;
                s.maxArea = 135;
                s.spatial.portLayout = "paired-wings";
            }
            foreach (var s in specs.Where(s => s.construction == "gallery"))
            {
                var frontage = specs.Where(q => q.parent == s.id && q.access == "private").ToList();
                var widths = frontage.Select(q => q.construction == "wings" ? 10 : q.construction == "annex" ? 9 : 7).OrderByDescending(v => v);
                var sides = new[] { 0, 0 };
                foreach (int w in widths)
                    sides[sides[0] <= sides[1] ? 0 : 1] += w + 1;
                s.spatial.frontageCount = frontage.Count;
                s.spatial.galleryLength = Math.Max(12, (int)Math.Ceiling((sides.Max() + 2) / 2.0) * 2);
            }
            foreach (string district in specs.Where(s => s.id > 0).Select(s => s.district).Distinct().ToArray())
            {
                var members = specs.Where(s => s.district == district).ToList();
                var pubs = members.Where(s => s.access == "public").ToList();
                if (pubs.Count == 0)
                    continue;
                string mode = pubs.Any(s => s.purpose == "Hall") ? "hub" : pubs.Any(s => s.construction == "gallery") ? "gallery" : pubs.All(s => Children(s.id).Count + (s.parent >= 0 ? 1 : 0) <= 2) ? "sequence" : "branching";
                string axis = new Rng(p.seed + ":region-axis:" + district).Next() < .5 ? "x" : "y";
                foreach (var s in members)
                {
                    s.spatial.organization = mode;
                    s.spatial.regionAxis = axis;
                }
            }
            AddTraffic(specs, p);
            var ordered = new List<Spec>();
            var queue = new Queue<Spec>();
            queue.Enqueue(specs[0]);
            while (queue.Count > 0)
            {
                var r = queue.Dequeue();
                ordered.Add(r);
                foreach (var c in specs.Where(q => q.parent == r.id).OrderBy(q => q.access == "private" ? 0 : 1))
                    queue.Enqueue(c);
            }
            ordered = ordered.OrderBy(s => s.id == 0 ? -1 : s.access == "public" ? 0 : 1).ToList();
            var ids = ordered.Select((s, i) => (s.id, i)).ToDictionary(t => t.id, t => t.i);
            int objective = ids[goal];
            for (int i = 0; i < ordered.Count; i++)
            {
                var s = ordered[i];
                s.parent = s.parent < 0 ? -1 : ids[s.parent];
                s.id = i;
            }
            var plan = new ProgramPlan { specs = ordered, objective = objective, revision = revision };
            PlanReturns(plan, p);
            return plan;
        }
        static void AddTraffic(List<Spec> specs, Settings p)
        {
            if (p.rooms < 6)
                return;
            var rng = new Rng(p.seed + ":traffic");
            var edges = specs.Where(r => r.parent >= 0 && r.access == "public" && specs[r.parent].access == "public" && r.construction != "gallery" && specs[r.parent].construction != "gallery").ToList();
            foreach (var child in rng.Shuffle(edges).Take(Math.Max(1, (int)Math.Ceiling(edges.Count * .65))))
            {
                var parent = specs[child.parent];
                bool turn = rng.Next() < .4;
                var c = new Spec { id = specs.Count, parent = parent.id, purpose = "Passage", access = "public", district = child.district, construction = "passage", minArea = 12, maxArea = 72, spatial = new Spatial { topology = "through", circulation = "passage", doorRelation = turn ? "orthogonal" : "opposed", minimumFaces = 2, passageTurn = turn, organization = child.spatial.organization, regionAxis = child.spatial.regionAxis, passageLength = child.spatial.organization == "hub" || child.spatial.organization == "gallery" ? 6 : 8, mainRoute = child.spatial.mainRoute } };
                specs.Add(c);
                child.parent = c.id;
                var siblings = specs.Where(r => r.parent == parent.id).ToList();
                var leaf = siblings.FirstOrDefault(r => r.access == "private" && !r.spatial.goal);
                if (leaf != null && siblings.Count + (parent.parent < 0 ? 0 : 1) >= 4 && parent.construction != "gallery")
                {
                    leaf.parent = c.id;
                    c.spatial.topology = "branch";
                    c.spatial.minimumFaces = 3;
                    parent.spatial.topology = "branch";
                }
            }
        }
        static void PlanReturns(ProgramPlan plan, Settings p)
        {
            var pub = plan.specs.Where(s => s.access == "public").ToList();
            plan.targetReturns = p.loops <= 0 ? 0 : Math.Max(1, Rng.Round(p.loops * Math.Max(1, pub.Count / 3.0)));
            if (plan.targetReturns == 0)
                return;
            var rng = new Rng(p.seed + ":return-program:" + plan.revision);
            List<int> Ancestry(int id)
            {
                var a = new List<int>();
                for (int i = id; i >= 0; i = plan.specs[i].parent)
                    a.Add(i);
                return a;
            }
            for (int i = 0; i < pub.Count; i++)
            for (int j = 0; j < i; j++)
            {
                var a = pub[j];
                var b = pub[i];
                var aa = Ancestry(a.id);
                var bb = Ancestry(b.id);
                int common = aa.First(bb.Contains);
                var path = aa.Take(aa.IndexOf(common) + 1).Concat(bb.Take(bb.IndexOf(common)).Reverse()).ToList();
                if (path.Count < 4 || path.Count > 8 || path.Any(id => plan.specs[id].access != "public"))
                    continue;
                plan.returns.Add(new ReturnIntent { from = a.id, to = b.id, treePath = path, score = Math.Abs(path.Count - 5) * 1.5 - (a.district != b.district ? 1 : 0) + rng.Next() * 2 });
            }
            var ranked = plan.returns.OrderBy(r => r.score).ToList();
            var uses = new Dictionary<int, int>();
            var preferred = new List<ReturnIntent>();
            foreach (var r in ranked)
            {
                uses.TryGetValue(r.from, out int a);
                uses.TryGetValue(r.to, out int b);
                if (a >= 3 || b >= 3)
                    continue;
                uses[r.from] = a + 1;
                uses[r.to] = b + 1;
                if (preferred.Count < 10)
                    preferred.Add(r);
            }
            plan.returns = preferred.Concat(ranked.Where(r => !preferred.Contains(r))).Take(24).ToList();
            for (int i = 0; i < plan.returns.Count; i++)
                plan.returns[i].id = i;
            plan.minimumReturns = plan.returns.Count > 0 ? 1 : 0;
        }
    }
}
