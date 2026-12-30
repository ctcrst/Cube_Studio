import {isSolved,apply} from './core.js';
import {validate} from './scan.js';
import {openCamera} from './camera.js';
import {btn,icon,modal,store} from './ui.js';

export function savedPhysical(){
  const record=store.load('physical',null);
  if(!record||!validate(record.start).ok||!Array.isArray(record.moves)||record.moves.length>800||!record.moves.every(m=>typeof m==='string'&&/^[URFDLB][2']?$/.test(m))) return null;
  if(!Number.isInteger(record.pos)||record.pos<0||record.pos>record.moves.length||!isSolved(apply(record.start,record.moves))) return null;
  return record;
}

export function openPhysical(settings,solve,rescan=false){
  const record=rescan?null:savedPhysical();
  openCamera(settings.scanVoice,record,(state,resume)=>{
    if(resume){solve(resume.start,true,resume.quick,resume);return}
    if(isSolved(state)){
      modal('六面已还原',`<div class="success-line">${icon('CircleCheck')} 你的魔方已经复原了。</div>`,btn('close','完成','primary'));
      return;
    }
    solve(state,true,!settings.scanLesson);
  });
}
