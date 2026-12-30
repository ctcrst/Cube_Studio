import Cube from 'cubejs/lib/cube.js';
import {HOME,NAMES,apply,parse,scramble,turn,turns,inverse,pretty,describe,isSolved} from './core.js';
import {validate} from './scan.js';
import {formulas,teach,sampleFor,caseFor,stageDone} from './lessons.js';
import {Tape,History} from './tape.js';
import {Transport} from './player.js';
import {CubeView} from './view.js';
import {PhysicalInput} from './physical.js';
import {$,btn,ib,icon,modal,close,toast,store,clock,turnPad,heading,notation} from './ui.js';
import {nav,utilities,tools,identity,freeDock,gestureHelp,freePanel,playDock,playContext,transport,movePrompt,playerPanel,timerDock,scoreList} from './panels.js';
import {settingsPanel,helpDialog,checkDialog,scrambleDialog,methodDialog,speedDialog,listDialog,detailDialog,logDialog,formulaDialog} from './dialogs.js';
import {getSettings,restored,saveFree,loadScores,noteFor,prepareSound,clickSound,animate,reduced} from './session.js';
import {stopVoice} from './scan-voice.js';

const root=$('#app'),canvas=$('#cube'),popup=$('#popup'),panel=$('#panel');
const initial=parse("R' L F2 L' U' R'");
const settings=getSettings(),scores=loadScores();
let free=restored(initial),mode='free',player=null,variant=0,clean=false,padOpen=false;
let timer={phase:'idle',elapsed:0,scramble:[],history:new History(HOME)};
let lessonChoice=0,formulaChoice=0,manual=null,shuffling=null,worker=null,waitJob=null;
let checkpoint=null,queue=[],rateResume=0,hoverMove=null;
const players={};
const scan=new PhysicalInput(openReal);
const current=()=>player?.half?turn(player.state,player.half):player?.state??(mode==='timer'?timer.history.state:free.state);
const busy=()=>!!(manual||shuffling||waitJob||player?.running);
function canTurn(){
  if(busy()||view.expanded||mode==='physical'||player?.kind==='record')return false;
  if(mode==='timer')return ['ready','live'].includes(timer.phase);
  return !player||!!player.training||player.kind==='solve';
}
function dismissTap(){$('#tap').replaceChildren()}
const view=new CubeView(canvas,{canTurn,commit:manualMove,cancel:rebound,tap:tapMenu,dismiss:dismissTap});
function tapMenu(cell){
  if(!canTurn())return;
  const f=cell.face;
  const buttons=[f,f+"'",f+'2'].map(m=>btn('turn-'+m,icon(m.length<2?'RotateCw':m[1]==='2'?'ArrowRightLeft':'RotateCcw',16)+pretty(m),'',describe(m))).join('');
  $('#tap').innerHTML=`<div class="tap-bar"><span>${NAMES[f]}面</span>${buttons}${ib('dismiss','X','取消','',16)}</div>`;
}
function saveSettings(){
  document.documentElement.dataset.scheme=settings.light?'light':'dark';
  $('meta[name="theme-color"]').content=settings.light?'#f1f3f6':'#101216';
  store.save('prefs',settings);
}
function progress(value){
  const range=$('#progress');if(!range||!player)return;
  range.parentElement.style.setProperty('--pct',`${100*value/player.length}%`);
  if(range.valueAsNumber!==Math.round(value))range.value=Math.round(value);
}
function showHints(){
  if(view.expanded||manual||shuffling||waitJob){view.guide();return}
  if(hoverMove&&canTurn()){view.guide({move:hoverMove});return}
  if(!player||player.running||player.partial||!player.move||player.training==='blind'){view.guide();return}
  const m=player.half||player.move;
  view.guide({move:settings.guide?m:null,hand:player.kind==='physical',focus:settings.focus,target:player.block.target,ghost:settings.ghost});
}
function remember(){
  if(player?.kind==='physical') store.save('physical',{start:player.tape.states[0],pos:player.pos,quick:!!player.quick,moves:player.tape.moves});
}
function write(id,html){
  const el=$(id);if(el._source===html)return;
  const y=el.scrollTop;el.innerHTML=html;el._source=html;el.scrollTop=y;
}
// Preserve pointer capture and keyboard focus across turn boundaries. Only a
// new tape or a change of practice mode requires rebuilding the token list.
function updateDock(p){
  const el=$('#dock');
  if(el.owner!==p||el.training!==p.training||!el.querySelector('.player')){
    el.owner=p;el.training=p.training;write('#dock',playDock(p));
  }
  write('.dock-context',playContext(p));write('.transport-row',transport(p));
  const i=p.actionIndex;
  $('.dock-context .count').textContent=`${Math.min(p.length,i+1)} / ${p.length} 步`;
  $('.dock-detail').textContent=i===p.length?'已完成这一段，可以重练或回放。':p.training==='blind'?'凭记忆完成这一组动作。':p.block.why;
  if(!p.training){
    for(const a of ['prev','first'])$(`.transport [data-action=${a}]`).disabled=p.cursor===0&&!p.running;
    for(const a of ['next','last'])$(`.transport [data-action=${a}]`).disabled=p.cursor===p.length&&!p.running;
  }
  const tokens=$('.tokens');
  if(p.training==='blind')tokens.querySelector('b').textContent=p.pos;
  else if(tokens.index!==i){
    tokens.index=i;
    for(const [n,button] of Array.from(tokens.children).entries()){
      button.classList.toggle('past',n<i);button.classList.toggle('active',n===i);
    }
    const sel=tokens.children[i]||tokens.lastElementChild;
    if(sel)tokens.scrollLeft=sel.offsetLeft-tokens.clientWidth*.43;
  }
  progress(p.cursor);
}
function sync(){
  view.cancelSwipe();
  const s=current(),p=player;
  root.dataset.mode=mode;root.dataset.busy=String(busy());root.classList.toggle('clean',clean);
  root.classList.toggle('has-player',!!p);root.classList.toggle('is-exploded',!!view.expanded);
  canvas.dataset.state=s;
  write('#modes',nav(mode));write('#utilities',utilities(settings,mode));
  write('#tools',tools(view,clean));write('#identity',identity(mode,s,p,free,timer));
  let dock,sidebar,help='';
  if(p){
    sidebar=playerPanel(p,variant);help=movePrompt(p);
    if(p.half&&p.training!=='blind')help=`<div class="move-prompt"><b>${pretty(p.half)}</b>再同向转 90°</div>`;
    remember();
  }else if(mode==='timer'){
    dock=timerDock(timer);sidebar=`<section>${heading('计时挑战')}${scoreList(scores)}</section>`;
    if(timer.phase==='live'||timer.phase==='ready')help=`<span id="timer-info">${timer.phase==='ready'?'观察时间 15 秒':timer.history.pos+' 步'}</span>`;
  }else{
    dock=freeDock(free,!!free.shuffle,!!checkpoint);sidebar=freePanel(s,free,variant);help=gestureHelp(view.expanded);
  }
  if(view.expanded)help=gestureHelp(true);
  if(shuffling){dock=btn('skip',icon('SkipForward')+'跳过打乱','secondary');help='正在打乱…'}
  if(waitJob){dock=btn('cancel-job','取消计算','secondary');help='<i class="spinner"></i> 本机求解中，首次计算稍久…'}
  write('#helper',help);
  if(view.expanded||waitJob||shuffling||p&&!p.training||mode==='timer'&&!['ready','live'].includes(timer.phase))padOpen=false;
  root.classList.toggle('pad-open',padOpen);
  if(padOpen)updateKeys(s,p);
  if(dock!=null)write('#dock',dock);else updateDock(p);
  write('#panel',sidebar);
  if(!manual&&!shuffling&&!p?.running&&!p?.partial)view.draw(s);
  showHints();
}
function attach(tape,info,pos=0){
  player?.pause(false);dismissTap();hoverMove=null;padOpen=false;
  if(view.expanded)view.explode(false);
  mode=info.mode;panel.scrollTop=0;
  const p=new Transport(tape,{
    frame:(s,m,t)=>view.draw(s,m,t),change:sync,progress,
    arrive:()=>{if(p.speed<=2)clickSound(settings)}
  });
  Object.assign(p,info);p.speed=settings.speed;
  players[mode]=player=p;
  p.seek(pos);view.orient();
  return p;
}
function lesson(i){
  lessonChoice=i;
  const s=sampleFor(i),blocks=teach(s).filter(x=>x.stage===i);
  attach(new Tape(s,blocks),{mode:'learn',kind:'lesson',chosen:i});
}
function formula(i,custom){
  if(!custom)formulaChoice=i;
  const item=custom||formulas[i];
  const start=caseFor(item.alg);
  attach(new Tape(start,[{...item,moves:parse(item.alg)}]),{mode:'library',kind:'formula',chosen:i});
}
function setMode(next){
  if(next===mode&&next==='free'&&player){takeOver();return}
  if(next===mode&&player&&['library','learn'].includes(next)){stopForDialog();listDialog(player);return}
  if(mode==='timer'&&next!=='timer'&&['ready','live'].includes(timer.phase)){
    modal('离开计时？','<p>离开会放弃本局，不影响之前的成绩。</p>',btn('close','继续挑战','secondary')+btn('abandon-'+next,'放弃本局','primary'));return;
  }
  if(player)player.seek(player.pos,false);
  player=players[next]||null;mode=next;padOpen=false;dismissTap();
  if(view.expanded)view.explode(false);
  if(next==='learn'&&!player){lesson(lessonChoice);return}
  if(next==='library'&&!player){formula(formulaChoice);return}
  if(next==='free'&&player){delete players.free;player=null}
  panel.scrollTop=0;sync();view.orient();
}
function newFree(s,shuffle){
  player?.pause(false);delete players.free;player=null;mode='free';checkpoint=null;
  free=new History(s);free.shuffle=shuffle;saveFree(free);sync();
}
function takeOver(){
  if(!player)return;
  const p=player;p.pause(false);
  if(p.partial)p.seek(p.pos,false);
  const keep={p,mode,h:free};
  const h=new History(p.tape.states[0]);
  for(let i=0;i<p.pos;i++)h.push(p.tape.moves[i]);
  if(p.half)h.push(p.half);
  free=h;mode='free';player=null;delete players.free;checkpoint=keep;saveFree(free);sync();
}
function showCheckpoint(){
  if(!checkpoint)return;
  const old=checkpoint;checkpoint=null;
  mode=old.mode;player=players[mode]=old.p;free=old.h;saveFree(free);sync();
}
function solve(start,real=false,quick=false,resume=null){
  if(isSolved(start)){toast('六面已还原，试试随机打乱。');return}
  player?.pause(false);
  function display(moves){
    const fast=!!moves;
    let blocks=fast?[{moves,title:'快速还原',why:'正对要转动的面判断顺逆。每转完一步，保持中心色拿法不变，再核对下一步。'}]:teach(start);
    // A newer lesson may group turns differently. Never change the user's
    // remaining physical moves to fit a newly generated route.
    if(resume&&!fast&&blocks.flatMap(b=>b.moves).join(' ')!==resume.moves.join(' ')){
      blocks=[{moves:resume.moves,title:'继续上次复原',why:'沿用上次的转动步骤。请先核对当前六面，再继续跟转。'}];
    }
    const t=new Tape(start,blocks);
    if(!isSolved(t.states.at(-1)))throw Error('复原路径校验未通过');
    const p=attach(t,{kind:real?'physical':'solve',mode:real?'physical':'free',quick:fast},resume?.pos||0);
    if(!real)p.play();
  }
  if(resume?.quick){display(resume.moves);return}
  if(!quick){display();return}
  function complete(moves){
    if(!waitJob)return;
    clearTimeout(waitJob.timeout);waitJob=null;
    if(!moves||!moves.length||!isSolved(apply(start,moves))){
      toast('快速计算未完成，已切换到分步教学。',3700);display();
    }else display(moves);
  }
  waitJob={timeout:setTimeout(()=>{stopWorker();complete()},35000)};sync();
  try{
    if(!worker){
      const url=URL.createObjectURL(new Blob([SOLVER_SOURCE],{type:'text/javascript'}));
      try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
    }
    worker.onmessage=e=>complete(e.data.moves);
    worker.onerror=e=>{e.preventDefault();stopWorker();complete()};
    worker.postMessage(start);
  }catch{stopWorker();complete()}
}
function stopWorker(){worker?.terminate();worker=null}
function openReal(s,record,quick){solve(s,true,quick,record)}
function animateScramble(seq){
  player?.pause(false);
  if(view.expanded)view.explode(false);
  const t=new Tape(HOME,[{moves:seq}]);
  const done=()=>{shuffling=null;newFree(t.states.at(-1),seq)};
  view.orient();
  if(settings.instant||reduced()){done();return}
  let prev=0;
  const halt=animate(Math.min(2500,seq.length*83),fraction=>{
    const pos=fraction*seq.length,i=Math.floor(pos);
    if(i!==prev){clickSound(settings);prev=i}
    view.draw(t.states[i],t.moves[i],pos-i);
  },done);
  shuffling=()=>{halt();done()};sync();
}
function moveTween(s,m,grab,end,finish){
  view.cancelSwipe();
  const a=grab?.progress||0,b=grab?.end??end;
  const time=reduced()?1:grab?Math.max(70,Math.min(165,200*Math.abs(b-a))):turns(m)===2?258:192;
  root.dataset.busy='true';
  manual=animate(time,t=>{
    const f=grab?1-(1-t)**3:t*t*(3-2*t);
    view.draw(s,grab?.move||m,a+(b-a)*f);
  },()=>{
    manual=null;finish();sync();
    if(queue.length){
      manualMove(queue.shift());
      // A rejected move has no animation to drain the rest of this burst.
      if(!manual)queue.length=0;
    }
  });
}
function rebound(m,value){
  if(manual)return;
  if(!m||!value){sync();return}
  moveTween(current(),m,{move:m,progress:value,end:0},0,()=>{});
}
function manualMove(m,grab){
  if(manual&&!grab&&queue.length<12){queue.push(m);return}
  if(!canTurn()){
    if(player?.kind==='physical')toast('跟转时请用「下一步」，以免与实物不同步。');
    else if(player&&!player.running&&!player.training)toast('点「我来练」后就能跟着转。');
    if(grab)sync();return;
  }
  if(player&&!player.training)takeOver();
  const s=current();
  let advance=false,half=false;
  if(player){
    const p=player,next=p.half||p.move;
    if(!next){toast('本组已完成，点击重练。');sync();return}
    if(m===next)advance=true;
    else if(next.endsWith('2')&&next[0]===m[0])half=true;
    else{
      toast(p.training==='blind'?'方向或层不对，再试一次。':noteFor(m,next),3000);
      if(grab)rebound(grab.move,grab.progress);else sync();
      return;
    }
  }
  if(mode==='timer'&&timer.phase==='ready'){
    timer.phase='live';timer.start=performance.now();timer.elapsed=0;sync();
  }
  $('#toast').classList.remove('up');dismissTap();hoverMove=null;
  moveTween(s,m,grab,1,()=>{
    clickSound(settings,true);
    if(player){
      if(half)player.half=m;
      if(advance){
        player.half=null;player.seek(player.pos+1,false);
        if(player.pos===player.length){queue.length=0;padOpen=false;toast('做对了！这一组练习已完成。')}
      }
    }else if(mode==='timer'){
      timer.history.push(m);
      if(isSolved(timer.history.state))finishTimer();
    }else{
      free.push(m);saveFree(free);
      if(isSolved(free.state))toast('漂亮！六面全部还原。');
      else if(checkpoint?.p.block.stage!=null&&stageDone(free.state,checkpoint.p.block.stage)&&!checkpoint.done){
        toast('本阶段目标已完成！');checkpoint.done=true;
      }
    }
  });
}
function undo(dir){
  if(mode!=='free'||player||busy())return;
  const n=free.pos+dir;if(n<0||n>free.moves.length)return;
  const m=dir<0?inverse(free.moves[n]):free.moves[free.pos];
  moveTween(free.state,m,null,1,()=>{free.seek(n);saveFree(free);clickSound(settings)});
}
function train(which){
  const p=player;
  if(!p)return;
  p.pause(false);p.half=null; p.loop=false;p.range=null;
  p.training=which;
  if(which){p.dir=1;p.seek(p.pos===p.length?0:p.block.start);view.orient()}
  else p.seek(p.pos);
}
function setPosition(n){if(player){player.half=null;player.dir=1;player.seek(n)}}
function startTimer(){
  player?.pause(false);player=null;delete players.timer;
  const seq=scramble(20);
  timer={phase:'ready',scramble:seq,history:new History(apply(HOME,seq)),elapsed:0,observing:performance.now()};
  view.orient();sync();updateClock();
}
function updateClock(){
  if(mode!=='timer'||!['ready','live'].includes(timer.phase))return;
  if(timer.phase==='live'){
    timer.elapsed=performance.now()-timer.start;
    const el=$('#clock');if(el)el.textContent=clock(timer.elapsed);
    const padClock=$('#pad-clock');if(padOpen&&padClock)padClock.textContent=clock(timer.elapsed);
  }else{
    const el=$('#timer-info'),left=Math.ceil(15-(performance.now()-timer.observing)/1000);
    if(el)el.textContent=left>0?`观察时间 ${left} 秒`:'观察结束 · 转动开始计时';
  }
  timer.frame=requestAnimationFrame(updateClock);
}
function abandon(){
  cancelAnimationFrame(timer.frame);timer={phase:'idle',elapsed:0,scramble:[],history:new History(HOME)};sync();
}
function finishTimer(){
  timer.phase='done';cancelAnimationFrame(timer.frame);timer.elapsed=performance.now()-timer.start;
  const r={date:Date.now(),ms:Math.round(timer.elapsed),scramble:timer.scramble,moves:timer.history.moves};
  scores.unshift(r);scores.splice(50);store.save('scores',scores);queue=[];toast(`还原成功！${clock(r.ms)} · ${r.moves.length} 步`);
}
function replay(i){
  const r=scores[i];
  const t=new Tape(apply(HOME,r.scramble),[{title:'挑战回放',moves:r.moves,why:`成绩 ${clock(r.ms)} · ${r.moves.length} 步。按动作顺序回放，速度可调。`}]);
  attach(t,{mode:'timer',kind:'record'});
}
function updateKeys(s,p){
  const info=p?`<span>已完成 ${p.pos} / ${p.length} 步</span>`:
    mode==='timer'?`<b id="pad-clock" class="mono">${clock(timer.elapsed)}</b>`:
    `<div class="key-history">${ib('undo','Undo2','撤销','',18,!free.pos)}${ib('redo','Redo2','重做','',18,free.pos===free.moves.length)}<span>${free.pos} 步</span></div>`;
  write('#pad-head',`${info}${btn('notation','记号说明','link')}${btn('close-keys','收起 '+icon('ChevronDown',16),'link')}`);
  write('#pad-keys',turnPad(s,variant));
}
function reset(){
  if(player||mode!=='free')return;
  free.seek(0);saveFree(free);view.orient();sync();toast('已回到这局的起点。');
}
function stopForDialog(){
  if(player?.running)player.pause();
  if(player?.partial)setPosition(player.pos);
}
function startSolve(fast){
  if(isSolved(free.state)){toast('已经还原，先随机打乱或手动转动。');return}
  checkpoint=null;solve(free.state,false,fast);
}
function action(a){
  if(!a)return;
  view.cancelSwipe();
  $('#toast').classList.remove('up');
  if(a==='skip'){shuffling?.();return}
  if(a==='cancel-job'){
    if(waitJob){clearTimeout(waitJob.timeout);waitJob=null;stopWorker();sync()}return;
  }
  if(a==='close'){close();return}
  if(a==='close-keys'){padOpen=false;sync();return}
  if(a==='dismiss'){dismissTap();return}
  if(a.startsWith('variant-')){variant=Number(a.slice(8));sync();return}
  if(manual&&a.startsWith('turn-')){manualMove(a.slice(5));return}
  if(manual||shuffling||waitJob)return;
  dismissTap();hoverMove=null;
  if(popup.open&&scan.handle(a,current()))return;
  const [cmd,arg]=a.split('-'),p=player;
  if(cmd==='check'&&mode==='physical'){checkDialog(current(),true,p,arg==='after');return}
  if(a==='shuffle-submit'){
    const n=+$('#length').value,custom=$('#custom-shuffle').value.trim();
    try{
      if(!Number.isInteger(n)||n<1||n>250)throw Error('请输入 1 至 250 的整数步数。');
      const seq=custom?parse(custom):scramble(n);
      if(!seq.length||seq.length>250)throw Error('打乱公式限 1 至 250 步。');
      settings.length=n;settings.instant=$('#instant').checked;saveSettings();close();animateScramble(seq);
    }catch(e){$('#shuffle-warn').textContent=e.message}
    return;
  }
  if(a==='formula-go'){
    try{
      const seq=parse($('#alg').value);
      if(!seq.length||seq.length>150)throw Error('请输入 1 到 150 步。');
      close();formula(-1,{title:'自定义公式',alg:seq.join(' '),why:'已按公式反向准备练习题。练完这一组，魔方会回到六面同色。'});
    }catch(e){$('#alg-warn').textContent=e.message}return;
  }
  if(cmd==='length'){
    $('#length').value=arg;document.querySelectorAll('.scramble-choices button').forEach(el=>el.classList.toggle('active',el.dataset.action===a));return;
  }
  if(['pref','skin','quality'].includes(cmd)||a==='theme'||a==='sound'){
    if(cmd==='pref')settings[arg]=!settings[arg];
    else if(a==='theme')settings.light=!settings.light;
    else if(a==='sound')settings.sound=!settings.sound;
    else settings[cmd]=arg;
    if(a==='sound'||arg==='sound'){prepareSound(settings);clickSound(settings)}
    if(cmd==='skin'||cmd==='quality')view.style(settings.skin,settings.quality);
    saveSettings();sync();if(popup.open)settingsPanel(settings);return;
  }
  if(cmd==='turn'){
    manualMove(arg);return;
  }
  if(cmd==='record'&&['ready','live'].includes(timer.phase)){
    modal('还在计时挑战中','<p>结束这局后再看成绩回放，或放弃本局。</p>',btn('close','继续挑战','primary')+btn('give-up','放弃本局','secondary'));return;
  }
  if(['mode','formula','lesson','jump','abandon','record','view','historypos','rate'].includes(cmd)){
    if(popup.open)close();
    if(cmd==='mode')setMode(arg);
    if(cmd==='abandon'){abandon();setMode(arg)}
    if(cmd==='formula')formula(+arg);
    if(cmd==='lesson')lesson(+arg);
    if(cmd==='jump')setPosition(+arg);
    if(cmd==='record')replay(+arg);
    if(cmd==='historypos'){free.seek(+arg);saveFree(free);sync()}
    if(cmd==='view')view.orient(arg==='reset'?null:arg);
    if(cmd==='rate'){
      settings.speed=p.speed=+arg;saveSettings();
      if(rateResume)p.resume();else sync();rateResume=0;
    }
    return;
  }
  if(popup.open)close();
  if(['settings','physical','help','keys-help','verify','notation','edit-physical','detail','list','custom-formula','scores','keys'].includes(a))stopForDialog();
  switch(a){
    case 'settings':settingsPanel(settings);break;
    case 'physical':
      if(mode==='timer'&&['ready','live'].includes(timer.phase)){toast('请先结束计时挑战。');break}
      scan.open();break;
    case 'edit-physical':scan.open(current());break;
    case 'help':case 'keys-help':helpDialog(a==='keys-help');break;
    case 'notation':notation();break;
    case 'verify':checkDialog(current(),mode==='physical',p);break;
    case 'keys':
      if(mode==='timer'&&!['ready','live'].includes(timer.phase)){toast('开始挑战后即可使用快捷转动。');break}
      if(view.expanded)view.explode(false);
      padOpen=true;sync();break;
    case 'history':logDialog(free);break;
    case 'return':showCheckpoint();break;
    case 'clean':clean=!clean;sync();break;
    case 'lock':view.lock=!view.lock;sync();toast(view.lock?'已锁定观察方向。':'已解锁观察方向。');break;
    case 'explode':stopForDialog();view.explode(!view.expanded);sync();break;
    case 'undo':undo(-1);break;
    case 'redo':undo(1);break;
    case 'solved':newFree(HOME);view.orient();break;
    case 'restart':reset();break;
    case 'scramble':animateScramble(scramble(settings.length));break;
    case 'scramble-options':scrambleDialog(settings.length,settings.instant,validate(store.load('saved','')).ok);break;
    case 'random-state':newFree(Cube.random().asString());view.orient();break;
    case 'save':toast(store.save('saved',current())?'已保存在此浏览器。':'浏览器不允许本地保存。');break;
    case 'load':{const s=store.load('saved');if(validate(s).ok)newFree(s);break}
    case 'solve-options':methodDialog();break;
    case 'solve':case 'quick':startSolve(a==='quick');break;
    case 'from-free':if(isSolved(free.state))toast('练习局面已还原，请先打乱。');else solve(free.state);break;
    case 'first':setPosition(0);break;
    case 'last':setPosition(p.length);break;
    case 'prev':p.step(-1);break;
    case 'next':p.step(1);break;
    case 'play':p.resume();break;
    case 'reverse':p.play(-1);break;
    case 'pause':p.pause();break;
    case 'loop':p.loop=!p.loop;p.range=null;sync();toast(p.loop?'整段循环已开启。':'循环已关闭。');break;
    case 'block-repeat':case 'block-loop':{
      const b=p.block;p.training=null;p.half=null;
      if(a==='block-loop')p.repeatBlock(b);else{p.seek(b.start,false);p.play(1,b.end)}break;
    }
    case 'speed':rateResume=p.running?p.dir:0;p.pause();speedDialog(p);break;
    case 'list':listDialog(p);break;
    case 'detail':detailDialog(p);break;
    case 'custom-formula':formulaDialog();break;
    case 'take':takeOver();break;
    case 'watch':train(null);break;
    case 'practice':train('guide');break;
    case 'blind':train('blind');break;
    case 'practice-reset':train(p.training);break;
    case 'exit-replay':player.pause(false);player=null;delete players.timer;view.orient();sync();break;
    case 'timer-start':startTimer();break;
    case 'give-up':abandon();break;
    case 'scores':modal('挑战成绩',scoreList(scores));break;
  }
}

let press=null,skipClick=null,grip=null;
document.addEventListener('pointerdown',e=>{
  prepareSound(settings);
  skipClick=null;
  // A native range emits no input when a partial turn rounds to the
  // selected detent. Starting a seek must still settle the cube there.
  if(e.target.id==='progress'&&!e.target.disabled&&(player?.running||player?.partial))setPosition(player.cursor);
  const button=e.target.closest('button'),act=button?.dataset.action;
  if(button&&!e.target.closest('#tap'))dismissTap();
  if(!press&&(act==='prev'||act==='next')&&player&&!popup.open&&!button.disabled&&e.isPrimary&&e.button===0){
    const p=player,owner={p,act,id:e.pointerId};
    press=owner;
    owner.timer=setTimeout(()=>{
      if(press!==owner||p!==player||!button.isConnected||button.disabled||popup.open)return;
      owner.speed=p.speed;
      p.speed=Math.max(2,p.speed);p.play(act==='next'?1:-1);
    },420);
  }
  if(!grip&&e.target.classList.contains('grip')){
    grip={id:e.pointerId,y:e.clientY,el:e.target};e.target.setPointerCapture(e.pointerId);
  }
});
function release(e){
  // A second finger may drag the dock while the first is fast-forwarding.
  if(press&&(e.type==='blur'||e.pointerId===press.id)){
    const {p,speed,timer,act,id}=press;press=null;clearTimeout(timer);
    if(speed!=null){
      if(e.type==='pointerup')skipClick={act,id};
      p.speed=speed;
      // Unlike Pause, releasing a held step lands on a physical position.
      if(p===player)p.seek(p.cursor);else p.pause(false);
    }
  }
  if(grip&&(e.type==='blur'||e.pointerId===grip.id)){
    const {y,el}=grip;grip=null;
    if(e.type!=='pointerup'||!el.isConnected)return;
    const dy=e.clientY-y;
    const dock=$('#dock');
    if(dy< -16){if(dock.classList.contains('compact'))dock.classList.remove('compact');else dock.classList.add('detailed')}
    if(dy>16){if(dock.classList.contains('detailed'))dock.classList.remove('detailed');else dock.classList.add('compact')}
  }
}
document.addEventListener('pointerup',release);document.addEventListener('pointercancel',release);
window.addEventListener('blur',release);
document.addEventListener('click',e=>{
  if(e.target===popup){const b=popup.getBoundingClientRect();if(e.clientX<b.x||e.clientX>b.right||e.clientY<b.y||e.clientY>b.bottom)close();return}
  const b=e.target.closest('[data-action]');if(!b||b.disabled)return;
  // Only the native click generated by this hold is redundant. Keyboard
  // activation and a fresh tap on any control must still work immediately.
  if(e.detail&&skipClick?.act===b.dataset.action&&(e.pointerId==null||e.pointerId===skipClick.id)){
    skipClick=null;return;
  }
  action(b.dataset.action);
});
document.addEventListener('input',e=>{
  if(e.target.id==='progress'&&player&&!e.target.disabled)setPosition(e.target.valueAsNumber);
});
document.addEventListener('change',e=>{
  if(e.target.dataset.center)scan.swap(e.target.dataset.center,e.target.value);
});
document.addEventListener('pointerover',e=>{
  if(e.pointerType!=='mouse'||!canTurn())return;
  const button=e.target.closest('[data-action^="turn-"]');
  if(button){hoverMove=button.dataset.action.slice(5);showHints()}
});
document.addEventListener('pointerout',e=>{
  if(hoverMove&&e.target.closest('[data-action^="turn-"]')){hoverMove=null;showHints()}
});
document.addEventListener('keydown',e=>{
  if(e.target.id==='progress'&&(player?.partial||player?.running)){
    const {cursor,length}=player;
    const prev=Math.ceil(cursor)-1,next=Math.floor(cursor)+1;
    const target={Home:0,End:length,ArrowLeft:prev,ArrowDown:prev,ArrowRight:next,ArrowUp:next}[e.key];
    if(Number.isInteger(target)){e.preventDefault();setPosition(target);return}
  }
  if(popup.open||e.altKey||e.repeat||e.target.matches('textarea,select,input'))return;
  const k=e.key.toUpperCase();prepareSound(settings);
  if(k==='ESCAPE'){clean=padOpen=false;dismissTap();sync();return}
  if(e.ctrlKey||e.metaKey){if(k==='Z'){e.preventDefault();undo(e.shiftKey?1:-1)}return}
  if(/^[URFDLBMES]$/.test(k)){e.preventDefault();manualMove(k+(e.shiftKey?"'":""));return}
  if(player&&!player.training&&[' ','ARROWLEFT','ARROWRIGHT'].includes(k)){
    e.preventDefault();action(k===' '?player.running?'pause':'play':k==='ARROWLEFT'?'prev':'next');
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopVoice();if(player?.running)player.pause()}});
window.addEventListener('pagehide',stopVoice);
window.addEventListener('resize',dismissTap);
saveSettings();view.style(settings.skin,settings.quality);sync();root.dataset.ready='true';
