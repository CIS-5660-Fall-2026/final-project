# Procedural Graphics Final Project: Froxel-Based Volumetric Rendering

You can see the current state of my project at this live site: https://nchortek.github.io/final-project/

## Design Doc

### Introduction & Goal
- I would like to blend physically based rendering techniques with procedurally generated volumetric data (participating media properties).
- I plan to use animated 3D noise to procedurally generate volumetric material properties. This data will then be stored as froxels (frustum-aligned voxels) so it can be efficiently rendered in real-time using scattering, absorption, and emission PBR models for volumes.
- I want to model smoke, clouds, and fog using a single rendering architecture (i.e. the only change needed to visualize different types of volumes is tweaking of the animated noise).

### Inspiration/reference:

**Froxel-based Smoke Rendering in Battlefield 6:**

https://github.com/user-attachments/assets/671911ed-a612-42ec-a1ee-6a1fcdc4ebc5

**Raymarching Volumetric Effects (mainly interested in the use of noise for defining volumes):**

- https://www.shadertoy.com/view/XslGRr
- https://blog.maximeheckel.com/posts/real-time-cloudscapes-with-volumetric-raymarching/
- https://blog.maximeheckel.com/posts/shaping-light-volumetric-lighting-with-post-processing-and-raymarching/

**PBR and Froxel-based Volumetric Fog:**

- https://www.mattiasstrand.com/posts/volumetric-fog/
- https://www.slideshare.net/slideshow/physically-based-and-unified-volumetric-rendering-in-frostbite/51840934

### Specification & Techniques:

I plan to follow Mattias Strand's blog post, as well as the Frostbite slides it is based on. This includes the following techniques:
- Forward+ (clustered) rendering
- Approximation of the volumetric rendering equation
- Compute passes for 1) populating each froxel with participating media data, 2) calculating how much light is scattered toward the camera at each froxel, and 3) raymarching through the cluster Z-slices to accumulate scattered light and transmittance
- Animated 3D noise (likely FBM) for querying participating media data at a given world-space location
- Temporal integration: jitter sample positions and combine the current frame's data with the previous frame to hide slicing artifacts
- Stretch goal: Volumetric shadow maps (per-light), to allow objects to cast shadows through the volume

I already have a WebGPU implementation of a Forward+ renderer, so I plan to build the volumetric rendering/shadows on top of that base code.

### Design:

![](img/froxel_fog_pass_graph_forward_plus.png)

### Timeline:

**Milestone 1:**
- Static participating media properties via simple 3D FBM
- Render the volume end-to-end with transmittance but no light scattering

**Milestone 2:**
- Iterate over point lights and compute light scattering throughout the froxel grid
- Implement temporal integration and sample jittering

**Final Submission:**
- Animate the 3D noise to mimic different types of participating media (e.g. billowing smoke, slow-moving clouds, fog, etc.)
- Add GUI sliders for controlling the volumetric properties
- Stretch goal: Volumetric shadow maps (per-light), to allow objects to cast shadows through the volume

## Milestone 1

So far I have:
- Copied over the WebGPU renderer that I will be building on for this project
- Familiarized myself with the volumetric rendering approach presented in Strand's blog post and the Frostbite slides
- Mapped out a set of design/implementation decisions required to complete the originally planned goals for Milestone 1 (see `planning-docs/`)
- Created a WIP Volumetrics class that will manage the 3 compute passes needed to procedurally generate volume data and then process it for rendering
- Relocated some spatial transformation helper functions into common.wgsl so the planned volumetric compute shaders can access them 
 
I am definitely behind what I initially planned for Milestone 1, primarily due to underestimating how long it would take 
to wrap my head around the lower-level design/implementation details that aren't immediately obvious from a first pass
over the reference materials. Looking ahead, I think that the temporal integration could be something to cut if I find
myself struggling to make-up lost ground as I work towards the next milestone deliverable.

## Milestone 2

At this point I have implemented the core architecture described in Strand's blog post (the 3 compute passes: voxelization, lighting, and integration).
I am fully caught up with my original implementation plan at this point, including generation of the volumetric density field via animated Perlin-FBM noise
and temporal integration to hide artifacts along froxel z-slices. I have also added GUI elements to control the volumetric uniforms used by the shaders,
so the user can alter the volume properties in real-time.

<img width="2557" height="1377" alt="groundFog" src="https://github.com/user-attachments/assets/a348048d-738b-4f22-8b6c-3b353b3cc3e9" />

<img width="2557" height="1381" alt="fbmFog" src="https://github.com/user-attachments/assets/912934db-cb1d-44ea-8882-d5c9251f52fb" />


## Final Results

Adding a per-froxel ray march towards the sun in the in-scattering lighting pass added significant detail to the volumes via self-shadowing.
I also refined the GUI to give users better control over how light sources interact with the volumes in the scene.

<img width="2557" height="1390" alt="PEAK_CLOUDS" src="https://github.com/user-attachments/assets/0438a854-d861-4aed-919f-9c3bb6c63607" />

<img width="1997" height="1352" alt="cloudyFog" src="https://github.com/user-attachments/assets/9b07979c-c83a-4ba5-9a92-d3bcf4afddc2" />

<img width="1842" height="1300" alt="smokey" src="https://github.com/user-attachments/assets/e695f493-1f2a-4c89-a551-7087ec48aad1" />

<img width="315" height="1031" alt="froxelGUI" src="https://github.com/user-attachments/assets/a86f5018-dc2e-455f-9461-7ecced252109" />


## Retrospective

### Challenges
- Parameter tuning to get good results was tricky due to certain parameters interacting with each other (for example, every time you change the starting noise frequency the density min/max values used for a smooth step must be re-tuned to fit the noise values at that frequency)
- Handling edge cases in the sun ray march was particularly tricky. I initially forgot to handle the case where the ray march exited the frustum/screen, which ended up causing inaccurate calculations and artifacts.

### Future Improvements
- I would love to add a shadow map for the sun directional light, which would improve the visuals of both the scene geometry and the volumetric lighting (shadows would enable god rays)
- The point lights in the scene leave noticeable trails as they move due to the temporal integration used to hide visual artifacts along Z-slice boundaries. It would be nice to tune the temporal integration approach to limit those streaks.
