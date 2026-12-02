# Ruin Reclamation

A procedural environment-aging tool for Houdini. Given a stone ruin, `age` drives how the edges weather, bricks fall through a rigid-body sim, and ivy grows over what is left. The wall and the ivy can share one `age` slider or be keyed on separate curves. Everything is built as Houdini Digital Assets (HDAs, reusable node networks packaged as a single node with their own parameters) and rendered with Karma, Houdini's renderer.

[![The brick wall collapses over five seconds, then English ivy grows over the rubble for ten seconds](media/final/ruin_drop5_grow10_preview.gif)](media/vegetation/vein_ruin_drop5_grow10_2k_15s.mp4)

The wall collapses from `age` 0 to 0.5 in the first five seconds. For the next ten seconds, the camera and rubble hold their positions while ivy grows from `age` 0 to 1. The 1080p Karma render was upscaled to 2048 × 1152 for the [15-second MP4](media/vegetation/vein_ruin_drop5_grow10_2k_15s.mp4).

CIS 5660 final project by Anna ([LinkedIn](https://www.linkedin.com/in/nanru-dai-8b33a9261), [portfolio](https://annanrudai.com/)) and Jacky ([LinkedIn](https://www.linkedin.com/in/jacky-pan-65756430a/), [portfolio](https://www.jackymuyan.com/)).

README Outline:
- [Final results](#final-results)
- [How it works](#how-it-works)
- [Using the HDAs](#using-the-hdas)
- [Post mortem](#post-mortem)
- [Development log](#development-log): [Milestone #1](#milestone-1), [Milestone #2](#milestone-2)
- [Design doc](design-doc.md), [course instructions](instructions.md)

<details>
<summary>Visual Inspiration</summary>

| Ta Prohm, Angkor | Overgrown game environment | Shrine reference |
| --- | --- | --- |
| ![Tree roots growing over the stone ruins of Ta Prohm](media/ta-prohm-angkor.jpg) | ![Overgrown jungle ruin used as an environment reference](media/slides/jungle_ruin_reference.jpg) | ![Vegetation surrounding a shrine in Ghost of Tsushima](media/shrine-moss.jpg) |

*Inspo images for the project. These are visual references, not project renders.*

</details>

## Final results

[![Close-up still of English ivy growing over a stone ruin and rubble](media/final/vein_ruin_hero_age05_ivy09_2k.png)](media/final/vein_ruin_hero_age05_ivy09_2k.png)

Close-up still: Karma render with ruin `age` at 0.5 and ivy `age` at 0.9. Click the image to view it at full resolution (2048x1152).

### More shots

Four different scenes in addition to the hero scene. Click a GIF to open its full render.

<table>
<tr>
<td width="50%" valign="top"><a href="media/structure/final/ruin_timeline_age_0_to_1.mp4"><img src="media/final/more_collapse_only.gif" width="100%" alt="Collapse only"></a><br><b>Collapse only</b><br>The wall alone, <code>age</code> 0 to 1 in timeline mode. Structure HDA only.</td>
<td width="50%" valign="top"><a href="media/ruin_vine_uniform_growth_karma_1k_10s.mp4"><img src="media/vegetation/ivy-mesh-growth-loop.gif" width="100%" alt="Mesh ivy growing over a still ruin"></a><br><b>Ivy on a still ruin</b><br>The ruin held at one <code>age</code> while the mesh ivy grows from 0 to 1.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="media/vegetation/vein_ruin_grow_collapse_fixed_512_5s.mp4"><img src="media/final/more_grow_and_collapse.gif" width="100%" alt="Ivy and collapse together"></a><br><b>Ivy and collapse together</b><br>The ivy follows the wall's <code>age</code>, so it spreads while the bricks fall.</td>
<td width="50%" valign="top"><a href="media/vegetation/vein_ruin_dynamic_combine_mesh_1024_full_240f.mp4"><img src="media/final/more_ivy_then_collapse.gif" width="100%" alt="Ivy first, then collapse"></a><br><b>Ivy first, then collapse</b><br>The ivy grows over the intact wall, then the wall collapses under it.</td>
</tr>
</table>

### Structure (Anna)

The Collapse only shot in [More shots](#more-shots) is the wall alone in timeline mode: `age` keyed 0 to 1 over frames 1-150, then 90 frames of settling, rendered with Karma XPU (Karma's GPU + CPU render engine) at 1280x720 ([full-size GIF](media/structure/final/ruin_timeline_age_0_to_1.gif), [mp4](media/structure/final/ruin_timeline_age_0_to_1.mp4)).

The same wall at five ages, taken from the collapse shot above (frames 1, 38, 76, 113 and 240: `age` 0, 0.25, 0.5, 0.75, then 1 after 90 frames of settling), same camera:

| `age` = 0 | `age` = 0.25 | `age` = 0.5 |
| --- | --- | --- |
| ![age 0](media/structure/final/ruin_final_00.png) | ![age 0.25](media/structure/final/ruin_final_25.png) | ![age 0.5](media/structure/final/ruin_final_50.png) |
| `age` = 0.75 | `age` = 1 | |
| ![age 0.75](media/structure/final/ruin_final_75.png) | ![age 1](media/structure/final/ruin_final_10.png) | |

### Vegetation (Jacky)

Procedural English ivy grows over the standing wall and rubble. The vines choose routes along a walk graph, branch recursively, and sprout mesh leaves as `age` increases. The same setup can show growth on a fixed ruin ([GIF](media/vegetation/ivy-mesh-growth-loop.gif), [MP4](media/ruin_vine_uniform_growth_karma_1k_10s.mp4)), growth during collapse ([GIF](media/final/more_grow_and_collapse.gif), [MP4](media/vegetation/vein_ruin_grow_collapse_fixed_512_5s.mp4)), or a fully overgrown wall falling apart ([GIF](media/final/more_ivy_then_collapse.gif), [MP4](media/vegetation/vein_ruin_dynamic_combine_mesh_1024_full_240f.mp4)); all three are in [More shots](#more-shots).

An experimental dynamic version uses Vellum hair guides to let vines sag as their supporting bricks fall; this is separate from the procedural growth controller (see [Dynamic guides](#dynamic-guides)).

The wall stays fixed while the ivy grows:

| Ivy `age` = 0 | Ivy `age` = 0.5 | Ivy `age` = 1 |
| --- | --- | --- |
| ![Static ruin with ivy age 0](media/slides/ivy_age_0.png) | ![Static ruin with ivy age 0.5](media/slides/ivy_age_0_5.png) | ![Static ruin with ivy age 1](media/slides/ivy_age_1.png) |

## How it works

**`age` drives everything.**

The structure HDA turns it into a collapse schedule, weathering and stone color, and hands the vegetation a growth field. By default the ivy reads the same `age` to decide how far it has grown.

```mermaid
flowchart LR
    IN["block points or a mesh (optional input)"] --> S
    AGE["AGE"] --> S
    S["ruin_structure HDA<br>layout, stability, fall_age,<br>Bullet rubble, weathering, color"] --> F["growth field<br>moisture / crevice /<br>ambient occlusion"]
    F --> V["ivy HDA"]
    AGE --> V
    S --> K["Karma render"]
    V --> K
```

The growth field and a few ids (`piece`, `fall_age`, `rubble`) are the only contract between the two halves, so each side can be built and tested against the other's HDA or baked exports.

The ivy can follow the wall's `age` (`follow_input_age` on) or take its own keyed `age`. The procedural growth controller keeps no state between frames, so the two curves can be keyed apart with no extra growth sim. The experimental Vellum guide branch adds a separate dynamics simulation. The hero shot keys the two ages one after the other: the wall collapses first, and the ivy starts once the rubble has settled.

### Structure (Anna)

#### Layout

Every structure image in Final results and How it works uses the built-in test wall. It is generated in one wrangle (`brick_centers`) as one point per block, so the same pipeline can take its blocks from the optional input instead (see [Using the HDAs](#using-the-hdas)).

The test wall has:

- 12 courses (horizontal rows of bricks), about ten bricks wide
  - bricks are 1 x 0.5 x 0.5 with 0.04 gaps
- a doorway and a window, each topped by a lintel (one long block spanning the opening)
- two columns of 16 drums (stacked column blocks)
- an optional L-corner leg (`wall_type`), whose odd courses interlock with the front wall
- 135 blocks in the default straight wall: 103 wall bricks and 32 drums

Each course is filled left to right:

- brick lengths are 0.7, 1.0 or 1.3, picked 22 / 56 / 22 percent of the time
- joints stay staggered
  - a brick whose end would land within 0.2 of a joint in the course below is lengthened by a quarter brick
  - odd courses start with a short brick, as in a running bond (the usual brick pattern where each joint sits over the middle of a brick below)
- openings cut the course into runs before filling
  - a lintel spans the opening plus one brick on each side
- `brick_variation` blends every length back toward 1.0; at 0 the wall is a regular running bond

![brick variation off and on](media/structure/final/ruin_final_variation.png)

*Regular running bond vs mixed brick lengths (`brick_variation` 0 and 1), both at `age` 0.*



#### Stability and the collapse schedule

The goal is a believable order of collapse, not a structural simulation: high, poorly held and end-of-wall blocks go first, and nothing is left floating. The score is a simplified version of the masonry stability heuristic in Whiting et al. 2009.

Each block gets two numbers: a stability score (how sturdy it is) and a `fall_age` (the `age` at which it falls). They are worked out in three steps.

Step 1: score every block.

```
stability = 1 - 0.45 * height - 0.35 * (1 - support) - 0.15 * edge + weak + column_bonus
```

| Term | Meaning | Effect |
| --- | --- | --- |
| `height` | course index, normalized separately for wall bricks and column drums | higher blocks are weaker |
| `support` | wall bricks: length held up by the course below (`held`) / min(brick length, 1); drums: number of supporters / 2 | poorly held blocks are weaker |
| `edge` | 1 when a wall brick has fewer than two neighbors in its course | wall ends are weaker |
| `weak` | low-frequency noise in [-0.15, 0.15], keyed on `seed` | the skyline breaks up in patches |
| `column_bonus` | +0.12 for drums | columns outlast the wall |

The result is clamped to [0, 1].

Step 2: turn the score into an own `fall_age`. The collapse threshold rises linearly from `collapse_min` at `age` 0 to `collapse_max` at `age` 1. A block's own `fall_age` is the `age` at which the threshold passes its stability.

Step 3: cascade. `cascade` lowers `fall_age` for blocks that lose their footing before their own time comes:

1. the blocks under a block leave in `fall_age` order
2. after each one leaves, compare the length still held under the block with what it needs (table below)
3. as soon as it drops below that, the block falls too, at that supporter's `fall_age`
4. repeat over the whole wall until nothing changes (3 passes on the test wall)

| Block | Held length it needs |
| --- | --- |
| normal brick | 0.5 units |
| short brick (under about 0.83 long) | 60 percent of its length |
| lintel | 20 percent of its length, and at least two supporters |

> **`fall_age` does not depend on the current `age`.** Scrubbing `age` only changes how many bricks are down, never which ones fall or in what order.

<p align="center">
<img src="media/structure/final/ruin_final_fall_age.png" alt="Wall colored by fall_age" width="70%">
</p>

*The collapse schedule at `age` 0, viewport colored by `fall_age`: black and red bricks fall first, yellow ones in the middle of the shot, green ones last or never. The top courses and wall ends go early; the courses on the ground and the lower column drums stay.*

#### Rubble: Bullet sim

In Milestone 1 fallen blocks were placed at the wall base by a rule. Now they are dropped with a rigid-body sim, so the rubble piles up the way loose stone would, with no pieces passing through each other.

At a given `age`, every block past its `fall_age` goes through four steps.

1. Fracture: some fallen bricks are cut into 3 pieces each by the RBD Material Fracture node (Voronoi fracture)
   - which ones: a `fracture_ratio` share, picked by a hash of the brick center; lintels never break
   - ids: each fragment gets `piece = 100000 + parent_piece * 10 + fragment_index` and `fragment = 1`
2. Pack: every whole brick and every fragment is packed, that is, turned into a single rigid piece
3. Kick: each piece gets a starting velocity
   - speed: 1.5 to 2.5 units/s out of the wall, times `rubble_spread`, plus a little drift along the wall and a random spin
   - direction: perpendicular to the piece's own wall, read from the block centers within 1.6 units of it (the principal axis of their spread in the ground plane), so it is right for any layout: the straight wall, the L-corner leg, a tower
   - column drums have no wall around them and keep the default z direction
   - side: a piece more than 0.6 units off the structure's center is pushed away from it; a piece on the center line, like the straight wall itself, falls to a random side
4. Simulate: Houdini's rigid body dynamics (RBD) solver, running the Bullet physics engine, drops the pieces, and the result is read 95 frames after the sim starts

Solver settings:

| Setting | Value |
| --- | --- |
| ground | ground plane, bounce 0.1 |
| standing bricks | concave static collider |
| bricks | bounce 0.1, friction 0.6 |
| air drag | 1.0 (0.2 in timeline mode) |
| frames simulated | 96 |

The sim's start frame is computed from `age`, `seed`, `rubble_spread` and the brick count, so any change re-runs it from scratch instead of reusing a stale cache.

For scale: at `age` 1 on the test wall, 106 of the 135 blocks fall and 31 of them break, giving 168 rigid bodies on the ground.

<p align="center">
<img src="media/structure/final/ruin_final_rubble.png" alt="rubble close-up" width="70%">
</p>

*Rubble close-up at `age` 1: whole bricks and fragments resting on each other after the Bullet settle.*

#### Timeline mode

The default mode gives a settled pile for any single `age`, but neighboring ages are separate sims, so the pile can rearrange between them. With `timeline_mode` on, `age` is keyframed and one sim runs over the whole timeline instead:

- each brick enters the sim exactly once and lands on what is already down
  - the solver uses emission, and `emit_window` passes on only the bricks whose `fall_age` was crossed since the previous frame
- fallen bricks are moved 1000 units below the ground (`park_fallen`) instead of being deleted from the collider
  - deleting them changes the collider's topology, which breaks the sim (see the note below the frames)
- air drag drops to 0.2 so pieces fall at a believable speed

<p align="center">
<img src="media/structure/final/ruin_timeline_f050.png" alt="frame 50" width="40%">
<img src="media/structure/final/ruin_timeline_f090.png" alt="frame 90" width="40%">
<br>
<img src="media/structure/final/ruin_timeline_f110.png" alt="frame 110" width="40%">
<img src="media/structure/final/ruin_timeline_f240.png" alt="frame 240" width="40%">
</p>

*Frames 50, 90, 110 and 240 of the timeline-mode shot (`age` about 0.33, 0.60, 0.73, then 1 after settling). Bricks leave the wall one by one at their `fall_age` and land on the pile already down.*

> **Keep a deforming collider's topology constant.** Deleting points from the standing-wall collider as bricks fell made Bullet compute bogus collider velocities that launched pieces into the air. Parking the fallen bricks below the ground fixed it.

#### Weathering and stone color

Weathering is a small inward displacement of the brick surface. Edges and upward faces wear most, the way exposed stone erodes:

- an edge mask ramps from 1 on a brick edge to 0 at `erosion_band` away from it
- points are pushed inward along the normal by up to `erosion_depth * age`, scaled by
  - the edge mask
  - how much the face points up (sides still get 30 percent)
  - a per-brick chipping noise
  - a large-scale noise, so some bricks decay more than others

| `age` = 0 | `age` = 0.75 |
| --- | --- |
| ![weathering at age 0](media/structure/final/ruin_final_weathering_00.png) | ![weathering at age 0.75](media/structure/final/ruin_final_weathering_75.png) |

*Same camera at `age` 0 and 0.75, wireframe on to show the displaced surface. At `age` 0.75 the edges of the remaining bricks and the column top are worn round.*

Stone color ages too. The stone darkens toward `stain_color` where it is wet or occluded, more so as `age` rises, and `roughness` drops from 0.95 to 0.7 on wet, aged stone so it reads slightly shiny. Each block also gets a small random brightness offset, so neighboring bricks do not look identical.

#### Growth field

The growth field is the handoff to the vegetation side: three point attributes in [0, 1] that say where plants are likely to take hold. They are computed on the final mesh, so standing bricks and rubble both carry them.

- `crevice`: 1 at a gap to another block or at the ground, falling to 0 at 0.08 units away
- `ao` (ambient occlusion, how enclosed a point is): the fraction of 32 rays cast over the hemisphere above the surface that hit geometry within 3 units
- `moisture`: `0.6 * (1 - relative height) + 0.4 * ambient occlusion - 0.3 * upward facing`, clamped to [0, 1], so the base, inside corners and rubble are wettest

<p align="center">
<img src="media/structure/final/ruin_final_moisture.png" alt="Wall colored by moisture" width="70%">
</p>

*`age` 0.6, viewport colored by `moisture` (green = wet, red = dry, black = 0 on the upward-facing tops). The rubble and lower courses are wettest.*

<details>
<summary>HDA network (LAYOUT / STABILITY / BUILD BRICKS, COLLAPSE SIM, SURFACES / GROWTH FIELD + COLOR)</summary>

![layout, stability and build bricks](media/structure/final/ruin_final_network_build.png)

![collapse sim](media/structure/final/ruin_final_network_sim.png)

![surfaces and growth field](media/structure/final/ruin_final_network_field.png)

</details>

### Vegetation (Jacky)

#### English ivy leaves

The leaf starts as an L-system: branching lines form its veins, and the vein endpoints define the lobed blade outline. That outline is turned into a mesh and remeshed. The blade and veins receive the same deformation so they bend together, with stronger displacement near the edges to give the leaf a rippled shape.

<img src="media/vegetation/leaf.png" alt="Procedural ivy leaf mesh and branching veins" width="520">

##### Growth with age

As `age` increases, each vine extends along its attachment curve from root to tip. The branch's `local_age` controls how much of that curve is visible. Leaves start growing when the vine reaches their attachment position, `vine_u`, so leaves near the root develop before leaves near the tip. Each leaf has its own elapsed growth time and a normalized `leaf_growth` in [0, 1]; this is separate from the whole plant's `age`.

| Leaf growth stage | Geometry behavior |
| --- | --- |
| `0 <= leaf_growth < 1` | Generate the blade and veins for each growing leaf using `generations = 6 * leaf_growth`, and scale the mesh by `leaf_growth`. |
| `leaf_growth = 1` | Instance the shared mature mesh generated with six L-system iterations. Each instance keeps its own placement, orientation and size. |

Color has its own age progression. `leaf_color_age` drives a ramp from light yellow-green on young leaves to dark green on older leaves. It advances during unfolding and continues after `leaf_growth` reaches 1, so a leaf can finish growing geometrically and keep darkening without rebuilding its mature mesh. In the demo controller, `leaf_unfold_seconds` sets the growth duration, `leaf_darken_time_scale` sets the additional darkening duration relative to it, and `young_leaf_color` / `mature_leaf_color` set the two colors.

##### Attachment direction and sunlight response

The vine follows the growth direction of its attachment curve. At each leaf attachment, the curve tangent provides the forward direction; the supporting surface normal provides the outward reference. The leaf stalks alternate to either side of that direction, and the blade is oriented consistently with its stalk. In the final demo, `vein_tangent`, `vein_normal` and `leaf_tip_direction` define this frame, which is shared by growing and mature leaves so the switch to a reused mesh does not change their orientation.

The standalone setup in `houdini/scene/english_ivy.hipnc` also adjusts leaf orientation after attachment: leaves receive a fixed random roll, droop more as they mature, and turn slightly toward the light. `DirectionLight_` adds a turn of up to 10 degrees toward the light's side, changing the blade normal as well as its orientation. This is the standalone asset's light-response behavior; the saved final demo uses the explicit curve-and-support frame described above instead of that extra light-driven turn.

[![Procedural ivy stem and leaves growing along a curve](media/vegetation/m1_vegetation.gif)](media/vegetation/m1_vegetation.mov)

*Leaf and stem growth animation. Click for the original video.*

#### Walk graph and path selection

Walkable curves form a graph whose points are nodes and whose segments are edges. The search prioritizes progress toward the sun target, then height gain, and uses support, moisture, crevices, local sunlight and turn scores to resolve ties. It can look ahead several edges to find a route around a brick corner.

| Point attributes on the scored graph | Meaning |
| --- | --- |
| `neighbors`, `candidate_nodes`, `candidate_ids` | connected graph points, candidate destinations and their identifiers |
| `sun_direction`, `sun_target`, `sun_target_distance`, `sun_target_valid` | each source point's sun target and whether it is valid |
| `candidate_sun_distances`, `candidate_sun_gains`, `candidate_score_sun_distance` | distance remaining to the sun target and the gain from moving toward it |
| `candidate_height_gains`, `candidate_score_up` | vertical gain from the candidate step |
| `neighbor_edge_stable`, `candidate_edge_stable`, `candidate_score_hold` | whether the route has edge support and its weighted contribution |
| `moisture`, `score_moisture` | local moisture and its weighted contribution |
| `crevice`, `score_crevice` | local crevice value and its weighted contribution |
| `sunlight`, `score_sunlight` | local sunlight exposure and its weighted contribution |
| `score_environment` | sum of `score_moisture`, `score_crevice` and `score_sunlight` |
| `incoming_nodes`, `incoming_directions`, `candidate_directions`, `candidate_score_turn` | incoming/outgoing directions and the weighted preference for continuing straight |
| `candidate_scores` | turn score + support score + the destination's environment score |
| `ground_neighbors`, `ground_seam`, `ground_seam_distance`, `candidate_ground_scores` | ground routes and their scores, which favor brick seams |

The `annual_rain_probability` parameter shifts ivy growth toward the ground by assigning a share of the starting roots to ground-only routes. A value of `0.3` allocates 3 out of 10 requested roots to those routes. See the [vegetation controls](#vegetation-hda-jacky).

When vines from different plants share a graph node, `stack_index` sets their stacking order so they do not overlap exactly. `vine_count` records how many plants use that node.

#### Recursive branching and age

As a vine advances, it can create a new branch. That branch is added to a shared growth queue and processed later; it can then produce branches of its own. Growth stops when the queue is empty or the maximum step budget is reached. Branch probability and seed change the branching pattern, while the path weights change which routes the shoots prefer.

The controller's `age` reveals growth along the generated vines and drives leaf development. With `follow_input_age` enabled, it reads the ruin's detail `age`; disabled, the ivy uses its own `age`.

#### Off-wall growth

| Stage | Output |
| --- | --- |
| **1. Ruin mesh** | <img src="media/slides/off_wall_ruin.png" alt="Input ruin mesh for off-wall growth" width="560"> |
| **2. Cloth simulation over fallen bricks** | <img src="media/slides/off_wall_cloth.png" alt="Cloth surface draped over the fallen bricks" width="560"> |
| **3. Build the walk graph** | <img src="media/slides/off_wall_walk_graph.png" alt="Connected walk graph over the wall and draped surface" width="560"> |
| **4. Find vine paths** | <img src="media/slides/off_wall_paths.png" alt="Vine routes selected from the walk graph" width="560"> |
| **5. Grow ivy along the paths** | <img src="media/slides/off_wall_ivy.png" alt="Ivy generated along the selected on-wall and off-wall routes" width="560"> |

#### Dynamic guides

The system computes each vine's full path before the collapse, resamples it into a guide, and records the bricks supporting each guide point in `ivy_support_ids[]`. A guide point detaches once all of its supporting bricks have fallen. Vellum then lets the released sections bend and sag. In each frame, `age` determines how far the ivy has grown along the original path, and the visible stems and leaves follow the simulated guide, including sections that have already detached.

| Established ivy, then collapse | Ivy grows during collapse |
| --- | --- |
| ![Established ivy sags as the wall collapses](media/slides/ivy_then_collapse.gif) | ![Ivy keeps growing along simulated guides as the bricks fall](media/vegetation/vein_ruin_demo_dynamic_karma_1080p_partial_202f.gif) |

| Frame 1: attached guides | Frame 120: sagging guides |
| --- | --- |
| ![Vine guides attached to the standing wall at frame 1](media/slides/dynamic_guides_frame_001.png) | ![Vine guides sagging as supports fall at frame 120](media/slides/dynamic_guides_frame_120.png) |

*The guide geometry at frames 1 and 120 shows where the ivy detaches and sags.*

#### Mesh leaves versus sprites

The presentation compares the procedural mesh leaves with image-based leaf sprites. In that render comparison, the sprite version took longer, so fewer polygons did not automatically mean a faster render. Alpha handling was a possible explanation, not a measured cause. Mesh leaves also retain the modeled blade silhouette and vein geometry used in the close-up above.

| Sprite leaves | Mesh leaves |
| --- | --- |
| ![Ivy growth rendered with image-based leaf sprites](media/slides/ivy_sprite_growth.gif) | ![Ivy growth rendered with procedural mesh leaves](media/vegetation/ivy-mesh-growth-loop.gif) |

*Sprite leaves vs mesh leaves, same growth animation.*

<details>
<summary>Leaf assets used in the presentation comparison</summary>

| Sprite 1 | Sprite 2 | Sprite 3 | Sprite 4 |
| --- | --- | --- | --- |
| ![Green lobed ivy leaf sprite](media/slides/ivy_sprite_leaf_01.png) | ![Light-green ivy leaf sprite](media/slides/ivy_sprite_leaf_02.png) | ![Dark-green pointed ivy leaf sprite](media/slides/ivy_sprite_leaf_03.png) | ![Muted-green ivy leaf sprite](media/slides/ivy_sprite_leaf_04.png) |

*Sprite artwork: ChatGPT. The procedural mesh leaf shown in [English ivy leaves](#english-ivy-leaves) was created by Jacky.*

</details>

## Using the HDAs

### Demo scenes

| Scene | What it shows |
| --- | --- |
| `houdini/scene/ruin_hero.hipnc` | Hero shot, 300 frames: `ruin_structure` in timeline mode with `age` keyed 0 at frame 1 to 0.6 at frame 120; the ivy with `follow_input_age` off and its own `age` keyed 0 at frame 150 to 1 at frame 300. Fixed camera, Karma at 1280x720 |
| `houdini/scene/vein_ruin_demo.hipnc` | Jacky's final scene (41 MB, every HDA embedded): `ruin_structure` held at `age` 0.5 with the L-corner, the ivy controller as a subnet, a fixed camera at 1280x720 and Karma lights. |
| `houdini/scene/ruin_demo.hipnc` | Collapse shot: `ruin_structure` in timeline mode with `age` keyed 0 to 1 over frames 1-150, rendered with Karma XPU at 1280x720. Uses the L-corner wall, the same orthographic camera and sun / sky lights as the hero scene, and no ground. The ivy node in `/obj/ruin` follows the wall's `age` through `follow_input_age`; the stage currently imports only the wall. Also holds the two optional-input examples, `tower_centers__optional_input` and `house_mesh__optional_input`, left unconnected |
| `houdini/scene/ruin_vein_combine_dynamic.hipnc` | Wall + ivy shot: the ruin is held at one `age` and the ivy grows over the 240-frame shot |

Timings on the test wall (135 bricks): a single `age` value cooks in a few seconds when little has fallen and in roughly 15-20 s in the middle of the collapse (age 0.5); at age 1 it drops back to about 12-15 s. Almost all of that is the Bullet settle; of the SOP nodes, only RBD Material Fracture and packing the fallen bricks take more than a fraction of a second. The ivy adds a few seconds on top and does not re-cook the wall. The 240-frame timeline-mode collapse sims in about 6 minutes.

### ruin_structure

Install `houdini/hda/ruin_structure.hdanc`. The HDA has a Help page with the same information as below.

Input 1 (optional) takes either block points or a mesh. With nothing connected, the built-in test wall is used.

- Block points: one point per block with these point attributes, written in VEX notation where `v@` marks a vector attribute and `i@` an integer one: `P` (block center), `v@scale` (block size), `i@height` (course index, 0 on the ground) and `i@kind` (0 wall brick, 1 column drum). Missing attributes default to a 1 x 0.5 x 0.5 brick.

- Mesh: a closed polygon mesh standing on the ground plane (y = 0), such as a blockout of the building. `voxel_centers` and `voxel_dedupe` turn it into blocks on the built-in brick grid:
  - A signed distance field of the mesh (VDB, voxel size 0.1) keeps the grid cells whose centers are inside the mesh.
  - Bricks run along the wall. The HDA samples the distance field on both sides in x and in z; the side where the surface is closer is the wall's face.
  - Odd courses shift half a brick so joints stagger. A run that ends between two cells gets a half brick, so the course above keeps its support.
  - At corners, even courses keep the bricks along x and odd courses the bricks along z, so the corners interlock. The other brick is trimmed to the part that does not overlap, so no two blocks intersect.
  - Walls 0.5 to 0.8 thick give one row of bricks, walls about 1.0 thick two rows. Thicker, diagonal or curved walls lose some blocks already at `age` 0.
  - `pick_input` checks whether the input has primitives, so points and meshes need no parameter change.

Input blocks must follow the built-in wall's conventions: boxes aligned with the x and z axes (a block's long axis is whichever of `scale.x` / `scale.z` is larger), courses 0.54 apart in y with block centers at `0.25 + height * 0.54`, and a 0.04 gap between neighbors. The support test looks for blocks whose top touches the block's bottom within 0.06, so other course heights are not held up and fall at once.

Two examples, both in `houdini/scene/ruin_demo.hipnc` and unconnected until you plug one into input 1.
- The tower is block points: a Detail wrangle (`tower_centers__optional_input`) builds 220 centers for four walls of 1 x 0.5 x 0.5 bricks with interlocked corners and staggered joints.
- The house is a mesh: a Box minus a Box (`house_mesh__optional_input`, 7 x 6 x 5 outside, 0.8 thick walls) that voxelizes into 424 blocks: 304 full bricks, 76 half bricks at run ends and 44 blocks trimmed where two walls meet.

Nothing falls at `age` 0 in either one, and every wall falls away from the building.

| input (viewport) | `age` = 0 | `age` = 0.6 |
| --- | --- | --- |
| ![tower input points](media/structure/final/ruin_input_tower_raw.png) | ![tower at age 0](media/structure/final/ruin_input_tower_00.png) | ![tower at age 0.6](media/structure/final/ruin_input_tower_60.png) |
| ![house input mesh](media/structure/final/ruin_input_house_raw.png) | ![house at age 0](media/structure/final/ruin_input_house_00.png) | ![house at age 0.6](media/structure/final/ruin_input_house_60.png) |

<details>
<summary>Parameters (13, in four folders: Decay, Weathering, Layout, Color)</summary>

| Folder | Parameter | Default | Effect |
| --- | --- | --- | --- |
| Decay | `age` | 0 | 0 intact, 1 mostly collapsed; drives everything |
| Decay | `collapse_min` / `collapse_max` | 0.3 / 0.8 | stability threshold at `age` 0 / 1 |
| Decay | `rubble_spread` | 1 | strength of the outward kick on fallen blocks |
| Decay | `seed` | 0 | weak-block pattern, layout and rubble placement |
| Decay | `fracture_ratio` | 0.35 | share of fallen bricks cut into 3 fragments |
| Decay | `timeline_mode` | off | off: one settled sim per `age` value; on: keyframe `age` and play from frame 1 |
| Weathering | `erosion_band` / `erosion_depth` | 0.08 / 0.18 | edge weathering width and maximum depth at `age` 1 |
| Layout | `wall_type` | Straight | Straight or L-corner |
| Layout | `door`, `window` | on, on | cut the openings |
| Layout | `brick_variation` | 1 | 0 regular running bond, 1 mixed brick lengths |
| Color | `base_color` | (0.8, 0.7, 0.5) | dry stone |
| Color | `stain_color` | (0.16, 0.13, 0.11) | wet / occluded stone |
| Color | `stain_amount` | 1 | how strongly the stone darkens |

</details>

Output: one mesh (standing wall + rubble, no ground). The ones meant for the vegetation side are the growth field (`moisture`, `crevice`, `ao`) and the ids `piece`, `rubble` and `fall_age`.

<details>
<summary>Output point attributes (11 rows)</summary>

| Attribute | Range | Use |
| --- | --- | --- |
| `moisture` | 0..1 | wetness; main scatter density for vines |
| `crevice` | 0..1 | closeness to a gap or the ground; vine start points |
| `ao` | 0..1 | ambient occlusion from ray casting, 1 = fully enclosed |
| `piece` | int | rigid body id, stable across `age`; use it (not point numbers) to seed anything random |
| `center` | vector | the block's original center in the wall; unchanged on rubble and fragments |
| `rubble` | 0/1 | 1 on fallen blocks |
| `fragment` | 0/1 | 1 on pieces of a broken brick |
| `fall_age` | float | `age` at which the block falls; on rubble, `age - fall_age` is how long it has been down |
| `held` | float | length of the block held up by the course below |
| `stability`, `height`, `kind` | | stability score, course index, wall brick (0) or drum (1) |
| `Cd`, `roughness`, `N` | | aged stone color (Houdini's color attribute), roughness, normals |

`age` is also stored once on the whole geometry (a detail attribute), read with `detail(0, "age", 0)`.

</details>

> **To animate `age`, turn on `timeline_mode` and always play from frame 1.** After changing any Decay parameter, Reset Simulation first.

### Vegetation HDA (Jacky)

Install `houdini/hda/vein_growth_controller.hdanc` and create **Vein Growth Controller** (`muyan::vein_growth_controller::1.0`). It has two required inputs:

1. **Ruin Wall:** the structure mesh carrying the growth field and detail `age`.
2. **Mature Leaf Geometry:** the leaf mesh to place along the vines. The procedural leaf setup is in `houdini/scene/english_ivy.hipnc`.

For the assembled setup, open `houdini/scene/vein_ruin_demo.hipnc`. It includes the wall, ivy controller, camera and lighting described in [Demo scenes](#demo-scenes). Render through `OUT_WALL_AND_IVY`.

For growth on a static ruin, hold the wall's `age` fixed, turn **Follow Input Age** off, and key **Ivy Age** from 0 to 1. To share the wall's age, enable **Follow Input Age**.

<details>
<summary>Main vegetation controls</summary>

| Controls | Parameters | Effect |
| --- | --- | --- |
| Growth timing | `follow_input_age`, `age` | follow the input's age or use a separate ivy age |
| Roots | `spawn_count`, `spawn_seed` | root count and spawn variation |
| Rainy-weather ratio (demo scene controller) | `annual_rain_probability` | 0 to 1 share of requested roots assigned to ground-only growth, rounded to a whole root count; `spawn_seed` controls the repeatable assignment |
| Branching | `path_max_steps`, `path_branch_probability`, `path_branch_seed` | growth budget, branch frequency and repeatable variation |
| Path direction | `path_up_weight`, `path_turn_weight` | favor upward growth and continuation of the current direction |
| Growth field | `path_wet_weight`, `path_crevice_weight`, `path_hold_weight` | weight moisture, crevices and edge support |
| Light | `path_light_weight`, `path_sun_direction` | sunlight preference and direction toward the sun |
| Surface spacing | `path_mortar_gap`, `path_clearance`, `path_stack_offset` | mortar gap, surface offset and separation of stacked vines |
| Leaves | `ivy_veinDensity`, `ivy_seed`, `ivy_sizeMin`, `ivy_sizeMax` | leaf density, variation and size range |
| Leaf shape and orientation | `ivy_leafTiltMin`, `ivy_leafTiltMax`, `ivy_veinCurve`, `ivy_DirectionLight` | leaf tilt, curvature and light direction |

</details>

The Vellum collapse experiment is a separate scene workflow, not a mode enabled by these growth controls. When opening a combined HDA, check the embedded structure-definition caveat below.

### Known limitations

- Growth and collapse can overlap in the timing experiments, but the interaction is still one-way: the ivy responds to the ruin. Roots do not loosen bricks or drive further collapse, and repeated damage and regrowth are not modeled.
- Dynamic vine sagging is experimental and uses a separate Vellum guide simulation. The final demo scene's dynamic preview branch needs an external cache that is not included in the repo; its procedural render path is independent of that cache.
- Default mode needs a plain `age` value. A keyframed `age` moves the sim's start frame, so a cook can take minutes. Each value is also its own sim, so rubble can rearrange between nearby ages. To animate, use `timeline_mode`.
- In timeline mode a few bricks land on the wall stumps instead of the ground, and a fast `age` curve can stack them too high.
- Blocks must be axis-aligned and sit on the 0.54 course grid. A mesh input loses detail finer than a brick, and curved, diagonal or very thick (over 1.0) walls lose some blocks already at `age` 0, about a third in a round tower.
- Fragments have flat interior faces, and standing bricks do not chip.
- Support counts overlap length only, not torque, so a long brick balanced on a short one in the middle stays up.
- `ruinivycomplete.hdanc` and `vein_ruin_demo.hdanc` each carry their own embedded copy of `ruin_structure::1.0`, older than `houdini/hda/ruin_structure.hdanc` (the first has no `timeline_mode`; the second has it but not the stable noise seeding or the mesh input). Install only one `ruin_structure` per session, or Houdini uses whichever definition loads first.

## Post mortem

### Overall

We set out to build one tool where a single `age` slider weathers, collapses and overgrows a stone ruin. That core works: both halves read `age` (shared, or on separate curves as in the hero shot), the structure hands the vegetation a growth field through point attributes, and the result renders in Karma.

The main pivot came in week 2. Houdini Apprentice (the free learning license we use) has no license for Houdini Engine, the plug-in that runs HDAs inside Unreal, so the Unreal Engine front end was dropped on 11/11 and everything moved into Houdini.

Agreeing on the attribute contract in week 1 paid off: each side could build and test against the other's HDA or baked exports without waiting. The cost was that the halves were joined late: the hero shot, with collapse and growth in one scene and one render, came together on the last day.

### Anna (structure)

Everything in the core plan works (stability score, cascade, edge weathering, growth field, HDA), along with the week 2-3 items: optional block input, doorway / window / L-corner, stone darkening with `age`, Bullet rubble, irregular layout and fragments. Timeline mode was not planned; it came out of the final week.

Voxelizing an input mesh was added on the last day, after the collapse sim was done: it snaps a mesh onto the brick grid, so axis-aligned walls work and curved ones do not. The root-pressure stretch goal did not make it.

The hardest part was the timeline-mode sim: bricks kept launching into the air until the cause turned out to be the collider changing topology (see [Timeline mode](#timeline-mode)).

Walls still have to be axis-aligned. With more time, I would look into more realistic ways to build blocks from a mesh and support a wider range of inputs.

### Jacky (vegetation)

The main design decision was to separate pathfinding from ivy generation. The pathfinding system produces curves and growth attributes, while the ivy system turns those curves into English ivy stems and leaves. Each plant's growth is evaluated from `age` and its own growth timing. This separation keeps changes to pathfinding independent of the leaf and stem generation logic.

The hardest part was implementing the pathfinding algorithm and the graph data structure behind it. Houdini's shortest-path node alone did not provide the growth behavior I wanted. I needed a graph search that prioritizes progress toward sunlight and upward growth, then uses support, moisture, crevices, local sunlight exposure and directional continuity to compare routes. Building this made the distinction between finding a short route and finding a convincing growth path especially clear.

The mesh-versus-sprite comparison also taught me something unexpected: the sprite version took longer to render in the tested shot, despite its simpler geometry. Alpha handling may explain the difference, but it would need profiling before drawing a general conclusion. For this project, reducing the polygon count did not automatically reduce render time.

With more time, I would develop more detailed leaf behavior and rendering, make the dynamic-guide workflow easier to reproduce, and add the root-pressure feedback described in the original stretch goal. The current system lets the ruin guide the plants; having the plants change the ruin remains future work. Ultimately, I would like to turn this into a reusable SOP that accepts a wider range of input meshes and generates climbing plants over their surfaces.

## Development log

The milestone write-ups below are kept as submitted.

### Milestone #1

#### Anna (structure)

##### Progress

- **Week-1 goals: all done.** Blockified test asset, per-block `height` / `support`, stability score, edge weathering.
- **Ahead of plan:**
  - `age`-driven block removal with a cascade pass (blocks whose supporters are gone fall too), noisy skyline, separate normalization for the columns.
  - Rubble: fallen blocks move to the wall base with random offset and rotation (`rubble = 1`) and receive the growth field.
  - Growth field exported for P2: `ao`, `crevice`, `moisture` in [0, 1] plus `piece`, at three ages (`houdini/export/`).
  - Packaged as an HDA (`houdini/hda/ruin_structure.hdanc`) exposing `age`, erosion depth / band, collapse range and seed, so P2 can work from it independently.
- **Blocked:** UE round-trip, pending a Houdini Engine license.
- **Plan change:** because of the above, the P1 column for weeks 2-3 is revised; see the [Timeline](design-doc.md#timeline).

##### Output

All images are Houdini viewport captures of the `ruin_structure` HDA (`houdini/hda/ruin_structure.hdanc`) on the built-in test wall. Unless noted, parameters are at their defaults: erosion depth 0.18, erosion bandwidth 0.08, collapse min / max 0.3 / 0.8, seed 0.

**1. Collapse over `age`**

The two ends of the wall go first. By 0.6 the upper courses have fallen, leaving a ragged skyline, and fallen blocks pile up at the base. By 1.0 most of the wall is gone and the top edges are visibly eroded.

| `age` = 0 | `age` = 0.3 |
| --- | --- |
| ![age 0](media/structure/m1/ruin_struct_m1_00.png) | ![age 0.3](media/structure/m1/ruin_struct_m1_03.png) |
| **`age` = 0.6** | **`age` = 1.0** |
| ![age 0.6](media/structure/m1/ruin_struct_m1_06.png) | ![age 1.0](media/structure/m1/ruin_struct_m1_10.png) |

*`age` = 0 / 0.3 / 0.6 / 1.0, same camera for all four.*

**2. Why those bricks fall: stability score**

Each block's score combines its height above ground, the number of blocks supporting it, its end-of-wall position and a spatial noise, so the skyline collapses in patches. A block falls when its score drops below a threshold that rises with `age` (from collapse min to collapse max); a cascade pass then drops any block left with no support, so nothing floats.

<img src="media/structure/m1/ruin_struct_m1_stability.png" alt="Bricks colored by stability score at age 0" width="520">

*`age` = 0, viewport colored by the `stability` attribute (green = stable, red = likely to fall).*

**3. Rubble: before and after**

In the first version a fallen block simply disappeared. Now it lands at the wall base with a random offset and tilt, so the ruin reads as collapsed rather than unbuilt, and the rubble becomes surface for the vines.

| Fallen blocks deleted | Fallen blocks kept as rubble |
| --- | --- |
| ![age 1.0 without rubble](media/structure/m1/ruin_struct_m1_10_no_rubble.png) | ![age 1.0 with rubble](media/structure/m1/ruin_struct_m1_10.png) |

*`age` = 1.0 for both; left captured before the rubble step was added.*

**4. Edge weathering close-up**

Noise displacement is weighted toward edges and upward faces, so the exposed top bricks are worn more than the one below.

<img src="media/structure/m1/ruin_struct_m1_weathering_closeup.png" alt="Edge weathering close-up" width="520">

*`age` = 1.0, camera zoomed in on the top courses, wireframe on to show the displaced surface.*

**5. Handoff to vegetation: growth field**

`moisture` is derived from height, ray-cast ambient occlusion and facing, so the wall base, inside corners and rubble pile are wettest. P2 weights vine attractors by this field, so vines favor the rubble and lower courses, as in the Ta Prohm reference.

<img src="media/structure/m1/ruin_struct_m1_moisture_06.png" alt="Growth field (moisture) at age 0.6" width="520">

*`age` = 0.6, viewport colored by the `moisture` attribute (green = wet, red = dry).*

#### Jacky (vegetation)

##### Progress

For Milestone 1, I built a procedural English ivy stem, leaves, and branching leaf veins in Houdini. A single `age` slider animates their growth. Next week I'll work on using cracks in the wall to guide the vine's path and on recursive branching so each new shoot can grow shoots of its own.

##### Output

[![English ivy growing along a curve as leaves emerge near the tip](media/vegetation/m1_vegetation.gif)](media/vegetation/m1_vegetation.mov)

The stem follows an input curve as `age` increases. At `age = 1`, it reaches the end of the curve.

Each leaf has a fixed attachment point on the curve. Its position, `u`, runs from 0 at the base to 1 at the tip and determines when the leaf starts growing. For example, a leaf at `u = 0.4` starts growing at `age = 0.4`. By `age = 0.5`, it has reached its own mature size and its L-system has grown through six generations of vein branching.

**Leaf geometry**

The L-system generates the branching veins, and their tips define the lobed outline of the leaf blade. I apply the same noise to the blade surface and the veins so they bend together. The displacement increases toward the edges, giving the blade a rippled shape.

<img src="media/vegetation/leaf.png" alt="Wireframe of a single ivy leaf showing its lobed outline and branching veins" width="520">

### Milestone #2

#### Anna (structure)

##### Progress (updated 11/19)

- Test asset: doorway and window with lintels (a lintel falls when either jamb goes); `wall_type` switches between a straight wall and an L-corner.
- Optional input: block center points replace the built-in layout.
- Stone color ages: `Cd` darkens with `age` where wet or occluded, `roughness` drops where wet.
- Demo scene `houdini/scene/ruin_demo.hipnc`: Karma render with a MaterialX stone material reading `Cd` / `roughness`.
- Physics: each block gets `fall_age`, the `age` at which it leaves the wall (own stability or loss of the blocks under it, whichever comes first). At a given `age`, every block with `fall_age` below it is released into a Bullet RBD sim and settles on the ground, so rubble piles up without interpenetration. This replaces the rule-based rubble placement. The sim re-runs whenever `age`, `seed`, `rubble_spread` or the layout changes (about 1 s on the test asset).
- Next: irregular block layout, voxelizing any input mesh into blocks, Voronoi-fracturing some fallen blocks into 2-3 pieces, integration with P2.

##### Using the HDA (for P2)

Install `houdini/hda/ruin_structure.hdanc` and wire the vine subnet after `ruin_structure` (the HDA is locked). Baked outputs at `age` 0 / 0.5 / 1: `houdini/export/m2/test_ruin_field00/05/10.bgeo.sc`. Parameters are grouped into Decay / Weathering / Layout / Color:

| Parameter | Default | Effect |
| --- | --- | --- |
| `age` | 0 | 0 intact, 1 mostly collapsed; drives everything |
| `collapse_min` / `collapse_max` | 0.3 / 0.8 | stability threshold at age 0 / 1 |
| `rubble_spread` | 1 | how far fallen blocks land from the wall |
| `seed` | 0 | weak-block pattern and rubble placement |
| `erosion_band` / `erosion_depth` | 0.08 / 0.18 | edge weathering width and max depth |
| `wall_type`, `door`, `window` | Straight, on, on | layout |
| `base_color`, `stain_color`, `stain_amount` | beige, dark brown, 1 | stone color and how much it darkens |

Output is one mesh (standing wall + rubble, no ground) with these point attributes:

| Attribute | Range | Use |
| --- | --- | --- |
| `moisture` | 0..1 | wetness; main scatter density for vines |
| `crevice` | 0..1 | closeness to a gap or the ground; vine start points |
| `ao` | 0..1 | ray-cast occlusion, 1 = occluded |
| `piece` | int | block id; stable across `age`, so use it (not point numbers) to seed anything random |
| `center` | vector | the block's original center in the wall; unchanged on rubble |
| `rubble` | 0/1 | 1 on fallen blocks |
| `fall_age` | float | `age` at which the block falls; on rubble, `age - fall_age` is how long it has been on the ground |
| `stability`, `height`, `kind` | | why a block falls, course index, wall block (0) or drum (1) |
| `Cd`, `roughness`, `N` | | aged stone color, roughness, normals |

`age` is also a detail attribute: `detail(0, "age", 0)`.

Optional input 1: one point per block with `P` (center), `v@scale`, `i@height`, `i@kind` (0 wall / 1 drum); missing attributes default to a 1 x 0.5 x 0.5 brick. Blocks are rebuilt as boxes, so a sculpted single mesh won't work.

#### Jacky (vegetation)

##### Progress

I implemented basic pathfinding by building a walk graph from brick edges and resampling the selected vine curves at even intervals. The saved milestone scene also connects some exposed brick faces, with a scoring bonus for staying on brick edges. Leaf orientation still uses the vine curve and a preset light direction for the whole scene.

| Point attributes | How they affect growth |
| --- | --- |
| `kind`, `rubble`, `edgemask` | Select edge points on standing wall bricks. |
| `center`, `dims` | Reconstruct each brick's outline from its center and dimensions. |
| `P`, `neighbors` | Give the graph point positions and connections. Differences in `P` determine whether a step goes upward or continues in the same direction. |
| `id`, `graph_pt`, `root_id` | Break scoring ties, map roots back to the graph, and identify which vine owns each path point. |
| `stability`, `height_weight`, `spawn_noise` | Select stable starting points, favor lower roots, and vary where the roots appear. |
| `moisture`, `crevice` | Give higher scores to damp points and points in cracks. |
| `sunlight`, `on_edge` | Favor exposed points and give brick edges an extra score. |
| `N`, `outward`, `stack_index` | Sample the wall normal and use it to offset vines from the surface. The stack index separates vines that share a route. |
| `up`, `radiusnoise` | Set the direction and amount of variation in the vine curve's offset. |
| `vine_u`, `leaf_growth` | Set each leaf's position along the vine and its growth progress after the vine reaches that point. |
| `pscale`, `orient` | Set size and rotation at the attachment point. `leaf_growth` scales the leaf and controls how much it droops. |
| `vein_gen` | Records the L-system generation for each vein point and helps taper the modeled veins toward their tips. |

##### Output

![Milestone 2 ivy growth along brick edges on a fixed ruin](media/vegetation/m2_ivy_pathfinding.gif)

*The ruin stays at `age = 0.5` while the ivy grows from `age = 0` to `1`.*
