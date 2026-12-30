import Cube from 'cubejs/lib/cube.js';
import {HOME,FACES,COLORS,NAMES,offset,center,normalized,cells} from './core.js';

const fail=(code,message,bad=[])=>({ok:false,code,message,bad});
export const blankFaces=(sample=HOME)=>[...HOME].map((_,i)=>i%9===4?sample[i]:'?').join('');
const byPiece=new Map();
for(const {p,i} of cells){
  if(!byPiece.has(p.join())) byPiece.set(p.join(),[]);
  byPiece.get(p.join()).push(i);
}
export const groups=[...byPiece.values()].filter(a=>a.length>1);
const key=(s,indices)=>indices.map(i=>s[i]).sort().join('');
const legal=new Set(groups.map(g=>key(HOME,g)));
const names=g=>g.map(i=>NAMES[HOME[i]]).join('');
const sum=a=>a.reduce((v,x)=>v+x,0);
function parity(a){
  let p=0;
  for(let i=1;i<a.length;i++) for(let j=0;j<i;j++) if(a[j]>a[i]) p^=1;
  return p;
}
function checkGroups(raw,s,quick=false){
  const seen=new Map();
  for(const group of groups){
    const k=key(s,group);
    if(k.includes('?'))continue;
    if(!legal.has(k)){
      if(quick)return true;
      const colors=group.map(i=>COLORS[raw[i]]).join('、');
      const reason=new Set(k).size<k.length?'重复色':'相对色';
      return fail('piece',`按当前拼法，${names(group)}${group.length===2?'棱':'角'}块是${colors}，有${reason}。请核对这几格。`,group);
    }
    const prev=seen.get(k);
    if(prev) return quick||fail('piece',`按当前拼法，${names(prev)}与${names(group)}的配色相同。请核对这两处和各面朝向。`,[...group,...prev]);
    seen.set(k,group);
  }
  return null;
}
export const visibleConflict=raw=>checkGroups(raw,normalized(raw));
function inspect(raw,s,quick=false){
  const issue=checkGroups(raw,s,quick);
  if(issue)return quick?null:issue;
  // Cube.fromString is intentionally permissive. Round-trip before checking
  // orientation and permutation parity so mirrored corners cannot slip through.
  const cube=Cube.fromString(s),back=cube.asString();
  if(back!==s){
    if(quick) return null;
    const g=groups.find(a=>a.some(i=>s[i]!==back[i]));
    return fail('piece',`按当前拼法，${names(g)}角块的三色顺序相反。请检查照片是否镜像。`,g);
  }
  if(sum(cube.eo)%2) return fail('flip','当前展开图的棱块方向有冲突。请核对每条边中间的格子。');
  if(sum(cube.co)%3) return fail('twist','当前展开图的角块方向有冲突。请核对各面的四角和中心配色。');
  if(parity(cube.ep)!==parity(cube.cp)) return fail('parity','当前展开图的棱块和角块位置不匹配。请核对是否有两格颜色对调了。');
  return {ok:true,state:raw,cube};
}
export function validate(state){
  if(typeof state!=='string'||state.length!==54) return fail('length','需要完整的六面，共 54 个格子。');
  const centers=[...FACES].map(f=>center(state,f));
  if(centers.some(c=>!FACES.includes(c))||new Set(centers).size!==6) return fail('center','六个中心必须分别使用不同的颜色。');
  const blank=cells.filter(({i})=>!FACES.includes(state[i])).map(c=>c.i);
  if(blank.length) return fail('blank',`还有 ${blank.length} 格未填。请先补全${NAMES[HOME[blank[0]]]}面。`,blank);
  for(const f of FACES){
    const count=state.split(f).length-1;
    if(count>9) return fail('count',`${COLORS[f]}色多了 ${count-9} 格。每种颜色应有 9 格，含中心。`,cells.filter(c=>state[c.i]===f&&c.i%9!==4).map(c=>c.i));
  }
  return inspect(state,normalized(state));
}
// A fifth face sometimes fixes the sixth. Search only missing stickers,
// never change an observed colour, and stop as soon as two answers exist.
export function completeScan(raw,rotatable=''){
  const answers=scanCandidates(raw,rotatable,2);
  return answers.length===1?answers[0]:null;
}
// Six captured faces may only need a choice between a few possible fills.
// A caller can request one extra result to detect an oversized list.
export function scanCandidates(raw,rotatable,limit){
  const blanks=validate(raw);
  if(blanks.code!=='blank'||blanks.bad.length>8||!/^[URFDLB?]{54}$/.test(raw))return [];
  const answers=new Set();
  findCompletions(raw,answers,limit);
  // Respect the requested hold if it fits. If it doesn't, different photo
  // rotations and different fills both count toward ambiguity.
  if(!answers.size&&rotatable.length)visitRotations(raw,rotatable,s=>{
    if(s!==raw)findCompletions(s,answers,limit);
    return answers.size>=limit;
  });
  return [...answers];
}
function findCompletions(raw,answers,limit){
  const values=[...normalized(raw)],used=new Set(),pending=[];
  for(const g of groups){
    const unknown=g.filter(i=>values[i]==='?');
    if(unknown.length){pending.push({g,unknown});continue}
    const id=key(values,g);
    if(!legal.has(id)||used.has(id))return;
    used.add(id);
  }
  pending.sort((a,b)=>a.unknown.length-b.unknown.length);
  function visit(index,slot=0){
    if(index===pending.length){
      const s=values.join('');
      if(inspect(s,s,true)?.ok)answers.add(values.map(f=>center(raw,f)).join(''));
      return;
    }
    const {g,unknown}=pending[index];
    if(slot===unknown.length){
      const id=key(values,g);
      if(legal.has(id)&&!used.has(id)){
        used.add(id);visit(index+1);used.delete(id);
      }
      return;
    }
    for(const f of FACES){
      values[unknown[slot]]=f;visit(index,slot+1);
      if(answers.size>=limit)break;
    }
  }
  visit(0);
}
export function rotateGrid(state,f,n=1){
  const start=offset(f);
  let grid=state.slice(start,start+9);
  for(let k=0;k<(n+4)%4;k++) grid=[6,3,0,7,4,1,8,5,2].map(i=>grid[i]).join('');
  return state.slice(0,start)+grid+state.slice(start+9);
}
function visitRotations(raw,rotatable,inspectGrid){
  const order=[...FACES].filter(f=>rotatable.includes(f));
  function visit(depth,s,changes){
    if(depth===order.length)return inspectGrid(s,changes);
    const f=order[depth];
    for(let n=0;n<4;n++){
      const next=rotateGrid(s,f,n);
      if(n&&next===s) break;
      if(visit(depth+1,next,n?[...changes,{f,n}]:changes))return true;
    }
  }
  visit(0,raw,[]);
}
export function repairOrientations(raw,rotatable=FACES){
  // Only permute whole grids; never invent a sticker. Keep all ambiguous
  // outcomes distinct and let the user check the net before accepting.
  if(!rotatable.length||!['piece','twist','flip','parity'].includes(validate(raw).code))return [];
  const results=[];
  visitRotations(raw,rotatable,(s,changes)=>{
    if(inspect(s,normalized(s),true)?.ok)results.push({state:s,changes});
  });
  return results.sort((a,b)=>a.changes.length-b.changes.length);
}
