import * as THREE from 'three';
import RAPIER from '@dimforge/rapier2d-compat';
import { Entity, flat } from './entity';
import type { Engine } from './engine';
import { Layer, groups } from './physics';
import terrainfrag from './shaders/terrain-frag.glsl?raw';
import { SimplexNoise } from 'three/examples/jsm/Addons.js';

export class Terrain extends Entity {
  constructor(
    engine: Engine,
    x: number, // world position of terrain center (x)
    y: number, // world y of the baseline (height 0)
    width: number,
    heightFn: (x: number) => number, // x in local space, [-width/2, width/2]
    samples = 200,
    depth = 20, // how far the fill extends below the baseline (visual only)
    color: THREE.ColorRepresentation = 0x555b66,
  ) {
    super(engine);

    // sample the function at evenly spaced points
    const heights = new Float32Array(samples + 1);
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= samples; i++) {
      const lx = -width / 2 + (i / samples) * width;
      const h = heightFn(lx);
      heights[i] = h;
      pts.push(new THREE.Vector2(lx, h));
    }

    // visual: closed polygon (non-convex is fine, ShapeGeometry triangulates it)
    const shape = new THREE.Shape([
      new THREE.Vector2(-width / 2, -depth),
      ...pts,
      new THREE.Vector2(width / 2, -depth),
    ]);

    // in Terrain, after computing `heights` (Float32Array of samples + 1)
    const heightTex = new THREE.DataTexture(
      heights,
      samples + 1,
      1,
      THREE.RedFormat,
      THREE.FloatType,
    );
    heightTex.minFilter = THREE.LinearFilter;
    heightTex.magFilter = THREE.LinearFilter;
    heightTex.wrapS = heightTex.wrapT = THREE.ClampToEdgeWrapping;
    heightTex.needsUpdate = true;

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uHeights: { value: heightTex },
        uCount: { value: samples + 1 },
        uWidth: { value: width },
        uGrass: { value: new THREE.Color(0x5fae4a) },
        uDirt: { value: new THREE.Color(0x7a5a3a) },
        uDeep: { value: new THREE.Color(0x2a2430) },
      },
      vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv; // local x,y in world units, NOT 0..1
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
      fragmentShader: /* glsl */ terrainfrag,
    });

    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    mesh.position.z = 0.05;
    this.addMesh(mesh);

    this.dontTick = true; // static, no sync needed
    this.graphics.position.set(x, y, 0);

    this.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y));
    this.createCollider(
      // scale.x = total width, scale.y = multiplier on the heights
      RAPIER.ColliderDesc.heightfield(heights, new RAPIER.Vector2(width, 1)).setCollisionGroups(
        groups(Layer.GROUND, 0xffff),
      ),
    );
  }
}

const noise = new SimplexNoise();

function terrainHeight(x: number): number {
  const right = 6 + Math.random()
  return (
    -Math.max(0.3,noise.noise(x * 0.05, 0) * 4) +
    Math.max(0.,noise.noise(x * 0.4, 0) * 0.3) +
    0.1*(Math.abs(x-right)+x-right)
  );
}

export function genTerrain(engine : Engine) : Terrain{

  return new Terrain(engine, 0, -4, 70, terrainHeight, 40);
}