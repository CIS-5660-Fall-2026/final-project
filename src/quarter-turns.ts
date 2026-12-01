import type { Curve, PassageQuality, Point } from "./types.ts";
import type { Port } from "./room-modules.ts";
import { curveLength, curvePoint, curveTangent } from "./curves.ts";
import { sampledCurvePath } from "./connection-geometry.ts";

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const offset = (p: Point, n: Point, amount: number) => ({x:p.x+n.x*amount,y:p.y+n.y*amount});
export function quarterTurnCandidates(a: Port, b: Port, maxLength = 12): {curves:Curve[];path:Point[];quality:PassageQuality}[] {
  if (Math.abs(dot(a.normal, b.normal)) > 1e-6) return [];
  if (![a,b].every(p=>[p.point.x,p.point.y].every(v=>Math.abs(v*2-Math.round(v*2))<1e-6) &&
    [p.normal.x,p.normal.y].every(v=>Math.abs(v-Math.round(v))<1e-6))) return [];
  const u = a.normal, v = {x:-b.normal.x,y:-b.normal.y},
    delta = {x:b.point.x-a.point.x,y:b.point.y-a.point.y},
    approach = dot(delta,u), departure = dot(delta,v),
    turn = Math.sign(u.x*v.y-u.y*v.x), directDistance = Math.hypot(delta.x,delta.y);
  if (approach < 2.5 || departure < 2.5 || directDistance > maxLength) return [];
  const result = [];
  for (let radius = Math.min(6,Math.floor((Math.min(approach,departure)-0.5)*2)/2);radius >= 2;radius -= 0.5) {
    const length = approach+departure+(Math.PI/2-2)*radius;
    if (length > maxLength || length/directDistance > 1.35) continue;
    const start = offset(a.point,u,approach-radius), center=offset(start,v,radius),
      arc:Curve={kind:"arc",center,radius,start:Math.atan2(start.y-center.y,start.x-center.x),sweep:turn*Math.PI/2},
      curves:Curve[]=[{kind:"line",a:offset(a.point,u,-1),b:start},arc,
        {kind:"line",a:curvePoint(arc,1),b:offset(b.point,b.normal,-1)}];
    result.push({curves,path:sampledCurvePath(curves),quality:{length,directDistance,detourRatio:length/directDistance,bends:1,diagonalSegments:0,lengthLimit:maxLength}});
  }
  return result;
}

/** Independent route-shape checks used on generated and imported geometry. */
export function auditQuarterTurn(curves: Curve[], path:Point[], width:number, maxLength:number): string[] {
  const errors:string[]=[];
  if(curves.length!==3 || curves[0].kind!=="line" || curves[1].kind!=="arc" || curves[2].kind!=="line") return ["Invalid quarter-turn primitive sequence"];
  const arc=curves[1];
  if(width!==2 || arc.radius<2 || arc.radius>6 || Math.abs(Math.abs(arc.sweep)-Math.PI/2)>1e-6) errors.push("Quarter-turn radius, sweep or width is invalid");
  const onHalf=(v:number)=>Number.isFinite(v)&&Math.abs(v*2-Math.round(v*2))<1e-6;
  if(![arc.center.x,arc.center.y,arc.radius,...[curves[0].a,curves[0].b,curves[2].a,curves[2].b].flatMap(p=>[p.x,p.y])].every(onHalf)) errors.push("Quarter-turn anchors leave the half-tile metric");
  for(let i=1;i<curves.length;i++) {
    const a=curvePoint(curves[i-1],1), b=curvePoint(curves[i],0);
    if(Math.hypot(a.x-b.x,a.y-b.y)>1e-6 || dot(curveTangent(curves[i-1],1),curveTangent(curves[i],0))<0.999999) errors.push("Quarter-turn joins are not tangent");
  }
  const expected=sampledCurvePath(curves,width);
  if(path.length!==expected.length || path.some((p,i)=>!expected[i]||Math.hypot(p.x-expected[i].x,p.y-expected[i].y)>1e-6)) errors.push("Quarter-turn path disagrees with analytic curves");
  const length=curves.reduce((sum,c)=>sum+curveLength(c),0)-2;
  if(length>maxLength+1e-6) errors.push("Quarter-turn exceeds route length budget");
  return errors;
}
