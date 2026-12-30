import {turn} from './core.js';

// Keep poses discrete between animations. A seek never accumulates float error
// or changes the solution, even if the last frame was a partial turn.
export class Tape{
  constructor(start,blocks){
    this.states=[start]; this.moves=[]; this.index=[];
    this.blocks=blocks.map(b=>{
      const block={...b,start:this.length,end:this.length+b.moves.length};
      for(const m of b.moves){
        this.index.push(block);
        this.moves.push(m);
        this.states.push(turn(this.states.at(-1),m));
      }
      return block;
    });
  }
  get length(){return this.moves.length}
  at(i){
    i=Math.max(0,Math.min(this.length,Math.round(i)));
    return {state:this.states[i],move:this.moves[i],block:this.index[i]||this.blocks.at(-1)};
  }
}
export class History{
  constructor(s){this.states=[s];this.moves=[];this.pos=0;}
  get state(){return this.states[this.pos]}
  get base(){return this.states[0]}
  seek(n){this.pos=Math.max(0,Math.min(this.moves.length,n))}
  push(m){
    this.moves.length=this.pos; this.states.length=this.pos+1;
    this.moves.push(m); this.states.push(turn(this.state,m)); this.pos++;
  }
}
