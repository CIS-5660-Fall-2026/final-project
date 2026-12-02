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
import { ResolvedSegmentTraits } from './creatures/traits';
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
  };
  readonly segmentTraits: ResolvedSegmentTraits = {
    size: 1.0,
    thickness: 0.5,
    roundness: 0.6,
    grunge: 0.25,
    symmetry: 0.8,
    damage: 0.2,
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

    const fseg = this.gui.addFolder('Segment Gen (key 4)');
    fseg.add(this.segmentTraits, 'size', 0.2, 2.5, 0.05);
    fseg.add(this.segmentTraits, 'thickness', 0, 1, 0.01);
    fseg.add(this.segmentTraits, 'roundness', 0, 1, 0.01);
    fseg.add(this.segmentTraits, 'grunge', 0, 1, 0.01);
    fseg.add(this.segmentTraits, 'symmetry', 0, 1, 0.01);
    fseg.add(this.segmentTraits, 'damage', 0, 1, 0.01);
  }
}

export class CameraControl implements UiTicks {
  dontTick: boolean;
  private origin: Vector3;
  position: Vector3 = new Vector3();
  readonly VIEW_HEIGHT = 10;
  constructor(private engine: Engine) {}

  projectCamera() {
    const aspect = window.innerWidth / window.innerHeight;
    this.engine.camera.left = (-this.VIEW_HEIGHT * aspect) / 2 + this.position.x;
    this.engine.camera.right = (this.VIEW_HEIGHT * aspect) / 2 + this.position.x;
    this.engine.camera.top = this.VIEW_HEIGHT / 2 + this.position.y;
    this.engine.camera.bottom = -this.VIEW_HEIGHT / 2 + this.position.y;
    this.engine.camera.updateProjectionMatrix();
  }

  update(dt: number) {
    const mscrn = this.engine.inputs.mouseScreen();

    const aspect = window.innerWidth / window.innerHeight;

    const mx = mscrn.x;
    const my = mscrn.y;

    // Dead zone + nonlinear response
    const influence = (v: number) => {
      const a = Math.max(0, (Math.abs(v) - 0.55) / 0.75);
      return Math.sign(v) * a * a;
    };

    let target = new Vector3(
      influence(mx) * this.VIEW_HEIGHT * aspect * 0.5,
      influence(my) * this.VIEW_HEIGHT * 0.5,
      0,
    );

    // Stronger movement near origin
    let originFactor = 1 / (1 + this.position.length() * 0.05);
    if(this.engine.inputs.down('v')){
      originFactor = 1
      target = new Vector3(
      mx * this.VIEW_HEIGHT * aspect * 0.5,
      my * this.VIEW_HEIGHT * 0.5,
      0,
    );
    }

    const speed = 1.5 * originFactor;
    const alpha = 1 - Math.exp(-speed * dt);

    this.position.lerp(target, alpha);

    this.projectCamera();
  }
}
