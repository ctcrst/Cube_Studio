import {assert,click,state} from './browser-utils.mjs';
import {render} from './camera-fixtures.mjs';
import {COLORS,topFace} from '../src/core.js';
import {teach} from '../src/lessons.js';

// Browser camera tests feed pixels through a real MediaStream. They never
// access a device or replace the app's grid reader, solver or frame clock.
function feed(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=240;
  const ctx=canvas.getContext('2d');
  let image=new ImageData(240,240);window.streams=[];
  window.showFrame=bytes=>{image=new ImageData(Uint8ClampedArray.from(atob(bytes),c=>c.charCodeAt(0)),240,240)};
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{async getUserMedia(options){
    if(options.audio!==false)throw Error('Unexpected microphone request');
    const stream=canvas.captureStream(window.singleFrame?0:20);window.streams.push(stream);
    const draw=()=>{
      if(!stream.active)return;
      ctx.putImageData(image,0,0);
      if(window.singleFrame)stream.getVideoTracks()[0].requestFrame();
      else setTimeout(draw,50);
    };
    draw();return stream;
  }}});
}
export const installFeed=p=>p.addInitScript(feed);
export const showFrame=(p,{data})=>p.evaluate(bytes=>window.showFrame(bytes),Buffer.from(data).toString('base64'));
export const showFace=(p,cube,face,extra={})=>showFrame(p,render(cube,face,{side:240,size:.68,angle:3,...extra}));
export const waitForTarget=(p,face)=>p.waitForFunction(([front,top])=>{
  const [a,b]=document.querySelectorAll('.cam-hold strong');
  return a?.textContent===front+'色中心朝镜头'&&b?.textContent===top+'色中心朝上';
},[COLORS[face],COLORS[topFace[face]]]);
export const released=p=>p.waitForFunction(()=>window.streams.length&&window.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended')));
export async function scanSix(p,cube){
  await p.waitForSelector('.cam-view[data-stage=live]');
  for(const [i,f] of [...'FRBLUD'].entries()){
    await waitForTarget(p,f);
    assert.ok((await p.locator('.cam-count').innerText()).includes(`${i} / 6`));
    await showFace(p,cube,f,{angle:i%2?2:-2});
  }
}
export async function restoredPhysical(p,start,moves=null,press=a=>click(p,a)){
  const record={start,quick:!!moves,pos:0,moves:moves||teach(start).flatMap(b=>b.moves)};
  await p.evaluate(record=>{
    // Layout & transport tests resume a saved route without a camera.
    Object.defineProperty(navigator,'mediaDevices',{value:undefined,configurable:true});
    localStorage.setItem('cube-studio:direct:1:physical',JSON.stringify(record));
  },record);
  await press('physical');await press('resume');
  await p.waitForSelector('#app[data-mode=physical]');
  assert.equal(await state(p),start);
}
