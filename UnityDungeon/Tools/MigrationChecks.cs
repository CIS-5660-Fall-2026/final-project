using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Collections.Generic;
using DungeonGen.Core;
static class MigrationChecks
{
    static void Require(bool yes, string message)
    {
        if (!yes)
            throw new Exception(message);
    }
    public static int Run(string output)
    {
        var checks = new List<string>();
        var root = Path.GetDirectoryName(output);
        var fixture = JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "Tools/browser-parity.json"))).RootElement;
        foreach (var r in fixture.GetProperty("rng").EnumerateArray())
        {
            var rng = new Rng(r.GetProperty("seed").GetString());
            foreach (var expected in r.GetProperty("values").EnumerateArray())
                Require(rng.Next() == expected.GetDouble(), "RNG differs from TypeScript");
        }
        checks.Add("50 exact FNV-1a / Mulberry32 samples match TypeScript");
        foreach (var f in fixture.GetProperty("plans").EnumerateArray())
        {
            var p = SpatialProgram.Make(new Settings { seed = f.GetProperty("seed").GetString() });
            Require(p.objective == f.GetProperty("objective").GetInt32(), "Goal differs");
            var expected = f.GetProperty("rooms").EnumerateArray().ToArray();
            Require(p.specs.Count == expected.Length, "Plan count differs");
            for (int i = 0; i < expected.Length; i++)
            {
                var s = p.specs[i];
                var e = expected[i];
                Require(s.id == e.GetProperty("id").GetInt32() && s.parent == e.GetProperty("parent").GetInt32() && s.purpose == e.GetProperty("purpose").GetString() && s.construction == e.GetProperty("construction").GetString() && s.focal == e.GetProperty("focal").GetString() && s.district == e.GetProperty("district").GetString(), "Spatial plan mismatch for " + p.specs[i].id + " seed " + f.GetProperty("seed").GetString());
            }
        }
        checks.Add("Five abstract spatial plans match TypeScript: roles, construction, parents, regions, focal halls and goal");
        var json = new JsonSerializerOptions { IncludeFields = true, IgnoreReadOnlyProperties = true };
        foreach (string seed in new[] { "1473", "5660", "2306" })
        {
            var m = JsonSerializer.Deserialize<Map>(File.ReadAllText(Path.Combine(output, "map-" + seed + ".json")), json);
            Require(MapValidation.Validate(m).Count == 0, "Round-trip invalid");
            foreach (var e in m.links)
            {
                var at = e.path[0];
                for (int i = 1; i < e.path.Count; i++)
                {
                    at = Movement.Move(m, at, e.path[i] - at);
                    Require(V.Distance(at, e.path[i]) < .001, "Player cannot traverse " + e.type);
                }
            }
            var stopped = Movement.Move(m, m.entrance, new V(300, 300));
            Require(G.Walkable(stopped, m.floor) && V.Distance(stopped, m.entrance + new V(300, 300)) > 1, "Sprint escaped the floor");
            var first = m.links[0];
            m.links.RemoveAt(0);
            Require(MapValidation.Validate(m).Count > 0, "Validator accepted disconnected map");
            m.links.Insert(0, first);
            checks.Add(seed + ": saved JSON validates; all connection centerlines traversable with player radius; large step cannot escape; disconnected mutation rejected");
        }
        var baseline = JsonSerializer.Deserialize<Map>(File.ReadAllText(Path.Combine(output, "map-1473.json")), json);
        var repeat = new DungeonGenerator().Generate(new Settings());
        Require(MapValidation.Svg(baseline) == MapValidation.Svg(repeat), "Determinism changed");
        checks.Add("Native seed 1473 repeats identical floor geometry");
        var plain = new DungeonGenerator().Generate(new Settings { curves = false, diagonals = false });
        Require(JsonSerializer.Serialize(repeat.rooms, json) == JsonSerializer.Serialize(plain.rooms, json), "Connection toggles moved rooms");
        checks.Add("Connection toggles preserve room geometry");
        File.WriteAllText(Path.Combine(output, "migration-checks.json"), JsonSerializer.Serialize(new
        {
            passed = true,
            checks
        }, new JsonSerializerOptions { WriteIndented = true }));
        Console.WriteLine(string.Join("\n", checks));
        return 0;
    }
}
