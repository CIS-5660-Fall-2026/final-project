using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Text.Json;
using System.Diagnostics;
using DungeonGen.Core;
class CoreAudit
{
    static int Main(string[] args)
    {
        try
        {
            string output = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../Review"));
            Directory.CreateDirectory(output);
            if (args.Length > 0 && args[0] == "--checks")
                return MigrationChecks.Run(output);
            if (args.Length > 0 && args[0] == "--settings")
                return SettingsChecks.Run(output);
            var seeds = args.Length > 0 ? args : new[] { "1473", "5660", "2306" };
            var report = new List<object>();
            foreach (string seed in seeds)
            {
                Console.WriteLine("Generating " + seed);
                var p = new Settings { seed = seed };
                var map = new DungeonGenerator().Generate(p, default, message => Console.WriteLine("  " + message));
                var errors = MapValidation.Validate(map);
                if (errors.Count > 0)
                    throw new Exception(string.Join(";", errors));
                File.WriteAllText(Path.Combine(output, "map-" + seed + ".svg"), MapValidation.Svg(map));
                File.WriteAllText(Path.Combine(output, "roles-" + seed + ".svg"), MapValidation.Svg(map, true));
                var json = new JsonSerializerOptions { IncludeFields = true, IgnoreReadOnlyProperties = true, WriteIndented = false };
                File.WriteAllText(Path.Combine(output, "map-" + seed + ".json"), JsonSerializer.Serialize(map, json));
                report.Add(new
                {
                    seed,
                    rooms = map.rooms.Count,
                    passages = map.rooms.Count(r => r.spec.spatial.circulation == "passage"),
                    loops = map.links.Count(e => e.loop),
                    map.revision,
                    map.milliseconds,
                    quality = map.quality,
                    shapes = map.rooms.GroupBy(r => r.shape).ToDictionary(g => g.Key, g => g.Count()),
                    connections = map.links.GroupBy(e => e.type).ToDictionary(g => g.Key, g => g.Count())
                });
                Console.WriteLine("SUCCESS " + seed + " " + map.milliseconds.ToString("0") + "ms / revision " + map.revision + " / aspect " + map.quality.aspect.ToString("0.00") + " / branch " + map.quality.maxBranchTravel.ToString("0.0"));
            }
            File.WriteAllText(Path.Combine(output, "core-audit.json"), JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true, IncludeFields = true }));
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e); return 1; }
    }
}
