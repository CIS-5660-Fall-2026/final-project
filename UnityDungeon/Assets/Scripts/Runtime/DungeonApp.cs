using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using DungeonGen.Core;
using UnityEngine;
using Rect = UnityEngine.Rect;

namespace DungeonGen.Unity
{
    public sealed class DungeonApp : MonoBehaviour
    {
        public DungeonView View
        {
            get; private set;
        }
        public Map Current => View == null ? null : View.Map; public bool Busy => task != null;
        Settings pending = new Settings(); Task<Map> task; CancellationTokenSource cancellation; string status = "Ready", error = "", importPath = ""; int panel = 0, shape = 0; Vector2 scroll; GUIStyle title, heading, label, small, button, field; bool styled; float sidebar = 300;
        public bool SuppressAutoGenerate;
        public void Initialize()
        {
            if (View != null)
                return;
            var camera = new GameObject("Dungeon camera");
            View = camera.AddComponent<DungeonView>();
            View.Initialize();
            Resize();
        }
        void Awake()
        {
            Initialize();
        }
        void Start()
        {
            if (!SuppressAutoGenerate)
                Generate();
        }
        void Resize()
        {
            sidebar = Mathf.Clamp(Screen.width * .23f, 270, 330);
            if (View != null)
                View.ViewCamera.rect = new Rect(sidebar / Screen.width, 0, 1 - sidebar / Screen.width, 1 - 65f / Screen.height);
        }
        public void Generate()
        {
            if (task != null)
                return;
            error = "";
            status = "Planning spaces...";
            cancellation = new CancellationTokenSource();
            var request = pending.Copy();
            var token = cancellation.Token;
            task = Task.Run(() => new DungeonGenerator().Generate(request, token, s => status = s), token);
        }
        public void Present(Map map)
        {
            Initialize();
            View.SetMap(map);
            pending = map.settings.Copy();
            shape = Array.IndexOf(new[] { "mixed", "rectangular", "round", "polygonal" }, pending.shapes);
            if (shape < 0)
                shape = 0;
            status = $"{map.milliseconds / 1000:0.00} s · {map.rooms.Count} spaces · {map.links.Count(e => e.loop)} loops";
        }
        public void SelectView(bool play)
        {
            panel = play ? 1 : 0;
            View.SetPlaying(play);
            if (!play)
                View.Fit();
        }
        void Update()
        {
            Resize();
            if (View != null)
                View.TextFocused = GUI.GetNameOfFocusedControl() == "seed" || GUI.GetNameOfFocusedControl() == "import";
            if (task != null && task.IsCompleted)
            {
                var done = task;
                task = null;
                cancellation.Dispose();
                cancellation = null;
                if (done.IsCanceled)
                {
                    status = "Generation cancelled";
                    return;
                }
                if (done.IsFaulted)
                {
                    error = done.Exception?.GetBaseException().Message;
                    status = "Previous map kept";
                    return;
                }
                try
                {
                    Present(done.Result);
                }
                catch (Exception e) { error = e.Message; Debug.LogException(e); }
            }
        }
        void Styles()
        {
            if (styled)
                return;
            styled = true;
            title = new GUIStyle(GUI.skin.label) { fontSize = 25, fontStyle = FontStyle.Bold, normal = { textColor = new Color(.13f, .22f, .18f) } };
            heading = new GUIStyle(title) { fontSize = 18 };
            label = new GUIStyle(GUI.skin.label) { fontSize = 15, wordWrap = true, normal = { textColor = new Color(.18f, .28f, .23f) } };
            small = new GUIStyle(label) { fontSize = 12 };
            button = new GUIStyle(GUI.skin.button) { fontSize = 14, fixedHeight = 34 };
            field = new GUIStyle(GUI.skin.textField) { fontSize = 17, fixedHeight = 34 };
            GUI.skin.label = label;
            GUI.skin.button = button;
            GUI.skin.toggle = new GUIStyle(GUI.skin.toggle) { fontSize = 14, wordWrap = true, normal = { textColor = new Color(.18f, .28f, .23f) } };
        }
        static void Panel(Rect r, Color color)
        {
            var old = GUI.color;
            GUI.color = color;
            GUI.DrawTexture(r, Texture2D.whiteTexture);
            GUI.color = old;
        }
        void OnGUI()
        {
            Styles();
            Panel(new Rect(0, 0, Screen.width, 65), new Color(.97f, .98f, .96f));
            Panel(new Rect(0, 65, sidebar, Screen.height - 65), new Color(.94f, .96f, .93f));
            GUI.Label(new Rect(20, 16, 360, 37), "2D Dungeon Generator", title);
            if (Event.current.type == EventType.MouseDown && View.ViewCamera.pixelRect.Contains(new Vector2(Event.current.mousePosition.x, Screen.height - Event.current.mousePosition.y)))
                GUI.FocusControl(null);
            float x = Math.Max(sidebar + 18, 400);
            if (GUI.Toggle(new Rect(x, 15, 135, 35), panel == 0, "Map preview", button) && panel != 0)
                SelectView(false);
            if (GUI.Toggle(new Rect(x + 142, 15, 115, 35), panel == 1, "Playtest", button) && panel != 1)
                SelectView(true);
            if (GUI.Button(new Rect(Screen.width - 105, 15, 85, 35), "Fit / 0", button))
                View.Fit();
            GUILayout.BeginArea(new Rect(18, 84, sidebar - 36, Screen.height - 100));
            scroll = GUILayout.BeginScrollView(scroll);
            GUILayout.Label("Generate a map", heading);
            GUILayout.Space(17);
            GUILayout.Label("Seed");
            GUI.SetNextControlName("seed");
            pending.seed = GUILayout.TextField(pending.seed, field);
            GUILayout.Space(10);
            GUI.enabled = !Busy;
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("Generate"))
                Generate();
            if (GUILayout.Button("Random", GUILayout.Width(80)))
            {
                pending.seed = Guid.NewGuid().ToString("N").Substring(0, 8);
                Generate();
            }
            GUILayout.EndHorizontal();
            GUI.enabled = true;
            if (Busy && GUILayout.Button("Cancel generation"))
                cancellation.Cancel();
            GUILayout.Space(18);
            GUILayout.Label("Rooms                         " + pending.rooms);
            pending.rooms = Mathf.RoundToInt(GUILayout.HorizontalSlider(pending.rooms, 8, 24));
            GUILayout.Space(13);
            GUILayout.Label("Compactness                " + Math.Round(pending.compactness * 100) + "%");
            pending.compactness = GUILayout.HorizontalSlider((float)pending.compactness, 0, 1);
            GUILayout.Space(13);
            GUILayout.Label("Return routes                  " + Math.Round(pending.loops * 100) + "%");
            pending.loops = GUILayout.HorizontalSlider((float)pending.loops, 0, 1);
            GUILayout.Space(18);
            GUILayout.Label("Focal hall");
            shape = GUILayout.SelectionGrid(shape, new[] { "Mixed", "Rectangular", "Round", "Polygonal" }, 2, button);
            pending.shapes = new[] { "mixed", "rectangular", "round", "polygonal" }[shape];
            GUILayout.Space(12);
            pending.curves = GUILayout.Toggle(pending.curves, "Quarter-circle connections");
            pending.diagonals = GUILayout.Toggle(pending.diagonals, "45-degree shortcuts");
            GUILayout.Space(15);
            GUILayout.Label("Example seeds", small);
            GUILayout.BeginHorizontal();
            GUI.enabled = !Busy;
            foreach (string seed in new[] { "1473", "5660", "2306" })
            if (GUILayout.Button(seed))
            {
                pending.seed = seed;
                Generate();
            }
            GUI.enabled = true;
            GUILayout.EndHorizontal();
            GUILayout.Space(19);
            if (panel == 0)
            {
                View.Grid = GUILayout.Toggle(View.Grid, "Tile grid");
                View.ShowRoles = GUILayout.Toggle(View.ShowRoles, "Spatial roles");
                View.RefreshDrawing();
                GUILayout.Label("Drag to pan · wheel to zoom", small);
            }
            else
            {
                GUILayout.Label("WASD / arrows to move\nSpace / Shift: 3× speed\nDrag to pan · wheel to zoom\nR: back to entrance", small);
                if (GUILayout.Button("Follow player"))
                {
                    View.Follow = true;
                }
            }
            GUILayout.Space(18);
            GUILayout.Label(status, small);
            if (error != "")
            {
                var old = GUI.contentColor;
                GUI.contentColor = new Color(.7f, .15f, .12f);
                GUILayout.Label(error, label);
                GUI.contentColor = old;
            }
            if (Current != null)
            {
                GUILayout.Label($"Aspect {Current.quality.aspect:0.00} · coverage {Current.quality.occupancy:P0}\nLongest side branch {Current.quality.maxBranchTravel:0.0} tiles", small);
                foreach (string warning in Current.warnings)
                    GUILayout.Label(warning, small);
            }
            GUILayout.Space(17);
            GUI.enabled = Current != null;
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("Save SVG"))
                Export(false);
            if (GUILayout.Button("Save JSON"))
                Export(true);
            GUILayout.EndHorizontal();
            if (GUILayout.Button("Save PNG"))
                StartCoroutine(Capture());
            GUI.enabled = true;
            GUILayout.Space(12);
            GUILayout.Label("Load saved Unity map", small);
            GUI.SetNextControlName("import");
            importPath = GUILayout.TextField(importPath, field);
            if (GUILayout.Button("Import JSON"))
                Import();
            GUILayout.Space(20);
            GUILayout.Label("Unity 6.3 · C# generator", small);
            GUILayout.EndScrollView();
            GUILayout.EndArea();
        }
        public static string ExportDirectory => Path.Combine(Application.persistentDataPath, "Exports");
        void Export(bool json)
        {
            try
            {
                Directory.CreateDirectory(ExportDirectory);
                string safe = string.Concat(Current.settings.seed.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c));
                string path = Path.Combine(ExportDirectory, "dungeon-" + safe + (json ? ".json" : ".svg"));
                File.WriteAllText(path, json ? JsonUtility.ToJson(Current, true) : MapValidation.Svg(Current, View.ShowRoles));
                status = "Saved: " + path;
            }
            catch (Exception e) { error = e.Message; }
        }
        System.Collections.IEnumerator Capture()
        {
            yield return null;
            Directory.CreateDirectory(ExportDirectory);
            string path = Path.Combine(ExportDirectory, "dungeon-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".png");
            View.SavePng(path);
            status = "Saved: " + path;
        }
        void Import()
        {
            try
            {
                if (Busy)
                    throw new InvalidOperationException("Finish or cancel generation before importing.");
                string json = File.ReadAllText(importPath.Trim().Trim('"'));
                var map = JsonUtility.FromJson<Map>(json);
                if (map == null || map.version != "unity-csharp-1")
                    throw new InvalidOperationException("Select a JSON map exported by this Unity version.");
                var errors = MapValidation.Validate(map);
                if (errors.Count > 0)
                    throw new InvalidOperationException(string.Join("; ", errors));
                Present(map);
                error = "";
            }
            catch (Exception e) { error = e.Message; }
        }
        void OnDestroy()
        {
            cancellation?.Cancel();
        }
    }
}
