# painterly, electric, jellyfish.

<img width="720" height="405" alt="jellyfish_web_sm" src="https://github.com/user-attachments/assets/73f42a11-69be-4cff-b800-4b8d03cd3f79" />

#### Introduction
I want to explore stylization and rendering in Blender. I originally was going to do this project in Houdini, but after researching about Karma's renderer, I think Blender will be far better suited for the task.

#### Goal
A cinematic render of an underwater environment inspired by Outer Wilds with procedural jellyfish, but stylized as brush strokes in Blender. I want to focus more on the artistic side of things (I had originally wanted to make a brush strokes tool), while keeping most of the scene entirely procedural.

#### Inspiration/reference:
![alt text](image-1.png)

![alt text](image.png)

https://www.youtube.com/watch?v=qgpR6k11If4
https://x.com/KoalaOK_/status/1668525179440599040
https://x.com/KoalaOK_/status/1665706668783702016
https://www.instagram.com/p/DFIiJH2Plcs/?utm_source=ig_web_copy_link&img_index=1
https://www.artstation.com/artwork/KeL02r
![alt text](wildrobot2.gif)

#### Specification:
1. procedural jellyfish
2. brush stroke / texture 2d stylization
3. stylized lightning animation in the core
4. underwater cinematics
5. fully procedural and done in Houdini

#### Techniques:
brush strokes tool: https://extensions.blender.org/add-ons/brushstroke-tools/

Brush stroke stylized lens flare:
https://www.youtube.com/watch?v=-fHuTSCq2eg
https://www.youtube.com/watch?v=rkkt54UoQiI

Blender dev talk:
https://www.youtube.com/watch?v=ljjUoup2uTw

Simple brush stoke example:
https://www.youtube.com/watch?v=1jWNeLujtV8

https://www.youtube.com/watch?v=mNlL77U0IL8
https://www.youtube.com/watch?v=myvLr5Iii1Q&pp=ygUXYmxlbmRlciAzZCBvaWwgcGFpbnRpbmc%3D
https://www.youtube.com/watch?v=pJ5_cGjrhuU

Displacing glare: https://www.youtube.com/watch?v=abi3FUYLuDU
![alt text](image-2.png)


#### Design:
blender brush stroke tool (both using and modifying for my own purposes) -> procedural jellyfish (with brush strokes for its ribbons) -> electricity bolts -> giant's deep core -> underwater cinematics -> create a final scene

#### Timeline:

## Milestone 1: Blender Geometry Nodes Jellyfish + early brush stroke exploration (due 11/11)

Found this [forum](https://blenderartists.org/t/uniformly-triangulated-mesh-for-cloth-how/1443059/5) super helpful for recreating the houdini remesh node in geometry nodes!

This jellyfish is just a prototype / visdev, modeled after Elyssa's tutorial entirely in Blender geometry nodes. It was a challenge to recreate similar logic using the geometry nodes system which differs from the Houdini sops in many ways.

I used the experimental cloth simulation node in Blender to animate the ruffles.

<img width="880" height="1130" alt="image" src="https://github.com/user-attachments/assets/e05f3278-0fd5-491a-89f8-826a4ac3aa9a" />
<img width="746" height="1056" alt="image" src="https://github.com/user-attachments/assets/3c0c72d1-8dfe-4f3b-8f27-b5a1e5b20840" />
<img width="754" height="1048" alt="image" src="https://github.com/user-attachments/assets/6964b74c-fb4c-47c6-9a63-03ef499d7257" />
<img width="762" height="1094" alt="image" src="https://github.com/user-attachments/assets/b23afc5c-bd45-4371-a2ca-a62050792167" />



## Milestone 2: More brush stroke exploration + scene setup (due 11/23)
<img width="1920" height="1080" alt="jellyfish-milestone-2" src="https://github.com/user-attachments/assets/110dafd9-842c-4657-8581-4d405fc69faf" />


<img width="1962" height="1612" alt="image" src="https://github.com/user-attachments/assets/ceb0f7d3-943e-49cf-87b1-8417e939eb18" />

Worked on a node setup for creating a shell around any object, and scattering transparent brush strokes to create a glow-y / bloom effect. The yellow highlight also adjusts relative to the camera perspective.

<img width="1086" height="1174" alt="image" src="https://github.com/user-attachments/assets/faf82a6d-2cd3-4785-ad8a-fb62172416ad" />

New jellyfish design: 
<img width="812" height="1334" alt="image" src="https://github.com/user-attachments/assets/e110739d-4e4e-4d5a-a993-def59eaad6e0" />
The base is made up of these bulbs:
<img width="846" height="1174" alt="image" src="https://github.com/user-attachments/assets/31d2cf2a-64c4-418f-aa56-503318dd1e2c" />
The bulbs are made up of these leaves:
<img width="820" height="1220" alt="image" src="https://github.com/user-attachments/assets/bed7ce29-b81a-4971-bd47-b50834b9a872" />


I also experimented with cloth simulation for brush strokes, which I plan to add to whiskers of the jellyfish:
<img width="760" height="602" alt="image" src="https://github.com/user-attachments/assets/36b307c1-5b07-4be5-a2f4-e90ea32c536c" />
<img width="712" height="858" alt="image" src="https://github.com/user-attachments/assets/d7304d22-5872-4fdd-b141-5836f34a385a" />
<img width="578" height="892" alt="image" src="https://github.com/user-attachments/assets/4e3e304b-5122-4ab1-a2b2-13d5cb326227" />



## Final submission: procedural electricity + final composited jellyfish (due 11/30)

<img width="720" height="405" alt="jellyfish_web_sm" src="https://github.com/user-attachments/assets/73f42a11-69be-4cff-b800-4b8d03cd3f79" />


Before and after composition:

<img width="1920" height="1080" alt="render1" src="https://github.com/user-attachments/assets/01499437-94e9-4180-af7b-43603c4dd8ac" />
<img width="1920" height="1080" alt="render1_nocomp" src="https://github.com/user-attachments/assets/84bf9b71-9ca0-4c67-9d3c-8ec9e2294fd3" />

