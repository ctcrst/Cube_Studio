import {launch,prepare,open,chromium,webkit,assert,click,shot,checkFit,state,settled,apply,HOME} from './browser-utils.mjs';
import {trackSpeech,spoken} from './camera-fixtures.mjs';
import {installFeed,scanSix,released,showFace,waitForTarget} from './webcam.mjs';
import {firefox} from 'playwright';

const denied=p=>p.addInitScript(()=>{
  window.requests=[];
  Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(settings){
    window.requests.push(settings);throw new DOMException('denied','NotAllowedError');
  }}});
});
const removed=/填色|涂色|改色|补色|相册|选取照片|粘贴|拼法|调整中心色|定格调整|校正颜色/;
async function simple(p){
  assert.equal(await p.locator('#popup input,#popup select,#popup textarea,.face-tabs,.cam-choices,.cam-faces,.paint-grid').count(),0);
  assert.doesNotMatch(await p.locator('#popup').textContent(),removed);
  assert.equal(await p.locator('.cam-hold').count(),1);
  assert.deepEqual(await p.locator('.cam-hold strong').allTextContents(),['蓝色中心朝镜头','黄色中心朝上']);
  assert.equal(await p.locator('.cam-guide').evaluate(c=>c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]),0,'the target colour must not tint live stickers');
}
await prepare();
for(const engine of [chromium,webkit,firefox]){
  const browser=await launch(engine),id=engine.name();
  try{
    const {p,close}=await open(browser,390,844,engine!==firefox,denied);
    const original=await state(p);
    assert.equal(await p.evaluate(()=>window.requests.length),0,'never access media on page load');
    await click(p,'physical');
    assert.equal(await p.evaluate(()=>window.requests.length),1,'physical restore goes straight to the camera');
    await p.waitForSelector('.cam-view[data-stage=idle]');await simple(p);
    assert.match(await p.locator('.cam-error').innerText(),/权限/);
    assert.equal(await p.evaluate(()=>window.requests[0].audio),false);
    await click(p,'cam-retry');
    assert.equal(await p.evaluate(()=>window.requests.length),2);
    await click(p,'close');assert.equal(await state(p),original);
    await click(p,'settings');await click(p,'help');assert.doesNotMatch(await p.locator('#popup').textContent(),removed);
    assert.match(await p.locator('#popup').textContent(),/蓝色中心朝镜头，黄色中心朝上/);
    await click(p,'close');await close();
    console.log(id,'direct camera, front and top, denial, retry, cancel and help OK');
    const ctx=await open(browser,390,844,engine!==firefox,async page=>{
      await installFeed(page);await page.addInitScript(trackSpeech);
    });
    const page=ctx.p;
    const begin=async()=>{
      await click(page,'physical');await page.waitForSelector('.cam-view[data-stage=live]');await simple(page);
    };
    const solved=async s=>{
      await page.waitForSelector('#app[data-mode=physical][data-busy=false]',{timeout:42000});
      await released(page);assert.equal(await state(page),s);
      assert.equal(await page.locator('#progress').inputValue(),'0');
      await click(page,'last');await settled(page);assert.equal(await state(page),HOME);
      await click(page,'mode-free');
    };
    const right=apply(HOME,['R']),left=apply(HOME,["L'"]);
    // Acquiring a stream does not guarantee that the video can attach it.
    await page.evaluate(()=>{
      Object.defineProperty(HTMLVideoElement.prototype,'srcObject',{
        set(stream){if(stream)throw new DOMException('cannot attach','NotSupportedError')},get(){return null},
      });
    });
    await click(page,'physical');await page.waitForSelector('.cam-view[data-stage=idle]');
    assert.deepEqual(await page.evaluate(()=>window.streams.flatMap(s=>s.getTracks().map(t=>t.readyState))),['ended']);
    await click(page,'close');await page.reload();await page.waitForSelector('#app[data-ready=true]');
    if(engine===chromium){
      // A live MediaStream can have an advancing clock but only one image.
      for(const legacy of [true,false]){
        await page.evaluate(legacy=>{
          window.singleFrame=true;
          if(legacy)Object.defineProperty(HTMLVideoElement.prototype,'requestVideoFrameCallback',{value:undefined});
        },legacy);
        await showFace(page,right,'F');await begin();await page.waitForTimeout(2050);
        assert.match(await page.locator('.cam-count').innerText(),/0 \/ 6/,'a frozen image is not a stable hold');
        await page.waitForSelector('.cam-view[data-stage=idle]',{timeout:10000});await released(page);
        await click(page,'close');await page.reload();await page.waitForSelector('#app[data-ready=true]');
      }
      // A decoded frame may still be dropped. Without a presentation counter,
      // only actual changes to the image are evidence of a new frame.
      await page.evaluate(()=>{
        for(const key of ['requestVideoFrameCallback','getVideoPlaybackQuality','mozPresentedFrames']){
          Object.defineProperty(HTMLVideoElement.prototype,key,{value:undefined});
        }
        let decoded=0;
        Object.defineProperty(HTMLVideoElement.prototype,'webkitDecodedFrameCount',{get:()=>++decoded});
      });
      await showFace(page,right,'F');await begin();await page.waitForTimeout(4100);
      assert.match(await page.locator('.cam-count').innerText(),/0 \/ 6/);
      for(const angle of [2,3,4,2,3,4]){
        await showFace(page,right,'F',{angle});await page.waitForTimeout(160);
      }
      await waitForTarget(page,'R');await click(page,'close');await released(page);
      await page.reload();await page.waitForSelector('#app[data-ready=true]');
      // A slow first decode should not let a pre-positioned face skip its cue.
      await page.evaluate(()=>{
        const decode=AudioContext.prototype.decodeAudioData;
        AudioContext.prototype.decodeAudioData=async function(...args){
          await new Promise(resolve=>setTimeout(resolve,1000));
          return decode.apply(this,args);
        };
      });
      await showFace(page,right,'F');await begin();await waitForTarget(page,'R');
      await page.waitForFunction(()=>window.speechLog.includes('红镜头'));
      assert.deepEqual(await spoken(page),['蓝镜头','黄上','红镜头','黄上']);
      assert.ok(await page.evaluate(()=>window.speechTimes[2]-window.speechTimes[0]>=2.8));
      await click(page,'close');await page.reload();await page.waitForSelector('#app[data-ready=true]');
      // Wall time advances during a temporary interruption, audio time does not.
      await showFace(page,right,'F');await begin();await page.waitForFunction(()=>window.speechLog.length===2);
      await page.evaluate(()=>window.speechContext.suspend());await page.waitForTimeout(1750);
      assert.match(await page.locator('.cam-count').innerText(),/0 \/ 6/,'let the suspended instruction finish');
      await page.evaluate(()=>window.speechContext.resume());await waitForTarget(page,'R');
      await page.waitForFunction(()=>window.speechLog.length===4);
      assert.ok(await page.evaluate(()=>window.speechTimes[2]-window.speechTimes[0]>=2.8));
      await click(page,'close');await page.reload();await page.waitForSelector('#app[data-ready=true]');
    }
    await begin();await showFace(page,right,'R');await page.waitForTimeout(750);
    assert.match(await page.locator('.cam-count').innerText(),/0 \/ 6/,'wrong centre');
    assert.equal(await page.evaluate(()=>localStorage.getItem('cube-studio:direct:1:physical')),null);
    await shot(page,'cam-start-'+id);
    await scanSix(page,right);await solved(right);
    assert.deepEqual(await spoken(page),['蓝镜头','黄上','红镜头','黄上','绿镜头','黄上','橙镜头','黄上','黄镜头','绿上','白镜头','蓝上','扫描完成']);
    await click(page,'settings');await click(page,'pref-scanVoice');await click(page,'close');
    await page.reload();await page.waitForSelector('#app[data-ready=true]');
    await begin();await showFace(page,HOME,'F');await waitForTarget(page,'R');
    assert.deepEqual(await spoken(page),[],'chimes only is remembered');
    await click(page,'cam-repeat');await page.waitForFunction(()=>window.speechLog.length>0);
    assert.deepEqual(await spoken(page),['红镜头','黄上']);
    await click(page,'cam-sound');assert.ok(await page.locator('[data-action=cam-repeat]').isDisabled());
    await click(page,'close');await released(page);
    await page.reload();await page.waitForSelector('#app[data-ready=true]');
    await begin();assert.equal(await page.locator('[data-action=cam-sound]').getAttribute('aria-pressed'),'false');
    await scanSix(page,left);await solved(left);
    await begin();await scanSix(page,HOME);await page.waitForSelector('dialog[open]:has-text("六面已还原")');
    await released(page);assert.deepEqual(await spoken(page),[]);
    assert.equal(await page.evaluate(()=>localStorage.getItem('cube-studio:direct:1:draft')),null,'no image or draft kept');
    await checkFit(page);await ctx.close();
    console.log(id,'directed holds without turns, exact 54 positions, mute, replay, solved cube OK');
  }finally{await browser.close()}
}
