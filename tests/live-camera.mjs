import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {prepare,open,chromium,assert,click,shot,state,settled,apply,parse,HOME,dir} from './browser-utils.mjs';
import {render,trackSpeech,spoken} from './camera-fixtures.mjs';

// Chromium's virtual webcam consumes real video frames, not precomputed
// recognition results. Never request a developer's physical camera in tests.
const side=320,size=side*side,cube=apply(HOME,parse("L'"));
function yuv({data}){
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
// Hard cuts: the scanner must use the directed poses, not the transitions.
// Unlike a person, this file cannot wait for a cue. Hold each face for six
// seconds so a brief audio interruption won't cut away during the prompt.
const holds=[...'FRBLUD'].flatMap((f,i)=>{
  const face=render(cube,f,{side,size:.76,angle:i%2?2:-2});
  return Array(72).fill(yuv(face));
});
await writeFile(file,Buffer.concat([Buffer.from(`YUV4MPEG2 W${side} H${side} F12:1 Ip A1:1 C420jpeg\n`),...holds]));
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
  const start=async()=>{
    await click(p,'physical');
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
  assert.ok(await p.evaluate(()=>window.speechTimes[2]-window.speechTimes[0]>=2.8),'a fast capture should not interrupt the opening instruction');
  assert.equal(await p.locator('[data-action=cam-repeat]').count(),1,'offer replay while the camera stays live');
  await click(p,'cam-repeat');
  assert.deepEqual((await spoken(p)).slice(4),['红镜头','黄上'],'repeat the current hold, not the last captured one');
  assert.equal(await p.evaluate(()=>window.pips),1,'replay is not a capture');
  assert.equal(await first.evaluate(s=>s.active),true);
  await click(p,'close');await stopped(first);
  await p.waitForFunction(()=>!window.speakers.size,null,{timeout:1500});
  const hidden=await start();await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await stopped(hidden);
  await p.waitForSelector('.cam-view[data-stage=idle]');await click(p,'close');
  // A native prompt may complete after the user has already gone back.
  await p.evaluate(()=>{
    const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=options=>{
      navigator.mediaDevices.getUserMedia=gum;
      return new Promise(resolve=>{window.allow=async()=>{const s=await gum(options);resolve(s);return s}});
    };
  });
  await click(p,'physical');
  assert.ok(!await p.locator('[data-action=cam-repeat]').isVisible(),'no stale replay while waiting for permission');
  await click(p,'close');
  const late=await p.evaluateHandle(()=>window.allow());await stopped(late);
  assert.ok(!await p.isVisible('dialog[open]'));
  // Some embedded browsers grant permission but never start the preview.
  await p.evaluate(()=>{
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){
      HTMLMediaElement.prototype.play=play;window.stalledStream=this.srcObject;
      return new Promise(()=>{});
    };
  });
  await click(p,'physical');await p.waitForFunction(()=>!!window.stalledStream);
  const stalled=await p.evaluateHandle(()=>window.stalledStream);
  await p.waitForSelector('.cam-view[data-stage=idle]',{timeout:11000});await stopped(stalled);
  await click(p,'close');
  const paused=await start();await p.locator('video').evaluate(v=>v.pause());
  await p.waitForSelector('.cam-view[data-stage=idle]',{timeout:11000});await stopped(paused);
  // Mute before opening a fresh stream; earlier camera sessions may have
  // captured a face during a slow browser's initial permission handshake.
  await click(p,'cam-sound');await click(p,'close');
  const baseline=await p.evaluate(()=>window.pips);
  const silent=await spoken(p);
  const count=async()=>(await p.evaluate(()=>window.pips))-baseline;
  const second=await start();await p.keyboard.press('Escape');await stopped(second);
  const muted=await start();
  await p.waitForSelector('.cam-count:has-text("1 / 6")');
  assert.equal(await count(),0,'mute skips cues, never the scan');
  assert.deepEqual(await spoken(p),silent,'mute also suppresses voice on start and acceptance');
  await click(p,'cam-sound');
  await click(p,'close');await stopped(muted);
  const previous=(await spoken(p)).length,last=await start();
  const expected=['蓝镜头','黄上'];
  for(const [i,[next,up]] of ['红黄','绿黄','橙黄','黄绿','白蓝'].entries()){
    await p.waitForSelector(`.cam-count:has-text("${i+1} / 6")`);
    await p.waitForTimeout(270);
    assert.match(await p.locator('.cam-note').innerText(),/已扫好.*换面/);
    assert.deepEqual(await p.locator('.cam-hold strong').allTextContents(),[next+'色中心朝镜头',up+'色中心朝上']);
    assert.equal(await p.locator('.cam-steps .done').count(),i+1);
    assert.equal(await p.locator('.cam-view.captured').count(),1);
    expected.push(next+'镜头',up+'上');
    assert.deepEqual((await spoken(p)).slice(previous),expected,'both directions match the colour cards');
    assert.equal(await count(),i+1,'one chime per change');
    if(i===2)await shot(p,'live-half');
  }
  await p.waitForSelector('#app[data-mode="physical"]',{timeout:42000});await stopped(last);
  assert.equal(await count(),7,'double cue once on completion');
  assert.deepEqual((await spoken(p)).slice(previous),[...expected,'扫描完成']);
  await settled(p);assert.equal(await state(p),cube);await click(p,'last');assert.equal(await state(p),HOME);
  await close();console.log('chromium virtual webcam: one tap, six spoken orientations, hard cuts, replay, chimes, mute, no mic, cancel, escape, auto-stop, solution OK');
}finally{await browser.close()}
