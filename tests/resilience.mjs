import {launch,prepare,open,chromium,webkit,assert,click,shot,settled,state,apply,HOME,url} from './browser-utils.mjs';
import {sampleFor,teach} from '../src/lessons.js';

await prepare();
for(const engine of [chromium,webkit]){
  const browser=await launch(engine);
  try{
    const preview=await browser.newPage({viewport:{width:360,height:600},offline:true,javaScriptEnabled:false});
    await preview.goto(url);
    const notice=await preview.locator('noscript').boundingBox();
    assert.ok(notice&&notice.y>=0&&notice.y+notice.height<=600,'file preview without JavaScript must explain how to open the page');
    await shot(preview,'preview-'+engine.name());await preview.close();
    const {p,close}=await open(browser,390,820,true,async p=>{
      await p.emulateMedia({reducedMotion:'reduce'});
      await p.addInitScript(()=>{
        const get=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:get.call(this,type,...args)};
        Object.defineProperty(window,'localStorage',{get(){throw new DOMException('No storage','SecurityError')}});
        window.Worker=class{constructor(){throw new DOMException('No workers','SecurityError')}};
      });
    });
    assert.equal(await p.evaluate(()=>navigator.onLine),false);
    const original=await state(p);
    await p.keyboard.press('l');await settled(p);assert.equal(await state(p),apply(original,['L']));
    await click(p,'undo');await settled(p);assert.equal(await state(p),original);
    await click(p,'solve-options');await click(p,'quick');await p.waitForSelector('[data-action=pause]');
    assert.equal(await p.locator('h1').innerText(),'还原演示');
    await click(p,'pause');await click(p,'last');assert.equal(await state(p),HOME);
    await click(p,'mode-library');await click(p,'play');await click(p,'mode-library');
    await p.waitForSelector('dialog[open]');
    assert.equal(await p.locator('#app').getAttribute('data-busy'),'false','opening the formula chooser must pause playback');
    await click(p,'close');
    await click(p,'physical');await click(p,'centers');
    await p.selectOption('[data-center=U]','D');await p.selectOption('[data-center=F]','B');await click(p,'scan-back');
    await click(p,'scan-more');
    assert.match(await p.locator('dialog p').first().innerText(),/白心朝上、绿心朝你/);
    await p.fill('#face-code',sampleFor(0));await click(p,'scan-load');await click(p,'validate');await click(p,'physical-fast');
    await settled(p);assert.equal(await state(p),sampleFor(0));
    assert.equal(await p.locator('.tokens button').count(),teach(sampleFor(0)).flatMap(b=>b.moves).length);
    await click(p,'speed');await click(p,'rate-4');
    await click(p,'detail');await click(p,'block-loop');
    await p.waitForFunction(s=>document.querySelector('#cube').dataset.state!==s,sampleFor(0));
    await p.waitForFunction(s=>document.querySelector('#cube').dataset.state===s,sampleFor(0));
    await click(p,'pause');await click(p,'loop');await click(p,'first');
    await shot(p,'no-gl-'+engine.name());
    await click(p,'play');await p.waitForFunction(()=>document.querySelector('#app').dataset.busy==='false',null,{timeout:60000});
    assert.equal(await state(p),HOME);
    await close();
    console.log(engine.name(),'offline reduced motion, storage + WebGL + Worker denied, menu pause, custom hold, block loop and full seven-stage playback OK');
  }finally{await browser.close()}
}
