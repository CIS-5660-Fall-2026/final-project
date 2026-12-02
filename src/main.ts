import * as THREE from 'three';
import { Engine, Ticks, UiTicks } from './engine';
import { Ground } from './ground';
import { Segment } from './segment';
import { Creature } from './creature';
import { genElipse, genRectangle, genRock, genSegment, spawnSegment } from './systems/limbgen';
import { CreatureGenerator } from './creatures/creaturegen';
import { genTerrain, Terrain } from './terrain';
import bgVert from './shaders/bg-vert.glsl?raw';
import bgFrag from './shaders/bg-frag.glsl?raw';

async function main() {
  const engine = await Engine.create();
  const sceneDemo = new ExampleLevel(engine);
  sceneDemo.init();
  engine.miscTicksUi.add(sceneDemo);
  engine.miscTicks.add(sceneDemo);
  engine.start();
}

class ExampleLevel implements UiTicks, Ticks {
  public dontTick: boolean;
  constructor(private engine: Engine) {}
  init() {
    const engine = this.engine;
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: bgVert,
        fragmentShader: bgFrag,
        depthWrite: false,
      }),
    );
    bg.frustumCulled = false;
    engine.scene.add(bg);

    engine.add(genTerrain(engine));

    const cloudClusters = 10;
    const cloudColors = [0xffffff, 0xf3f7fb, 0xe8eff6, 0xf7f9fc];
    for (let c = 0; c < cloudClusters; c++) {
      const cx = -28 + (c / (cloudClusters - 1)) * 56 + (Math.random() - 0.5) * 4;
      const cy = 12.5 + (Math.random() - 0.5) * 3.5 - Math.random()*Math.random()*6;
      const puffs = 4 + Math.floor(Math.random() * 5);
      for (let p = 0; p < puffs; p++) {
        const t = puffs > 1 ? p / (puffs - 1) - 0.5 : 0;
        const size = (1.1 - Math.abs(t) * 0.7) * (0.9 + Math.random() * 1.4);
        engine.add(
          new Ground(engine, {
            shape: genRock({
              size,
              roundness: 0.65 + Math.random() * 0.35,
              thickness: 0.55 + Math.random() * 0.4,
            }),
            x: cx + t * (2.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 0.6,
            y: cy + (1 - Math.abs(t) * 2) * 0.4 + (Math.random() - 0.5) * 0.7,
            rotation: (Math.random() - 0.5) * 0.4,
            color: cloudColors[Math.floor(Math.random() * cloudColors.length)],
          }),
        );
      }
    }

    const cgen = new CreatureGenerator(engine);
    cgen.create({ x: 0, y: 0 });
    // Rectangle
    engine.add(
      new Segment(engine, {
        x: 3,
        y: 2,
        shape: { type: 'rect', width: 1.5, height: 0.6 },
        color: 0xd9534f,
      }),
    );

    // Triangle
    engine.add(
      new Segment(engine, {
        x: -3,
        y: 2,
        shape: {
          type: 'polygon',
          vertices: [
            [0, 0.8],
            [-0.7, -0.4],
            [0.7, -0.4],
          ],
        },
        color: 0xf2991f,
      }),
    );
  }

  public update(dt: number) {
    if (this.engine.inputs.justPressed('1')) {
      const seg = spawnSegment(this.engine, this.engine.inputs.mouseWorld(), genRectangle());
      this.engine.drag.tryGrab(seg.rigidBody);
    }
    if (this.engine.inputs.justPressed('2')) {
      const seg = spawnSegment(this.engine, this.engine.inputs.mouseWorld(), genElipse());
      this.engine.drag.tryGrab(seg.rigidBody);
    }
    if (this.engine.inputs.justPressed('3')) {
      const seg = spawnSegment(this.engine, this.engine.inputs.mouseWorld(), genRock());
      this.engine.drag.tryGrab(seg.rigidBody);
    }
    if (this.engine.inputs.justPressed('4')) {
      const seg = spawnSegment(
        this.engine,
        this.engine.inputs.mouseWorld(),
        genSegment(this.engine.gui.segmentTraits),
      );
      this.engine.drag.tryGrab(seg.rigidBody);
    }
    if (this.engine.inputs.justPressed('5')) {
      const cgen = new CreatureGenerator(this.engine);
      cgen.create(this.engine.inputs.mouseWorld());
    }
    if (this.engine.inputs.justPressed('6')) {
      const cgen = new CreatureGenerator(this.engine);
      const { body, legs, colors } = this.engine.gui.creatureTraits;
      cgen.create(
        this.engine.inputs.mouseWorld(),
        {
          angle: body.angle,
          size: body.size,
          legCount: body.legCount,
          legDown: body.legDown,
          segments: {
            thickness: body.thickness,
            roundness: body.roundness,
            grunge: body.grunge,
            symmetry: body.symmetry,
            warp: body.warp,
          },
        },
        {
          thickness: legs.thickness,
          placementCurve: legs.placementCurve,
          groundDistance: legs.groundDistance,
          segAmount: legs.segAmount,
          segments: {
            roundness: legs.roundness,
            grunge: legs.grunge,
            symmetry: legs.symmetry,
            warp: legs.warp,
          },
        },
        undefined,
        colors,
      );
    }
  }

  public fixedUpdate(dt: number) {}
}
main();
