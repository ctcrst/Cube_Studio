import {COLORS,PALETTE,topFace} from './core.js';
import {template} from './grid-fit.js';
import {DirectScan} from './direct-scan.js';
import {drawGuide} from './scan-preview.js';
import {$,btn,ib,icon,modal,close,store} from './ui.js';
import {warmVoice,speakHold,speakComplete,speaking,stopVoice} from './scan-voice.js';

const side=480;
let audible=store.load('scanSound',true)!==false;
const stop=stream=>stream?.getTracks().forEach(t=>t.stop());

// Open only on an explicit tap. The scan owns the stream until it either
// yields a validated state or closes; frames never leave this dialog.
export function openCamera(voice,record,finish){
  const resume=record&&record.pos<record.moves.length?
    btn('resume',`${icon('History',16)} 继续上次复原 · ${record.pos}/${record.moves.length} 步 ${icon('ChevronRight',16)}`,'link cam-resume'):'';
  modal('实体扫描',`<div class="cam-layout">
    <div class="cam-prompt">
      <div class="cam-progress"><span class="cam-count"></span><span class="cam-steps" aria-hidden="true">${'<i></i>'.repeat(6)}</span></div>
      <div class="cam-hold" role="status" aria-atomic="true"></div>
    </div>
    <div class="cam-view" data-stage="request">
      <video playsinline muted autoplay aria-hidden="true"></video>
      <canvas class="cam-guide" width="720" height="720" aria-label="魔方九格取景框"></canvas>
      <div class="cam-connect">${icon('Camera',32)}<span class="cam-error" role="status"></span>
        ${btn('cam-retry','重新开启相机','primary','','hidden')}</div>
    </div>
    <div class="cam-info">
      <div class="cam-note" role="status"></div>
      <div class="cam-rule"></div>
      ${resume}
      <small class="cam-privacy">${icon('Lock',13)} 画面只在本机识别，不保存、不上传</small>
    </div>
  </div>`,'','camera-dialog',false,
    btn('cam-repeat',icon('RotateCcw',16)+'重听','link cam-repeat','重听当前提示','hidden')+ib('cam-sound','Volume2','扫描声音'));
  const dialog=$('#popup'),view=$('.cam-view'),video=view.querySelector('video'),overlay=$('.cam-guide');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=side;
  let ctx,guide;
  const button=name=>dialog.querySelector(`[data-action="cam-${name}"]`);
  const listeners=new AbortController(),events={signal:listeners.signal},scan=new DirectScan();
  let epoch=0,timer,frameHandle,watchdog,lastRead=0,cueUntil=0;
  let lastFrame=0,advances=0,lastSample=null;
  let ownedStream=null,opening=false,firstTimer,firstDue=Infinity;
  const active=()=>!events.signal.aborted&&dialog.open&&view.isConnected;
  const live=id=>id===epoch&&active();
  function cancelOpening(){
    clearTimeout(firstTimer);firstTimer=undefined;opening=false;
  }
  function say(accepted=false,repeat=false){
    if(!audible||view.dataset.stage!=='live')return;
    // Replay and unmute share the first frame's deadline; neither starts
    // a second countdown. Silent scans and confirmation tones don't wait.
    const wait=firstDue-performance.now();
    if((voice||repeat)&&wait>0){
      opening=true;
      if(firstDue!==Infinity&&firstTimer==null){
        const id=epoch;
        firstTimer=setTimeout(()=>{
          if(!live(id)||!opening)return;
          firstTimer=undefined;say(false,true);
        },Math.ceil(wait));
      }
      return;
    }
    cancelOpening();
    speakHold(scan.target,topFace[scan.target],{voice:voice||repeat,accepted});
  }
  function soundButtons(){
    const el=button('sound');
    el.innerHTML=icon(audible?'Volume2':'VolumeX',21);
    el.setAttribute('aria-pressed',audible);
    el.title=audible?'关闭扫描声音':'开启扫描声音';
    button('repeat').disabled=!audible;
    $('.cam-rule').textContent=(audible?'听到短音':'等提示')+'再换面，只转整颗魔方，不拧层。';
  }
  function note(text,success=false){
    const el=$('.cam-note');
    if(el.textContent!==text)el.textContent=text;
    view.classList.toggle('captured',success);
    el.classList.toggle('success',success);
  }
  const axis=(f,symbol,label)=>`<strong style="--swatch:${PALETTE[f]}"><i aria-hidden="true"></i><span>${COLORS[f]}色中心<small>${icon(symbol,15)}${label}</small></span></strong>`;
  function prompt(){
    $('.cam-count').textContent=scan.retry?'请补扫这一面':`已扫 ${scan.count} / 6 面`;
    $('.cam-steps').querySelectorAll('i').forEach((el,i)=>el.classList.toggle('done',i<scan.count));
    $('.cam-hold').innerHTML=axis(scan.target,'Camera','朝镜头')+axis(topFace[scan.target],'ArrowUp','朝上');
    if(guide)drawGuide(guide,template());
  }
  function stage(next,message=''){
    view.dataset.stage=next;
    button('retry').hidden=next!=='idle';button('repeat').hidden=next!=='live';
    $('.cam-error').textContent=message;
    prompt();note(next==='live'?'九格完整入框，稳住就会自动扫描':'');
  }
  function halt(){
    epoch++;clearTimeout(timer);clearTimeout(watchdog);cancelOpening();firstDue=Infinity;
    stop(ownedStream);ownedStream=null;
    if(frameHandle!=null)video.cancelVideoFrameCallback?.(frameHandle);
    frameHandle=null;stopVoice();
    scan.pause();lastSample=null;lastFrame=advances=lastRead=cueUntil=0;
    if(video.srcObject)video.srcObject=null;
    ctx?.clearRect(0,0,side,side);ctx=guide=null;
  }
  function cleanup(){listeners.abort();halt();scan.reset()}
  function idle(message){halt();stage('idle',message)}
  function display(frame,now){
    // Start the delay on the first readable image, not on permission or play().
    // Observe the cube immediately but don't skip a pre-positioned first face.
    if(firstDue===Infinity){
      firstDue=performance.now()+1000;
      if(opening)say(false,true);
    }
    const {captured,state,good,result,reason,restart}=scan.read(frame,now,!opening&&!speaking());
    if(restart){scan.reset();idle('六面仍对不上。请避开反光，重新扫描。');return}
    if(state){
      cleanup();close();if(audible)speakComplete(voice);
      finish(state);return;
    }
    if(captured){
      prompt();cueUntil=now+1450;
      note(reason||'已扫好，请换面',!scan.retry);
      say(scan.target!==captured);return;
    }
    const fitted=result.fit>=.45;
    drawGuide(guide,fitted?result.points:template(),good);
    if(!good&&cueUntil&&(now<cueUntil||(fitted&&result.view[4]===scan.previous)))return;
    cueUntil=0;
    note(good?'对齐了，请稳住…':!fitted?'请把一面正对镜头，填满方框':reason);
  }
  function expectFrame(id){
    clearTimeout(watchdog);
    watchdog=setTimeout(()=>{if(live(id))idle('相机预览超时，请重新开启。')},8000);
  }
  function frameCount(){
    // A MediaStream's clock may advance even while the video is frozen.
    try{
      const q=video.getVideoPlaybackQuality?.();
      return (q?.totalVideoFrames-(q?.droppedVideoFrames||0))||video.mozPresentedFrames||0;
    }catch{return 0}
  }
  function nextFrame(id){
    if(video.requestVideoFrameCallback)frameHandle=video.requestVideoFrameCallback((_,info)=>tick(id,info.presentedFrames));
    else timer=setTimeout(()=>tick(id,frameCount()),60);
  }
  function freshFrame(sample,count){
    if(!Number.isSafeInteger(count)||count<0)count=0;
    const changed=sample!==lastSample,forward=lastFrame>0&&count>lastFrame;
    // Rebase on every rewind. Identical images need consecutive advances,
    // not an oscillating counter, and cannot build a hold across rewinds.
    if(count<lastFrame){
      if(!changed&&advances>=2)scan.gate.reset();
      advances=0;
    }
    if(forward)advances++;
    lastFrame=count;lastSample=sample;
    return changed||(forward&&advances>=2);
  }
  function tick(id,count){
    if(!live(id))return;
    const {videoWidth:w,videoHeight:h}=video,now=performance.now();
    if(w&&h&&video.readyState>=2&&now-lastRead>=100){
      lastRead=now;
      const n=Math.min(w,h);
      let frame;
      try{
        ctx.drawImage(video,(w-n)/2,(h-n)/2,n,n,0,0,side,side);
        frame=ctx.getImageData(0,0,side,side);
      }catch{idle('相机画面不可用，请重新开启。');return}
      // A presentation counter can disappear, reset or stall mid-stream.
      // Compare even the last counted image, so losing the counter cannot
      // turn a frozen image into a new sample. Never retain the pixels.
      let sample=0;
      for(let i=0;i<frame.data.length;i+=4*257){
        sample=Math.imul(sample,31)+(frame.data[i]<<16)+(frame.data[i+1]<<8)+frame.data[i+2];
      }
      if(freshFrame(sample,count)){expectFrame(id);display(frame,now)}
    }
    if(live(id))nextFrame(id);
  }
  async function start(){
    halt();
    // Some browsers cannot allocate another canvas under memory pressure.
    // Check both before requesting permission, and acquire them again on retry.
    try{
      ctx=canvas.getContext('2d',{willReadFrequently:true});
      guide=overlay.getContext('2d');
    }catch{ctx=guide=null}
    if(!ctx||!guide){idle('无法显示取景框，请关闭其他页面后重试。');return}
    if(audible)warmVoice(voice);
    stage('request','请允许使用摄像头');
    const id=epoch;
    if(!navigator.mediaDevices?.getUserMedia){idle('请在系统浏览器中用 HTTPS 打开此页。');return}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});
      if(!live(id)){stop(stream);return}
      // Even a failed attachment leaves us responsible for stopping the camera.
      ownedStream=stream;
      video.srcObject=stream;video.muted=true;
      stream.getVideoTracks()[0].addEventListener('ended',()=>{if(live(id))idle('相机已断开。')},events);
      expectFrame(id);
      await video.play();
    }catch(e){
      if(live(id))idle(e.name==='NotAllowedError'?'请在浏览器的网站权限中允许使用相机。':'相机不可用，请检查是否被其他应用占用。');
      return;
    }
    if(live(id)){stage('live');opening=audible&&voice;nextFrame(id)}
  }
  dialog.addEventListener('click',e=>{
    const action=e.target.closest('[data-action]')?.dataset.action;
    if(action==='close'){cleanup();return}
    if(action!=='resume'&&!action?.startsWith('cam-'))return;
    e.stopPropagation();
    if(action==='resume'){cleanup();close();finish(null,record)}
    else if(action==='cam-repeat'&&audible){
      if(performance.now()<firstDue)warmVoice(true);
      say(false,true);
    }else if(action==='cam-retry'&&view.dataset.stage==='idle')start();
    else if(action==='cam-sound'){
      audible=!audible;store.save('scanSound',audible);soundButtons();
      if(audible){warmVoice(voice);say()}else{cancelOpening();stopVoice()}
    }
  },events);
  dialog.addEventListener('close',()=>{if(!active())cleanup()},events);
  dialog.addEventListener('cancel',cleanup,events);
  function suspend(){if(active()&&view.dataset.stage!=='idle')idle('相机已暂停，重新开启即可继续。')}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()},events);
  window.addEventListener('pagehide',suspend,events);
  soundButtons();start();
}
