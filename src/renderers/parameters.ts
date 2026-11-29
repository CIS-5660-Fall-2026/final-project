import GUI from 'lil-gui';
import { device } from '../renderer';

export const cloudParams = {
    dotScale: 10.0,
    highlightColor: '#7b8989',
    shadowColor: '#34321b',
    extinction: 0.3,
    densityLow: 0.42,
    densityHigh: 0.62,
};

export const meshParams = {
    dotScale: 7.0,
    highlightColor: '#e6fefe',
    shadowColor: '#34321b',
    lightX: -0.05,
    lightY: 0.65,
    lightZ: -0.15,
};

export const sceneParams = {
    backgroundColor: '#34321b',
};

export const planeParams = {
    visible: true,
    height: -1.0,
    highlightColor: '#2a2d3c',
    shadowColor: '#07090e',
};

const PARAMS_FLOATS = 36;
export const PARAMS_BYTES = PARAMS_FLOATS * 4;

const packed = new Float32Array(PARAMS_FLOATS);

export function hexToRgb(hex: string): [number, number, number] {
    const n = parseInt(hex.replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function packColor(offset: number, hex: string) {
    const [r, g, b] = hexToRgb(hex);
    packed[offset] = r;
    packed[offset + 1] = g;
    packed[offset + 2] = b;
    packed[offset + 3] = 1;
}

export function writeParams(buffer: GPUBuffer) {
    const c = cloudParams;
    const m = meshParams;

    // clouds
    packColor(0, c.highlightColor);
    packColor(4, c.shadowColor);
    packed[8] = c.dotScale;
    packed[9] = c.extinction;
    packed[10] = c.densityLow;
    packed[11] = Math.max(c.densityHigh, c.densityLow + 0.01);

    // mesh
    packColor(12, m.highlightColor);
    packColor(16, m.shadowColor);
    packed[20] = m.lightX;
    packed[21] = m.lightY;
    packed[22] = m.lightZ;
    packed[23] = 0;
    packed[24] = m.dotScale;

    // plane
    packColor(28, planeParams.highlightColor);
    packColor(32, planeParams.shadowColor);

    device.queue.writeBuffer(buffer, 0, packed);
}

export function setupGui() {
    const gui = new GUI();

    const clouds = gui.addFolder('Clouds');
    clouds.add(cloudParams, 'dotScale', 2, 40, 0.5).name('Dot Size');
    clouds.add(cloudParams, 'extinction', 0.05, 1.0, 0.01);
    clouds.add(cloudParams, 'densityLow', 0.0, 1.0, 0.01).name('Coverage');
    clouds.add(cloudParams, 'densityHigh', 0.0, 1.0, 0.01).name('Thickness');
    clouds.addColor(cloudParams, 'highlightColor').name('Cloud Highlight');
    clouds.addColor(cloudParams, 'shadowColor').name('Cloud Shadow');
    clouds.open();

    const mesh = gui.addFolder('Mesh');
    mesh.add(meshParams, 'dotScale', 2, 40, 0.5);
    mesh.addColor(meshParams, 'highlightColor').name('Mesh Highlight');
    mesh.addColor(meshParams, 'shadowColor').name('Mesh Shadow');
    mesh.add(meshParams, 'lightX', -2, 2, 0.02);
    mesh.add(meshParams, 'lightY', -2, 2, 0.02);
    mesh.add(meshParams, 'lightZ', -2, 2, 0.02);
    mesh.open();

    const plane = gui.addFolder('Plane');
    plane.add(planeParams, 'visible').name('Visible');
    plane.add(planeParams, 'height', -50, 50, 0.1).name('Height');
    plane.addColor(planeParams, 'highlightColor').name('Highlight');
    plane.addColor(planeParams, 'shadowColor').name('Shadow');
    plane.open();

    const scene = gui.addFolder('Scene');
    scene.addColor(sceneParams, 'backgroundColor').name('Background');
    scene.open();

    return gui;
}