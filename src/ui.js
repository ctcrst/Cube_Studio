import {Sun,Moon,Volume2,VolumeX,SlidersHorizontal,ScanLine,Timer,Box,Boxes,Layers3,BookOpen,
  Shuffle,RotateCw,RotateCcw,ArrowRight,ArrowUp,Undo2,Redo2,Play,Pause,Repeat2,SkipBack,SkipForward,
  StepBack,StepForward,ChevronLeft,ChevronRight,ChevronDown,Check,X,Maximize,Minimize,Hand,
  Rotate3D,Settings2,CircleHelp,Expand,MousePointer2,Keyboard,Dices,Trophy,ArrowRightLeft,
  CircleCheck,Eye,EyeOff,ListChecks,Square,Grid3X3,Pointer,GraduationCap,LayoutGrid,Trash2,
  Save,CirclePlay,Lock,LockOpen,RefreshCcw,Rewind,History,Gauge,Camera,ImagePlus} from 'lucide';
import {FACES,NAMES,center,offset,PALETTE,COLORS,describe,pretty} from './core.js';
const icons={Sun,Moon,Volume2,VolumeX,SlidersHorizontal,ScanLine,Timer,Box,Boxes,Layers3,BookOpen,
  Shuffle,RotateCw,RotateCcw,ArrowRight,ArrowUp,Undo2,Redo2,Play,Pause,Repeat2,SkipBack,SkipForward,
  StepBack,StepForward,ChevronLeft,ChevronRight,ChevronDown,Check,X,Maximize,Minimize,Hand,
  Rotate3D,Settings2,CircleHelp,Expand,MousePointer2,Keyboard,Dices,Trophy,ArrowRightLeft,
  CircleCheck,Eye,EyeOff,ListChecks,Square,Grid3X3,Pointer,GraduationCap,LayoutGrid,Trash2,
  Save,CirclePlay,Lock,LockOpen,RefreshCcw,Rewind,History,Gauge,Camera,ImagePlus};
export const $=s=>document.querySelector(s);
export const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
export const icon=(name,size=19)=>{
  const nodes=icons[name][2].map(([tag,a])=>`<${tag} ${Object.entries(a).map(([key,value])=>`${key}="${value}"`).join(' ')}/>`).join('');
  return `<svg class="ico i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${nodes}</svg>`;
};
export const btn=(action,body,cls='',label='',attrs='')=>`<button type="button" data-action="${escape(action)}" class="${cls}" ${label?`aria-label="${escape(label)}" title="${escape(label)}"`:''} ${attrs}>${body}</button>`;
export const ib=(action,name,label,cls='',size=19,disabled=false)=>btn(action,icon(name,size),'icon '+cls,label,disabled?'disabled':'');
export const tag=(c,label='')=>`<span class="tag"><i style="--swatch:${PALETTE[c]}"></i>${label}</span>`;
export const hold=s=>`<span class="hold">${tag(center(s,'U'),COLORS[center(s,'U')]+'心朝上')}${tag(center(s,'F'),COLORS[center(s,'F')]+'心朝你')}</span>`;
export const pad=n=>String(n).padStart(2,'0');
export const on=cond=>cond?' active':'';
export const disabled=cond=>cond?'disabled':'';
export function grid(s,f,labels=true,compare){
  return `<span class="facegrid">${[...s.slice(offset(f),offset(f)+9)].map((c,i)=>`<span style="--swatch:${PALETTE[c]||'var(--blank)'}" class="tile ${c}${compare&&c!==compare[offset(f)+i]?' changed':''}">${labels&&i===4?f:''}</span>`).join('')}</span>`;
}
export function net(s,action='view-',labels=true,bad=[],compare){
  const reference=bad.length?[...s].map((c,i)=>bad.includes(i)?null:c):compare;
  return `<div class="net">${[...'ULFRBD'].map(f=>{
    const cls=`net-${f} net-face${bad.some(i=>Math.floor(i/9)===FACES.indexOf(f))?' wrong':''}`;
    const label=`${NAMES[f]}面 · ${COLORS[center(s,f)]}色中心`;
    const tiles=grid(s,f,labels,reference);
    return action?btn(action+f,tiles,cls,label):`<span class="${cls}" aria-label="${label}">${tiles}</span>`;
  }).join('')}</div>`;
}
export function turnPad(s,variant=0){
  return `<div class="turnpad"><div class="segments">${['顺时针','逆时针','180°'].map((v,i)=>btn('variant-'+i,icon(['RotateCw','RotateCcw','ArrowRightLeft'][i],15)+v,on(i===variant))).join('')}</div>
    <div class="keys">${[...'RUFLDB'].map(f=>{
      const m=f+['',"'",'2'][variant];
      return btn('turn-'+m,`${tag(center(s,f))}<b>${pretty(m)}</b><small>${NAMES[f]}</small>`,'key',describe(m));
    }).join('')}</div></div>`;
}
export const heading=(name,right='')=>`<div class="row section-head"><h2>${name}</h2>${right}</div>`;
export function rowItem(action,title,sub='',side='',active=false){
  return btn(action,`${side}<span class="row-copy"><strong>${title}</strong>${sub?`<small>${sub}</small>`:''}</span>${icon(active?'Check':'ChevronRight',17)}`,'row-item'+on(active));
}
export function modal(title,body,foot='',kind='',focus=false,tools=''){
  const dlg=$('#popup');
  const wasOpen=dlg.open,oldScroll=dlg.querySelector('.dialog-main')?.scrollTop||0;
  const preserve=wasOpen&&dlg.className===kind;
  dlg.className=kind;
  dlg.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${title}</h2>${tools}${ib('close','X','关闭')}</div><div class="dialog-main">${body}</div>${foot?`<footer>${foot}</footer>`:''}`;
  if(!wasOpen) dlg.showModal();
  if(preserve) dlg.querySelector('.dialog-main').scrollTop=oldScroll;
  if(focus) dlg.querySelector('input,textarea')?.focus();
}
export const close=()=>$('#popup').close();
let tid=0;
export function toast(message,time=2400){
  clearTimeout(tid);const el=$('#toast');el.textContent=message;el.classList.add('up');
  tid=setTimeout(()=>el.classList.remove('up'),time);
}
export const store={
  load(key,def){try{return JSON.parse(localStorage.getItem('cube-studio:1:'+key))??def}catch{return def}},
  save(key,val){try{localStorage.setItem('cube-studio:1:'+key,JSON.stringify(val));return true}catch{return false}}
};
export function entries(arr,prefix,selected){
  return arr.map(([k,label],i)=>btn(prefix+'-'+k,label,on(selected===k))).join('');
}
export function clock(ms){
  const t=Math.floor(ms/10);
  return `${pad(Math.floor(t/6000))}:${pad(Math.floor(t/100)%60)}.${pad(t%100)}`;
}
export function notation(){
  modal('转动记号',`<p>先决定哪一面朝你。从现在起，<b>正对要转的那一面</b>看顺逆，尤其是左面、后面和底面。[1][3]</p>
    <div class="letter-list">${[...'RUFLDB'].map(f=>`<span><b>${f}</b>${NAMES[f]}面</span>`).join('')}</div>
    <div class="note"><b>R</b>　右面顺时针 90°<br><b>R′</b>　右面逆时针 90°<br><b>R2</b>　右面转 180°，两个方向都可以</div>
    <p>中间层：M 和 L 同向，E 和 D 同向，S 和 F 同向。拖动空白或双指转视角只改变观察方向，不修改公式的参照面。</p>
    <h3>实体跟练</h3><p>以固定的顶色和前色持握。中心块只有一色，棱块有两色，角块有三色。侧面颜色需要和中心一起对齐。[2]</p>
    <details><summary>参考资料 · 点击链接需联网</summary><p>本页使用独立编排的七阶段教学，末层顺序与参考教程不同。</p><p><a target="_blank" rel="noopener" href="https://jperm.net/3x3/moves">[1] J Perm · 转动符号</a><br><a target="_blank" rel="noopener" href="https://jperm.net/3x3">[2] J Perm · 层先入门</a><br><a target="_blank" rel="noopener" href="https://www.worldcubeassociation.org/regulations/#12a1">[3] WCA · 12a1 面转记号</a></p></details>`);
}
