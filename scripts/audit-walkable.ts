import { readFile, writeFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { Dungeon } from "../src/types.ts";
import { dungeonGeometry, roomPolygon } from "../src/geometry.ts";
import { polygonBounds, polygonContains } from "../src/tiles.ts";
import { WalkableWorld } from "../src/walkable.ts";

// A finite-radius navigation audit, separate from center-sample graph validation.
// A half-tile lattice is conservative; an unreachable result requires inspection.
const directory=resolve(process.argv[2]??"docs/algorithm/random-review-2026-12-01");
const files=(await readdir(directory)).filter(f=>/^map-\d+\.json$/.test(f)).sort();
const rows=[];
for(const file of files){
  const map=JSON.parse(await readFile(resolve(directory,file),"utf8")) as Dungeon;
  const start=performance.now(),world=new WalkableWorld(dungeonGeometry(map).polygons),b=polygonBounds(world.polygons);
  const spawn=world.spawn(map.entrance,map.floor),exit=world.spawn(map.exit,map.floor);
  const width=(b.right-b.x)*2+1,height=(b.bottom-b.y)*2+1;
  const safe=new Uint8Array(width*height),seen=new Uint8Array(width*height);
  const point=(n:number)=>({x:b.x+(n%width)/2,y:b.y+Math.floor(n/width)/2});
  for(let n=0;n<safe.length;n++)if(world.canStand(point(n)))safe[n]=1;
  let root=-1,best=Infinity;
  for(let n=0;n<safe.length;n++)if(safe[n]){
    const p=point(n),distance=Math.hypot(p.x-spawn.x,p.y-spawn.y);
    if(distance>1||distance>=best)continue;
    const arrived=world.move(spawn,{x:p.x-spawn.x,y:p.y-spawn.y});
    if(Math.hypot(arrived.x-p.x,arrived.y-p.y)<1e-6){root=n;best=distance;}
  }
  if(root<0)throw new Error(`No lattice node at the entrance of ${file}`);
  const queue=[root];seen[root]=1;
  for(let i=0;i<queue.length;i++){
    const n=queue[i],p=point(n);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const x=n%width+dx,y=Math.floor(n/width)+dy,k=y*width+x;
      if(x<0||x>=width||y<0||y>=height||!safe[k]||seen[k])continue;
      const q=point(k),arrived=world.move(p,{x:dx/2,y:dy/2});
      if(Math.hypot(arrived.x-q.x,arrived.y-q.y)>1e-6)continue;
      seen[k]=1;queue.push(k);
    }
  }
  const points=queue.map(point);
  const unreachable=map.rooms.filter(room=>{
    const inside=polygonContains([roomPolygon(room)]);
    return !points.some(p=>p.x>=room.x-1&&p.x<=room.x+room.w+1&&p.y>=room.y-1&&p.y<=room.y+room.h+1&&inside(p));
  }).map(r=>r.id);
  const exitReachable=points.some(p=>{
    if(Math.hypot(p.x-exit.x,p.y-exit.y)>1)return false;
    const q=world.move(p,{x:exit.x-p.x,y:exit.y-p.y});
    return Math.hypot(q.x-exit.x,q.y-exit.y)<1e-6;
  });
  const row={file,seed:map.parameters.seed,nodes:queue.length,unreachable,exitReachable,ms:Math.round(performance.now()-start)};
  rows.push(row);console.log(JSON.stringify(row));
}
await writeFile("docs/algorithm/integration-review/walkable-audit.json",JSON.stringify({lattice:.5,radius:9/32,rows},null,2));
if(rows.some(r=>r.unreachable.length||!r.exitReachable))process.exitCode=1;
