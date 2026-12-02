public static class VillageBuildingTemplates
{
    // Depth slices: slices[z][y][x]. Z = 0 is the front and Y = 0 is the floor.
    // #: air
    // .: leave the existing block unchanged
    // P: planks
    // S: stone
    // C: cobblestone
    // L: oak log
    // B: stone bricks
    // M: mossy stone bricks
    // D: dirt
    // G: grass
    public static readonly VillageBuildingTemplate PlankHouse =
        VillageBuildingImporter.Import(
            "Plank House",
            new string[][]
            {
                new string[]
                {
                    ".........",
                    ".#######.",
                    ".#######.",
                    ".#######.",
                    "P#######P",
                    ".P#####P.",
                    "..P###P..",
                    "...PPP..."
                },
                new string[]
                {
                    ".LCCCCCL.",
                    ".LCC#CCL.",
                    ".LPP#PPL.",
                    ".LPPPPPL.",
                    "PLPPPPPLP",
                    ".PPPPPPP.",
                    "..PPPPP..",
                    "...PPP..."
                },
                new string[]
                {
                    ".CCCCCCC.",
                    ".C#####C.",
                    ".P#####P.",
                    ".P#####P.",
                    "PP#####PP",
                    ".P#####P.",
                    "..P###P..",
                    "...PPP..."
                },
                new string[]
                {
                    ".CCCCCCC.",
                    ".C#####C.",
                    ".P#####P.",
                    ".P#####P.",
                    "PP#####PP",
                    ".P#####P.",
                    "..P###P..",
                    "...PPP..."
                },
                new string[]
                {
                    ".CCCCCCC.",
                    ".C#####C.",
                    ".P#####P.",
                    ".P#####P.",
                    "PP#####PP",
                    ".P#####P.",
                    "..P###P..",
                    "...PPP..."
                },
                new string[]
                {
                    ".CCCCCCC.",
                    ".C#####C.",
                    ".P#####P.",
                    ".P#####P.",
                    "PP#####PP",
                    ".P#####P.",
                    "..P###P..",
                    "...PPP..."
                },
                new string[]
                {
                    ".CCCCCCC.",
                    ".C#####C.",
                    ".P#####P.",
                    ".P#####P.",
                    "PP#####PP",
                    ".P#####P.",
                    "..P###P..",
                    "...PPP..."
                },
                new string[]
                {
                    ".CCCCCCC.",
                    ".C#####C.",
                    ".P#####P.",
                    ".P#####P.",
                    "PP#####PP",
                    ".P#####P.",
                    "..P###P..",
                    "...PPP..."
                },
                new string[]
                {
                    ".CCCCCCC.",
                    ".C#####C.",
                    ".P#####P.",
                    ".P#####P.",
                    "PP#####PP",
                    ".P#####P.",
                    "..P###P..",
                    "...PPP..."
                },
                new string[]
                {
                    ".LCCCCCL.",
                    ".LCCCCCL.",
                    ".LPPPPPL.",
                    ".LPPPPPL.",
                    "PLPPPPPLP",
                    ".PPPPPPP.",
                    "..PPPPP..",
                    "...PPP..."
                },
                new string[]
                {
                    ".........",
                    ".........",
                    ".........",
                    ".........",
                    "P.......P",
                    ".P.....P.",
                    "..P...P..",
                    "...PPP..."
                }
            }
        );
    public static readonly VillageBuildingTemplate Hut =
        VillageBuildingImporter.Import(
            "Hut",
            new string[][]
            {
                new string[]
                {
                    "CCCCC",
                    "LP#PL",
                    "LP#PL",
                    "LPPPL",
                    "LPPPL",
                    "PPPPP",
                },
                new string[]
                {
                    "CCCCC",
                    "P###P",
                    "P###P",
                    "P###P",
                    "P###P",
                    "PPPPP",
                },
                new string[]
                {
                    "CCCCC",
                    "P###P",
                    "#####",
                    "#####",
                    "P###P",
                    "PPPPP",
                },
                new string[]
                {
                    "CCCCC",
                    "P###P",
                    "P###P",
                    "P###P",
                    "P###P",
                    "PPPPP",
                },
                new string[]
                {
                    "CCCCC",
                    "LPPPL",
                    "LP#PL",
                    "LP#PL",
                    "LPPPL",
                    "PPPPP",
                }
            }
        );

    public static readonly System.Collections.Generic.IReadOnlyList<VillageBuildingTemplate> All =
        System.Array.AsReadOnly(new VillageBuildingTemplate[] { PlankHouse, Hut });
}

