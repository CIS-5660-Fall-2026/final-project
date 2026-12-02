using System;
using System.IO;
using System.Linq;
using DungeonGen.Core;
using DungeonGen.Unity;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;
using UnityEditor.Build;

namespace DungeonGen.Editor
{
    public static class ProjectSetup
    {
        [MenuItem("Dungeon/Prepare project")]
        public static void Setup()
        {
            EditorSettings.defaultBehaviorMode = EditorBehaviorMode.Mode2D;
            Directory.CreateDirectory("Assets/Scenes");
            AssetDatabase.Refresh();
            var texture = (TextureImporter)AssetImporter.GetAtPath("Assets/Resources/Art/atlas.png");
            texture.textureType = TextureImporterType.Default;
            texture.isReadable = true;
            texture.mipmapEnabled = false;
            texture.filterMode = FilterMode.Point;
            texture.textureCompression = TextureImporterCompression.Uncompressed;
            texture.SaveAndReimport();
            PlayerSettings.companyName = "JingyuFu";
            PlayerSettings.productName = "2D Dungeon Generator";
            PlayerSettings.defaultScreenWidth = 1440;
            PlayerSettings.defaultScreenHeight = 900;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.runInBackground = true;
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone, ScriptingImplementation.Mono2x);
            PlayerSettings.SetApiCompatibilityLevel(NamedBuildTarget.Standalone, ApiCompatibilityLevel.NET_Standard);
            var settings = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset")[0]);
            var input = settings.FindProperty("activeInputHandler");
            if (input != null)
            {
                input.intValue = 0;
                settings.ApplyModifiedPropertiesWithoutUndo();
            }
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            new GameObject("2D Dungeon Generator").AddComponent<DungeonApp>();
            EditorSceneManager.SaveScene(scene, "Assets/Scenes/DungeonGenerator.unity");
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene("Assets/Scenes/DungeonGenerator.unity", true) };
            AssetDatabase.SaveAssets();
            Debug.Log("DUNGEON_SETUP_OK");
        }
        [MenuItem("Dungeon/Build Windows demo")]
        public static void BuildWindows()
        {
            Setup();
            Directory.CreateDirectory("Builds/Windows");
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = new[] { "Assets/Scenes/DungeonGenerator.unity" }, locationPathName = "Builds/Windows/2D Dungeon Generator.exe", target = BuildTarget.StandaloneWindows64, options = BuildOptions.None });
            if (report.summary.result != BuildResult.Succeeded)
                throw new Exception("Windows build failed: " + report.summary.result);
            Debug.Log("DUNGEON_BUILD_OK " + report.summary.totalSize);
        }
        [MenuItem("Dungeon/Capture native review")]
        public static void CaptureReview()
        {
            Setup();
            Directory.CreateDirectory("Review");
            foreach (string seed in new[] { "1473", "5660", "2306" })
            {
                var map = JsonUtility.FromJson<Map>(File.ReadAllText("Review/map-" + seed + ".json"));
                var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                var app = new GameObject("Capture").AddComponent<DungeonApp>();
                app.SuppressAutoGenerate = true;
                app.Initialize();
                app.Present(map);
                app.View.ShowRoles = false;
                app.View.RefreshDrawing();
                var cam = app.View.ViewCamera;
                cam.rect = new UnityEngine.Rect(0, 0, 1, 1);
                cam.aspect = 1.4f;
                app.View.Fit();
                Capture(cam, "Review/unity-map-" + seed + ".png");
                if (app.View.WallColliderCount != map.floor.Count)
                    throw new Exception("Wall ring collider mismatch");
                if (app.View.Player.GetComponent<CircleCollider2D>().radius != .28125f)
                    throw new Exception("Player radius mismatch");
                if (seed == "1473")
                {
                    app.View.SetPlaying(true);
                    cam.orthographicSize = 11;
                    Capture(cam, "Review/unity-playtest.png");
                }
            }
            if (ShaderUtil.ShaderHasError(Shader.Find("Dungeon/ContinuousFloor")))
                throw new Exception("Floor shader did not compile");
            Debug.Log("DUNGEON_CAPTURE_OK");
        }
        static void Capture(Camera cam, string path)
        {
            var rt = new RenderTexture(1400, 1000, 24);
            rt.Create();
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            var image = new Texture2D(rt.width, rt.height, TextureFormat.RGB24, false);
            image.ReadPixels(new UnityEngine.Rect(0, 0, rt.width, rt.height), 0, 0);
            image.Apply();
            File.WriteAllBytes(path, image.EncodeToPNG());
            cam.targetTexture = null;
            RenderTexture.active = null;
            UnityEngine.Object.DestroyImmediate(image);
            rt.Release();
            UnityEngine.Object.DestroyImmediate(rt);
        }
    }
}
