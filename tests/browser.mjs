import {launch,prepare,open,chromium,webkit,assert,click,shot,checkFit,state,settled,apply,parse,HOME} from './browser-utils.mjs';
await prepare();
for(const engine of [chromium,webkit]){
 const browser=await launch(engine);
 try{
  const {p,close}=await open(browser,1440,900);
  await checkFit(p);await shot(p,'home-'+engine.name());
  const s=await state(p);
  await p.keyboard.press('r');await settled(p);
  assert.equal(await state(p),apply(s,['R']));
  await click(p,'undo');await settled(p);assert.equal(await state(p),s);
  await click(p,'redo');await settled(p);assert.equal(await state(p),apply(s,['R']));
  await click(p,'scramble');await settled(p);assert.notEqual(await state(p),s);
  const shuffled=await state(p);
  await click(p,'solve');await p.waitForSelector('[data-action="pause"]');
  const pause=await p.locator('[data-action="pause"]').elementHandle();
  await p.waitForFunction(s=>document.querySelector('#cube').dataset.state!==s,shuffled);
  assert.ok(await pause.evaluate(el=>el.isConnected),'playback buttons must stay attached between turns');
  await click(p,'pause');await click(p,'first');assert.equal(await state(p),shuffled);
  await click(p,'next');await settled(p);assert.notEqual(await state(p),shuffled);
  await click(p,'prev');await settled(p);assert.equal(await state(p),shuffled);
  await click(p,'last');assert.equal(await state(p),HOME);
  await click(p,'mode-learn');await shot(p,'learn-'+engine.name());
  await click(p,'mode-library');await shot(p,'formula-'+engine.name());
  await click(p,'blind');assert.equal(await p.locator('#panel .formula-list .mono:visible').count(),0,'the sidebar must not reveal a hidden formula');
  await click(p,'watch');
  await click(p,'mode-free');
  for(const [w,h] of [[360,760],[390,844],[430,932],[720,840],[884,800],[932,430],[1280,720]]){
    await p.setViewportSize({width:w,height:h});await p.waitForTimeout(140);
    await checkFit(p);await shot(p,`fit-${engine.name()}-${w}`);
  }
  await close(); console.log(engine.name(), 'offline startup, turns, undo/redo, solve, step back, jump and responsive fit OK');
 }finally{await browser.close()}
}
