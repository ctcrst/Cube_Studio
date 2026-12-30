import {launch,prepare,open,chromium,webkit,assert,click,shot,checkFit,state,settled,apply,parse,HOME} from './browser-utils.mjs';
import {COLORS,turn,isSolved,center} from '../src/core.js';
import {sampleFor} from '../src/lessons.js';

await prepare();
const getMoves=async p=>(await p.locator('.tokens button').allTextContents()).map(t=>t.replace('′',"'"));
const ready=async p=>p.waitForSelector('#app[data-ready="true"]');
const setRate=async(p,v)=>{await click(p,'speed');await click(p,'rate-'+v)};
const toEnd=async p=>{await click(p,'last');await settled(p)};
for(const engine of [chromium,webkit]){
  const b=await launch(engine);
  const id=engine.name();
  try{
    const {p,close}=await open(b,390,844,true);
    const base=await state(p);
    await click(p,'scramble-options');await click(p,'save');
    await click(p,'scramble-options');await click(p,'solved');assert.equal(await state(p),HOME);
    await click(p,'scramble-options');await click(p,'load');assert.equal(await state(p),base);
    const scramble="B2 L' U B D2 R F' U' D F2 L2 U2 B' R2 F' D";
    await click(p,'scramble-options');
    await p.fill('#custom-shuffle','R3');await click(p,'shuffle-submit');assert.ok(await p.locator('#shuffle-warn').innerText());
    await p.fill('#custom-shuffle',scramble);await p.check('#instant');await click(p,'shuffle-submit');await settled(p);
    const start=apply(HOME,parse(scramble));assert.equal(await state(p),start);
    await p.reload();await ready(p);assert.equal(await state(p),start);
    await click(p,'solve-options');const t=Date.now();await click(p,'quick');
    await p.waitForSelector('.tokens',{timeout:42000});
    assert.equal(await p.locator('h1').textContent(),'快速还原','quick worker should run offline instead of falling back');
    const moves=await getMoves(p);assert.equal(apply(start,moves),HOME);
    console.log(id,'offline worker',Date.now()-t,'ms,',moves.length,'moves');
    await click(p,'pause');await click(p,'first');await setRate(p,.1);
    await click(p,'play');await p.waitForTimeout(120);await click(p,'pause');
    assert.equal(await state(p),start);
    await setRate(p,4);await click(p,'play');await settled(p);assert.equal(await state(p),HOME);
    await click(p,'reverse');await p.waitForSelector('.move-prompt:has-text("退回")');await settled(p);assert.equal(await state(p),start);
    await p.locator('#progress').evaluate(el=>{el.value='4';for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}))});
    assert.equal(await state(p),apply(start,moves.slice(0,4)));
    await click(p,'take');const taken=await state(p);
    await p.keyboard.press('u');await settled(p);assert.equal(await state(p),turn(taken,'U'));
    await click(p,'return');assert.equal(await state(p),taken);
    await click(p,'mode-library');await click(p,'list');await click(p,'custom-formula');
    await p.fill('#alg','<bad>');await click(p,'formula-go');assert.ok(await p.locator('#alg-warn').innerText());
    await p.fill('#alg','R2 U′');await click(p,'formula-go');await click(p,'practice');await click(p,'blind');
    await p.keyboard.press('Shift+r');await settled(p);assert.ok(!(await p.locator('#helper').innerText()).includes('90'));
    await p.keyboard.press('Shift+r');await settled(p);await p.keyboard.press('Shift+u');await settled(p);assert.equal(await state(p),HOME);
    await click(p,'watch');await click(p,'first');await click(p,'play');await settled(p);assert.equal(await state(p),HOME);
    await click(p,'mode-learn');
    for(let i=0;i<7;i++){
      assert.equal(await state(p),sampleFor(i));
      if([0,2,4,6].includes(i))await shot(p,`lesson-${i}-${id}`);
      await checkFit(p);await toEnd(p);
      if(i<6){const done=await state(p);await click(p,'lesson-'+(i+1));assert.equal(await state(p),done)}
    }
    assert.equal(await state(p),HOME);
    const altered=apply(start,parse('S M',true));
    await click(p,'physical');await click(p,'scan-more');
    await p.fill('#face-code','红蓝');await click(p,'scan-load');assert.ok(await p.locator('#code-warning').innerText());
    await p.fill('#face-code',[...altered].map(k=>COLORS[k]).join(''));await click(p,'scan-load');await click(p,'validate');await click(p,'physical-fast');
    await p.waitForSelector('.real',{timeout:42000});assert.equal(await state(p),altered);
    const short=await getMoves(p);assert.ok(isSolved(apply(altered,short))&&short.length<=30);
    for(const [width,height] of [[344,760],[360,650],[393,852],[430,932],[720,816],[883,768],[844,390],[1366,768]]){
      await p.setViewportSize({width,height});await p.waitForTimeout(120);await checkFit(p);await shot(p,`real-${id}-${width}`);
      assert.equal(await state(p),altered);
    }
    await p.setViewportSize({width:393,height:852});
    for(const [i,m] of short.entries()){
      const curr=apply(altered,short.slice(0,i));
      assert.equal(await state(p),curr);
      assert.ok((await p.locator('#helper').innerText()).includes(COLORS[center(curr,m[0])]));
      await p.locator('.real-next').tap();await settled(p);
    }
    assert.ok(isSolved(await state(p)));await shot(p,`real-done-${id}`);
    await close();
    console.log(id,'save, worker solve, transport, reverse, scrub, takeover, practice, lessons, non-standard physical centers and each step OK');
  }finally{await b.close()}
}
