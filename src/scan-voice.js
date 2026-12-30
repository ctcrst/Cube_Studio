import {FACES} from './core.js';
import {prepareSound} from './session.js';

// One embedded Mandarin recording, in 1.4 s slots. The first six say
// “X色中心朝镜头”, the next six “X色中心朝上”, both in URFDLB order.
const slot=1.4;
let recording,request=0;
const playing=new Map();
function track(source,level){
  source.onended=()=>playing.delete(source);
  playing.set(source,level);
}
export function stopVoice(){
  request++;
  for(const [source,level] of playing){
    // A fast scan can interrupt a word. Fade it, and cancel the queued half.
    try{
      const now=source.context.currentTime;
      level.gain.setTargetAtTime(0,now,.003);
      source.stop(now+.018);
    }catch{level.disconnect()}
  }
  playing.clear();
}
// Schedule each confirmation chirp after the output device is ready. The
// native photo picker can suspend audio even after the first user gesture.
function chirp(audio,t,second){
  const tone=audio.createOscillator(),level=audio.createGain();
  tone.frequency.setValueAtTime(second?980:740,t);
  tone.frequency.exponentialRampToValueAtTime(second?1340:1050,t+.065);
  level.gain.setValueAtTime(0,t);level.gain.linearRampToValueAtTime(.15,t+.007);
  level.gain.exponentialRampToValueAtTime(.0001,t+.135);
  tone.connect(level).connect(audio.destination);tone.start(t);tone.stop(t+.14);
  track(tone,level);
}
async function play(parts,chimes=0){
  stopVoice();
  if(!parts.length&&!chimes)return;
  const id=request;
  try{
    const audio=await prepareSound({sound:true});
    if(id!==request||audio?.state!=='running'||document.hidden)return;
    const cue=audio.currentTime+.04;
    for(let i=0;i<chimes;i++)chirp(audio,cue+i*.14,i===1);
    if(!parts.length)return;
    // Lazy decode, once. Optional audio must never block recognition.
    recording??=audio.decodeAudioData(Uint8Array.from(atob(SCAN_VOICE),c=>c.charCodeAt(0)).buffer)
      .catch(()=>{recording=null;return null});
    const buffer=await recording;
    if(id!==request||!buffer||document.hidden||audio.state!=='running')return;
    const start=Math.max(audio.currentTime+.04,cue+chimes*.14);
    for(const [i,part] of parts.entries()){
      const source=audio.createBufferSource(),level=audio.createGain();
      source.buffer=buffer;source.connect(level).connect(audio.destination);
      source.start(start+i*slot,part*slot,slot);
      track(source,level);
    }
  }catch{
    if(id===request)stopVoice();
  }
}
export function speakHold(front,up,{voice,accepted}){
  const parts=voice?[FACES.indexOf(front),6+FACES.indexOf(up)]:[];
  return play(parts,accepted?1:0);
}
export const speakComplete=voice=>play(voice?[12]:[],2); // 扫描完成
export const speakReview=()=>play([13]); // 请核对屏幕
