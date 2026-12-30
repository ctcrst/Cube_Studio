import {Vector3,Quaternion,Group,Mesh,BufferGeometry,Float32BufferAttribute,ShaderMaterial,InstancedMesh,InstancedBufferAttribute,
  SphereGeometry,CylinderGeometry,MeshStandardMaterial} from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {cells,normal,axisOf,turns,affected,inverse} from './core.js';

export const V=a=>new Vector3(...a);
const z=new Vector3(0,0,1);
export function pose(p,m,progress,spread=1){
  const rotation=new Quaternion();
  if(m&&affected(p,m)) rotation.setFromAxisAngle(V(axisOf(m)),-Math.PI/2*turns(m)*progress);
  return {position:V(p).multiplyScalar(spread).applyQuaternion(rotation),rotation};
}
export function dragAxis(cell,[dx,dy],project){
  const origin=V(cell.p).addScaledVector(V(cell.n),.5);
  const [ox,oy]=project(origin);
  let best=null;
  // One candidate for each in-plane direction, measured *on screen*. An
  // orthogonal swipe in 3D is usually not orthogonal after projection.
  for(const [k,f] of [...'RUF'].entries()){
    if(cell.n[k]) continue;
    const face=cell.p[k]===0?'MES'[k]:cell.p[k]>0?f:'LDB'[k];
    const t=V(cell.n).cross(V(axisOf(face)));
    const [x,y]=project(origin.clone().addScaledVector(t,.1));
    const l=Math.hypot(x-ox,y-oy);
    if(l<.01) continue;
    const unit=[(x-ox)/l,(y-oy)/l];
    const d=unit[0]*dx+unit[1]*dy;
    if(!best||Math.abs(d)>best.dist) best={move:d>0?face:inverse(face),dist:Math.abs(d),unit:unit.map(v=>d>0?v:-v)};
  }
  return best;
}

// A thin, domed face cap. Its planar outline and cross-section have different
// radii, unlike a box bevel which is limited to half the sticker thickness.
export function makeTile(width,radius,depth=.032){
  const vertices=[],indices=[],normals=[];
  const step=8,ring=4*(step+1),h=width/2,bevel=.017;
  const bands=[[.002,-.012,-.4],[0,depth-bevel,0]];
  for(let i=1;i<=5;i++){
    const a=Math.PI*i/10;
    bands.push([bevel*(1-Math.cos(a)),depth-bevel+bevel*Math.sin(a),a*.965]);
  }
  bands.push([.072,depth+.003,Math.PI*.488],[.23,depth+.007,Math.PI*.495]);
  for(let b=0;b<bands.length;b++){
    const [inset,height,angle]=bands[b];
    const r=Math.min(h-inset,(h-inset)*radius/h),corner=h-inset-r;
    for(let q=0;q<4;q++) for(let j=0;j<=step;j++){
      const a=Math.PI/2*(q+j/step),x=Math.cos(a),y=Math.sin(a);
      vertices.push((q===0||q===3?1:-1)*corner+r*x,(q<2?1:-1)*corner+r*y,height);
      normals.push(x*Math.cos(angle),y*Math.cos(angle),Math.sin(angle));
      if(b){
        const i=vertices.length/3-1, next=b*ring+(i+1)%ring;
        indices.push(i-ring,next-ring,i, i,next-ring,next);
      }
    }
  }
  const c=vertices.length/3;
  vertices.push(0,0,depth+.012); normals.push(0,0,1);
  for(let j=0;j<ring;j++) indices.push(c-ring+j,c-ring+(j+1)%ring,c);
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(vertices,3));
  g.setAttribute('normal',new Float32BufferAttribute(normals,3));
  g.setIndex(indices);
  return g;
}
const vertexShader=`
 varying vec3 vPos,vNormal,vLocal;
 attribute vec4 surface;
 varying vec4 vPaint;
 void main(){
   vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
   vPos=p.xyz; vNormal=normalMatrix*mat3(instanceMatrix)*normal; vLocal=position;
   vPaint=surface;
   gl_Position=projectionMatrix*p;
 }`;
// Analytic studio reflection. Values and palettes are display-referred sRGB;
// two overhead softboxes, a side strip and a broad reflected floor.
const fragmentShader=`
 varying vec3 vPos,vNormal,vLocal;
 uniform vec3 tint;
 uniform float cap,opacity;
 varying vec4 vPaint;
 float band(float a,float w,float feather){return 1.-smoothstep(w,w+feather,abs(a));}
 void main(){
   vec3 n=normalize(vNormal),eye=normalize(-vPos);
   vec3 r=reflect(-eye,n);
   float nv=clamp(dot(n,eye),0.,1.);
   float fill=dot(n,normalize(vec3(-.43,.83,.45)));
   float edge=pow(1.-nv,3.);
   float key=band(r.y-.77+.16*r.x,.12,.18)*band(r.x+.30,.45,.22);
   float strip=band(r.x+.87,.042,.095)*band(r.y-.18,.43,.15);
   float rim=band(r.x-.78,.052,.13)*band(r.y-.35,.3,.22);
   float lift=pow(max(0.,dot(r,normalize(vec3(-.43,.64,.54)))),6.);
   float reflection=key*.42+strip*.36+rim*.47+lift*.2;
   float noise=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453)-.5;
   vec3 studio=vec3(.89,.95,1.);
   vec3 col;
   if(cap>.5){
     vec2 d=abs(vLocal.xy);
     float lip=smoothstep(.36,.44,max(d.x,d.y));
     float light=.892+.091*fill+.039*vPos.y-.021*vPos.x-.052*lip;
     vec3 base=mix(vPaint.rgb,vec3(.26,.30,.37),max(0.,-vPaint.a));
     col=base*light+studio*(.013+.115*edge+reflection*.095);
     col+=vec3(.028,.035,.045)*smoothstep(-1.7,1.9,vPos.y-.15*vPos.x);
     float sheen=band(r.y+.485-.28*(r.x+.85),.014,.085)*band(r.x+.848,.11,.205);
     float side=band(r.x-.855+r.y*.09,.009,.065)*band(r.y+.28,.18,.2);
     col+=(1.-col)*studio*(sheen*.125+side*.11)*(.85-max(0.,-vPaint.a));
     col+=studio*reflection*lip*.54;
     col-=max(col-.92,vec3(0.))*.5;
     col=mix(col,vec3(.47,.88,1.),max(0.,vPaint.a)*(.12+.72*lip));
     col+=noise*.007;
   }else{
     float internal=1.-smoothstep(.385,.486,max(max(abs(vLocal.x),abs(vLocal.y)),abs(vLocal.z)));
     col=tint*(.76+.23*fill+.025*vPos.y)+studio*(.011+.029*max(0.,n.y)+.09*edge+reflection*.42);
     col*=1.-.65*internal;
     col+=noise*.009;
   }
   gl_FragColor=vec4(col,opacity);
 }`;
export function setTint(material,hex){
  const c=parseInt(hex.slice(1),16);
  material.uniforms.tint.value.set((c>>16)/255,((c>>8)&255)/255,(c&255)/255);
}
function material(color,cap){
  const m=new ShaderMaterial({vertexShader,fragmentShader,uniforms:{
    tint:{value:new Vector3()},cap:{value:cap?1:0},opacity:{value:1}
  }});
  setTint(m,color); return m;
}
export function makeCubies(){
  const group=new Group(),parts=[],tiles=[];
  const shell=new RoundedBoxGeometry(.991,.991,.991,3,.082);
  const caps=[makeTile(.871,.113),makeTile(.973,.11,.042)];
  const frame=material('#11141c',false);
  // 80 moving objects, but only two normal-view draw calls. The local
  // transforms below double as the canvas fallback's source of geometry.
  const surface=new InstancedBufferAttribute(new Float32Array(54*4),4);
  for(const geometry of [shell,...caps]) geometry.setAttribute('surface',surface);
  const shells=new InstancedMesh(shell,frame,26);
  const faces=new InstancedMesh(caps[0],material('#ffffff',true),54);
  faces.frustumCulled=shells.frustumCulled=false;
  group.add(shells,faces);
  for(let x=-1;x<=1;x++) for(let y=-1;y<=1;y++) for(let zc=-1;zc<=1;zc++){
    if(!(x||y||zc)) continue;
    const p=[x,y,zc],part=new Group();
    part.position.set(...p); part.userData.p=p; parts.push(part);
    for(const cell of cells.filter(c=>c.p.every((v,i)=>p[i]===v))){
      const cap=new Group();
      cap.userData.cell=cell; cap.position.copy(V(cell.n)).multiplyScalar(.481);
      cap.quaternion.setFromUnitVectors(z,V(cell.n));
      cap.updateMatrix();part.add(cap);tiles[cell.i]=cap;
    }
  }
  const core=new Group(); group.add(core);
  const hub=new MeshStandardMaterial({color:0x424956,roughness:.39,metalness:.63});
  const metal=new MeshStandardMaterial({color:0x8692a3,roughness:.27,metalness:.61});
  core.add(new Mesh(new SphereGeometry(.42,32,20),hub));
  for(const n of Object.values(normal)){
    const rod=new Mesh(new CylinderGeometry(.126,.15,1.15,20),metal);
    rod.quaternion.setFromUnitVectors(new Vector3(0,1,0),V(n));
    rod.position.copy(V(n)).multiplyScalar(.89); core.add(rod);
  }
  core.visible=false;
  return {group,parts,tiles,caps,frame,core,shells,faces,surface};
}
