// Independent perspective rasterizer for recognition tests, not bundled into the app.
import {offset} from '../src/core.js';
const colors={U:[246,216,29],R:[214,28,48],F:[16,98,201],D:[235,237,242],L:[253,118,17],B:[15,166,88],'?':[14,16,17]};
const points=[[-1,1,1],[-1,1,-1],[1,1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[1,1,1]];
export function visible(s,pose){
 const face=f=>s.slice(offset(f),offset(f)+9);
 if(pose.length===1)return [face(pose)];
 if(pose==='UFR')return [...pose].map(face);
 if(pose==='DLB')return ['258147036','876543210','876543210'].map((indices,i)=>[...indices].map(n=>face(pose[i])[n]).join(''));
 throw Error('unknown test pose');
}
export function render(s,pose,{yaw=45,pitch=28,size=.82,x=.5,y=.5,angle=0,distance=10,side=400,shadow=.83,noise=0,swatches=colors}={}){
 const rgba=new Uint8ClampedArray(side*side*4);
 for(let i=0;i<rgba.length;i+=4)rgba.set([85,80,74,255],i);
 const rad=Math.PI/180,c=Math.cos(yaw*rad),d=Math.sin(yaw*rad),a=Math.cos(pitch*rad),b=Math.sin(pitch*rad);
 const raw=([X,Y,Z])=>{const depth=X*d+Z*c,k=distance/(distance-depth*a-Y*b);return [(X*c-Z*d)*k,(depth*b-Y*a)*k]};
 const shape=pose.length===1?[[0,0],[3,0],[3,3],[0,3]]:points.map(raw);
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
 const views=visible(s,pose);
 views.forEach((stickers,f)=>{
  const projectCell=(u,v)=>project(views.length===1?[u,v]:raw([[u*2/3-1,1,v*2/3-1],[u*2/3-1,1-v*2/3,1],[1,1-v*2/3,1-u*2/3]][f]));
  const rect=(u,v,h,w)=>[projectCell(u,v),projectCell(h,v),projectCell(h,w),projectCell(u,w)];
  fill(rect(0,0,3,3),[16,17,19]);
  for(const [i,k] of [...stickers].entries()){
   const u=i%3,v=Math.floor(i/3),gain=[1,shadow,shadow*.88][f];
   fill(rect(u+.052,v+.052,u+.948,v+.948),swatches[k].map(n=>n*gain));
  }
 });
 return {width:side,height:side,data:rgba,points:shape.map(project),views};
}
