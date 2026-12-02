import * as T from './vendor/three.module.js';
import { random } from './track.js';
import { createGradientNoise } from './noise.js';

// Procedural textures
export function createSurfaceMaterials(renderer) {
  function texture(kind) {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(size, size);
    const rng = random(kind + ':grain');
    const noise = createGradientNoise(kind + ':mottle');
    function tile(u, v, period) {
      const a = noise(u * period, v * period);
      const b = noise((u - 1) * period, v * period);
      const c = noise(u * period, (v - 1) * period);
      const d = noise((u - 1) * period, (v - 1) * period);
      const x = u * u * u * (u * (u * 6 - 15) + 10);
      const y = v * v * v * (v * (v * 6 - 15) + 10);
      return (a * (1 - x) + b * x) * (1 - y) + (c * (1 - x) + d * x) * y;
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const broad = tile(u, v, 4);
        const fine = tile(u, v, 22);
        const grain = rng() - 0.5;
        const value =
          kind === 'asphalt'
            ? 190 + broad * 24 + fine * 13 + grain * 29
            : kind === 'snow'
              ? 224 +
                broad * 22 +
                fine * 15 +
                grain * 17 +
                Math.sin((u * 12 + v * 4) * Math.PI * 2 + broad * 3) * 6
              : 239 + broad * 17 + fine * 7 + grain * 11;
        const i = (y * size + x) * 4;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    const result = new T.CanvasTexture(canvas);
    result.wrapS = result.wrapT = T.RepeatWrapping;
    result.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    result.colorSpace = T.SRGBColorSpace;
    return result;
  }
  const asphalt = texture('asphalt');
  asphalt.repeat.set(0.25, 1.25);
  const soil = texture('ground');
  soil.repeat.set(0.06, 0.06);
  const snow = texture('snow');
  snow.repeat.set(0.09, 0.09);
  const road = new T.MeshStandardMaterial({
    color: 0x646966,
    map: asphalt,
    bumpMap: asphalt,
    bumpScale: 0.012,
    roughness: 0.88,
    metalness: 0,
    side: T.DoubleSide,
  });
  road.userData.shared = true;
  road.userData.surface = true;
  function terrain(style) {
    const snowy = style === 'snow';
    const material = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: snowy ? snow : soil,
      vertexColors: true,
      bumpMap: snowy ? snow : null,
      bumpScale: snowy ? 0.24 : 0,
      roughness: snowy ? 0.88 : 0.97,
      metalness: 0,
      side: T.DoubleSide,
    });
    material.userData.surface = true;
    material.userData.snow = snowy;
    return material;
  }
  function setEnabled(root, enabled) {
    root.traverse((object) => {
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];
      for (const material of materials) {
        if (!material?.userData.surface) {
          continue;
        }
        const base = material === road ? asphalt : material.userData.snow ? snow : soil;
        material.map = enabled ? base : null;
        material.bumpMap =
          enabled && (material === road || material.userData.snow) ? base : null;
        material.needsUpdate = true;
      }
    });
  }
  return {
    road,
    terrain,
    setEnabled,
    textures: new Set([asphalt, soil, snow]),
  };
}
