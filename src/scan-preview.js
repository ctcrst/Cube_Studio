import {PALETTE} from './core.js';
import {maps} from './grid-fit.js';

// One set of projected coordinates for the live overlay, sample points and
// the handles on a frozen frame. The camera image itself is never mirrored.
export function drawGuide(canvas,points,centers,result,editing=false){
  const ctx=canvas.getContext('2d'),size=canvas.width;
  const path=ps=>{
    ctx.beginPath();
    for(const [x,y] of ps)ctx.lineTo(x*size,y*size);
  };
  const circle=([x,y],r,fill,stroke='#fff',w=2)=>{
    ctx.beginPath();ctx.arc(x*size,y*size,r,0,2*Math.PI);
    ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=w;ctx.stroke();
  };
  ctx.clearRect(0,0,size,size);ctx.lineCap=ctx.lineJoin='round';
  path(points.slice(0,6));ctx.closePath();ctx.rect(0,0,size,size);
  ctx.fillStyle='#060d1b68';ctx.fill('evenodd');
  for(const [f,map] of maps(points).entries()){
    if(!result){
      for(let i=0;i<9;i++){
        const x=i%3,y=Math.floor(i/3);
        path([[x,y],[x+1,y],[x+1,y+1],[x,y+1]].map(([u,v])=>map(u/3,v/3)));
        ctx.fillStyle=PALETTE[centers[f]]+(i===4?'df':'1d');ctx.fill();
      }
    }
    for(const r of [0,1/3,2/3,1]){
      const edge=r===0||r===1;
      for(const pair of [[map(r,0),map(r,1)],[map(0,r),map(1,r)]]){
        path(pair);ctx.lineWidth=edge?5:3;ctx.strokeStyle='#04091178';ctx.stroke();
        ctx.strokeStyle=edge?(result?.steady?'#75f2c2':'#e5f5ff'):'#e5f5ff95';
        ctx.lineWidth=edge?3:1.4;ctx.stroke();
      }
    }
    result?.samples[f].forEach(({color,confidence},i)=>{
      const p=map((i%3+.5)/3,(Math.floor(i/3)+.5)/3);
      const weak=confidence<.73;
      circle(p,weak?10:7,PALETTE[color]||'#131a28',weak?'#ffbc66':'#fff',weak?3:2);
      if(color==='?'){
        ctx.font='bold 15px sans-serif';ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText('?',p[0]*size,p[1]*size+5);
      }
    });
  }
  if(editing)for(const point of points){
    circle(point,15,'#0b6ecb','#fff',3);circle(point,4,'#fff','#fff',0.5);
  }
}
