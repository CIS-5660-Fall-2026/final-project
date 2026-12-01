import test from "node:test";
import assert from "node:assert/strict";
import clipping from "polygon-clipping";
import type { Polygon, MultiPolygon } from "polygon-clipping";
import { WalkableWorld, PLAYER_RADIUS } from "../src/walkable.ts";
import { curveOutline } from "../src/curves.ts";

const rect=(x:number,y:number,w:number,h:number):Polygon=>[[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]];
test("finite-radius feet respect wall clearance, even with a large movement request",()=>{
  const world=new WalkableWorld([rect(0,0,10,6)]);
  assert.ok(world.canStand({x:1,y:1}));
  assert.equal(world.canStand({x:.1,y:1}),false);
  const p=world.move({x:2,y:3},{x:100,y:0});
  assert.ok(p.x<=10-PLAYER_RADIUS+1e-8 && p.x>9.5);
  assert.ok(world.canStand(p));
});
test("courtyard holes and disconnected rooms cannot be crossed",()=>{
  const world=new WalkableWorld([[...rect(0,0,10,10),rect(4,4,2,2)[0]],rect(11,0,4,10)]);
  assert.equal(world.canStand({x:5,y:5}),false);
  const p=world.move({x:2,y:5},{x:12,y:0});
  assert.ok(p.x<4-PLAYER_RADIUS+.12);
  assert.ok(world.move({x:8,y:2},{x:6,y:0}).x<10);
});
test("union seams are traversable; a doorway smaller than the body is blocked",()=>{
  for(const width of [2,.4]){
    const floor=clipping.union(rect(0,0,4,6),rect(4,3-width/2,3,width),rect(7,0,4,6));
    const world=new WalkableWorld(floor),p=world.move({x:2,y:3},{x:7,y:0});
    if(width===2)assert.ok(Math.abs(p.x-9)<1e-7);
    else assert.ok(p.x<4);
  }
});
test("sliding follows diagonal walls instead of sticking or crossing",()=>{
  const floor:MultiPolygon=[[[[0,0],[10,10],[0,10],[0,0]]]];
  const world=new WalkableWorld(floor),start={x:3,y:4};
  const p=world.move(start,{x:4,y:0});
  assert.ok(p.x>4 && p.y>4.5);
  assert.ok((p.y-p.x)/Math.sqrt(2)>=PLAYER_RADIUS-1e-7);
});
test("quarter-circle and semicircle passages remain walkable along their curved centerline",()=>{
  for(const sweep of [Math.PI/2,Math.PI]){
    const ring=curveOutline({kind:"arc",center:{x:0,y:0},radius:5,start:0,sweep},2);
    const coords=ring.map(p=>[p.x,p.y] as [number,number]);
    const world=new WalkableWorld([[ [...coords,coords[0]] ]]);
    let p={x:5*Math.cos(.12),y:5*Math.sin(.12)};
    assert.ok(world.canStand(p));
    for(let angle=.14;angle<sweep-.12;angle+=.02){
      const next={x:5*Math.cos(angle),y:5*Math.sin(angle)};
      p=world.move(p,{x:next.x-p.x,y:next.y-p.y});
      assert.ok(Math.hypot(p.x-next.x,p.y-next.y)<1e-6);
      assert.ok(world.canStand(p));
    }
    assert.ok(Math.atan2(p.y,p.x)>sweep-.15);
  }
});
test("concave-room spawn is repaired to a point with full body clearance",()=>{
  const world=new WalkableWorld(clipping.union(rect(0,0,2,8),rect(0,6,7,2)));
  const p=world.spawn({x:3.5,y:4},[{x:1,y:1},{x:1,y:7}]);
  assert.ok(world.canStand(p));
});
