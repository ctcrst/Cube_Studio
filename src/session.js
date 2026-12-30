import {HOME,pretty,inverse,describe,apply,isSolved} from './core.js';
import {validate} from './scan.js';
import {History} from './tape.js';
import {store} from './ui.js';

const historyLimit=12000;
const actions=(a,limit=historyLimit)=>Array.isArray(a)&&a.length<=limit&&a.every(m=>typeof m==='string'&&/^[URFDLBMES][2']?$/.test(m));
export const prefs={skin:'black',quality:'auto',light:false,sound:false,vibrate:false,focus:false,ghost:true,guide:true,instant:false,speed:1,length:15};
export function getSettings(){
  const saved=store.load('prefs',{}),data={...prefs};
  for(const k of Object.keys(data)) if(typeof data[k]==='boolean'&&typeof saved[k]==='boolean') data[k]=saved[k];
  if(['black','white','clear','speed'].includes(saved.skin))data.skin=saved.skin;
  if(['auto','high','low'].includes(saved.quality))data.quality=saved.quality;
  if(Number.isInteger(saved.length)&&saved.length>0&&saved.length<=250)data.length=saved.length;
  if([.1,.25,.5,.75,1,1.5,2,4].includes(saved.speed))data.speed=saved.speed;
  return data;
}
export function restored(defaultMoves){
  const saved=store.load('free',null);
  if(saved&&validate(saved.base).ok&&actions(saved.moves)&&Number.isInteger(saved.pos)){
    const h=new History(saved.base);saved.moves.forEach(m=>h.push(m));h.seek(saved.pos);
    if(actions(saved.shuffle)&&apply(HOME,saved.shuffle)===saved.base)h.shuffle=saved.shuffle;
    return h;
  }
  const h=new History(apply(HOME,defaultMoves));h.shuffle=defaultMoves;return h;
}
export function saveFree(h){
  // Keep the saved window bounded and centred on the current undo position.
  const start=Math.max(0,Math.min(h.pos-historyLimit/2,h.moves.length-historyLimit));
  const moves=h.moves.length>historyLimit?h.moves.slice(start,start+historyLimit):h.moves;
  store.save('free',{base:h.states[start],shuffle:start?undefined:h.shuffle,moves,pos:h.pos-start});
}
export function loadScores(){
  const a=store.load('scores',[]);
  // The undo window is not a cap on complete, verified challenge replays.
  return Array.isArray(a)?a.slice(0,50).filter(r=>r&&Number.isFinite(r.ms)&&r.ms>=0&&Number.isFinite(r.date)&&
    actions(r.scramble)&&actions(r.moves,Infinity)&&r.moves.length&&isSolved(apply(apply(HOME,r.scramble),r.moves))):[];
}
export function noteFor(m,expected){
  if(m===inverse(expected))return `层选对了，方向相反。试试 ${pretty(expected)}：${describe(expected)}。`;
  if(m[0]===expected[0])return `角度不对。请${describe(expected)}。`;
  return `刚才是 ${pretty(m)}。请转 ${pretty(expected)}：${describe(expected)}。`;
}
let audio;
export function prepareSound(settings){
  if(!settings.sound)return;
  try{
    if(!audio||audio.state==='closed')audio=new AudioContext();
    if(audio.state==='suspended'||audio.state==='interrupted')audio.resume().catch(()=>{});
  }catch{}
}
// Short local confirmation chirps. No audio input or downloaded samples.
export function scanSound(complete=false){
  if(audio?.state!=='running')return;
  try{
    // Leave a little scheduling headroom so a busy camera frame can't clip the attack.
    const start=audio.currentTime+.04;
    for(const delay of complete?[0,.14]:[0]){
      const t=start+delay,tone=audio.createOscillator(),gain=audio.createGain();
      tone.frequency.setValueAtTime(delay?980:740,t);
      tone.frequency.exponentialRampToValueAtTime(delay?1340:1050,t+.065);
      gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.15,t+.007);
      gain.gain.exponentialRampToValueAtTime(.0001,t+.135);
      tone.connect(gain).connect(audio.destination);tone.start(t);tone.stop(t+.14);
    }
  }catch{} // Audio restrictions must never interrupt scanning.
}
export function clickSound(settings,hand=false){
  if(settings.vibrate&&hand)navigator.vibrate?.(10);
  if(!audio||!settings.sound||audio.state!=='running')return;
  // A short filtered noise transient for the plastic detent. No recordings.
  const n=audio.createBuffer(1,Math.floor(audio.sampleRate*.045),audio.sampleRate);
  const v=n.getChannelData(0);
  for(let i=0;i<v.length;i++)v[i]=(Math.random()*2-1)*Math.exp(-i/v.length*7)*.22;
  const src=audio.createBufferSource(),filter=audio.createBiquadFilter();
  filter.type='bandpass';filter.frequency.value=2020;filter.Q.value=.9;
  src.buffer=n;src.connect(filter).connect(audio.destination);src.start();
}
export function animate(duration,frame,finish){
  let handle;const start=performance.now();
  const tick=now=>{
    const t=Math.min(1,Math.max(0,(now-start)/duration));
    frame(t);
    if(t===1)finish();else handle=requestAnimationFrame(tick);
  };
  handle=requestAnimationFrame(tick);
  return ()=>cancelAnimationFrame(handle);
}
export const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
