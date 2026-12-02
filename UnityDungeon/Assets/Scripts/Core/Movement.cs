using System;
namespace DungeonGen.Core
{
    public static class Movement
    {
        // Substeps plus radius-to-boundary tests keep sprint motion inside the same continuous floor.
        public static V Move(Map map, V from, V delta, double radius = .28125)
        {
            int steps = Math.Max(1, (int)Math.Ceiling(delta.Length / .12));
            var step = delta * (1.0 / steps);
            var at = from;
            for (int i = 0; i < steps; i++)
            {
                var wanted = at + step;
                if (G.Walkable(wanted, map.floor, radius))
                {
                    at = wanted;
                    continue;
                }
                var x = at + new V(step.x, 0);
                if (G.Walkable(x, map.floor, radius))
                    at = x;
                var y = at + new V(0, step.y);
                if (G.Walkable(y, map.floor, radius))
                    at = y;
            }
            return at;
        }
    }
}
