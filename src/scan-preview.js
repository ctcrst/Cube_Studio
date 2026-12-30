import {squareMap} from './grid-fit.js';

// Project the guide in the same coordinates as the unmirrored live image.
export function drawGuide(ctx,points,ready=false){
  const size=ctx.canvas.width,map=squareMap(points);
  const path=ps=>{
    ctx.beginPath();
    for(const [x,y] of ps)ctx.lineTo(x*size,y*size);
  };
  ctx.clearRect(0,0,size,size);ctx.lineCap=ctx.lineJoin='round';
  path(points);ctx.closePath();ctx.rect(0,0,size,size);
  ctx.fillStyle='#060d1b68';ctx.fill('evenodd');
  for(const r of [0,1/3,2/3,1]){
    const edge=r===0||r===1;
    for(const pair of [[map(r,0),map(r,1)],[map(0,r),map(1,r)]]){
      path(pair);ctx.lineWidth=edge?5:3;ctx.strokeStyle='#04091178';ctx.stroke();
      ctx.strokeStyle=edge?'#e5f5ff':'#e5f5ff95';ctx.lineWidth=edge?3:1.4;ctx.stroke();
    }
  }
  for(const u of [0,1])for(const v of [0,1]){
    path([map(u ? .92 : .08,v),map(u,v),map(u,v ? .92 : .08)]);
    ctx.strokeStyle=ready?'#55d9ac':'#fff';ctx.lineWidth=9;ctx.stroke();
  }
}
