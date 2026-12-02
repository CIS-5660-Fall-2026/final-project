using System;
using System.Collections.Generic;
using System.Linq;
using System.Diagnostics;
using System.Threading;
using Clipper2Lib;

namespace DungeonGen.Core
{
    // Pure managed C#: no browser, JavaScript interpreter, Node process, or saved-layout generation fallback.
    public sealed class DungeonGenerator
    {
        class Option
        {
            public Room room; public Link link; public double score;
        }
        class Candidate
        {
            public List<Room> rooms; public List<Link> links; public ProgramPlan plan; public Quality quality; public int attempts;
        }
        Settings settings; CancellationToken cancel; int remaining, expansions, expansionLimit, deepest;
        public Map Generate(Settings requested, CancellationToken cancellation = default, Action<string> progress = null)
        {
            settings = requested.Copy();
            settings.rooms = Math.Max(8, Math.Min(24, settings.rooms));
            settings.loops = Math.Max(0, Math.Min(1, settings.loops));
            settings.compactness = Math.Max(0, Math.Min(1, settings.compactness));
            cancel = cancellation;
            var clock = Stopwatch.StartNew();
            var candidates = new List<Candidate>();
            var failed = new List<(int revision, int depth)>();
            int firstSuccess = -1;
            for (int revision = 0; revision < 36; revision++)
            {
                cancel.ThrowIfCancellationRequested();
                progress?.Invoke("Planning layout " + (revision + 1));
                var plan = SpatialProgram.Make(settings, revision);
                var result = Solve(plan, revision, 1);
                if (result != null)
                {
                    Measure(result);
                    candidates.Add(result);
                    if (firstSuccess < 0)
                        firstSuccess = revision;
                }
                else
                    failed.Add((revision, deepest));
                if (candidates.Count >= 3 && candidates.Any(c => c.quality.maxBranchTravel <= 24) || firstSuccess >= 0 && revision >= firstSuccess + 6)
                    break;
            }
            if (candidates.Count == 0)
            foreach (int revision in Enumerable.Range(36, 8))
            {
                progress?.Invoke("Repairing crowded frontages");
                var result = Solve(SpatialProgram.Make(settings, revision), revision, 2);
                if (result != null)
                {
                    Measure(result);
                    candidates.Add(result);
                    break;
                }
            }
            if (candidates.Count == 0)
            foreach (var previous in failed.OrderByDescending(f => f.depth).Take(3))
            {
                var result = Solve(SpatialProgram.Make(settings, previous.revision), previous.revision, 3);
                if (result != null)
                {
                    Measure(result);
                    candidates.Add(result);
                    break;
                }
            }
            if (candidates.Count == 0)
                throw new InvalidOperationException("No valid layout found within the search budget. Try another seed or fewer rooms.");
            var chosen = candidates.OrderBy(c => c.quality.maxBranchTravel > 24 ? 1 : 0).ThenBy(c => c.quality.score).First();
            var reference = chosen.quality;
            foreach (var c in candidates)
            if (LayoutQuality.AcceptRepair(reference, chosen.quality, c.quality))
                chosen = c;
            var links = new List<Link>(chosen.links);
            Extend(chosen.rooms, links, settings);
            var map = new Map { settings = settings.Copy(), rooms = chosen.rooms, links = links, objective = chosen.plan.objective, revision = chosen.plan.revision, attempts = chosen.attempts };
            var floor = new PathsD();
            foreach (var r in map.rooms)
                floor.AddRange(r.Polygon);
            foreach (var e in map.links)
                floor.AddRange(e.Polygon);
            map.floor = G.Rings(G.Union(floor));
            map.entrance = map.rooms[0].anchor;
            map.exit = map.rooms[map.objective].anchor;
            progress?.Invoke("Checking the walkable floor");
            map.route = G.Route(map, map.entrance, map.exit);
            map.quality = LayoutQuality.Measure(map.rooms, map.links, map.objective);
            var errors = MapValidation.Validate(map);
            if (errors.Count > 0)
                throw new InvalidOperationException("Validation failed: " + string.Join("; ", errors));
            if (map.quality.maxBranchTravel > 24)
                map.warnings.Add("Some side branches exceed the 24-tile preference.");
            if (map.links.Count(e => e.loop) < chosen.plan.targetReturns)
                map.warnings.Add("The available clearance allowed fewer optional loops than requested.");
            map.milliseconds = clock.Elapsed.TotalMilliseconds;
            return map;
        }
        void Measure(Candidate c)
        {
            var links = new List<Link>(c.links);
            var enabled = settings.Copy();
            enabled.curves = enabled.diagonals = true;
            Extend(c.rooms, links, enabled);
            c.quality = LayoutQuality.Measure(c.rooms, links, c.plan.objective);
        }
        Candidate Solve(ProgramPlan plan, int attempt, int scale)
        {
            remaining = 1000000 * scale;
            expansions = 0;
            expansionLimit = 80 * scale;
            deepest = 0;
            string salt = settings.seed + ":embedding:" + attempt;
            var variants = plan.specs.Select(s => RoomModules.Variants(s, salt)).ToArray();
            if (variants.Any(v => v.Count == 0))
                return null;
            var rooms = new List<Room> { RoomModules.Shift(variants[0][attempt % variants[0].Count], new V()) };
            var links = new List<Link>();
            int firstDestination = plan.specs.FindIndex(s => s.id > 0 && s.access == "private");
            bool Visit(int index, bool reserved = false)
            {
                cancel.ThrowIfCancellationRequested();
                deepest = Math.Max(deepest, index);
                if (index == plan.specs.Count)
                    return LayoutQuality.Measure(rooms, links, plan.objective).accepted;
                if (expansions >= expansionLimit || remaining <= 0)
                    return false;
                if (!reserved && plan.minimumReturns > 0 && (index == firstDestination || plan.returns.Take(10).Any(r => Math.Max(r.from, r.to) == index - 1)))
                {
                    int count = links.Count;
                    foreach (var choice in Reserve(plan, rooms, links))
                    {
                        links.AddRange(choice);
                        if (Visit(index, true))
                            return true;
                        links.RemoveRange(count, links.Count - count);
                    }
                    if (index == firstDestination)
                        return false;
                }
                foreach (var o in Options(plan.specs[index], variants[index], rooms, links, salt, plan, variants))
                {
                    expansions++;
                    rooms.Add(o.room);
                    links.Add(o.link);
                    if (Visit(index + 1, reserved))
                        return true;
                    rooms.RemoveAt(rooms.Count - 1);
                    links.RemoveAt(links.Count - 1);
                    if (expansions >= expansionLimit || remaining <= 0)
                        break;
                }
                return false;
            }
            if (!Visit(1))
                return null;
            return new Candidate { rooms = rooms, links = links, plan = plan, attempts = expansions };
        }
        static Rect Bounds(List<Room> rooms) => G.Bounds(rooms.SelectMany(r => r.rings.SelectMany(ring => ring.points)));
        static Link AttachLink(Room parent, Room child, Port a, Port b, List<V> path) => new Link { from = parent.Id, to = child.Id, a = a, b = b, path = path ?? new List<V> { a.point - a.normal, b.point - b.normal }, type = path == null ? "straight" : "angled" };
        bool ClearPassage(Link link, List<Room> rooms, List<Link> links)
        {
            foreach (var r in rooms)
            if (r.Id != link.from && r.Id != link.to && G.Overlap(link.Polygon, r.Polygon) > 1e-5)
                return false;
            foreach (var other in links)
            if (other.from != link.from && other.to != link.from && other.from != link.to && other.to != link.to && G.Overlap(link.Polygon, other.Polygon) > 1e-5)
                return false;
            return true;
        }
        bool ClearReturn(Link e, List<Room> rooms, List<Link> links)
        {
            foreach (var r in rooms)
            {
                if (r.Id != e.from && r.Id != e.to)
                {
                    if (G.Overlap(e.Clearance, r.Polygon) > 1e-5)
                        return false;
                }
                else
                {
                    var port = r.Id == e.from ? e.a : e.b;
                    var stub = G.Stroke(new List<V> { port.point - port.normal, port.point }, 2);
                    var intersection = Clipper.Intersect(e.Polygon, r.Polygon, FillRule.NonZero, 4);
                    if (G.Area(Clipper.Difference(intersection, stub, FillRule.NonZero, 4)) > .002)
                        return false;
                }
            }
            return !links.Any(other => G.Overlap(e.Clearance, other.Polygon) > 1e-5);
        }
        List<List<Link>> Reserve(ProgramPlan plan, List<Room> rooms, List<Link> links)
        {
            var proposals = new List<Link>();
            foreach (var intent in plan.returns.Take(10))
            {
                if (intent.from >= rooms.Count || intent.to >= rooms.Count)
                    continue;
                var a = rooms[intent.from];
                var b = rooms[intent.to];
                if (V.Distance(a.anchor, b.anchor) > 35)
                    continue;
                foreach (var pa in RoomModules.Ports(a).Where(p => ConnectionRoutes.Available(a.Id, p, links)))
                foreach (var pb in RoomModules.Ports(b).Where(p => ConnectionRoutes.Available(b.Id, p, links)))
                foreach (var e in ConnectionRoutes.Orthogonal(pa, pb, settings.maxCorridorLength))
                {
                    e.from = a.Id;
                    e.to = b.Id;
                    e.intent = intent.id;
                    proposals.Add(e);
                }
            }
            proposals = proposals.OrderBy(e => e.Length).ThenBy(e => e.intent).ToList();
            var choices = new List<List<Link>>();
            foreach (var e in proposals)
            {
                if (!ClearReturn(e, rooms, links) || choices.Any(c => c[0].from == e.from && c[0].to == e.to && V.Distance(c[0].a.point, e.a.point) < .01))
                    continue;
                var chosen = new List<Link> { e };
                foreach (var other in proposals)
                {
                    if (chosen.Count >= plan.targetReturns)
                        break;
                    if (chosen.Any(c => c.intent == other.intent))
                        continue;
                    var all = links.Concat(chosen).ToList();
                    if (ConnectionRoutes.Available(other.from, other.a, all) && ConnectionRoutes.Available(other.to, other.b, all) && ClearReturn(other, rooms, all))
                        chosen.Add(other);
                }
                choices.Add(chosen);
                if (choices.Count >= 3)
                    break;
            }
            return choices;
        }
        double ReturnAttraction(ProgramPlan plan, List<Room> rooms, List<Link> links)
        {
            if (plan.minimumReturns == 0 || links.Any(e => e.intent >= 0))
                return 0;
            double best = double.PositiveInfinity;
            foreach (var i in plan.returns.Take(10))
            {
                if (i.from >= rooms.Count || i.to >= rooms.Count)
                    continue;
                var a = rooms[i.from];
                var b = rooms[i.to];
                double dx = Math.Max(0, Math.Max(a.Bounds.x - b.Bounds.x - b.Bounds.w, b.Bounds.x - a.Bounds.x - a.Bounds.w)), dy = Math.Max(0, Math.Max(a.Bounds.y - b.Bounds.y - b.Bounds.h, b.Bounds.y - a.Bounds.y - a.Bounds.h));
                if (Math.Sqrt(dx * dx + dy * dy) <= 12)
                foreach (var pa in RoomModules.Ports(a).Where(p => ConnectionRoutes.Available(a.Id, p, links)))
                foreach (var pb in RoomModules.Ports(b).Where(p => ConnectionRoutes.Available(b.Id, p, links)))
                foreach (var e in ConnectionRoutes.Orthogonal(pa, pb, 12))
                {
                    e.from = a.Id;
                    e.to = b.Id;
                    if (ClearReturn(e, rooms, links))
                        return -40;
                    best = Math.Min(best, e.Length * .15);
                }
                best = Math.Min(best, 4 + Math.Sqrt(dx * dx + dy * dy));
            }
            return double.IsInfinity(best) ? 0 : Math.Max(0, best - 2) * 5;
        }
        List<Option> Options(Spec spec, List<Room> variants, List<Room> rooms, List<Link> links, string salt, ProgramPlan plan, List<Room>[] allVariants)
        {
            var parent = rooms[spec.parent];
            var rng = new Rng(salt + ":place:" + spec.id);
            var options = new List<Option>();
            var pp = rng.Shuffle(RoomModules.Ports(parent).Where(p => ConnectionRoutes.Available(parent.Id, p, links) && ConnectionRoutes.Flow(parent, p, links) && ConnectionRoutes.ChildPortFits(parent, p, spec)));
            var old = Bounds(rooms);
            double oldArea = old.w * old.h, angle = new Rng(salt + ":district:" + spec.district).Next() * Math.PI * 2;
            var future = plan.specs.Where(s => s.id > spec.id && s.parent >= 0 && s.parent <= spec.id).ToList();
            var owners = future.Select(s => s.parent).Distinct().ToList();
            var cache = new Dictionary<(int owner, int child, Port port), List<Room>>();
            List<Room> Frontages(Room owner, Spec child, Port port)
            {
                bool stable = owner.Id != spec.id;
                var key = (owner.Id, child.id, port);
                if (stable && cache.TryGetValue(key, out var saved))
                    return saved;
                var probes = new List<Room>();
                var obstacles = stable ? rooms : rooms.Concat(new[] { owner }).ToList();
                foreach (var source in allVariants[child.id])
                foreach (var entry in RoomModules.Ports(source))
                {
                    if (!ConnectionRoutes.EntryFits(source, entry))
                        continue;
                    foreach (double margin in new[] { .5, 2.5 })
                    {
                        if (!ConnectionRoutes.Attach(owner, source, port, entry, margin, out var delta, out _))
                            continue;
                        if (--remaining < 0)
                            return probes;
                        var probe = RoomModules.Shift(source, delta);
                        if (obstacles.All(other => G.SpacesClear(probe, other, .49)))
                            probes.Add(probe);
                        if (!stable && probes.Count > 0)
                            return probes;
                    }
                }
                if (stable)
                    cache[key] = probes;
                return probes;
            }
            foreach (var source in rng.Shuffle(variants))
            foreach (var pa in pp)
            foreach (var pb in RoomModules.Ports(source))
            foreach (double gap in new[] { .5, 1.5, 2.5 })
            {
                if (!ConnectionRoutes.EntryFits(source, pb) || !ConnectionRoutes.Attach(parent, source, pa, pb, gap, out var delta, out var path))
                    continue;
                if (--remaining < 0)
                    return new List<Option>();
                if ((remaining & 4095) == 0)
                    cancel.ThrowIfCancellationRequested();
                var r = RoomModules.Shift(source, delta);
                if (Math.Abs(r.Bounds.x) > 150 || Math.Abs(r.Bounds.y) > 150 || rooms.Any(other => !G.SpacesClear(r, other)))
                    continue;
                var link = AttachLink(parent, r, pa, pb.Shift(delta), path);
                var placed = rooms.Concat(new[] { r }).ToList();
                if (!ClearPassage(link, placed, links))
                    continue;
                if (links.Any(e => G.Overlap(e.intent >= 0 ? e.Clearance : e.Polygon, r.Polygon) > 1e-5))
                    continue;
                var nextLinks = links.Concat(new[] { link }).ToList();
                bool enough = true;
                foreach (int ownerId in owners)
                {
                    var owner = placed[ownerId];
                    var children = future.Where(s => s.parent == ownerId).ToList();
                    if (ownerId != r.Id && !G.BoxesOverlap(r.Bounds, owner.Bounds, 18))
                        continue;
                    var available = RoomModules.Ports(owner).Where(p => ConnectionRoutes.Available(ownerId, p, nextLinks) && ConnectionRoutes.Flow(owner, p, nextLinks)).ToList();
                    var reservations = new List<List<Port>>();
                    foreach (var child in children)
                    {
                        var suitable = new List<Port>();
                        foreach (var port in available)
                        {
                            if (!ConnectionRoutes.ChildPortFits(owner, port, child))
                                continue;
                            var probes = Frontages(owner, child, port);
                            if (remaining < 0)
                                return new List<Option>();
                            if (ownerId == r.Id ? probes.Count > 0 : probes.Any(probe => { remaining--; return G.SpacesClear(probe, r, .49); }))
                                suitable.Add(port);
                            if (suitable.Count > 0 && children.Count == 1)
                                break;
                        }
                        if (suitable.Count == 0)
                        {
                            enough = false;
                            break;
                        }
                        reservations.Add(suitable);
                    }
                    bool Assign(int index, List<Port> chosen)
                    {
                        if (index == reservations.Count)
                            return true;
                        foreach (var port in reservations[index])
                        {
                            if (chosen.Any(p => V.Distance(p.point, port.point) < 2.9))
                                continue;
                            var simulated = nextLinks.Concat(chosen.Select(p => new Link { from = ownerId, to = -1, a = p, b = p })).ToList();
                            if (ConnectionRoutes.Flow(owner, port, simulated) && Assign(index + 1, chosen.Concat(new[] { port }).ToList()))
                                return true;
                        }
                        return false;
                    }
                    if (enough && !Assign(0, new List<Port>()))
                        enough = false;
                    if (!enough)
                        break;
                }
                if (!enough)
                    continue;
                var b = Bounds(placed);
                double area = b.w * b.h;
                var peers = rooms.Where(other => other.spec.district == r.spec.district).ToList();
                double district = peers.Count == 0 ? 0 : peers.Average(other => V.Distance(r.anchor, other.anchor));
                double aspect = Math.Max(b.w / b.h, b.h / b.w);
                double flow = pa.normal.x * Math.Cos(angle) + pa.normal.y * Math.Sin(angle);
                double region = 0;
                if (r.spec.access == "public")
                {
                    var sp = r.spec.spatial;
                    if (sp.organization == "gallery" && sp.circulation == "gallery")
                        region = (r.Bounds.w > r.Bounds.h) == (sp.regionAxis == "x") ? 0 : 12;
                    if (sp.organization == "hub")
                    {
                        var anchor = rooms.FirstOrDefault(other => other.spec.district == spec.district && other.spec.purpose == "Hall");
                        if (anchor != null)
                            region = V.Distance(r.anchor, anchor.anchor) * .18;
                    }
                    if (sp.organization == "sequence")
                    {
                        var d = r.anchor - parent.anchor;
                        region = Math.Max(0, sp.regionAxis == "x" ? Math.Abs(d.y) - Math.Abs(d.x) : Math.Abs(d.x) - Math.Abs(d.y)) * .5;
                    }
                }
                double score = region + ReturnAttraction(plan, placed, nextLinks) + Math.Pow(Math.Max(0, aspect - 2.2), 2) * 12 + (area - oldArea) * (.025 + .1 * settings.compactness) + district * .5 + (pa.paired ? 1.5 : 0) + (pb.paired ? 2 : 0) + gap * 5 - flow * 8 + rng.Next() * 2;
                options.Add(new Option { room = r, link = link, score = score });
            }
            var use = new Dictionary<string, int>();
            return options.OrderBy(o => o.score).Where(o => { string key = o.link.a.point.ToString(); use.TryGetValue(key, out int count); if (count >= 2) return false; use[key] = count + 1; return true; }).Take(10).ToList();
        }
        int Hops(int from, int to, List<Room> rooms, List<Link> links)
        {
            var distance = Enumerable.Repeat(-1, rooms.Count).ToArray();
            var q = new Queue<int>();
            q.Enqueue(from);
            distance[from] = 0;
            while (q.Count > 0)
            {
                int at = q.Dequeue();
                foreach (var e in links)
                {
                    int next = e.from == at ? e.to : e.to == at ? e.from : -1;
                    if (next < 0 || distance[next] >= 0)
                        continue;
                    distance[next] = distance[at] + 1;
                    if (next == to)
                        return distance[next];
                    q.Enqueue(next);
                }
            }
            return distance[to];
        }
        void Extend(List<Room> rooms, List<Link> links, Settings controls)
        {
            if (controls.loops <= 0)
                return;
            if (controls.curves)
            for (int i = 0; i < links.Count; i++)
            {
                var old = links[i];
                if (old.intent < 0 || old.path.Count != 3)
                    continue;
                foreach (var e in ConnectionRoutes.Quarter(old.a, old.b, controls.maxCorridorLength))
                {
                    e.from = old.from;
                    e.to = old.to;
                    e.intent = old.intent;
                    if (ClearReturn(e, rooms, links.Where((_, j) => i != j).ToList()))
                    {
                        links[i] = e;
                        break;
                    }
                }
            }
            int desired = Math.Max(1, Rng.Round(controls.loops * Math.Max(1, rooms.Count(r => r.spec.access == "public") / 3.0)));
            var publics = rooms.Where(r => r.spec.access == "public").ToList();
            var options = new List<Link>();
            for (int i = 0; i < publics.Count; i++)
            for (int j = 0; j < i; j++)
            {
                var a = publics[i];
                var b = publics[j];
                if (Hops(a.Id, b.Id, rooms, links) < 3 || V.Distance(a.anchor, b.anchor) > 36)
                    continue;
                foreach (var pa in RoomModules.Ports(a))
                foreach (var pb in RoomModules.Ports(b))
                {
                    if (!ConnectionRoutes.Available(a.Id, pa, links) || !ConnectionRoutes.Available(b.Id, pb, links) || !ConnectionRoutes.Flow(a, pa, links) || !ConnectionRoutes.Flow(b, pb, links))
                        continue;
                    var routes = ConnectionRoutes.Orthogonal(pa, pb, 3);
                    if (controls.curves)
                        routes.AddRange(ConnectionRoutes.Quarter(pa, pb, controls.maxCorridorLength));
                    if (controls.diagonals)
                        routes.AddRange(ConnectionRoutes.Diagonal(pa, pb, controls.maxCorridorLength));
                    foreach (var e in routes)
                    {
                        e.from = a.Id;
                        e.to = b.Id;
                        options.Add(e);
                    }
                }
            }
            foreach (var e in options.OrderBy(e => e.Length))
            {
                if (links.Count(l => l.loop) >= desired)
                    break;
                if (Hops(e.from, e.to, rooms, links) < 3 || !ConnectionRoutes.Available(e.from, e.a, links) || !ConnectionRoutes.Available(e.to, e.b, links))
                    continue;
                if (ClearReturn(e, rooms, links))
                    links.Add(e);
            }
        }
    }
}
