import test from 'node:test';
import {launch,prepare,open,chromium,assert,click,state,settled,apply,HOME} from './browser-utils.mjs';
import {trackSpeech,spoken} from './camera-fixtures.mjs';
import {installFeed,released,showFace,scanSix,waitForTarget} from './webcam.mjs';
import {rotateGrid} from '../src/scan.js';

await prepare();
const browser=await launch(chromium),right=apply(HOME,['R']);
test.after(()=>browser.close());
async function camera(t,{muted=false,face='F'}={}){
  const {p,close}=await open(browser,390,844,true,async page=>{
    await installFeed(page);await page.addInitScript(trackSpeech);
    if(muted)await page.addInitScript(()=>localStorage.setItem('cube-studio:direct:1:scanSound','false'));
  });
  t.after(close);
  // scanSix supplies its own first image. Don't let a pre-positioned face
  // get accepted while the test driver is still waiting to see step zero.
  if(face)await showFace(p,right,face);
  return p;
}
async function begin(p){
  await click(p,'physical');await p.waitForSelector('.cam-view[data-stage=live]');
}
async function exit(p){await click(p,'close');await released(p)}

async function delayedFeed(t,decodeDelay=0,muted=false){
  const p=await camera(t,{muted});
  await p.evaluate(decodeDelay=>{
    const decode=AudioContext.prototype.decodeAudioData;
    window.decodes=0;
    AudioContext.prototype.decodeAudioData=async function(...args){
      window.decodes++;
      if(decodeDelay)await new Promise(resolve=>setTimeout(resolve,decodeDelay));
      return decode.apply(this,args);
    };
    const proto=HTMLVideoElement.prototype,request=proto.requestVideoFrameCallback;
    proto.requestVideoFrameCallback=function(cb){
      proto.requestVideoFrameCallback=request;
      window.sendFrames=()=>request.call(this,cb);
    };
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
      if(source instanceof HTMLVideoElement&&window.firstFrame==null){
        window.firstFrame=performance.now();
        window.onFirstFrame?.();
      }
      return draw.call(this,source,...args);
    };
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.buffer?.duration>1)window.firstVoice??=performance.now()+1000*(args[0]-this.context.currentTime);
      return start.apply(this,args);
    };
  },decodeDelay);
  return p;
}

// Schedule the taps and snapshot in the page, on the same clock as the
// opening cue. A slow driver round trip can otherwise outlast the first second.
async function checkOpening(p,control){
  await p.evaluate(control=>{
    window.onFirstFrame=()=>{
      if(control)setTimeout(()=>{
        const button=document.querySelector(control==='replay'?'[data-action=cam-repeat]':'[data-action=cam-sound]');
        if(control==='unmute')button.click();
        button.click();
      },120);
      setTimeout(()=>{
        window.openingSample={elapsed:performance.now()-window.firstFrame,spoken:[...window.speechLog],
          step:document.querySelector('.cam-count').textContent};
      },650);
    };
    window.sendFrames();
  },control);
  await p.waitForFunction(()=>window.openingSample);
  const sample=await p.evaluate(()=>window.openingSample);
  assert.ok(sample.elapsed>=640&&sample.elapsed<1000,`opening sample at ${sample.elapsed} ms`);
  assert.deepEqual(sample.spoken,[],'still waiting for the opening second');
  assert.match(sample.step,/0 \/ 6/);
}

test('opening voice waits one second from the first sampled video frame, not permission or play',async t=>{
  const p=await delayedFeed(t);
  await begin(p);await p.waitForTimeout(1150);
  assert.deepEqual(await spoken(p),[],'opening the device is not a video frame');
  await checkOpening(p);
  await p.waitForFunction(()=>window.firstVoice>0);
  const delay=await p.evaluate(()=>window.firstVoice-window.firstFrame);
  assert.ok(delay>=995&&delay<1550,`first voice scheduled after ${delay} ms`);
  await p.waitForFunction(()=>window.speechLog.length===4);
  assert.deepEqual(await spoken(p),['蓝镜头','黄上','红镜头','黄上']);
  assert.ok(await p.evaluate(()=>window.speechTimes[2]-window.speechTimes[0]>=2.8));
  console.log('first sampled frame to scheduled audio onset (ms):',Math.round(delay));
  await exit(p);
});

for(const ms of [1000,2250])test(`warm the recording during the opening second (${ms} ms decode)`,async t=>{
  const p=await delayedFeed(t,ms);
  await begin(p);await p.evaluate(()=>window.sendFrames());
  await p.waitForFunction(()=>window.firstVoice>0,null,{timeout:3600});
  const delay=await p.evaluate(()=>window.firstVoice-window.firstFrame);
  assert.ok(delay>=995&&delay<ms+550,`slow decode: first voice after ${delay} ms`);
  assert.equal(await p.evaluate(()=>window.decodes),1);
  assert.deepEqual(await spoken(p),['蓝镜头','黄上']);await exit(p);
});

for(const control of ['unmute','replay'])test(`early ${control} cannot bypass or duplicate the first spoken hold`,async t=>{
  const p=await delayedFeed(t,1000,control==='unmute');
  if(control==='replay'){
    await click(p,'settings');await click(p,'pref-scanVoice');await click(p,'close');
  }
  await begin(p);
  assert.equal(await p.evaluate(()=>window.decodes),0,'silent and tones-only starts need no voice data');
  await click(p,control==='replay'?'cam-repeat':'cam-sound');await p.waitForTimeout(350);
  assert.deepEqual(await spoken(p),[],'no speech before frames');
  await checkOpening(p,control);
  await p.waitForFunction(()=>window.firstVoice>0);
  const delay=await p.evaluate(()=>window.firstVoice-window.firstFrame);
  assert.ok(delay>=995&&delay<1550,`${control}: first voice after ${delay} ms`);
  assert.equal(await p.evaluate(()=>window.decodes),1);
  await p.waitForTimeout(300);
  assert.deepEqual(await spoken(p),['蓝镜头','黄上']);await exit(p);
});

test('an audio interruption just as decoding finishes must not drop the first hold',async t=>{
  const p=await delayedFeed(t);
  await p.evaluate(()=>{
    const decode=AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData=async function(...args){
      const buffer=await decode.apply(this,args);
      await new Promise(resolve=>{window.finishDecode=resolve});
      await this.suspend();
      const resume=this.resume.bind(this);
      // The output device only becomes available again after the system resumes it.
      this.resume=()=>Promise.resolve();
      setTimeout(()=>{delete this.resume;resume()},110);
      return buffer;
    };
  });
  await begin(p);await p.evaluate(()=>window.sendFrames());
  await p.waitForFunction(()=>window.finishDecode&&performance.now()-window.firstFrame>1200);
  await p.evaluate(()=>window.finishDecode());await waitForTarget(p,'R');
  await p.waitForFunction(()=>window.speechLog.includes('红镜头'));
  assert.deepEqual(await spoken(p),['蓝镜头','黄上','红镜头','黄上']);
  assert.ok(await p.evaluate(()=>window.speechTimes[2]-window.speechTimes[0]>=2.8));
  await exit(p);
});

test('exit, page hide, mute and explicit replay supersede the initial delayed voice',async t=>{
  const p=await camera(t,{face:'D'});
  await begin(p);await p.waitForTimeout(250);await exit(p);
  await begin(p);await p.waitForTimeout(250);await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  await released(p);await click(p,'cam-retry');await p.waitForSelector('.cam-view[data-stage=live]');
  await p.waitForTimeout(250);await click(p,'cam-sound');await p.waitForTimeout(1200);
  assert.deepEqual(await spoken(p),[]);
  await click(p,'cam-sound');await p.waitForFunction(()=>window.speechLog.length===2);await exit(p);
  await begin(p);await p.waitForTimeout(250);await click(p,'cam-repeat');await p.waitForTimeout(1200);
  assert.deepEqual(await spoken(p),['蓝镜头','黄上','蓝镜头','黄上']);await exit(p);
});

for(const canvas of ['sampling','guide'])test(`a missing ${canvas} canvas allows retry without starting the camera`,async t=>{
  const p=await camera(t);
  await p.evaluate(canvas=>{
    const proto=HTMLCanvasElement.prototype,get=proto.getContext;
    proto.getContext=function(kind,options){
      if(kind==='2d'&&(canvas==='sampling'?options?.willReadFrequently:this.matches('.cam-guide')))return null;
      return get.apply(this,arguments);
    };
    window.restoreCanvas=()=>{proto.getContext=get};
  },canvas);
  await click(p,'physical');
  await p.waitForSelector('.cam-view[data-stage=idle]',{timeout:1400});
  assert.match(await p.locator('.cam-error').innerText(),/预览|取景/);
  assert.equal(await p.evaluate(()=>window.streams.length),0);
  await p.evaluate(()=>window.restoreCanvas());await click(p,'cam-retry');
  await p.waitForSelector('.cam-view[data-stage=live]');await click(p,'cam-sound');
  await waitForTarget(p,'R');await exit(p);
});

for(const resets of [1,2])test(`presentation counter reset ×${resets} requires progress but not the old high-water mark`,async t=>{
  const p=await camera(t);
  await p.evaluate(()=>{
    const proto=HTMLVideoElement.prototype;
    for(const key of ['requestVideoFrameCallback','mozPresentedFrames'])Object.defineProperty(proto,key,{value:undefined});
    let n=0;
    proto.getVideoPlaybackQuality=()=>({totalVideoFrames:window.resetCount?++n:window.peak??1000,droppedVideoFrames:0});
  });
  await begin(p);await click(p,'cam-sound');await p.waitForTimeout(700);
  if(resets===2)for(const count of [900,901]){
    await p.evaluate(n=>window.peak=n,count);await p.waitForTimeout(270);
  }
  assert.match(await p.locator('.cam-count').innerText(),/0 \/ 6/);
  await p.evaluate(()=>window.resetCount=true);
  await p.waitForSelector('.cam-count:has-text("1 / 6")',{timeout:2400});
  await exit(p);
});

for(const loss of ['zero','throw','oscillation'])test(`a changing stream survives a lost presentation counter (${loss})`,async t=>{
  const p=await camera(t);
  await p.evaluate(loss=>{
    const proto=HTMLVideoElement.prototype;
    for(const key of ['requestVideoFrameCallback','mozPresentedFrames'])Object.defineProperty(proto,key,{value:undefined});
    let calls=0;
    proto.getVideoPlaybackQuality=()=>{
      if(++calls<=3)return {totalVideoFrames:calls,droppedVideoFrames:0};
      if(loss==='throw')throw Error('unavailable');
      if(loss==='oscillation')return {totalVideoFrames:1+Math.floor(calls/2)%2,droppedVideoFrames:0};
      return {totalVideoFrames:0,droppedVideoFrames:0};
    };
  },loss);
  await begin(p);await click(p,'cam-sound');await p.waitForTimeout(loss==='oscillation'?1750:900);
  assert.match(await p.locator('.cam-count').innerText(),/0 \/ 6/,'one frozen image is not a hold');
  for(const angle of [1,3,5,7,1,3,5,7]){
    await showFace(p,right,'F',{angle});await p.waitForTimeout(145);
  }
  assert.match(await p.locator('.cam-count').innerText(),/1 \/ 6/);
  await exit(p);
});

test('an ambiguous top hold asks for another directed still, without a turn video',async t=>{
  const p=await camera(t,{muted:true,face:null});
  await begin(p);
  await scanSix(p,rotateGrid(right,'U'));
  await waitForTarget(p,'U');
  assert.match(await p.locator('.cam-count').innerText(),/补扫/);
  assert.notEqual(await p.locator('#app').getAttribute('data-mode'),'physical');
  assert.equal(await p.evaluate(()=>window.streams[0].active),true);
  await click(p,'cam-sound');await p.waitForFunction(()=>window.speechLog.length===2);
  assert.deepEqual(await spoken(p),['黄镜头','绿上']);
  await showFace(p,right,'U');
  await p.waitForSelector('#app[data-mode=physical][data-busy=false]',{timeout:42000});await released(p);
  assert.equal(await state(p),right);await click(p,'last');await settled(p);assert.equal(await state(p),HOME);
});

test('a muted last-face conflict waits for a fresh view instead of signalling success',async t=>{
  const p=await camera(t,{muted:true,face:null});
  await begin(p);
  await scanSix(p,rotateGrid(right,'D'));
  await p.waitForSelector('.cam-count:has-text("补扫")');
  await p.waitForTimeout(1800);
  assert.deepEqual(await p.locator('.cam-hold strong').allTextContents(),['白色中心朝镜头','蓝色中心朝上']);
  assert.match(await p.locator('.cam-note').innerText(),/移开.*对准/);
  assert.equal(await p.locator('.cam-view.captured').count(),0);
  assert.doesNotMatch(await p.locator('.cam-rule').innerText(),/绿框|短音/);
  await showFace(p,right,'D');
  await p.waitForSelector('#app[data-mode=physical][data-busy=false]',{timeout:42000});await released(p);
  assert.equal(await state(p),right);assert.deepEqual(await spoken(p),[]);
});
