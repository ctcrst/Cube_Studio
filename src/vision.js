import {FACES,normal,topFace,rightFace,cells,offset,center,dot,COLORS} from './core.js';
import {convex,maps,findGrid} from './grid-fit.js';

// Cells are identified by their physical colours, not by their location in
// the photo. Ignore near-black seams; vote across the interior to resist
// reflections and logos. No image data leaves the current browser tab.
function color(r,g,b){
  const high=Math.max(r,g,b),low=Math.min(r,g,b),d=high-low;
  if(high<40)return '?';
  const sat=d/high;
  if(sat<.175)return high>=80?'D':'?';
  const hue=(60*(high===r?(g-b)/d:high===g?2+(b-r)/d:4+(r-g)/d)+360)%360;
  if(sat<.28&&hue>190&&hue<270)return 'D';
  if(hue<=11||hue>=330)return 'R';
  if(hue<39)return 'L';
  if(hue<85)return 'U';
  if(hue<178)return 'B';
  return hue<265?'F':'?';
}
function sticker(frame,map,i,outer=i===4){
  const {data,width,height}=frame,col=i%3,row=Math.floor(i/3),votes={};
  // On centre caps, sample clear of the usual printed logo. If that
  // ring hits a dark rim or glare, try a smaller patch on the same cap.
  const step=outer?.106:.075;
  let choice='?',best=0;
  for(let y=-3;y<=3;y++)for(let x=-3;x<=3;x++){
    if(i===4&&Math.max(Math.abs(x),Math.abs(y))<(outer?3:2))continue;
    const [u,v]=map((col+.5+x*step)/3,(row+.5+y*step)/3);
    if(!(u>=0&&u<1&&v>=0&&v<1))continue;
    const k=4*(Math.floor(v*height)*width+Math.floor(u*width));
    const c=color(data[k],data[k+1],data[k+2]);if(c==='?')continue;
    const n=votes[c]=(votes[c]||0)+1;
    if(n>best){best=n;choice=c}
  }
  const confidence=best/(outer?24:i===4?40:49);
  if(outer&&confidence<.73){
    const inner=sticker(frame,map,i,false);
    if(inner.confidence>confidence&&(best===0||inner.color===choice))return inner;
  }
  return {color:confidence>=.6?choice:'?',confidence};
}
export function readFrame(frame,corner,adjusted=null,wideSearch=false){
  const {points,fit}=adjusted?{points:adjusted,fit:1}:findGrid(frame,corner,wideSearch);
  const valid=convex(points);
  const samples=maps(points).map(map=>Array.from({length:9},(_,i)=>valid?sticker(frame,map,i):{color:'?',confidence:0}));
  const views=samples.map(row=>row.map(s=>s.color).join(''));
  const weak=samples.flat().filter(s=>s.confidence<.73).length;
  const reason=!valid?'边框交叉，请把圆点拖回魔方的角':fit<.45?'让魔方填满取景框，对齐格线':weak?'部分色块不清楚，避开手指和反光':'';
  // Keep small occlusions as unknowns, not low-confidence guesses. The
  // scanner may infer them only when there is one physically legal answer.
  const partial=valid&&fit>=.72&&weak<=(corner?2:1)&&samples.every(row=>row[4].confidence>=.73);
  const automatic=!reason?views:partial?samples.map(row=>row.map(s=>s.confidence<.73?'?':s.color).join('')):null;
  return {points,fit,samples,views,automatic,steady:!reason,reason};
}

// In a three-face photograph the visible planes are local U, F and R.
// Map their normal and row/column directions to the user's centre scheme.
// This also handles a different roll of the opposite corner, without ever
// accepting a reflected or impossible set of centre colours.
export function orient(views,scheme,target=null){
  const directions=views.map(v=>[...FACES].find(f=>center(scheme,f)===v[4]));
  if(directions.includes(undefined))return {ok:false,reason:'请露出每一面的中心色块'};
  if(views.length===1){
    const f=directions[0];
    if(target&&target!==f)return {ok:false,reason:`请将${COLORS[center(scheme,target)]}色中心朝向镜头，或点下方切换面`};
    return {ok:true,faces:{[f]:views[0]}};
  }
  const [up,front,right]=directions;
  const [u,f,r]=directions.map(k=>normal[k]);
  const cross=u.map((_,i)=>u[(i+1)%3]*f[(i+2)%3]-u[(i+2)%3]*f[(i+1)%3]);
  if(dot(cross,r)!==1)return {ok:false,reason:'中心色与拿法不符，请检查三面的位置和中心配色'};
  const faces={};
  for(const [i,side] of [...'UFR'].entries()){
    const dest=[up,front,right][i],out=[];
    for(let j=0;j<9;j++){
      const [x,y,z]=cells[offset(side)+j].p;
      const pos=r.map((v,k)=>v*x+u[k]*y+f[k]*z);
      const rr=1-dot(pos,normal[topFace[dest]]),cc=1+dot(pos,normal[rightFace[dest]]);
      out[rr*3+cc]=views[i][j];
    }
    faces[dest]=out.join('');
  }
  return {ok:true,faces};
}
export function mergeFaces(state,faces){
  return [...FACES].map(f=>faces[f]||state.slice(offset(f),offset(f)+9)).join('');
}
export class Stability{
  reset(){this.key=null;this.count=0}
  accept(key,time){
    if(!key||this.key!==key||time-this.last>800){this.key=key;this.start=time;this.count=0}
    this.last=time;
    return !!key&&++this.count>=4&&time-this.start>=420;
  }
}
