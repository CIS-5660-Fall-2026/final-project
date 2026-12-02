# Final Project!

## Results
**Youtube Video (please click on the image):**

[![**Demo video**](https://img.youtube.com/vi/jFitd-cZ_Ws/maxresdefault.jpg)](https://www.youtube.com/watch?v=jFitd-cZ_Ws)

[**Live Demo**](https://luke-kwon.com/final-project/)

[**Presentation slides**](https://docs.google.com/presentation/d/1_nOZm0EPmx59XhQYgcm6HqfIdKMj7X267PKPTN8ft_k/edit?slide=id.h60096d96c813ddcc_0_790#slide=id.h60096d96c813ddcc_0_790)


## Project planning: Design Doc (due 11/4)
Before submitting your first milestone, _you must get your project idea and scope approved by Rachel, Adam or a TA._

### Design Doc

#### Introduction
I've always like the effects that volumetric rendering produces, and some of IQ and Maxime Heckel's shaders have inspired me to build on my star/nebula skybox and include a procedural aurora borealis, volumetric clouds, volumetric lighting, and a SDF landscape.

#### Goal
A visually compelling night skybox involving stars, aurora, volumetric clouds, volumetric lighting, and a SDF landscape.

#### Inspiration/reference: 
- Aurora: https://www.shadertoy.com/view/XtGGRt
- Clouds: https://www.shadertoy.com/view/XslGRr
- Landscape: https://www.shadertoy.com/view/4ttSWf, https://www.shadertoy.com/view/MdX3Rr

#### Specification:
- Procedural aurora borealis
- Volumetric clouds (maybe physically based)
- Some kind of volumetric lighting
- Stretch: IG style cool SDF landscape + volumetric shadowmap

#### Techniques:
- Procedural skybox: https://www.shadertoy.com/view/XtGGRt
- Volumetric rendering (clouds and lighting https://www.shadertoy.com/view/XslGRr, https://r3f.maximeheckel.com/solar)
- SDF landscapes (https://www.shadertoy.com/view/4ttSWf, https://www.shadertoy.com/view/MdX3Rr)

#### Design:
Stars and nebulae in the far background -> Clouds in front of the sun/moon -> A sun/moon producing volumetric lighting effects -> a SDF landscape drawn on the lower half of the scene.

#### Timeline:
- Week1: Porting in basecode from hw01
- Week2: Volumetric clouds
- Week3: Volumetric lighting
- Stretch: IG style cool SDF landscape + volumetric shadowmap

# Milestone #1

## Progress
- Ported in code from the fireball homework to use as the base scene of the project
- Changed camera controls based on the implementation from a former [WebGPU project](https://github.com/lukekwon98/WebGPU-Forward-Plus-and-Clustered-Deferred/tree/main)
- Adjusted original fireball(comet)'s size and made it move across the screen
- Added GUI elements for comet speed and comet scale

<img width="1725" height="892" alt="Screenshot 2026-11-11 at 7 32 56 PM" src="https://github.com/user-attachments/assets/7a77bb4d-2d21-43d4-9691-0467c800b1e4" />

# Milestone 2

## Progress

<img width="1728" height="912" alt="Screenshot 2026-11-23 at 12 17 46 PM" src="https://github.com/user-attachments/assets/bea69d5b-4780-4152-8c19-21b97053e135" />

<img width="1728" height="915" alt="Screenshot 2026-11-23 at 12 16 50 PM" src="https://github.com/user-attachments/assets/48cf239f-360f-445d-8da7-5b0fb68b21d9" />

<img width="1726" height="895" alt="Screenshot 2026-11-23 at 12 18 52 PM" src="https://github.com/user-attachments/assets/b8953968-02fa-4c5a-a410-b7b691d8eee7" />

- Built a post-process rendering pipeline supporting HDR
  - The skybox and comet render into a half-float render target, clouds render into their own target, and a final pass combines them onto the screen
- Added ACES filmic and Reinhard tone mapping
- Added a sun to the skybox shader with an exponential glow, controlled through spherical coordinates and color, intensity, size and glow sliders
- Generated a noise texture for fast 3D value noise
- Started the volumetric cloud pass following [Maxime Heckel's blog post](https://blog.maximeheckel.com/posts/real-time-cloudscapes-with-volumetric-raymarching/):
  - Fixed-step volumetric raymarching through a sphere SDF, using negated SDF distance as density and front to back alpha accumulation
  - FBM noise added to the density and animated over time to create a drifting cloud shape

## Final submission (due 11/30)

### Volumetric Cloud Rendering
#### Volumetric Ray Marching
<img width="538" height="356" alt="Screenshot 2026-12-02 at 3 24 52 AM" src="https://github.com/user-attachments/assets/d59c0aad-f51f-4e50-9345-e7625d333417" />
SDF Bounding Box: only ray march when inside. Density is -SDF + fbm: Anything within SDF is has positive density.

#### Beer's Law
<img width="616" height="405" alt="Screenshot 2026-12-02 at 3 26 11 AM" src="https://github.com/user-attachments/assets/5872d208-2a9f-45e2-b54d-f8623c334491" />

Beer’s Law: exp(-totalDensity)
- How much light survives by the end of the march
- Less dense -> higher value
- Opacity = 1.0 - Beer’s Law(How not dense): 
- Less dense -> more see through

#### Light March
<img width="598" height="351" alt="Screenshot 2026-12-02 at 3 27 31 AM" src="https://github.com/user-attachments/assets/35622c5b-dfec-4f02-8bd9-b36a9a1181ee" />

Beer’s law again toward the sun:
- How much of the sunlight survives to each point.
- Multiply by the sun’s color to make it that much brighter or dimmer.

#### Henyey Greenstein
<img width="643" height="440" alt="Screenshot 2026-12-02 at 3 28 13 AM" src="https://github.com/user-attachments/assets/e2c99d07-677e-4eae-9207-dba6f0057370" />

How light scatters when entering a particle: If light comes in like the orange ray(from the sun), how much scatters toward the red ray(the camera).

### Volumetric Lighting
### Depth Texture
<img width="446" height="259" alt="Screenshot 2026-12-02 at 3 32 04 AM" src="https://github.com/user-attachments/assets/21df77a2-ba63-410e-b1c3-414c48b3c802" />

Create a depth texture from the sun’s perspective

<img width="626" height="291" alt="Screenshot 2026-12-02 at 3 33 08 AM" src="https://github.com/user-attachments/assets/84cc669a-ffa4-4d46-afc4-4c5fda9721ea" />

- R channel holds how much light survives the march (Beer’s law)
- G channel holds the closest hit point (depth of cloud geometry)

<img width="1175" height="535" alt="Screenshot 2026-12-02 at 3 33 48 AM" src="https://github.com/user-attachments/assets/f75374d2-ddbd-4a7c-afa0-ecd2a8e9a23c" />

For each march within the fog, project the point to the sun's camera space, then compare it's depth value to the closest part of the cloud. If the depth is greater, then read the amount of light that survived and multiply it to the fog's light to darken it accordingly.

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
