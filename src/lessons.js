import Cube from 'cubejs/lib/cube.js';
import { HOME, NAMES, apply, parse, invert, moves, normalized, colorsOf, turns } from './core.js';
import { validate } from './scan.js';

export const lessons=[
  ['底层十字','找带底色的双色棱块。除了拼出十字，还要让四个侧色都对准同色中心。'],
  ['底层角块','找到含底色的三个颜色，把角块移到三个同色中心的交界。已经归位的底棱要留在原处。'],
  ['中层棱块','在顶层找不含顶色的棱块，先与中心对齐，再看另一色在左还是右。放反的棱先取出。'],
  ['顶层十字','只看顶面的四条棱，忽略角块。识别中心点、折角或一字，将四条棱的顶色都翻到上面。'],
  ['顶面翻色','观察顶色朝上的角块数量。用小鱼和逆小鱼翻角，不必急着对齐侧面的颜色。'],
  ['顶角归位','顶面已经同色。找侧面同色的两只角，让角块对齐对应的中心；此时棱块还可以错位。'],
  ['顶棱归位','只剩顶层的棱。固定已对齐的一边，让其余三块循环换位；若没有对齐的边，先做一轮。']
].map(([title,why])=>({title,why}));

// Cases are constructed by applying the exact inverse to a solved cube.
export const formulas=[
  [1,'右手四步',"R U R' U'",'右前槽的角块在正上方，底色朝右。右手提起、拨顶、落下、回顶。'],
  [1,'左手四步',"L' U' L U",'左前槽的角块在正上方，底色朝左。与右手四步镜像对应。'],
  [2,'中层右插',"U R U' R' U' F' U F",'前上棱的前色已对齐，朝上的颜色属于右面。先移开目标棱，腾出右前槽。'],
  [2,'中层左插',"U' L' U L U F U' F'",'前上棱的前色已对齐，朝上的颜色属于左面。移开目标棱，再把它带回左前槽。'],
  [3,'一字变十字',"F R U R' U' F'",'把顶色的两条棱摆成横线。前面打开，做右手四步，再把前面合上。'],
  [3,'折角变十字',"F U R U' R' F'",'顶色的两条棱分别朝后、朝左，形成左上折角。用这一组同时翻转另两条棱。'],
  [4,'小鱼 · Sune',"R U R' U R U2 R'",'顶面只有左前角朝上，右前角的顶色朝前。用两次提右层的动作翻正其余角块。'],
  [4,'逆小鱼 · Anti-Sune',"R U2 R' U' R U' R'",'顶面只有右后角的顶色朝上。先提右层，拨顶半圈，再分两次逆拨顶层。'],
  [5,'邻角交换 · T',"R U R' U' R' F R2 U' R' U' R U R' F'",'交换右侧两个顶角，同时交换左、右顶棱。保持顶色完整，最后再调整棱块。'],
  [6,'三棱循环 · Ua',"R U' R U R U R U' R' U' R2",'固定后面的顶棱。前棱移向右，右棱移向左，左棱回到前面。'],
  [6,'三棱循环 · Ub',"R2 U R U R' U' R' U' R' U R'",'同样固定后棱，循环方向相反。前棱移向左，左棱移向右，右棱回到前面。']
].map(([stage,title,alg,why])=>({stage,title,alg,why}));
export const caseFor=alg=>apply(HOME,invert(parse(alg)));
// These starting positions are checkpoints on the *same* beginner solve.
// Each of the first three chapters gives one example on either side.
const course=['R2 F2',"R U R' L' U' L",formulas[2].alg+' '+formulas[3].alg,
  formulas[4].alg,formulas[6].alg,formulas[8].alg,formulas[9].alg];
export const sampleFor=stage=>caseFor(course.slice(stage).join(' '));
const sides='FRBL';
const around=(alg,i)=>alg.replace(/[FRBL]/g,x=>sides[(sides.indexOf(x)+i)%4]);
const edgeNames=['UR','UF','UL','UB','DR','DF','DL','DB','FR','FL','BL','BR'];
const cornerNames=['URF','UFL','ULB','UBR','DFR','DLF','DBL','DRB'];
const top=['U',"U'",'U2'];
const spun=algs=>[0,1,2,3].flatMap(i=>algs.map(alg=>around(alg,i)));
const topAlgs=[
  [4,5], [6,7], [8], [9,10]
].map(ids=>ids.flatMap(id=>[0,1,2,3].map(i=>({
  id,rotation:i,alg:around(formulas[id].alg,i)
}))));
function done(c,i){
  const edges=(a,b)=>c.ep.every((p,k)=>k<a||k>=b||(p===k&&!c.eo[k]));
  if(!edges(4,8)) return false;
  if(i>=1 && !c.cp.every((p,k)=>k<4||(p===k&&!c.co[k]))) return false;
  if(i>=2 && !edges(8,12)) return false;
  if(i>=3 && c.eo.some(Boolean)) return false;
  if(i>=4 && c.co.some(Boolean)) return false;
  if(i>=5 && c.cp.some((p,k)=>p!==k)) return false;
  return i<6||edges(0,4);
}
export const stageDone=(s,i)=>done(Cube.fromString(normalized(s)),i);

// Project an algorithm onto a single tracked piece. An edge or corner each
// has just 24 position-orientation combinations. Four pieces fit in 20 bits.
const tables=[];
function table(stage){
  if(tables[stage]) return tables[stage];
  const algorithms=[moves,
    [...top,...spun(["R U R'","R U' R'","R U2 R'","L' U' L","L' U L","L' U2 L"])],
    [...top,...spun([formulas[2].alg,formulas[3].alg])]
  ][stage];
  const corner=stage===1,base=corner?3:2;
  return tables[stage]=algorithms.map(alg=>{
    const c=new Cube().move(alg),p=corner?c.cp:c.ep,o=corner?c.co:c.eo;
    const map=new Uint8Array(24);
    p.forEach((from,to)=>{
      for(let r=0;r<base;r++) map[base*from+r]=base*to+(o[to]+r)%base;
    });
    return {map,alg};
  });
}
const field=(n,k)=>(n>>>(5*k))&31;
function packedStep(n,t){
  return t[n&31]|(t[field(n,1)]<<5)|(t[field(n,2)]<<10)|(t[field(n,3)]<<15);
}
function locate(c,stage){
  const corner=stage===1,start=stage===2?8:4,base=corner?3:2;
  const p=corner?c.cp:c.ep,o=corner?c.co:c.eo;
  let first=0,goal=0,locked=0;
  for(let k=0;k<4;k++){
    const id=k+start,pos=p.indexOf(id);
    first|=(base*pos+o[pos])<<(k*5);
    goal|=(base*id)<<(k*5);
    if(pos===id&&!o[pos]) locked|=31<<(k*5);
  }
  return {first,goal,locked,start,base};
}
// A setup turn and the first move of an insertion may cancel. Reduce within
// a group only: a stage boundary is a real checkpoint the student can inspect.
function joinMoves(path){
  const out=[];
  for(const m of parse(path.join(' '))){
    if(out.at(-1)?.[0]!==m[0]){out.push(m);continue}
    const n=(4+turns(out.pop())+turns(m))%4;
    if(n)out.push(m[0]+['','','2',"'"][n]);
  }
  return out;
}
function place(c,stage,state){
  const {first,goal,locked,start,base}=locate(c,stage);
  const queue=[{key:first}], seen=new Set([first]);
  const masks=[31,31<<5,31<<10,31<<15].filter(mask=>!(mask&locked));
  for(let j=0;j<queue.length;j++){
    const parent=queue[j];
    for(const {map,alg} of table(stage)){
      const key=packedStep(parent.key,map);
      if(seen.has(key)) continue;
      const difference=key^goal;
      const mask=!(difference&locked)&&masks.find(m=>!(m&difference));
      if(mask){
        const path=[alg];
        for(let n=parent;n.alg;n=n.parent) path.unshift(n.alg);
        const k=(Math.log2(mask/31))/5;
        const names=stage===1?cornerNames:edgeNames;
        const target=names[start+k],from=names[Math.floor(field(first,k)/base)];
        const kind=stage===1?'角块':'棱块';
        const highlight=colorsOf(state,target);
        const where=[...from].map(f=>NAMES[f]).join('');
        const title=`${highlight}${kind}归位`;
        const hint=[
          '让底色朝下，侧色与对应中心相接。转完这一组，已拼好的十字部分也会保留。',
          '用顶层调整位置，再开槽、送角、合槽。组合中底层可能暂时散开，做完后会恢复。',
          from.includes('U')?'先让侧色对准中心，再将双色棱插入两个同色中心之间。':'这条棱卡在中层，先把它带到顶层，再按两个中心色送回。'
        ][stage];
        const seq=joinMoves(path);
        const why=stage===0&&seq.length===1&&seq[0].endsWith('2')&&from[0]==='U'
          ?`找到${where}方的${highlight}棱块。转${NAMES[seq[0][0]]}面半圈，让${highlight[0]}色朝下、${highlight[1]}色对齐中心。`
          :`找${where}方的${highlight}${kind}。${hint}`;
        return {stage,target,title,why,moves:seq};
      }
      seen.add(key); queue.push({key,parent,alg});
    }
  }
  throw Error('当前局面无法完成这一层，请检查录入。');
}
// Explain the pattern in the student's fixed frame. The formula is already
// conjugated to that frame; a second setup turn would invalidate the solve.
function topHint(stage,state,next,{id,rotation,delta,title,why}){
  if(id==null)return {title,why};
  const formula=formulas[id];title=formula.title;
  const side=['右','前','左','后'];
  if(stage===3){
    const up=side.filter((_,i)=>!state.eo[i]);
    if(!up.length)return {title:'从中心点翻棱',why:'先忽略四个角。现在四条棱都没露出顶色，做完这组会翻出两条，再接下一组。'};
    const shape=id===4?(state.eo[0]?'竖线':'横线'):`折角，朝${up.join('、')}`;
    why=`顶色的两条棱形成${shape}。保持拿法，按箭头翻正另外两条棱，拼出十字。`;
  }else if(stage===4){
    const up=['右前','左前','左后','右后'].filter((_,i)=>!state.co[i]);
    const pattern=up.length?`${up.join('、')}角的顶色朝上`:'四个角的顶色都在侧面';
    why=!rotation&&done(next,stage)?formula.why:`${pattern}。${done(next,stage)?'这一组会翻正其余三个角。':'先用这一组调整角块朝向，保留顶层十字。'}`;
  }else if(stage===5){
    why=rotation?`交换${NAMES[around('R',rotation)]}侧的两个顶角，同时移动两条顶棱。先看角块，不用管棱的位置。`:formula.why;
  }else{
    const fixed=delta.ep.findIndex((v,i)=>i===v);
    const same=state.ep[fixed]===fixed;
    why=!rotation&&same?formula.why:`${same?'保留已对齐的':'还没有对齐的棱。先固定'}${side[fixed]}面顶棱，其余三条循环换位。${same?'本组结束后六面会对齐。':'做完再找对齐的一面。'}`;
  }
  return {title,why};
}
function finishTop(c,stage){
  // U2 can make the edges look solved while swapping both corner pairs.
  // In the last stage only use macros that keep all four corners in place.
  const align=(stage===6?[]:top).map(alg=>({alg,title:'对齐顶层',why:'只转上面，把顶层图案调到需要的位置。下面两层保持不动。'}));
  const options=[...align,...topAlgs[stage-3]].map(a=>({...a,delta:new Cube().move(a.alg)}));
  const projection=['eo','co','cp','ep'][stage-3];
  const key=x=>x[projection].slice(0,4).join('');
  const seen=new Set([key(c)]), queue=[{state:c,path:[]}];
  for(let i=0;i<queue.length;i++){
    const {state,path}=queue[i];
    for(const option of options){
      const next=state.clone().multiply(option.delta),k=key(next);
      if(seen.has(k)) continue;
      seen.add(k);
      const solution=path.concat({stage,...topHint(stage,state,next,option),moves:parse(option.alg)});
      if(done(next,stage)) return solution;
      queue.push({state:next,path:solution});
    }
  }
  throw Error('无法完成顶层，请重新检查六面。');
}
export function teach(state){
  const check=validate(state);
  if(!check.ok) throw Error(check.message);
  const c=check.cube,plan=[];
  for(let stage=0;stage<7;stage++){
    while(!done(c,stage)){
      const blocks=stage<3?[place(c,stage,state)]:finishTop(c,stage);
      for(const b of blocks){
        c.move(b.moves.join(' ')); plan.push(b);
      }
      if(plan.length>48) throw Error('教学路径过长，请检查录入。');
    }
  }
  return plan;
}
