import {COLORS,pretty,describe,center,turns,isSolved,mid,inverse,topFace} from './core.js';
import {lessons,formulas} from './lessons.js';
import {btn,ib,icon,pad,heading,net,turnPad,hold,tag,on,disabled,rowItem,clock,escape} from './ui.js';

export const modes=[['free','Box','自由练习'],['learn','GraduationCap','分步教学'],['library','BookOpen','公式库'],['timer','Timer','计时挑战']];
export function nav(mode){return modes.map(([id,ic,text])=>btn('mode-'+id,icon(ic)+`<span>${text}</span>`,on(id===mode),'',id===mode?'aria-current="page"':'')).join('')}
export function utilities(settings,mode){
  return btn('physical',icon('ScanLine',18)+'实体复原','physical-btn'+on(mode==='physical'))+
    '<i class="divide"></i>'+ib('sound',settings.sound?'Volume2':'VolumeX',settings.sound?'关闭转动音效':'开启转动音效','desktop')+
    ib('theme',settings.light?'Moon':'Sun',settings.light?'深色模式':'浅色模式')+ib('settings','SlidersHorizontal','偏好设置');
}
export function tools(view,clean){
  return ib('view-reset','Rotate3D','重置视角')+ib('lock',view.lock?'Lock':'LockOpen',view.lock?'解锁视角':'锁定视角',on(view.lock)+' desktop')+
    ib('explode','Boxes',view.expanded?'拼合魔方':'分解结构',on(view.expanded))+
    ib('verify','LayoutGrid','六面展开图','mobile')+ib('clean',clean?'Minimize':'Maximize',clean?'退出专注':'专注模式','desktop');
}
export function identity(mode,s,p,history,timer){
  let title='三阶魔方',sub='',act='';
  if(mode==='physical'){title='实体复原';act='edit-physical';sub='校正颜色'}
  else if(mode==='learn'){title='分步教学';act='list';sub='课程目录'}
  else if(mode==='library'){title=p.block.title;act='list';sub='切换公式'}
  else if(mode==='timer'){title=p?'挑战回放':'计时挑战';act=p?'exit-replay':'scores';sub=p?'退出回放':'成绩'}
  else if(p){title=p.quick?'快速还原':'还原演示';act='take';sub='我来接管'}
  if(p?.training) title=p.training==='blind'?'默练公式':'跟着练习';
  const status=isSolved(s)?'已还原':history.pos?'练习中':'已打乱';
  const auxiliary=act?btn(act,`${sub}${icon('ChevronDown',14)}`,'link subtle'):`<span class="status ${isSolved(s)?'done':''}"><i></i>${status}</span>`;
  return `<div class="stage-title"><h1>${title}</h1>${auxiliary}</div>`;
}
export function freeDock(h,hasLast,canResume){
  return `<div class="mobile-info mobile">${btn('history',icon('History',16)+`${h.pos} 步`,'subtle')}${btn('keys',icon('Grid3X3',16)+'快捷转动','subtle')}${btn('restart',icon('RotateCcw',16)+'重练','subtle')}</div>
    <div class="actions">
     <div class="pair">${ib('undo','Undo2','撤销','',20,!h.pos)}${ib('redo','Redo2','重做','',20,h.pos===h.moves.length)}</div>
     <span class="split">${btn('scramble',icon('Shuffle',19)+'随机打乱','secondary')}${ib('scramble-options','ChevronDown','打乱选项','secondary',16)}</span>
     <span class="split solid">${btn('solve',icon('Play',18)+'自动还原','primary','分步演示还原')}${ib('solve-options','ChevronDown','还原方式','primary',16)}</span>
    </div>${canResume?btn('return','返回接管前','link back-to'):''}`;
}
export function gestureHelp(exploded=false){
  if(exploded)return `${icon('Boxes',16)} 结构视图 · 拖动观察 ${btn('explode','拼合魔方','link')}`;
  return `${icon('Pointer',16)}<span>拖动色块转层</span><i>·</i><span>拖动空白转视角</span><span class="desktop">·</span><span class="desktop">滚轮缩放</span>`;
}
export function historyPanel(h){
  const seq=h.moves.slice(0,h.pos);
  return `${heading(`转动记录 <em>${h.pos} 步</em>`,ib('restart','RotateCcw','从本局起点重练','',17))}
    <div class="record-line">${seq.length?`${seq.slice(-6).map(m=>`<b>${pretty(m)}</b>`).join('')}${ib('history','History','查看全部转动','',17)}`:'<span>转动魔方后，操作会记录在这里</span>'}</div>`;
}
export function freePanel(state,h,variant){
  return `<section class="net-panel">${heading('六面展开图',ib('verify','Expand','放大查看','',17))}
     ${net(state)}<small>点选任意面，切换观察角度</small></section>
   <section>${heading('快捷转动',btn('notation',icon('CircleHelp',15)+'记号说明','link subtle'))}${turnPad(state,variant)}</section>
   <section class="history-panel">${historyPanel(h)}</section>
   <section class="panel-foot">${btn('help',icon('MousePointer2',16)+'操作指南','subtle')}${btn('keys-help',icon('Keyboard',18)+'快捷键','subtle')}</section>`;
}
const isEnd=p=>p.actionIndex===p.length;
export function titleFor(p){
  if(p.block.stage==null)return p.block.title;
  return `${pad(p.block.stage+1)}　${lessons[p.block.stage].title}`;
}
export function lessonList(p){
  return `<div class="course-list">${lessons.map(({title},i)=>{
    const found=p.tape.blocks.find(b=>b.stage===i),complete=found?p.pos>=p.tape.blocks.filter(b=>b.stage===i).at(-1).end:p.kind==='solve'||p.kind==='physical';
    const copy=found?`${p.tape.blocks.filter(b=>b.stage===i).reduce((n,b)=>n+b.moves.length,0)} 步`:complete?'已满足':'单项练习';
    const dest=found?`jump-${found.start}`:complete?'':'lesson-'+i;
    return btn(dest,`<b>${complete?icon('Check',15):pad(i+1)}</b><span>${title}</span><small>${copy}</small>`,'stage-item'+on(p.block.stage===i),title,disabled(!dest));
  }).join('')}</div>`;
}
export function formulaList(selected,hidden=false){
  return `<div class="formula-list">${formulas.map((item,i)=>rowItem('formula-'+i,item.title,hidden?'':`<span class="mono">${prettyAlg(item.alg)}</span>`,`<em>${pad(i+1)}</em>`,selected===i)).join('')}</div>`;
}
const prettyAlg=alg=>alg.replaceAll("'",'′');
export function timelineList(p){
  return p.tape.blocks.map(b=>rowItem('jump-'+b.start,escape(b.title),`${b.start+1} – ${b.end} 步`,icon(b.end<=p.pos?'Check':'Layers3',18),p.block===b)).join('');
}
export function tutorButtons(p){
  return `<div class="practice-buttons">${p.training?btn('watch',icon('CirclePlay',17)+'看演示','secondary'):
    btn('practice',icon('Hand',17)+'我来练','secondary')}${p.training==='blind'?btn('practice',icon('Eye',16)+'显示提示','secondary'):btn('blind',icon('EyeOff',16)+'隐藏答案','secondary')}</div>`;
}
export function playerPanel(p,variant){
  const b=p.block,end=isEnd(p),real=p.kind==='physical',formula=p.kind==='formula';
  const context=p.quick?'按当前颜色计算的快速解法':formula?'公式练习':b.stage!=null?lessons[b.stage].title:'回放';
  const summary=p.training==='blind'?'<p>凭记忆完成当前公式，正确的动作会自动记录。</p>':`<h3>${escape(b.title)}</h3><p>${escape(b.why)}</p>`;
  const act=p.kind==='solve'?btn('take',icon('Hand',15)+'接管','link'):real?btn('edit-physical','校正颜色','link'):btn('notation','记号说明','link');
  let extra='';
  if(real)extra=`<section class="real-panel">${heading('与实物核对',btn('verify','放大','link'))}${hold(p.state)}${net(p.state,false)}<small>对照现在的六面，确认后继续</small></section>`;
  else if(formula)extra=`<section class="library-panel">${heading('公式库',btn('custom-formula','自定义','link'))}${formulaList(p.chosen,p.training==='blind')}</section>`;
  else if(p.kind==='lesson'||p.kind==='solve'&&!p.quick)extra=`<section>${heading(p.kind==='lesson'?'七步层先法':'还原阶段',btn('list','目录','link'))}${lessonList(p)}</section>`;
  else extra=`<section class="net-panel">${heading('六面展开图',ib('verify','Expand','放大查看'))}${net(p.state)}</section>`;
  if(p.training)extra=`<section>${heading('快捷转动',btn('notation','记号','link'))}${turnPad(p.state,variant)}</section>`+extra;
  return `<section class="lesson-intro">${heading(end?'本段已完成':context,act)}${end?`<p>${isSolved(p.state)?'六面颜色已经全部对齐。':'本阶段的目标已经完成。'} 可以回放，或从这里继续。</p>`:summary}
    ${!real&&p.kind!=='record'?tutorButtons(p):''}${real?btn('verify',icon('ScanLine',16)+'核对当前六面','secondary wide'):''}</section>${extra}
    ${real||p.kind==='solve'?`<section>${heading('分组步骤',btn('list','查看全部','link'))}${timelineList(p)}</section>`:''}`;
}
function tokenRow(p){
  const {moves}=p.tape;
  if(p.training==='blind')return `<div class="tokens blind"><span>${icon('EyeOff',16)} 已完成 <b></b> / ${p.length} 步</span></div>`;
  return `<div class="tokens">${moves.map((m,i)=>btn('jump-'+i,pretty(m),i===p.tape.index[i].start?'first-token':'',`第 ${i+1} 步 · ${describe(m)}`)).join('')}</div>`;
}
export function handCue(s,m){
  const f=m[0],n=turns(m);
  const side={R:['最右列','上','下'],L:['最左列','下','上'],U:['最上排','左','右'],D:['最下排','右','左']}[f];
  if(side)return `看正面，${side[0]}${n===2?'转半圈':`向${side[n>0?1:2]}拨 90°`}`;
  const face=k=>COLORS[center(s,k)]+'心';
  return `正对${face(f)}，${face(topFace[f])}在上，${n===2?'转半圈':(n>0?'顺':'逆')+'时针转'}`;
}
export function movePrompt(p){
  if(p.holdUntil)return `<div class="move-prompt complete">${icon('Repeat2',18)}${p.range?'本组':'本段'}即将重播</div>`;
  if(isEnd(p))return `<div class="move-prompt complete">${icon('CircleCheck',20)}${isSolved(p.state)?'六面已还原':'这一段完成了'}</div>`;
  if(p.training==='blind')return `<div class="move-prompt">${icon('EyeOff',18)} 试着默练这一组</div>`;
  const m=p.tape.moves[p.actionIndex];
  const f=m[0],centerFace=mid[f]||f;
  const back=p.backing,displayed=back?inverse(m):m;
  const color=center(p.state,centerFace),real=p.kind==='physical';
  const prompt=`<div class="move-prompt">${tag(color,real?COLORS[color]+'心':'')}<b>${pretty(displayed)}</b><span>${back?'退回 · ':''}${describe(displayed)}</span>${icon(turns(displayed)<0?'RotateCcw':'RotateCw',17)}</div>`;
  return real?`<div class="hand-step">${prompt}<div class="hand-cue">${handCue(p.state,displayed)}</div></div>`:prompt;
}
export function transport(p){
  const real=p.kind==='physical',isPlaying=p.running,training=!!p.training,end=isEnd(p);
  const speed=btn('speed',`${p.speed}× ${icon('ChevronDown',14)}`,'speed','播放速度');
  const play=ib(isPlaying?'pause':'play',isPlaying?'Pause':'Play',isPlaying?'暂停':end?'从头播放':'连续播放','play-button',22);
  const reverse=ib('reverse','Rewind','连续倒放',on(p.running&&p.dir===-1),17);
  const next=real?btn('next',`下一步 ${icon('StepForward',16)}`,'primary real-next','下一步'):ib('next','StepForward','下一步','',21);
  const controls=training?`<div class="train-tools">${btn('practice-reset',icon('RotateCcw',17)+'重练','secondary')}${btn('keys',icon('Grid3X3',17)+'转动键','secondary')}${btn(p.training==='blind'?'practice':'blind',icon(p.training==='blind'?'Eye':'EyeOff',16)+(p.training==='blind'?'提示':'默练'),'secondary')}</div>`:
   `<div class="transport">${ib('first','SkipBack','回到开头','',17)}${reverse}${ib('prev','StepBack','上一步','',21)}${play}${next}${ib('last','SkipForward','跳到结尾','',17)}</div>`;
  return training?controls:speed+controls+ib('loop','Repeat2','循环播放',on(p.loop),19);
}
export function playContext(p){
  const end=isEnd(p),training=!!p.training;
  const extra=training?btn('watch',icon('CirclePlay',16)+'看演示','link'):
    p.kind==='physical'?btn('verify',icon('ScanLine',16)+'核对','link'):
    p.kind==='solve'&&end?btn('scramble',icon('Shuffle',16)+'再打乱','link'):
    p.kind==='solve'?btn('take',icon('Hand',16)+'接管','link'):
    p.kind==='record'?btn('scores','成绩','link'):btn('practice',icon('Hand',16)+'我来练','link');
  const stage=end&&p.kind==='lesson'&&p.chosen<6?btn(`lesson-${p.chosen+1}`,'下一课 '+icon('ArrowRight',15),'link'):btn('detail',`${titleFor(p)} ${icon('ChevronRight',14)}`,'link dock-title');
  return `${stage}<span class="count"></span>${extra}`;
}
export function playDock(p){
  const real=p.kind==='physical';
  return `<div class="player ${real?'real':''}">
    <div class="grip mobile"></div>
    <div class="row dock-context"></div>
    <div class="dock-detail"></div>
    ${real?`<div class="holding mobile">${hold(p.state)}</div>`:''}
    ${tokenRow(p)}
    <div class="scrubber">
      <input type="range" id="progress" min="0" max="${p.length}" value="${p.pos}" step="1" aria-label="${p.training?'练习':'播放'}进度" ${disabled(p.training)}>
      <span class="rail" aria-hidden="true"></span>
    </div>
    <div class="transport-row"></div>
   </div>`;
}
export function timerDock(t){
  const live=t.phase==='live',ready=t.phase==='ready',done=t.phase==='done';
  const title=live?'计时中':ready?'观察魔方，第一次转动即开始':done?'还原成功':'随机打乱，挑战你的个人纪录';
  return `<div class="timer-box" data-scramble="${t.scramble.join(' ')}"><small>${title}</small><strong id="clock">${clock(t.elapsed)}</strong><div class="actions">${ib('scores','Trophy','查看成绩','secondary')}${btn(live||ready?'give-up':'timer-start',icon(live||ready?'Square':'Shuffle',18)+(live||ready?'放弃本局':done?'再来一局':'开始挑战'),'primary')}${ib('keys','Grid3X3','快捷转动','secondary')}</div></div>`;
}
export function scoreList(scores){
  if(!scores.length)return '<p>还没有成绩。打乱后开始转动，六面还原时自动记录用时。</p>';
  const best=Math.min(...scores.map(r=>r.ms));
  const mean=scores.reduce((a,b)=>a+b.ms,0)/scores.length;
  return `<div class="stats"><span>最佳成绩<b>${clock(best)}</b></span><span>平均用时<b>${clock(mean)}</b></span></div><h3>最近记录</h3>${scores.map((r,i)=>rowItem('record-'+i,clock(r.ms),`${r.moves.length} 步 · ${new Date(r.date).toLocaleDateString('zh-CN')}`,icon(r.ms===best?'Trophy':'CirclePlay',18))).join('')}`;
}
