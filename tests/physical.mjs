import {launch,open,click,state,settled,prepare,assert,shot,checkFit,chromium,webkit,HOME,apply,parse} from './browser-utils.mjs';
import {COLORS,center} from '../src/core.js';
import {installFeed,scanSix,released} from './webcam.mjs';
await prepare();
for(const engine of [chromium,webkit]){
 const browser=await launch(engine);
 try{
  const {p,close}=await open(browser,390,844,true,installFeed);
  const original=await state(p);
  const tape=parse("R' U2 F R U' R' U2 D' F2 R B L2 U B'");
  const s=apply(HOME,tape);
  await click(p,'settings');await click(p,'pref-scanLesson');await click(p,'close');
  await click(p,'physical');await shot(p,'physical-start-'+engine.name());
  await scanSix(p,s);await released(p);
  await p.waitForSelector('#app[data-mode=physical]');await settled(p);await checkFit(p);
  assert.equal(await p.locator('#progress').inputValue(),'0','wait for the user before the first turn');
  assert.equal(await state(p),s);await shot(p,'physical-step-'+engine.name());
  const first=(await p.locator('.tokens .active').innerText()).replace('′',"'");
  assert.ok((await p.locator('#helper').innerText()).includes(COLORS[center(s,first[0])]),'name the physical center in plain words');
  assert.ok((await p.locator('.hand-cue').innerText()).includes('向左'));
  await click(p,'next');await settled(p);const after=await state(p);
  assert.equal(after,apply(s,[first]));await click(p,'prev');await settled(p);assert.equal(await state(p),s);
  await click(p,'next');await settled(p);assert.equal(await state(p),after);
  await click(p,'verify');await shot(p,'verify-'+engine.name());
  const second=(await p.locator('.tokens .active').innerText()).replace('′',"'");
  const readNet=async()=>p.locator('#popup .net-large .net').evaluate(el=>Array.from('URFDLB',f=>[...el.querySelectorAll('.net-'+f+' .tile')].map(t=>t.classList[1]).join('')).join(''));
  assert.equal(await readNet(),after);
  await click(p,'check-after');await shot(p,'verify-after-'+engine.name());
  const expected=apply(after,[second]);assert.equal(await readNet(),expected);
  const changed=p.locator('#popup .net-large .tile.changed');
  assert.equal(await changed.count(),[...after].filter((color,i)=>color!==expected[i]).length);
  assert.equal(await state(p),after,'preview must not mark the move complete');
  await click(p,'check-before');assert.equal(await readNet(),after);
  assert.equal(await changed.count(),0);
  await click(p,'check-after');await p.locator('dialog [data-action=next]').tap();await settled(p);
  assert.equal(await state(p),expected);await click(p,'prev');await settled(p);
  await p.reload();await p.waitForSelector('#app[data-ready="true"]');await click(p,'physical');await click(p,'resume');await settled(p);
  assert.equal(await state(p),after);await released(p);
  await click(p,'rescan');await p.waitForSelector('.cam-view[data-stage=live]');
  await click(p,'close');await released(p);assert.equal(await state(p),after);
  await click(p,'last');assert.equal(await state(p),HOME);
  await click(p,'mode-free');assert.equal(await state(p),original);
  await close();console.log(engine.name(),'six directed holds, physical tutorial, restore, finish OK');
 }finally{await browser.close()}
}
