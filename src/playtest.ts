import type { Dungeon, Point } from "./types.ts";
import { dungeonGeometry } from "./geometry.ts";
import { polygonBounds } from "./tiles.ts";
import { WalkableWorld, PLAYER_RADIUS } from "./walkable.ts";
import { random } from "./random.ts";

type Frame = { frame: { x: number; y: number; w: number; h: number } };
type Atlas = { frames: Record<string, Frame> };
const pixelScale = 16; // Original 16px tiles, displayed at 32 CSS pixels before camera zoom.
const movementKeys = new Set(["KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"]);
const boostKeys = new Set(["Space","ShiftLeft","ShiftRight"]);

/** A small continuous-map explorer. Only art/animation conventions are reused
 * from Mossfire; the generator's union is the authoritative floor and collision. */
export class Playtest {
  private context: CanvasRenderingContext2D;
  private atlas!: Atlas;
  private art = new Image();
  private map?: Dungeon;
  private ground?: HTMLCanvasElement;
  private mini?: HTMLCanvasElement;
  private terrainOrigin = {x:0,y:0};
  private bounds = {x:0,y:0,right:1,bottom:1};
  world?: WalkableWorld;
  player = {x:0,y:0};
  private spawn = {x:0,y:0};
  private destination = {x:0,y:0};
  private camera = {x:0,y:0};
  private keys = new Set<string>();
  private active = false;
  private frameId = 0;
  private lastTime = 0;
  private time = 0;
  private step = 0;
  private moving = false;
  private back = false;
  private flip = false;
  private zoom = 1.5;
  private following = true;
  private pan?: {pointerId:number;x:number;y:number;camera:Point;scaleX:number;scaleY:number;moved:boolean};
  private torches: Point[] = [];
  private visited = new Set<number>();
  private lastStatus = "";
  private ready: Promise<void>;
  private observer: ResizeObserver;
  constructor(readonly canvas: HTMLCanvasElement, private status: HTMLElement) {
    this.context=canvas.getContext("2d")!;
    this.ready=this.loadArt();
    this.observer=new ResizeObserver(()=>this.resize());
    this.observer.observe(canvas);
    canvas.addEventListener("pointerdown",e=>{
      if(!this.active || ![0,1].includes(e.button) || this.pan)return;
      e.preventDefault();canvas.focus({preventScroll:true});
      const rect=canvas.getBoundingClientRect();
      this.pan={pointerId:e.pointerId,x:e.clientX,y:e.clientY,camera:{...this.camera},
        scaleX:pixelScale*this.zoom*rect.width/canvas.width,
        scaleY:pixelScale*this.zoom*rect.height/canvas.height,moved:false};
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove",e=>{
      if(!this.pan || this.pan.pointerId!==e.pointerId)return;
      const dx=e.clientX-this.pan.x,dy=e.clientY-this.pan.y;
      if(Math.hypot(dx,dy)>4)this.pan.moved=true;
      if(!this.pan.moved)return;
      this.following=false;canvas.classList.add("dragging");
      this.camera={x:this.pan.camera.x-dx/this.pan.scaleX,y:this.pan.camera.y-dy/this.pan.scaleY};
      this.draw();
    });
    for(const name of ["pointerup","pointercancel","lostpointercapture"])
      canvas.addEventListener(name,()=>this.endPan());
    canvas.addEventListener("keydown",e=>{
      if(!this.active)return;
      if(movementKeys.has(e.code)||boostKeys.has(e.code)){e.preventDefault();this.keys.add(e.code);}
      if(e.code==="KeyR"){e.preventDefault();this.reset();}
    });
    canvas.addEventListener("keyup",e=>this.keys.delete(e.code));
    canvas.addEventListener("blur",()=>{this.keys.clear();this.endPan();});
    window.addEventListener("blur",()=>{this.keys.clear();this.endPan();});
    document.addEventListener("visibilitychange",()=>{this.keys.clear();this.endPan();this.lastTime=0;});
    canvas.addEventListener("wheel",e=>{
      if(!this.active)return;
      e.preventDefault();
      if(this.pan || !e.deltaY)return;
      const unit=e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1;
      this.setZoom(this.zoom*Math.exp(-Math.max(-400,Math.min(400,e.deltaY*unit))*.0015));
    },{passive:false});
  }
  private async loadArt() {
    const base=new URL("./mossfire/",document.baseURI);
    const response=await fetch(new URL("atlas.json",base));
    if(!response.ok)throw new Error("Could not load the Mossfire sprite atlas.");
    this.atlas=await response.json();
    this.art.src=new URL("atlas.png",base).href;
    await this.art.decode();
  }
  async setMap(map: Dungeon) {
    await this.ready;
    if(this.map===map)return;
    const geometry=dungeonGeometry(map);
    const world=new WalkableWorld(geometry.polygons);
    const spawn=world.spawn(map.entrance,map.floor);
    const bounds=polygonBounds(geometry.polygons);
    const width=(bounds.right-bounds.x+4)*pixelScale,height=(bounds.bottom-bounds.y+4)*pixelScale;
    if(width*height>40_000_000 || width>16384 || height>16384)
      throw new Error("Map bounds exceed the playtest renderer's size limit.");
    this.map=map;
    this.world=world;
    this.spawn=spawn;
    this.destination=world.spawn(map.exit,map.floor);
    this.bounds=bounds;
    this.visited.clear();
    this.buildTerrain();
    this.reset();
  }
  setActive(active: boolean) {
    this.active=active;
    this.endPan();
    this.keys.clear();this.lastTime=0;
    cancelAnimationFrame(this.frameId);
    if(active){this.resize();this.canvas.focus();this.frameId=requestAnimationFrame(this.tick);}
  }
  reset() {
    this.endPan();this.following=true;
    this.player={...this.spawn};this.camera={...this.spawn};this.keys.clear();
    this.moving=false;this.back=false;this.flip=false;
    this.draw();
  }
  followPlayer(){this.endPan();this.following=true;this.camera={x:this.player.x,y:this.player.y-.4};this.draw();}
  private endPan(){
    const id=this.pan?.pointerId;this.pan=undefined;this.canvas.classList.remove("dragging");
    if(id!==undefined && this.canvas.hasPointerCapture(id))this.canvas.releasePointerCapture(id);
  }
  private speedMultiplier(){return [...boostKeys].some(k=>this.keys.has(k))?3:1;}
  setZoom(value:number){
    const b=this.bounds,fit=Math.min(this.canvas.width/((b.right-b.x+4)*pixelScale),this.canvas.height/((b.bottom-b.y+4)*pixelScale))*.9;
    this.zoom=Math.max(Math.min(.3,fit),Math.min(3,value));this.draw();
  }
  /** Read-only diagnostic snapshot for the integration harness. */
  snapshot(){return {seed:this.map?.parameters.seed,player:{...this.player},spawn:{...this.spawn},
    destination:{...this.destination},active:this.active,radius:PLAYER_RADIUS,
    canStand:this.world?.canStand(this.player),roomsVisited:this.visited.size,zoom:this.zoom,
    speedMultiplier:this.speedMultiplier(),camera:{...this.camera},following:this.following};}
  private resize() {
    const r=this.canvas.getBoundingClientRect();
    if(!r.width||!r.height)return;
    this.canvas.width=Math.max(1,Math.round(r.width/2));
    this.canvas.height=Math.max(1,Math.round(r.height/2));
    this.context.imageSmoothingEnabled=false;this.draw();
  }
  private floorPath() {
    const path=new Path2D();
    for(const poly of this.world!.polygons)for(const ring of poly){
      path.moveTo(ring[0][0],ring[0][1]);
      for(const [x,y] of ring.slice(1))path.lineTo(x,y);
      path.closePath();
    }
    return path;
  }
  private sprite(c:CanvasRenderingContext2D,name:string,x:number,y:number,w:number,h:number) {
    const f=this.atlas.frames[name]?.frame;
    if(f)c.drawImage(this.art,f.x,f.y,f.w,f.h,x,y,w,h);
  }
  private buildTerrain() {
    const b=this.bounds, origin={x:b.x-2,y:b.y-2};this.terrainOrigin=origin;
    const ground=document.createElement("canvas");
    ground.width=(b.right-b.x+4)*pixelScale;ground.height=(b.bottom-b.y+4)*pixelScale;
    const c=ground.getContext("2d")!;
    c.imageSmoothingEnabled=false;
    c.setTransform(pixelScale,0,0,pixelScale,-origin.x*pixelScale,-origin.y*pixelScale);
    const path=this.floorPath(), outside=new Path2D();
    outside.rect(origin.x,origin.y,ground.width/pixelScale,ground.height/pixelScale);outside.addPath(path);
    // All stone coping lies OUTSIDE the walkable union. It cannot narrow a passage.
    c.save();c.clip(outside,"evenodd");c.lineJoin="round";
    c.strokeStyle="#080f17";c.lineWidth=1.12;c.stroke(path);
    c.strokeStyle="#354b4e";c.lineWidth=.86;c.stroke(path);
    c.strokeStyle="#698077";c.lineWidth=.56;c.stroke(path);
    c.strokeStyle="#819184";c.lineWidth=.12;c.stroke(path);
    c.strokeStyle="#243b40";c.lineWidth=1/pixelScale;
    for(const e of this.world!.edges){
      const dx=e.b.x-e.a.x,dy=e.b.y-e.a.y,length=Math.hypot(dx,dy);
      if(length<.8)continue;
      for(let t=.5;t<length;t+=1){
        const x=e.a.x+dx*t/length,y=e.a.y+dy*t/length;
        c.beginPath();c.moveTo(x-dy*.5/length,y+dx*.5/length);
        c.lineTo(x+dy*.5/length,y-dx*.5/length);c.stroke();
      }
    }
    c.restore();
    const rng=random(this.map!.parameters.seed+":mossfire-surface");
    c.save();c.clip(path,"evenodd");
    for(let y=b.y;y<b.bottom;y++)for(let x=b.x;x<b.right;x++)
      this.sprite(c,"floor"+Math.floor(rng()*8),x,y,1,1);
    // Keep the existing muted stone palette, but suppress visual noise.
    c.fillStyle="rgba(36,55,58,.20)";c.fillRect(b.x,b.y,b.right-b.x,b.bottom-b.y);
    c.strokeStyle="rgba(7,19,25,.5)";c.lineWidth=.23;c.stroke(path);
    c.restore();
    this.ground=ground;
    // Sparse wall-mounted lights. Their footprints are outside the collision floor.
    this.torches=[];
    for(const e of this.world!.edges){
      const dx=e.b.x-e.a.x,dy=e.b.y-e.a.y;
      if(Math.abs(dy)>.01 || Math.abs(dx)<3)continue;
      const p={x:(e.a.x+e.b.x)/2,y:e.a.y};
      if(!this.world!.canStand({x:p.x,y:p.y+.65}) || this.world!.contains({x:p.x,y:p.y-.2}))continue;
      if(this.torches.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<9))continue;
      this.torches.push(p);
      if(this.torches.length>=Math.max(2,Math.ceil(this.map!.rooms.length/3)))break;
    }
    const mini=document.createElement("canvas");mini.width=170;mini.height=130;
    const m=mini.getContext("2d")!,s=Math.min(152/(b.right-b.x),112/(b.bottom-b.y));
    m.setTransform(s,0,0,s,85-(b.x+b.right)*s/2,65-(b.y+b.bottom)*s/2);
    m.fillStyle="#82958b";m.fill(path,"evenodd");
    this.mini=mini;
  }
  private tick=(now:number)=>{
    if(!this.active)return;
    const dt=this.lastTime?Math.min((now-this.lastTime)/1000,.04):0;this.lastTime=now;
    if(!document.hidden && this.world){
      this.time+=dt;
      let x=Number(this.keys.has("KeyD")||this.keys.has("ArrowRight"))-Number(this.keys.has("KeyA")||this.keys.has("ArrowLeft"));
      let y=Number(this.keys.has("KeyS")||this.keys.has("ArrowDown"))-Number(this.keys.has("KeyW")||this.keys.has("ArrowUp"));
      const length=Math.hypot(x,y),before=this.player;
      if(length){x/=length;y/=length;const speed=4.7*this.speedMultiplier();
        this.player=this.world.move(this.player,{x:x*speed*dt,y:y*speed*dt});
        if(!this.pan?.moved)this.following=true;
        if(y)this.back=y<0;if(x)this.flip=x<0;}
      this.moving=Math.hypot(this.player.x-before.x,this.player.y-before.y)>.001;
      if(this.moving)this.step+=Math.hypot(this.player.x-before.x,this.player.y-before.y)/4.7*10;
      const blend=1-Math.exp(-dt*12);
      if(this.following){this.camera.x+=(this.player.x-this.camera.x)*blend;this.camera.y+=(this.player.y-.4-this.camera.y)*blend;}
      this.updateStatus();this.draw();
    }
    this.frameId=requestAnimationFrame(this.tick);
  };
  private updateStatus(){
    if(!this.map)return;
    // Labels are informational; collision never uses these room bounding boxes.
    let nearest=this.map.rooms[0],distance=Infinity;
    for(const room of this.map.rooms){const q=room.anchor??{x:room.x+room.w/2,y:room.y+room.h/2};
      const d=Math.hypot(q.x-this.player.x,q.y-this.player.y);if(d<distance){nearest=room;distance=d;}}
    if(distance<2)this.visited.add(nearest.id);
    const reached=Math.hypot(this.player.x-this.destination.x,this.player.y-this.destination.y)<1;
    const label=reached?"Exit reached · keep exploring":"Explore the generated floor · gold marker = exit";
    if(label!==this.lastStatus){this.status.textContent=label;this.lastStatus=label;}
  }
  private draw() {
    if(!this.ground||!this.world)return;
    const c=this.context,w=this.canvas.width,h=this.canvas.height,s=pixelScale*this.zoom;
    c.setTransform(1,0,0,1,0,0);c.fillStyle="#101d26";c.fillRect(0,0,w,h);
    c.imageSmoothingEnabled=false;
    c.setTransform(s,0,0,s,Math.round(w/2-this.camera.x*s),Math.round(h/2-this.camera.y*s));
    c.drawImage(this.ground,this.terrainOrigin.x,this.terrainOrigin.y,this.ground.width/pixelScale,this.ground.height/pixelScale);
    const marker=(p:Point,color:string)=>{c.strokeStyle=color;c.lineWidth=.065;c.beginPath();c.arc(p.x,p.y,.55,0,Math.PI*2);c.stroke();
      c.fillStyle=color;c.fillRect(p.x-.07,p.y-.07,.14,.14);};
    marker(this.spawn,"#a5cfb8");marker(this.destination,"#e2bd79");
    for(const p of this.torches){
      const glow=c.createRadialGradient(p.x,p.y+.2,0,p.x,p.y+.2,2.7);
      glow.addColorStop(0,"rgba(239,175,82,.14)");glow.addColorStop(1,"rgba(239,175,82,0)");
      c.fillStyle=glow;c.fillRect(p.x-3,p.y-3,6,6);
      const frame="torch"+((Math.floor(this.time*8+p.x)%4+4)%4),f=this.atlas.frames[frame].frame;
      this.sprite(c,frame,p.x-f.w/64,p.y-f.h/32+.05,f.w/32,f.h/32);
    }
    c.fillStyle="rgba(5,14,22,.5)";c.beginPath();c.ellipse(this.player.x,this.player.y,.4,.16,0,0,Math.PI*2);c.fill();
    const name=(this.back?"knight-up":"knight-")+(this.moving?Math.floor(this.step)%8:Math.floor(this.time*2)%2);
    const f=this.atlas.frames[name].frame,sw=f.w/32*1.2,sh=f.h/32*1.2;
    c.save();c.translate(this.player.x,this.player.y);if(this.flip)c.scale(-1,1);
    this.sprite(c,name,-sw/2,-sh*.91,sw,sh);c.restore();
    // An unobtrusive whole-map locator keeps long passages understandable.
    if(this.mini && w>260){
      c.setTransform(1,0,0,1,0,0);const mw=116,mh=89,mx=w-mw-8,my=8;
      c.fillStyle="rgba(9,20,28,.86)";c.fillRect(mx,my,mw,mh);
      c.drawImage(this.mini,mx,my,mw,mh);
      const b=this.bounds,ms=Math.min(152/(b.right-b.x),112/(b.bottom-b.y));
      const dot=(p:Point,color:string)=>{c.fillStyle=color;c.beginPath();c.arc(mx+(85+(p.x-(b.x+b.right)/2)*ms)*mw/170,my+(65+(p.y-(b.y+b.bottom)/2)*ms)*mh/130,1.7,0,Math.PI*2);c.fill();};
      dot(this.destination,"#e2bd79");dot(this.player,"#e7f3ed");
    }
  }
}
