import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {prepare,open,chromium,assert,click,shot,state,settled,apply,parse,HOME,dir} from './browser-utils.mjs';
import {render} from './camera-fixtures.mjs';

// Chromium's virtual webcam consumes real video frames, not precomputed
// recognition results. Never request a developer's physical camera in tests.
const side=320,size=side*side,cube=apply(HOME,parse("R U R' U' F2 L D B2"));
function yuv(pose){
  const {data}=render(cube,pose,{side,angle:2,pitch:26});
  const plane=Buffer.alloc(size*1.5);
  for(let i=0;i<size;i++){
    const r=data[i*4],g=data[i*4+1],b=data[i*4+2];
    plane[i]=Math.round(16+.257*r+.504*g+.098*b);
    const x=i%side,y=Math.floor(i/side);
    if(x%2||y%2)continue;
    const p=size+(y*side/4+x/2);
    plane[p]=Math.round(128-.148*r-.291*g+.439*b);
    plane[p+size/4]=Math.round(128+.439*r-.368*g-.071*b);
  }
  return Buffer.concat([Buffer.from('FRAME\n'),plane]);
}
await prepare();
const file=resolve(dir,'camera.y4m');
await writeFile(file,Buffer.concat([Buffer.from(`YUV4MPEG2 W${side} H${side} F12:1 Ip A1:1 C420jpeg\n`),
  ...Array(28).fill(yuv('UFR')),...Array(28).fill(yuv('DLB'))]));
const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-video-capture='+file]});
try{
  const {p,close}=await open(browser,390,844,true);
  await click(p,'physical');
  assert.ok(await p.isVisible('[data-action="camera"]'),'missing live scanner');
  const start=async()=>{
    await click(p,'camera');
    await p.waitForSelector('.cam-view:is([data-stage=live],[data-stage=idle])');
    assert.equal(await p.locator('.cam-view').getAttribute('data-stage'),'live',await p.locator('.cam-note').innerText());
    const stream=await p.locator('video').evaluateHandle(v=>v.srcObject);
    assert.equal(await stream.evaluate(s=>s.getAudioTracks().length),0);
    assert.equal(await stream.evaluate(s=>s.getVideoTracks()[0].readyState),'live');return stream;
  };
  const stopped=stream=>p.waitForFunction(s=>s.getTracks().every(t=>t.readyState==='ended'),stream,{timeout:2000});
  const first=await start();await click(p,'cam-back');await stopped(first);
  const frozen=await start();await click(p,'cam-main');await stopped(frozen);
  await p.waitForSelector('.cam-view[data-stage=adjust]');
  const handles=await p.locator('.cam-guide').evaluate(c=>{
    const r=c.getBoundingClientRect(),ctx=c.getContext('2d'),data=ctx.getImageData(0,0,c.width,c.height).data;
    const points=[];
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
      const i=(y*c.width+x)*4;
      if(data[i]!==11||data[i+1]!==110||data[i+2]!==203||data[i+3]!==255)continue;
      let b=points.find(b=>Math.hypot(b.x/b.n-x,b.y/b.n-y)<32);
      if(!b){b={x:0,y:0,n:0};points.push(b)}
      b.x+=x;b.y+=y;b.n++;
    }
    return points.filter(b=>b.n>60).map(b=>{
      const x=r.x+r.width*b.x/b.n/c.width,y=r.y+r.height*b.y/b.n/c.height;
      return {x,y,reachable:document.elementFromPoint(x,y)===c};
    });
  });
  assert.equal(handles.length,7);assert.ok(handles.every(h=>h.reachable),'photo tools must not cover the lower vertex');
  const bottom=handles.sort((a,b)=>b.y-a.y)[0],ink=()=>p.locator('.cam-guide').evaluate(c=>c.toDataURL());
  const before=await ink();await p.mouse.move(bottom.x,bottom.y);await p.mouse.down();await p.mouse.move(bottom.x,bottom.y-9,{steps:3});await p.mouse.up();
  assert.ok(before!==await ink(),'a drag on a projected corner updates the samples');
  await click(p,'cam-reset');await click(p,'cam-back');
  const hidden=await start();await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await stopped(hidden);
  await p.waitForSelector('.cam-view[data-stage=idle]');await click(p,'cam-back');
  // A native prompt may complete after the user has already gone back.
  await p.evaluate(()=>{
    const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=options=>{
      navigator.mediaDevices.getUserMedia=gum;
      return new Promise(resolve=>{window.allow=async()=>{const s=await gum(options);resolve(s);return s}});
    };
  });
  await click(p,'camera');await click(p,'cam-back');
  const late=await p.evaluateHandle(()=>window.allow());await stopped(late);
  assert.ok(await p.isVisible('.scan-dialog'));
  // Some embedded browsers grant permission but never start the preview.
  await p.evaluate(()=>{
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){
      HTMLMediaElement.prototype.play=play;window.stalledStream=this.srcObject;
      return new Promise(()=>{});
    };
  });
  await click(p,'camera');await p.waitForFunction(()=>!!window.stalledStream);
  const stalled=await p.evaluateHandle(()=>window.stalledStream);
  await p.waitForSelector('.cam-view[data-stage=idle]',{timeout:11000});await stopped(stalled);
  await click(p,'cam-back');
  const paused=await start();await p.locator('video').evaluate(v=>v.pause());
  await p.waitForSelector('.cam-view[data-stage=idle]',{timeout:11000});await stopped(paused);
  await click(p,'cam-back');
  const second=await start();await p.keyboard.press('Escape');await stopped(second);
  await click(p,'physical');const last=await start();
  await p.waitForSelector('.cam-count:has-text("3 / 6")');await shot(p,'live-half');
  await p.waitForSelector('#app[data-mode="physical"]',{timeout:42000});await stopped(last);
  await settled(p);assert.equal(await state(p),cube);await click(p,'last');assert.equal(await state(p),HOME);
  await close();console.log('chromium virtual webcam: live tracking, mute, cancel, escape, opposite corners, auto-stop, solution OK');
}finally{await browser.close()}
