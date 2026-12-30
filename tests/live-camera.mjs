import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {prepare,open,chromium,assert,click,shot,state,settled,apply,parse,HOME,dir} from './browser-utils.mjs';
import {render,trackSpeech,spoken} from './camera-fixtures.mjs';

// Chromium's virtual webcam consumes real video frames, not precomputed
// recognition results. Never request a developer's physical camera in tests.
const side=320,size=side*side,cube=apply(HOME,parse('R F B L2 U R L D R2 B L'));
function yuv(pose){
  const {data}=render(cube,pose,{side,angle:2});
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
  ...[...'FRBLUD'].flatMap(f=>Array(24).fill(yuv(f)))]));
const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-video-capture='+file]});
try{
  const {p,close}=await open(browser,390,844,true,async page=>{
    await page.addInitScript(trackSpeech);
    await page.addInitScript(()=>{
      window.pips=0;
      const start=OscillatorNode.prototype.start;
      OscillatorNode.prototype.start=function(...args){window.pips++;return start.apply(this,args)};
    });
  });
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
  const first=await start();
  await p.waitForSelector('.cam-count:has-text("1 / 6")');
  assert.deepEqual(await spoken(p),['蓝镜头','黄上','红镜头','黄上'],'speak the initial hold, then the next hold');
  assert.equal(await p.locator('[data-action=cam-repeat]').count(),1,'offer replay while the camera stays live');
  await click(p,'cam-repeat');
  assert.deepEqual((await spoken(p)).slice(4),['红镜头','黄上'],'repeat the current hold, not the last captured one');
  assert.equal(await p.evaluate(()=>window.pips),1,'replay is not a capture');
  assert.equal(await first.evaluate(s=>s.active),true);
  await click(p,'cam-voice');
  await p.waitForFunction(()=>!window.speakers.size,null,{timeout:1000});
  await p.waitForSelector('.cam-count:has-text("2 / 6")');
  assert.equal((await spoken(p)).length,6,'no automatic speech in chime mode');
  assert.equal(await p.evaluate(()=>window.pips),2,'still hear short cues');
  await click(p,'cam-voice');assert.deepEqual((await spoken(p)).slice(6),['绿镜头','黄上']);
  await click(p,'cam-back');await stopped(first);
  await p.waitForFunction(()=>!window.speakers.size,null,{timeout:1000});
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
  assert.equal(handles.length,4);assert.ok(handles.every(h=>h.reachable),'photo tools must not cover the four handles');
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
  await click(p,'camera');
  assert.ok(!await p.locator('[data-action=cam-repeat]').isVisible(),'no stale replay while waiting for permission');
  await click(p,'cam-back');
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
  // Mute before opening a fresh stream; earlier camera sessions may have
  // captured a face during a slow browser's initial permission handshake.
  await click(p,'cam-sound');await click(p,'cam-back');
  const baseline=await p.evaluate(()=>window.pips);
  const silent=await spoken(p);
  const count=async()=>(await p.evaluate(()=>window.pips))-baseline;
  const second=await start();await p.keyboard.press('Escape');await stopped(second);
  await click(p,'physical');const muted=await start();
  await p.waitForSelector('.cam-count:has-text("1 / 6")');
  assert.equal(await count(),0,'mute skips cues, never the scan');
  assert.deepEqual(await spoken(p),silent,'mute also suppresses voice on start and acceptance');
  await click(p,'cam-sound');
  await click(p,'cam-back');await stopped(muted);
  const previous=(await spoken(p)).length,last=await start();
  const expected=['蓝镜头','黄上'];
  for(const [i,next] of ['红','绿','橙','黄','白'].entries()){
    await p.waitForSelector(`.cam-count:has-text("${i+1} / 6")`);
    // Several subsequent video frames still show the last captured face.
    await p.waitForTimeout(370);
    assert.match(await p.locator('.cam-note').innerText(),new RegExp('已扫好.*'+next+'色'));
    assert.match(await p.locator('.cam-flag').innerText(),/请换面.*整颗/);
    const directions=await p.locator('.cam-axis').allTextContents();
    assert.deepEqual(directions.map(x=>x.trim()),[next+'色中心朝向镜头',['黄','黄','黄','绿','蓝'][i]+'色中心朝上']);
    expected.push(next+'镜头','黄黄黄绿蓝'[i]+'上');
    assert.deepEqual((await spoken(p)).slice(previous),expected,'both spoken colors track the cards exactly once');
    assert.equal(await count(),i+1,'exactly one cue per recognized face');
    if(i===2)await shot(p,'live-half');
  }
  await p.waitForSelector('#app[data-mode="physical"]',{timeout:42000});await stopped(last);
  assert.equal(await count(),7,'double cue once on completion');
  assert.deepEqual((await spoken(p)).slice(previous),[...expected,'扫描完成']);
  await settled(p);assert.equal(await state(p),cube);await click(p,'last');assert.equal(await state(p),HOME);
  await close();console.log('chromium virtual webcam: six spoken orientations, replay, chimes, mute, no mic, cancel, escape, auto-stop, solution OK');
}finally{await browser.close()}
