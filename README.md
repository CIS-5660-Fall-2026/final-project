**University of Pennsylvania, CIS 5660: Procedural Graphics,
Final Project**

- Bryce Joseph
- [Website](https://brycejo.com/), [LinkedIn](https://www.linkedin.com/in/brycejoseph/), [GitHub](https://github.com/brycej217)
- Tested on: Windows 11, Intel(R) CORE(TM) Ultra 9 275HX @ 2.70GHz 32.0GB, NVIDIA GeFORCE RTX 5080 Laptop GPU 16384MB

# CIS 5660 Final Project: _Large Environment Rendering_

<p align="center">
  <a href="https://youtu.be/EAFsNhlmzdk?si=e4JE-neWGdHrK1Hg">
    <img src="https://img.youtube.com/vi/EAFsNhlmzdk/maxresdefault.jpg" alt="Watch the demo" width="80%">
  </a>
  <br>
  <em>Click to watch the demo</em>
</p>

<table>
  <tr>
    <td><img src="images/1.png" width="100%"></td>
    <td><img src="images/2.png" width="100%"></td>
  </tr>
  <tr>
    <td><img src="images/7.png" width="100%"></td>
    <td><img src="images/underbrush.png" width="100%"></td>
  </tr>
</table>

# Overview
This project seeks to replicate the large environment rendering from open-world games like Death Stranding and Horizon Zero Dawn. Two major features will be required for this: terrain generation and rendering, and scattered placement of assets. It was implemented in my [custom Vulkan engine](https://github.com/brycej217/uncle-engine) and will focus both on visual fidelity as well as performance optimization. All code can be found in the [Uncle Engine repo](https://github.com/brycej217/uncle-engine).

![](images/4.png)

# Terrain Generation
The terrain generation for the project is done in 2 passes: an FBM Perlin noise height calculation and an erosion simulation. The idea behind the terrain is to generate a grid of vertices that we can modify the heights of which we will call the *heightfield*. On the first pass, for each point on the heightfield we calculate its position within a Perlin noise lattice and offset the height by that value. We can do this for multiple layers (octaves) of noise in order to get a basic terrain shape. Details on this step can be found in many places such as [Scratchapixel](https://www.scratchapixel.com/lessons/procedural-generation-virtual-worlds/perlin-noise-part-2//perlin-noise-terrain-mesh.html).

![](images/perlin_noise.png)

The next step is to perform an erosion simulation on the terrain. We effectively simulate millions of water droplets on the GPU which move along the heightfield. They spawn in random positions and move according to the slope of the terrain (and some basic physics like inertia). On a downwards slope they will *erode*, or subtract from surrounding heightfield points and pick up *sediment*. Likewise on an upwards slope or when they flatten out or slow down they will *deposit*, or remove some value from their sediment and add it to surrounding heightfield points. By following the contours of the basic Perlin noise terrain, over time these water droplets will carve out the terrain to provide a more realistic look.

![](images/erode.png)

# Terrain Rendering

Heightfield information is then used throughout the other systems, including terrain rendering. Effectively the fragment shader gets passed an interpolated world position which can then be converted to a heightfield coordinate. With this, we can sample the heightfield and neighboring points to get slope information. With this the fragment shader can make decisions based on height and slope to determine which texture to sample for the terrain material. I.e. a low area with a gentle slope gets grass, whereas steeper areas get rock and higher up snow starts taking over. We also generate a heightmap texture for use later down the pipeline.

![](images/6.png)

<div align="center">
<table>
  <tr>
    <td align="center"><img src="images/overhead.png" width="400"></td>
    <td align="center"><img src="images/terrain_height.png" width="400"></td>
  </tr>
</table>
</div>

Another quick addition was distance haze, where the fragment shader color was multiplied by the environment map's color in that direction as distance increased, providing a simple hazy effect.

# GPU-Based Asset Scattering

<div align="center">
<table>
  <tr>
    <td align="center"><img src="images/scatter.png" width="1000"></td>
    <td align="center"><img src="images/density_9.png" width="400"></td>
  </tr>
</table>
</div>

In order to render a bunch of assets without manually placing them, I implemented a version of Guerilla Game's GPU-based procedural asset placement system. Basically, an asset could become marked as *"Scatterable"* and then associated with a ruleset for its spawning criteria. This includes things like how spaced out they need to be from one another, which heights it can spawn in, and what steepness levels it can spawn in. We then generate a density map for each asset which is based off of a base noise function (Perlin in this case), and then samples the heighmap at each texel and calculates values based on the asset rules like height and slope ranges. We then calculate a local grid around the camera with dimensions according to the asset's specified spacing. For each cell in this grid, we jitter a random point within it, then sample the density map at that point. If the value there passes, we generate an instance at that point. (an instance is added to a global list of buffers to be consumed by the rendering pass later).

![](images/placement.png)


For assets with potential enormous counts like grass, there is instead a local scattering that is performed where only a certain number of grid cells within a specified range of the camera performs this asset scattering logic. Since the asset scattering is deterministic, regardless of where the camera moves or comes back, the assets will be in the same place and orientation as the last time they were evaluated.

On top of all of these features distance and frustum culling and LOD had to be implemented to have the engine running at a reasonable framerate.

# Post Mortem

My initial goal was to get a scene which mimicked Death Stranding's environment rendering. Of course, copying a cutting edge triple A game was not going to be possible, and so I am happy with the results and learning that I was able to achieve through this process. I initially thought that I was mainly going to focus on making good procedural terrain, but I realized that a lot of detail could be added to environment's through asset placement. In addition, the GPU-based procedural asset placement method was implemented on the Decima Engine, the same engine used for Death Stranding. There is a lot of work to do in the future to get great environments: water, atmospheres, biomes, but the main feature that I am going to look towards building is actually tooling. I realized that iterating and modifying parameters is a large part of environment rendering and is why a lot of it is artist driven in game studios. Without the proper tooling, even with the right systems, it would be very tedious to get the results one would want. This project then gave me a new perspective on the role of the graphics programmer and the technical artist and I hope to keep working on the project even after the class finishes.

# Progress
## Milestone 1

<table>
  <tr>
    <td><img src="images/terrain_sand2.png" width="100%"></td>
    <td><img src="images/terrain_grass_sponza.png" width="100%"></td>
  </tr>
</table>

In terms of progress this week I have achieved:
- CPU-based Perlin noise terrain generation
- Engine infrastructure changes to allow for terrain generation with the existing resource model

![](images/terrain_sand3.png)

Right now I am using a CPU based Perlin noise terrain generator which effectively creates a vertex grid and offsets each vertex position based on FBM Perlin noise. With my existing engine infrastructure, this can be labeled as a mesh the engine will render during draw time, and different textures can be assigned to it for rendering. What you see in the above image is 4,000,000 vertices of terrain rendering at around 400 fps.

Thus I actually did not end up getting as much done this week as I would have liked. Effectively however, this week helped cement where I want to take this project and the next goals for the project. Firstly, I am realizing that I wish to now focus directly on terrain generation rather than terrain + foliage generation as this helps keep the scope more in line with what I want. On top of this, I need to move the terrain generation to the GPU as soon as possible as while generation is taking longer and longer, given the quite large FPS counts I am seeing while rendering, the strain on my GPU for rendering is not nearing its cap whatsoever. In addition, I am seeing that Perlin noise based generator is not very interesting to look at and so for next week I wish to look into better terrain generation techniques such as erosion. Effectively my goals for the next milestone are to ramp up production in a few key aspects:
- Move terrain generation to the GPU
- Implement a better terrain generation technique (possibly erosion)

Once this is in place, then I can see both visually where I should be going in order to mimic the Decima engine's terrain generation, and hopefully my GPU will be pushed to its limits as well, which will guide me in the direction of optimization. This week was more of a proof of concept that my engine is flexible enough to allow for terrain generation within its resource management model, but next week is where the work really begins.

## Milestone 2

<table>
  <tr>
    <td><img src="images/erosion2.png" width="100%"></td>
    <td><img src="images/erosion.png" width="100%"></td>
  </tr>
</table>

This week I added:
- GPU-Side Terrain Generation
- Erosion Simulation

In the previous milestone I had used CPU based Perlin noise FBM generation which was extremely slow, limiting the number of triangles that I could realistically simulate at once without generation times taking forever. This week I moved the computations to the GPU using Vulkan compute shaders, effectively performing heightfield calculations for each vertex in parallel rather than serially, drastically improving generation times and allowing for the screenshots you see below: rendering about 128 million triangles at around 80 fps on my machine.

![](images/erosion3.png)

In addition I added erosion simulation following the great [Sebastian Lague Coding Adventure](https://youtu.be/eaXk97ujbPQ?si=O6kJt-ZCSEeukJyR), where we essentially simulate a bunch of water droplets in parallel which move along the slopes of the FBM terrain, carry sediment and deposit them, forming a more realistic landscape. Tunable parameters were how far droplets would travel before dying, how many droplets were in each cell, and how many vertices get affected when a droplet deposits.

I feel good about the progress I have made this week, and while I am not going to be able to get the full Death Stranding feel that I wanted, I hope to liven up the environment by figuring out how to do procedural asset generation and placement for things like rocks which should hopefully get me some of the way there to mimicking the scene from the intro to Death Stranding 2.