import FlowField from '../field/FlowField';
import ImageGuide from '../field/ImageGuide';
import LineBatch from '../rendering/gl/LineBatch';

export const MOUSE_DRAG = 0;
export const MOUSE_SWIRL = 1;

export interface Mouse {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mode: number;
  radius: number;
  strength: number;
}

const PAPER = [0.96, 0.94, 0.89];

const INK_BLACK = [0.08, 0.08, 0.08];

const INKS = [
  [0.07, 0.08, 0.09],
  [0.10, 0.14, 0.32],
  [0.45, 0.18, 0.10],
];

class Particles {
  count: number;
  width: number;
  height: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  age: Float32Array;
  life: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  guide: ImageGuide;
  brightnessDensity: number = 0.0;
  usePhotoColor: boolean = true;
  vel: Float32Array = new Float32Array(2);
  subjectFocus: number = 0.0;

  constructor(count: number, width: number, height: number, guide: ImageGuide,
              brightnessDensity: number, usePhotoColor: boolean, subjectFocus: number) {
    this.count = count;
    this.width = width;
    this.height = height;
    this.guide = guide;
    this.brightnessDensity = brightnessDensity;
    this.usePhotoColor = usePhotoColor;
    this.subjectFocus = subjectFocus;
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.vx = new Float32Array(count);
    this.vy = new Float32Array(count);
    this.age = new Float32Array(count);
    this.life = new Float32Array(count);
    this.r = new Float32Array(count);
    this.g = new Float32Array(count);
    this.b = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.respawn(i);
    }
  }

  respawn(i: number) {
    let x = Math.random() * this.width;
    let y = Math.random() * this.height;
    if (this.guide && (this.brightnessDensity > 0 || this.subjectFocus > 0)) {
    for (let t = 0; t < 16; t++) {
      const k = this.guide.indexAt(x, y);
      let accept = 1.0 - this.brightnessDensity * this.guide.gray[k];
      const bg = this.subjectFocus * (1.0 - this.guide.focus[k]);
      accept *= (1.0 - bg) * (1.0 - bg);
      if (Math.random() < accept) break;
      x = Math.random() * this.width;
      y = Math.random() * this.height;
    }
  }
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = 0.0;
    this.vy[i] = 0.0;
    this.age[i] = 0.0;
    this.life[i] = 2.0 + Math.random() * 4.0;

    if (this.guide && this.usePhotoColor) {
      const k = this.guide.indexAt(this.x[i], this.y[i]);
      const fade = 0.9 * this.subjectFocus * (1.0 - this.guide.focus[k]);
      this.r[i] = this.guide.r[k] + (PAPER[0] - this.guide.r[k]) * fade;
      this.g[i] = this.guide.g[k] + (PAPER[1] - this.guide.g[k]) * fade;
      this.b[i] = this.guide.b[k] + (PAPER[2] - this.guide.b[k]) * fade;
    } else if (this.guide) {
      this.r[i] = INK_BLACK[0];
      this.g[i] = INK_BLACK[1];
      this.b[i] = INK_BLACK[2];
    } else {
      const p = Math.random();
      const ink = p < 0.2 ? INKS[0] : (p < 0.7 ? INKS[1] : INKS[2]);
      this.r[i] = ink[0];
      this.g[i] = ink[1];
      this.b[i] = ink[2];
    }
  }

  step(field: FlowField, speed: number, dt: number, alpha: number, mouse: Mouse, batch: LineBatch) {
    batch.clear();
    const r2 = mouse.radius * mouse.radius;
    for (let i = 0; i < this.count; i++) {
      const x0 = this.x[i];
      const y0 = this.y[i];
      field.sample(x0, y0, this.vx[i], this.vy[i], this.vel);

      if (this.vel[0] * this.vx[i] + this.vel[1] * this.vy[i] < 0) {
        this.vel[0] = -this.vel[0];
        this.vel[1] = -this.vel[1];
      }

      let fx = 0.0;
      let fy = 0.0;
      if (mouse.active) {
        const dx = x0 - mouse.x;
        const dy = y0 - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 9.0 * r2) {
          const f = Math.exp(-d2 / r2) * mouse.strength;
          if (mouse.mode === MOUSE_DRAG) {
            fx = mouse.vx * f;
            fy = mouse.vy * f;
          } else {
            const g = f * speed * 4.0 / mouse.radius;
            fx = -dy * g;
            fy = dx * g;
          }
        }
      }

      const x1 = x0 + (this.vel[0] * speed + fx) * dt;
      const y1 = y0 + (this.vel[1] * speed + fy) * dt;
      this.age[i] += dt;

      if (x1 < 0 || x1 >= this.width || y1 < 0 || y1 >= this.height || this.age[i] > this.life[i]) {
        this.respawn(i);
        continue;
      }
      const t = this.age[i] / this.life[i];
      const pressure = Math.sqrt(Math.max(0.0, Math.sin(Math.PI * t)));
      let a = alpha * pressure;
      let cr = this.r[i];
      let cg = this.g[i];
      let cb = this.b[i];
      if (this.guide && !this.usePhotoColor) {
        const k = this.guide.indexAt(x0, y0);
        const darkness = 1.0 - this.guide.gray[k];
        const tone = 0.1 + 0.9 * Math.pow(darkness, 1.5);
        const bg = this.subjectFocus * (1.0 - this.guide.focus[k]);
        a *= tone * (1.0 - 0.8 * bg);
        const fade = 0.7 * bg;
        cr += (PAPER[0] - cr) * fade;
        cg += (PAPER[1] - cg) * fade;
        cb += (PAPER[2] - cb) * fade;
      }
      batch.push(x0, y0, x1, y1, cr, cg, cb, a);
      this.x[i] = x1;
      this.y[i] = y1;
      this.vx[i] = this.vel[0];
      this.vy[i] = this.vel[1];
    }
  }
}
export default Particles;
