import {launch,prepare,open,chromium,assert,click,shot,state,settled,HOME,apply} from './browser-utils.mjs';
await prepare();const browser=await launch(chromium);
try{
 const {p,close}=await open(browser,412,850,true);
 const original=await state(p);
 await click(p,'theme');await shot(p,'light');await click(p,'theme');
 await click(p,'settings');await click(p,'skin-white');await click(p,'close');await click(p,'explode');await p.waitForTimeout(550);await shot(p,'exploded');await click(p,'explode');await p.waitForTimeout(450);
 await click(p,'mode-library');await click(p,'practice');const start=await state(p);
 await p.keyboard.press('l');await settled(p);assert.equal(await state(p),start);
 for(const key of ['r','u','Shift+r','Shift+u']){await p.keyboard.press(key);await settled(p)}
 assert.equal(await state(p),HOME);
 await click(p,'mode-timer');
 assert.equal(await p.locator('#toast.up').count(),0,'a previous lesson toast should not cover the new mode');
 await click(p,'timer-start');await settled(p);
 const scrambled=await state(p);assert.notEqual(scrambled,HOME);
 const seq=(await p.locator('[data-scramble]').getAttribute('data-scramble')).split(' ');
 assert.equal(scrambled,apply(HOME,seq));
 for(const m of seq.reverse()){
   const code=m[0].toLowerCase();
   for(let j=0;j<(m.includes('2')?2:1);j++){
     await p.keyboard.press(m.length===1?'Shift+'+code:code);await settled(p);
   }
 }
 assert.equal(await state(p),HOME);
 assert.ok((await p.locator('#dock').innerText()).includes('再来'));
 await click(p,'scores');await shot(p,'scores');await click(p,'record-0');await click(p,'last');assert.equal(await state(p),HOME);
 await click(p,'exit-replay');await click(p,'timer-start');
 const challenge=await state(p);await click(p,'scores');await click(p,'record-0');
 assert.equal(await state(p),challenge,'opening a replay must not replace a live challenge');
 await click(p,'close');await click(p,'give-up');
 await click(p,'mode-free');assert.equal(await state(p),original);
 await click(p,'mode-library');await click(p,'practice-reset');
 // Send three moves in the same frame. An error should discard the rest of this burst.
 await p.evaluate(()=>{for(const key of 'rlf')document.body.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}))});
 await settled(p);assert.equal(await state(p),apply(start,['R']));
 await click(p,'mode-free');await p.keyboard.press('u');await settled(p);
 assert.equal(await state(p),apply(original,['U']),'wrong practice move leaked a queued key into free mode');
 await click(p,'scramble-options');await p.fill('#custom-shuffle','R2');await p.check('#instant');await click(p,'shuffle-submit');
 await click(p,'solve');await click(p,'pause');await click(p,'detail');await click(p,'practice');await p.keyboard.press('r');await settled(p);
 const half=await state(p);assert.equal(half,apply(HOME,["R'"]));await click(p,'take');
 assert.equal(await state(p),half,'takeover after the first quarter of R2');
 await click(p,'undo');await settled(p);assert.equal(await state(p),apply(HOME,['R2']));
 await click(p,'return');assert.equal(await state(p),half);await p.keyboard.press('r');await settled(p);assert.equal(await state(p),HOME);
 await close();console.log('themes, explosion, guided formula, wrong key bursts, half-turn takeover, full challenge and replay OK');
}finally{await browser.close()}
