import {FACES,NAMES,COLORS,PALETTE,center,topFace,offset} from './core.js';
import {blankFaces,validate,completeScan,scanCandidates,repairOrientations} from './scan.js';
import {template,convex} from './grid-fit.js';
import {readFrame,orient,mergeFaces,Stability} from './vision.js';
import {drawGuide} from './scan-preview.js';
import {$,btn,ib,icon,modal,grid,tag,net,toast,store} from './ui.js';
import {prepareSound} from './session.js';
import {speakHold,speakComplete,speakReview,stopVoice} from './scan-voice.js';

const order='FRBLUD',side=480;
let audible=store.load('scanSound',true)!==false;
let voice=store.load('scanVoice',true)!==false;
const stop=stream=>stream?.getTracks().forEach(t=>t.stop());
const localImage=async file=>{
  if(!/^image\/(?:jpe?g|png|webp|avif|heic|heif|bmp)$/i.test(file.type)||file.size>32*1024*1024)throw Error('format');
  const img=new Image(),url=URL.createObjectURL(file);
  try{
    img.src=url;await img.decode();
    if(!img.naturalWidth||!img.naturalHeight)throw Error('size');
    return img;
  }finally{URL.revokeObjectURL(url)}
};

// Scans are a separate transaction: backing out never replaces the painted
// draft. Only accepted facelets (not images or device IDs) leave this dialog.
export function openCamera(scheme,finish){
  modal('相机扫描',`<div class="cam-layout">
    <div class="cam-slot"><div class="cam-view" data-stage="idle">
      <video playsinline muted autoplay aria-hidden="true"></video>
      <canvas class="cam-photo" width="${side}" height="${side}" aria-hidden="true"></canvas>
      <canvas class="cam-guide" width="720" height="720" aria-label="对齐魔方格线，定格后可拖动蓝色圆点调整"></canvas>
      <div class="cam-review"></div><div class="cam-flag"></div>
    </div></div>
    <div class="cam-info">
      <div class="segments cam-choices" hidden>${btn('cam-prev',icon('ChevronLeft',16)+'上一种')}<span role="status"></span>${btn('cam-next','下一种'+icon('ChevronRight',16))}</div>
      <div class="cam-instruction" role="status" aria-atomic="true"><b></b><div class="cam-hold"></div></div>
      <div class="cam-note" role="status"></div>
      <div class="cam-faces"></div>
      <div class="row cam-options"><label>扫齐后<select id="cam-method" aria-label="扫齐后的解法"><option value="quick">少步跟转</option><option value="lesson">分步教学</option></select></label>
        ${btn('cam-voice','语音<i aria-hidden="true"></i>','link cam-voice','自动语音提示','role="switch"')}
        <div class="cam-tools" hidden>${ib('cam-retake','Camera','重新拍摄')}${ib('cam-rotate','RotateCw','照片顺转 90°')}${ib('cam-reset','RefreshCcw','重置角点')}</div>
        ${btn('cam-edit','手动补色','link')}${btn('cam-again','重扫六面','link')}</div>
      <small class="cam-privacy">${icon('Lock',13)} 图像只在本机识别，不上传、不保存</small>
      <input type="file" hidden multiple accept="image/*" aria-label="从相册选择魔方照片">
    </div></div>`,
    `${btn('cam-back',icon('ChevronLeft',15)+'返回填色','link')}${btn('cam-album',icon('ImagePlus',17)+'相册','secondary')}${btn('cam-main','','primary')}`,
    'camera-dialog',false,'<span class="cam-count"></span>'+
      btn('cam-repeat',icon('RotateCcw',15)+'重听','link cam-repeat','重听当前拿法')+ib('cam-sound','Volume2','扫描声音'));
  const dialog=$('#popup'),view=$('.cam-view'),video=view.querySelector('video'),overlay=$('.cam-guide');
  const photo=$('.cam-photo'),ctx=photo.getContext('2d',{willReadFrequently:true}),input=dialog.querySelector('input');
  const button=name=>dialog.querySelector(`[data-action="cam-${name}"]`);
  const listeners=new AbortController(),events={signal:listeners.signal},gate=new Stability();
  const base=blankFaces(scheme),faces={};
  const count=()=>Object.keys(faces).length,missing=()=>[...order].find(f=>!faces[f]);
  const color=f=>center(scheme,f),name=f=>COLORS[color(f)]+'色中心';
  let target='F',stage='idle',epoch=0,timer=0,watchdog=0,lastTime=-1;
  let frame=null,result=null,drag=null,pending=[];
  let choices=[],choice=0,lastFace='',cueUntil=0;
  const active=()=>!events.signal.aborted&&dialog.open&&view.isConnected;
  const live=id=>active()&&id===epoch;
  const showingHold=()=>stage==='live'||stage==='idle';
  function sayHold(event){
    if(audible&&showingHold())speakHold(color(target),color(topFace[target]),{
      voice:voice||event==='repeat',accepted:event==='next'
    });
  }
  function soundButtons(){
    const el=button('sound');
    el.innerHTML=icon(audible?'Volume2':'VolumeX',21);
    el.setAttribute('aria-pressed',audible);
    el.title=audible?'关闭所有扫描声音':'开启扫描声音';
    button('voice').setAttribute('aria-checked',audible&&voice);
    button('repeat').disabled=!audible;
  }
  function parsed(){
    return orient(stage==='adjust'?result.view:result.automatic||result.view,scheme,target);
  }
  function note(text,warn=false,success=false){
    const el=$('.cam-note');if(el.textContent!==text)el.textContent=text;
    el.classList.toggle('warn',warn);el.classList.toggle('success',success);
    view.classList.toggle('captured',success);
    if(!success)lastFace='';
    if(stage==='live'||stage==='idle'){
      const flag=$('.cam-flag'),face=`${faces[target]?'重扫':''}${NAMES[target]}面`;
      const label=success&&stage==='live'?'请换面 · 只转整颗魔方':`${face} · ${stage==='live'?'自动识别':'拿法示意'}`;
      if(flag.textContent!==label)flag.textContent=label;
    }
  }
  function halt(){
    stopVoice();epoch++;clearTimeout(timer);clearTimeout(watchdog);gate.reset();lastTime=-1;drag=null;
    stop(video.srcObject);video.srcObject=null;
  }
  function cleanup(){
    listeners.abort();halt();input.value='';frame=result=null;pending=[];
    ctx.clearRect(0,0,side,side);overlay.getContext('2d').clearRect(0,0,720,720);
  }
  function leave(method,accepted=faces){
    const mode=method==='solve'?$('#cam-method').value:method;
    cleanup();
    if(audible&&method==='solve')speakComplete(voice);
    finish(mode?accepted:null,mode);
  }
  const axis=(face,symbol,label)=>`<div class="cam-axis" style="--swatch:${PALETTE[color(face)]}">
    <i aria-hidden="true"></i><div><strong>${name(face)}</strong><span>${icon(symbol,16)}${label}</span></div></div>`;
  function dashboard(){
    const choosing=stage==='choose',review=stage==='problem'||choosing;
    const state=choosing?choices[choice].state:mergeFaces(base,faces);
    $('.cam-count').textContent=`已扫 ${count()} / 6 面`;
    $('.cam-choices').hidden=!choosing;
    const show=(f,text)=>tag(color(f),name(f)+text);
    const title=$('.cam-instruction b'),hold=$('.cam-hold');
    if(choosing){
      title.textContent=`有 ${choices.length} 种拼法，请对照实物选择`;
      hold.innerHTML=show('U','在上')+show('F','朝你');
      $('.cam-choices span').textContent=`${choice+1} / ${choices.length}`;
      const common=[...state].map((c,i)=>choices.every(p=>p.state[i]===c)?c:'?');
      $('.cam-review').innerHTML=net(state,false,false,[],common);
    }else if(review){
      title.textContent='请核对识别结果';hold.textContent='点下方小图重扫，也可以手动改色';
    }else{
      title.textContent='';
      hold.innerHTML=axis(target,'Camera','朝向镜头')+axis(topFace[target],'ArrowUp','朝上');
    }
    $('.cam-faces').innerHTML=[...order].map(f=>{
      const selected=!review&&target===f;
      return btn('cam-face-'+f,`${grid(state,f,false)}<span>${NAMES[f]}${faces[f]?icon('Check',12):''}</span>`,
        (selected?'active ':'')+(faces[f]?'done':''),`${faces[f]?'重扫':'扫描'}${NAMES[f]}面 · ${name(f)}`,stage==='loading'?'disabled':'');
    }).join('');
    button('edit').disabled=!count();button('edit').hidden=review||stage==='adjust';
    button('again').hidden=!review;$('.cam-tools').hidden=stage!=='adjust';
  }
  function screen(next,options=[]){
    stage=view.dataset.stage=next;
    choices=options;choice=0;
    const main=button('main');
    main.disabled=next==='request'||next==='loading';
    main.innerHTML={live:icon('ScanLine',17)+'定格调整',request:'连接中…',loading:'识别中…',
      idle:icon('Camera',17)+'开启相机',adjust:icon('Check',17)+'使用这张',problem:'手动改色',choose:'确认并复原'}[next];
    button('album').hidden=next==='problem'||next==='choose';
    button('repeat').hidden=!showingHold();
    button('voice').hidden=next==='adjust';
    $('.cam-flag').textContent={request:'等待授权',loading:'照片',problem:'核对颜色',choose:'核对朝向'}[next]||'';
    $('.cam-review').replaceChildren();
    dashboard();
  }
  function guide(){
    frame=result=null;drag=null;gate.reset();ctx.clearRect(0,0,side,side);
    drawGuide(overlay,template(),color(target));
  }
  function idle(text){halt();screen('idle');guide();note(text)}
  function useState(state,message){
    const accepted=Object.fromEntries([...order].map(f=>[f,state.slice(offset(f),offset(f)+9)]));
    leave('solve',accepted);if(message)toast(message,4500);
    return true;
  }
  function accept(part,morePhotos=false){
    const captured=target;
    faces[captured]=part.view;
    const state=mergeFaces(base,faces);
    if(count()===5&&!morePhotos){
      const completed=completeScan(state,Object.keys(faces));
      if(completed){
        const face=missing(),what=face==='D'?'底面':NAMES[face]+'面';
        const rolled=[...state].some((c,i)=>c!=='?'&&c!==completed[i]);
        return useState(completed,`已${rolled?'对齐照片并':''}推算出${what}，请核对实物。`);
      }
    }
    if(count()===6){
      const check=validate(state);
      if(check.ok){leave('solve');return true}
      const partial=check.code==='blank',maxChoices=12;
      const repairs=partial?scanCandidates(state,FACES,maxChoices+1).map(state=>({state})):repairOrientations(state);
      if(repairs.length===1){
        const {state:aligned,changes}=repairs[0];
        if(partial)return useState(aligned,'已推算出不清晰的色格，请核对实物。');
        return useState(aligned,`已对齐 ${changes.length} 张照片的方向，未改色。请核对实物。`);
      }
      halt();guide();if(audible&&voice)speakReview();
      if(repairs.length&&(!partial||repairs.length<=maxChoices)){
        screen('choose',repairs);
        note(partial?'已推算不清晰的色格，圆点标出不同处。':'圆点标出不同的格子，不用拧魔方。');return true;
      }
      screen('problem');$('.cam-review').innerHTML=net(state,'cam-face-',false,check.bad);
      if(check.bad.length)$('.cam-flag').textContent='核对圆点处';
      note(check.message,true);return true;
    }
    target=missing();
    if(stage!=='live')screen('idle');else dashboard();
    guide();
    if(!morePhotos){
      lastFace=captured;cueUntil=performance.now()+1400;
      note(`${NAMES[captured]}面已扫好，换${name(target)}朝镜头`,false,true);
      sayHold('next');
    }
    return false;
  }
  function displayFrame(){
    const part=parsed();
    const fitted=result.fit>=.45;
    if(stage==='adjust'){
      drawGuide(overlay,result.points,color(target),result,true);
      button('main').disabled=!part.ok||!convex(result.points);
      const hint=result.view.includes('?')?'拖蓝点对齐格线，问号格可稍后手动补色。':'拖动蓝点对齐四角，核对每格圆点的颜色。';
      note(part.reason||hint,!part.ok);
      return;
    }
    if(fitted)drawGuide(overlay,result.points,color(target),result);
    else drawGuide(overlay,template(),color(target));
    const good=result.automatic&&part.ok,now=performance.now();
    if(gate.accept(good?part.view:null,now)){accept(part);return}
    // Don't let the next frame erase confirmation while the user turns the cube.
    if(lastFace&&!good&&(now<cueUntil||(fitted&&result.view[4]===color(lastFace))))return;
    note(good?'对齐了，保持不动…':result.reason||part.reason);
  }
  // Successful play() does not guarantee that new frames keep arriving.
  function expectFrame(id){
    clearTimeout(watchdog);
    watchdog=setTimeout(()=>{if(live(id))idle('相机预览超时，请重新开启或从相册选择。')},8000);
  }
  function tick(id){
    if(!live(id))return;
    const {videoWidth:w,videoHeight:h,currentTime:t}=video;
    if(w&&h&&video.readyState>=2&&t!==lastTime){
      lastTime=t;expectFrame(id);
      try{
        const n=Math.min(w,h);
        ctx.drawImage(video,(w-n)/2,(h-n)/2,n,n,0,0,side,side);
        frame=ctx.getImageData(0,0,side,side);result=readFrame(frame);displayFrame();
      }catch{idle('相机画面不可用，请重新开启或从相册选取。');return}
    }
    if(live(id))timer=setTimeout(()=>tick(id),125);
  }
  async function start(){
    prepareSound({sound:audible});
    pending=[];halt();screen('request');guide();note('请允许使用摄像头，也可以直接选择照片。');
    const id=epoch;
    try{
      if(!navigator.mediaDevices?.getUserMedia){idle('此处不能调用相机，请用 HTTPS 打开或从相册选择。');return}
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});
      if(!live(id)){stop(stream);return}
      video.srcObject=stream;video.muted=true;
      stream.getVideoTracks()[0].addEventListener('ended',()=>{if(live(id))idle('相机已断开，可重新开启或从相册选择。')},events);
      expectFrame(id);
      await video.play();if(!live(id))return;
      screen('live');note('对齐九格，稳住后自动识别。换面只转整颗。');sayHold();tick(id);
    }catch(e){
      if(live(id))idle(e.name==='NotAllowedError'?'未获相机权限，可从相册选择或返回手动填色。':'相机不可用，请检查权限或从相册选择照片。');
    }
  }
  function adjust(points){
    result=readFrame(frame,points,!points);displayFrame();
  }
  async function album(files){
    if(!files.length)return;
    pending=[];halt();const id=epoch;
    for(const [i,file] of files.entries()){
      screen('loading');note('在本机识别照片…');
      try{
        const img=await localImage(file);if(!live(id))return;
        const scale=side/Math.max(img.naturalWidth,img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
        ctx.fillStyle='#111820';ctx.fillRect(0,0,side,side);ctx.drawImage(img,(side-w)/2,(side-h)/2,w,h);
        frame=ctx.getImageData(0,0,side,side);result=readFrame(frame,null,true);
      }catch{if(live(id))idle('照片无法读取，请换一张清晰的 JPG 或 PNG（小于 32 MB）。');return}
      const part=parsed();
      if(!result.automatic||!part.ok){
        pending=files.slice(i+1);screen('adjust');displayFrame();return;
      }
      if(accept(part,i+1<files.length))return;
    }
  }
  function select(face){
    if(stage==='loading')return;
    target=face;
    if(stage==='adjust'&&frame){dashboard();adjust();return}
    if(stage==='problem'||stage==='choose')screen('idle');
    dashboard();guide();note('按中心色摆好，换面只转整颗，不拧层。');sayHold();
  }
  dialog.addEventListener('click',e=>{
    const action=e.target.closest('[data-action]')?.dataset.action;
    if(!action?.startsWith('cam-'))return;
    e.stopPropagation();
    if(action==='cam-back')leave();
    else if(action==='cam-repeat')sayHold('repeat');
    else if(action==='cam-sound'||action==='cam-voice'){
      if(action==='cam-sound')audible=!audible;
      else{
        voice=!(audible&&voice);audible=true;
        store.save('scanVoice',voice);
      }
      store.save('scanSound',audible);soundButtons();
      if(audible&&voice&&showingHold())sayHold();
      else{stopVoice();prepareSound({sound:audible})}
    }
    else if(action==='cam-edit')leave('manual');
    else if(stage==='choose'&&(action==='cam-next'||action==='cam-prev')){
      choice=(choice+(action==='cam-next'?1:-1)+choices.length)%choices.length;
      dashboard();
    }
    else if(action==='cam-again'){
      for(const f of order)delete faces[f];
      target='F';idle('请重新对准前面，或从相册选择照片。');sayHold();
    }
    else if(action==='cam-album'){
      prepareSound({sound:audible});
      if(stage==='live'||stage==='request')idle('选择照片后会在本机识别。');
      else stopVoice();
      input.click();
    }else if(action==='cam-main'){
      if(stage==='idle')start();
      else if(stage==='choose')useState(choices[choice].state);
      else if(stage==='live'&&frame){halt();screen('adjust');displayFrame()}
      else if(stage==='adjust'&&parsed().ok){
        const rest=pending;pending=[];
        if(!accept(parsed(),rest.length>0)&&rest.length)album(rest);
      }else if(stage==='problem')leave('manual');
    }else if(action==='cam-retake')start();
    else if(action.startsWith('cam-face-'))select(action.at(-1));
    else if(action==='cam-reset')adjust(template());
    else if(action==='cam-rotate'){
      ctx.save();ctx.translate(side,0);ctx.rotate(Math.PI/2);ctx.drawImage(photo,0,0);ctx.restore();
      frame=ctx.getImageData(0,0,side,side);adjust();
    }
  },events);
  input.addEventListener('change',()=>{const files=[...input.files];input.value='';album(files)},events);
  const position=e=>{
    const r=overlay.getBoundingClientRect();return [(e.clientX-r.x)/r.width,(e.clientY-r.y)/r.height].map(v=>Math.max(0,Math.min(1,v)));
  };
  overlay.addEventListener('pointerdown',e=>{
    if(stage!=='adjust'||!e.isPrimary)return;
    const [x,y]=position(e),d=result.points.map(([u,v])=>Math.hypot(x-u,y-v)),dist=Math.min(...d);
    if(dist*overlay.clientWidth>28)return;
    overlay.setPointerCapture(e.pointerId);drag={index:d.indexOf(dist),id:e.pointerId};
  },events);
  overlay.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    const points=result.points.slice();points[drag.index]=position(e);
    if(convex(points))adjust(points);
  },events);
  overlay.addEventListener('lostpointercapture',e=>{if(e.pointerId===drag?.id)drag=null},events);
  dialog.addEventListener('close',()=>{if(!active())cleanup()},events);
  dialog.addEventListener('cancel',cleanup,events);
  function suspend(){if(active()&&['request','live'].includes(stage))idle('已暂停相机，点「开启相机」继续。')}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()},events);
  window.addEventListener('pagehide',suspend,events);
  soundButtons();start();
}
