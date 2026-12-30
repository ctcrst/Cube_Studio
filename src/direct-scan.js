import {HOME} from './core.js';
import {validate,scanCandidates} from './scan.js';
import {readFrame,orient,mergeFaces,Stability} from './vision.js';

// The two holding instructions fix the axes. Store the nine stickers as
// seen, in order. No frames from the turn between faces are needed.
const order='FRBLUD';
const repeatHint='请移开魔方，再对准这一面';
export class DirectScan{
  constructor(){this.reset()}
  reset(){
    this.faces={};this.target=order[0];this.previous=null;
    this.gate=new Stability();this.checked=new Set();
  }
  pause(){this.gate.reset();this.previous=null}
  get count(){return Object.keys(this.faces).length}
  get retry(){return this.count===order.length}
  read(frame,time,canAdvance=true){
    const result=readFrame(frame),part=orient(result.view,HOME,this.target);
    // A retake of the last face needs a corrected view or a fresh hold.
    // Don't count more frames of the rejected pose as a second attempt.
    if(this.previous===this.target&&(!part.ok||result.fit<.45))this.previous=null;
    const unchanged=this.previous===this.target&&part.view===this.faces[this.target];
    const good=result.steady&&part.ok&&!unchanged;
    if(!this.gate.accept(good?part.view:null,time)||!canAdvance){
      return {result,good,reason:unchanged?repeatHint:result.reason||part.reason};
    }
    const captured=this.target;
    if(this.retry)this.checked.add(captured);
    this.gate.reset();this.previous=captured;this.faces[captured]=part.view;
    if(!this.retry){this.target=order[this.count];return {captured}}
    const state=mergeFaces(HOME,this.faces);
    if(validate(state).ok)return {captured,state};

    // Use the original five-face check only to prioritise a retake, never
    // to invent stickers. Try each face at most once before starting over.
    const remaining=[...order].filter(f=>!this.checked.has(f));
    if(!remaining.length)return {restart:true};
    this.target=remaining.find(f=>{
      const partial=mergeFaces(state,{[f]:`????${f}????`});
      return scanCandidates(partial,'',1).length;
    })||remaining[0];
    return {captured,reason:this.target===captured?repeatHint:'六面没对上，请按提示补扫'};
  }
}
