# Neural-Procedural Terrain in WebGPU

CIS 5660 Fall 2026 Final Project — Xuan Zhu

![Sunset over the snowy range](images/final_sunset.jpg)

A real-time WebGPU world of snowy mountains, grass and a day-night sky, ray-marched in a compute shader. The rocks are **neural SDFs**: procedural rock shapes distilled in PyTorch into small hash-grid networks, then evaluated by my own WGSL kernels inside the ray marcher, optimized and measured with GPU timestamps.

- **Live demo:** https://ronan83.github.io/final-project/ (needs a browser with WebGPU, e.g. Chrome 113+). Turn on **fly-through** for a hands-free tour, or fly with WASD/QE and drag to look.
- **Fly-through video:** [images/final_flythrough.mp4](images/final_flythrough.mp4) (40 s, from day through sunset and night to the next morning, recorded in real time on an RTX 5070 Laptop GPU).

<img src="images/final_flythrough.webp" width="100%" alt="Fly-through from afternoon into sunset">

### Results at a glance
- **Neural rocks:** a 12-level hash grid with a 24→32→32→1 MLP per rock species. The WGSL evaluator matches PyTorch to within 1.3e-6.
- **Quality:** compared with the Milestone 2 MLP, the error near the surface drops from 0.0147 to 0.0027 and the normal error from 39.5° to 25.3°.
- **Speed-ups found by profiling:** exact cell culling 2.19×, a single call site for normals 1.69×, cheaper shadow rays 2.1×. The final scene pass takes 12.8 ms with procedural rocks and 24.4 ms with neural rocks (1280×631, RTX 5070 Laptop GPU).
- **Kernel study on NVIDIA and AMD:** unrolling speeds up the MLP by 1.46× and 2.77×; shared-memory weights make it slower; fp16 storage gains at most 5%.
- **Training:** finite-difference normals instead of double backward made training 13× faster.

### Contents
[Gallery](#gallery) · [Inspiration](#inspiration) · [What is new](#what-is-new-since-milestone-2) · [Quality](#quality) · [Performance](#performance) · [How to run](#how-to-run) · [Repository layout](#repository-layout) · [Post mortem](#post-mortem) · [Design doc and milestones](#course-history)

## Final Submission

### Gallery
One day in the same place: the sun rises, crosses the sky and sets, and the stars come out. Everything is rendered live; nothing is baked.

![Sunrise, noon, sunset and night from the same viewpoint](images/final_day_cycle.jpg)

<table>
  <tr>
    <td width="50%"><img src="images/final_grass.jpg" alt="Grass at golden hour"></td>
    <td width="50%"><img src="images/final_night.jpg" alt="Stars over the snowy range"></td>
  </tr>
  <tr>
    <td align="center">About 160k 3D grass blades sway in the wind at golden hour</td>
    <td align="center">Night: stars of varied size and color, moonlit snow</td>
  </tr>
  <tr>
    <td width="50%"><img src="images/final_noon.jpg" alt="Noon over the valley"></td>
    <td width="50%"><img src="images/final_benchmark_view.jpg" alt="Neural rocks in the benchmark view"></td>
  </tr>
  <tr>
    <td align="center">Noon: snow on the slopes, dark rock where it is too steep</td>
    <td align="center">Neural hash-grid rocks (benchmark view)</td>
  </tr>
</table>

Every shot can be reproduced from the URL, for example the sunset above:
`?view=-160,35,230,1.212,-0.06&time=0.742`. The options are `view=x,y,z,yaw,pitch` (camera), `time=` (fixed time of day in [0, 1)), `scale=` (render scale), `fly=1` (start the fly-through), `grass=0` and `ui=0` (hide the panel).

### Inspiration
The look comes from two places I photographed: the snowy peaks and dark pine forests around Copper Mountain, Colorado, on a road trip in May 2026, and the green hills above the lake at Del Valle Regional Park in the San Francisco Bay Area in spring 2025. Left: my photos. Right: the renderer.

![My photos of Copper Mountain and Del Valle next to rendered views](images/final_inspiration.jpg)

### What is new since Milestone 2
- **Hash-grid neural rocks.** Each rock species is now a multi-resolution hash grid (12 levels, 2^15 entries per level, 2 features each, resolutions 4 to 256 over the training box) followed by a small 24→32→32→1 SiLU MLP, as in Instant-NGP. Grid features are blended with *smoothstep* weights instead of trilinear ones, so the SDF gradient (the shading normal) stays continuous across cell faces. The WGSL evaluator matches PyTorch to within 1.3e-6.
- **Normal-aware training.** The loss adds an L1 term on the SDF gradient near the surface, against the analytic gradient of the procedural teacher. Computing the network gradient by finite differences instead of autograd double backward made training 13× faster (the double backward through the hash-table gather is very slow on the GPU).
- **Kernel variants and an isolated benchmark.** The GUI switches the network evaluator between naive, shared-memory weights, fp16 weights, and unrolled (generated straight-line WGSL) kernels. A "benchmark network kernels" button times each variant on 2^18 points outside the ray marcher, and reports its largest output difference from the naive kernel.
- **Optimization 2: one call site for rock normals.** Shader compilers inline every call, and the normal used to call the rock SDF six times. Writing it as a loop with one call made the procedural scene pass 1.69× faster (31.6 → 18.7 ms, measured on the Milestone 2 world) with pixel-identical output.
- **World look** (sky and terrain inspired by Bruno Simon's *Infinite World*): a mountain terrain (the FBM is raised to the power 2.5, which flattens valleys into plains and sharpens peaks, and the highest peaks are rounded off smoothly instead of clipped) with snow on the mountain slopes, dark rock where they are too steep for snow, and bare brown foothills, a day-night cycle (sky gradient, sunrise and sunset glow, warm low sun, stars of varied size and color, moonlight), exponential height fog, and about 160k instanced 3D grass blades around the camera that sway in the wind. The grass is drawn after the ray marcher with 4× MSAA and hidden behind scene surfaces using a distance buffer the scene pass writes; it costs about 0.25 ms. Its varyings use centroid interpolation: with MSAA, blades thinner than a pixel otherwise extrapolate their attributes and flicker as bright dots.
- **Soft-shadow banding fix.** Shadow rays sample the scene only at their march steps, which showed up as contour-like rings on slopes. Offsetting each pixel's first step with interleaved gradient noise (Jimenez 2014) turns the rings into fine noise that the upscale removes. Terrain hits are also refined onto the surface with a few secant steps, and a camera ray that runs out of steps while grazing a slope now counts as a hit instead of showing the sky (or stars) through the ground.
- **Optimization 3: cheaper shadow rays** (details below): 2.1× faster scene pass for procedural rocks, 1.5× for the hash grid.
- **Fly-through camera** that follows the terrain (a float32-exact CPU port of the terrain height, checked against the GPU to 5e-6), and **GitHub Pages deployment** through GitHub Actions.
- **Tests:** PyTorch teacher vs. WGSL golden data, export round trips for both encodings (pytest); float16 conversion (Vitest); WGSL vs. PyTorch parity for every kernel variant, checked during development with a headless WebGPU harness; in the app, "benchmark network kernels" reports each variant's largest difference from the naive kernel.

### Quality
| Procedural teacher vs. Milestone 2 MLP vs. final hash grid (same close-up) |
|---|
| ![Rock comparison](images/final_rock_compare.jpg) |

| Network | Parameters per species | Mean abs. error | Error near surface | Sign accuracy | Normal error |
|---|---|---|---|---|---|
| Positional encoding + MLP (M2) | 6,785 | 0.0264 | 0.0147 | 98.4% | 39.5° |
| Hash grid + MLP (Final) | 788,321 (MLP: 1,889) | **0.0077** | **0.0027** | **99.7%** | **25.3°** |

Held-out samples, averaged over the 4 species (`python training/evaluate.py public/models/positional public/models/hash_grid`). "Normal error" is the mean angle between the network's and the teacher's SDF gradients near the surface. For scale: keeping only the first 4 of the teacher's 6 noise octaves gives 25.6° (species 0), so the hash grid captures roughly the first 4 octaves of detail.

Almost all hash-grid parameters are table entries (12 levels × 2^15 entries × 2 features = 786,432); the MLP itself has only 1,889 weights. Each evaluation reads 8 entries per level, so its cost is set by memory lookups, not by the parameter count. (The design doc estimated about 10K parameters before the table size was chosen.)

### Performance
RTX 5070 Laptop GPU, Chrome, benchmark view with the final terrain, render scale 0.5 (1280×631), one session. Full log: `perf/benchmarks.md`.

> Timings from different milestones are not directly comparable: the world changed between them (Milestone 2 terrain vs. the final mountains, sky and grass), and so did the window height (1280×673 vs. 1280×631). Each table compares versions measured on the same scene in one session.

| Rock SDF | Scene pass before Optimization 3 | Scene pass, final | Speed-up |
|---|---|---|---|
| Procedural teacher | 26.9 ms | **12.8 ms** | 2.1× |
| Neural MLP (M2) | 65.8 ms | 58.1 ms | 1.13× |
| Neural hash grid | 37.0 ms | **24.4 ms** | 1.52× |

The grass pass adds 0.25 ms and the tone-mapping pass 0.07 ms.

**Optimization 3: cheaper shadow rays.** Turning shadows off showed that shadow rays were about three quarters of the scene pass (procedural rocks: 25.7 → 6.8 ms). Most of them start on the ground and climb slowly, so they take many small steps. Four changes, all keeping the result visually the same:
- Shadow rays take twice as long terrain steps. Camera rays need the conservative terrain step so they never pass through a slope; a shadow ray only needs an approximate occlusion. Near rocks the normal step is kept, so rock penumbras stay smooth.
- A shadow ray stops once it is above the highest possible terrain and rock (58 m): nothing can block the sun there.
- Beyond 40 m along the ray only the terrain is tested, since rocks are a few meters tall and cast short shadows.
- Far from the ground, the terrain distance uses the first 4 of 7 octaves plus an upper bound on the rest. The bound is exact (value noise is in [0, 1] and the height shaping is monotonic), so it never lets a ray pass through the ground; this alone gave about 4%.

The neural rock modes gain less because more of their time is in the network itself, which every rock test near the surface has to evaluate.

Network alone, 2^18 evaluations (speed-up over the naive kernel):

| Kernel | MLP, RTX 5070 | Hash grid, RTX 5070 | MLP, AMD RDNA 3 iGPU | Hash grid, AMD RDNA 3 iGPU |
|---|---|---|---|---|
| naive | 2.84 ms | 1.01 ms | 9.69 ms | 3.39 ms |
| shared weights | — (does not fit) | 0.83× | — | 0.11× |
| fp16 weights (f32 math) | 1.00× | 1.05× | 1.12× | 0.78× |
| unrolled | **1.46×** | 0.96× | **2.77×** | 1.12× |

What the numbers say:
- **Unrolling helps when the MLP dominates.** In the loop version, hidden activations live in arrays indexed at run time, which compilers often keep in slow local memory. Generated straight-line code turns every index into a constant, so values stay in registers: 1.46× on NVIDIA and 2.77× on AMD for the 64-wide MLP. The hash-grid network is dominated instead by its 96 hash-table lookups per evaluation, so unrolling its small MLP changes little.
- **Shared memory makes it slower.** All threads of a workgroup read the same weight at the same time, which the hardware already serves as a cached broadcast. Copying all four species' weights into workgroup memory (about 30 KB) adds a copy and a barrier per workgroup and limits how many workgroups fit on a core, which hurts most on the AMD iGPU.
- **fp16 storage is not worth it here.** Only the storage is fp16: weights (and the hash table) are stored as `f16` and converted to `f32` when read, and all arithmetic stays in `f32`. This halves the bytes per lookup and keeps the error below 7e-4, but the gain is at most 5% on NVIDIA and it is slower on AMD. The `f16` arithmetic planned in Milestone 2 was not implemented.
- **Micro-benchmark gains do not always survive in the renderer.** Inside the full ray marcher the naive kernel stays the fastest for the hash grid (24.4 ms, against 25.4 ms with fp16 and 28.6 ms with shared weights): the larger kernels add register pressure to a shader that is already big. Measuring in context is what decided the final default.
- **Compile time is a real cost.** The unrolled 64-wide MLP takes minutes to compile, so the renderer only offers unrolled kernels for networks up to 4096 weights; the benchmark still measures it.

### How to run
Web app (Node.js 22.12+):
```bash
npm install
# Dev server at http://localhost:5173
npm run dev
# Unit tests (Vitest) and type check
npm test
npm run typecheck
```

Training (Python 3.10+; on RTX 50-series GPUs install the CUDA 12.8 build of PyTorch first, see `training/requirements.txt`):
```bash
pip install -r training/requirements.txt
# Retrain the hash-grid rocks (CUDA recommended)
python training/train.py --steps 5000 --batch-size 32768
# Compare the exported networks with the procedural teacher
python training/evaluate.py public/models/positional public/models/hash_grid
# PyTorch tests: teacher vs. WGSL golden data, export round trips
cd training && python -m pytest -q
```

The WGSL golden data for the teacher test is generated by `tools/sdf-golden.html` (open it through the dev server).

### Repository layout
```text
src/                  app: renderer, grass pass, camera, fly-through, GUI
src/shaders/          WGSL: ray marcher, terrain, rocks, sky, grass, tone mapping
src/shaders/neural/   WGSL neural SDF: hash grid, positional encoding, MLP
src/neural/           model loading, kernel variants, unrolled code generation, fp16
src/bench/            network kernel micro-benchmark
training/             PyTorch teacher, models, training, export and tests
public/models/        exported networks (hash_grid, positional)
tools/                WebGPU golden-data generator
perf/benchmarks.md    full performance log
```

### Post mortem
**Overall.** The main goal worked: procedural rocks are distilled into neural SDFs that are trained in PyTorch, evaluated by my own WGSL kernels inside a real-time ray marcher, tested against the teacher, and measured with GPU timestamps. The hash grid recovered most of the surface detail that the Milestone 2 network lost.

**What changed from the plan.**
- My first proposal was a different project (a multi-scale "cosmic journey" from planet to black hole, idea 3 in the short list). I switched early and rewrote the design doc for this one, because it fits the GPU and ML-inference work I want to do.
- I built the simpler positional-encoding MLP first (the fallback in my risk plan) to get the whole pipeline working and tested, and added the hash grid in the final week.
- Most of the optimizations I planned (shared memory, fp16) did not speed things up on my GPUs. I kept them as switchable variants and report the measurements honestly instead of dropping them. The biggest wins came from changes I did not plan, each found by profiling: exact cell culling (2.2×), a single call site for normals (1.7× for procedural rocks), cheaper shadow rays (2.1×), and unrolling (up to 2.8× for the MLP alone).
- The planned multi-pass vs. fused comparison was dropped. The network is evaluated inside the sphere-tracing loop at every step, so the evaluator is fused by construction (encoding and MLP in one function, no intermediate buffers). A multi-pass baseline would need a different, wavefront-style tracer, so I spent the time on the kernel variants instead.
- In the last days I reworked the look of the world (mountains, day-night sky, 3D grass) after comparing it with Bruno Simon's *Infinite World*.

**What I learned.**
- Distance error is the wrong quality metric for rendering; normal error is what you see.
- Profile before optimizing: I spent effort on the network kernel, but the shadow rays turned out to be three quarters of the frame.
- How a GPU kernel performs depends on where its data lives (registers, local memory, caches) more than on how many bytes it reads, and this differs between vendors.
- A neural field is not automatically cheaper. My procedural teacher is only 6 octaves of value noise, so after optimization it is still about twice as fast as the network in the full renderer. Neural SDFs pay off when the original shape is expensive or has no procedural form (for example scanned meshes), which is the natural next step.

**If I had more time:** level of detail (switch to the procedural bound or a smaller network far away), batching network queries across a workgroup to use subgroup or cooperative-matrix operations once WebGPU exposes them, and neural assets distilled from meshes instead of procedural shapes.

## Course history

The design doc and milestone reports, kept as submitted (click a title to collapse it).

<details open>
<summary><b>Design Doc</b></summary>

### Introduction
Procedural terrain built from noise and signed distance functions (SDFs) can produce infinite, detailed worlds, but rich detail is expensive: every ray-marching step must evaluate many octaves of noise. Neural fields (e.g. Instant-NGP) take the opposite approach and store detail in a small neural network that can be queried quickly on the GPU.

This project combines the two. An infinite FBM terrain is generated procedurally, and procedurally placed rocks are represented as **neural SDFs**: their expensive multi-octave procedural shapes are distilled into tiny neural networks that are evaluated by **custom, hand-optimized WebGPU compute kernels**. The project sits at the meeting point of procedural graphics and GPU/ML systems, which is the area I want to grow in.

### Goal
- A real-time WebGPU fly-through of an **infinite procedural terrain** (FBM height-field SDF) populated with **procedurally placed neural-SDF rocks**.
- **Neural distillation:** train small networks (multi-resolution hash-grid encoding + tiny MLP) to reproduce expensive procedural rock SDFs.
- **Custom GPU kernels:** implement neural SDF evaluation from scratch in WGSL, then optimize it (kernel fusion, shared memory, fp16, early ray termination).
- **Measured results:** per-pass GPU timings and speed-ups for each optimization, plus quality comparisons against the original procedural SDF.
- An artist-facing **parameter panel** (terrain shape, rock density and variety, seed, quality vs. speed).

**Concept frame** (procedural GLSL prototype; the timing panel is an illustrative mock-up, not measured):

![Concept frame](images/concept_neural_sdf.png)

### Inspiration / Reference
- T. Müller, A. Evans, C. Schied, A. Keller, *[Instant Neural Graphics Primitives with a Multiresolution Hash Encoding](https://nvlabs.github.io/instant-ngp/)*, SIGGRAPH 2022.
- T. Müller, [*tiny-cuda-nn*](https://github.com/NVlabs/tiny-cuda-nn) (fully fused MLP kernels).
- T. Takikawa et al., *Neural Geometric Level of Detail: Real-time Rendering with Implicit 3D Shapes*, CVPR 2021.
- J. J. Park et al., *DeepSDF: Learning Continuous Signed Distance Functions for Shape Representation*, CVPR 2019.
- J. C. Hart, *Sphere Tracing: A Geometric Method for the Antialiased Ray Tracing of Implicit Surfaces*, The Visual Computer, 1996.
- I. Quilez, [articles on FBM, terrain ray marching and SDFs](https://iquilezles.org/articles/).
- B. Mildenhall et al., *NeRF: Representing Scenes as Neural Radiance Fields for View Synthesis*, ECCV 2020 (positional encoding).
- M. Tancik et al., *Fourier Features Let Networks Learn High Frequency Functions in Low Dimensional Domains*, NeurIPS 2020.
- N. Rahaman et al., *On the Spectral Bias of Neural Networks*, ICML 2019 (why small MLPs lose fine detail).
- Z. Li et al., *Neuralangelo: High-Fidelity Neural Surface Reconstruction*, CVPR 2023 (finite-difference gradients with hash grids).
- J. Jimenez, *Next Generation Post Processing in Call of Duty: Advanced Warfare*, SIGGRAPH 2014 course (interleaved gradient noise).
- B. Simon, [*Infinite World*](https://github.com/brunosimon/infinite-world) (WebGL project; reference for the sky and terrain look).

### Specification

**1. Procedural world**
- Infinite height-field terrain from FBM / ridged noise, ray-marched as an SDF.
- Slope- and height-based procedural materials (grass, rock, snow), sun light, soft shadows, aerial fog.
- Procedural rock placement by cell hashing (jittered grid): position, scale, rotation and rock type per cell.

**2. Neural SDF rocks**
- Several rock "species" defined by expensive procedural SDFs (displaced spheres with high-octave 3D noise).
- Each species is distilled offline (PyTorch) into a neural SDF: multi-resolution hash-grid encoding + 2-layer MLP (~10K parameters).
- Weights and hash tables are exported to GPU buffers and evaluated in WGSL during sphere tracing.

**3. GPU kernels and optimization**
- Baseline: separate passes for hash encoding and each MLP layer.
- Optimizations, each measured with WebGPU timestamp queries:
  - **Kernel fusion:** hash encoding + MLP in one kernel, with no intermediate buffers.
  - **Shared memory:** MLP weights loaded once per workgroup.
  - **fp16** weights and activations (where supported).
  - **Bounding-volume culling and early ray termination:** the network is only queried near rocks.
- Quality check: neural vs. procedural SDF error and image differences.

**4. Presentation**
- Live web demo with free camera, parameter panel and a kernel switch (naive / fused / fp16) showing timings.
- Fly-through video and a performance report (charts of speed-ups per optimization).

**Stretch goals:** neural level of detail (smaller networks at a distance), procedural caves carved with SDF operations, more rock and plant species.

### Planning

**Short list (ideas considered)**
1. **Neural-procedural terrain (chosen).** Procedural FBM/SDF world plus neural SDF assets evaluated by custom fused GPU kernels.
2. **Neural cellular automata texture synthesis.** Self-organizing procedural textures with WebGPU inference kernels; simpler, but 2D only.
3. **Multi-scale procedural universe** (planet → galaxy → black hole). Strong visuals but rendering-focused, with no neural component.

**Decision:** #1. It uses core course techniques (noise, FBM, SDFs, ray marching, procedural placement) and adds a neural/GPU-systems component that matches my interests. #2 remains the fallback if neural training proves too slow.

**1. Features, by priority (≈ 1.5 assignments of work)**
- **Must have:** procedural FBM terrain sphere tracing; procedural rock placement; one distilled neural SDF rock species with a naive WGSL evaluator; parameter GUI.
- **Should have:** fused kernel, shared-memory weights, fp16; several rock species; timing panel and performance report.
- **Nice to have:** neural LOD, caves, more species, offline high-quality video mode.

**2. Presentation / final product:** live demo (GitHub Pages), a fly-through video, and a performance report with before/after timings.

**3. Visual assets:** none imported. Terrain, materials and rock shapes are procedural; the neural rocks are trained from my own procedural SDFs, so no external meshes or textures are needed.

**4. Weekly targets:** see **Timeline** below.

**5. Resources:** see **Inspiration / Reference** above and **Techniques** below.

### Techniques
- **Sphere tracing** (Hart 1996): step along each ray by the SDF value until the surface is reached.
- **FBM terrain:** height field $h(x,z)=\sum_{i} a^{i}\,\mathrm{noise}(f^{i}\,(x,z))$ with rotated octaves and ridged variants; terrain SDF approximated as $d=\lambda\,(y-h(x,z))$ with $\lambda<1$ for safe stepping.
- **Scene SDF:** $d(\mathbf{p})=\min\big(d_{\text{terrain}}(\mathbf{p}),\, d_{\text{rock}}(\mathbf{p})\big)$, with rocks found by cell hashing around $\mathbf{p}$.
- **Neural SDF:** multi-resolution hash encoding (Müller et al. 2022). At level $l$ a point is mapped to grid vertices whose features are looked up by spatial hash $\big(\bigoplus_{k} x_k \pi_k\big) \bmod T$, trilinearly interpolated, concatenated over levels and fed to an MLP: $\hat{d}(\mathbf{p}) = \mathrm{MLP}(\mathrm{enc}(\mathbf{p}))$.
- **Distillation loss:** sample points near the procedural rock surface and minimize the mean absolute error
  $`\mathcal{L} = \mathrm{mean}_{\mathbf{p}} \lvert \hat{d}(\mathbf{p}) - d_{\text{proc}}(\mathbf{p}) \rvert`$.
- **GPU optimization:** fused kernels (Müller, *tiny-cuda-nn*), workgroup shared memory for weights, fp16, timestamp-query profiling.
- **Training:** PyTorch (Colab GPU); weights exported as binary buffers for WebGPU.

### Design

```mermaid
flowchart LR
    subgraph Offline [Offline, PyTorch]
      PS[Procedural rock SDFs] --> TR[Distillation training]
      TR --> W[Hash tables + MLP weights]
    end
    subgraph Runtime [Runtime, WebGPU]
      UI[Parameter GUI + camera] --> ST[Sphere-tracing compute pass]
      W --> NK[Neural SDF kernel<br/>naive / fused / fp16]
      PT[FBM terrain SDF] --> ST
      PL[Procedural placement<br/>cell hashing] --> ST
      NK --> ST
      ST --> SH[Shading, shadows, fog]
      SH --> OUT[Screen + timing panel]
    end
```

Stack: TypeScript + WebGPU + WGSL (Vite, lil-gui) for runtime; Python + PyTorch for training. Live demo hosted on GitHub Pages.

### Timeline
Solo project; all tasks by Xuan Zhu.

| Week | Dates | Milestone | Tasks |
|---|---|---|---|
| 1 | 11/8 – 11/11 | **Milestone 1** | WebGPU framework; FBM terrain sphere tracing; procedural rock placement (procedural SDF rocks); first neural SDF trained and evaluated by a naive WGSL kernel. |
| 2 | 11/12 – 11/17 | | Neural rocks integrated into the terrain; multiple species; timestamp-query profiling; fused hash-encoding + MLP kernel. |
| 3 | 11/18 – 11/23 | **Milestone 2** (feature complete) | Shared-memory weights, fp16, culling and early termination; kernel switch and timing panel; quality comparison. |
| 4 | 11/24 – 11/30 | **Final** | Visual polish (materials, lighting, fog), performance report, fly-through video, final README. Stretch goals if time allows. |

**Risk plan:** procedural rocks keep the scene complete even before the neural path works. If training or the WGSL hash encoding blocks progress by 11/15, I will fall back to a plain MLP SDF (no hash grid) and keep the optimization study on that kernel.

</details>

<details open>
<summary><b>Milestone 1</b></summary>

### Progress
The core of the engine is in place:
- **WebGPU framework:** a compute pass ray-marches into an `rgba16float` HDR texture; a blit pass upscales it with bilinear filtering and applies ACES tone mapping and gamma. The render resolution is adjustable (render scale).
- **Camera and tools:** free-fly camera (WASD/QE + mouse), a lil-gui panel, an FPS / frame-time overlay, and a fixed **benchmark view** so timings are comparable across versions.
- **Procedural terrain:** infinite FBM height field (7 rotated octaves of value noise), sphere-traced with a conservative step, plus slope/height-based materials (grass, rock, snow), soft shadows, sun and distance fog.
- **Procedural rocks (the "teacher" shapes):** one candidate rock per 14 m grid cell, chosen by hashing (existence, size, offset, flattening). Each rock SDF is a sphere displaced by **6-octave 3D FBM**, with a bounding-sphere early-out. The scene SDF combines terrain and rocks; rocks cast and receive shadows.

| Terrain only | Terrain + procedural rocks |
|---|---|
| ![Terrain](images/m1_terrain.jpg) | ![Rocks](images/m1_rocks.jpg) |

### Performance baseline
RTX 5070 Laptop GPU, Chrome (WebGPU), benchmark view (also logged in `perf/benchmarks.md`):

| Render scale | Resolution | FPS | Frame time |
|---|---|---|---|
| 0.5 | 1280×673 | 27.5 | 36.4 ms |
| 1.0 | 2560×1347 | 8.0 | 124.2 ms |

The procedural rocks are expensive: every ray step searches 3×3 cells, re-evaluates the terrain height for each candidate rock, and near a rock evaluates 6 octaves of 3D noise. This is exactly the cost the neural SDF is meant to replace.

### Difference from the plan
- Done as planned: framework, camera, FBM terrain, procedural rock placement, baseline timings.
- **Not done yet:** the first distilled neural SDF and its naive WGSL evaluator. This moves to the start of Milestone 2.

### Complications
- The height-field terrain is not an exact SDF, so the march step is scaled down (more steps per ray).
- High-DPI displays multiply the pixel count; I added a render-resolution scale.
- My first FPS counter clamped the frame time and hid the real cost; it now reports the true frame time.

### Plan for Milestone 2
- Distill one rock species into a neural SDF (start with a plain MLP + positional encoding, then multi-resolution hash grid) and evaluate it in WGSL.
- Add WebGPU timestamp queries for per-pass GPU timing.
- Cheap fair-comparison fixes for the baseline (2×2 cell search, cached rock parameters), then kernel fusion, shared-memory weights and fp16.
- Scope and deliverables are otherwise unchanged.

</details>

<details open>
<summary><b>Milestone 2</b></summary>

### Progress
- **Neural SDF rocks, end to end.** Each of the 4 procedural rock species is distilled into its own small network: positional encoding (6 frequencies, 39 inputs) followed by a 39→64→64→1 MLP (6,785 parameters per species). Training is in PyTorch (`training/`), and the weights are exported as a little-endian float32 blob plus a JSON manifest (`public/models/`).
- **Teacher parity is tested.** The PyTorch teacher is a line-by-line port of the WGSL rock SDF. A golden-data test, generated by running the WGSL on the GPU (`tools/sdf-golden.html`), keeps the two in sync (max difference 1.8e-7). A round-trip test checks that the exported weights reproduce PyTorch inference.
- **WGSL inference kernel.** `src/shaders/neural.wgsl` evaluates the network inside the sphere tracer. Array sizes and loop bounds are generated from the model manifest, and the manifest is validated on load. The scene shader is compiled into two pipeline specializations with a WGSL `override` constant, so the GUI can switch **procedural ↔ neural** rocks with no runtime branch cost.
- **GPU profiling.** WebGPU timestamp queries measure every pass. The overlay now shows per-pass GPU milliseconds. Readback is asynchronous and never stalls the frame, and the feature is optional (the app still runs without `timestamp-query`).
- **Optimization 1: exact cell culling.** Profiling showed that the cost was not the rock shape but the rock *search*: every march step looked up the terrain height for all 9 neighboring cells. Now each cell is rejected first by an existence check and then by a cylinder bound against the nearest surface found so far. The second hash, the yaw trigonometry and the terrain lookup are only paid for cells that survive. The bound is provably never larger than the value the rock SDF would return, so procedural rendering is **pixel-identical**.

| Benchmark view: procedural vs. neural rocks |
|---|
| ![Benchmark view](images/m2_benchmark_view.jpg) |

### Performance
RTX 5070 Laptop GPU, Chrome (WebGPU), benchmark view, render scale 0.5 (1280×673). GPU time is measured with timestamp queries and averaged over 30 frames. The full log is in `perf/benchmarks.md`.

| Version | Procedural rocks: scene pass | Neural rocks: scene pass |
|---|---|---|
| Baseline | 58.65 ms (17.0 FPS) | 64.77 ms (15.4 FPS) |
| + exact cell culling | **26.79 ms (36.9 FPS)** | **30.75 ms (32.3 FPS)** |
| Speed-up | 2.19× | 2.11× |

The neural rocks cost only about 10–15% more per frame than the procedural ones. Most samples along a ray are far from any rock, so the frame is dominated by the terrain and the rock search, not by the rock SDF itself.

### Finding: activation choice and surface detail
| Procedural teacher vs. ReLU network vs. SiLU network (same view) |
|---|
| ![Rock comparison](images/m2_rock_compare.jpg) |

| Network | Mean abs. error | Error near surface | Sign accuracy |
|---|---|---|---|
| ReLU | 0.015 | 0.011 | 98.8% |
| SiLU | 0.026 | 0.015 | 98.4% |

(Averages over the 4 species, held-out samples in local rock space.)

- A **ReLU** network is piecewise linear, so its SDF is made of flat pieces. Normals come from the SDF gradient, so the rock renders as **faceted** even though its distance error is the lowest.
- **SiLU** gives a smooth SDF and smooth shading, but both networks lose the high-frequency bumps of the teacher. This is the spectral bias of small MLPs: the fine noise octaves have small amplitude but contribute as much to the *normals* as the large ones.
- Takeaway: distance error alone is the wrong quality metric for rendering. The Final will add a **multi-resolution hash-grid encoding** (the original plan) and a normal-aware loss.

### Difference from the plan
- As planned: neural SDF rocks rendered by a custom WGSL kernel, several species, timestamp profiling, a first measured optimization, quality comparison.
- **Changed:** I started with a positional-encoding MLP instead of the hash grid (the fallback in the risk plan), to get the full pipeline working and tested first.
- **Moved to the Final:** hash-grid encoding, shared-memory and fp16 weights, and the kernel-variant switch in the GUI.

### Complications
- **Faceted rocks** from ReLU networks (see above); fixed with SiLU.
- **GPU `sin`/`cos` precision:** large arguments in the positional encoding lost precision on the software GPU (SwiftShader) I use for automated tests. Arguments are now range-reduced per frequency, which keeps the WGSL network within 1e-3 of PyTorch.
- **Hidden cost in the baseline:** without per-pass GPU timing, it was not visible that the rock search, not the rock shape, dominated the frame.
- A WebGPU "device lost" during testing turned out to be the NVIDIA driver being unavailable. Rebooting fixed it, and the app already reports device loss on screen.

### Plan for the Final
- **Hash-grid encoding** in WGSL plus a normal-aware loss, to recover surface detail.
- **Isolate the neural kernel** in a micro-benchmark pass, then optimize it: weights in workgroup shared memory, fp16 weights and math (`shader-f16`), and a fused encoding + MLP kernel. Each step will be measured.
- GUI kernel switch (naive / optimized / fp16), visual polish, fly-through video, GitHub Pages demo and a final performance report.

</details>
