import {FACES,offset,center,COLORS} from './core.js';
import {convex,squareMap,findGrid} from './grid-fit.js';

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
export function readFrame(frame,adjusted=null,wideSearch=false){
  const {points,fit}=adjusted?{points:adjusted,fit:1}:findGrid(frame,wideSearch);
  const valid=convex(points),map=valid&&squareMap(points);
  const samples=Array.from({length:9},(_,i)=>valid?sticker(frame,map,i):{color:'?',confidence:0});
  const view=samples.map(s=>s.color).join('');
  const weak=samples.filter(s=>s.confidence<.73).length;
  const reason=!valid?'边框交叉，请把圆点拖回魔方的角':fit<.45?'让魔方填满取景框，对齐格线':weak?'部分色块不清楚，避开手指和反光':'';
  // Keep small occlusions as unknowns, not low-confidence guesses. The
  // scanner may infer them only when there is one physically legal answer.
  const partial=valid&&fit>=.72&&weak===1&&samples[4].confidence>=.73;
  const automatic=!reason?view:partial?samples.map(s=>s.confidence<.73?'?':s.color).join(''):null;
  return {points,fit,samples,view,automatic,steady:!reason,reason};
}

// A centre identifies the face but not its roll. Leave rotation repair to
// the complete cube, where the other faces constrain the answer.
export function orient(view,scheme,target){
  if(view.length!==9||!COLORS[view[4]])return {ok:false,reason:'请露出中间的色块'};
  const expected=center(scheme,target);
  if(view[4]!==expected)return {ok:false,reason:`看到${COLORS[view[4]]}色中心，请换${COLORS[expected]}色中心朝向镜头`};
  return {ok:true,view};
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
