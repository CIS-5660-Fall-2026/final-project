using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Rendering;

public struct MeshConstructionData
{
    public Vector3[] vertices;
    public int[] triangles;
    public Vector2[] uvs;
}

public enum BlockType
{
    Air,
    Dirt,
    Grass,
    Stone,
    WoodPlank,
    Path,
    StoneBrick,
    MossyStoneBrick,
    Deepslate,
    CoalOre,
    DeepslateCoalOre,
    Andesite,
    Dripstone,
    TallGrass,
    Seagrass,
    Cobblestone,
    OakLog
}

[RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
public class ChunkTerrainGenerator : MonoBehaviour
{
    [Header("Chunk Settings")]
    [SerializeField] private int ChunkWidth = 50;
    private const int ChunkHeight = 200;
    private const int AtlasColumns = 5;
    private const int AtlasRows = 4;
    private const float AtlasTileInset = 0.001f;
    private const int DungeonRoomWidth = 9;
    private const int DungeonRoomHeight = 5;
    private const int DungeonCorridorWidth = 3;
    private const int DungeonCorridorHeight = 3;
    private const int DungeonRoomSeparation = 2;
    private const int VillageRoadWidth = 3;
    private const int VillageFoundationDepth = 3;

    [Header("Terrain Noise")]
    [SerializeField] private int seed;
    [SerializeField, Min(0)] private int baseTerrainHeight = 100;
    [SerializeField, Min(0)] private float terrainAmplitudeDirt = 20.0f;
    [SerializeField] private float terrainAmplitudeStone = 20.0f;
    [SerializeField] private float noiseScale = 0.05f;
    [SerializeField, Min(0)] private int deepslateHeight = 30;
    [SerializeField, Min(0)] private int deepslateTransitionHeight = 8;

    [Header("Vegetation")]
    [SerializeField, Range(0f, 1f)] private float tallGrassChance = 0.33f;
    [SerializeField, Range(0f, 1f)] private float seagrassChance = 0.12f;

    [Header("River")]
    [SerializeField] private bool generateRiver = true;
    [SerializeField, Min(1)] private int riverDepth = 5;
    [SerializeField, Range(0.001f, 0.5f)] private float riverWidth = 0.06f;
    [SerializeField, Range(0.001f, 0.5f)] private float riverBankWidth = 0.12f;
    [SerializeField, Min(0.001f)] private float riverNoiseScale = 0.015f;
    [SerializeField, Min(0.001f)] private float riverWarpNoiseScale = 0.008f;
    [SerializeField, Min(0.0f)] private float riverWarpStrength = 18.0f;

    [Header("Large Cave")]
    [SerializeField] private bool generateLargeCave = true;
    [SerializeField, Min(1)] private int minimumCaveY = 5;
    [SerializeField] private float caveCenterY = 55.0f;
    [SerializeField, Range(0.1f, 0.6f)] private float caveHorizontalRadiusFraction = 0.4f;
    [SerializeField, Min(1.0f)] private float caveVerticalRadius = 25.0f;
    [SerializeField, Min(0.001f)] private float caveShapeNoiseScale = 0.025f;
    [SerializeField, Range(0.0f, 1.0f)] private float caveShapeNoiseStrength = 0.35f;
    [SerializeField, Min(0.001f)] private float caveDetailNoiseScale = 0.08f;
    [SerializeField, Range(0.0f, 0.5f)] private float caveDetailNoiseStrength = 0.08f;
    [SerializeField, Min(0.001f)] private float caveWarpNoiseScale = 0.018f;
    [SerializeField, Min(0.0f)] private float caveWarpStrength = 8.0f;
    [SerializeField, Range(-0.5f, 0.5f)] private float caveThreshold = 0.05f;

    [Header("Dungeon")]
    [SerializeField] private bool generateDungeon = true;
    [SerializeField, Min(1)] private int dungeonRoomCount = 8;
    [SerializeField, Min(0)] private int dungeonFloorY = 40;
    [SerializeField, Range(0.0f, 1.0f)] private float dungeonMossBrickChance = 0.15f;

    [Header("Village")]
    [SerializeField] private bool generateVillage = true;
    [SerializeField, Range(1, 8)] private int villageBuildingCount = 6;
    [SerializeField, Min(1)] private int villageCandidateCount = 24;
    [SerializeField, Min(0)] private int villageBuildingSpacing = 2;

    [Header("Water")]
    [SerializeField] private GameObject waterPrefab;
    [SerializeField] private int waterHeight = 100;
    private const float waterVerticalOffset = 0.05f;

    public bool IsGenerating { get; private set; }

    private GameObject waterInstance;
    private Mesh riverWaterMesh;
    private MeshFilter vegetationMeshFilter;
    private Material vegetationMaterial;

    private static readonly Vector3Int[] NeighborDirections =
    {
        Vector3Int.left,
        Vector3Int.right,
        Vector3Int.down,
        Vector3Int.up,
        Vector3Int.back,
        Vector3Int.forward
    };

    private static readonly Vector3[,] FaceVertices =
    {
        {
            new Vector3(0, 0, 1), new Vector3(0, 1, 1),
            new Vector3(0, 1, 0), new Vector3(0, 0, 0)
        },
        {
            new Vector3(1, 0, 0), new Vector3(1, 1, 0),
            new Vector3(1, 1, 1), new Vector3(1, 0, 1)
        },
        {
            new Vector3(0, 0, 1), new Vector3(0, 0, 0),
            new Vector3(1, 0, 0), new Vector3(1, 0, 1)
        },
        {
            new Vector3(0, 1, 0), new Vector3(0, 1, 1),
            new Vector3(1, 1, 1), new Vector3(1, 1, 0)
        },
        {
            new Vector3(0, 0, 0), new Vector3(0, 1, 0),
            new Vector3(1, 1, 0), new Vector3(1, 0, 0)
        },
        {
            new Vector3(1, 0, 1), new Vector3(1, 1, 1),
            new Vector3(0, 1, 1), new Vector3(0, 0, 1)
        }
    };

    private static readonly Vector2[] FaceUvs =
    {
        new Vector2(0, 0),
        new Vector2(0, 1),
        new Vector2(1, 1),
        new Vector2(1, 0)
    };

    private static readonly Vector3[,] PlantQuads =
    {
        {
            new Vector3(0.15f, 0f, 0.15f), new Vector3(0.15f, 1f, 0.15f),
            new Vector3(0.85f, 1f, 0.85f), new Vector3(0.85f, 0f, 0.85f)
        },
        {
            new Vector3(0.15f, 0f, 0.85f), new Vector3(0.15f, 1f, 0.85f),
            new Vector3(0.85f, 1f, 0.15f), new Vector3(0.85f, 0f, 0.15f)
        }
    };

    // Coordinates are (column, row) from the top-left of the atlas.
    private static Vector2Int GetAtlasTile(BlockType block, int face)
    {
        switch (block)
        {
            case BlockType.Grass:
                return new Vector2Int(face == 2 ? 0 : face == 3 ? 2 : 1, 0);
            case BlockType.Path:
                return new Vector2Int(face == 2 ? 0 : face == 3 ? 4 : 3, 0);
            case BlockType.Stone: return new Vector2Int(0, 1);
            case BlockType.Deepslate: return new Vector2Int(1, 1);
            case BlockType.CoalOre: return new Vector2Int(2, 1);
            case BlockType.DeepslateCoalOre: return new Vector2Int(3, 1);
            case BlockType.Andesite: return new Vector2Int(4, 1);
            case BlockType.StoneBrick: return new Vector2Int(0, 2);
            case BlockType.MossyStoneBrick: return new Vector2Int(1, 2);
            case BlockType.Dripstone: return new Vector2Int(2, 2);
            case BlockType.WoodPlank: return new Vector2Int(4, 2);
            case BlockType.TallGrass: return new Vector2Int(0, 3);
            case BlockType.Seagrass: return new Vector2Int(1, 3);
            case BlockType.Cobblestone: return new Vector2Int(2, 3);
            case BlockType.OakLog: return new Vector2Int(3, 3);
            default: return new Vector2Int(0, 0);
        }
    }

    private void Start()
    {
        GenerateChunk();
    }

    private BlockType[,,] GenerateBlockMap(out int[,] riverWaterBottoms)
    {
        bool hasWater = generateRiver && waterPrefab != null;
        // Zero is a dry column. Water starts at the top of the riverbed block.
        riverWaterBottoms = new int[ChunkWidth, ChunkWidth];
        BlockType[,,] blocks = new BlockType[ChunkWidth, ChunkHeight, ChunkWidth];
        int[,] surfaceHeights = new int[ChunkWidth, ChunkWidth];
        float[,] riverInfluences = new float[ChunkWidth, ChunkWidth];
        System.Random seedRandom = new System.Random(seed);
        float noiseOffsetX = seedRandom.Next(-100000, 100001);
        float noiseOffsetZ = seedRandom.Next(-100000, 100001);
        int riverSeed = unchecked(seed * 1103515245 + 12345);
        int riverWarpSeedX = unchecked(riverSeed + 1301);
        int riverWarpSeedZ = unchecked(riverSeed + 2903);
        int riverBedHeight = Mathf.Clamp(waterHeight - riverDepth, 0, ChunkHeight - 1);

        // Base chunk
        for (int x = 0; x < ChunkWidth; x++)
        {
            for (int z = 0; z < ChunkWidth; z++)
            {
                float terrainNoise = Mathf.PerlinNoise(
                    noiseOffsetX + x * noiseScale,
                    noiseOffsetZ + z * noiseScale
                );
                int stoneHeight = Mathf.Clamp(
                    Mathf.RoundToInt(
                        baseTerrainHeight +
                        terrainNoise * terrainAmplitudeStone
                    ),
                    0,
                    ChunkHeight - 1
                );
                int dirtHeight = Mathf.Clamp(
                    Mathf.RoundToInt(
                        stoneHeight +
                        terrainNoise * terrainAmplitudeDirt
                    ),
                    0,
                    ChunkHeight - 1
                );
                float riverInfluence = 0.0f;

                if (generateRiver)
                {
                    float sampleX = x + 0.5f;
                    float sampleZ = z + 0.5f;
                    float riverWarpX = SampleValueNoise3D(
                        sampleX * riverWarpNoiseScale,
                        17.31f,
                        sampleZ * riverWarpNoiseScale,
                        riverWarpSeedX
                    ) * riverWarpStrength;
                    float riverWarpZ = SampleValueNoise3D(
                        sampleX * riverWarpNoiseScale,
                        31.73f,
                        sampleZ * riverWarpNoiseScale,
                        riverWarpSeedZ
                    ) * riverWarpStrength;
                    float riverDistance = Mathf.Abs(SampleValueNoise3D(
                        (sampleX + riverWarpX) * riverNoiseScale,
                        53.19f,
                        (sampleZ + riverWarpZ) * riverNoiseScale,
                        riverSeed
                    ));
                    float bankBlend = Mathf.Clamp01(
                        (riverDistance - riverWidth) / Mathf.Max(0.0001f, riverBankWidth)
                    );
                    bankBlend = bankBlend * bankBlend * (3.0f - 2.0f * bankBlend);
                    riverInfluence = 1.0f - bankBlend;
                    int carvedHeight = Mathf.RoundToInt(
                        dirtHeight + (riverBedHeight - dirtHeight) * riverInfluence
                    );
                    dirtHeight = Mathf.Min(dirtHeight, carvedHeight);
                    stoneHeight = Mathf.Min(stoneHeight, dirtHeight);
                }

                riverInfluences[x, z] = riverInfluence;
                surfaceHeights[x, z] = dirtHeight;
                if (hasWater && riverInfluence > 0.5f && dirtHeight < waterHeight)
                {
                    riverWaterBottoms[x, z] = dirtHeight + 1;
                }

                for (int y = 0; y <= dirtHeight; y++)
                {
                    blocks[x, y, z] = y <= stoneHeight ? BlockType.Stone : BlockType.Dirt;
                }

                if (riverInfluence > 0.0f)
                {
                    blocks[x, dirtHeight, z] = BlockType.Dirt;
                }

            }
        }

        // Assign underground materials before caves and structures cut through them.
        int deepslateSeed = unchecked(seed + 1812433253);
        int andesiteSeed = unchecked(seed + 11797);
        int coalSeed = unchecked(seed + 94819);

        for (int x = 0; x < ChunkWidth; x++)
        {
            for (int z = 0; z < ChunkWidth; z++)
            {
                int localDeepslateHeight = deepslateHeight + Mathf.RoundToInt(
                    SampleValueNoise3D(x * 0.08f, 0f, z * 0.08f, deepslateSeed) *
                    deepslateTransitionHeight
                );

                for (int y = 0; y <= surfaceHeights[x, z]; y++)
                {
                    if (blocks[x, y, z] != BlockType.Stone)
                    {
                        continue;
                    }

                    BlockType rock = y < localDeepslateHeight ? BlockType.Deepslate : BlockType.Stone;
                    if (rock == BlockType.Stone &&
                        SampleValueNoise3D(x * 0.10f, y * 0.13f, z * 0.10f, andesiteSeed) > 0.42f)
                    {
                        rock = BlockType.Andesite;
                    }

                    if (rock != BlockType.Andesite &&
                        SampleValueNoise3D(x * 0.28f, y * 0.33f, z * 0.28f, coalSeed) > 0.827f)
                    {
                        rock = rock == BlockType.Deepslate ? BlockType.DeepslateCoalOre : BlockType.CoalOre;
                    }

                    blocks[x, y, z] = rock;
                }
            }
        }

        // Cave
        if (generateLargeCave)
        {
            int caveSeed = unchecked(seed * 73428767 + 912367421);
            System.Random caveParameterRandom = new System.Random(caveSeed);
            float caveCenterX = 0.5f + (float)caveParameterRandom.NextDouble() * (ChunkWidth - 1.0f);
            float caveCenterZ = 0.5f + (float)caveParameterRandom.NextDouble() * (ChunkWidth - 1.0f);
            float caveHorizontalRadius = ChunkWidth * caveHorizontalRadiusFraction;
            int warpSeedX = unchecked(caveSeed + 101);
            int warpSeedY = unchecked(caveSeed + 307);
            int warpSeedZ = unchecked(caveSeed + 503);
            int shapeSeed = unchecked(caveSeed + 701);
            int detailSeed = unchecked(caveSeed + 907);
            int dripstoneSeed = unchecked(caveSeed + 1217);
            int firstCarveY = Mathf.Max(1, minimumCaveY);

            for (int x = 0; x < ChunkWidth; x++)
            {
                for (int z = 0; z < ChunkWidth; z++)
                {
                    int highestCarveY = surfaceHeights[x, z];

                    // Protect the bed and the adjacent bank columns from sideways openings.
                    for (int bankX = Mathf.Max(0, x - 1); bankX <= Mathf.Min(ChunkWidth - 1, x + 1); bankX++)
                    {
                        for (int bankZ = Mathf.Max(0, z - 1); bankZ <= Mathf.Min(ChunkWidth - 1, z + 1); bankZ++)
                        {
                            if (riverWaterBottoms[bankX, bankZ] > 0)
                            {
                                highestCarveY = Mathf.Min(
                                    highestCarveY,
                                    surfaceHeights[bankX, bankZ] - 1
                                );
                            }
                        }
                    }

                    for (int y = firstCarveY; y <= highestCarveY; y++)
                    {
                        float sampleX = x + 0.5f;
                        float sampleY = y + 0.5f;
                        float sampleZ = z + 0.5f;
                        float coreX = (sampleX - caveCenterX) / caveHorizontalRadius;
                        float coreY = (sampleY - caveCenterY) / caveVerticalRadius;
                        float coreZ = (sampleZ - caveCenterZ) / caveHorizontalRadius;
                        float coreDistanceSquared = coreX * coreX + coreY * coreY + coreZ * coreZ;
                        float warpX = SampleValueNoise3D(
                            sampleX * caveWarpNoiseScale,
                            sampleY * caveWarpNoiseScale,
                            sampleZ * caveWarpNoiseScale,
                            warpSeedX
                        ) * caveWarpStrength;
                        float warpY = SampleValueNoise3D(
                            sampleX * caveWarpNoiseScale,
                            sampleY * caveWarpNoiseScale,
                            sampleZ * caveWarpNoiseScale,
                            warpSeedY
                        ) * caveWarpStrength * 0.35f;
                        float warpZ = SampleValueNoise3D(
                            sampleX * caveWarpNoiseScale,
                            sampleY * caveWarpNoiseScale,
                            sampleZ * caveWarpNoiseScale,
                            warpSeedZ
                        ) * caveWarpStrength;
                        float warpedX = sampleX + warpX;
                        float warpedY = sampleY + warpY;
                        float warpedZ = sampleZ + warpZ;
                        float normalizedX = (warpedX - caveCenterX) / caveHorizontalRadius;
                        float normalizedY = (warpedY - caveCenterY) / caveVerticalRadius;
                        float normalizedZ = (warpedZ - caveCenterZ) / caveHorizontalRadius;
                        float warpedDistanceSquared =
                            normalizedX * normalizedX +
                            normalizedY * normalizedY +
                            normalizedZ * normalizedZ;
                        float caveDensity =
                            1.0f - warpedDistanceSquared +
                            SampleValueNoise3D(
                                warpedX * caveShapeNoiseScale,
                                warpedY * caveShapeNoiseScale,
                                warpedZ * caveShapeNoiseScale,
                                shapeSeed
                            ) * caveShapeNoiseStrength +
                            SampleValueNoise3D(
                                warpedX * caveDetailNoiseScale,
                                warpedY * caveDetailNoiseScale,
                                warpedZ * caveDetailNoiseScale,
                                detailSeed
                            ) * caveDetailNoiseStrength;

                        bool insideGuaranteedCore = coreDistanceSquared < 0.45f;
                        bool insideDistortedBoundary =
                            warpedDistanceSquared < 1.6f &&
                            caveDensity > caveThreshold;

                        if (insideGuaranteedCore || insideDistortedBoundary)
                        {
                            blocks[x, y, z] = BlockType.Air;
                        }
                    }

                    // Only decorate natural rock directly above or below carved cave air.
                    for (int y = firstCarveY - 1; y <= Mathf.Min(highestCarveY + 1, surfaceHeights[x, z]); y++)
                    {
                        BlockType rock = blocks[x, y, z];
                        if (rock != BlockType.Stone && rock != BlockType.Deepslate && rock != BlockType.Andesite)
                        {
                            continue;
                        }

                        bool caveFloor = y < highestCarveY && blocks[x, y + 1, z] == BlockType.Air;
                        bool caveCeiling = y > firstCarveY && blocks[x, y - 1, z] == BlockType.Air;
                        if ((caveFloor || caveCeiling) &&
                            SampleValueNoise3D(x * 0.12f, y * 0.08f, z * 0.12f, dripstoneSeed) > 0.46f)
                        {
                            blocks[x, y, z] = BlockType.Dripstone;
                        }
                    }
                }
            }
        }

        // Dungeon
        if (generateDungeon)
        {
            int clampedDungeonFloorY = Mathf.Clamp(
                dungeonFloorY,
                0,
                ChunkHeight - DungeonRoomHeight - 2
            );
            int dungeonSeed = unchecked(seed * 1664525 + 1013904223);
            System.Random dungeonRandom = new System.Random(dungeonSeed);
            System.Random dungeonMossRandom = new System.Random(
                unchecked(dungeonSeed + 1597334677)
            );
            List<BoundsInt> dungeonRooms = new List<BoundsInt>();
            int placementAttempts = 0;
            int maximumPlacementAttempts = dungeonRoomCount * 50;

            while (
                dungeonRooms.Count < dungeonRoomCount &&
                placementAttempts < maximumPlacementAttempts
            )
            {
                placementAttempts++;
                int roomCenterX = dungeonRandom.Next(0, ChunkWidth);
                int roomCenterZ = dungeonRandom.Next(0, ChunkWidth);
                BoundsInt candidateRoom = new BoundsInt(
                    roomCenterX - DungeonRoomWidth / 2,
                    clampedDungeonFloorY + 1,
                    roomCenterZ - DungeonRoomWidth / 2,
                    DungeonRoomWidth,
                    DungeonRoomHeight,
                    DungeonRoomWidth
                );
                bool overlapsExistingRoom = false;

                for (int roomIndex = 0; roomIndex < dungeonRooms.Count; roomIndex++)
                {
                    BoundsInt existingRoom = dungeonRooms[roomIndex];

                    if (
                        candidateRoom.xMin < existingRoom.xMax + DungeonRoomSeparation &&
                        candidateRoom.xMax + DungeonRoomSeparation > existingRoom.xMin &&
                        candidateRoom.zMin < existingRoom.zMax + DungeonRoomSeparation &&
                        candidateRoom.zMax + DungeonRoomSeparation > existingRoom.zMin
                    )
                    {
                        overlapsExistingRoom = true;
                        break;
                    }
                }

                if (!overlapsExistingRoom)
                {
                    bool carvesAtLeastOneBlock = false;
                    int candidateStartX = Mathf.Max(0, candidateRoom.xMin);
                    int candidateEndX = Mathf.Min(ChunkWidth, candidateRoom.xMax);
                    int candidateStartY = Mathf.Max(0, candidateRoom.yMin);
                    int candidateEndY = Mathf.Min(ChunkHeight, candidateRoom.yMax);
                    int candidateStartZ = Mathf.Max(0, candidateRoom.zMin);
                    int candidateEndZ = Mathf.Min(ChunkWidth, candidateRoom.zMax);

                    for (
                        int x = candidateStartX;
                        x < candidateEndX && !carvesAtLeastOneBlock;
                        x++
                    )
                    {
                        for (
                            int y = candidateStartY;
                            y < candidateEndY && !carvesAtLeastOneBlock;
                            y++
                        )
                        {
                            for (int z = candidateStartZ; z < candidateEndZ; z++)
                            {
                                if (blocks[x, y, z] != BlockType.Air)
                                {
                                    carvesAtLeastOneBlock = true;
                                    break;
                                }
                            }
                        }
                    }

                    if (carvesAtLeastOneBlock)
                    {
                        dungeonRooms.Add(candidateRoom);
                    }
                }
            }

            for (int roomIndex = 0; roomIndex < dungeonRooms.Count; roomIndex++)
            {
                BuildDungeonRoom(
                    blocks,
                    dungeonRooms[roomIndex],
                    clampedDungeonFloorY,
                    dungeonMossRandom,
                    dungeonMossBrickChance
                );
            }

            if (dungeonRooms.Count > 1)
            {
                bool[] connectedRooms = new bool[dungeonRooms.Count];
                List<Vector2Int> dungeonConnections = new List<Vector2Int>();
                connectedRooms[0] = true;

                for (int connectedCount = 1; connectedCount < dungeonRooms.Count; connectedCount++)
                {
                    int bestConnectedRoom = -1;
                    int bestUnconnectedRoom = -1;
                    int bestDistanceSquared = int.MaxValue;

                    for (int connectedRoom = 0; connectedRoom < dungeonRooms.Count; connectedRoom++)
                    {
                        if (!connectedRooms[connectedRoom])
                        {
                            continue;
                        }

                        int connectedCenterX = dungeonRooms[connectedRoom].xMin + DungeonRoomWidth / 2;
                        int connectedCenterZ = dungeonRooms[connectedRoom].zMin + DungeonRoomWidth / 2;

                        for (int unconnectedRoom = 0; unconnectedRoom < dungeonRooms.Count; unconnectedRoom++)
                        {
                            if (connectedRooms[unconnectedRoom])
                            {
                                continue;
                            }

                            int unconnectedCenterX =
                                dungeonRooms[unconnectedRoom].xMin + DungeonRoomWidth / 2;
                            int unconnectedCenterZ =
                                dungeonRooms[unconnectedRoom].zMin + DungeonRoomWidth / 2;
                            int deltaX = connectedCenterX - unconnectedCenterX;
                            int deltaZ = connectedCenterZ - unconnectedCenterZ;
                            int distanceSquared = deltaX * deltaX + deltaZ * deltaZ;

                            if (distanceSquared < bestDistanceSquared)
                            {
                                bestDistanceSquared = distanceSquared;
                                bestConnectedRoom = connectedRoom;
                                bestUnconnectedRoom = unconnectedRoom;
                            }
                        }
                    }

                    if (bestUnconnectedRoom < 0)
                    {
                        break;
                    }

                    connectedRooms[bestUnconnectedRoom] = true;
                    dungeonConnections.Add(new Vector2Int(bestConnectedRoom, bestUnconnectedRoom));
                }

                for (
                    int connectionIndex = 0;
                    connectionIndex < dungeonConnections.Count;
                    connectionIndex++
                )
                {
                    BoundsInt startRoom = dungeonRooms[dungeonConnections[connectionIndex].x];
                    BoundsInt endRoom = dungeonRooms[dungeonConnections[connectionIndex].y];
                    Vector3Int start = new Vector3Int(
                        startRoom.xMin + DungeonRoomWidth / 2,
                        clampedDungeonFloorY,
                        startRoom.zMin + DungeonRoomWidth / 2
                    );
                    Vector3Int end = new Vector3Int(
                        endRoom.xMin + DungeonRoomWidth / 2,
                        clampedDungeonFloorY,
                        endRoom.zMin + DungeonRoomWidth / 2
                    );
                    Vector3Int corner;

                    if (dungeonRandom.Next(0, 2) == 0)
                    {
                        corner = new Vector3Int(end.x, clampedDungeonFloorY, start.z);
                    }
                    else
                    {
                        corner = new Vector3Int(start.x, clampedDungeonFloorY, end.z);
                    }

                    CarveDungeonCorridor(
                        blocks,
                        start,
                        corner,
                        dungeonRooms,
                        dungeonMossRandom,
                        dungeonMossBrickChance
                    );
                    CarveDungeonCorridor(
                        blocks,
                        corner,
                        end,
                        dungeonRooms,
                        dungeonMossRandom,
                        dungeonMossBrickChance
                    );
                }
            }
        }

        if (generateVillage)
        {
            int villageSeed = unchecked(seed * 22695477 + 1);
            System.Random villageRandom = new System.Random(villageSeed);
            System.Random buildingRandom = new System.Random(unchecked(villageSeed + 7331));
            int siteMargin = Mathf.Min(24, Mathf.Max(0, (ChunkWidth - 1) / 2));
            int minimumSiteCoordinate = siteMargin;
            int maximumSiteCoordinate = ChunkWidth - siteMargin;

            if (maximumSiteCoordinate <= minimumSiteCoordinate)
            {
                minimumSiteCoordinate = 0;
                maximumSiteCoordinate = ChunkWidth;
            }

            int villageSiteX = ChunkWidth / 2;
            int villageSiteZ = ChunkWidth / 2;
            float bestSiteScore = float.NegativeInfinity;

            for (int candidateIndex = 0; candidateIndex < villageCandidateCount; candidateIndex++)
            {
                int candidateX = villageRandom.Next(minimumSiteCoordinate, maximumSiteCoordinate);
                int candidateZ = villageRandom.Next(minimumSiteCoordinate, maximumSiteCoordinate);
                int sampleStartX = Mathf.Max(0, candidateX - 10);
                int sampleEndX = Mathf.Min(ChunkWidth, candidateX + 11);
                int sampleStartZ = Mathf.Max(0, candidateZ - 10);
                int sampleEndZ = Mathf.Min(ChunkWidth, candidateZ + 11);
                int minimumHeight = int.MaxValue;
                int maximumHeight = int.MinValue;
                int underwaterColumns = 0;
                float nearbyRiverInfluence = 0.0f;

                for (int x = sampleStartX; x < sampleEndX; x++)
                {
                    for (int z = sampleStartZ; z < sampleEndZ; z++)
                    {
                        int columnHeight = surfaceHeights[x, z];
                        minimumHeight = Mathf.Min(minimumHeight, columnHeight);
                        maximumHeight = Mathf.Max(maximumHeight, columnHeight);
                        if (columnHeight < waterHeight)
                        {
                            underwaterColumns++;
                        }

                        nearbyRiverInfluence = Mathf.Max(
                            nearbyRiverInfluence,
                            riverInfluences[x, z]
                        );
                    }
                }

                float siteScore =
                    -(maximumHeight - minimumHeight) * 20.0f -
                    underwaterColumns * 3.0f -
                    riverInfluences[candidateX, candidateZ] * 100.0f +
                    nearbyRiverInfluence * 5.0f;

                if (siteScore > bestSiteScore)
                {
                    bestSiteScore = siteScore;
                    villageSiteX = candidateX;
                    villageSiteZ = candidateZ;
                }
            }

            int roadHalfWidth = VillageRoadWidth / 2;
            villageSiteX = Mathf.Clamp(
                villageSiteX,
                roadHalfWidth,
                ChunkWidth - roadHalfWidth - 1
            );
            villageSiteZ = Mathf.Clamp(
                villageSiteZ,
                roadHalfWidth,
                ChunkWidth - roadHalfWidth - 1
            );
            bool mainRoadAlongX = villageRandom.Next(0, 2) == 0;
            Vector2Int villageCenter =
                new Vector2Int(villageSiteX, villageSiteZ);
            List<Vector2Int> buildingOrigins = new List<Vector2Int>();
            List<Vector2Int> buildingServicePoints = new List<Vector2Int>();
            List<int> buildingRotations = new List<int>();
            List<VillageBuildingTemplate> buildingTemplates =
                new List<VillageBuildingTemplate>();
            List<BoundsInt> buildingFootprints = new List<BoundsInt>();
            List<Vector2Int> branchRoadStarts = new List<Vector2Int>();
            List<Vector2Int> branchRoadEnds = new List<Vector2Int>();
            int widestTemplate = 0;
            int largestFootprintAxis = 0;
            foreach (VillageBuildingTemplate template in VillageBuildingTemplates.All)
            {
                widestTemplate = Mathf.Max(widestTemplate, template.Width);
                largestFootprintAxis = Mathf.Max(largestFootprintAxis, Mathf.Max(template.Width, template.Depth));
            }

            int branchSeparation = largestFootprintAxis + villageBuildingSpacing * 2;
            int branchLength = branchSeparation;
            int sideBuildingDistance =
                roadHalfWidth +
                villageBuildingSpacing +
                (widestTemplate + 1) / 2;
            int centerMainCoordinate =
                mainRoadAlongX ? villageCenter.x : villageCenter.y;
            int firstBranchOffset = (branchSeparation + 1) / 2;
            int firstMainDirection = villageRandom.Next(0, 2) == 0 ? -1 : 1;
            int maximumBranchAttempts = Mathf.Max(4, villageBuildingCount * 4);

            for (
                int branchAttempt = 0;
                branchAttempt < maximumBranchAttempts &&
                buildingOrigins.Count < villageBuildingCount;
                branchAttempt++
            )
            {
                int mainDirection = branchAttempt % 2 == 0 ?
                    firstMainDirection :
                    -firstMainDirection;
                int distanceRing = branchAttempt / 2;
                int branchStation =
                    centerMainCoordinate +
                    mainDirection *
                    (firstBranchOffset + distanceRing * branchSeparation);

                if (
                    branchStation < roadHalfWidth ||
                    branchStation >= ChunkWidth - roadHalfWidth
                )
                {
                    continue;
                }

                int firstBranchSide =
                    villageRandom.Next(0, 2) == 0 ? -1 : 1;

                for (
                    int branchSideAttempt = 0;
                    branchSideAttempt < 2;
                    branchSideAttempt++
                )
                {
                    int branchSide = branchSideAttempt == 0 ?
                        firstBranchSide :
                        -firstBranchSide;
                    Vector2Int roadStart;
                    Vector2Int branchDirection;
                    Vector2Int mainPositiveDirection;

                    if (mainRoadAlongX)
                    {
                        roadStart = new Vector2Int(
                            branchStation,
                            villageCenter.y
                        );
                        branchDirection = branchSide > 0 ?
                            Vector2Int.up :
                            Vector2Int.down;
                        mainPositiveDirection = Vector2Int.right;
                    }
                    else
                    {
                        roadStart = new Vector2Int(
                            villageCenter.x,
                            branchStation
                        );
                        branchDirection = branchSide > 0 ?
                            Vector2Int.right :
                            Vector2Int.left;
                        mainPositiveDirection = Vector2Int.up;
                    }

                    Vector2Int roadEnd =
                        roadStart + branchDirection * branchLength;
                    int buildingsBeforeBranch = buildingOrigins.Count;

                    TryPlanVillageBuilding(
                        roadEnd,
                        -branchDirection,
                        buildingRandom,
                        ChunkWidth,
                        villageBuildingSpacing,
                        surfaceHeights,
                        riverInfluences,
                        waterHeight,
                        buildingOrigins,
                        buildingServicePoints,
                        buildingRotations,
                        buildingTemplates,
                        buildingFootprints
                    );

                    if (buildingOrigins.Count < villageBuildingCount)
                    {
                        Vector2Int sideServicePoint =
                            roadStart +
                            branchDirection * sideBuildingDistance;
                        Vector2Int firstSideDirection =
                            villageRandom.Next(0, 2) == 0 ?
                            mainPositiveDirection :
                            -mainPositiveDirection;
                        bool placedSideBuilding = TryPlanVillageBuilding(
                            sideServicePoint,
                            -firstSideDirection,
                            buildingRandom,
                            ChunkWidth,
                            villageBuildingSpacing,
                            surfaceHeights,
                            riverInfluences,
                            waterHeight,
                            buildingOrigins,
                            buildingServicePoints,
                            buildingRotations,
                            buildingTemplates,
                            buildingFootprints
                        );

                        if (!placedSideBuilding)
                        {
                            TryPlanVillageBuilding(
                                sideServicePoint,
                                firstSideDirection,
                                buildingRandom,
                                ChunkWidth,
                                villageBuildingSpacing,
                                surfaceHeights,
                                riverInfluences,
                                waterHeight,
                                buildingOrigins,
                                buildingServicePoints,
                                buildingRotations,
                                buildingTemplates,
                                buildingFootprints
                            );
                        }
                    }

                    if (buildingOrigins.Count > buildingsBeforeBranch)
                    {
                        branchRoadStarts.Add(roadStart);
                        branchRoadEnds.Add(roadEnd);
                        break;
                    }
                }
            }

            int buildingsToPlace = buildingOrigins.Count;
            List<int> buildingTargetYs = new List<int>();

            if (buildingsToPlace > 0)
            {
                int minimumMainCoordinate = centerMainCoordinate;
                int maximumMainCoordinate = centerMainCoordinate;

                for (
                    int branchIndex = 0;
                    branchIndex < branchRoadStarts.Count;
                    branchIndex++
                )
                {
                    int branchCoordinate = mainRoadAlongX ?
                        branchRoadStarts[branchIndex].x :
                        branchRoadStarts[branchIndex].y;
                    minimumMainCoordinate = Mathf.Min(
                        minimumMainCoordinate,
                        branchCoordinate
                    );
                    maximumMainCoordinate = Mathf.Max(
                        maximumMainCoordinate,
                        branchCoordinate
                    );
                }

                Vector2Int mainRoadStart = mainRoadAlongX ?
                    new Vector2Int(minimumMainCoordinate, villageCenter.y) :
                    new Vector2Int(villageCenter.x, minimumMainCoordinate);
                Vector2Int mainRoadEnd = mainRoadAlongX ?
                    new Vector2Int(maximumMainCoordinate, villageCenter.y) :
                    new Vector2Int(villageCenter.x, maximumMainCoordinate);
                Dictionary<Vector2Int, int> villageRoadHeights =
                    new Dictionary<Vector2Int, int>();

                TerraformVillageRoad(
                    blocks,
                    surfaceHeights,
                    riverInfluences,
                    mainRoadStart,
                    villageCenter,
                    mainRoadEnd,
                    waterHeight,
                    -1,
                    villageRoadHeights
                );

                for (
                    int branchIndex = 0;
                    branchIndex < branchRoadStarts.Count;
                    branchIndex++
                )
                {
                    Vector2Int roadStart = branchRoadStarts[branchIndex];

                    TerraformVillageRoad(
                        blocks,
                        surfaceHeights,
                        riverInfluences,
                        roadStart,
                        roadStart,
                        branchRoadEnds[branchIndex],
                        waterHeight,
                        villageRoadHeights[roadStart],
                        villageRoadHeights
                    );
                }

                for (
                    int buildingIndex = 0;
                    buildingIndex < buildingsToPlace;
                    buildingIndex++
                )
                {
                    int roadHeight = villageRoadHeights[
                        buildingServicePoints[buildingIndex]
                    ];
                    int minimumBaseHeight = GetVillageBuildingMinimumBaseHeight(
                        surfaceHeights,
                        buildingTemplates[buildingIndex],
                        buildingOrigins[buildingIndex],
                        buildingRotations[buildingIndex],
                        roadHeight
                    );
                    buildingTargetYs.Add(
                        Mathf.Clamp(
                            Mathf.Max(roadHeight, minimumBaseHeight),
                            0,
                            ChunkHeight -
                                buildingTemplates[buildingIndex].Height -
                                1
                        )
                    );
                }
            }

            for (int buildingIndex = 0; buildingIndex < buildingsToPlace; buildingIndex++)
            {
                int rotation = buildingRotations[buildingIndex];
                VillageBuildingTemplate buildingTemplate =
                    buildingTemplates[buildingIndex];
                Vector2Int origin = buildingOrigins[buildingIndex];

                PrepareVillageBuildingFoundation(
                    blocks,
                    buildingTemplate,
                    origin,
                    buildingTargetYs[buildingIndex],
                    rotation
                );
                PlaceVillageBuilding(
                    blocks,
                    buildingTemplate,
                    origin,
                    buildingTargetYs[buildingIndex],
                    rotation
                );
            }
        }

        System.Random vegetationRandom = new System.Random(unchecked(seed + 91573));

        for (int x = 0; x < ChunkWidth; x++)
        {
            for (int z = 0; z < ChunkWidth; z++)
            {
                bool openToSky = true;

                for (int y = ChunkHeight - 1; y >= 0; y--)
                {
                    BlockType block = blocks[x, y, z];
                    if (block == BlockType.Air)
                    {
                        continue;
                    }

                    if (
                        block == BlockType.Dirt &&
                        (riverWaterBottoms[x, z] == 0 || y >= waterHeight) &&
                        (
                            y == ChunkHeight - 1 ||
                            blocks[x, y + 1, z] == BlockType.Air
                        )
                    )
                    {
                        blocks[x, y, z] = BlockType.Grass;
                        block = BlockType.Grass;
                    }

                    if (openToSky && y + 1 < ChunkHeight)
                    {
                        if (block == BlockType.Grass &&
                            (riverWaterBottoms[x, z] == 0 || y >= waterHeight) &&
                            vegetationRandom.NextDouble() < tallGrassChance)
                        {
                            blocks[x, y + 1, z] = BlockType.TallGrass;
                        }
                        else if (riverWaterBottoms[x, z] > 0 &&
                            (block == BlockType.Dirt || block == BlockType.Stone ||
                             block == BlockType.Andesite || block == BlockType.Deepslate) &&
                            y + 2 <= waterHeight &&
                            y + 1 >= riverWaterBottoms[x, z] &&
                            vegetationRandom.NextDouble() < seagrassChance)
                        {
                            blocks[x, y + 1, z] = BlockType.Seagrass;
                        }
                    }

                    openToSky = false;
                }
            }
        }

        return blocks;
    }

    private static Vector2Int RotateVillageTemplateCoordinate(
        int localX,
        int localZ,
        int rotation,
        int templateWidth,
        int templateDepth
    )
    {
        switch (rotation & 3)
        {
            case 0:
                return new Vector2Int(localX, localZ);
            case 1:
                return new Vector2Int(templateDepth - 1 - localZ, localX);
            case 2:
                return new Vector2Int(
                    templateWidth - 1 - localX,
                    templateDepth - 1 - localZ
                );
            default:
                return new Vector2Int(localZ, templateWidth - 1 - localX);
        }
    }

    private static bool TryPlanVillageBuilding(
        Vector2Int servicePoint,
        Vector2Int outwardDirection,
        System.Random buildingRandom,
        int chunkWidth,
        int buildingSpacing,
        int[,] surfaceHeights,
        float[,] riverInfluences,
        int waterHeight,
        List<Vector2Int> buildingOrigins,
        List<Vector2Int> buildingServicePoints,
        List<int> buildingRotations,
        List<VillageBuildingTemplate> buildingTemplates,
        List<BoundsInt> buildingFootprints
    )
    {
        int rotation;

        if (outwardDirection == Vector2Int.down)
        {
            rotation = 0;
        }
        else if (outwardDirection == Vector2Int.right)
        {
            rotation = 1;
        }
        else if (outwardDirection == Vector2Int.up)
        {
            rotation = 2;
        }
        else
        {
            rotation = 3;
        }

        Vector2Int entrance = servicePoint - outwardDirection * 3;
        IReadOnlyList<VillageBuildingTemplate> catalog = VillageBuildingTemplates.All;
        int firstTemplate = buildingRandom.Next(catalog.Count);

        for (int offset = 0; offset < catalog.Count; offset++)
        {
            VillageBuildingTemplate buildingTemplate = catalog[(firstTemplate + offset) % catalog.Count];
            Vector2Int buildingOrigin = entrance - RotateVillageTemplateCoordinate(
                buildingTemplate.Width / 2,
                0,
                rotation,
                buildingTemplate.Width,
                buildingTemplate.Depth
            );
            BoundsInt footprint = new BoundsInt(
                buildingOrigin.x,
                0,
                buildingOrigin.y,
                rotation % 2 == 0 ? buildingTemplate.Width : buildingTemplate.Depth,
                1,
                rotation % 2 == 0 ? buildingTemplate.Depth : buildingTemplate.Width
            );

            if (footprint.xMin < 0 || footprint.xMax > chunkWidth ||
                footprint.zMin < 0 || footprint.zMax > chunkWidth)
            {
                continue;
            }

            bool fits = true;
            for (int x = footprint.xMin; x < footprint.xMax && fits; x++)
            {
                for (int z = footprint.zMin; z < footprint.zMax; z++)
                {
                    if (surfaceHeights[x, z] < waterHeight || riverInfluences[x, z] > 0.5f)
                    {
                        fits = false;
                        break;
                    }
                }
            }

            if (!fits)
            {
                continue;
            }

            foreach (BoundsInt existingFootprint in buildingFootprints)
            {
                if (footprint.xMin < existingFootprint.xMax + buildingSpacing &&
                    footprint.xMax + buildingSpacing > existingFootprint.xMin &&
                    footprint.zMin < existingFootprint.zMax + buildingSpacing &&
                    footprint.zMax + buildingSpacing > existingFootprint.zMin)
                {
                    fits = false;
                    break;
                }
            }

            if (fits)
            {
                buildingOrigins.Add(buildingOrigin);
                buildingServicePoints.Add(servicePoint);
                buildingRotations.Add(rotation);
                buildingTemplates.Add(buildingTemplate);
                buildingFootprints.Add(footprint);
                return true;
            }
        }

        return false;
    }

    private static int GetVillageBuildingMinimumBaseHeight(
        int[,] surfaceHeights,
        VillageBuildingTemplate buildingTemplate,
        Vector2Int origin,
        int rotation,
        int fallbackHeight
    )
    {
        int minimumBaseHeight = int.MaxValue;

        for (int localZ = 0; localZ < buildingTemplate.Depth; localZ++)
        {
            for (int localX = 0; localX < buildingTemplate.Width; localX++)
            {
                VillageBuildingCell floorCell =
                    buildingTemplate.GetCell(localX, 0, localZ);

                if (
                    !floorCell.ReplacesBlock ||
                    floorCell.Block == BlockType.Air
                )
                {
                    continue;
                }

                Vector2Int rotatedCoordinate = RotateVillageTemplateCoordinate(
                    localX,
                    localZ,
                    rotation,
                    buildingTemplate.Width,
                    buildingTemplate.Depth
                );
                int worldX = origin.x + rotatedCoordinate.x;
                int worldZ = origin.y + rotatedCoordinate.y;
                minimumBaseHeight = Mathf.Min(
                    minimumBaseHeight,
                    surfaceHeights[worldX, worldZ]
                );
            }
        }

        return minimumBaseHeight == int.MaxValue ?
            fallbackHeight :
            minimumBaseHeight;
    }

    private static void PrepareVillageBuildingFoundation(
        BlockType[,,] blocks,
        VillageBuildingTemplate buildingTemplate,
        Vector2Int origin,
        int baseY,
        int rotation
    )
    {
        for (int localZ = 0; localZ < buildingTemplate.Depth; localZ++)
        {
            for (int localX = 0; localX < buildingTemplate.Width; localX++)
            {
                VillageBuildingCell floorCell =
                    buildingTemplate.GetCell(localX, 0, localZ);

                if (!floorCell.ReplacesBlock)
                {
                    continue;
                }

                Vector2Int rotatedCoordinate = RotateVillageTemplateCoordinate(
                    localX,
                    localZ,
                    rotation,
                    buildingTemplate.Width,
                    buildingTemplate.Depth
                );
                int worldX = origin.x + rotatedCoordinate.x;
                int worldZ = origin.y + rotatedCoordinate.y;

                if (
                    worldX < 0 || worldX >= blocks.GetLength(0) ||
                    worldZ < 0 || worldZ >= blocks.GetLength(2)
                )
                {
                    continue;
                }

                if (floorCell.Block == BlockType.Air)
                {
                    continue;
                }

                for (int y = baseY - 1; y >= 0; y--)
                {
                    if (blocks[worldX, y, worldZ] != BlockType.Air)
                    {
                        break;
                    }

                    blocks[worldX, y, worldZ] = BlockType.Dirt;
                }
            }
        }
    }

    private static int TerraformVillageRoad(
        BlockType[,,] blocks,
        int[,] surfaceHeights,
        float[,] riverInfluences,
        Vector2Int start,
        Vector2Int corner,
        Vector2Int end,
        int waterHeight,
        int forcedStartHeight,
        Dictionary<Vector2Int, int> generatedCenterlineHeights
    )
    {
        List<Vector2Int> centerline = new List<Vector2Int>();
        AppendVillageRoadSegment(centerline, start, corner, true);
        AppendVillageRoadSegment(centerline, corner, end, false);

        int[] roadHeights = new int[centerline.Count];
        bool[] waterLevelAnchors = new bool[centerline.Count];

        for (int pointIndex = 0; pointIndex < centerline.Count; pointIndex++)
        {
            Vector2Int point = centerline[pointIndex];
            int sampleX = Mathf.Clamp(point.x, 0, blocks.GetLength(0) - 1);
            int sampleZ = Mathf.Clamp(point.y, 0, blocks.GetLength(2) - 1);
            int targetHeight = surfaceHeights[sampleX, sampleZ];

            if (
                riverInfluences[sampleX, sampleZ] > 0.5f &&
                surfaceHeights[sampleX, sampleZ] < waterHeight
            )
            {
                targetHeight = waterHeight;
                waterLevelAnchors[pointIndex] = true;
            }

            roadHeights[pointIndex] = targetHeight;
        }

        for (int anchorIndex = 0; anchorIndex < roadHeights.Length; anchorIndex++)
        {
            if (!waterLevelAnchors[anchorIndex])
            {
                continue;
            }

            for (int pointIndex = 0; pointIndex < roadHeights.Length; pointIndex++)
            {
                roadHeights[pointIndex] = Mathf.Min(
                    roadHeights[pointIndex],
                    waterHeight + Mathf.Abs(pointIndex - anchorIndex)
                );
            }
        }

        if (forcedStartHeight >= 0)
        {
            roadHeights[0] = Mathf.Clamp(
                forcedStartHeight,
                0,
                blocks.GetLength(1) - 1
            );
        }

        for (int pointIndex = 1; pointIndex < roadHeights.Length; pointIndex++)
        {
            roadHeights[pointIndex] = Mathf.Clamp(
                roadHeights[pointIndex],
                roadHeights[pointIndex - 1] - 1,
                roadHeights[pointIndex - 1] + 1
            );
        }

        if (forcedStartHeight < 0)
        {
            for (
                int pointIndex = roadHeights.Length - 2;
                pointIndex >= 0;
                pointIndex--
            )
            {
                roadHeights[pointIndex] = Mathf.Clamp(
                    roadHeights[pointIndex],
                    roadHeights[pointIndex + 1] - 1,
                    roadHeights[pointIndex + 1] + 1
                );
            }
        }

        int halfWidth = VillageRoadWidth / 2;

        for (int pointIndex = 0; pointIndex < centerline.Count; pointIndex++)
        {
            Vector2Int point = centerline[pointIndex];

            if (generatedCenterlineHeights != null)
            {
                generatedCenterlineHeights[point] = roadHeights[pointIndex];
            }

            for (int offsetX = -halfWidth; offsetX <= halfWidth; offsetX++)
            {
                for (int offsetZ = -halfWidth; offsetZ <= halfWidth; offsetZ++)
                {
                    TerraformVillageRoadColumn(
                        blocks,
                        surfaceHeights,
                        riverInfluences,
                        point.x + offsetX,
                        point.y + offsetZ,
                        roadHeights[pointIndex]
                    );
                }
            }
        }

        return roadHeights[roadHeights.Length - 1];
    }

    private static void AppendVillageRoadSegment(
        List<Vector2Int> centerline,
        Vector2Int start,
        Vector2Int end,
        bool includeStart
    )
    {
        int deltaX = System.Math.Sign(end.x - start.x);
        int deltaZ = System.Math.Sign(end.y - start.y);
        int stepCount = Mathf.Max(
            Mathf.Abs(end.x - start.x),
            Mathf.Abs(end.y - start.y)
        );
        int firstStep = includeStart ? 0 : 1;

        for (int step = firstStep; step <= stepCount; step++)
        {
            centerline.Add(
                new Vector2Int(
                    start.x + deltaX * step,
                    start.y + deltaZ * step
                )
            );
        }
    }

    private static void TerraformVillageRoadColumn(
        BlockType[,,] blocks,
        int[,] surfaceHeights,
        float[,] riverInfluences,
        int x,
        int z,
        int roadY
    )
    {
        if (
            x < 0 || x >= blocks.GetLength(0) ||
            z < 0 || z >= blocks.GetLength(2)
        )
        {
            return;
        }

        roadY = Mathf.Clamp(roadY, 0, blocks.GetLength(1) - 1);
        bool isUnsupportedRiverCrossing =
            riverInfluences[x, z] > 0.5f &&
            surfaceHeights[x, z] < roadY;

        for (int y = roadY + 1; y < blocks.GetLength(1); y++)
        {
            blocks[x, y, z] = BlockType.Air;
        }

        if (!isUnsupportedRiverCrossing)
        {
            for (
                int y = Mathf.Max(0, roadY - VillageFoundationDepth);
                y < roadY;
                y++
            )
            {
                if (blocks[x, y, z] == BlockType.Air)
                {
                    blocks[x, y, z] = BlockType.Stone;
                }
            }
        }

        blocks[x, roadY, z] =
            isUnsupportedRiverCrossing ?
            BlockType.WoodPlank :
            BlockType.Path;
    }

    private static void PlaceVillageBuilding(
        BlockType[,,] blocks,
        VillageBuildingTemplate buildingTemplate,
        Vector2Int origin,
        int baseY,
        int rotation
    )
    {
        for (int localY = 0; localY < buildingTemplate.Height; localY++)
        {
            int worldY = baseY + localY;

            if (worldY < 0 || worldY >= blocks.GetLength(1))
            {
                continue;
            }

            for (int localZ = 0; localZ < buildingTemplate.Depth; localZ++)
            {
                for (int localX = 0; localX < buildingTemplate.Width; localX++)
                {
                    VillageBuildingCell buildingCell =
                        buildingTemplate.GetCell(localX, localY, localZ);

                    if (!buildingCell.ReplacesBlock)
                    {
                        continue;
                    }

                    Vector2Int rotatedCoordinate = RotateVillageTemplateCoordinate(
                        localX,
                        localZ,
                        rotation,
                        buildingTemplate.Width,
                        buildingTemplate.Depth
                    );
                    int worldX = origin.x + rotatedCoordinate.x;
                    int worldZ = origin.y + rotatedCoordinate.y;

                    if (
                        worldX < 0 || worldX >= blocks.GetLength(0) ||
                        worldZ < 0 || worldZ >= blocks.GetLength(2)
                    )
                    {
                        continue;
                    }

                    blocks[worldX, worldY, worldZ] = buildingCell.Block;
                }
            }
        }
    }

    private static void BuildDungeonRoom(
        BlockType[,,] blocks,
        BoundsInt room,
        int floorY,
        System.Random mossRandom,
        float mossChance
    )
    {
        int roomStartX = Mathf.Max(0, room.xMin);
        int roomEndX = Mathf.Min(blocks.GetLength(0), room.xMax);
        int roomStartZ = Mathf.Max(0, room.zMin);
        int roomEndZ = Mathf.Min(blocks.GetLength(2), room.zMax);
        int roofY = Mathf.Min(
            floorY + DungeonRoomHeight + 1,
            blocks.GetLength(1) - 1
        );

        for (int x = roomStartX; x < roomEndX; x++)
        {
            for (int z = roomStartZ; z < roomEndZ; z++)
            {
                for (int y = floorY; y <= roofY; y++)
                {
                    bool isRoomShell =
                        y == floorY ||
                        y == roofY ||
                        x == room.xMin ||
                        x == room.xMax - 1 ||
                        z == room.zMin ||
                        z == room.zMax - 1;

                    if (isRoomShell)
                    {
                        blocks[x, y, z] = mossRandom.NextDouble() < mossChance ?
                            BlockType.MossyStoneBrick : BlockType.StoneBrick;
                    }
                    else
                    {
                        blocks[x, y, z] = BlockType.Air;
                    }
                }
            }
        }
    }

    private static void CarveDungeonCorridor(
        BlockType[,,] blocks,
        Vector3Int start,
        Vector3Int end,
        List<BoundsInt> dungeonRooms,
        System.Random mossRandom,
        float mossChance
    )
    {
        int halfWidth = DungeonCorridorWidth / 2;
        int minimumX;
        int maximumX;
        int minimumZ;
        int maximumZ;

        if (start.x != end.x)
        {
            minimumX = Mathf.Min(start.x, end.x) - halfWidth;
            maximumX = Mathf.Max(start.x, end.x) + halfWidth + 1;
            minimumZ = start.z - halfWidth;
            maximumZ = start.z + halfWidth + 1;
        }
        else
        {
            minimumX = start.x - halfWidth;
            maximumX = start.x + halfWidth + 1;
            minimumZ = Mathf.Min(start.z, end.z) - halfWidth;
            maximumZ = Mathf.Max(start.z, end.z) + halfWidth + 1;
        }

        minimumX = Mathf.Max(0, minimumX);
        maximumX = Mathf.Min(blocks.GetLength(0), maximumX);
        minimumZ = Mathf.Max(0, minimumZ);
        maximumZ = Mathf.Min(blocks.GetLength(2), maximumZ);
        int floorY = Mathf.Clamp(start.y, 0, blocks.GetLength(1) - 1);
        int ceilingY = Mathf.Min(
            floorY + DungeonCorridorHeight,
            blocks.GetLength(1) - 1
        );

        for (int x = minimumX; x < maximumX; x++)
        {
            for (int z = minimumZ; z < maximumZ; z++)
            {
                bool insideDungeonRoom = false;

                for (int roomIndex = 0; roomIndex < dungeonRooms.Count; roomIndex++)
                {
                    BoundsInt room = dungeonRooms[roomIndex];

                    if (
                        x >= room.xMin && x < room.xMax &&
                        z >= room.zMin && z < room.zMax
                    )
                    {
                        insideDungeonRoom = true;
                        break;
                    }
                }

                if (!insideDungeonRoom)
                {
                    bool isUnsupportedFloor =
                        floorY > 0 &&
                        blocks[x, floorY - 1, z] == BlockType.Air;

                    if (isUnsupportedFloor)
                    {
                        blocks[x, floorY, z] = BlockType.WoodPlank;
                    }
                    else
                    {
                        blocks[x, floorY, z] =
                            mossRandom.NextDouble() < mossChance ?
                            BlockType.MossyStoneBrick :
                            BlockType.StoneBrick;
                    }
                }

                for (int y = floorY + 1; y <= ceilingY; y++)
                {
                    blocks[x, y, z] = BlockType.Air;
                }
            }
        }
    }

    private static float SampleValueNoise3D(float x, float y, float z, int noiseSeed)
    {
        int x0 = (int)System.Math.Floor(x);
        int y0 = (int)System.Math.Floor(y);
        int z0 = (int)System.Math.Floor(z);
        int x1 = x0 + 1;
        int y1 = y0 + 1;
        int z1 = z0 + 1;
        float blendX = Fade(x - x0);
        float blendY = Fade(y - y0);
        float blendZ = Fade(z - z0);
        float lowerFront = Lerp(
            HashToSignedFloat(x0, y0, z0, noiseSeed),
            HashToSignedFloat(x1, y0, z0, noiseSeed),
            blendX
        );
        float lowerBack = Lerp(
            HashToSignedFloat(x0, y0, z1, noiseSeed),
            HashToSignedFloat(x1, y0, z1, noiseSeed),
            blendX
        );
        float upperFront = Lerp(
            HashToSignedFloat(x0, y1, z0, noiseSeed),
            HashToSignedFloat(x1, y1, z0, noiseSeed),
            blendX
        );
        float upperBack = Lerp(
            HashToSignedFloat(x0, y1, z1, noiseSeed),
            HashToSignedFloat(x1, y1, z1, noiseSeed),
            blendX
        );

        return Lerp(
            Lerp(lowerFront, lowerBack, blendZ),
            Lerp(upperFront, upperBack, blendZ),
            blendY
        );
    }

    private static float HashToSignedFloat(int x, int y, int z, int noiseSeed)
    {
        uint hash;

        unchecked
        {
            hash = (uint)noiseSeed;
            hash ^= (uint)x * 374761393u;
            hash = (hash << 13) | (hash >> 19);
            hash ^= (uint)y * 668265263u;
            hash = (hash << 11) | (hash >> 21);
            hash ^= (uint)z * 2246822519u;
            hash *= 3266489917u;
            hash ^= hash >> 16;
        }

        return (hash & 0x00ffffffu) / 8388607.5f - 1.0f;
    }

    private static float Fade(float value)
    {
        return value * value * value * (value * (value * 6.0f - 15.0f) + 10.0f);
    }

    private static float Lerp(float start, float end, float amount)
    {
        return start + (end - start) * amount;
    }

    private static bool IsPlant(BlockType block)
    {
        return block == BlockType.TallGrass || block == BlockType.Seagrass;
    }

    private sealed class MeshDataBuilder
    {
        internal readonly List<Vector3> Vertices = new List<Vector3>();
        internal readonly List<int> Triangles = new List<int>();
        internal readonly List<Vector2> Uvs = new List<Vector2>();

        internal MeshConstructionData ToMeshData()
        {
            return new MeshConstructionData
            {
                vertices = Vertices.ToArray(),
                triangles = Triangles.ToArray(),
                uvs = Uvs.ToArray()
            };
        }
    }

    private static (MeshConstructionData terrain, MeshConstructionData vegetation) ConstructMeshData(BlockType[,,] blocks)
    {
        MeshDataBuilder terrain = new MeshDataBuilder();
        MeshDataBuilder vegetation = new MeshDataBuilder();
        int chunkSizeX = blocks.GetLength(0);
        int chunkSizeY = blocks.GetLength(1);
        int chunkSizeZ = blocks.GetLength(2);

        for (int y = 0; y < chunkSizeY; y++)
        {
            for (int x = 0; x < chunkSizeX; x++)
            {
                for (int z = 0; z < chunkSizeZ; z++)
                {
                    BlockType block = blocks[x, y, z];
                    if (block == BlockType.Air)
                    {
                        continue;
                    }

                    bool plant = IsPlant(block);
                    MeshDataBuilder target = plant ? vegetation : terrain;
                    int faceCount = plant ? PlantQuads.GetLength(0) : NeighborDirections.Length;
                    // Sink the grass roots slightly into the supporting face.
                    Vector3 blockPosition = new Vector3(x, block == BlockType.TallGrass ? y - 0.04f : y, z);

                    for (int face = 0; face < faceCount; face++)
                    {
                        if (!plant)
                        {
                            int neighborX = x + NeighborDirections[face].x;
                            int neighborY = y + NeighborDirections[face].y;
                            int neighborZ = z + NeighborDirections[face].z;

                            if (neighborX >= 0 && neighborX < chunkSizeX &&
                                neighborY >= 0 && neighborY < chunkSizeY &&
                                neighborZ >= 0 && neighborZ < chunkSizeZ)
                            {
                                BlockType neighbor = blocks[neighborX, neighborY, neighborZ];
                                if (neighbor != BlockType.Air && !IsPlant(neighbor))
                                {
                                    continue;
                                }
                            }
                        }

                        int firstVertex = target.Vertices.Count;
                        Vector2Int atlasTile = GetAtlasTile(block, face);

                        for (int corner = 0; corner < 4; corner++)
                        {
                            Vector2 faceUv = FaceUvs[corner];
                            target.Vertices.Add(blockPosition + (plant ?
                                PlantQuads[face, corner] : FaceVertices[face, corner]));
                            target.Uvs.Add(new Vector2(
                                (
                                    atlasTile.x + AtlasTileInset +
                                    faceUv.x * (1.0f - 2.0f * AtlasTileInset)
                                ) / AtlasColumns,
                                (
                                    AtlasRows - 1 - atlasTile.y + AtlasTileInset +
                                    faceUv.y * (1.0f - 2.0f * AtlasTileInset)
                                ) / AtlasRows
                            ));
                        }

                        target.Triangles.Add(firstVertex);
                        target.Triangles.Add(firstVertex + 1);
                        target.Triangles.Add(firstVertex + 2);
                        target.Triangles.Add(firstVertex);
                        target.Triangles.Add(firstVertex + 2);
                        target.Triangles.Add(firstVertex + 3);
                    }
                }
            }
        }

        return (terrain.ToMeshData(), vegetation.ToMeshData());
    }

    private static MeshConstructionData ConstructRiverWaterMesh(
        BlockType[,,] blocks, int[,] riverWaterBottoms, float waterSurfaceY
    )
    {
        MeshDataBuilder water = new MeshDataBuilder();
        int width = riverWaterBottoms.GetLength(0);
        int depth = riverWaterBottoms.GetLength(1);
        int surfaceBlockY = Mathf.FloorToInt(waterSurfaceY);

        for (int x = 0; x < width; x++)
        {
            for (int z = 0; z < depth; z++)
            {
                int bottom = riverWaterBottoms[x, z];
                if (bottom == 0)
                {
                    continue;
                }

                for (int y = bottom; y <= surfaceBlockY; y++)
                {
                    if (y < blocks.GetLength(1) && blocks[x, y, z] != BlockType.Air && !IsPlant(blocks[x, y, z]))
                    {
                        continue;
                    }

                    float top = Mathf.Min(y + 1f, waterSurfaceY);
                    if (y == surfaceBlockY)
                    {
                        AddWaterFace(water, x, z, y, top, 3);
                    }

                    for (int face = 0; face < NeighborDirections.Length; face++)
                    {
                        if (NeighborDirections[face].y != 0)
                        {
                            continue;
                        }

                        int neighborX = x + NeighborDirections[face].x;
                        int neighborZ = z + NeighborDirections[face].z;
                        if (neighborX >= 0 && neighborX < width && neighborZ >= 0 && neighborZ < depth)
                        {
                            int neighborBottom = riverWaterBottoms[neighborX, neighborZ];
                            if (neighborBottom > 0 && y >= neighborBottom)
                            {
                                continue;
                            }

                            if (y < blocks.GetLength(1))
                            {
                                BlockType neighborBlock = blocks[neighborX, y, neighborZ];
                                if (neighborBlock != BlockType.Air && !IsPlant(neighborBlock))
                                {
                                    continue;
                                }
                            }
                        }

                        AddWaterFace(water, x, z, y, top, face);
                    }
                }
            }
        }

        return water.ToMeshData();
    }

    private static void AddWaterFace(MeshDataBuilder water, int x, int z, float bottom, float top, int face)
    {
        int firstVertex = water.Vertices.Count;
        for (int corner = 0; corner < 4; corner++)
        {
            Vector3 faceVertex = FaceVertices[face, corner];
            water.Vertices.Add(new Vector3(
                x + faceVertex.x, Mathf.Lerp(bottom, top, faceVertex.y), z + faceVertex.z
            ));
            water.Uvs.Add(FaceUvs[corner]);
        }

        water.Triangles.Add(firstVertex);
        water.Triangles.Add(firstVertex + 1);
        water.Triangles.Add(firstVertex + 2);
        water.Triangles.Add(firstVertex);
        water.Triangles.Add(firstVertex + 2);
        water.Triangles.Add(firstVertex + 3);
    }

    private static Mesh ApplyMesh(MeshFilter meshFilter, MeshConstructionData data, string meshName)
    {
        Mesh mesh = new Mesh
        {
            name = meshName,
            hideFlags = HideFlags.DontSave,
            indexFormat = IndexFormat.UInt32,
            vertices = data.vertices,
            triangles = data.triangles,
            uv = data.uvs
        };

        mesh.RecalculateNormals();
        mesh.RecalculateBounds();

        Mesh previousMesh = meshFilter.sharedMesh;
        meshFilter.sharedMesh = mesh;

        if (previousMesh != null && (previousMesh.hideFlags & HideFlags.DontSave) != 0)
        {
            DestroyGeneratedObject(previousMesh);
        }

        return mesh;
    }

    private void ApplyVegetationMesh(MeshConstructionData data)
    {
        if (data.vertices.Length == 0 && vegetationMeshFilter == null)
        {
            return;
        }

        if (vegetationMaterial == null)
        {
            Shader shader = Resources.Load<Shader>("BlockVegetation");
            if (shader == null)
            {
                Debug.LogError("The BlockVegetation shader is missing.", this);
                return;
            }

            vegetationMaterial = new Material(shader)
            {
                name = "Generated Chunk Vegetation",
                hideFlags = HideFlags.DontSave
            };
        }

        if (vegetationMeshFilter == null)
        {
            GameObject vegetation = new GameObject("Chunk Vegetation");
            vegetation.hideFlags = HideFlags.DontSave;
            vegetation.transform.SetParent(transform, false);
            vegetationMeshFilter = vegetation.AddComponent<MeshFilter>();
            vegetation.AddComponent<MeshRenderer>();
        }

        vegetationMeshFilter.gameObject.layer = gameObject.layer;
        Material terrainMaterial = GetComponent<MeshRenderer>().sharedMaterial;
        if (terrainMaterial != null && terrainMaterial.HasProperty("_MainTex"))
        {
            vegetationMaterial.mainTexture = terrainMaterial.mainTexture;
            vegetationMaterial.mainTextureScale = terrainMaterial.mainTextureScale;
            vegetationMaterial.mainTextureOffset = terrainMaterial.mainTextureOffset;
        }
        if (terrainMaterial != null && terrainMaterial.HasProperty("_Color"))
        {
            vegetationMaterial.color = terrainMaterial.color;
        }

        vegetationMeshFilter.GetComponent<MeshRenderer>().sharedMaterial = vegetationMaterial;
        ApplyMesh(vegetationMeshFilter, data, "Generated Chunk Vegetation");

        // Keep the shader's horizontal sway inside the renderer's culling bounds.
        Bounds bounds = vegetationMeshFilter.sharedMesh.bounds;
        bounds.Expand(new Vector3(0.5f, 0f, 0.5f));
        vegetationMeshFilter.sharedMesh.bounds = bounds;
    }

    private static void DestroyGeneratedObject(Object generatedObject)
    {
        if (generatedObject == null)
        {
            return;
        }

#if UNITY_EDITOR
        if (UnityEditor.EditorUtility.IsPersistent(generatedObject))
        {
            return;
        }
#endif

        if (Application.isPlaying)
        {
            Destroy(generatedObject);
        }
        else
        {
            DestroyImmediate(generatedObject);
        }
    }

    private void OnDestroy()
    {
        ReleaseRiverWater();
        if (vegetationMeshFilter != null)
        {
            DestroyGeneratedObject(vegetationMeshFilter.sharedMesh);
            DestroyGeneratedObject(vegetationMeshFilter.gameObject);
        }
        DestroyGeneratedObject(vegetationMaterial);
    }

    private float WaterSurfaceY => Mathf.Clamp(waterHeight, 0, ChunkHeight - 1) + 1f - waterVerticalOffset;

    private void ApplyRiverWater(MeshConstructionData data)
    {
        ReleaseRiverWater();
        if (waterPrefab == null || data.vertices.Length == 0)
        {
            return;
        }

        waterInstance = Instantiate(waterPrefab, transform);
        waterInstance.hideFlags = HideFlags.DontSave;
        waterInstance.transform.SetLocalPositionAndRotation(Vector3.zero, Quaternion.identity);
        waterInstance.transform.localScale = Vector3.one;
        if (waterInstance.TryGetComponent(out BoxCollider oldCubeTrigger))
        {
            oldCubeTrigger.enabled = false;
        }

        if (!waterInstance.TryGetComponent(out MeshFilter waterFilter))
        {
            Debug.LogError("The river water prefab needs a MeshFilter.", this);
            ReleaseRiverWater();
            return;
        }

        waterFilter.sharedMesh = null;
        riverWaterMesh = ApplyMesh(waterFilter, data, "Generated River Water");
    }

    private void ReleaseRiverWater()
    {
        DestroyGeneratedObject(waterInstance);
        waterInstance = null;
        DestroyGeneratedObject(riverWaterMesh);
        riverWaterMesh = null;
    }

    public async void GenerateChunk()
    {
        if (IsGenerating)
        {
            return;
        }

        IsGenerating = true;

        try
        {
            BlockType[,,] blocks = GenerateBlockMap(out int[,] riverWaterBottoms);
            float waterSurfaceY = WaterSurfaceY;
            (MeshConstructionData terrain, MeshConstructionData vegetation, MeshConstructionData water) =
                await Task.Run(() =>
                {
                    (MeshConstructionData solidMesh, MeshConstructionData plantMesh) = ConstructMeshData(blocks);
                    return (solidMesh, plantMesh, ConstructRiverWaterMesh(blocks, riverWaterBottoms, waterSurfaceY));
                });
            if (this == null)
            {
                return;
            }

            ApplyMesh(GetComponent<MeshFilter>(), terrain, "Generated Stone Chunk");
            ApplyVegetationMesh(vegetation);

            ApplyRiverWater(water);
        }
        finally
        {
            IsGenerating = false;
        }
    }
}
