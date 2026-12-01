import Stats from 'stats.js';
import { GUI } from 'dat.gui';

import { initWebGPU, Renderer } from './renderer';
import { NaiveRenderer } from './renderers/naive';
import { ForwardPlusRenderer } from './renderers/forward_plus';
import { ClusteredDeferredRenderer } from './renderers/clustered_deferred';

import { setupLoaders, Scene } from './stage/scene';
import { Lights } from './stage/lights';
import { Volumetrics } from './stage/volumetrics';
import { Camera } from './stage/camera';
import { Stage } from './stage/stage';

await initWebGPU();
setupLoaders();

let scene = new Scene();
await scene.loadGltf('./scenes/sponza/Sponza.gltf');

const camera = new Camera();
const lights = new Lights(camera);
const volumetrics = new Volumetrics(camera, lights);

const stats = new Stats();
stats.showPanel(0);
document.body.appendChild(stats.dom);

const gui = new GUI();
gui.add(lights, 'numLights').min(1).max(Lights.maxNumLights).step(1).onChange(() => {
    lights.updateLightSetUniformNumLights();
    renderer?.resetTiming();
});

const stage = new Stage(scene, lights, volumetrics, camera, stats);

var renderer: Renderer | undefined;

function setRenderer(mode: string) {
    renderer?.stop();

    switch (mode) {
        case renderModes.naive:
            renderer = new NaiveRenderer(stage);
            break;
        case renderModes.forwardPlus:
            renderer = new ForwardPlusRenderer(stage);
            break;
        case renderModes.clusteredDeferred:
            renderer = new ClusteredDeferredRenderer(stage);
            break;
    }
}

const renderModes = { naive: 'naive', forwardPlus: 'forward+', clusteredDeferred: 'clustered deferred' };
let renderModeController = gui.add({ mode: renderModes.forwardPlus }, 'mode', renderModes);
renderModeController.onChange(setRenderer);

// Volumetric fog controls
const volumeUniforms = volumetrics.uniforms;
const resetTiming = () => renderer?.resetTiming();

const fogFolder = gui.addFolder('volumetric fog');
fogFolder.open();

const noiseFolder = fogFolder.addFolder('noise');
noiseFolder.open();
noiseFolder.add(volumeUniforms, 'densityScale', 0.0, 300.0, 1.0).name('density scale').onChange(resetTiming);
noiseFolder.add(volumeUniforms, 'noiseFreq', 0.05, 3.0, 0.01).name('frequency').onChange(resetTiming);
noiseFolder.add(volumeUniforms, 'octaveCount', 1, 10, 1).name('octaves').onChange(resetTiming);
noiseFolder.add(volumetrics, 'animationSpeed', 0.0, 3.0, 0.01).name('animation speed');

// smoothstep is undefined when low >= high, so we keep the two at least one step apart
const densityLowController = noiseFolder.add(volumeUniforms, 'densityLow', -0.5, 0.8, 0.01).name('density low');
const densityHighController = noiseFolder.add(volumeUniforms, 'densityHigh', -0.5, 0.8, 0.01).name('density high');

densityLowController.onChange((low: number) => {
    if (volumeUniforms.densityHigh < low + 0.01) {
        volumeUniforms.densityHigh = low + 0.01;
        densityHighController.updateDisplay();
    }
    resetTiming();
});

densityHighController.onChange((high: number) => {
    if (volumeUniforms.densityLow > high - 0.01) {
        volumeUniforms.densityLow = high - 0.01;
        densityLowController.updateDisplay();
    }
    resetTiming();
});

const mediaFolder = fogFolder.addFolder('media');
mediaFolder.open();
mediaFolder.add(volumeUniforms, 'scattering', 0.0, 0.2, 0.001).onChange(resetTiming);
mediaFolder.add(volumeUniforms, 'absorption', 0.0, 0.1, 0.001).onChange(resetTiming);
mediaFolder.add(volumeUniforms, 'phaseG', -0.95, 0.95, 0.01).name('phase g').onChange(resetTiming);

const gridFolder = fogFolder.addFolder('froxel grid');
gridFolder.add(volumeUniforms, 'volumeNearZ', 0.1, 5.0, 0.01).name('near z').onChange(resetTiming);
gridFolder.add(volumeUniforms, 'volumeFarZ', 10.0, 100.0, 1.0).name('far z').onChange(resetTiming);
gridFolder.add(volumeUniforms, 'distributionExponent', 0.25, 3.0, 0.01).name('slice exponent').onChange(resetTiming);

const lightingFolder = gui.addFolder('lighting');
lightingFolder.open();
lightingFolder.add(volumeUniforms, 'exposure', 0.1, 8.0, 0.01);

// Our color pickers store "#rrggbb" strings, while our color uniforms are in [0, 1]
const toPickerColor = (color: Float32Array) =>
    '#' + Array.from(color, c => Math.round(c * 255).toString(16).padStart(2, '0')).join('');

// A NaN here would get stuck in the fog's temporal history, so we set unparseable channels to 0
const fromPickerColor = (hex: string) =>
    Float32Array.from([1, 3, 5], i => (parseInt(hex.slice(i, i + 2), 16) || 0) / 255);

const pickerColors = {
    ambient: toPickerColor(volumeUniforms.ambientLightColor),
    sun: toPickerColor(volumeUniforms.sunColor)
};

// Ambient light color
lightingFolder.addColor(pickerColors, 'ambient').name('sky ambient').onChange(() => {
    volumeUniforms.ambientLightColor = fromPickerColor(pickerColors.ambient);
});

lightingFolder.add(volumetrics, 'pointLightsEnabled').name('point lights').onChange(() => {
    volumetrics.updatePointLights();
    resetTiming();
});
lightingFolder.add(volumetrics, 'pointLightIntensity', 0.0, 4.0, 0.01).name('point light intensity')
    .onChange(() => volumetrics.updatePointLights());

lightingFolder.add(volumeUniforms, 'sunIntensity', 0.0, 5.0, 0.01).name('sun intensity');
lightingFolder.add(volumeUniforms, 'fogSunScale', 0.0, 10.0, 0.01).name('sun fog scale');
lightingFolder.add(volumeUniforms, 'sunShadowStrength', 0.0, 1.0, 0.01).name('sun shadow strength');
lightingFolder.add(volumetrics, 'sunAzimuthDegrees', 0, 360, 1).name('sun azimuth')
    .onChange(() => volumetrics.updateSunDirection());
lightingFolder.add(volumetrics, 'sunElevationDegrees', 1, 90, 1).name('sun elevation')
    .onChange(() => volumetrics.updateSunDirection());

// Direct light color
lightingFolder.addColor(pickerColors, 'sun').name('sun color').onChange(() => {
    volumeUniforms.sunColor = fromPickerColor(pickerColors.sun);
});

setRenderer(renderModeController.getValue());
