import type { Room } from "./types.ts";
import { roomRings } from "./shapes.ts";

/** Project-specific composition limits, not a claim to certify architectural beauty. */
export function layoutQuality(rooms:Room[]) {
  const points=rooms.flatMap(r=>roomRings(r).flat()),
    width=Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),
    height=Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y)),
    aspectRatio=Math.max(width,height)/Math.max(1,Math.min(width,height));
  const area=rooms.reduce((total,r)=>total+roomRings(r).reduce((sum,ring,index)=>{
    const a=Math.abs(ring.reduce((n,p,i)=>{const q=ring[(i+1)%ring.length];return n+p.x*q.y-p.y*q.x;},0))/2;
    return sum+(index===0?a:-a);
  },0),0), occupancy=area/(width*height);
  const chambers=rooms.filter(r=>r.spaceType!=="circulation"),
    mx=chambers.reduce((n,r)=>n+r.x+r.w/2,0)/chambers.length,
    my=chambers.reduce((n,r)=>n+r.y+r.h/2,0)/chambers.length;
  let xx=0,yy=0,xy=0;
  for(const r of chambers){const dx=r.x+r.w/2-mx,dy=r.y+r.h/2-my;xx+=dx*dx+r.w*r.w/12;yy+=dy*dy+r.h*r.h/12;xy+=dx*dy;}
  const delta=Math.hypot(xx-yy,2*xy),principalAspect=Math.sqrt((xx+yy+delta)/Math.max(1,xx+yy-delta)),
    issues:string[]=[];
  if(chambers.length>=8){
    if(aspectRatio>2.8)issues.push("Map bounds are too elongated");
    if(principalAspect>3.1)issues.push("Rooms collapse into one dominant axis");
    if(occupancy<0.2)issues.push("Room groups leave excessive unused extent");
  }
  return {aspectRatio,principalAspect,occupancy,issues,accepted:issues.length===0};
}
