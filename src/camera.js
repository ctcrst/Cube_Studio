import {FACES,NAMES,COLORS,center,topFace,offset} from './core.js';
import {blankFaces,validate,completeScan,scanCandidates,visibleConflict,repairOrientations} from './scan.js';
import {template,convex} from './grid-fit.js';
import {readFrame,orient,mergeFaces,Stability} from './vision.js';
import {drawGuide} from './scan-preview.js';
import {$,btn,ib,icon,modal,grid,tag,net,toast} from './ui.js';

const order='FRBLUD',side=480;
const opposite=f=>FACES[(FACES.indexOf(f)+3)%6];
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
      <div class="segments cam-modes">${btn('cam-corner','双角快扫')}${btn('cam-single','逐面扫描')}</div>
      <div class="segments cam-choices" hidden>${btn('cam-prev',icon('ChevronLeft',16)+'上一种')}<span role="status"></span>${btn('cam-next','下一种'+icon('ChevronRight',16))}</div>
      <div class="cam-instruction"><b></b><div class="cam-hold"></div></div>
      <div class="cam-note" role="status"></div>
      <div class="cam-faces"></div>
      <div class="row cam-options"><label>扫齐后<select id="cam-method" aria-label="扫齐后的解法"><option value="quick">少步跟转</option><option value="lesson">分步教学</option></select></label>
        <div class="cam-tools" hidden>${ib('cam-retake','Camera','重新拍摄')}${ib('cam-rotate','RotateCw','照片顺转 90°')}${ib('cam-reset','RefreshCcw','重置角点')}</div>
        ${btn('cam-edit','手动补色','link')}${btn('cam-again','重扫六面','link')}</div>
      <small class="cam-privacy">${icon('Lock',13)} 图像只在本机识别，不上传、不保存</small>
      <input type="file" hidden multiple accept="image/*" aria-label="从相册选择魔方照片">
    </div></div>`,
    `${btn('cam-back',icon('ChevronLeft',15)+'返回填色','link')}${btn('cam-album',icon('ImagePlus',17)+'相册','secondary')}${btn('cam-main','','primary')}`,
    'camera-dialog',false,'<span class="cam-count"></span>');
  const dialog=$('#popup'),view=$('.cam-view'),video=view.querySelector('video'),overlay=$('.cam-guide');
  const photo=$('.cam-photo'),ctx=photo.getContext('2d',{willReadFrequently:true}),input=dialog.querySelector('input');
  const button=name=>dialog.querySelector(`[data-action="cam-${name}"]`);
  const listeners=new AbortController(),events={signal:listeners.signal},gate=new Stability();
  const base=blankFaces(scheme),faces={},singles=new Set();
  const count=()=>Object.keys(faces).length,missing=()=>[...order].find(f=>!faces[f]);
  const color=f=>center(scheme,f),name=f=>COLORS[color(f)]+'心';
  let corner=true,pose='UFR',target='F',stage='idle',epoch=0,timer=0,watchdog=0,lastTime=-1;
  let frame=null,result=null,drag=null,pending=[];
  let choices=[],choice=0;
  const active=()=>!events.signal.aborted&&dialog.open&&view.isConnected;
  const live=id=>active()&&id===epoch;
  const expected=()=>[...(corner?pose:target)].map(color);
  function parsed(){
    const views=stage==='adjust'?result.views:result.automatic||result.views;
    const part=orient(views,scheme,corner?null:target);
    if(corner&&part.ok)part.issue=visibleConflict(mergeFaces(base,part.faces))?.message;
    return part;
  }
  function note(text,warn=false){
    const el=$('.cam-note');if(el.textContent!==text)el.textContent=text;
    el.classList.toggle('warn',warn);
  }
  function halt(){
    epoch++;clearTimeout(timer);clearTimeout(watchdog);gate.reset();lastTime=-1;drag=null;
    stop(video.srcObject);video.srcObject=null;
  }
  function cleanup(){
    listeners.abort();halt();input.value='';frame=result=null;pending=[];
    ctx.clearRect(0,0,side,side);overlay.getContext('2d').clearRect(0,0,720,720);
  }
  function leave(method,accepted=faces){
    const mode=method==='solve'?$('#cam-method').value:method;
    const anchors=Object.keys(faces).filter(f=>!singles.has(f));
    cleanup();finish(mode?accepted:null,mode,anchors);
  }
  function dashboard(){
    const choosing=stage==='choose',review=stage==='problem'||choosing;
    const state=choosing?choices[choice].state:mergeFaces(base,faces);
    $('.cam-count').textContent=`已扫 ${count()} / 6 面`;
    $('.cam-modes').hidden=choosing;$('.cam-choices').hidden=!choosing;
    for(const kind of ['corner','single']){
      const el=button(kind),selected=corner===(kind==='corner');
      el.classList.toggle('active',selected);el.setAttribute('aria-pressed',selected);
      el.disabled=stage==='loading'||review||(kind==='corner'&&count()===6);
    }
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
      title.textContent=corner?(count()?'按中心色转动整颗，不拧层':'对准一个角，同时露出三面'):`${faces[target]?'重扫':'对准'}${NAMES[target]}面，保持上边水平`;
      hold.innerHTML=corner?show(pose[0],'在上')+show(pose[1],'左下')+show(pose[2],'右下'):show(target,'朝你')+show(topFace[target],'在上');
    }
    $('.cam-faces').innerHTML=[...order].map(f=>{
      const selected=!review&&(corner?pose.includes(f):target===f);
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
    $('.cam-flag').textContent={idle:'拿法示意',request:'等待授权',live:'自动识别',loading:'照片',problem:'核对颜色',choose:'核对朝向',adjust:''}[next];
    $('.cam-review').replaceChildren();
    dashboard();
  }
  function guide(){
    frame=result=null;drag=null;gate.reset();ctx.clearRect(0,0,side,side);
    drawGuide(overlay,template(corner),expected());
  }
  function idle(text){halt();screen('idle');guide();note(text)}
  function useState(state,message){
    const accepted=Object.fromEntries([...order].map(f=>[f,state.slice(offset(f),offset(f)+9)]));
    leave('solve',accepted);if(message)toast(message,4500);
    return true;
  }
  function accept(part,morePhotos=false){
    const seen=Object.keys(part.faces);
    if(corner&&stage!=='adjust'&&seen.every(f=>faces[f])){note('这些面已收录，请换一个角，或点小图重扫。');return false}
    for(const f of seen)if(!corner||!faces[f]||stage==='adjust'){
      faces[f]=part.faces[f];
      // A single centre identifies the face, not which edge was at the top.
      // A corner shot fixes the axes of all three faces together.
      if(corner)singles.delete(f);else singles.add(f);
    }
    const state=mergeFaces(base,faces);
    if(count()===5&&!morePhotos){
      const completed=completeScan(state,[...singles]);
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
      const repairs=partial?scanCandidates(state,[...singles],maxChoices+1).map(state=>({state})):repairOrientations(state,[...singles]);
      if(repairs.length===1){
        const {state:aligned,changes}=repairs[0];
        if(partial)return useState(aligned,'已推算出不清晰的色格，请核对实物。');
        return useState(aligned,`已对齐 ${changes.length} 张照片的方向，未改色。请核对实物。`);
      }
      halt();guide();
      if(repairs.length&&(!partial||repairs.length<=maxChoices)){
        screen('choose',repairs);
        note(partial?'已推算不清晰的色格，圆点标出不同处。':'圆点标出不同的格子，不用拧魔方。');return true;
      }
      screen('problem');$('.cam-review').innerHTML=net(state,'cam-face-',false,check.bad);
      if(check.bad.length)$('.cam-flag').textContent='核对圆点处';
      note(check.message,true);return true;
    }
    if(corner&&count()===3)pose=[seen[0],seen[2],seen[1]].map(opposite).join('');
    if(count()>3)corner=false;
    target=missing();
    if(stage!=='live')screen('idle');else dashboard();
    guide();note(corner?'已收录三面。翻到对角，扫齐自动求解。':`已收录，接着扫${name(target)}这一面。`);
    return false;
  }
  function displayFrame(){
    const part=parsed();
    const fitted=result.fit>=.45;
    if(stage==='adjust'){
      drawGuide(overlay,result.points,expected(),result,true);
      button('main').disabled=!part.ok||!convex(result.points);
      const hint=result.views.some(v=>v.includes('?'))?'拖蓝点对齐格线，问号格可稍后手动补色。':'拖动蓝点微调角和交点，确认每格圆点的颜色。';
      note(part.reason||part.issue||hint,!!part.issue);
      return;
    }
    if(fitted)drawGuide(overlay,result.points,expected(),result);
    else drawGuide(overlay,template(corner),expected());
    const duplicate=corner&&part.ok&&Object.keys(part.faces).every(f=>faces[f]);
    const good=result.automatic&&part.ok&&!part.issue&&!duplicate;
    if(gate.accept(good?result.automatic.join(''):null,performance.now())){accept(part);return}
    note(duplicate?'这三面已收录，请翻到对角。':good?'识别到格线，保持不动…':result.reason||part.reason||part.issue);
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
        frame=ctx.getImageData(0,0,side,side);result=readFrame(frame,corner);displayFrame();
      }catch{idle('相机画面不可用，请重新开启或从相册选取。');return}
    }
    if(live(id))timer=setTimeout(()=>tick(id),125);
  }
  async function start(){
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
      screen('live');note('保持稳定，识别后自动收录。');tick(id);
    }catch(e){
      if(live(id))idle(e.name==='NotAllowedError'?'未获相机权限，可从相册选择或返回手动填色。':'相机不可用，请检查权限或从相册选择照片。');
    }
  }
  function adjust(points){
    result=readFrame(frame,corner,points,!points);displayFrame();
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
        frame=ctx.getImageData(0,0,side,side);result=readFrame(frame,corner,null,true);
      }catch{if(live(id))idle('照片无法读取，请换一张清晰的 JPG 或 PNG（小于 32 MB）。');return}
      const part=parsed();
      if(!result.automatic||!part.ok||part.issue){
        pending=files.slice(i+1);screen('adjust');displayFrame();return;
      }
      if(accept(part,i+1<files.length))return;
      if(stage==='loading'){screen('idle');guide()}
    }
  }
  function select(single){
    if(stage==='loading')return;
    corner=!single;target=single||missing()||'F';
    if(corner){
      const score=p=>[...p].filter(f=>!faces[f]).length;
      for(const p of ['UFR','URB','UBL','ULF','DFL','DLB','DBR','DRF'])if(score(p)>score(pose))pose=p;
    }
    if(stage==='adjust'&&frame){dashboard();adjust();return}
    if(stage==='problem'||stage==='choose')screen('idle');
    dashboard();guide();note(corner?'一次拍三面，保持稳定。':'按提示摆正中心色。换面只转整颗，不拧层。');
  }
  dialog.addEventListener('click',e=>{
    const action=e.target.closest('[data-action]')?.dataset.action;
    if(!action?.startsWith('cam-'))return;
    e.stopPropagation();
    if(action==='cam-back')leave();
    else if(action==='cam-edit')leave('manual');
    else if(stage==='choose'&&(action==='cam-next'||action==='cam-prev')){
      choice=(choice+(action==='cam-next'?1:-1)+choices.length)%choices.length;
      dashboard();
    }
    else if(action==='cam-again'){
      for(const f of order)delete faces[f];
      singles.clear();
      corner=true;pose='UFR';target='F';idle('请重新对准一个角，或从相册选择照片。');
    }
    else if(action==='cam-album'){
      if(stage==='live'||stage==='request')idle('选择照片后会在本机识别。');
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
    else if(action==='cam-single')select(missing()||target);
    else if(action==='cam-corner')select(null);
    else if(action.startsWith('cam-face-'))select(action.at(-1));
    else if(action==='cam-reset')adjust(template(corner));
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
  start();
}
