# Paperworld: A Procedural Origami Landscape

**CIS 5660 Final Project**  
**Ximing Luo**

Paperworld is an interactive origami pond built with Three.js and GLSL. The flowers unfold when the camera gets close to them. All of the geometry is made in code, so there are no imported models.

[Live demo](https://ximingluo.com/final-project/) | [Slides](https://docs.google.com/presentation/d/1VQTsqKXS1vyUPtsla2Hy_Hz6V7xown3u/present?usp=sharing) | [Design doc](docs/design_doc.md) | [Milestones](docs/milestones.md)

![A paper crane flying over the pond at golden hour](assets/final_crane.gif)

Run it with `npm install` and then `npm run dev`.

Drag to look around, scroll to zoom, and hold W A S D or the arrow keys to glide over the water. With the fly box on, A and D turn the crane and W and S climb and dive.

## Final Results

![The pond at golden hour with the controls panel](assets/final_app.jpg)

Every model in the scene is a list of points joined into triangles. One helper function turns that list into a paper sheet and marks the fold edges and the cut edges so the shader can draw them.

### Flowers

Each flower starts flat as a Yoshimura bloom pattern, which is a center polygon with a wedge of split rhombi on each side. A bar and hinge solver folds the pattern in 24 steps and saves every pose. The fold slider blends between the saved poses. Flowers stay closed when the camera is far away and unfold as it gets close.

![The camera moving toward a closed flower that unfolds as it gets near](assets/final_approach.gif)

Fold slider at 0, 0.5, and 1.

![A flower as a flat sheet, half folded, and closed](assets/final_fold.jpg)

### Water

An open flower has ripples around it. The ripples are 8 polygon rings with one side per petal, and every other ring is raised to make pleats. The koi leave the same kind of rings behind them.

![The camera gliding across the pond while flowers open](assets/final_glide.gif)

### Lily pads, koi, and the shore

A lily pad is a fan of 10 segments with a gap for the notch. A koi is only 12 points. It has a body folded along the spine, two fins, and a tail that swings. Rocks are domes with 6 sides, and the seed shifts every point. Trees are stacks of pleated cones and reeds are blades folded down the middle.

![Folded trees on the hills and reeds at the edge of the water](assets/final_shore.jpg)

### Crane

The crane is based on the traditional crane crease pattern. Its 17 points are measured from that pattern, using the side of the paper as 1. The middle of the sheet becomes the peak on its back. Each wing is a kite that hinges on one side of the peak, and the neck and tail are folded blades that meet underneath. Turning on the fly box lets you fly it.

![The paper crane from the side, front, and top](assets/final_crane.jpg)

### Sky

The sun is a pleated disc with 16 rays and the moon is a crescent with a ridge down the middle. The clouds are rows of the same domes as the rocks. Each of them has a dark copy behind it as a shadow. The sun and moon cross the sky on their own, and the flowers close at night.

![The sun setting, the flowers closing under the moon, and the sun rising again](assets/final_day.gif)

Dawn, noon, golden hour, dusk, and night.

![The same view at five times of day](assets/final_time.jpg)

A cloud passing in front of the sun and the moon.

![A cloud passing in front of the folded sun and the folded moon](assets/final_sky.jpg)

### Paper shader

The shader lights each flat face and lets some light through from the back, so petals glow when the sun is behind them. It also adds grain, dark fold lines, and light cut edges. Paper weight at 0 and 1.

![The same flower as thin glowing paper and as thick dark paper](assets/final_paper.jpg)

Tilt shift at 0 and 1.

![The same view sharp and with the top and bottom blurred](assets/final_tilt.jpg)

### Seeds

The seed places everything in the pond.

![Three ponds from three seeds](assets/final_seeds.jpg)

## Post Mortem

Overall the project went well and I met the main goals from my proposal. I wanted a fully procedural paper world where origami flowers unfold as the camera gets close. The flowers are built from a crease pattern and open when the camera or the crane comes near, seeds and sliders give different ponds, and the paper shader shows fold lines, grain, and light through thin sheets. I also got to most of my stretch goals, which were the day and night cycle, the paper sky, the trees, and the tilt shift.

Initially the plan was to fold each flower by turning its faces around the fold lines, but the bloom pattern does not fold like that, so the flowers use a small folding solver based on Origami Simulator. I was trying to avoid a solver, but it ended up being my favorite part because the flowers fold the way real paper does. The second pivot was the ground. My first version had mountains made of paper ridges, and after feedback on Milestone 1 I turned the ground into a pond. The pond gave me a reason to add ripples, koi, and lily pads, so I think the scene is better for it.

The hardest model was the crane. It looked wrong until I went back to the traditional crease pattern and measured the points from it. It is still modeled by hand, and folding it with the same solver as the flowers would be the next step.

## References

* [Bloom Patterns](https://doi.org/10.1098/rspa.2025.0299) (Wang, Lang, Howell 2025): flower crease patterns
* [Origami Simulator](https://erikdemaine.org/papers/OrigamiSimulator_Origami7/) (Ghassaei, Demaine, Gershenfeld 2018): the folding solver and the [traditional crane crease pattern](https://github.com/amandaghassaei/OrigamiSimulator/blob/main/assets/Origami/traditionalCrane.svg)
* [Real Time Approximations to Subsurface Scattering](https://developer.nvidia.com/gpugems/gpugems/part-iii-materials/chapter-16-real-time-approximations-subsurface-scattering) (GPU Gems 2004): light through thin paper
