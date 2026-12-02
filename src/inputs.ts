import { Camera, Vector3 } from 'three';
import { Engine, UiTicks } from './engine';

export class InputManager {
  private mouse = new Vector3();
  private mouseRaw = new Vector3();
  cameraPosition = new Vector3();

  private keysHeld: Set<string> = new Set<string>();
  private keysJustPressed: Set<string> = new Set<string>();
  private keysJustReleased: Set<string> = new Set<string>();

  private keyJustPressedFixed: Set<string> = new Set<string>();
  private keyJustReleasedFixed: Set<string> = new Set<string>();

  justPressedFixed(e: string): boolean {
    return this.keyJustPressedFixed.has(e);
  }

  justReleasedFixed(e: string): boolean {
    return this.keyJustReleasedFixed.has(e);
  }

  justPressed(e: string): boolean {
    return this.keysJustPressed.has(e);
  }
  down(e: string): boolean {
    return this.keysHeld.has(e);
  }
  justReleased(e: string): boolean {
    return this.keysJustReleased.has(e);
  }
  mouseWorld(): Vector3 {
    return this.mouse;
  }
  mouseScreen(): Vector3 {
    return this.mouseRaw;
  }

  frameTick() {
    this.keysJustPressed.clear();
    this.keysJustReleased.clear();
  }

  FixedFrameTick() {
    this.keyJustPressedFixed.clear();
    this.keyJustReleasedFixed.clear();
  }

  constructor(private engine: Engine) {
    this.engine.canvas.addEventListener('mousemove', (e) => {
      this.mouse
        .set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1, 0)
        .unproject(this.engine.camera);
      this.mouseRaw.set(
        (e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1,
        0,
      );
    });

    window.addEventListener('keydown', (e) => {
      if (!this.keysHeld.has(e.key.toLowerCase())) {
        this.keysJustPressed.add(e.key.toLowerCase());
        this.keyJustPressedFixed.add(e.key.toLowerCase());
      }
      this.keysHeld.add(e.key.toLowerCase());
    });

    window.addEventListener('keyup', (e) => {
      this.keysHeld.delete(e.key.toLowerCase());
      this.keysJustReleased.add(e.key.toLowerCase());
      this.keyJustReleasedFixed.add(e.key.toLowerCase());
    });

    this.engine.canvas.addEventListener('mousedown', (e) => {
      if (!this.keysHeld.has('mouse')) {
        this.keysJustPressed.add('mouse');
        this.keyJustPressedFixed.add('mouse');
      }
      this.keysHeld.add('mouse');
    });

    this.engine.canvas.addEventListener('mouseup', (e) => {
      this.keysHeld.delete('mouse');
      this.keysJustReleased.add('mouse');
      this.keyJustReleasedFixed.add('mouse');
    });
  }
}

import GUI from 'lil-gui';
import { HEAT_METRICS } from './systems/aidebug';
import { BodyTraits, LegTraits, ResolvedSegmentTraits } from './creatures/traits';
type HeatMetric = (typeof HEAT_METRICS)[number];
export class Gui {
  readonly inputs = {
    creatureNames: true,
    jointDisplay: true,
    heatmap: false,
    simulationSpeed: 1,
    heatMetric: 'mass' as HeatMetric,
    forceCompensation: true,
    ikDeltaTime: 0,
    legIK: false,
  };
  readonly segmentTraits: ResolvedSegmentTraits = {
    size: 1.0,
    thickness: 0.5,
    roundness: 0.6,
    grunge: 0.25,
    symmetry: 0.8,
    warp: 0.2,
  };
  readonly creatureTraits = {
    body: {
      angle: 'flat' as 'flat' | 'tilted',
      size: 'long' as BodyTraits['size'],
      legCount: 2 as BodyTraits['legCount'],
      legDown: 'even' as BodyTraits['legDown'],
      thickness: 0.65,
      roundness: 0.6,
      grunge: 0.15,
      symmetry: 0.8,
      warp: 0.1,
    },
    legs: {
      thickness: 'regular' as LegTraits['thickness'],
      placementCurve: 'knee' as LegTraits['placementCurve'],
      groundDistance: 2.2,
      segAmount: 3,
      roundness: 0.5,
      grunge: 0.15,
      symmetry: 0.8,
      warp: 0.1,
    },
    colors: {
      gradient: 0.8,
      randomness: 0.15,
      uniqueness: 0.25,
    },
  };
  readonly gui = new GUI();
  constructor(private engine: Engine) {
    const fdebug = this.gui.addFolder('Debug');
    fdebug.add(this.inputs, 'creatureNames').onChange(() => {
      this.engine.debug.setShowCreatures(this.inputs.creatureNames);
    });
    fdebug.add(this.inputs, 'jointDisplay').onChange(() => {
      this.engine.debug.jointDebug.setEnabled(this.inputs.jointDisplay);
    });

    const metricCheck = fdebug.add(this.inputs, 'heatmap');
    const metric = fdebug
      .add(this.inputs, 'heatMetric', HEAT_METRICS)
      .onChange((value: HeatMetric) => {
        this.engine.debug.segmentHeatmap.metric = value;
      })
      .hide();

    metricCheck.onChange(() => {
      this.engine.debug.segmentHeatmap.setEnabled(this.inputs.heatmap);
      metric.show(this.inputs.heatmap);
    });

    const fphysics = this.gui.addFolder('Physics');
    fphysics.add(this.inputs, 'simulationSpeed', 0, 2.5, 0.005);
    fphysics.add(this.inputs, 'forceCompensation');
    fphysics.add(this.inputs, 'ikDeltaTime', 0, 0.5, 0.005).onChange((v: number) => {
      for (const c of this.engine.creatures) c.ikSolver.solveDeltaTime = v;
    });
    fphysics.add(this.inputs, 'legIK').onChange((on: boolean) => {
      if (!on) {
        for (const c of this.engine.creatures) c.ikSolver.clearLegTargets();
      }
    });

    const fseg = this.gui.addFolder('Segment Gen (press 4)');
    fseg.add(this.segmentTraits, 'size', 0.2, 2.5, 0.05);
    fseg.add(this.segmentTraits, 'thickness', 0, 1, 0.01);
    fseg.add(this.segmentTraits, 'roundness', 0, 1, 0.01);
    fseg.add(this.segmentTraits, 'grunge', 0, 1, 0.01);
    fseg.add(this.segmentTraits, 'symmetry', 0, 1, 0.01);
    fseg.add(this.segmentTraits, 'warp', 0, 1, 0.01);

    const fcreature = this.gui.addFolder('Creature Gen (press 6)');
    const fbody = fcreature.addFolder('Body');
    fbody.add(this.creatureTraits.body, 'angle', ['flat', 'tilted']);
    fbody.add(this.creatureTraits.body, 'size', ['small', 'big', 'long']);
    fbody.add(this.creatureTraits.body, 'legCount', [2, 4, 6, 8]);
    fbody.add(this.creatureTraits.body, 'legDown', ['even', 'wide', 'out', 'close', 'random']);
    fbody.add(this.creatureTraits.body, 'thickness', 0, 1, 0.01);
    fbody.add(this.creatureTraits.body, 'roundness', 0, 1, 0.01);
    fbody.add(this.creatureTraits.body, 'grunge', 0, 1, 0.01);
    fbody.add(this.creatureTraits.body, 'symmetry', 0, 1, 0.01);
    fbody.add(this.creatureTraits.body, 'warp', 0, 1, 0.01);

    const flegs = fcreature.addFolder('Legs');
    flegs.add(this.creatureTraits.legs, 'thickness', ['random', 'regular', 'skinny', 'tapered']);
    flegs.add(this.creatureTraits.legs, 'placementCurve', [
      'straight',
      'round',
      'knee',
      'storkknee',
      'random',
    ]);
    flegs.add(this.creatureTraits.legs, 'groundDistance', 0.5, 6, 0.1);
    flegs.add(this.creatureTraits.legs, 'segAmount', 1, 8, 1);
    flegs.add(this.creatureTraits.legs, 'roundness', 0, 1, 0.01);
    flegs.add(this.creatureTraits.legs, 'grunge', 0, 1, 0.01);
    flegs.add(this.creatureTraits.legs, 'symmetry', 0, 1, 0.01);
    flegs.add(this.creatureTraits.legs, 'warp', 0, 1, 0.01);

    const fcolors = fcreature.addFolder('Colors');
    fcolors.add(this.creatureTraits.colors, 'gradient', 0, 1, 0.01);
    fcolors.add(this.creatureTraits.colors, 'randomness', 0, 1, 0.01);
    fcolors.add(this.creatureTraits.colors, 'uniqueness', 0, 1, 0.01);
  }
}

export class CameraControl implements UiTicks {
  dontTick: boolean;
  private origin: Vector3;
  position: Vector3 = new Vector3();
  readonly VIEW_HEIGHT = 10;

  // Zoom: >1 zooms in, <1 zooms out
  zoom = 1;
  private targetZoom = 1;
  readonly MIN_ZOOM = 0.25;
  readonly MAX_ZOOM = 6;
  readonly ZOOM_SENSITIVITY = 0.001;
  readonly ZOOM_SMOOTHING = 12;

  constructor(private engine: Engine) {
    this.engine.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault(); // stop page scroll
        this.targetZoom *= Math.exp(-e.deltaY * this.ZOOM_SENSITIVITY);
        this.targetZoom = Math.min(this.MAX_ZOOM, Math.max(this.MIN_ZOOM, this.targetZoom));
      },
      { passive: false },
    );
  }

  projectCamera() {
    const aspect = window.innerWidth / window.innerHeight;
    const viewHeight = this.VIEW_HEIGHT / this.zoom;
    this.engine.camera.left = (-viewHeight * aspect) / 2 + this.position.x;
    this.engine.camera.right = (viewHeight * aspect) / 2 + this.position.x;
    this.engine.camera.top = viewHeight / 2 + this.position.y;
    this.engine.camera.bottom = -viewHeight / 2 + this.position.y;
    this.engine.camera.updateProjectionMatrix();

    // Keep the world-space mouse correct while zooming/panning without mouse movement
    this.engine.inputs
      .mouseWorld()
      .copy(this.engine.inputs.mouseScreen())
      .unproject(this.engine.camera);
  }

  // 0 = pan reach stays constant in world units (recommended)
  // 1 = reach shrinks with zoom (the old, broken behavior)
  readonly PAN_ZOOM_INFLUENCE = 0;

  update(dt: number) {
    // Smooth zoom (exponential, frame-rate independent)
    this.zoom += (this.targetZoom - this.zoom) * (1 - Math.exp(-this.ZOOM_SMOOTHING * dt));

    // Pan reach: independent of zoom by default
    const panHeight = this.VIEW_HEIGHT / Math.pow(this.zoom, this.PAN_ZOOM_INFLUENCE);

    const mscrn = this.engine.inputs.mouseScreen();
    const aspect = window.innerWidth / window.innerHeight;

    const mx = mscrn.x;
    const my = mscrn.y;

    const influence = (v: number) => {
      const a = Math.max(0, (Math.abs(v) - 0.55) / 0.75);
      return Math.sign(v) * a * a;
    };

    let target = new Vector3(
      influence(mx) * panHeight * aspect * 0.5,
      influence(my) * panHeight * 0.5,
      0,
    );

    let originFactor = 1 / (1 + this.position.length() * 0.05);
    if (this.engine.inputs.down('v')) {
      originFactor = 1;
      target = new Vector3(mx * panHeight * aspect * 0.5, my * panHeight * 0.5, 0);
    }

    const speed = 1.5 * originFactor;
    const alpha = 1 - Math.exp(-speed * dt);

    this.position.lerp(target, alpha);

    this.projectCamera();
  }
}
