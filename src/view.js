import {Scene,PerspectiveCamera,WebGLRenderer,Vector3,Quaternion,Euler,Raycaster,Vector2,
  Matrix4,HemisphereLight,DirectionalLight} from 'three';
import {HOME,normal,cells,mid,inverse,affected,turns,center,topFace,rightFace,PALETTE} from './core.js';
import {makeCubies,setTint,pose,dragAxis,V} from './geometry.js';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const initial=()=>new Quaternion().setFromEuler(new Euler(.47,-.63,0,'XYZ'));
const ease=t=>t*t*(3-2*t);
const centerOf=cell=>V(cell.p).addScaledVector(V(cell.n),.54);
const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const sorted=s=>s.split('').sort().join('');
const paintRGB=Object.fromEntries(Object.entries(PALETTE).map(([k,v])=>[k,v.slice(1).match(/../g).map(h=>parseInt(h,16)/255)]));

function roundedQuad(c,points,radius){
  const toward=([x,y],[u,v])=>[x+(u-x)*radius,y+(v-y)*radius];
  c.beginPath();c.moveTo(...toward(points[0],points[1]));
  for(let i=1;i<=4;i++){
    const corner=points[i%4];
    c.lineTo(...toward(corner,points[i-1]));
    c.quadraticCurveTo(corner[0],corner[1],...toward(corner,points[(i+1)%4]));
  }
  c.closePath();
}

export class CubeView {
  constructor(canvas,handler){
    this.canvas=canvas;this.handler=handler;this.hints={};this.lock=false;
    this.spread=1;this.zoom=1;this.state=HOME;this.progress=0;
    this.theme='black';this.quality='auto';this.rotation=initial();
    this.scene=new Scene();this.camera=new PerspectiveCamera(24,1,.1,60);
    this.camera.position.set(0,0,16);
    this.camera.updateMatrixWorld();
    this.model=makeCubies();this.scene.add(this.model.group);
    const light=new DirectionalLight(0xffffff,2.7);light.position.set(-4,7,4);
    this.scene.add(new HemisphereLight(0xffffff,0x778baa,1.8),light);
    this.ray=new Raycaster();
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
    if(gl){
      this.renderer=new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
      this.renderer.setClearColor(0,0);canvas.addEventListener('webglcontextrestored',()=>this.paint());
    }else this.ctx=canvas.getContext('2d');
    canvas.style.touchAction='none';
    const layer=document.createElement('canvas');
    layer.style.cssText='pointer-events:none;position:absolute;inset:0;width:100%;height:100%';
    layer.setAttribute('aria-hidden','true');canvas.after(layer);this.cue=layer.getContext('2d');
    this.interact();this.resize();
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);
  }
  resize(){
    const {width:w,height:h}=this.canvas.getBoundingClientRect();
    if(!w||!h) return;
    const maxRatio=this.quality==='low'?1:this.quality==='high'?3:2;
    const ratio=Math.max(.85,Math.min(maxRatio,window.devicePixelRatio||1,Math.sqrt(2900000/w/h)));
    if(w===this.width&&h===this.height&&this.ratio===ratio)return;
    this.width=w;this.height=h;this.ratio=ratio;
    if(this.renderer){
      if(this.renderer.getPixelRatio()!==ratio)this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w,h,false);
    }
    else {this.canvas.width=w*ratio;this.canvas.height=h*ratio;this.ctx.setTransform(ratio,0,0,ratio,0,0)}
    this.cue.canvas.width=w*ratio;this.cue.canvas.height=h*ratio;this.cue.setTransform(ratio,0,0,ratio,0,0);
    this.base=Math.min(w/5.32,h/5.48);
    this.updateCamera();
    // Resizing clears both canvases after rAF and before compositing. Render
    // now, otherwise changing the phone dock or unfolding flashes a blank frame.
    cancelAnimationFrame(this.framePending);this.framePending=0;this.render();
  }
  updateCamera(){
    this.unit=this.base*this.zoom/(1+(this.spread-1)*.77);
    this.camera.aspect=this.width/this.height;
    this.camera.fov=360/Math.PI*Math.atan(this.height/(32*this.unit));
    this.camera.updateProjectionMatrix();
  }
  scale(f){this.zoom=clamp(f,.57,1.75);this.updateCamera();this.paint()}
  orient(f){
    this.handler.dismiss?.();
    let dest=initial();
    if(f){
      const basis=new Matrix4().makeBasis(V(normal[rightFace[f]]),V(normal[topFace[f]]),V(normal[f]));
      dest=new Quaternion().setFromRotationMatrix(basis).invert();
    }
    const start=this.rotation.clone(),zoom=this.zoom;
    if(start.angleTo(dest)<.00001&&zoom===1){cancelAnimationFrame(this.cameraAnim);return}
    this.transition('cameraAnim',t=>{
      this.rotation.slerpQuaternions(start,dest,t);
      this.zoom=zoom+(1-zoom)*t;this.updateCamera();
    });
  }
  explode(enabled){
    const before=this.spread;
    this.expanded=enabled;
    this.transition('explodeAnim',t=>{
      this.spread=before+((enabled?1.64:1)-before)*t;
      this.updateCamera();
    });
  }
  transition(name,fn){
    cancelAnimationFrame(this[name]);
    const start=performance.now();
    const tick=now=>{
      const ratio=reduce()?1:clamp((now-start)/380,0,1);
      fn(ease(ratio));this.paint();
      this[name]=ratio<1?requestAnimationFrame(tick):0;
    };
    tick(start);
  }
  style(theme,quality){
    this.theme=theme;this.quality=quality;
    const {frame,caps,faces}=this.model;
    setTint(frame,theme==='white'?'#e2e6eb':theme==='clear'?'#8b95a7':'#0d1017');
    frame.transparent=theme==='clear';frame.depthWrite=theme!=='clear';
    frame.uniforms.opacity.value=theme==='clear'?.34:1;frame.needsUpdate=true;
    faces.geometry=caps[theme==='speed'?1:0];
    this.resize();this.paint();
  }
  project(p){
    const v=p.clone().applyQuaternion(this.rotation).project(this.camera);
    return [(v.x+1)*this.width/2,(1-v.y)*this.height/2,v.z];
  }
  cellXY(i){return this.project(centerOf(cells[i])).slice(0,2)}
  pick(x,y){
    // Intersect the ideal six squares, so a finger in a seam still selects
    // the nearest tile. The ray is transformed into the cube's own frame.
    this.ray.setFromCamera(new Vector2(x/this.width*2-1,1-y/this.height*2),this.camera);
    const inv=this.rotation.clone().invert();
    const origin=this.ray.ray.origin.clone().applyQuaternion(inv),dir=this.ray.ray.direction.clone().applyQuaternion(inv);
    for(const [f,a] of Object.entries(normal)){
      const n=V(a),d=n.dot(dir);
      if(d>=-1e-5) continue;
      const t=(1.53-n.dot(origin))/d;
      if(t<0) continue;
      const v=origin.clone().addScaledVector(dir,t);
      const x=v.dot(V(normal[rightFace[f]])),y=v.dot(V(normal[topFace[f]]));
      if(Math.max(Math.abs(x),Math.abs(y))>1.54) continue;
      const i=clamp(Math.round(x),-1,1)+1+3*(1-clamp(Math.round(y),-1,1));
      return cells[HOME.indexOf(f)+i];
    }
  }
  draw(state,move=null,progress=0){
    if(state===this.state&&move===this.move&&progress===this.progress)return;
    this.state=state;this.move=move;this.progress=progress;this.paint();
  }
  guide(obj={}){
    if(['move','focus','ghost','target','hand'].every(k=>this.hints[k]===obj[k]))return;
    this.hints=obj;this.paint();
  }
  paint(){
    if(!this.width||this.framePending)return;
    this.framePending=requestAnimationFrame(()=>{this.framePending=0;this.render()});
  }
  render(){
    const {group,core,parts,tiles,shells,faces,surface}=this.model;
    group.quaternion.copy(this.rotation);core.visible=this.spread>1.001||this.theme==='clear';
    const active=this.move||this.hints.move, byPart=new Map();
    const {target,focus}=this.hints;
    const goal=target&&sorted([...target].map(f=>center(this.state,f)).join(''));
    if(goal) for(const tile of tiles) byPart.set(tile.parent,(byPart.get(tile.parent)||'')+this.state[tile.userData.cell.i]);
    for(const [i,part] of parts.entries()){
      const {position,rotation}=pose(part.userData.p,this.move,this.progress,this.spread);
      part.quaternion.copy(rotation);part.position.copy(position);
      part.updateMatrix();shells.setMatrixAt(i,part.matrix);
      part.userData.highlight=!!(goal&&sorted(byPart.get(part))===goal);
    }
    const mat=new Matrix4();
    for(const t of tiles){
      const cell=t.userData.cell;
      const lit=t.parent.userData.highlight;
      const onLayer=active&&affected(cell.p,active);
      faces.setMatrixAt(cell.i,mat.multiplyMatrices(t.parent.matrix,t.matrix));
      const highlight=lit?.87:onLayer&&this.hints.move?.36:0;
      const muted=focus&&active&&!(goal?lit:onLayer);
      surface.setXYZW(cell.i,...paintRGB[this.state[cell.i]],muted?-.74:highlight);
    }
    surface.needsUpdate=shells.instanceMatrix.needsUpdate=faces.instanceMatrix.needsUpdate=true;
    if(this.renderer) this.renderer.render(this.scene,this.camera);
    else this.drawFallback();
    this.drawCues();
  }
  drawCues(){
    const c=this.cue;
    c.clearRect(0,0,this.width,this.height);
    if(this.expanded) return;
    const {target,move,ghost}=this.hints;
    c.save();c.lineCap='round';c.lineJoin='round';
    // Draw an in-place dashed silhouette only on the visible target faces.
    if(ghost&&target){
      const p=[...target].reduce((v,f)=>v.add(V(normal[f])),new Vector3());
      for(const f of target){
        const n=V(normal[f]);
        if(n.clone().applyQuaternion(this.rotation).z<.11) continue;
        const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>this.project(p.clone().addScaledVector(n,.55).addScaledVector(V(normal[topFace[f]]),i*.39).addScaledVector(V(normal[rightFace[f]]),j*.39)));
        c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
        c.setLineDash([5,5]);c.strokeStyle='#111823aa';c.lineWidth=4;c.stroke();c.lineWidth=2;c.strokeStyle='#ddffff';c.stroke();c.setLineDash([]);
      }
    }
    if(move&&!this.move){
      const face=mid[move[0]]||move[0],a=V(normal[face]),d=Math.sign(turns(move));
      const r=V(normal[rightFace[face]]),u=V(normal[topFace[face]]);
      const points=[];
      // When the student holds a real cube, match the stated row or column
      // on its front. A curved arrow over the rear half of U points the
      // opposite way to the front row, even though both represent U.
      const front=this.hints.hand&&'RLUD'.includes(face)&&V(normal.F).applyQuaternion(this.rotation).z>.46;
      if(!front&&a.clone().applyQuaternion(this.rotation).z>.29&&!mid[move[0]]){
        for(let i=0;i<=32;i++){
          const angle=(d===1?2.77:.37)-d*(turns(move)===2?3.32:2.34)*i/32;
          points.push(this.project(a.clone().multiplyScalar(1.58).addScaledVector(r,Math.cos(angle)*.9).addScaledVector(u,Math.sin(angle)*.9)));
        }
      }else{
        const visible=front?V(normal.F):Object.values(normal).map(V).filter(n=>!n.dot(a)).sort((p,q)=>q.clone().applyQuaternion(this.rotation).z-p.clone().applyQuaternion(this.rotation).z)[0];
        const tangent=visible.clone().cross(a).multiplyScalar(d);
        for(let i=-8;i<=8;i++) points.push(this.project(visible.clone().multiplyScalar(1.58).addScaledVector(a,mid[move[0]]?0:1).addScaledVector(tangent,i*.122)));
      }
      const [x,y]=points.at(-1),[x0,y0]=points.at(-3),angle=Math.atan2(y-y0,x-x0);
      const line=clamp(this.unit*.052,3.5,6.4);
      c.beginPath();points.forEach(([x1,y1],i)=>i?c.lineTo(x1,y1):c.moveTo(x1,y1));
      for(const back of turns(move)===2?[0,line*2.65]:[0]){
        const tx=x-back*Math.cos(angle),ty=y-back*Math.sin(angle);
        for(const offset of [-.64,.64]){c.moveTo(tx,ty);c.lineTo(tx-line*2.95*Math.cos(angle+offset),ty-line*2.95*Math.sin(angle+offset))}
      }
      c.shadowColor='#0009';c.shadowBlur=6;c.strokeStyle='#050d20ce';c.lineWidth=line+3.5;c.stroke();
      c.shadowBlur=0;c.strokeStyle='#f6fdff';c.lineWidth=line;c.stroke();
    }
    c.restore();
  }
  drawFallback(){
    const c=this.ctx,polys=[];
    c.clearRect(0,0,this.width,this.height);
    const eye=this.camera.position.clone().applyQuaternion(this.rotation.clone().invert());
    const shell=this.theme==='white'?'#d9dfe6':this.theme==='clear'?'#71819980':'#10151e';
    const size=this.theme==='speed'?.976:.884;
    for(const part of this.model.parts){
      for(const [face,a] of Object.entries(normal)){
        const n=V(a).applyQuaternion(part.quaternion);
        const ctr=part.position.clone().addScaledVector(n,.496);
        if(n.dot(eye)<=n.dot(ctr)) continue;
        const shade=n.clone().applyQuaternion(this.rotation);
        const cell=part.children.find(t=>t.userData.cell.face===face)?.userData.cell;
        const u=V(normal[topFace[face]]).applyQuaternion(part.quaternion),r=V(normal[rightFace[face]]).applyQuaternion(part.quaternion);
        const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>this.project(ctr.clone().addScaledVector(u,i*.49).addScaledVector(r,j*.49)));
        polys.push({points,center:this.project(ctr),cell,shade});
      }
    }
    c.save();c.lineJoin='round';
    for(const {points,center:[x,y],cell,shade} of polys.sort((a,b)=>b.center[2]-a.center[2])){
      const ys=points.map(p=>p[1]),top=Math.min(...ys),bottom=Math.max(...ys);
      const rim=c.createLinearGradient(0,top,0,bottom);
      rim.addColorStop(0,'#fff8');rim.addColorStop(.38,'#ffffff13');rim.addColorStop(1,'#03091c4a');
      roundedQuad(c,points,.08);c.fillStyle=shell;c.fill();
      c.strokeStyle=shell;c.lineWidth=Math.max(1,this.unit*.032);c.stroke();
      c.strokeStyle=rim;c.lineWidth=Math.max(.6,this.unit*.009);c.stroke();
      if(!cell)continue;
      roundedQuad(c,points.map(([a,b])=>[x+(a-x)*size,y+(b-y)*size]),.14);
      c.fillStyle=PALETTE[this.state[cell.i]];c.fill();
      const mark=this.model.surface.getW(cell.i);
      if(mark<0){c.fillStyle=`rgba(65,75,94,${-mark})`;c.fill()}
      c.fillStyle=`rgba(0,0,0,${.103-.082*shade.y+.052*shade.x})`;c.fill();
      const sheen=c.createLinearGradient(x-this.unit*.16,top,x+this.unit*.16,bottom);
      sheen.addColorStop(0,'#ffffffe0');sheen.addColorStop(.1,'#ffffff25');
      sheen.addColorStop(.7,'#ffffff00');sheen.addColorStop(1,'#0c102522');
      c.fillStyle=sheen;c.fill();
      c.strokeStyle=mark>0?`rgba(151,240,255,${mark})`:rim;
      c.lineWidth=Math.max(1,this.unit*(mark>0?.038:.016));c.stroke();
    }
    c.restore();
  }
  interact(){
    const c=this.canvas,h=this.handler,points=new Map();
    let drag=null,lastTap=0;
    // A keyboard action or a replacement cube can interrupt a pointer that
    // is still down. Discard the layer preview, leaving orbit/pinch alone.
    this.cancelSwipe=()=>{
      if(!drag?.hit||!drag.can)return;
      if(drag.axis)this.draw(this.state);
      drag=null;
    };
    const local=e=>{const b=c.getBoundingClientRect();return [e.clientX-b.x,e.clientY-b.y]};
    const pinch=()=>{
      const [[x,y],[u,v]]=[...points.values()];
      return {x:(x+u)*.5,y:(y+v)*.5,d:Math.max(1,Math.hypot(x-u,y-v))};
    };
    const orbit=(x,y)=>{
      if(this.lock) return;
      const q=new Quaternion().setFromEuler(new Euler(y/this.base*.67,x/this.base*.67,0,'YXZ'));
      this.rotation.premultiply(q).normalize();this.paint();
    };
    c.addEventListener('pointerdown',e=>{
      if(e.button!==0&&e.button!==2) return;
      e.preventDefault();h.dismiss?.();cancelAnimationFrame(this.cameraAnim);
      const [x,y]=local(e); points.set(e.pointerId,[x,y]);c.setPointerCapture(e.pointerId);
      if(points.size>1){
        if(drag?.axis) h.cancel();
        drag={pinch:pinch()};return;
      }
      const hit=e.button===2||this.expanded?null:this.pick(x,y);
      drag={hit,x,y,lx:x,ly:y,can:h.canTurn(),moved:false,button:e.button};
    });
    c.addEventListener('pointermove',e=>{
      if(!drag||!points.has(e.pointerId)) return;
      const [x,y]=local(e);points.set(e.pointerId,[x,y]);
      if(drag.pinch){
        if(points.size<2) return;
        const p=pinch(),q=drag.pinch;this.scale(this.zoom*p.d/q.d);
        orbit(p.x-q.x,p.y-q.y);drag.pinch=p;return;
      }
      const dx=x-drag.x,dy=y-drag.y;
      if(!drag.moved&&Math.hypot(dx,dy)<(e.pointerType==='touch'?9:5)) return;
      drag.moved=true;
      if(drag.hit&&drag.can&&h.canTurn()){
        if(!drag.axis) drag.axis=dragAxis(drag.hit,[dx,dy],p=>this.project(p));
        if(!drag.axis) return;
        const {unit,move}=drag.axis;
        const d=clamp((dx*unit[0]+dy*unit[1])/(this.unit*1.31),-2,2);
        drag.m=d>=0?move:inverse(move);drag.value=Math.abs(d);
        this.draw(this.state,drag.m,drag.value);
      }else if(!drag.hit||!drag.can) orbit(x-drag.lx,y-drag.ly);
      drag.lx=x;drag.ly=y;
    });
    const finish=e=>{
      if(!points.delete(e.pointerId)||!drag) return;
      if(points.size) return;
      const d=drag;drag=null;
      if(d.pinch) return;
      if(e.type!=='pointerup'){if(d.axis)h.cancel();return}
      if(d.axis&&d.m){
        if(!h.canTurn()||d.value<.35){h.cancel(d.m,d.value);return}
        const twice=d.value>=1.53;
        h.commit(twice?d.m[0]+'2':d.m,{move:d.m,progress:d.value,end:twice?2:1});
      }else if(!d.moved&&d.hit&&d.can) h.tap(d.hit);
      else if(!d.moved&&!d.hit){
        if(performance.now()-lastTap<330&&lastTap&&!this.lock) this.orient();
        lastTap=performance.now();
      }
    };
    for(const name of ['pointerup','pointercancel','lostpointercapture']) c.addEventListener(name,finish);
    c.addEventListener('contextmenu',e=>e.preventDefault());
    c.addEventListener('wheel',e=>{e.preventDefault();h.dismiss?.();this.scale(this.zoom*Math.exp(-e.deltaY*.0015))},{passive:false});
  }
}
