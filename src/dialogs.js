import {btn,icon,modal,rowItem,escape,on,net,grid,hold,entries} from './ui.js';
import {COLORS,center,topFace,pretty,describe,turn} from './core.js';
import {lessonList,formulaList,timelineList,tutorButtons,titleFor} from './panels.js';
import {lessons} from './lessons.js';

export function settingsPanel(s){
  const sw=(k,name)=>btn('pref-'+k,`<span>${name}</span><i class="switch"></i>`,'switch-row'+on(s[k]),'',`role="switch" aria-checked="${!!s[k]}"`);
  modal('偏好设置',`<h3>魔方外观</h3><div class="skin-grid">${[['black','经典黑框'],['speed','竞速无贴纸'],['white','极简白框'],['clear','半透明']].map(([k,v])=>btn('skin-'+k,`<i class="skin ${k}"><b></b><b></b><b></b><b></b></i>${v}`,on(s.skin===k))).join('')}</div>
    <h3>渲染质量</h3><div class="segments">${entries([['auto','自适应'],['high','精细'],['low','省电']],'quality',s.quality)}</div>
    <div class="pref-list">${sw('light','浅色界面')}${sw('sound','转动音效')}${'vibrate' in navigator?sw('vibrate','触觉反馈'):''}${sw('focus','教学时淡化无关色块')}${sw('ghost','标出目标位置')}${sw('guide','显示转向箭头')}${sw('instant','立即完成打乱')}</div>
    <h3>实体扫描</h3><div class="pref-list">${sw('scanVoice','语音提示魔方拿法')}${sw('scanLesson','扫完后用分步教学')}</div>
    ${rowItem('notation','转动记号与参考资料','',icon('BookOpen',17))}${rowItem('help','操作指南','',icon('CircleHelp',17))}
    <p class="fine">Cube Studio · 直接扫描版<br>在此浏览器本地保存设置、练习记录和实体复原进度。数据不会上传。</p>`,btn('close','完成','primary'));
}
export function helpDialog(keyboard=false){
  const keys=`<h3>键盘控制</h3><p><b>R L U D F B</b>　对应面顺时针<br><b>Shift + 字母</b>　逆时针<br><b>⌘ / Ctrl + Z</b>　撤销，加 Shift 重做<br><b>空格</b>　播放 / 暂停<br><b>←　→</b>　退后 / 前进一步<br><b>Esc</b>　关闭窗口或退出专注</p>`;
  modal(keyboard?'快捷键':'操作指南',keyboard?keys:`<h3>怎么转动？</h3>
    <p>在色块上横划或竖划，魔方会跟手转层。短划松手回弹，长划可转半圈。也可轻点色块，选转向或使用「快捷转动」。</p>
    <h3>怎么换角度？</h3><p>拖动空白或双指平移，双指捏合或用滚轮缩放。双击空白回到标准视角。点展开图上的面可以正对它。观察视角不会改变公式的正面。</p>
    <h3>手里有一颗魔方？</h3><p>点「实体扫描」并允许相机。画面出现约一秒后，按语音和色卡拿好魔方，如「蓝色中心朝镜头，黄色中心朝上」。让正面九格填满方框，稳住，听到短音再换面。只转整颗魔方，不拧层。需要补扫时，照提示再拍就好。</p>
    <p>点「重听」再听一次，点喇叭静音。图像只在本机识别，不使用麦克风。默认用较少步骤跟转，也可以在偏好设置里开启分步教学。</p>
    <p>跟转时，单箭头转 90°，双箭头转半圈。按「核对」对比这一步转动前后的六面颜色。确认和实物一致，再点「下一步」。</p>
    <h3>怎么控制进度？</h3><p>点公式跳到该动作之前，拖进度条定位。长按上一步或下一步可连续倒放或快进。播放中可以暂停，再从同一角度继续。</p>${keys}`,btn('notation','记号说明','secondary')+btn('close','明白了','primary'));
}
export function checkDialog(s,real,p,after=false){
  const move=real&&p?.move,next=move?turn(s,move):s;
  const tabs=move?`<div class="segments check-tabs">${btn('check-before','转动前 · 当前',on(!after))}${btn('check-after','这一步转完后',on(after))}</div>`:'';
  const hints=move?`<h3>第 ${p.pos+1} 步 · ${pretty(move)} ${describe(move)}</h3>
    <p>正对${COLORS[center(s,move[0])]}色中心，${COLORS[center(s,topFace[move[0]])]}心在上，看清顺逆。转完恢复原拿法。</p>
    <div class="before-after"><div><small>转动前</small>${grid(s,move[0],false)}</div>${icon('ArrowRight')}<div><small>转动后</small>${grid(next,move[0],false)}</div></div>`:'';
  const guide=after?'小圆点标出变色的格子。与实物一致后，点下方按钮同步进度。':real?'中间从左至右是左、前、右、后面。实物不一致？先检查有没有多转或漏转一步。':'上方为顶面，下方为底面。中间依次是左、前、右、后面。点色面切换到正视角。';
  const buttons=after?btn('close','返回','secondary')+btn('next',p.pos+1===p.length?'确认已还原':'已对上，下一步','primary'):
    (real?btn('rescan','重新扫描','secondary'):btn('view-reset','重置视角','secondary'))+btn('close','返回','primary');
  modal(real?'核对六面':'六面展开图',`${tabs}<div class="centered">${hold(s)}</div><div class="net-large">${net(after?next:s,real?false:'view-',true,after?s:null)}</div>
    <p>${guide}</p>${hints}`,buttons,'review-dialog');
}
export function scrambleDialog(n,instant,hasSaved){
  modal('打乱设置',`<h3>打乱步数</h3><div class="segments scramble-choices">${[3,8,15,25].map(k=>btn('length-'+k,k+' 步',on(n===k))).join('')}</div>
   <label class="form-row">自定义步数<input id="length" type="number" inputmode="numeric" min="1" max="250" value="${n}"></label>
   <label class="form-row">不播放打乱动画<input id="instant" type="checkbox" ${instant?'checked':''}></label>
   <h3>指定打乱公式</h3><textarea id="custom-shuffle" placeholder="可留空，例如 R U R′ U′" maxlength="950" rows="2"></textarea><p class="warn" id="shuffle-warn"></p>
   ${rowItem('random-state','随机合法局面','直接生成完整局面，不限打乱步数',icon('Dices',18))}
   ${rowItem('save','保存当前局面','可以在此重新载入',icon('Save',18))}
   ${hasSaved?rowItem('load','载入保存的局面','',icon('History',18)):''}
   ${rowItem('solved','恢复六面同色','',icon('RefreshCcw',18))}`,
   btn('close','取消','secondary')+btn('shuffle-submit','开始打乱','primary'),'scramble-dialog');
}
export function methodDialog(){
  modal('选择还原方式',`<p>两种方式都从当前六面颜色求解，不需要打乱记录。</p>
    ${rowItem('solve','教学还原','按层讲解每一组动作，适合初学者。',icon('GraduationCap',21))}
    ${rowItem('quick','快速还原','用两阶段求解寻找较短路径，首次离线计算需要几秒。',icon('Gauge',21))}`);
}
export function speedDialog(p){
  modal('播放速度',`<div class="speed-grid">${[.1,.25,.5,.75,1,1.5,2,4].map(v=>btn('rate-'+v,`${v}×`,'secondary'+on(p.speed===v))).join('')}</div><p>慢速看清转向，快速复习整段。任何时刻都可以暂停。</p>`);
}
export function listDialog(p){
  if(p.kind==='formula')return modal('选择公式',formulaList(p.chosen,p.training==='blind'),btn('notation','记号说明','secondary')+btn('custom-formula','自定义公式','primary'));
  if(p.kind==='lesson')return modal('七步层先法',`<p>七课连起来，刚好还原同一颗魔方。也可以任选一课单练，或用自由练习里的局面从头学。</p>${lessonList(p)}`,btn('notation','预备课','secondary')+btn('from-free','用练习局面','primary'));
  modal('还原步骤',`<p>按目标分组。点一组会跳到它的第一步之前。</p>${timelineList(p)}`);
}
export function detailDialog(p){
  const b=p.block;
  modal(titleFor(p),`<div class="centered">${hold(p.state)}</div><h3>${escape(b.title)}</h3><p>${p.training==='blind'?'提示已隐藏。可选择「显示提示」恢复。':escape(b.why)}</p>
    ${b.stage!=null&&b.why!==lessons[b.stage].why?`<h3>本阶段目标</h3><p>${lessons[b.stage].why}</p>`:''}
    <div class="note mono">${p.training==='blind'?'默练中':b.moves.map(pretty).join('　')}</div>
    ${p.kind!=='physical'&&p.kind!=='record'?tutorButtons(p):''}
    ${rowItem('list',p.kind==='formula'?'切换公式':'查看目录','',icon('ListChecks',18))}
    ${rowItem('notation','转动记号','',icon('CircleHelp',18))}`,
    btn('block-repeat','重看这组','secondary')+btn('block-loop','循环本组','primary'));
}
export function logDialog(h){
  modal('转动记录',`<p>共 ${h.moves.length} 步。选择任意动作，回到这一步完成后的局面。</p>
    <div class="history-grid">${h.moves.map((m,i)=>btn('historypos-'+(i+1),pretty(m),'secondary'+on(i+1===h.pos))).join('')}</div>
    ${h.shuffle?`<h3>本局打乱</h3><p class="mono">${h.shuffle.map(pretty).join(' ')}</p>`:''}`,
    btn('solved','全部复原','secondary')+btn('restart','从头重练','primary'));
}
export function formulaDialog(){
  modal('自定义公式',`<p>输入一组标准外层转动。魔方会自动准备一个练习局面，做完这组公式后恰好复原。</p><textarea rows="4" maxlength="500" id="alg" placeholder="R U R′ U′"></textarea><p class="warn" id="alg-warn"></p>`,btn('notation','记号说明','secondary')+btn('formula-go','开始练习','primary'));
}
