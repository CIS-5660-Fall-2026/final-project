using System;
using System.Collections.Generic;
using System.Linq;
using DungeonGen.Core;
using Clipper2Lib;
using UnityEngine;
using Rect = UnityEngine.Rect;

namespace DungeonGen.Unity
{
    public sealed class DungeonView : MonoBehaviour
    {
        public Map Map
        {
            get; private set;
        }
        public GameObject Player
        {
            get; private set;
        }
        public V Position
        {
            get; private set;
        }
        public Camera ViewCamera; public bool Playing, Grid = true, Follow = true, ShowRoles;
        GameObject terrain; Material floorMaterial, wallMaterial, roleMaterial; SpriteRenderer playerRenderer; Rigidbody2D playerBody; Texture2D atlas; Sprite[] knightDown, knightUp; List<GameObject> torches = new List<GameObject>(); List<SpriteRenderer> torchRenderers = new List<SpriteRenderer>(); Sprite[] flames;
        readonly List<Mesh> meshes = new List<Mesh>(); readonly List<Material> materials = new List<Material>(); Vector3 dragStart, dragCamera; bool dragging; float elapsed; int horizontal = 1; bool moving, up;
        public int WallColliderCount => terrain == null ? 0 : terrain.GetComponentsInChildren<EdgeCollider2D>().Length;
        public static Vector3 World(V v, float z = 0) => new Vector3((float)v.x, (float)-v.y, z);
        static V Floor(Vector3 v) => new V(v.x, -v.y);
        void Awake()
        {
            Initialize();
        }
        public void Initialize()
        {
            if (ViewCamera != null)
                return;
            ViewCamera = GetComponent<Camera>();
            if (ViewCamera == null)
                ViewCamera = gameObject.AddComponent<Camera>();
            ViewCamera.orthographic = true;
            ViewCamera.clearFlags = CameraClearFlags.SolidColor;
            ViewCamera.nearClipPlane = .01f;
            ViewCamera.farClipPlane = 100;
            ViewCamera.backgroundColor = new Color(.90f, .92f, .88f);
            ViewCamera.transform.position = new Vector3(0, 0, -30);
            LoadArt();
        }
        static void Release(UnityEngine.Object o)
        {
            if (o == null)
                return;
            if (Application.isPlaying)
                Destroy(o);
            else
                DestroyImmediate(o);
        }
        void LoadArt()
        {
            atlas = Resources.Load<Texture2D>("Art/atlas");
            if (atlas == null)
                throw new InvalidOperationException("Missing Mossfire atlas");
            Sprite Slice(int x, int y, int w, int h, Vector2 pivot) => Sprite.Create(atlas, new Rect(x, atlas.height - y - h, w, h), pivot, 32);
            knightDown = Enumerable.Range(0, 8).Select(i => Slice(402 + i * 36, 2, 32, 38, new Vector2(.5f, .12f))).ToArray();
            knightUp = Enumerable.Range(0, 8).Select(i => Slice(690 + i * 36, 2, 32, 38, new Vector2(.5f, .12f))).ToArray();
            flames = Enumerable.Range(0, 4).Select(i => Slice(90 + i * 22, 258, 18, 36, new Vector2(.5f, .2f))).ToArray();
        }
        Material MaterialFor(string shader, Color color)
        {
            var m = new Material(Shader.Find(shader));
            m.color = color;
            materials.Add(m);
            return m;
        }
        Mesh MakeMesh(PathsD triangles, bool reverse = false)
        {
            var vertices = new List<Vector3>();
            var uv = new List<Vector2>();
            var indices = new List<int>();
            foreach (var tri in triangles)
            {
                if (tri.Count != 3)
                    continue;
                int start = vertices.Count;
                foreach (var p in tri)
                {
                    vertices.Add(new Vector3((float)p.x, (float)-p.y, 0));
                    uv.Add(new Vector2((float)p.x, (float)p.y));
                }
                indices.Add(start);
                indices.Add(start + (reverse ? 2 : 1));
                indices.Add(start + (reverse ? 1 : 2));
            }
            var mesh = new Mesh { indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            mesh.SetVertices(vertices);
            mesh.SetUVs(0, uv);
            mesh.SetTriangles(indices, 0);
            mesh.RecalculateBounds();
            meshes.Add(mesh);
            return mesh;
        }
        GameObject Geometry(string name, PathsD paths, Material material, float z)
        {
            var status = Clipper.Triangulate(paths, 4, out var triangles);
            if (status != TriangulateResult.success)
                throw new InvalidOperationException("Floor triangulation failed: " + status);
            var go = new GameObject(name, typeof(MeshFilter), typeof(MeshRenderer));
            go.transform.SetParent(terrain.transform, false);
            go.transform.position = new Vector3(0, 0, z);
            go.GetComponent<MeshFilter>().sharedMesh = MakeMesh(triangles);
            go.GetComponent<MeshRenderer>().sharedMaterial = material;
            return go;
        }
        public void SetMap(Map map)
        {
            Release(terrain);
            Release(Player);
            foreach (var m in meshes)
                Release(m);
            meshes.Clear();
            foreach (var m in materials)
                Release(m);
            materials.Clear();
            torches.Clear();
            torchRenderers.Clear();
            Map = map;
            terrain = new GameObject("Generated floor / seed " + map.settings.seed);
            floorMaterial = MaterialFor("Dungeon/ContinuousFloor", Color.white);
            floorMaterial.mainTexture = CreateStone();
            Geometry("Floor", G.Paths(map.floor), floorMaterial, 1);
            var wallPaths = new PathsD();
            foreach (var ring in map.floor)
            {
                var p = ring.points.Concat(new[] { ring.points[0] }).ToList();
                wallPaths.AddRange(G.Stroke(p, .13));
                var collider = new GameObject("Wall collider", typeof(EdgeCollider2D));
                collider.transform.SetParent(terrain.transform, false);
                collider.GetComponent<EdgeCollider2D>().points = p.Select(v => (Vector2)World(v)).ToArray();
            }
            wallMaterial = MaterialFor("Sprites/Default", new Color(.18f, .25f, .21f));
            Geometry("Continuous boundary", G.Union(wallPaths), wallMaterial, .5f);
            var roles = new GameObject("Spatial roles");
            roles.transform.SetParent(terrain.transform, false);
            foreach (var room in map.rooms)
            {
                Color c = room.spec.purpose == "Hall" ? new Color(.82f, .64f, .36f, .42f) : room.spec.spatial.circulation == "passage" ? new Color(.85f, .74f, .44f, .35f) : room.spec.spatial.circulation == "gallery" ? new Color(.38f, .65f, .53f, .4f) : room.spec.access == "private" ? new Color(.42f, .57f, .67f, .35f) : new Color(.62f, .45f, .67f, .35f);
                var obj = Geometry("Role " + room.Id, room.Polygon, MaterialFor("Sprites/Default", c), .8f);
                obj.transform.SetParent(roles.transform, true);
            }
            Player = new GameObject("Knight", typeof(SpriteRenderer), typeof(Rigidbody2D), typeof(CircleCollider2D));
            playerRenderer = Player.GetComponent<SpriteRenderer>();
            playerRenderer.sprite = knightDown[0];
            playerRenderer.sortingOrder = 20;
            playerBody = Player.GetComponent<Rigidbody2D>();
            playerBody.gravityScale = 0;
            playerBody.freezeRotation = true;
            playerBody.bodyType = RigidbodyType2D.Kinematic;
            playerBody.useFullKinematicContacts = true;
            playerBody.collisionDetectionMode = CollisionDetectionMode2D.Continuous;
            Player.GetComponent<CircleCollider2D>().radius = .28125f;
            foreach (var room in map.rooms.Where(r => r.spec.purpose == "Hall" || r.spec.spatial.circulation == "gallery"))
            {
                var p = room.anchor + new V(0, 1.5);
                if (!G.Walkable(p, map.floor, .4))
                    continue;
                var torch = new GameObject("Torch", typeof(SpriteRenderer));
                torch.transform.SetParent(terrain.transform, false);
                torch.transform.position = World(p, -.1f);
                var renderer = torch.GetComponent<SpriteRenderer>();
                renderer.sprite = flames[0];
                renderer.sortingOrder = 5;
                torches.Add(torch);
                torchRenderers.Add(renderer);
            }
            ResetPlayer();
            SetPlaying(Playing);
            if (!Playing)
                Fit();
            Physics2D.SyncTransforms();
        }
        Texture2D stone;
        Texture2D CreateStone()
        {
            if (stone != null)
                return stone;
            stone = new Texture2D(64, 64, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Repeat };
            for (int y = 0; y < 4; y++)
            for (int x = 0; x < 4; x++)
            {
                int tile = (x * 7 + y * 3) % 16;
                stone.SetPixels(x * 16, y * 16, 16, 16, atlas.GetPixels(2 + tile * 20, atlas.height - 18, 16, 16));
            }
            stone.Apply();
            return stone;
        }
        public void SetPlaying(bool value)
        {
            Playing = value;
            if (floorMaterial != null)
            {
                floorMaterial.SetFloat("_Play", value ? 1 : 0);
                floorMaterial.SetFloat("_Grid", Grid ? 1 : 0);
                floorMaterial.color = value ? new Color(.8f, .9f, .9f) : Color.white;
                wallMaterial.color = value ? new Color(.43f, .53f, .47f) : new Color(.18f, .25f, .21f);
                terrain.transform.Find("Spatial roles").gameObject.SetActive(!value && ShowRoles);
            }
            if (Player != null)
                Player.SetActive(value);
            foreach (var torch in torches)
                torch.SetActive(value);
            ViewCamera.backgroundColor = value ? new Color(.045f, .075f, .09f) : new Color(.90f, .92f, .88f);
            if (value)
            {
                Follow = true;
                ViewCamera.orthographicSize = 10;
                CenterOnPlayer();
            }
        }
        public void RefreshDrawing()
        {
            if (floorMaterial != null)
                floorMaterial.SetFloat("_Grid", Grid ? 1 : 0);
            if (terrain != null)
                terrain.transform.Find("Spatial roles").gameObject.SetActive(!Playing && ShowRoles);
        }
        public void ResetPlayer()
        {
            if (Map == null || Player == null)
                return;
            Position = Map.entrance;
            Player.transform.position = World(Position, -.2f);
            playerBody.position = (Vector2)World(Position);
            Follow = true;
            CenterOnPlayer();
        }
        public void SetPosition(V p)
        {
            if (!G.Walkable(p, Map.floor))
                throw new ArgumentException("Invalid player position");
            Position = p;
            Player.transform.position = World(p, -.2f);
            playerBody.position = (Vector2)World(p);
            CenterOnPlayer();
        }
        public void MovePlayer(V delta)
        {
            Position = Movement.Move(Map, Position, delta);
            playerBody.MovePosition((Vector2)World(Position));
        }
        public void SavePng(string path)
        {
            // Render the actual map camera, also usable in background builds without a display surface.
            int width = Math.Max(1, Mathf.RoundToInt(ViewCamera.pixelWidth)), height = Math.Max(1, Mathf.RoundToInt(ViewCamera.pixelHeight));
            var oldTarget = ViewCamera.targetTexture;
            var oldRect = ViewCamera.rect;
            var oldActive = RenderTexture.active;
            var target = new RenderTexture(width, height, 24);
            var texture = new Texture2D(width, height, TextureFormat.RGB24, false);
            try
            {
                target.Create();
                ViewCamera.targetTexture = target;
                ViewCamera.rect = new Rect(0, 0, 1, 1);
                ViewCamera.Render();
                RenderTexture.active = target;
                texture.ReadPixels(new Rect(0, 0, width, height), 0, 0);
                texture.Apply();
                System.IO.File.WriteAllBytes(path, texture.EncodeToPNG());
            }
            finally { ViewCamera.targetTexture = oldTarget; ViewCamera.rect = oldRect; RenderTexture.active = oldActive; target.Release(); Release(target); Release(texture); }
        }
        public void Fit()
        {
            if (Map == null)
                return;
            var b = G.Bounds(Map.floor.SelectMany(r => r.points));
            float aspect = ViewCamera.aspect;
            ViewCamera.orthographicSize = (float)Math.Max((b.h + 7) / 2, (b.w + 7) / (2 * aspect));
            ViewCamera.transform.position = new Vector3((float)b.Center.x, (float)-b.Center.y, -30);
            Follow = false;
        }
        void CenterOnPlayer()
        {
            if (Player != null && Playing)
                ViewCamera.transform.position = new Vector3(Player.transform.position.x, Player.transform.position.y, -30);
        }
        public bool TextFocused;
        void Update()
        {
            if (Map == null)
                return;
            elapsed += Time.unscaledDeltaTime;
            bool over = ViewCamera.pixelRect.Contains(Input.mousePosition);
            if (over && Input.mouseScrollDelta.y != 0)
            {
                var before = ViewCamera.ScreenToWorldPoint(Input.mousePosition);
                ViewCamera.orthographicSize = Mathf.Clamp(ViewCamera.orthographicSize * Mathf.Exp(-Input.mouseScrollDelta.y * .12f), 3, 90);
                var after = ViewCamera.ScreenToWorldPoint(Input.mousePosition);
                ViewCamera.transform.position += before - after;
                Follow = false;
            }
            if (over && (Input.GetMouseButtonDown(0) || Input.GetMouseButtonDown(2)))
            {
                dragging = true;
                dragStart = Input.mousePosition;
                dragCamera = ViewCamera.transform.position;
                Follow = false;
            }
            if (dragging)
            {
                var delta = Input.mousePosition - dragStart;
                float scale = ViewCamera.orthographicSize * 2 / ViewCamera.pixelHeight;
                ViewCamera.transform.position = dragCamera - new Vector3(delta.x * scale, delta.y * scale, 0);
                if (!Input.GetMouseButton(0) && !Input.GetMouseButton(2))
                    dragging = false;
            }
            if (!TextFocused && Input.GetKeyDown(KeyCode.Alpha0))
                Fit();
            if (!TextFocused && Input.GetKeyDown(KeyCode.R))
                ResetPlayer();
            if (Playing && playerRenderer != null)
            {
                playerRenderer.sprite = (up ? knightUp : knightDown)[moving ? (int)(elapsed * 10) % 8 : 0];
                playerRenderer.flipX = horizontal < 0;
                foreach (var torch in torchRenderers)
                    torch.sprite = flames[(int)(elapsed * 8) % 4];
            }
        }
        void FixedUpdate()
        {
            if (!Playing || Map == null || TextFocused || dragging)
                return;
            float x = (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1 : 0) - (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? 1 : 0), y = (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow) ? 1 : 0) - (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow) ? 1 : 0);
            var input = new V(x, y);
            moving = input.Length > 0;
            if (!moving)
                return;
            if (x != 0)
                horizontal = (int)x;
            if (y != 0)
                up = y < 0;
            float speed = Input.GetKey(KeyCode.Space) || Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift) ? 12 : 4;
            MovePlayer(input.Unit * (speed * Time.fixedDeltaTime));
            Follow = true;
        }
        void LateUpdate()
        {
            if (Playing && Follow)
                CenterOnPlayer();
        }
        void OnDestroy()
        {
            Release(stone);
            foreach (var m in meshes)
                Release(m);
            foreach (var m in materials)
                Release(m);
        }
    }
}
