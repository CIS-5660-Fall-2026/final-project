import { Creature } from './creature';
import type { Engine } from './engine';
import { Layer, worldToLocal } from './physics';
import { Segment } from './segment';
import { genRock } from './systems/limbgen';

export interface CloudOptions {
  x: number;
  y: number;
  puffs?: number;
  suspendDamping?: number;
  suspendAngDamping?: number;
}

const CLOUD_COLORS = [0xffffff, 0xf3f7fb, 0xe8eff6, 0xf7f9fc];

export class Cloud extends Creature {
  suspendDamping: number;
  suspendAngDamping: number;

  constructor(engine: Engine, o: CloudOptions) {
    super(engine, Layer.CLOUD);
    this.ikSolver.dontTick = true;
    this.bodyAngularDamping = 1.0;
    this.straightenStiffness = 800;
    this.straightenDamping = 0.5;
    this.suspendDamping = o.suspendDamping ?? 0.8;
    this.suspendAngDamping = o.suspendAngDamping ?? 1.2;

    const puffs = o.puffs ?? 4 + Math.floor(Math.random() * 5);
    const created: Segment[] = [];

    for (let p = 0; p < puffs; p++) {
      const t = puffs > 1 ? p / (puffs - 1) - 0.5 : 0;
      const size = (1.1 - Math.abs(t) * 0.7) * (0.9 + Math.random() * 1.4);
      const px = o.x + t * (2.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 0.6;
      const py = o.y + (1 - Math.abs(t) * 2) * 0.4 + (Math.random() - 0.5) * 0.7;
      const rot = (Math.random() - 0.5) * 0.4;
      const color = CLOUD_COLORS[Math.floor(Math.random() * CLOUD_COLORS.length)];

      const seg = this.engine.add(
        new Segment(this.engine, {
          x: px,
          y: py,
          shape: genRock({
            size,
            roundness: 0.65 + Math.random() * 0.35,
            thickness: 0.55 + Math.random() * 0.4,
          }),
          rotation: rot,
          color,
          density: 0.5,
          bodypart: 'body',
          flat: true,
        }),
      );
      this.addSegment(seg);

      if (created.length > 0) {
        const target = created[Math.floor(Math.random() * created.length)];
        const tPos = target.rigidBody.translation();
        const sPos = seg.rigidBody.translation();
        const mid = { x: (tPos.x + sPos.x) * 0.5, y: (tPos.y + sPos.y) * 0.5 };
        this.connect(
          target,
          seg,
          worldToLocal(target.rigidBody, mid),
          worldToLocal(seg.rigidBody, mid),
          seg.rigidBody.rotation() - target.rigidBody.rotation(),
        );
      }

      created.push(seg);
    }
  }

  override fixedUpdate(dt: number): void {
    if (this.dontTick || dt <= 0) return;
    if (this.joints.length > 0) {
      super.fixedUpdate(dt);
    }
    for (const seg of this.segments) {
      seg.suspend(dt, this.suspendDamping, this.suspendAngDamping, 1);
    }
  }
}
