using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading;
using DungeonGen.Core;

static class SettingsChecks
{
    public static int Run(string directory)
    {
        var cases = new[] {
            new Settings { seed="1473", rooms=8, shapes="round" },
            new Settings { seed="5660", rooms=12, shapes="polygonal" },
            new Settings { seed="2306", rooms=20, shapes="rectangular", loops=0, curves=false, diagonals=false },
            new Settings { seed="unity-review-24", rooms=24, shapes="mixed" }
        };
        var report = new List<object>();
        int failures = 0;
        foreach (var settings in cases)
        {
            var timer = Stopwatch.StartNew();
            Console.WriteLine($"Checking {settings.seed} / {settings.rooms} / {settings.shapes}");
            try
            {
                var map = new DungeonGenerator().Generate(settings);
                var errors = MapValidation.Validate(map);
                if (errors.Count > 0)
                    throw new Exception(string.Join("; ", errors));
                report.Add(new
                {
                    settings,
                    passed = true,
                    map.milliseconds,
                    map.revision,
                    shapes = map.rooms.Select(r => r.shape).Distinct().ToArray(),
                    map.quality.maxBranchTravel
                });
                Console.WriteLine($"PASS {map.milliseconds:0} ms");
            }
            catch (Exception e)
            {
                failures++;
                report.Add(new
                {
                    settings,
                    passed = false,
                    milliseconds = timer.Elapsed.TotalMilliseconds,
                    error = e.Message
                });
                Console.WriteLine("FAIL " + e.Message);
            }
        }
        bool cancellationWorks = false;
        using (var cancellation = new CancellationTokenSource())
        {
            cancellation.Cancel();
            try
            {
                new DungeonGenerator().Generate(new Settings(), cancellation.Token);
            }
            catch (OperationCanceledException) { cancellationWorks = true; }
        }
        File.WriteAllText(Path.Combine(directory, "settings-checks.json"), JsonSerializer.Serialize(new
        {
            cases = report,
            cancellationWorks
        }, new JsonSerializerOptions { IncludeFields = true, WriteIndented = true }));
        return failures == 0 && cancellationWorks ? 0 : 1;
    }
}
