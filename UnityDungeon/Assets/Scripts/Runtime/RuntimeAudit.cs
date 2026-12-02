using System;
using System.Collections;
using System.IO;
using System.Linq;
using DungeonGen.Core;
using UnityEngine;

namespace DungeonGen.Unity
{
    // Runs only with the explicit -dungeonAudit command-line argument; never changes normal gameplay.
    public sealed class RuntimeAudit : MonoBehaviour
    {
        string directory;
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Install()
        {
            var args = Environment.GetCommandLineArgs();
            int i = Array.IndexOf(args, "-dungeonAudit");
            if (i < 0 || i + 1 >= args.Length)
                return;
            var audit = new GameObject("Runtime smoke check").AddComponent<RuntimeAudit>();
            audit.directory = args[i + 1];
        }
        IEnumerator Start()
        {
            yield return null;
            var app = FindFirstObjectByType<DungeonApp>();
            float started = Time.realtimeSinceStartup;
            while (app.Current == null && Time.realtimeSinceStartup - started < 120)
                yield return null;
            if (app.Current == null)
            {
                File.WriteAllText(Path.Combine(directory, "runtime-failed.txt"), "No map generated within 120 seconds");
                Application.Quit(1);
                yield break;
            }
            Directory.CreateDirectory(directory);
            var map = app.Current;
            var errors = MapValidation.Validate(map);
            if (errors.Count > 0 || app.View.WallColliderCount != map.floor.Count)
            {
                File.WriteAllText(Path.Combine(directory, "runtime-failed.txt"), string.Join(";", errors) + " / wall ring check");
                Application.Quit(1);
                yield break;
            }
            app.SelectView(false);
            app.View.SavePng(Path.Combine(directory, "windows-map.png"));
            yield return null;
            app.SelectView(true);
            app.View.ViewCamera.orthographicSize = 10;
            var link = map.links.FirstOrDefault(e => e.type == "quarter-circle") ?? map.links.First();
            var target = link.path[link.path.Count / 2];
            if (G.Walkable(target, map.floor))
                app.View.SetPosition(target);
            for (int frame = 0; frame < 3; frame++)
                yield return new WaitForFixedUpdate();
            app.View.SavePng(Path.Combine(directory, "windows-playtest.png"));
            bool traversal = true;
            foreach (var edge in map.links)
            {
                app.View.SetPosition(edge.path[0]);
                for (int i = 1; i < edge.path.Count; i++)
                {
                    var destination = edge.path[i];
                    while (V.Distance(app.View.Position, destination) > .001)
                    {
                        var delta = destination - app.View.Position;
                        var previous = app.View.Position;
                        app.View.MovePlayer(delta.Unit * Math.Min(delta.Length, .24));
                        yield return new WaitForFixedUpdate();
                        if (V.Distance(app.View.Position, previous) < .00001)
                        {
                            traversal = false;
                            break;
                        }
                    }
                    if (!traversal)
                        break;
                }
                if (!traversal)
                    break;
            }
            bool files = File.Exists(Path.Combine(directory, "windows-map.png")) && File.Exists(Path.Combine(directory, "windows-playtest.png")) && traversal;
            File.WriteAllText(Path.Combine(directory, "runtime-audit.json"), "{\"passed\":" + (files ? "true" : "false") + ",\"seed\":\"" + map.settings.seed + "\",\"nativeGenerationMs\":" + map.milliseconds.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + ",\"wallColliderRings\":" + app.View.WallColliderCount + ",\"playerRadius\":0.28125,\"connectorMovementPassed\":" + (traversal ? "true" : "false") + ",\"shaderSupported\":" + (Shader.Find("Dungeon/ContinuousFloor").isSupported ? "true" : "false") + "}");
            Application.Quit(files ? 0 : 1);
        }
    }
}
