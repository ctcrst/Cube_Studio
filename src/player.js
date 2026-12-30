import {turns} from './core.js';

// Always interpolate forward from snapshot i to i+1. Decreasing fraction
// walks the very same angular path on rewind, including a paused half-turn.
export class Transport{
  constructor(tape,hooks){
    this.tape=tape;this.h=hooks;this.pos=0;this.speed=1;this.loop=false;
    this.running=false;this.suspended=false;this.cursor=0;this.dir=1;this.single=false;
    this.now=hooks.now||(()=>performance.now());
    this.schedule=hooks.schedule||(cb=>requestAnimationFrame(cb));
    this.cancel=hooks.cancel||(id=>cancelAnimationFrame(id));
    this.tick=this.tick.bind(this);
  }
  get state(){return this.tape.states[this.pos]}
  get length(){return this.tape.length}
  get backing(){return this.dir<0&&(this.running||this.partial)}
  get actionIndex(){
    if(this.holdUntil)return this.dir===1?this.pos-1:this.pos;
    return this.backing?Math.max(0,Math.ceil(this.cursor)-1):Math.floor(this.cursor);
  }
  get block(){return this.tape.at(this.actionIndex).block}
  get move(){return this.tape.moves[this.pos]}
  get partial(){return this.pos!==this.cursor}
  pause(notify=true){
    if(this.running)this.suspended=true;
    this.cancel(this.id);this.running=false;this.holdUntil=0;
    if(notify)this.h.change();
  }
  seek(n,notify=true,internal=false){
    this.pause(false);this.single=this.suspended=false;this.pos=this.cursor=Math.min(this.length,Math.max(0,Math.round(n)));
    // A shared detent belongs to the next group on an explicit seek, but
    // remains the previous group's end pose during automatic loop playback.
    if(this.range&&(this.pos<this.range.start||this.pos>this.range.end||
      (!internal&&this.pos===this.range.end&&this.pos<this.length))){this.range=null;this.loop=false}
    this.h.frame(this.state,null,0);if(notify)this.h.change();
  }
  repeatBlock(b){
    this.range=b;this.loop=true;this.seek(b.start,false);this.play(1);
  }
  resume(){
    if(this.suspended||this.single||this.partial)this.play(this.dir,this.single?this.end:undefined);
    else this.play(1);
  }
  play(dir=1,limit){
    if(!this.length) return;
    this.pause(false);this.suspended=false;this.dir=dir;this.single=limit!=null;
    const low=this.range?.start??0,high=this.range?.end??this.length;
    if(!this.single&&dir===1&&this.cursor>=high)this.seek(low,false);
    if(!this.single&&dir===-1&&this.cursor<=low)this.seek(high,false,true);
    this.end=limit??(dir===1?high:low);
    if(this.cursor===this.end){this.h.change();return}
    this.running=true;this.prev=this.now();this.id=this.schedule(this.tick);this.h.change();
  }
  step(dir){
    const target=dir<0?Math.ceil(this.cursor)-1:Math.floor(this.cursor)+1;
    if(target<0||target>this.length)return;
    this.play(dir,target);
  }
  tick(now){
    if(!this.running)return;
    if(this.holdUntil){
      if(!this.loop)this.seek(this.pos);
      else if(now>=this.holdUntil)this.play(this.dir);
      else this.id=this.schedule(this.tick);
      return;
    }
    const dt=Math.min(160,Math.max(0,now-this.prev));this.prev=now;
    const i=this.dir===1?Math.floor(this.cursor):Math.ceil(this.cursor)-1;
    const m=this.tape.moves[i];
    const duration=(this.single?390:660)*(turns(m)===2?1.32:1)/this.speed;
    this.cursor+=this.dir*dt/duration;
    if(this.cursor*this.dir>=this.end*this.dir){
      const again=this.loop&&!this.single;
      this.seek(this.end,false,true);this.h.arrive?.(this.pos);
      // Let the end pose reach the screen, especially for one-turn groups.
      // Immediately restarting would overwrite it before the next paint.
      if(again){
        this.running=true;this.holdUntil=now+Math.max(240,Math.min(960,500/this.speed));
        this.id=this.schedule(this.tick);
      }
      this.h.change();
      return;
    }
    const index=Math.floor(this.cursor),t=this.cursor-index;
    this.h.frame(this.tape.states[index],this.tape.moves[index],t*t*(3-2*t));
    const prev=this.pos;this.pos=this.dir===1?index:Math.ceil(this.cursor);
    if(prev!==this.pos){this.h.arrive?.(this.pos);this.h.change()}
    this.h.progress?.(this.cursor);
    this.id=this.schedule(this.tick);
  }
}
