
# Image-Guided Flow Field Painting

**Live Demo:** [Try it here](https://leo-luo-lzy.github.io/final-project/)

<p align="center">
  <img src="result/r5.png" width="62%">
  <img src="result/r15-2.png" width="35.3%">
</p>
<p align="center">
  <img src="result/r4-2.png" width="49%">
  <img src="result/r6.png" width="49%">
</p>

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


---  
&nbsp;
# Final Project!

This is it! The culmination of your procedural graphics experience this semester. For your final project, we'd like to give you the time and space to explore a topic of your choosing. You may choose any topic you please, so long as you vet the topic and scope with an instructor or TA. We've provided some suggestions below. The scope of your project should be roughly 1.5 homework assignments). To help structure your time, we're breaking down the project into 4 milestones:

## Project planning: Design Doc (due 11/4)
Before submitting your first milestone, _you must get your project idea and scope approved by Rachel, Adam or a TA._

### Design Doc
Start off by forking this repository. In your README, write a design doc to outline your project goals and implementation plan. It must include the following sections:

#### Introduction
- What motivates your project?

#### Goal
- What do you intend to achieve with this project?

#### Inspiration/reference:
- You must have some form of reference material for your final project. Your reference may be a research paper, a blog post, some artwork, a video, another class at Penn, etc.  
- Include in your design doc links to and images of your reference material.

#### Specification:
- Outline the main features of your project.

#### Techniques:
- What are the main technical/algorithmic tools you’ll be using? Give an overview, citing specific papers/articles.

#### Design:
- How will your program fit together? Make a simple free-body diagram illustrating the pieces.

#### Timeline:
- Create a week-by-week set of milestones for each person in your group. Make sure you explicitly outline what each group member's duties will be.

Submit your Design doc as usual via pull request against this repository.
## Milestone 1: Implementation part 1 (due 11/11)
Begin implementing your engine! Don't worry too much about polish or parameter tuning -- this week is about getting together the bulk of your generator implemented. By the end of the week, even if your visuals are crude, the majority of your generator's functionality should be done.

Put all your code in your forked repository.

Submission: Add a new section to your README titled: Milestone #1, which should include
- written description of progress on your project goals. If you haven't hit all your goals, what's giving you trouble?
- Examples of your generators output so far
We'll check your repository for updates. No need to create a new pull request.
## Milestone 2: Implementation part 2 (due 11/23)
We're over halfway there! This week should be about fixing bugs and extending the core of your generator. Make sure by the end of this week _your generator works and is feature complete._ Any core engine features that don't make it in this week should be cut! Don't worry if you haven't managed to exactly hit your goals. We're more interested in seeing proof of your development effort than knowing your planned everything perfectly. 

Put all your code in your forked repository.

Submission: Add a new section to your README titled: Milestone #3, which should include
- written description of progress on your project goals. If you haven't hit all your goals, what did you have to cut and why? 
- Detailed output from your generator, images, video, etc.
We'll check your repository for updates. No need to create a new pull request.

Come to class on the due date with a WORKING COPY of your project. We'll be spending time in class critiquing and reviewing your work so far.

## Final submission (due 11/30)
Time to polish! Spen this last week of your project using your generator to produce beautiful output. Add textures, tune parameters, play with colors, play with camera animation. Take the feedback from class critques and use it to take your project to the next level.

Submission:
- Push all your code / files to your repository
- Come to class ready to present your finished project
- Update your README with two sections 
  - final results with images and a live demo if possible
  - post mortem: how did your project go overall? Did you accomplish your goals? Did you have to pivot?

## Topic Suggestions

### Create a generator in Houdini

### A CLASSIC 4K DEMO
- In the spirit of the demo scene, create an animation that fits into a 4k executable that runs in real-time. Feel free to take inspiration from the many existing demos. Focus on efficiency and elegance in your implementation.
- Example: 
  - [cdak by Quite & orange](https://www.youtube.com/watch?v=RCh3Q08HMfs&list=PLA5E2FF8E143DA58C)

### A RE-IMPLEMENTATION
- Take an academic paper or other pre-existing project and implement it, or a portion of it.
- Examples:
  - [2D Wavefunction Collapse Pokémon Town](https://gurtd.github.io/566-final-project/)
  - [3D Wavefunction Collapse Dungeon Generator](https://github.com/whaoran0718/3dDungeonGeneration)
  - [Reaction Diffusion](https://github.com/charlesliwang/Reaction-Diffusion)
  - [WebGL Erosion](https://github.com/LanLou123/Webgl-Erosion)
  - [Particle Waterfall](https://github.com/chloele33/particle-waterfall)
  - [Voxelized Bread](https://github.com/ChiantiYZY/566-final)

### A FORGERY
Taking inspiration from a particular natural phenomenon or distinctive set of visuals, implement a detailed, procedural recreation of that aesthetic. This includes modeling, texturing and object placement within your scene. Does not need to be real-time. Focus on detail and visual accuracy in your implementation.
- Examples:
  - [The Shrines](https://github.com/byumjin/The-Shrines)
  - [Watercolor Shader](https://github.com/gracelgilbert/watercolor-stylization)
  - [Sunset Beach](https://github.com/HanmingZhang/homework-final)
  - [Sky Whales](https://github.com/WanruZhao/CIS566FinalProject)
  - [Snail](https://www.shadertoy.com/view/ld3Gz2)
  - [Journey](https://www.shadertoy.com/view/ldlcRf)
  - [Big Hero 6 Wormhole](https://2.bp.blogspot.com/-R-6AN2cWjwg/VTyIzIQSQfI/AAAAAAAABLA/GC0yzzz4wHw/s1600/big-hero-6-disneyscreencaps.com-10092.jpg)

### A GAME LEVEL
- Like generations of game makers before us, create a game which generates an navigable environment (eg. a roguelike dungeon, platforms) and some sort of goal or conflict (eg. enemy agents to avoid or items to collect). Aim to create an experience that will challenge players and vary noticeably in different playthroughs, whether that means procedural dungeon generation, careful resource management or an interesting AI model. Focus on designing a system that is capable of generating complex challenges and goals.
- Examples:
  - [Rhythm-based Mario Platformer](https://github.com/sgalban/platformer-gen-2D)
  - [Pokémon Ice Puzzle Generator](https://github.com/jwang5675/Ice-Puzzle-Generator)
  - [Abstract Exploratory Game](https://github.com/MauKMu/procedural-final-project)
  - [Tiny Wings](https://github.com/irovira/TinyWings)
  - Spore
  - Dwarf Fortress
  - Minecraft
  - Rogue

### AN ANIMATED ENVIRONMENT / MUSIC VISUALIZER
- Create an environment full of interactive procedural animation. The goal of this project is to create an environment that feels responsive and alive. Whether or not animations are musically-driven, sound should be an important component. Focus on user interactions, motion design and experimental interfaces.
- Examples:
  - [The Darkside](https://github.com/morganherrmann/thedarkside)
  - [Music Visualizer](https://yuruwang.github.io/MusicVisualizer/)
  - [Abstract Mesh Animation](https://github.com/mgriley/cis566_finalproj)
  - [Panoramical](https://www.youtube.com/watch?v=gBTTMNFXHTk)
  - [Bound](https://www.youtube.com/watch?v=aE37l6RvF-c)

### YOUR OWN PROPOSAL
- You are of course welcome to propose your own topic . Regardless of what you choose, you and your team must research your topic and relevant techniques and come up with a detailed plan of execution. You will meet with some subset of the procedural staff before starting implementation for approval.
