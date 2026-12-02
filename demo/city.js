import * as T from './vendor/three.module.js';
import { random, distanceToTrack } from './track.js';
export const CITY_SPACING = 54;

// Building placement
export function planCity(track, surface) {
  const rng = random(track.seed + ':city-lots');
  const spacing = CITY_SPACING;
  const extent = surface.islandRadius * 0.83;
  const buildings = [];
  for (let z = -Math.floor(extent / spacing) * spacing; z <= extent; z += spacing) {
    for (let x = -Math.floor(extent / spacing) * spacing; x <= extent; x += spacing) {
      const field = track.landscape.cityAt(x, z);
      const occupied = rng() < field.density;
      const width = 24 + rng() * 18;
      const depth = 24 + rng() * 18;
      const footprint = Math.hypot(width + 4, depth + 4) / 2;
      if (
        !occupied ||
        surface.coastEdgeAt(x, z) > 0.79 ||
        distanceToTrack(
          {
            x,
            z,
          },
          track
        ) <
          track.width / 2 + 13 + footprint
      ) {
        continue;
      }
      const corners = [-1, 1].flatMap((a) =>
        [-1, 1].map((b) => ({
          x: x + a * (width / 2 + 2),
          z: z + b * (depth / 2 + 2),
        }))
      );
      if (corners.some((p) => surface.coastEdgeAt(p.x, p.z) > 0.83)) {
        continue;
      }
      const heights = corners.map((p) => surface.heightAt(p.x, p.z));
      heights.push(surface.heightAt(x, z));
      const bottom = Math.min(...heights) - 0.8;
      const top = Math.max(...heights) + 0.5;
      if (top - bottom > 7 || surface.normalAt(x, z).y < 0.94) {
        continue;
      }
      const floors = 3 + Math.floor(field.height ** 2 * 38);
      buildings.push({
        x,
        z,
        width,
        depth,
        bottom,
        base: top,
        height: floors * 3.2,
        density: field.density,
        heightNoise: field.height,
        tone: rng(),
      });
    }
  }
  return buildings;
}

// Building geometry
export function buildCity(track, surface) {
  const lots = planCity(track, surface);
  const group = new T.Group();
  group.name = 'city';

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#bfc5c9';
  ctx.fillRect(0, 0, 256, 256);
  const rng = random(track.seed + ':city-windows');
  for (let row = 0; row < 4; row++) {
    ctx.fillStyle = '#8b969d';
    ctx.fillRect(0, row * 64 + 60, 256, 4);
    for (let col = 0; col < 4; col++) {
      const x = col * 64 + 9;
      const y = row * 64 + 8;
      ctx.fillStyle = '#56616a';
      ctx.fillRect(x - 3, y - 3, 49, 47);
      ctx.fillStyle =
        rng() < 0.16
          ? '#ecd49a'
          : ['#29485e', '#3b647d', '#537f94'][Math.floor(rng() * 3)];
      ctx.fillRect(x, y, 43, 41);
      ctx.fillStyle = 'rgba(210,235,244,.35)';
      ctx.fillRect(x + 3, y + 2, 6, 35);
      ctx.fillStyle = '#929ea6';
      ctx.fillRect(x + 20, y, 2, 41);
      ctx.fillRect(x, y + 20, 43, 2);
      ctx.fillStyle = '#d8dbd8';
      ctx.fillRect(x - 3, y + 42, 49, 3);
    }
  }
  const facade = new T.CanvasTexture(canvas);
  facade.colorSpace = T.SRGBColorSpace;
  facade.wrapS = facade.wrapT = T.RepeatWrapping;
  facade.anisotropy = 8;
  const facadeMaterial = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: facade,
    roughness: 0.65,
  });

  facadeMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
      #include <uv_vertex>
      #if defined(USE_INSTANCING) && defined(USE_MAP)
        float facadeWidth = abs(normal.x) > 0.5 ? length(instanceMatrix[2].xyz) : length(instanceMatrix[0].xyz);
        vMapUv *= vec2(facadeWidth, length(instanceMatrix[1].xyz)) / 16.0;
      #endif
    `
    );
  };
  const geometry = new T.BoxGeometry(1, 1, 1);
  const bodies = new T.InstancedMesh(geometry, facadeMaterial, lots.length);
  bodies.name = 'city-buildings';
  const foundations = new T.InstancedMesh(
    geometry,
    new T.MeshStandardMaterial({
      color: 0x788381,
      roughness: 1,
    }),
    lots.length
  );
  const roofs = new T.InstancedMesh(
    geometry,
    new T.MeshStandardMaterial({
      color: 0x8e9a9e,
      roughness: 0.9,
    }),
    lots.length
  );
  const equipment = new T.InstancedMesh(
    geometry,
    new T.MeshStandardMaterial({
      color: 0xc9d0cf,
      roughness: 0.75,
    }),
    lots.length
  );
  const dummy = new T.Object3D();
  function place(mesh, i, x, y, z, width, height, depth) {
    dummy.position.set(x, y, z);
    dummy.scale.set(width, height, depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  lots.forEach((b, i) => {
    place(
      foundations,
      i,
      b.x,
      (b.bottom + b.base) / 2,
      b.z,
      b.width + 4,
      b.base - b.bottom,
      b.depth + 4
    );
    place(bodies, i, b.x, b.base + b.height / 2, b.z, b.width, b.height, b.depth);
    bodies.setColorAt(
      i,
      new T.Color().setHSL(
        0.55 + b.tone * 0.06,
        0.08 + b.tone * 0.12,
        0.55 + b.tone * 0.25
      )
    );
    place(
      roofs,
      i,
      b.x,
      b.base + b.height + 0.45,
      b.z,
      b.width + 0.6,
      0.9,
      b.depth + 0.6
    );
    place(
      equipment,
      i,
      b.x + b.width * 0.15,
      b.base + b.height + 2.4,
      b.z,
      b.width * 0.3,
      3,
      b.depth * 0.27
    );
  });
  for (const mesh of [foundations, bodies, roofs, equipment]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
