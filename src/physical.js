import {HOME,FACES,NAMES,COLORS,PALETTE,offset,center,topFace,rightFace,isSolved,apply} from './core.js';
import {blankFaces,rotateGrid,repairOrientations,validate} from './scan.js';
import {openCamera} from './camera.js';
import {mergeFaces} from './vision.js';
import {btn,ib,icon,tag,net,on,disabled,modal,close,store,hold,escape,$} from './ui.js';

const order='FRBLUD';
const opposite=f=>FACES[(FACES.indexOf(f)+3)%6];
const desc=(s,f)=>`${COLORS[center(s,f)]}心`;
const replaceAt=(s,i,color)=>s.slice(0,i)+color+s.slice(i+1);
const standard=()=>({state:blankFaces(),face:'F',color:'F'});
const validDraft=d=>d&&typeof d.face==='string'&&typeof d.color==='string'&&typeof d.state==='string'&&/^[URFDLB]$/.test(d.face)&&/^[URFDLB]$/.test(d.color)&&/^[URFDLB?]{54}$/.test(d.state)&&new Set([...FACES].map(f=>center(d.state,f))).size===6&&[...FACES].every(f=>center(d.state,f)!=='?');
export function savedPhysical(){
  const record=store.load('physical',null);
  if(!record||!validate(record.start).ok||!Array.isArray(record.moves)||record.moves.length>800||!record.moves.every(m=>typeof m==='string'&&/^[URFDLB][2']?$/.test(m))) return null;
  if(!Number.isInteger(record.pos)||record.pos<0||record.pos>record.moves.length||!isSolved(apply(record.start,record.moves))) return null;
  return record;
}
export class PhysicalInput{
  constructor(start){
    this.start=start;
    const d=store.load('draft');this.d=validDraft(d)?d:standard();
    if(typeof this.d.anchors!=='string'||!/^[URFDLB]{0,6}$/.test(this.d.anchors))this.d.anchors='';
    this.undo=[];this.problem=null;this.repairs=[];
  }
  open(edit){
    if(edit){this.undo=[];this.d={state:edit,face:'F',color:center(edit,'F')};this.save()}
    this.record=savedPhysical();this.problem=null;this.repairs=[];this.render();
  }
  save(){store.save('draft',this.d)}
  change(s,anchors=this.d.anchors||''){
    if(s!==this.d.state||anchors!==(this.d.anchors||'')){
      this.undo.push({...this.d}); if(this.undo.length>140) this.undo.shift();
      this.d.state=s;this.d.anchors=anchors;
    }
    this.problem=null;this.repairs=[];
  }
  showIssue(check){
    const d=this.d;
    this.repairs=repairOrientations(d.state,[...FACES].filter(f=>!d.anchors?.includes(f)));
    this.problem=this.repairs.length?null:check;
    d.face=this.repairs[0]?.changes[0].f||HOME[check.bad[0]]||d.face;
    d.color=center(d.state,d.face);
  }
  render(){
    const {state:s,face:f,color:c}=this.d;
    const done=48-s.split('?').length+1,at=order.indexOf(f),n=offset(f),err=this.problem;
    const button=f2=>{
      const slice=s.slice(offset(f2),offset(f2)+9);
      const ok=!slice.includes('?'),bad=err?.bad?.some(i=>i>=offset(f2)&&i<offset(f2)+9);
      return btn('face-'+f2,`${tag(center(s,f2))}${NAMES[f2]}${ok?icon('Check',13):''}`,'face-tab'+on(f===f2)+(bad?' error':''),`录入${NAMES[f2]}面 · ${desc(s,f2)}`);
    };
    const selected=Array.from({length:9},(_,j)=>{
      const i=n+j,ch=s[i],fixed=j===4;
      const b=ch==='?'?'+':fixed?icon('Lock',16):COLORS[ch];
      const style=`style="--swatch:${PALETTE[ch]||'var(--blank)'}"`;
      return btn('cell-'+i,b,`paint-cell ${ch==='?'?'empty':ch} ${err?.bad?.includes(i)?'error':''}`,`${NAMES[f]}面第 ${j+1} 格 · ${COLORS[ch]||'未填'}${fixed?'中心不可涂色':''}`,`${style} ${disabled(fixed)}`);
    }).join('');
    const palette=[...FACES].map(k=>{
      const num=s.split(k).length-1;
      return btn('paint-'+k,`<i style="--swatch:${PALETTE[k]}">${k===c?icon('Check',19):''}</i><span>${COLORS[k]} <b>${num}</b></span>`,on(k===c)+(num>9?' over':''),`使用${COLORS[k]}色，已填 ${num} 格`);
    }).join('');
    const arrow=f2=>tag(center(s,f2),desc(s,f2));
    const resume=this.record&&this.record.pos<this.record.moves.length?btn('resume',`${icon('History',15)} 继续上次复原 · ${this.record.pos}/${this.record.moves.length} 步 ${icon('ChevronRight',15)}`,'resume'):'';
    const issues=this.repairs.length?`<div class="scan-alert" id="scan-error" role="status">
      只需调整录入图的朝向，不用改色或拧魔方。<p>点选下方${this.repairs.length>1?`${this.repairs.length} 种拼法之一`:'拼法'}，再对照实物检查。</p>
      <div class="scan-offers">${this.repairs.map(({changes},i)=>btn('repair-'+i,changes.map(({f,n})=>`${NAMES[f]}面${['','顺转 90°','转 180°','逆转 90°'][n]}`).join('、'),'repair')).join('')}</div></div>`:
      err?`<div class="scan-alert" id="scan-error" role="alert">${err.message}</div>`:'';
    modal('实体魔方复原',`${resume}<div class="row scan-status"><span>逐面涂色 <b>${done} / 48</b></span>${btn('centers','调整中心色','link')}${btn('scan-more',icon('Settings2',16)+' 更多','link')}</div>
      <div class="face-tabs">${[...order].map(button).join('')}</div>
      <div class="scan-layout">
        <div class="scan-preview"><div class="orientation">${arrow(topFace[f])} 在上，${arrow(f)} 朝你</div>
          <div class="paint-wrap"><span>${arrow(opposite(rightFace[f]))}</span><div class="paint-grid">${selected}</div><span>${arrow(rightFace[f])}</span></div>
          <div class="scan-actions">${ib('unpaint','Undo2','撤销一次涂色','',18,!this.undo.length)}${btn('fill-face','补齐本面同色','link','将未填格涂成中心色')}${ib('rotate-face','RotateCw','录入图顺转 90°')}${ib('clear-face','Trash2','清空本面')}</div>
        </div>
        <div class="scan-overview">${net(s,'face-',true,err?.bad||[])}<p>直接看每一面，不要镜像。换面时转动整颗魔方，不拧任何一层。</p></div>
      </div>
      <div class="paint-lead">先选颜色，再点格子。换面只转整颗，不拧层。</div><div class="palette">${palette}</div>${issues}`,
      `${ib('face-'+order[Math.max(0,at-1)],'ChevronLeft','上一面','secondary',19,!at)}${at<5?btn('face-'+order[at+1],`下一面 ${icon('ChevronRight',16)}`,'secondary'):btn('scan-net','看六面','secondary')}${btn('validate','检查并复原','primary')}`,'scan-dialog',false,btn('camera',icon('Camera',17)+'相机扫描','physical-btn camera-trigger'));
    if(issues) requestAnimationFrame(()=>{const body=$('#popup .dialog-main');if(body)body.scrollTop=body.scrollHeight});
  }
  review(){
    const s=this.d.state;
    modal('核对你的魔方',`<div class="success-line">${icon('CircleCheck')} ${isSolved(s)?'六面已还原':'通过检查 · 可以正常还原'}</div>
      <div class="net-large">${net(s,'face-')}</div>
      <div class="centered">${hold(s)}</div><p>按上面的方向拿稳魔方，展开图中间一排从左到右是左、前、右、后。点任意一面可返回修改。</p>
      ${isSolved(s)?'':`<div class="note"><b>跟着箭头拧，转好再点「下一步」</b><br>单箭头转 90°，双箭头转半圈。想尽快复原，选「少步跟转」；想学会自己还原，选「分步教学」。两种都能随时核对六面。</div>`}`,
      `${btn('face-F','返回修改','secondary')}${isSolved(s)?btn('close','完成','primary'):btn('physical-fast','少步跟转','secondary')+btn('start-physical','分步教学','primary')}`,'review-dialog');
  }
  centers(){
    const s=this.d.state;
    modal('设置六面中心色',`<p>默认黄心朝上、蓝心朝你、红心在右。与实物不同？保持拿法不变，依次选择六个方向的中心色。选中已占用的颜色会交换两个中心。</p>
      <div class="center-select">${[...FACES].map(f=>`<label>${tag(center(s,f))}${NAMES[f]}面 ${f}<select data-center="${f}">${[...FACES].map(k=>`<option value="${k}" ${k===center(s,f)?'selected':''}>${COLORS[k]}色</option>`).join('')}</select></label>`).join('')}</div><p>只调整中心，不改变已经录入的其他色块。推荐白心朝下，便于对照入门教学。</p>`,btn('standard-centers','标准配色','secondary')+btn('scan-back','完成设置','primary'),'center-dialog');
  }
  swap(f,k){
    const s=this.d.state,old=center(s,f),other=[...FACES].find(face=>center(s,face)===k);
    if(!other)return;
    this.change(replaceAt(replaceAt(s,offset(f)+4,k),offset(other)+4,old));
    this.save();this.centers();
  }
  handle(action,current){
    const d=this.d,s=d.state,f=d.face;
    const [cmd,arg]=action.split('-');
    if(action==='camera'){
      openCamera(s,(faces,method,anchors)=>{
        if(!faces){this.render();return}
        const next=mergeFaces(s,faces);
        // Replacing some faces must not release the other corner photo's axes.
        const fixed=[...FACES].filter(k=>faces[k]?anchors.includes(k):d.anchors?.includes(k));
        this.change(next,fixed.join(''));
        const check=validate(next);
        if(check.code==='blank'){
          d.face=HOME[check.bad[0]];d.color=center(next,d.face);
        }else if(!check.ok)this.showIssue(check);
        this.save();
        if(method==='manual'||!check.ok)this.render();
        else if(isSolved(next))this.review();
        else{close();this.start(next,null,method==='quick')}
      });
      return true;
    }else if(cmd==='face'){
      d.face=arg;d.color=center(s,arg);this.problem=null;this.repairs=[];
    }else if(cmd==='paint') d.color=arg;
    else if(cmd==='cell'){
      if(+arg%9!==4) this.change(replaceAt(s,+arg,d.color));
    }else if(action==='unpaint'){
      if(this.undo.length)this.d=this.undo.pop();this.problem=null;this.repairs=[];
    }else if(action==='rotate-face')this.change(rotateGrid(s,f),d.anchors?.replace(f,''));
    else if(action==='clear-face'||action==='fill-face'){
      const n=offset(f),g=s.slice(n,n+9);
      const next=action==='clear-face'?`????${center(s,f)}????`:g.replaceAll('?',center(s,f));
      this.change(s.slice(0,n)+next+s.slice(n+9),action==='clear-face'?d.anchors?.replace(f,''):d.anchors);
    }else if(action==='validate'){
      const result=validate(s);
      if(result.ok){this.review();return true}
      this.showIssue(result);
    }else if(cmd==='repair'){
      this.change(this.repairs[+arg].state);
    }else if(action==='scan-net'){
      modal('对照六面',`<div class="net-large">${net(s,'face-')}</div><p>点任意面修改。色面始终按上、左前右后、下展开。</p>`,btn('scan-back','返回涂色','primary'));return true;
    }else if(action==='centers'){this.centers();return true}
    else if(action==='standard-centers'){
      this.change([...s].map((c,i)=>i%9===4?HOME[i]:c).join(''));this.save();this.centers();return true;
    }else if(action==='scan-more'){
      modal('录入工具',`<p>先拿成${desc(s,'U')}朝上、${desc(s,'F')}朝你。保持顶色朝上，依次观察前、右、后、左面。看顶面时让${desc(s,'B')}在图上方，看底面时让${desc(s,'F')}在图上方。</p>
      ${btn('scan-reset','重新录入六面','secondary wide')}${btn('scan-current','从屏幕上的魔方载入','secondary wide')}
      <h3>粘贴 54 格</h3><p>顺序为 U R F D L B，每面从左到右、从上到下。可用中文颜色，或 U 黄、R 红、F 蓝、D 白、L 橙、B 绿。</p>
      <textarea id="face-code" rows="3" maxlength="200" placeholder="${escape(HOME)}" aria-label="输入魔方六面颜色"></textarea><p class="warn" id="code-warning"></p>`,btn('scan-back','返回','secondary')+btn('scan-load','载入色格','primary'),'code-dialog');return true;
    }else if(action==='scan-current')this.change(current,'');
    else if(action==='scan-load'){
      const code=$('#face-code').value.replace(/[\s,\/，]/g,'').toUpperCase().replace(/[黄红蓝白橙绿]/g,c=>FACES['黄红蓝白橙绿'.indexOf(c)]);
      const check=validate(code);
      if(!/^[URFDLB]{54}$/.test(code)||check.code==='center'){
        $('#code-warning').textContent=check.code==='center'?check.message:'请填入 54 个有效色格。';return true;
      }
      this.change(code,'');
    }else if(action==='scan-reset'){
      this.change(blankFaces(s),'');d.face='F';d.color=center(s,'F');
    }else if(action==='resume'||action==='start-physical'||action==='physical-fast'){
      const resume=action==='resume'?this.record:null;
      const start=resume?.start||s;
      if(!validate(start).ok)return true;
      close();this.start(start,resume,action==='physical-fast');return true;
    }else if(action!=='scan-back')return false;
    this.save();this.render();return true;
  }
}
