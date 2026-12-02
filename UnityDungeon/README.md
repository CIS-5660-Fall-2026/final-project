# 2D Dungeon Generator — Unity / C#

Native Unity **6000.3.23f1 (Unity 6.3 LTS)** project. Spatial planning, room construction, placement, circulation, validation and character movement run in C#. The original browser project remains in the parent directory.

## Open and play

- **Already-built Windows demo:** double-click `Play-Dungeon.cmd`. It starts `Builds/Windows/2D Dungeon Generator.exe` without Unity, Node or a local server.
- **Unity project:** double-click `Open-Unity.cmd`, or add this directory in Unity Hub. Open `Assets/Scenes/DungeonGenerator.unity` and press Play.
- **Rebuild:** use the editor menu **Dungeon > Build Windows demo**. Alternatively close this project in the editor and run `Build-Windows.ps1`.

The editor generates the initial seed when Play starts. Generation runs on a background C# task, with progress and cancellation; unsuccessful requests preserve the previous map. Start with 20 rooms. Some larger requests can take longer or exhaust the bounded placement search.

The local build is excluded from Git. To share a runnable build, distribute the **entire `Builds/Windows` directory**, including its data folder and Unity DLLs. The repository contains the source, packages, project settings and scene needed to rebuild it.

## Controls

| Area | Interaction |
| --- | --- |
| Left panel | Seed, 8–24 base spaces, compactness, return-route preference, focal hall style, curved/diagonal connections; Generate and Random. Independent narrow passages are additional spaces. |
| Map preview | Drag with left/middle mouse; wheel zooms around the pointer; Fit / `0` restores the map. Toggle tile grid and spatial role colors. |
| Playtest | Click the map, then WASD / arrows. Hold Space or either Shift for 3× speed. Drag / wheel adjust the camera; moving resumes following. `R` resets to the entrance. |
| Exports | Save the current camera view as PNG, clean geometry as SVG, or a restorable native JSON map. |

Exports go to `%USERPROFILE%\AppData\LocalLow\JingyuFu\2D Dungeon Generator\Exports`. Paste a native JSON file path in **Load saved Unity map** to restore it. Unity JSON uses `unity-csharp-1`; the earlier browser JSON schema is not interchangeable.

## What migrated

| System | Native implementation |
| --- | --- |
| Reproducible planning | FNV-1a / Mulberry32 randomness; public and terminal spaces, traffic roles, construction demands, gallery frontages, regional organization and public return intentions. |
| Room grammar | Rectangles and rectangular L/Z/U assemblies. U forms require distributing roles; eligible focal halls use regular circles, hexagons or octagons. Whole/half-tile placement and doorway metrics. |
| Placement | Bounded recursive search, doorway compatibility, collision clearance, frontage lookahead and circulation reservations before terminal rooms. |
| Circulation | Independent passage spaces, shared galleries, straight/offset connections, tangent quarter-circle links and eligible 45-degree shortcuts. |
| Evaluation | Aspect, occupancy, principal spread, empty areas, repetition, cycle coverage and branch travel; connectivity and player-radius checks. |
| Unity scene | One triangulated continuous floor, dashed tile shader, wall contours and `EdgeCollider2D` boundaries, including holes. |
| Playable preview | Pixel knight and sparse torches; native `Rigidbody2D` / `CircleCollider2D`, plus shared polygon clearance and movement substeps to prevent escape through walls. |

The C# core is independent of `UnityEngine`. No JavaScript bridge, browser process, or prerecorded-map fallback performs generation. Saved examples are review evidence and can be imported; Generate builds new geometry.

### Migration boundaries

This is a native implementation of the generator's spatial approach, **not an exact cross-language reproduction of final coordinates**. Random number samples and five abstract spatial plans match the browser engine; geometry operations now use Clipper2, and placement scoring/pruning and candidate selection differ. Therefore the same seed can produce a different final layout. The browser's full branch-replanning policy has not been reproduced exactly.

The Unity interface provides clean geometry and the pixel playtest. Browser-specific illustration styles, decorative furniture, room-click details and its additional export formats remain in the original web version. A semicircle candidate exists in the core but is not a demonstrated generated feature. Combat, multiple floors and mission/key progression are outside this migration.

## Verification

- Unity editor compiled the C# scripts and built a Windows x64 Mono player.
- Three same-setting, different-seed maps passed geometry, graph and finite-radius floor validation. [Measurements](Review/core-audit.json).
- Fifty random-number outputs and five abstract plans matched fixtures obtained from the original TypeScript engine. JSON round-trip, disconnected-map rejection, deterministic regeneration, connector traversal, wall escape prevention and room preservation when connection toggles change were checked. [Report](Review/migration-checks.json).
- Native captures below were rendered by Unity, without taking control of the foreground desktop. The standalone audit regenerates a map and checks wall rings, rendering and movement along every connector. [Standalone report](Review/runtime-audit.json).
- Four additional settings cases (8 / 12 / 20 / 24 base spaces, across hall styles and disabled connection options) passed, and cancellation was checked. [Settings report](Review/settings-checks.json). The 24-room case took 16.1 seconds in the .NET harness and retained a 38.6-tile side branch; it is not a general 24-room performance guarantee.

![Native Unity map, seed 1473](Review/unity-map-1473.png)
![Native Unity map, seed 5660](Review/unity-map-5660.png)
![Native Unity map, seed 2306](Review/unity-map-2306.png)
![Native Unity pixel preview](Review/unity-playtest.png)

These examples have 20 base spaces, compactness 0.65 and return preference 0.55. The recorded .NET audit measured about **3.0 / 6.2 / 10.8 seconds**, including validation; the Unity Mono player has different runtime costs. These are individual local observations, not a speed guarantee. Their longest side branches are **28.0 / 22.1 / 33.6 tiles**: the 24-tile preference is still exceeded in two examples. The C# migration does not resolve every composition limitation. [Visual observations and Watabou comparison](../docs/algorithm/visual-review.md#unity--c-migration-review).

Optional core checks, from this directory with .NET 9 or newer installed:

```powershell
dotnet run --project Tools/CoreAudit.csproj
dotnet run --project Tools/CoreAudit.csproj -- --checks
dotnet run --project Tools/CoreAudit.csproj -- --settings
```

Unity itself does not require these external CLI checks to run the project. Native batch checks use `-dungeonAudit <absolute-output-directory>`; the flag is absent in normal launches.

## Source guide and credits

- `Assets/Scripts/Core/`: spatial program, room modules, connection geometry, search, quality, validation and movement.
- `Assets/Scripts/Runtime/`: Unity meshes, camera, native UI, sprite animation and runtime audit.
- `Assets/Editor/ProjectSetup.cs`: reproducible scene setup, Windows build and offscreen review captures.
- `Assets/Resources/Art/`: unchanged stone, knight and torch atlas from my Mossfire Knight project; [original provenance notice](Assets/Resources/Art/NOTICE.txt) and checksum manifest retained. Relative source references in that notice refer to the parent browser repository.
- `Assets/ThirdParty/Clipper2/`: C# polygon Boolean operations, offsets and triangulation from [Clipper2](https://github.com/AngusJohnson/Clipper2), commit `4be4655694d7e15e76ac6bfe9024fa534eed3428`, under the bundled Boost Software License 1.0.

Watabou's One Page Dungeon remains a reference for circulation and composition, not a source of generated maps or copied generator code.
