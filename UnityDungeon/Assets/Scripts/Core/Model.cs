using System;
using System.Collections.Generic;
using System.Linq;
using Clipper2Lib;

namespace DungeonGen.Core
{
    [Serializable]
    public struct V
    {
        public double x, y;
        public V(double x, double y)
        {
            this.x = x;
            this.y = y;
        }
        public static V operator +(V a, V b) => new V(a.x + b.x, a.y + b.y);
        public static V operator -(V a, V b) => new V(a.x - b.x, a.y - b.y);
        public static V operator -(V a) => new V(-a.x, -a.y);
        public static V operator *(V a, double s) => new V(a.x * s, a.y * s);
        public double Length => Math.Sqrt(x * x + y * y);
        public V Unit => this * (1 / Math.Max(1e-12, Length));
        public static double Dot(V a, V b) => a.x * b.x + a.y * b.y;
        public static double Cross(V a, V b) => a.x * b.y - a.y * b.x;
        public static double Distance(V a, V b) => (a - b).Length;
        public override string ToString() => x.ToString("0.####", System.Globalization.CultureInfo.InvariantCulture) + "," + y.ToString("0.####", System.Globalization.CultureInfo.InvariantCulture);
    }
    [Serializable]
    public class Settings
    {
        public string seed = "1473", shapes = "mixed";
        public int rooms = 20;
        public double loops = .55, compactness = .65, maxCorridorLength = 12;
        public bool curves = true, diagonals = true;
        public Settings Copy() => (Settings)MemberwiseClone();
    }
    [Serializable]
    public class Spatial
    {
        public string topology = "terminal", circulation = "room", doorRelation = "any", portLayout = "", organization = "", regionAxis = "y";
        public int minimumFaces = 1, frontageCount, galleryLength = 12, passageLength = 8;
        public bool passageTurn, goal, mainRoute;
    }
    [Serializable]
    public class Spec
    {
        public int id, parent = -1; public string purpose = "Terminal room", access = "private", district = "Entry", construction = "rectangle", focal = "";
        public double minArea = 30, maxArea = 64; public Spatial spatial = new Spatial();
    }
    [Serializable]
    public class Rect
    {
        public double x, y, w, h; public Rect()
        {
        }
        public Rect(double x, double y, double w, double h)
        {
            this.x = x;
            this.y = y;
            this.w = w;
            this.h = h;
        }
        public V Center => new V(x + w / 2, y + h / 2);
    }
    [Serializable]
    public class Ring
    {
        public List<V> points = new List<V>(); public Ring()
        {
        }
        public Ring(IEnumerable<V> p)
        {
            points = p.ToList();
        }
    }
    [Serializable]
    public class Port
    {
        public V point, normal; public bool paired, endcap; public string socket = "";
        public Port Shift(V delta) => new Port { point = point + delta, normal = normal, paired = paired, endcap = endcap, socket = socket };
    }
    [Serializable]
    public class Room
    {
        public Spec spec; public string shape; public List<Ring> rings = new List<Ring>(); public List<Rect> components = new List<Rect>();
        public V anchor, regularCenter; public int sides; public double radius;
        [NonSerialized] public List<Port> ports;
        [NonSerialized] public PathsD polygon;
        [NonSerialized] public Rect bounds;
        public int Id => spec.id;
        public PathsD Polygon => polygon ?? (polygon = G.Paths(rings));
        public Rect Bounds => bounds ?? (bounds = G.Bounds(rings.SelectMany(r => r.points)));
    }
    [Serializable]
    public class Link
    {
        public int from, to, intent = -1; public Port a, b; public bool loop; public string type = "straight";
        public double width = 2; public List<V> path = new List<V>();
        [NonSerialized] PathsD polygon, clearance;
        public PathsD Polygon => polygon ?? (polygon = G.Stroke(path, width));
        public PathsD Clearance => clearance ?? (clearance = G.Stroke(path, width + 1));
        public double Length => G.Length(path);
    }
    public class ReturnIntent
    {
        public int id, from, to; public List<int> treePath; public double score;
    }
    public class ProgramPlan
    {
        public List<Spec> specs = new List<Spec>(); public int objective, revision, minimumReturns, targetReturns;
        public List<ReturnIntent> returns = new List<ReturnIntent>();
    }
    [Serializable]
    public class Quality
    {
        public double aspect, principalAspect, occupancy, maxBranchTravel, cycleCoverage, largestEmptyFraction, repetition, score;
        public int serialRun; public bool accepted;
    }
    [Serializable]
    public class Map
    {
        public string version = "unity-csharp-1"; public Settings settings;
        public List<Room> rooms = new List<Room>(); public List<Link> links = new List<Link>(); public List<Ring> floor = new List<Ring>();
        public V entrance, exit; public int objective, revision, attempts; public Quality quality;
        public List<V> route = new List<V>(); public double milliseconds;
        public List<string> warnings = new List<string>();
    }
    // Identical FNV-1a / Mulberry32 streams to random.ts; never System.Random or UnityEngine.Random.
    public sealed class Rng
    {
        uint state; public Rng(string seed)
        {
            unchecked
            {
                state = 2166136261;
                for (int i = 0; i < seed.Length; i++)
                {
                    int c = char.ConvertToUtf32(seed, i);
                    if (c > 65535)
                        i++;
                    state ^= (uint)c;
                    state *= 16777619;
                }
            }
        }
        public double Next()
        {
            unchecked
            {
                state += 0x6d2b79f5;
                uint t = (state ^ (state >> 15)) * (1 | state);
                t ^= t + (t ^ (t >> 7)) * (61 | t);
                return (t ^ (t >> 14)) / 4294967296.0;
            }
        }
        public int Int(int a, int b) => a + (int)Math.Floor(Next() * (b - a + 1));
        public List<T> Shuffle<T>(IEnumerable<T> items)
        {
            var a = items.ToList();
            for (int i = a.Count - 1; i > 0; i--)
            {
                int j = Int(0, i);
                var t = a[i];
                a[i] = a[j];
                a[j] = t;
            }
            return a;
        }
        public static int Round(double v) => (int)Math.Floor(v + .5);
        public static double Half(double v) => Math.Floor(v * 2 + .5) / 2;
    }
}
