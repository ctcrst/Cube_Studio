import {FACES} from './core.js';
import {prepareSound} from './session.js';

// One embedded Mandarin recording, in 1.4 s slots. The first six say
// “X色中心朝镜头”, the next six “X色中心朝上”, both in URFDLB order.
const slot=1.4,grace=2000;
let recording,request=0,speech=null,cancelWait;
function decode(audio){
  return recording??=audio.decodeAudioData(Uint8Array.from(atob(SCAN_VOICE),c=>c.charCodeAt(0)).buffer)
    .catch(()=>{recording=null;return null});
}
// Unlock output on the gesture and use the opening second for decoding.
// This never schedules sound or holds up the camera on a blocked device.
export async function warmVoice(voice){
  try{
    const audio=await prepareSound({sound:true});
    if(voice&&audio)await decode(audio);
  }catch{} // A missing decoder must still allow silent scanning.
}
// Audio time pauses during an interruption. Wall time is only a safety cap.
export const speaking=()=>!!speech&&performance.now()<speech.deadline&&
  (!speech.audio||speech.audio.currentTime<speech.end);
const playing=new Map();
function track(source,level){
  source.onended=()=>playing.delete(source);
  playing.set(source,level);
}
export function stopVoice(){
  request++;speech=null;cancelWait?.();
  for(const [source,level] of playing){
    // Fade the current prompt on replay, mute or exit.
    try{
      const now=source.context.currentTime;
      level.gain.setTargetAtTime(0,now,.003);
      source.stop(now+.018);
    }catch{level.disconnect()}
  }
  playing.clear();
}
// An interruption can start while decoding. A resolved resume() alone does
// not mean output is running again. Keep this prompt reserved, but bounded.
function waitForOutput(audio,deadline){
  return new Promise(resolve=>{
    function finish(){
      clearTimeout(timer);audio.removeEventListener('statechange',changed);
      cancelWait=null;resolve();
    }
    function changed(){if(audio.state==='running'||audio.state==='closed')finish()}
    const timer=setTimeout(finish,Math.max(0,deadline-performance.now()));
    cancelWait=finish;audio.addEventListener('statechange',changed);
    audio.resume().catch(()=>{});
  });
}
// Schedule each confirmation chirp after the output device is ready. The
// browser may have suspended audio during the permission prompt.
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
  const id=request,deadline=performance.now()+grace;
  const stale=()=>id!==request||performance.now()>=deadline||document.hidden;
  // Reserve the instruction before audio setup or decoding yields. A blocked
  // output device must not hold the scanner indefinitely.
  if(parts.length)speech={deadline};
  let clip=null;
  try{
    const audio=await prepareSound({sound:true});
    if(!stale()&&audio&&audio.state!=='running')await waitForOutput(audio,deadline);
    if(stale()||audio?.state!=='running')return;
    const cue=audio.currentTime+.04;
    for(let i=0;i<chimes;i++)chirp(audio,cue+i*.14,i===1);
    if(!parts.length)return;
    const buffer=await decode(audio);
    if(!stale()&&buffer&&audio.state!=='running')await waitForOutput(audio,deadline);
    if(stale()||!buffer||audio.state!=='running')return;
    const start=Math.max(audio.currentTime+.04,cue+chimes*.14);
    for(const [i,part] of parts.entries()){
      const source=audio.createBufferSource(),level=audio.createGain();
      source.buffer=buffer;source.connect(level).connect(audio.destination);
      source.start(start+i*slot,part*slot,slot);
      track(source,level);
    }
    const end=start+parts.length*slot;
    clip={audio,end,deadline:performance.now()+1000*(end-audio.currentTime)+grace};
  }catch{
    if(id===request)stopVoice();
  }finally{
    if(id===request)speech=clip;
  }
}
export function speakHold(front,up,{voice,accepted}){
  const parts=voice?[FACES.indexOf(front),6+FACES.indexOf(up)]:[];
  return play(parts,accepted?1:0);
}
export const speakComplete=voice=>play(voice?[12]:[],2);
