# CosmicChaos

*A tiny universe with a questionable life expectancy.*

[Live Demo](https://jamesliu12.github.io/cosmic-chaos/)

## Introduction

CosmicChaos is a Tiny Universe Simulator in WebGPU. Rocks clump together, grow into stars, and burst into pieces that start the cycle again.

Click the scene to look around with the mouse and fly with **WASD**. Try a new seed or body count, and switch algorithms under **Performance → Simulation**.

## Gallery

| Before ignition | Starlight on nearby rocks |
| --- | --- |
| ![A dark initial cloud of rocks with glowing red cracks](https://github.com/user-attachments/assets/5619f323-4923-4cea-8ab7-51bc6be86f65) | ![A blue-white star illuminating nearby cracked rocks](https://github.com/user-attachments/assets/336a7718-ee1c-4c4c-9979-12be77fccce3) |
| Faint cracks are already visible in the dark. | A blue-white star lights up the rocks around it. |

| Warm star | Hotter blue-white star |
| --- | --- |
| ![An orange star among dark rocks and smaller stars](https://github.com/user-attachments/assets/2612ab56-ed2d-483f-919f-f3ffd0079c1c) | ![A blue-white star with a mottled surface](https://github.com/user-attachments/assets/ccb791c0-4217-42c8-97f9-c7bb487d1151) |
| Each star gets its own color when it lights up. | The hottest patches glow almost white. |

| 10,000 starting bodies, wide view | 10,000 starting bodies, inside the cloud |
| --- | --- |
| ![Wide view of a dense cloud of colorful stars and rocks](https://github.com/user-attachments/assets/8117d0de-117e-4532-92cd-95de570b6d57) | ![Close view of glowing stars and rocks in the dense cloud](https://github.com/user-attachments/assets/5ceb2766-c66f-4f7b-9b64-296873ebad27) |

https://github.com/user-attachments/assets/8def4e8d-46d4-4b1b-92e0-81d62ff11ed5

*Start among the rocks and pull back to see the whole cloud*

https://github.com/user-attachments/assets/0279e3b8-16bf-44f3-9567-7e896ab9ffa5

*Stars pull in nearby rocks and then burst*

## Simulation

The simulation runs in fixed **1/120 s** leapfrog steps. Bodies move half a step, get a kick from softened gravity, then move the other half.

- **Gravity**: bodies pull each other in
  - **Naive**: each thread loads every other body
  - **Tiled**: threads in a workgroup share loads of source bodies
  - **Source Split**: eight ranges of tiles processed in parallel, with a final pass to sum partial accelerations
- **Collision**: find overlapping bodies for absorption
  - **All Pairs**: overlap tests for every pair of bodies
  - **Grid**: sphere overlap tests limited to nearby cells
  - **Cluster Pairs**: crowded cells split across more workgroups, with candidate data shared within each workgroup
- **Absorption**: larger bodies gradually absorb smaller overlapping bodies
  - **Full Scan**: each receiver scans the whole body buffer for donors
  - **Donor Lists**: each receiver checks its own packed list of donors
- **Compaction**: close gaps left by absorbed bodies
  - **Serial**: pack surviving bodies one at a time
  - **Scan**: assign survivors new slots with a prefix scan and move them in parallel
- **Explosion**: stars pull nearby bodies inward before they burst
  - **Serial**: handle each explosion in turn
  - **Parallel Events**: pack active events, scan for fragment slots, and reduce fragment weights to divide up the mass

Scans find write offsets for packed lists and stream compaction. Reductions combine grid bounds, partial accelerations, and fragment weights. Indirect dispatch and drawing use the live body count right on the GPU.

### Simulation performance

The final benchmark uses the Milestone 2 setup at **2560 × 1440** on an **RTX 3090** in headless **Chrome 158**. Each run used seed 0, 5,000 bodies, default settings, and a fixed camera. Stage times come from WebGPU timestamps over 900 frames, from simulated seconds 10 to 25. Each frame had two physics steps and one surface render.

**Tiled + Grid** runs the Milestone 2 algorithms in the final build. **All Optimizations** turns on source splitting and cluster pairs too.

| Timing (ms/frame) | Baseline | Tiled + Grid | All Optimizations |
| --- | ---: | ---: | ---: |
| Half-step drift | 0.018 | 0.013 | 0.024 |
| Gravity and integration | 2.862 | 0.841 | 0.291 |
| Collision detection | 2.761 | 0.763 | 0.331 |
| Absorption | 2.255 | 0.211 | 0.258 |
| Compaction | 6.718 | 0.093 | 0.116 |
| Explosion | 8.045 | 0.171 | 0.250 |
| Dispatch size and step counter | 0.005 | 0.003 | 0.004 |
| **Simulation total** | **22.666** | **2.128** | **1.319** |
| **Mean whole-frame GPU time** | **27.051** | **6.451** | **5.646** |
| **Median whole-frame GPU time** | **21.14** | **5.66** | **5.17** |

- The simulation runs **17.2× faster** than Baseline. Compaction and explosions saved the most time.
- All Optimizations spends **38% less time in simulation** than Tiled + Grid. Average gravity time fell from **0.841 to 0.291 ms**, and the 95th-percentile collision time fell from **2.640 to 0.901 ms**.

## Rendering

Rocks and stars share an instanced sphere mesh. Seeded hashes give each body its own look, and 3D Perlin noise adds patterns that spin with it.

- **Rocks**
  - **Color**: layered fBm noise for surface variation
  - **Bump mapping**: perturbed normals for a rough surface
  - **Cracks**: noise-shaped fissures that glow brighter as rocks gain mass
- **Stars**
  - **Color**: seeded HSV colors converted to linear RGB
  - **Heat**: hotter patches glow whiter
  - **Lighting**: point lights that fade with distance
- **Post-processing**
  - **Bloom**: blur bright areas in two passes at half resolution
  - **Composite**: add bloom, then apply exposure and tone mapping

| Linear | Bloom Strength = 0.7 | Exposure = 1.4 | ACES Filmic | sRGB |
| --- | --- | --- | --- | --- |
| ![Linear scene](https://github.com/user-attachments/assets/001c8fb2-3564-4516-9127-edda230508ae) | ![Scene with bloom](https://github.com/user-attachments/assets/3bf772d2-b3b2-4616-8be8-b2020bc177c9) | ![Scene after exposure](https://github.com/user-attachments/assets/e31781fb-a7f4-490d-914a-c95563ad784d) | ![Scene after ACES filmic tone mapping](https://github.com/user-attachments/assets/f1b891ae-0008-4352-ba45-5503982eef66) | ![Final sRGB scene](https://github.com/user-attachments/assets/f41a51a6-3e6f-47ea-8383-0132c95622dc) |

### Rendering performance

With the final preset, rendering took about three quarters of the GPU time. Most of that went into drawing and shading the bodies.

| Stage | Baseline (mean ms/frame) | Tiled + Grid (mean ms/frame) | All Optimizations (mean ms/frame) |
| --- | ---: | ---: | ---: |
| Collect star lights | 0.009 | 0.007 | 0.008 |
| Body drawing and surface shading | 3.964 | 3.911 | 3.914 |
| Bloom | 0.326 | 0.321 | 0.321 |
| Compositing and tone mapping | 0.040 | 0.039 | 0.039 |
| **Rendering total** | **4.377** | **4.318** | **4.322** |

The lighting test renders the same **60 snapshots** at three **Star Mass** settings. Lower the threshold and more bodies light up, so each rock pixel has more lights to check.

| Star Mass | Mean star lights per frame | Mean rendering time | 95th percentile |
| ---: | ---: | ---: | ---: |
| 80 | 20.8 | 4.56 ms | 6.51 ms |
| 40 | 74.2 | 5.96 ms | 10.00 ms |
| 20 | 452.1 | 14.58 ms | 18.21 ms |

## Postmortem

I hit the core goal of building an explorable scene where rocks attract, grow into stars, and burst back into fragments. I also reached the 10,000-body scene I was aiming for.

After Milestone 2, I had planned to spend most of my time on a new lighting pipeline. Profiling showed that tiled gravity launched relatively few workgroups and that dense grid cells could leave collision threads with very different amounts of work. So, I spent the remaining simulation time on source splitting and cluster pairs, and used procedural bump mapping to give rocks more surface detail for the final render.

### Future improvements

- **Performance**: Cull lights with clustered Forward+ or deferred lighting, simplify distant bodies with LOD, and try Barnes–Hut gravity for bigger scenes.
- **Simulation**: Add black holes, let tidal forces tear bodies apart, and give fragments more varied orbits.
- **Visuals**: Use vertex displacement for rougher rock silhouettes, add craters, and try blackbody colors for stars.

## Inspiration / Reference

Robert Hodgin's *Collider* gave me the idea for the cycle of attraction, growth, and explosions. [Collider](https://roberthodgin.com/project/collider)

The WGSL gravity solver draws on the softening and shared-memory tiling in Lars Nyland, Mark Harris, and Jan Prins's CUDA chapter. [Fast N-Body Simulation with CUDA, GPU Gems 3](https://developer.nvidia.com/gpugems/gpugems3/part-v-physics-simulation/chapter-31-fast-n-body-simulation-cuda)

The cluster-pair idea comes from Szilárd Páll and Berk Hess's work on GROMACS. [A flexible algorithm for calculating pair interactions on SIMD architectures](https://arxiv.org/abs/1306.1737)

The 3D gradient hash comes from my fireball assignment. The seed hash uses Chris Wellons's `lowbias32`. [Procedural Fireball](https://github.com/JamesLiu12/hw01-fireball) · [Prospecting for Hash Functions](https://nullprogram.com/blog/2018/07/31/)

The star shader uses Sam Hocevar's HSV-to-RGB conversion. [HSV-to-RGB in GLSL](https://stackoverflow.com/questions/15095909/from-rgb-to-hsv-in-opengl-glsl/17897228)

The linear RGB and sRGB conversions follow Ian Taylor's write-up. [sRGB Approximations for HLSL](https://chilliant.blogspot.com/2012/08/srgb-approximations-for-hlsl.html)

The bloom implementation draws on LearnOpenGL. [LearnOpenGL Bloom](https://learnopengl.com/Advanced-Lighting/Bloom)

Tone mapping uses Krzysztof Narkowicz's ACES fit. [ACES Filmic Tone Mapping Curve](https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/)

## Milestone #1

I hit all my Milestone #1 goals! The WebGPU sandbox has a fly-around camera, seeded body generation, and a first pass at rocky surfaces.

The simulation uses a fixed-step leapfrog integrator. Bodies move half a step, get a velocity update from softened all-pairs gravity, then move the remaining half step. 

A separate GPU pass checks for overlaps, which I can highlight in the debug view. 

The renderer draws straight from the simulation’s GPU buffer, so body positions never need to make a round trip through the CPU.

### Generator examples

<img width="1267" height="728" alt="Default scene with 500 rocky bodies" src="https://github.com/user-attachments/assets/e02f0d8e-2c34-47a5-9281-1387aea0e8e7" />

*Seed 0, 500 bodies. The default scene starts with a cloud of spinning rocks of different sizes.*

<img width="1266" height="725" alt="Sparse scene with 50 bodies in debug mode" src="https://github.com/user-attachments/assets/4ff5c361-02c3-4471-8d4e-a058e58f6ca3" />

*Seed 42, 50 bodies. The debug mode highlights collision candidates.*

Please check out the [live demo](https://jamesliu12.github.io/cosmic-chaos/) and try a seed of your own!

Next up are merging, explosions, and a faster gravity solver.

## Milestone #2

I hit my core Milestone #2 goals! The sandbox now starts with 2,000 rocky bodies. When gravity brings bodies together and they overlap, a larger one can gradually absorb mass from a smaller one. A body lights up when it reaches the star threshold. At the explosion threshold, it starts to collapse, pulling nearby bodies inward before sending out a shockwave and scattering fragments.

Each star gets a warm or cool color from its seed. Noise gives it patches of different brightness, and the hotter areas turn whiter as the star gains mass. Rocky planets have layered surface noise and cracks that glow brighter as they grow. Ambient light gives the rocks a little color in the dark, nearby stars cast colored light that fades with distance, and bloom gives bright stars and cracks a soft glow.

### Performance

I built baseline versions of the five main simulation stages first, then optimized each one. Tiled gravity reuses body data in workgroup memory, and a spatial grid limits collision checks to nearby bodies. Parallel scans pack surviving bodies, group neighbors and donors into contiguous lists, and make room for fragments from simultaneous explosions. Reductions help fit the grid to the scene and divide a star's mass among its fragments.

I compared both presets in Chrome 157 on an NVIDIA RTX 3090 at **2560 × 1440**. Each run started from seed 0 with 5,000 bodies and used the default scene settings and a fixed camera. I let the simulation run for 10 seconds of simulated time, then measured the next 900 frames, through simulated second 25. During that window, the active count ranged from 4,655 to 8,294 in Baseline and from 4,655 to 8,228 in All Optimizations as bodies were absorbed and stars broke apart.

I used WebGPU timestamps at each stage boundary. Every frame includes two fixed physics steps of 1/120 second each and one complete surface render.

| Stage | Baseline (mean ms/frame) | All Optimizations (mean ms/frame) |
| --- | ---: | ---: |
| Half-step drift | 0.017 | 0.017 |
| Gravity and integration | 2.854 | 1.839 |
| Collision detection | 2.710 | 0.673 |
| Absorption | 2.194 | 0.248 |
| Compaction | 6.972 | 0.129 |
| Explosion | 7.570 | 0.214 |
| Dispatch size and step counter | 0.004 | 0.004 |
| **Simulation subtotal** | **22.321** | **3.124** |
| Render setup and star light collection | 0.016 | 0.015 |
| Body drawing and surface shading | 1.907 | 2.477 |
| Bloom | 0.319 | 0.475 |
| Compositing and tone mapping | 0.046 | 0.076 |
| **Rendering subtotal** | **2.288** | **3.043** |
| **Whole frame** | **24.609** | **6.168** |

The median whole-frame GPU time dropped from **18.84 ms to 5.77 ms**, about a **3.3× speedup**. Compaction and explosions saved the most time. The demo uses the optimized preset by default, and I also tested it with 12,000 starting bodies.

I also changed **Star Mass** while replaying the same 60 snapshots at 2560 × 1440. More bodies lit up as stars, and every shaded rock pixel had more lights to check.

| Star Mass | Mean star lights per frame | Mean rendering time | 95th percentile |
| ---: | ---: | ---: | ---: |
| 80 | 21.2 | 2.47 ms | 3.93 ms |
| 40 | 75.3 | 4.28 ms | 7.60 ms |
| 20 | 453.6 | 14.86 ms | 18.74 ms |

### Controls

I can regenerate the scene with a new seed, body count, initial velocity range, or boundary box. Gravity and drag can be tuned while the simulation runs, and star and explosion thresholds take effect when I regenerate. I can also adjust bloom, exposure, and the camera, or switch to the collision debug view. Under **Performance → Simulation**, I can switch presets or try each algorithm on its own.

### Generator examples

<img width="1919" height="1013" alt="Red, orange, and blue stars among rocky bodies with glowing cracks" src="https://github.com/user-attachments/assets/4f3e487e-7125-4d13-a9c5-af5f6ab2022d" />

*Warm and cool stars cast colored light across a field of rocky bodies.*

<img width="1919" height="1013" alt="A close-up of two bright stars lighting the surrounding rocks" src="https://github.com/user-attachments/assets/21550114-dd8a-4ac7-8f36-2be63c36af15" />

*A hot star lights up nearby rocky planets. The planets' glowing cracks are visible even on their darker sides.*

<p>
  <img width="320" align="top" alt="Initial scene, boundary, physics, and simulation algorithm settings" src="https://github.com/user-attachments/assets/3a9cd125-2edc-44aa-a469-f5090f42fb7f" />
  <img width="320" align="top" alt="Simulation presets, rendering settings, and camera controls" src="https://github.com/user-attachments/assets/1ff2eb8b-5da1-45a6-9045-2ef5b19a5fa1" />
</p>

*The control panel showing the scene, physics, simulation, rendering, and camera settings.*

### Before the final submission

I've met all my project goals! I'll do my best to tackle a few stretch goals before the final submission. Rendering is my biggest priority. I'd like to try clustered forward+ and deferred rendering to see how they handle scenes with lots of star lights. I'll also look for ways to speed up gravity and collision detection and try adding a little displacement to the rocky surfaces.
