import Stats from 'stats.js';
import { mat4 } from 'wgpu-matrix';

import { initWebGPU, Renderer } from './renderer';
import { CloudsRenderer } from './renderers/clouds';

import { setupLoaders, Scene } from './stage/scene';
import { Lights } from './stage/lights';
import { Camera } from './stage/camera';
import { Stage } from './stage/stage';

import { setupGui } from './renderers/parameters';

await initWebGPU();
setupLoaders();
setupGui();

let scene = new Scene();
//await scene.loadGltf('./scenes/sponza/Sponza.gltf');
const deg = (d: number) => d * Math.PI / 180;
const s = 0.25;
const transform = mat4.identity();
mat4.translate(transform, [0, 0, 0], transform);
mat4.rotateY(transform, deg(-45), transform);
mat4.rotateZ(transform, deg(15), transform);
mat4.scale(transform, [s, s, s], transform);

await scene.loadGltf('./scenes/ship/scene.gltf', transform);

const camera = new Camera();
const lights = new Lights(camera);

const stats = new Stats();
stats.showPanel(0);
document.body.appendChild(stats.dom);

const stage = new Stage(scene, lights, camera, stats);

var renderer: Renderer | undefined;

function setRenderer() {
    renderer?.stop();
    renderer = new CloudsRenderer(stage);
}

setRenderer();