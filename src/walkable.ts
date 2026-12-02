import type { MultiPolygon } from "polygon-clipping";
import type { Point } from "./types.ts";
import { polygonContains } from "./tiles.ts";

export const PLAYER_RADIUS = 9 / 32;
type Edge = { a: Point; b: Point };
const bucketSize = 4;
function distanceSquared(p: Point, e: Edge) {
  const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
  const t = Math.max(0, Math.min(1, ((p.x-e.a.x)*dx+(p.y-e.a.y)*dy)/(dx*dx+dy*dy || 1)));
  return (p.x-e.a.x-t*dx)**2+(p.y-e.a.y-t*dy)**2;
}

/** Collision uses the same polygon union as the preview, including its holes.
 * Coordinates and the player's foot radius are measured in generator tiles. */
export class WalkableWorld {
  readonly edges: Edge[];
  private buckets = new Map<string, Set<Edge>>();
  readonly contains: (p: Point) => boolean;
  readonly polygons: MultiPolygon;
  constructor(polygons: MultiPolygon) {
    this.polygons=polygons;
    this.contains = polygonContains(polygons);
    this.edges = polygons.flatMap(poly => poly.flatMap(ring => ring.slice(1).map((b, i) => ({
      a: { x: ring[i][0], y: ring[i][1] }, b: { x: b[0], y: b[1] },
    }))));
    for (const e of this.edges) {
      for (let x = Math.floor(Math.min(e.a.x,e.b.x)/bucketSize); x <= Math.floor(Math.max(e.a.x,e.b.x)/bucketSize); x++)
        for (let y = Math.floor(Math.min(e.a.y,e.b.y)/bucketSize); y <= Math.floor(Math.max(e.a.y,e.b.y)/bucketSize); y++) {
          const k = `${x},${y}`;
          if (!this.buckets.has(k)) this.buckets.set(k, new Set());
          this.buckets.get(k)!.add(e);
        }
    }
  }
  private nearby(p: Point, r: number) {
    const edges = new Set<Edge>();
    for (let x=Math.floor((p.x-r)/bucketSize);x<=Math.floor((p.x+r)/bucketSize);x++)
      for (let y=Math.floor((p.y-r)/bucketSize);y<=Math.floor((p.y+r)/bucketSize);y++)
        for (const e of this.buckets.get(`${x},${y}`) ?? []) edges.add(e);
    return edges;
  }
  canStand(p: Point, r = PLAYER_RADIUS): boolean {
    return this.contains(p) && [...this.nearby(p,r)].every(e => distanceSquared(p,e) >= r*r-1e-9);
  }
  /** Substeps prevent tunnelling. Tangent projection slides along diagonal and
   * curved walls; candidate positions must still satisfy ALL wall clearances. */
  move(start: Point, delta: Point, r = PLAYER_RADIUS): Point {
    if (!this.canStand(start,r)) return { ...start };
    const steps = Math.max(1,Math.ceil(Math.hypot(delta.x,delta.y)/Math.min(r/2,.12)));
    const d = { x: delta.x/steps, y: delta.y/steps };
    let p = { ...start };
    for (let i=0;i<steps;i++) {
      const q = { x:p.x+d.x, y:p.y+d.y };
      if (this.canStand(q,r)) { p=q; continue; }
      const candidates: Point[] = [{ x:p.x+d.x,y:p.y },{ x:p.x,y:p.y+d.y }];
      for (const e of this.nearby(q,r+.13)) {
        const ex=e.b.x-e.a.x, ey=e.b.y-e.a.y, n=ex*ex+ey*ey;
        if (!n || distanceSquared(q,e) > (r+.13)**2) continue;
        const t=(d.x*ex+d.y*ey)/n;
        candidates.push({ x:p.x+t*ex,y:p.y+t*ey });
      }
      candidates.sort((a,b) => ((b.x-p.x)*d.x+(b.y-p.y)*d.y)-((a.x-p.x)*d.x+(a.y-p.y)*d.y));
      p = candidates.find(c => this.canStand(c,r)) ?? p;
    }
    return p;
  }
  /** Search locally around the actual entry, never trust a concave room's box center. */
  spawn(preferred: Point, samples: Point[]): Point {
    if (this.canStand(preferred)) return {...preferred};
    for (let radius=.25;radius<=3;radius+=.25)
      for(let i=0;i<32;i++) {
        const p={x:preferred.x+radius*Math.cos(i*Math.PI/16),y:preferred.y+radius*Math.sin(i*Math.PI/16)};
        if(this.canStand(p))return p;
      }
    const safe=samples.map(p=>({x:p.x+.5,y:p.y+.5})).filter(p=>this.canStand(p));
    safe.sort((a,b)=>Math.hypot(a.x-preferred.x,a.y-preferred.y)-Math.hypot(b.x-preferred.x,b.y-preferred.y));
    if(!safe.length)throw new Error("This map has no safe player spawn.");
    return safe[0];
  }
}
