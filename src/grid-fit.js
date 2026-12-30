// A face is a perspective projection of a square. Points are normalised to
// the square preview, in the same coordinates as the touch handles.
const rim=[[-1,1,1],[-1,1,-1],[1,1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[1,1,1]];
const square=[[0,0],[1,0],[1,1],[0,1]];
const planes=[[1,2,6,0],[0,6,4,5],[6,2,3,4]];
const rad=Math.PI/180;
export function template(corner=true,x=.5,y=.5,size=.82,yaw=45,pitch=29,perspective=.085,roll=0){
  const u=Math.cos(yaw*rad),v=Math.sin(yaw*rad),a=Math.cos(pitch*rad),b=Math.sin(pitch*rad);
  const shape=corner?rim.map(([i,j,k])=>{
    const z=i*v+k*u,d=1-perspective*(a*z+b*j);
    return [(i*u-k*v)/d,(b*z-a*j)/d];
  }):square;
  let l=Infinity,r=-Infinity,t=Infinity,s=-Infinity;
  for(const [i,j] of shape){l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,j);s=Math.max(s,j)}
  const scale=size/Math.max(r-l,s-t),c=scale*Math.cos(roll*rad),d=scale*Math.sin(roll*rad);
  return shape.map(([i,j])=>{
    i-=(l+r)/2;j-=(t+s)/2;return [x+c*i-d*j,y+d*i+c*j];
  });
}
function squareMap([[x,y],[x1,y1],[x2,y2],[x3,y3]]){
  const a=x1-x2,b=x3-x2,c=y1-y2,d=y3-y2,det=a*d-b*c;
  const h=x-x1+x2-x3,k=y-y1+y2-y3;
  const g=(h*d-b*k)/det,f=(a*k-h*c)/det;
  const ax=x1*(1+g)-x,ay=y1*(1+g)-y,bx=x3*(1+f)-x,by=y3*(1+f)-y;
  return (u,v)=>{
    const w=1+g*u+f*v;
    return [(ax*u+bx*v+x)/w,(ay*u+by*v+y)/w];
  };
}
export const maps=points=>points.length===4?[squareMap(points)]:planes.map(p=>squareMap(p.map(i=>points[i])));
export function convex(points){
  const grids=points.length===4?[points]:planes.map(p=>p.map(i=>points[i]));
  return grids.every(face=>face.every(([x,y],i)=>{
    const [a,b]=face[(i+1)%4],[c,d]=face[(i+2)%4];
    return x>=0&&y>=0&&x<=1&&y<=1&&(a-x)*(d-y)-(b-y)*(c-x)>.009;
  }));
}

// Fit dark seams and colour boundaries, not a cube-coloured bounding box.
// A broad response guides the pose search, then a narrow one locks the grid.
const N=144;
function features({data,width,height}){
  const n=N*N,r=new Uint8Array(n),g=new Uint8Array(n),b=new Uint8Array(n);
  const xs=new Uint16Array(N),ys=new Uint16Array(N);let count=0;
  const dx=width/N,dy=height/N;
  for(let y=0,i=0;y<N;y++)for(let x=0;x<N;x++,i++){
    const p=4*(Math.floor((y+.5)*dy)*width+Math.floor((x+.5)*dx));
    r[i]=data[p];g[i]=data[p+1];b[i]=data[p+2];
    if(Math.max(r[i],g[i],b[i])-Math.min(r[i],g[i],b[i])>60){xs[x]++;ys[y]++;count++}
  }
  const span=bins=>{
    let lo=0,hi=N-1,l=0,h=0;
    while(lo<hi&&l+bins[lo]<=count*.015)l+=bins[lo++];
    while(hi>lo&&h+bins[hi]<=count*.015)h+=bins[hi--];
    return [(lo+hi+1)/(2*N),(hi-lo+1)/N];
  };
  const [x,w]=span(xs),[y,h]=span(ys);
  const edge=new Float32Array(n);
  const diff=(i,j)=>Math.max(Math.abs(r[i]-r[j]),Math.abs(g[i]-g[j]),Math.abs(b[i]-b[j]));
  let peaks=0;
  for(let j=2;j<N-2;j++)for(let i=j*N+2;i<(j+1)*N-2;i++){
    const gx=Math.max(diff(i-1,i+1),diff(i-2,i+2)*.8),gy=Math.max(diff(i-N,i+N),diff(i-2*N,i+2*N)*.8);
    const valley=Math.max(Math.min(diff(i,i-2),diff(i,i+2)),Math.min(diff(i,i-2*N),diff(i,i+2*N)));
    edge[i]=Math.max(0,Math.min(1,(Math.max(gx,gy,valley)-15)/95));
    if(edge[i]>.5)peaks++;
  }
  function spread(input,factor){
    const out=input.slice();
    for(let i=N;i<n-N;i++)out[i]=Math.max(input[i],factor*Math.max(input[i-1],input[i+1],input[i-N],input[i+N]));
    return out;
  }
  const fine=spread(edge,.72),wide=spread(spread(spread(fine,.88),.87),.84);
  return {fine,wide,peaks,bounds:[x,y,Math.max(w,h)*1.12]};
}
function samples(points){
  const marks=[],middle=[];
  for(const map of maps(points)){
    for(const line of [1/3,2/3,0,1])for(let j=0;j<3;j++){
      const weights=line===0||line===1?[.5]:[.26,.74];
      for(const d of weights){const v=(j+d)/3;marks.push(map(line,v),map(v,line))}
    }
    for(let i=0;i<9;i++)middle.push(map((i%3+.5)/3,(Math.floor(i/3)+.5)/3));
  }
  return {marks,middle};
}
function strength(points,image,x,y,size){
  let sum=0;
  for(let j=0;j<points.length;j++){
    const p=points[j],u=Math.floor(p[0]*size+x),v=Math.floor(p[1]*size+y);
    if(u>=0&&v>=0&&u<N&&v<N)sum+=image[v*N+u];
  }
  return sum/points.length;
}
const score=(pattern,image,x=.5,y=.5,size=1)=>strength(pattern.marks,image,x*N,y*N,size*N)-.48*strength(pattern.middle,image,x*N,y*N,size*N);
export function findGrid(frame,corner,wideSearch=false){
  const {fine,wide,bounds,peaks}=features(frame);
  if(peaks<110)return {points:template(corner),fit:0};
  const seeds=[];
  function consider(args,value){
    if(seeds.length===7&&value<=seeds.at(-1).value)return;
    seeds.push({args,value});seeds.sort((a,b)=>b.value-a.value);if(seeds.length>7)seeds.pop();
  }
  const [cx,cy,extent]=bounds;
  const guesses=[[.5,.5,.82],[cx,cy,Math.min(1,Math.max(.29,extent))]];
  if(wideSearch)guesses.push([.5,.5,.53]);
  for(const yaw of (corner?[30,40,50,60]:[45]))for(const pitch of (corner?[15,23,31,39]:[0])){
    for(const roll of (wideSearch?[-7,0,7]:[0])){
      const pattern=samples(template(corner,0,0,1,yaw,pitch,.08,roll));
      for(const [x,y,z] of guesses)for(const factor of [.82,.93,1.04,1.15]){
        const size=z*factor;if(size>1.045)continue;
        for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
          const u=x+i*.044*size,v=y+j*.044*size;
          if(Math.max(Math.abs(u-.5),Math.abs(v-.5))>.53-.35*size)continue;
          consider([u,v,size,yaw,pitch,.08,roll],score(pattern,wide,u,v,size));
        }
      }
    }
  }
  let best={fit:-1,points:template(corner)};
  for(const {args} of seeds){
    for(const step of [1,.55,.29,.14,.07]){
      const image=step>.4?wide:fine;
      const evaluate=()=>score(samples(template(corner,...args)),image,0,0);
      let current=evaluate();
      for(let round=0;round<2;round++)for(const i of (corner?[0,1,2,3,4,6,5]:[0,1,2,6])){
        const delta=[.027*args[2],.027*args[2],.055*args[2],4.5,4,.03,3.4][i]*step;
        const base=args[i];let pick=base;
        for(const sign of [-1,1]){
          args[i]=base+sign*delta;
          if(args[5]<0||args[5]>.21||args[4]<0||args[4]>49||args[3]<18||args[3]>72)continue;
          const value=evaluate();if(value>current){current=value;pick=args[i]}
        }
        args[i]=pick;
      }
      if(step<.1&&current>best.fit)best={fit:current,points:template(corner,...args)};
    }
  }
  // Camera crops and rounded plastic edges can put the theoretical corners
  // just outside the image. Never extrapolate a missing row of stickers.
  if(best.points.flat().every(v=>v>=-.035&&v<=1.035)){
    best.points=best.points.map(p=>p.map(v=>Math.max(0,Math.min(1,v))));
  }
  if(best.fit<.18||!convex(best.points))return {points:template(corner),fit:0};
  return best;
}
