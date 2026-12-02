# Final Project!

<p align="center">
    <img width=800" src="img/cover.png" />
    <img width=800" src="img/cloud.png" />
</p>

<table>
  <tr>
    <td><img src="img/blue.png" width="300"></td>
    <td><img src="img/orange.png" width="300"></td>
    <td><img src="img/green.png" width="300"></td>
  </tr>
</table>

### Live Demo: https://anya0402.github.io/final-project/

## Design Doc
### Introduction / Goal
I've been looking more into screen-space shaders and effects to make a scene look more stylized. I started research dithering as I really enjoyed the pixelated look that it gave an image. But instead of making a screen-space dithering shader, I thought it might be interesting to make the dithering effect in object space, similar to what the game Return of the Obra Dinn does. In addition, I wanted to learn more about volumetric raymarching, so I'd like to combine the two techniques into one project. The goal of this project is to create a 3D scene consisting of volumetric raymarched clouds that are dithered in object space.

### Inspiration / Reference
I'm taking heavy inspiration from the game Return of the Obra Dinn. This is a very stylized game that takes advantage of dithering to create cool visuals.

<img width="400" alt="image" src="https://github.com/user-attachments/assets/ad103dd4-6399-46b6-895b-fad4f17c4c38" />
<img width="350" alt="image" src="https://github.com/user-attachments/assets/03be383a-fae1-4bdc-a5a5-9b8d9a039e47" />

### Specification / Techniques
I will complete this project in WebGL. The main feature of this project will be a 3D scene consisting of volumetric raymarched clouds that are dithered in object space. In addition, if time permits, I can include other dithered objects in the scene, as well as more post-process effects to make the look more similar to Return of the Obra Dinn. I intend to have parameters where the user can edit the look of the clouds, as well as the strength/look of the dithering effect. They will be able to move the 3D scene around to view it at different angles and see how the shading changes.

The main technique for the dithering will be from [this video by runevision](https://www.youtube.com/watch?v=HPqGaIMVuLs) to create the object-space shader. 

<img width="400" alt="image" src="https://github.com/user-attachments/assets/57f3ee78-845e-4d2c-b6c4-8abbeb3fe374" />

To shade the clouds, I will get the 3D representation of the clouds by volumetric raymarching. I will reference [this implementation by Xor](https://mini.gmshaders.com/p/volumetric) to help with my logic for the raymarching. I will attempt to use a density-weighted position as the object-space position for the dithering shader to use.

### Design
<img width="500" alt="image" src="https://github.com/user-attachments/assets/b86fad9b-6a27-47c3-817c-6b9855e11c85" />

### Timeline
**Milestone 1:** Write the dithering object-space shader and have it working on simple models like a sphere or cube.

**Milestone 2:** Create the volumetric raymarching algorithm and test it with simple cloud shapes.

**Milestone 3:** Create the final scene and add tunable parameters that the user can use to change the dithering effect and the cloud shapes.

---
## Milestone #1
<img width="600" alt="Screenshot 2026-11-11 125452" src="https://github.com/user-attachments/assets/3e59cb3e-cdd8-4675-8e05-fa368bf4355f" />
<img width="600" src="img/dither-sponza-m1.png">

I successfully implemented the object-space dithering shader on a 3D object. I originally wrote the shader in WebGL, and then used the base code from a [previous project](https://github.com/anya0402/Project4-WebGPU-Forward-Plus-and-Clustered-Deferred) and ported the shader and texture generation files to WebGPU. I followed the video fairly closely in terms of the dithering techniques. This involved writing a dithering shader in GLSL/WGSL and a texture maker in Typescript to create the Bayer matrix textures that the shader can sample from. Moving around in the scene keeps the ditherng effect tied to the object, and zooming in and out adds/removes dots to keep the overall look stable. There are moiré patterns that appear especially when I have the dot scale be small, so for Milestone 2 I may try addressing that.

---
## Milestone #2
<img width="600" src="img/clouds1-m2.png" />
<img width="600" src="img/clouds2-m2.png" />

I have implemented the object-space dithering shader on clouds, which are defined by noise-based functions. I used a simple fBM function to define the clouds, and I use volumetric raymarching to get information about the clouds within the shader. I use some more noise to define the density of the clouds, as well as the Beer-Lambert law for transmission through the cloud with tunable parameters such as extinction. The dithering logic itself is very similar to what I wrote for dithering a 3D mesh object. However, getting the surface point on the cloud required a little more work. I define a threshold for the surface, essentially making a smooth isosurface around the cloud shapes. Then, when I raymarch and hit the cloud, I refine the search to see if I hit this isosurface, and return that point as the object-space surface point. This ensures that the dithering effect stays stable even as the camera moves, since the same point is being used regardless of camera movement. The appearance of the clouds including the lighting is still calculated using volumetric methods and variables.

## Milestone #3
<img width="600" src="img/og-color.png" />

The last milestone consisted of combining the mesh pass and the clouds pass into one, to create the final scene with the clouds and ship. This included also allowing for any glTF mesh loading into the WebGPU project. In addition to this, I added a GUI and controls exposed to the user to change various paramteres in the scene. This includes color of the clouds and mesh, dot sizes for the dither shader, and cloud paramteres such as extinction, coverage, and thickness.

## Post Mortem
Overall, this project went quite well. I was able to accomplish my goals of both creating the mesh dither shader itself, and then applying the shader to volumetric ray-marched clouds. I really enjoyed playing around with the colors and creating interesting shadings between different color palettes. In the future, I'd like to add edge detection to the scene to make it resemble Return of the Obra Dinn even closer. I'd also like to potentially make a more advanced cloud raymarcher, while still trying to keep in mind performance.
