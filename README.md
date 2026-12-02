
# Image-Guided Flow Field Painting

**Live Demo:** [Try it here](https://leo-luo-lzy.github.io/final-project/)

Try the Betta, Red Betta, or Butterfly presets to get started.

<p align="center">
  <img src="result/r5.png" width="62%">
  <img src="result/r15-2.png" width="35.3%">
</p>
<p align="center">
  <img src="result/r4-2.png" width="49%">
  <img src="result/r6.png" width="49%">
</p>

## Final Results

For my final project, I created an interactive flow-field painting generator using TypeScript, WebGL 2, and GLSL. The generator can create abstract paintings using Perlin or curl noise, or use an input image to guide the direction, color, and density of the strokes. I also added ink and paper texture effects, mouse interaction, and controls for adjusting the painting style.

### Painting Process

<p align="center"><img src="result/process.gif" width="80%"></p>
<p align="center"><img src="result/process2.gif" width="80%"></p>

The animations above show how particle trails gradually accumulate to form a painting.

### Interaction

<p align="center"><img src="result/swirl.gif" width="80%"></p>

Select Drag or Swirl in the GUI and drag on the canvas to reshape the local flow field. With fade enabled, old strokes gradually disappear as new strokes follow the modified field.

### Gallery

| Input | Result |
|---|---|
| ![](result/i15.jpg) | ![](result/r15-2.png) |
| ![](result/i5.jpg) | ![](result/r5.png) |
| ![](result/i2.jpg) | ![](result/r2-2.png) |
| ![](result/i11.png) | ![](result/r11.png) |
| ![](result/i13.png) | ![](result/r13.png) |
| ![](result/i6.png) | ![](result/r6.png) |
| ![](result/i4.jpg) | ![](result/r4-2.png) |
| ![](result/i9.jpg) | ![](result/r9.png) |
| ![](result/i1.jpg) | ![](result/r1-2.png) |
| ![](result/i14.jpg) | ![](result/r14.png) |
| ![](result/i16.png) | ![](result/r16.png) |
| ![](result/i8.png) | ![](result/r8.png) |

For most of these results, I used the curl noise field with noiseScale between 2000 and 5500, edgeThreshold set to 0.05, and tensorRadius between 0 and 4. I enabled alignFlow and photoColor, used 150,000 particles with a speed of 400 and alpha of 0.08, and selected the Ink style with inkStrength between 1 and 3.

### Procedural Paintings

| Curl · Ink | Curl · Glow | Perlin · Ink |
|---|---|---|
| ![](result/curl-ink.png) | ![](result/curl-glow.png) | ![](result/perlin-ink.png) |

The generator can also create abstract paintings using Perlin or curl noise without an input image, with both Ink and Glow rendering styles.

### Subject Focus

| subjectFocus = 0 | subjectFocus = 1.0 | showFocus |
|---|---|---|
| ![](result/f0.png) | ![](result/f1.png) | ![](result/f2.png) |

I added subjectFocus to improve the separation between the subject and background. It reduces stroke density and lightens colors in low-detail regions, preventing the background from becoming too visually dominant. showFocus visualizes the estimated focus map as a red overlay.

### Parameters

Each comparison changes one parameter while keeping the others the same.

| Curl | Perlin |
|---|---|
| ![](result/ref.png) | ![](result/perlin.png) |

Curl noise creates smoother, more fluid color transitions, while Perlin noise produces more pronounced directional streaks.

| noiseScale = 4020 | noiseScale = 900 |
|---|---|
| ![](result/ref.png) | ![](result/smallnoisescale.png) |

A larger noiseScale produces broader, smoother flows, while a smaller value creates more localized swirls and intricate patterns.

| edgeThreshold = 0.005 | edgeThreshold = 0.225 |
|---|---|
| ![](result/ref_b_e.png) | ![](result/ref_b_e_large.png) |

A lower edgeThreshold makes strokes follow image contours more closely, while a higher value gives the noise field more influence, producing a more abstract result.


<p align="center"><img src="result/r5-2.png" width="80%"></p>

| paperTexture = 0 | paperTexture = 1 |
|---|---|
| ![](result/paper-off-3.jpg) | ![](result/paper-on-3.jpg) |

Increasing paperTexture adds a subtle grain to the painting, affecting both paper shading and ink coverage. The close-ups are crops of the painting above.

### How It Works

**Flow field:** Generate Perlin and curl noise fields, using bilinear interpolation and optional direction alignment to guide particle movement.

**Image guidance:** Use Sobel gradients and structure tensors to extract local stroke orientations, and blend them with the noise field based on edge strength.

**Particle simulation:** Update particles on the CPU and render their trajectories as line segments in WebGL. Particles carry colors sampled from the input image, creating a painterly effect.

**Stroke density and focus:** Use rejection sampling to control stroke placement based on image brightness and local detail, helping separate the subject from the background.

**Rendering:** Accumulate particle trails using additive blending in a floating-point framebuffer. Apply ink shading, procedural paper texture, and adjustable trail fading.

**Interaction:** Use Drag and Swirl to redirect particles and reshape the local flow field.

## Post-mortem

Overall, the project went well, and I achieved the main goals in my design doc. I was particularly happy with the variety of painting styles the generator could produce. The CPU-based particle simulation also runs smoothly in real time.

During development, I decided to keep thin, fixed-width lines, as overlapping lines already create thicker, darker strokes. I also added subjectFocus in the final week to improve the separation between the subject and background.

The most challenging part was making the subject stand out from the background. Different images often required different settings, so I spent much of the final week experimenting with parameters and refining the visual results. I particularly liked the effect of applying a small amount of fade after the strokes had accumulated, which created smooth color transitions and a luminous, silk-like appearance.

I also noticed some bright colored lines after prolonged accumulation, possibly due to floating-point precision limitations. At first, I thought it was a bug, but I really liked the visual effect, so I decided to keep it as a feature.

### Future Work

- **GPU particle simulation:** Support more particles and improve performance.
- **Better subject detection:** Improve subject-background separation using image segmentation.
- **3D model support:** Load OBJ models and use surface geometry to guide stroke directions.


&nbsp;
===


## Design Doc  

### Introduction
I'm interested in procedural and stylized art, especially how photographs can be transformed into different artistic styles, such as oil paintings and ink paintings. While exploring generative art, I came across flow-field line art and was fascinated by how simple particle movements could create intricate, organic patterns. This inspired me to explore combining flow-field techniques with image-guided painting, using flowing lines to create stylized interpretations of photographs.

### Goal
My goal is to build an interactive painting generator using JavaScript, WebGL, and GLSL. Users will be able to generate abstract paintings or upload an image to guide the direction and color of the strokes.

### Inspiration/reference:

- [Flow Fields](https://evoluteur.github.io/flow-fields/) — particle trajectories and accumulated line art.
- [Fluid & Particles](https://pscactux.github.io/fluid-particles/?mode=flow) — visual style and mouse interaction. My implementation will initially update particles in JavaScript rather than simulate hundreds of thousands on the GPU.
- [Curl-Noise for Procedural Fluid Flow](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf) — Bridson et al., 2007.
- [Coherent Line Drawing](https://cg.postech.ac.kr/papers/kang_npar07_hi.pdf) — Kang et al., 2007.

| Flow-field line art | GPU flow-field visual reference |
| --- | --- |
| ![Flow Fields demo](reference/Reference1.png) | ![Fluid and Particles demo](reference/Reference2.png) |

*Screenshots are used as visual references.*  


### Specification

- **Procedural mode:** generate Perlin and Curl noise flow fields and trace them with particles.
- **Image-guided mode:** use a photo's smoothed local orientations, colors, and brightness to guide strokes, blending with noise in low-detail regions.
- **Rendering:** accumulate particle trails with WebGL and apply simple ink and paper texture effects.
- **Interaction:** expose particle count, flow strength, seed, and basic mouse disturbance controls.

### Techniques

- **Noise-based fields:** Utilise Perlin noise and a 2D curl field (Bridson et al., 2007).
- **Image analysis:** Compute Sobel gradients on the blurred image and use a structure tensor to obtain a smoothed local orientation field.
- **Particle advection:** update positions in JavaScript, sampling the selected vector field at each step.
- **WebGL / GLSL rendering:** draw and accumulate line segments, with procedural color variation, ink intensity, and paper texture.

### Design:
![Design](reference/diagram.png)

### Timeline:
| Date | My tasks (solo project) |
| --- | --- |
| **Nov 11 — Milestone 1** | Implement the noise fields, CPU particle simulation, and basic WebGL trail rendering. Make a preliminary image-guided mode work, even if visuals are rough. |
| **Nov 23 — Milestone 2** | Improve photo-derived orientations, color/density guidance, ink/paper shading, GUI controls, and mouse interaction. Complete core features. |
| **Nov 30 — Final** | Polish the visuals and performance; prepare sample outputs, a live demo, and post-mortem notes. |

---  
&nbsp;

## Milestone #1

### Progress

- Implemented procedural flow fields using Perlin and curl noise.
- Implemented particle simulation and WebGL trail accumulation.
- Implemented image-guided painting using Sobel gradients to guide particle directions and sampling colors from the input image.
- Added interactive GUI controls.

The core generator is working well in both procedural and image-guided modes.

### Current Results

| Input Image | Generated Painting |
| --- | --- |
| ![](result/i1.jpg) | ![](result/r1.png) |
| ![](result/i2.jpg) | ![](result/r2.png) |
| ![](result/i3.png) | ![](result/r3.png) |

### Next Steps

The current Sobel-based direction field can produce noisy strokes in detailed regions. For Milestone 2, I plan to:

- Improve the direction field using structure tensors.
- Improve edge preservation and color sampling.
- Add brightness-based stroke density and variable stroke widths.
- Refine the paper texture and ink effects.

## Milestone #2

### Progress

This milestone focused on improving image guidance and adding more control over the painting.

- Added structure tensors to smooth image-derived orientations, with an adjustable smoothing radius. Sobel edge strength controls the blend between image guidance and noise.
- Added an optional alignFlow correction that aligns neighboring vectors with the particle's heading before interpolation to reduce cancellation, seams, and particle stalling.
- Added brightness-based particle spawning to place more strokes in darker areas, plus a switch between photo colors and an ink palette. Photo colors are sampled once at spawn, allowing each stroke to carry its color into neighboring regions for a painterly effect.
- Added procedural paper texture that affects both paper shading and ink coverage.
- Implemented Drag and Swirl mouse interactions to redirect particles and reshape the local flow field. These field changes remain after releasing the mouse, until the field is rebuilt.
- Added adjustable trail fading, a flow-field visualization, and grouped GUI controls.

### What I Cut

I decided to keep thin, fixed-width lines. Overlapping lines already create thicker, darker strokes, so I didn't add variable stroke widths.



### Current Results

| Input Image | Milestone 1 | Milestone 2 |
|---|---|---|
| ![](result/i2.jpg) | ![](result/r2.png) | ![](result/r2-m2.png) |
| ![](result/i3.png) | ![](result/r3.png) | ![](result/r3-m2.png) |
| ![](result/i4.jpg) | | ![](result/r4.png) |
| ![](result/i5.jpg) | | ![](result/r5.png) |

| Before | After dragging |
|---|---|
| ![](result/r2-m2.png) | ![](result/r2-m2-drag.png) |

**Paper texture** (1:1 crops)

| Off | On |
|---|---|
| ![](result/paper-off-1.jpg) | ![](result/paper-on-1.jpg) |
| ![](result/paper-off-2.jpg) | ![](result/paper-on-2.jpg) |
| ![](result/paper-off-3.jpg) | ![](result/paper-on-3.jpg) |

### Next Steps

For the final submission, I will fine-tune the paintings, check performance, and prepare sample results and a short demo.
