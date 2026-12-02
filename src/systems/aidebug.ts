import { ColliderShape } from '../entity';
import { Engine, UiTicks } from '../engine';
import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { Creature } from '../creature';
import { Vector2 } from '@dimforge/rapier2d-compat';
import { Segment } from '../segment';

const AXIS_TARGET = [0.4, 0.6];
const AXIS_CURRENT = [0, 0.3];
const AXIS_LEN = 0.35;
const ARC_RADIUS = 0.35;
const ARC_SEGMENTS = 12;
const CROSS = 0.06;

// per joint: cross (4 verts) + ref (2) + current (2) + target (2) + arc (ARC_SEGMENTS * 2)
const VERTS_PER_JOINT = 4 + 2 + 2 + 2 + ARC_SEGMENTS * 2;

const GREY: [number, number, number] = [0.5, 0.5, 0.5];
const GREEN: [number, number, number] = [0.2, 0.7, 0.1];
const YELLOW: [number, number, number] = [1.0, 0.85, 0.1];
const RED: [number, number, number] = [1.0, 0.25, 0.2];

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class JointDebug {
  lines: THREE.LineSegments;
  private capacityJoints = 0;
  private pos = new Float32Array(0);
  private col = new Float32Array(0);
  private v = 0;
  private dead: boolean;

  constructor(private scene: THREE.Scene) {
    this.enable();
  }

  private ensureCapacity(joints: number) {
    if (joints <= this.capacityJoints) return;
    this.capacityJoints = Math.max(16, joints * 2);
    const verts = this.capacityJoints * VERTS_PER_JOINT;
    this.pos = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 3);
    this.lines.geometry.dispose();
    this.lines.geometry = new THREE.BufferGeometry();
    this.lines.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.lines.geometry.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
  }

  private seg(x1: number, y1: number, x2: number, y2: number, c: [number, number, number]) {
    let i = this.v * 3;
    this.pos[i] = x1;
    this.pos[i + 1] = y1;
    this.pos[i + 2] = 0;
    this.col[i] = c[0];
    this.col[i + 1] = c[1];
    this.col[i + 2] = c[2];
    i += 3;
    this.pos[i] = x2;
    this.pos[i + 1] = y2;
    this.pos[i + 2] = 0;
    this.col[i] = c[0];
    this.col[i + 1] = c[1];
    this.col[i + 2] = c[2];
    this.v += 2;
  }

  update(creatures: Iterable<Creature>) {
    if (!this.enabled) {
      this.dead = false;
      return;
    }

    let count = 0;
    for (const c of creatures) count += c.joints.length;
    if (count === 0) {
      this.disable();
      this.dead = true;
      return;
    }
    if (count && this.dead) {
      this.enable();
      this.dead = false;
    }
    this.ensureCapacity(count);
    this.v = 0;

    for (const creature of creatures) {
      for (const { segA, segB, anchorA, targetAngle, angle } of creature.joints) {
        const a = segA.rigidBody;
        const b = segB.rigidBody;

        // Pivot in world space
        const t = a.translation();
        const ra = a.rotation();
        const cs = Math.cos(ra);
        const sn = Math.sin(ra);
        const px = t.x + anchorA.x * cs - anchorA.y * sn;
        const py = t.y + anchorA.x * sn + anchorA.y * cs;

        const err = targetAngle - angle;

        // Angles as world-space headings
        const refAng = ra;
        const curAng = ra + angle; // == b.rotation()
        const tgtAng = ra + targetAngle;

        // Pivot cross
        this.seg(px - CROSS, py, px + CROSS, py, GREY);
        this.seg(px, py - CROSS, px, py + CROSS, GREY);

        // Reference (segA heading), current (segB), target
        this.seg(px, py, px + Math.cos(refAng) * AXIS_LEN, py + Math.sin(refAng) * AXIS_LEN, GREY);
        this.seg(
          px + Math.cos(curAng) * AXIS_CURRENT[0],
          py + Math.sin(curAng) * AXIS_CURRENT[0],
          px + Math.cos(curAng) * AXIS_CURRENT[1],
          py + Math.sin(curAng) * AXIS_CURRENT[1],
          GREEN,
        );
        this.seg(
          px + Math.cos(tgtAng) * AXIS_TARGET[0],
          py + Math.sin(tgtAng) * AXIS_TARGET[0],
          px + Math.cos(tgtAng) * AXIS_TARGET[1],
          py + Math.sin(tgtAng) * AXIS_TARGET[1],
          YELLOW,
        );

        // Error arc from current -> target (short way round)
        for (let i = 0; i < ARC_SEGMENTS; i++) {
          const a0 = curAng + (err * i) / ARC_SEGMENTS;
          const a1 = curAng + (err * (i + 1)) / ARC_SEGMENTS;
          this.seg(
            px + Math.cos(a0) * ARC_RADIUS,
            py + Math.sin(a0) * ARC_RADIUS,
            px + Math.cos(a1) * ARC_RADIUS,
            py + Math.sin(a1) * ARC_RADIUS,
            RED,
          );
        }
      }
    }

    const g = this.lines.geometry;
    g.setDrawRange(0, this.v);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.disable();
  }

  private enabled = true;
  setEnabled(on: boolean) {
    if (this.enabled === on) return;
    this.enabled = on;
    if (on) this.enable();
    if (on) return;
    this.disable();
  }
  private enable() {
    this.lines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }),
    );
    this.lines.position.z = 5;
    this.lines.renderOrder = 999;
    this.lines.frustumCulled = false;
    this.scene.add(this.lines);
  }

  private disable() {
    if (!this.lines) return;
    this.scene.remove(this.lines);
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
    this.lines = undefined;
    this.capacityJoints = 0; // force buffers to be rebuilt on next enable
  }
}

// --------------HEATMAP-----------------
export type HeatMetric = 'mass' | 'area' | 'density' | 'rank';

export const HEAT_METRICS = ['mass', 'area', 'density', 'rank'] as const;

const BLUE = new THREE.Color(0x111166);
const RED_C = new THREE.Color(0xff2222);

function shapeArea(s: ColliderShape): number {
  switch (s.type) {
    case 'circle':
      return Math.PI * s.radius * s.radius;
    case 'rect':
      return s.width * s.height;
    case 'polygon': {
      // shoelace
      let sum = 0;
      const v = s.vertices;
      for (let i = 0; i < v.length; i++) {
        const [x1, y1] = v[i];
        const [x2, y2] = v[(i + 1) % v.length];
        sum += x1 * y2 - x2 * y1;
      }
      return Math.abs(sum) / 2;
    }
  }
}

export class SegmentHeatmap {
  enabled = false;
  metric: HeatMetric = 'mass';
  private originals = new WeakMap<Segment, THREE.Color>();
  private touched = new Set<Segment>();

  private value(seg: Segment): number {
    const mass = seg.rigidBody.mass();
    switch (this.metric) {
      case 'mass':
        return mass;
      case 'area':
        return shapeArea(seg.shape);
      case 'density':
        return mass / shapeArea(seg.shape);
      case 'rank':
        if (!seg.creature || !seg.creature.skeleton) return -1;
        return seg.creature.skeleton.nodes.get(seg).rank ?? -1;
    }
  }

  private materialColor(seg: Segment): THREE.Color | null {
    const mesh = seg.graphics.children[0] as THREE.Mesh | undefined;
    const mat = mesh?.material;
    if (!mat) return null;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uColor?.value instanceof THREE.Color) {
      return mat.uniforms.uColor.value;
    }
    if ('color' in mat && mat.color instanceof THREE.Color) {
      return mat.color;
    }
    return null;
  }

  update(creatures: Iterable<Creature>) {
    if (!this.enabled) return;

    const segs: Segment[] = [];
    for (const c of creatures) for (const s of c.segments) segs.push(s);
    if (segs.length === 0) return;

    const vals = segs.map((s) => this.value(s));
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const range = max - min;

    this.updateLegend(min, max);

    segs.forEach((seg, i) => {
      const col = this.materialColor(seg);
      if (!col) return;
      if (!this.originals.has(seg)) this.originals.set(seg, col.clone());
      this.touched.add(seg);

      const t = range > 1e-9 ? (vals[i] - min) / range : 0.5;
      this.colorAt(t, col);
    });
  }

  private legend: HTMLDivElement;
  private legendMin: HTMLSpanElement;
  private legendMax: HTMLSpanElement;
  private legendTitle: HTMLDivElement;
  private tmp = new THREE.Color();

  constructor() {
    this.legend = document.createElement('div');
    this.legend.style.cssText =
      'position: absolute; top: 8px; left: 8px; z-index: 10; display: none;' +
      'font: 13px monospace; pointer-events: none; padding: 6px 8px;' +
      'background: rgba(0,0,0,0.55); border-radius: 4px; line-height: 1.5;';

    this.legendTitle = document.createElement('div');
    this.legendTitle.style.color = 'white';

    const minRow = document.createElement('div');
    minRow.append('min: ');
    this.legendMin = document.createElement('span');
    minRow.append(this.legendMin);

    const maxRow = document.createElement('div');
    maxRow.append('max: ');
    this.legendMax = document.createElement('span');
    maxRow.append(this.legendMax);

    this.legend.append(this.legendTitle, minRow, maxRow);
    document.body.appendChild(this.legend);
  }

  /** Single place that defines the gradient. */
  private colorAt(t: number, out: THREE.Color): THREE.Color {
    return out.lerpColors(BLUE, RED_C, t);
    // or: return out.setHSL((1 - t) * 0.66, 1, 0.5);
  }

  private static fmt(v: number) {
    return Number.isFinite(v) ? v.toPrecision(3) : '-';
  }

  private updateLegend(min: number, max: number) {
    this.legendTitle.textContent = `heatmap: ${this.metric}`;

    this.legendMin.textContent = SegmentHeatmap.fmt(min);
    this.legendMin.style.color = '#' + this.colorAt(0, this.tmp).getHexString();

    this.legendMax.textContent = SegmentHeatmap.fmt(max);
    this.legendMax.style.color = '#' + this.colorAt(1, this.tmp).getHexString();
  }

  dispose() {
    this.restore();
    this.legend.remove();
  }

  setEnabled(on: boolean) {
    if (this.enabled === on) return;
    this.enabled = on;
    this.legend.style.display = on ? 'block' : 'none';
    if (!on) this.restore();
  }

  private restore() {
    for (const seg of this.touched) {
      const orig = this.originals.get(seg);
      const col = this.materialColor(seg);
      if (orig && col) col.copy(orig);
    }
    this.touched.clear();
  }
}
