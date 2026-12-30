// Independent perspective rasterizer for recognition tests, not bundled into the app.
import {offset} from '../src/core.js';
// Observe real decoded audio, never synthesize recognition results. The MP3
// contains 1.4-second clips for the lens, the top, then two status messages.
export function trackSpeech(){
 const start=AudioBufferSourceNode.prototype.start;
 window.speechLog=[];window.speechTimes=[];window.speakers=new Set();
 AudioBufferSourceNode.prototype.start=function(when,offset,duration){
  const result=start.apply(this,arguments);
  if(this.buffer?.duration>1){
   window.speechContext=this.context;
   const slot=Math.round(offset/1.4);
   const label=slot<12?'黄红蓝白橙绿'[slot%6]+(slot<6?'镜头':'上'):['扫描完成','请核对屏幕'][slot-12];
   window.speechLog.push(label);
   window.speechTimes.push(when);
   window.speakers.add(this);
   this.addEventListener('ended',()=>window.speakers.delete(this));
  }
  return result;
 };
}
export const spoken=p=>p.evaluate(()=>window.speechLog);
const colors={U:[246,216,29],R:[214,28,48],F:[16,98,201],D:[235,237,242],L:[253,118,17],B:[15,166,88],'?':[14,16,17]};
export function render(s,face,{yaw=0,pitch=0,size=.82,x=.5,y=.5,angle=0,distance=10,side=400,shadow=1,noise=0,swatches=colors}={}){
 if(!/^[FRBLUD]$/.test(face))throw Error('expected a single face');
 const rgba=new Uint8ClampedArray(side*side*4);
 for(let i=0;i<rgba.length;i+=4)rgba.set([85,80,74,255],i);
 const rad=Math.PI/180,c=Math.cos(yaw*rad),d=Math.sin(yaw*rad),a=Math.cos(pitch*rad),b=Math.sin(pitch*rad);
 const raw=([u,v])=>{const X=u*2/3-1,Y=1-v*2/3,depth=X*d,k=distance/(distance-depth*a-Y*b);return [X*c*k,(depth*b-Y*a)*k]};
 const shape=[[0,0],[3,0],[3,3],[0,3]].map(raw);
 const bounds=i=>[Math.min(...shape.map(p=>p[i])),Math.max(...shape.map(p=>p[i]))];
 const [l,r]=bounds(0),[t,bottom]=bounds(1),factor=size/Math.max(r-l,bottom-t);
 const project=([u,v])=>{
  const dx=(u-(l+r)/2)*factor,dy=(v-(t+bottom)/2)*factor,co=Math.cos(angle*rad),si=Math.sin(angle*rad);
  return [x+dx*co-dy*si,y+dy*co+dx*si];
 };
 const fill=(pts,color)=>{
  const vs=pts.map(([u,v])=>[u*side,v*side]);
  const min=i=>Math.max(0,Math.floor(Math.min(...vs.map(p=>p[i]))));
  const max=i=>Math.min(side,Math.ceil(Math.max(...vs.map(p=>p[i]))));
  const from=min(0),to=max(0),stop=max(1);
  for(let j=min(1);j<stop;j++)for(let i=from;i<to;i++){
    if(!vs.every(([u,v],k)=>{const [h,w]=vs[(k+1)%4];return (h-u)*(j+.5-v)>=(w-v)*(i+.5-u)}))continue;
    const addr=4*(i+j*side);
    for(let m=0;m<3;m++)rgba[addr+m]=color[m]+noise*Math.sin(i*3+j*7+m*13);
  }
 };
 const view=s.slice(offset(face),offset(face)+9);
 const rect=(u,v,h,w)=>[[u,v],[h,v],[h,w],[u,w]].map(raw).map(project);
 fill(rect(0,0,3,3),[16,17,19]);
 for(const [i,k] of [...view].entries()){
  const u=i%3,v=Math.floor(i/3);
  fill(rect(u+.052,v+.052,u+.948,v+.948),swatches[k].map(n=>n*shadow));
 }
 return {width:side,height:side,data:rgba,points:shape.map(project),view};
}
