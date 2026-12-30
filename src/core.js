// The only coordinate system used by editing, rendering and replay: +x right,
// +y up, +z front. Cells are read straight on, row by row in URFDLB order.
export const FACES='URFDLB';
export const HOME=[...FACES].map(c=>c.repeat(9)).join('');
export const NAMES={U:'上',R:'右',F:'前',D:'下',L:'左',B:'后',M:'中竖',E:'中横',S:'中纵'};
export const COLORS={U:'黄',R:'红',F:'蓝',D:'白',L:'橙',B:'绿'};
export const PALETTE={U:'#ffcf26',R:'#f13c4a',F:'#227cff',D:'#f1f5fa',L:'#ff8028',B:'#18c687'};
export const normal={U:[0,1,0],R:[1,0,0],F:[0,0,1],D:[0,-1,0],L:[-1,0,0],B:[0,0,-1]};
export const topFace={U:'B',R:'U',F:'U',D:'F',L:'U',B:'U'};
export const rightFace={U:'R',R:'B',F:'R',D:'R',L:'F',B:'L'};
export const mid={M:'L',E:'D',S:'F'};
export const offset=f=>FACES.indexOf(f)*9;
export const center=(s,f)=>s[offset(f)+4];
export const colorsOf=(s,faces)=>[...faces].map(f=>COLORS[center(s,f)]).join('');
export function normalized(s) {
  const map=Object.fromEntries([...FACES].map(f=>[center(s,f),f]));
  return [...s].map(c=>map[c]||'?').join('');
}
export const isSolved=s=>normalized(s)===HOME;
export const cells=[...HOME].map((face,i)=>{
  const n=normal[face],u=normal[topFace[face]],r=normal[rightFace[face]];
  const p=n.map((v,k)=>v+(i%3-1)*r[k]+(1-Math.floor(i%9/3))*u[k]);
  return {face,i,p,n,u,r};
});
export function parse(text,slices=false){
  const t=text.replace(/[’′`]/g,"'").replace(/\s/g,'');
  const list=t.match(slices?/[URFDLBMES]['2]?/g:/[URFDLB]['2]?/g) || [];
  if(list.join('')!==t) throw Error('请用大写 R L U D F B，可加 ′ 或 2，例如 R U R\' U\'');
  return list;
}
export const inverse=m=>m.endsWith('2')?m:m.length===1?m+"'":m[0];
export const invert=list=>list.slice().reverse().map(inverse);
export const pretty=m=>m?.replace("'",'′') || '';
export const turns=m=>m[1]==='2'?2:m[1]==="'"?-1:1;
export const describe=m=>NAMES[m[0]]+(mid[m[0]]?'层':'面')+(m[1]==='2'?'转 180°':(m[1]==="'"?'逆':'顺')+'时针 90°');
export const axisOf=m=>normal[mid[m[0]] || m[0]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const affected=(p,m)=>dot(p,axisOf(m))===(mid[m[0]]?0:1);
function clockwise(v,axis) {
  // Rodrigues at -90°: v cross axis + its projection on the rotation axis.
  return axis.map((a,k)=>a*dot(v,axis)+v[(k+1)%3]*axis[(k+2)%3]-v[(k+2)%3]*axis[(k+1)%3]);
}
const cellByAddress=new Map(cells.map(c=>[`${c.p}|${c.n}`,c.i]));
const permutations={};
export function permutation(m){
  if(permutations[m]) return permutations[m];
  const perm=[];
  for(const cell of cells){
    let {p,n}=cell;
    if(affected(p,m)) for(let j=0;j<(turns(m)+4)%4;j++){
      p=clockwise(p,axisOf(m)); n=clockwise(n,axisOf(m));
    }
    perm[cellByAddress.get(`${p}|${n}`)]=cell.i;
  }
  return permutations[m]=perm;
}
export function turn(s,m){
  const perm=permutation(m);
  let out='';
  for(let i=0;i<54;i++) out+=s[perm[i]];
  return out;
}
export const apply=(s,list)=>list.reduce(turn,s);
export const moves=[...FACES].flatMap(f=>[f,f+"'",f+'2']);
export function scramble(length){
  if(!Number.isInteger(length)||length<1||length>250) throw Error('请输入 1 到 250 的整数');
  const result=[];
  do{
    result.length=0;
    while(result.length<length){
      const m=moves[Math.floor(Math.random()*moves.length)];
      const a=result.at(-1)?.[0],b=result.at(-2)?.[0];
      if(a===m[0] || (b===m[0] && dot(normal[a],normal[b])!==0)) continue;
      result.push(m);
    }
  }while(isSolved(apply(HOME,result)));
  return result;
}
