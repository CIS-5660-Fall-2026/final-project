# TyphoonMaster: Procedural Typhoon in WebGPU

A real-time, procedurally generated typhoon seen from above, the way a weather satellite sees it, rendered in the browser with WebGPU. A control panel controls both the storm's structure and how it looks. Live demo link [here](https://typhoon.tonyxtian.com).

<p align="center"><img src="media/final.gif" width="420" alt="Final result: the default typhoon in the tilted 3D relief view"></p>
<p align="center"><sub>Final result: the default storm, captured from the running page. About 7 storm hours in 6 seconds.</sub></p>

<p align="center"><img src="media/typhoon.gif" width="420" alt="Reference: 3D-shaded infrared satellite loop of a typhoon"></p>
<p align="center"><sub>Visual target: a 3D-shaded Himawari infrared loop by YanEric (<a href="https://www.bilibili.com/video/BV1934K6VEfo/">bilibili BV1934K6VEfo</a>).</sub></p>

Run it with `npm install` and then `npm run dev`. It needs a browser with WebGPU, such as a recent Chrome or Edge.

Scroll to zoom, left-drag to turn and tilt the 3D view, and right-drag to pan. The panel opens on Presets and a short Demo folder; every other setting is under Advanced. Any setting can also go in the URL, for example `?preset=sheared-storm&viewHalfKm=300`.

---

## Final Results

The storm is a single cloud-top height field, drawn as lit 3D relief. The wind comes from formulas: a Holland vortex, outflow that turns the other way far from the center, shear, curl-noise turbulence and a slow swing in the spin. A coarse 512² cloud field is moved by that wind on a fixed 60 s tick. Cloud is added at the eyewall, along spiral rainbands and under overshooting tops. Fine detail is added on top and carried along by the same flow. Everything runs in real time, at about 110–120 fps at 2048² on M5 Max.

### Eye

The eye is a sloped bowl instead of a vertical cut-out. Its edge is a rounded polygon with a small vortex at each corner. The outline is ragged and now and then stretches into a slight ellipse.

<p align="center"><img src="media/final_eye.jpg" width="560" alt="Close-up of the eye in the tilted 3D view"></p>

### Cloud texture and convection

The inner core is smoother and the outer canopy rougher, as in the reference. Fresh cirrus spreading from the eyewall is drawn smooth and turns rough and streaked as it ages. Where convection is active, along the rainbands and under overshooting tops, the cloud is drawn as lumpy cauliflower cells. Overshooting tops rise through the canopy as loose clusters of lumps and then collapse.

### Background clouds

The ocean around the storm is covered with fields of low cumulus cells and thin cirrus. They are drawn per pixel, so they reach the horizon at any zoom. Near the storm the outflow carries them along, and its pull fades with distance. In the 3D view the low clouds have height.

<p align="center"><img src="media/final_background_3d.jpg" width="560" alt="Tilted view across the background clouds toward the storm"></p>

| Background clouds 0 | 0.7 (default) | 1 |
|:---:|:---:|:---:|
| <img src="media/param_background_0.jpg" width="260"> | <img src="media/param_background_07.jpg" width="260"> | <img src="media/param_background_1.jpg" width="260"> |

### Storm size

Storm size scales the layout of the storm (Rmax, rainbands, the cloud shield) but keeps the eye and the cloud texture at their real size.

| Storm size 0.6 | 1.0 | 1.5 (default) |
|:---:|:---:|:---:|
| <img src="media/param_size_06.jpg" width="260"> | <img src="media/param_size_10.jpg" width="260"> | <img src="media/param_size_15.jpg" width="260"> |

### Debug views

Three debug views show what drives the clouds. Each one explains how to read it in the top-left corner.

| Wind field | Convective activity | Fresh cirrus |
|:---:|:---:|:---:|
| <img src="media/debug_wind.jpg" width="260"> | <img src="media/debug_convection.jpg" width="260"> | <img src="media/debug_cirrus.jpg" width="260"> |

### Presets

The Presets folder has built-in storms and lets you save, load and delete your own; saved presets stay in the browser. Each built-in preset pushes one feature further. Click a name to open it in the live demo.

| [Super typhoon](https://typhoon.tonyxtian.com/?preset=super-typhoon) | [Annular hurricane](https://typhoon.tonyxtian.com/?preset=annular-hurricane) | [Sheared storm](https://typhoon.tonyxtian.com/?preset=sheared-storm) | [Tropical storm](https://typhoon.tonyxtian.com/?preset=tropical-storm) |
|:---:|:---:|:---:|:---:|
| <img src="media/preset_super_typhoon.jpg" width="200"> | <img src="media/preset_annular_hurricane.jpg" width="200"> | <img src="media/preset_sheared_storm.jpg" width="200"> | <img src="media/preset_tropical_storm.jpg" width="200"> |
| Intense and compact, small hexagonal eye | Wide eye in a smooth ring, almost no rainbands | Canopy blown downshear, center near its edge | Young storm: no eye, lopsided canopy |
| [**Southern cyclone**](https://typhoon.tonyxtian.com/?preset=southern-cyclone) | [**Convective outbreak**](https://typhoon.tonyxtian.com/?preset=convective-outbreak&viewHalfKm=300&tiltDeg=40) | [**Polygonal eye**](https://typhoon.tonyxtian.com/?preset=polygonal-eye&viewHalfKm=90&tiltDeg=35) | [**Strong outflow**](https://typhoon.tonyxtian.com/?preset=strong-outflow&viewHalfKm=800) |
| <img src="media/preset_southern_cyclone.jpg" width="200"> | <img src="media/preset_convective_outbreak.jpg" width="200"> | <img src="media/preset_polygonal_eye.jpg" width="200"> | <img src="media/preset_strong_outflow.jpg" width="200"> |
| Southern hemisphere: turns clockwise | Many overshooting tops | Pentagonal eye with a vortex at each corner | Outflow carries the clouds around it |

A ninth preset, [Pulsing winds](https://typhoon.tonyxtian.com/?preset=pulsing-winds), makes the spin speed up and slow down by up to half every few hours; the corner shows it as "spin ×".

---

## Technical Details

TypeScript, Vite, WebGPU/WGSL and lil-gui, with no other libraries. Each frame runs two compute passes and one render pass:

1. **Settings and bursts (CPU).** Every panel setting is packed into one uniform buffer. Overshooting tops are a short event list of up to 64 entries on the CPU. They move with the same wind formulas as the shaders and are uploaded as a storage buffer.
2. **Cloud simulation (compute).** A 512² texture holds the deck height, convective activity, cirrus freshness and overshoot. It is moved by the wind with semi-Lagrangian advection on a fixed 60 s storm-time tick, independent of the frame rate. Cloud is added at the eyewall, along logarithmic-spiral rainbands and under bursts, and removed by decay and eye clearing. After a restart, 60 storm hours run quickly so the storm starts out fully formed.
3. **Compose (compute).** The coarse field is upsampled to the display height field (up to 2048²). Detail is added on top: streaks and terraces, convective cells, cirrus bands and burst domes, all carried by two-phase flow maps. The eye shape is cut in here as well.
4. **Render.** The top-down view is a full-screen pass. The 3D view is a grid mesh displaced by the height field, plus a projected grid for the sea and background clouds out to the horizon. Brightness comes from height, with a low-sun light and a 24-step shadow ray march. The background clouds are drawn per pixel from noise.

The wind is never stored. Every pass evaluates it from formulas:
- a Holland vortex whose Rmax and B follow the pressure drop and latitude (Huang et al.);
- outflow that conserves angular momentum, so it turns the other way far from the center;
- shear;
- curl-noise turbulence;
- the spin variation, a sum of sines with an exact time integral so the flow maps stay consistent.

| File | What it does |
|---|---|
| [src/main.ts](src/main.ts) | WebGPU setup, pipelines, the frame loop, the panel, mouse controls and the HUD |
| [src/params.ts](src/params.ts) | Settings and defaults, built-in presets, uniform packing, CPU copies of the wind formulas |
| [src/presets.ts](src/presets.ts) | Saved presets in localStorage and `?preset=` lookup |
| [src/bursts.ts](src/bursts.ts) | The overshooting-top event list |
| [src/viewHelp.ts](src/viewHelp.ts) | The legends of the debug views |
| [src/shaders/common.wgsl](src/shaders/common.wgsl) | Shared by all shaders: uniforms, noise, the wind field, the eye shape |
| [src/shaders/advect.cs.wgsl](src/shaders/advect.cs.wgsl) | One tick of the cloud simulation |
| [src/shaders/heightfield.cs.wgsl](src/shaders/heightfield.cs.wgsl) | Composes the detailed height field |
| [src/shaders/render.wgsl](src/shaders/render.wgsl) | Top-down and 3D views, background clouds, lighting and shadows |

---

## Critique Feedback

Feedback from the in-class critique of Milestone 2, and how the final version addresses it:

- **Eye.** The eye looks like a cylindrical cut-out. Consider damping its edge.
  - **Fix:** a sloped bowl with a rounded lip instead of a cylindrical cut-out.
- **Background.** The background is plain solid blue. Consider blending the typhoon with ordinary moving clouds around it.
  - **Fix:** moving low clouds and cirrus around the storm instead of plain blue.
- **Uneven texture.** Every part of the storm is equally noisy. The reference has both smooth and noisy parts: the inner ring is smoother and the outer ring noisier.
  - **Fix:** a smoother inner core and a rougher outer canopy.
- **Convective bursts.** The bursts read as circular ripples. In the reference they are much subtler, with no circular ripples.
  - **Fix:** loose clusters of lumps that blend into the deck; the ripple rings are off by default.
- **Rotation.** The storm turns at a constant angular speed. Some variation over time would help.
  - **Fix:** the spin strengthens and weakens over hours (Spin variation).
- **Controls.** The control panel is too complicated. Consider collapsing some folders by default and adding a separate panel with the controls that matter for a demo.
  - **Fix:** a short Demo folder and a Presets folder, with every other folder collapsed under Advanced; zoom, turn and pan are on the mouse.

---

## Post Mortem

I think overall the project went well in terms of what I was able to deliver as the end result. My original goal has always been to recreate a real typhoon for as close as possible while keeping the simulation in real time on most modern hardware. With that in mind, I did pivot from the design doc on some features that reads to me as non-realistic as I implement. For example the gravity-ring in my implementation turned out to read like circular ripples as can be seen in the Milestone 2 gif below, so I have cut that out in the final version. Other things left out are mostly post-processing effects like color tables and more refined quality/performance tiers, which would be nice to have if I had more time. As for the typhoon itself, there is still a noticable difference in the storm eye from the real one. I've tried to resemble the real typhoon eye's deformation by adding turbulence to it's shape like ragged outlines and stretching occationally into ellipses, but I was never able to get that grasp of a real typhoon eye's vibrant ever-so-often formation-collapsing dynamics right. This has been the hardest challenge throughout my implementation and I would be intrigued if there is a good way to better simulate the eye.

---

## References

The full list of references is in the design doc below: [Inspiration/reference](#inspirationreference).

---

## Milestone 2

<p align="center"><img src="media/milestone2.gif" width="420" alt="Milestone 2 result: the procedural typhoon in the tilted 3D relief view"></p>
<p align="center"><sub>Milestone 2 result, captured from the running page in the tilted 3D view: about 7 storm hours in 6 seconds.</sub></p>

Feature complete, still in real time (120 fps at 2048² on M5 Max). Every feature of the reference is present except the clockwise curl of the outer edge:

- **Overshooting tops.** Short bursts of deep convection in the eyewall and rainbands punch through the cirrus, then collapse and send out rings of gravity waves.
- **Cloud-top texture.** Lumpy convective cells where convection is active, and cirrus ripples across the wind over the outer canopy.
- **Shear and turbulence.** Vertical shear pushes the canopy downshear and gathers convection on the downshear-left side; curl noise breaks up the circular flow.
- **3D relief view.** The height field displaces a grid mesh seen by a tilted perspective camera, now the default view.
- **Polygonal eye and panel.** A rounded polygonal eye with small vortices at its corners over a warm-grey floor; a "Super typhoon" preset and Convection and Inner core folders.

---

## Milestone 1

<p align="center"><img src="media/milestone1.gif" width="420" alt="Milestone 1 result: the procedural typhoon running in the browser"></p>
<p align="center"><sub>Milestone 1 result, captured from the running page: about 7 storm hours in 6 seconds.</sub></p>

The whole pipeline runs end to end in real time (120 fps at 2048² on M5 Max):

- **Wind field.** Holland wind profile with outflow that turns anticyclonic far from the center, plus radial outflow at cloud-top level. A debug view shows speed as color and direction as arrows.
- **Coarse cloud simulation.** A 512² cloud-top height field, moved by the wind with semi-Lagrangian advection on a fixed 60 s tick. Cloud is added at the eyewall and along logarithmic-spiral rainbands, and removed by eye clearing and gradual decay.
- **Fine detail.** Streaked, terraced noise in log-polar coordinates, carried by a two-phase flow map whose reset period shortens where the shear is strong.
- **Rendering.** Infrared brightness from height, low-sun relief lighting with shadows, over a blue ocean.
- **Control panel.** Storm, structure, detail, lighting/view, and simulation folders.

---

## Design Doc

### Introduction

Satellite loops of a mature typhoon are among the most striking images in nature: a clear eye, a smooth spinning cloud mass, spiral rainbands, and storm tops boiling up through the cirrus. Most of that structure comes from a few rules:

- a characteristic wind profile;
- outflow that spreads at the top of the storm;
- spiral rainbands;
- bursts of deep convection.

That makes a typhoon a good subject for procedural generation. The reference animation adds a second motivation. It shows that infrared satellite data, rendered as lit 3D relief, already looks like a landscape of clouds. This project aims to generate that look from scratch in real time, with no real weather data.

### Goal

Build a web page that:

- renders an animated, satellite-style typhoon that is recognizably like the reference, entirely procedurally;
- exposes the storm's physical parameters (intensity, eye size, rainbands, outflow, shear) and its look (lighting, relief, color tables) in a control panel;
- runs in real time on a laptop GPU. WebGPU compute shaders handle the simulation, but the per-frame compute stays light. There are no volumetric clouds and no 3D fluid grids.

### Inspiration/reference

**Visual references**

| Reference | Credit |
|---|---|
| <img src="media/ref_eye_closeup.png" width="300" alt="Close-up of the eye in the reference"> | Close-up of the reference GIF's eye: sloped eyewall, short arcs sheared along the flow, ripples in the cirrus |
| <img src="media/ref_cyclogenesis.jpg" width="300" alt="Cyclogenesis teaser figure"> | Amador Herrera et al., [*Cyclogenesis: Simulating Hurricanes and Tornadoes*](https://storage.googleapis.com/pirk.io/papers/Amador-Herrera.etal-2024-Cyclogenesis.pdf), SIGGRAPH 2024, Fig. 1 (CC BY 4.0). The closest graphics work, a full 3D physical simulation. |

Real Himawari infrared loops for comparison: [RAMMB SLIDER](https://slider.cira.colostate.edu/).

**Typhoon structure and wind**
- Huang et al. 2021, [*Typhoon wind hazard estimation by full-track simulation*](https://doi.org/10.1016/j.jweia.2021.104792): Holland pressure/wind profile and empirical fits for eye radius and profile shape.
- Holland 1980, [*An analytic model of the wind and pressure profiles in hurricanes*](https://doi.org/10.1175/1520-0493%281980%29108%3C1212:AAMOTW%3E2.0.CO;2).
- Willoughby, Darling & Rahn 2006, [*Parametric representation of the primary hurricane vortex, Part II*](https://faculty.fiu.edu/~willough/PUBS/HEWetal_PROFILES_06.pdf): alternative wind profile.
- Houze 2010, [*Clouds in Tropical Cyclones*](https://www.atmos.washington.edu/MG/PDFs/MWR10_Houze_CloudsTropCyc.pdf): eye, eyewall, rainband types, outflow, shear asymmetry.
- Dvorak 1984, [*Tropical cyclone intensity analysis using satellite data*](https://repository.library.noaa.gov/view/noaa/19322): how forecasters read cloud patterns in satellite images.
- Kossin & Schubert 2001, [*Mesovortices, polygonal flow patterns…*](https://ams.confex.com/ams/pdfpapers/21059.pdf): small vortices in the eye and polygon-shaped eyewalls.
- Algodon et al. 2025, [*3D reconstruction of typhoon Trami eye and eyewall clouds*](https://www.nature.com/articles/s41598-025-07510-8): linear mapping from infrared brightness temperature to cloud-top height.
- Nyassor et al. 2022, [*Concentric gravity waves from a moving MCS*](https://acp.copernicus.org/articles/22/15153/2022/): wavelength and speed of the ring waves from storm tops.

**Graphics techniques**
- Bridson et al. 2007, [*Curl-noise for procedural fluid flow*](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf).
- Vlachos 2010, [*Water Flow in Portal 2*](https://www.advances.realtimerendering.com/s2010/Vlachos-Waterflow%28SIGGRAPH%202010%20Advanced%20RealTime%20Rendering%20Course%29.pdf): two-phase flow maps.
- Neyret 2003, [*Advected Textures*](https://diglib.eg.org/items/c4bf80cc-23f0-4107-958d-e03c0b9c8ac4/full).
- Harris 2004, [*Fast Fluid Dynamics Simulation on the GPU*](https://developer.nvidia.com/gpugems/GPUGems/gpugems_ch38.html) (GPU Gems ch. 38), and Harris et al. 2003, [*Simulation of Cloud Dynamics on Graphics Hardware*](https://diglib.eg.org/handle/10.2312/EGGH.EGGH03.092-101), which spreads simulation cost over several frames.
- Vimont et al. 2020, [*Interactive Meso-scale Simulation of Skyscapes*](https://people.cs.uct.ac.za/~Jgain/wp-content/papercite-data/pdf/vimont2020.pdf): coarse simulation, then procedural upsampling.
- Quilez, [*Domain Warping*](https://iquilezles.org/articles/warp/).

### Specification

- **Wind field:**
  - Holland or Willoughby wind profile.
  - Upper-level outflow that turns anticyclonic far from the center.
  - Storm motion, vertical shear asymmetry, curl-noise turbulence.
- **Cloud simulation:** a 2D cloud-top height field on the GPU, moved by the wind each frame.
  - Clouds are added in the eyewall, spiral rainbands (principal, secondary, distant), and short bursts of overshooting convection.
  - Clouds are removed by eye clearing and gradual decay.
- **Fine detail that moves with the flow:**
  - convective "cauliflower" cells;
  - arcs sheared by the rotation;
  - transverse cirrus ripples;
  - expanding gravity-wave rings from each burst.
- **Satellite-style rendering:**
  - infrared brightness from height;
  - low-sun relief lighting with shadows and ambient occlusion;
  - top-down view and a tilted 3D relief view;
  - infrared color tables.
- **Control panel:** storm, structure, convection, detail, lighting/view, and simulation folders, plus presets ("reference-like super typhoon", "sheared storm", …).
- **Performance:** quality tiers, and a simulation tick decoupled from the frame rate.
- **Stretch goals:**
  - eyewall replacement cycle;
  - simulated small vortices inside the eye (polygonal eye);
  - a single Dvorak intensity slider driving many parameters;
  - storm track across a map.

### Techniques

- **Clouds as a height field.** Infrared brightness temperature maps roughly linearly to cloud-top height (Algodon et al.). The storm is therefore one evolving height field, H(x, y, t), rendered as lit relief instead of a volume. This is the main decision that keeps the compute light.
- **Wind from formulas.**
  - Tangential wind comes from Holland's gradient-wind profile, with Huang et al.'s fits for eye radius and profile shape (or Willoughby's profile).
  - The outflow carries angular momentum outward, so its rotation reverses (anticyclonic) far from the center (Houze).
  - The swirl and turbulence are combined as stream functions with curl noise (Bridson).
- **GPU semi-Lagrangian advection** (Harris, GPU Gems) of a coarse 512² cloud field in a WebGPU compute shader.
  - Sources are placed on logarithmic spirals (Dvorak) and follow Houze's rainband types.
  - The simulation runs at a fixed tick, independent of the frame rate (Harris et al. 2003).
- **Moving the fine detail.**
  - Two-phase flow maps with noise-offset phases (Vlachos), reset more often where shear is strong (Neyret).
  - The detail itself is fBm, Worley noise, and domain warping (Quilez), with gravity-wave rings parameterized from Nyassor et al.
- **Rendering.**
  - Normals from the height field and low-angle Lambert lighting.
  - Shadows from a single sweep along the sun direction, plus cavity ambient occlusion.
  - A displaced grid mesh for the tilted 3D view; infrared brightness from height.
- **Optional inner-core simulation:** a 2D vorticity model (Kossin & Schubert) with a Jacobi Poisson solve, for small vortices and polygonal eyewalls.

### Design

```mermaid
flowchart LR
  UI["Control panel<br/>(lil-gui)"] --> U[("Uniform buffer")]
  U --> W["Wind field<br/>vortex + outflow + shear + curl noise"]
  V["Optional:<br/>inner-core vorticity sim"] -.-> W
  W --> B["Coarse cloud field<br/>advect + sources/sinks<br/>(compute)"]
  W --> F["Flow-map coordinates<br/>(compute)"]
  E["Convective bursts<br/>(event list)"] --> B
  B --> C["Compose height<br/>coarse + detail + wave rings"]
  F --> C
  E --> C
  C --> S["Shadow sweep"]
  C --> R["Render<br/>top-down or tilted mesh"]
  S --> R
  R --> P["Post + color table + HUD"]
```

How the pieces fit:

- **Wind field.** Computed from formulas each frame. It drives two compute passes:
  - the coarse cloud field;
  - the flow-map coordinates that carry the fine detail.
- **Compose pass.** Combines the coarse field, the procedural detail, and the burst wave rings into one height texture.
- **Render.** The height texture is shaded (infrared brightness, sun lighting, shadows) and drawn top-down or as a tilted mesh.
- **Panel.** Every control writes to a single uniform buffer.

**Stack:** TypeScript, Vite, WebGPU/WGSL, lil-gui.

### Timeline

Solo project: all tasks are owned by me.

| Week | Milestone | Tasks |
|---|---|---|
| 11/4 – 11/11 | **Milestone 1:** whole pipeline, crude visuals | WebGPU + Vite scaffold and control panel; wind field with debug view; coarse cloud advection with eyewall, one spiral band, and eye clearing; infrared grayscale + basic relief lighting |
| 11/11 – 11/23 | **Milestone 2:** feature complete | Outflow turning, shear, turbulence; all rainband types + low-cloud layer; flow-map detail (cells, arcs, transverse bands); convective bursts + gravity-wave rings; shadows; tilted relief view; presets |
| 11/23 – 11/30 | **Final:** polish | Tune against the reference (side-by-side compare); color tables, post, HUD; quality tiers and performance pass; stretch goals as time allows; results, live demo, post mortem |
