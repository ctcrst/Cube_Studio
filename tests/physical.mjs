import {launch,open,click,state,settled,prepare,assert,shot,checkFit,chromium,webkit,HOME,apply,parse} from './browser-utils.mjs';
import {COLORS,center,offset} from '../src/core.js';
import {rotateGrid} from '../src/scan.js';
await prepare();
for(const engine of [chromium,webkit]){
 const browser=await launch(engine);
 try{
  const {p,close}=await open(browser,390,844,true);
  const original=await state(p);
  const tape=parse("R' U2 F R U' R' U2 D' F2 R B L2 U B'");
  const s=apply(HOME,tape),mistake=rotateGrid(s,'B',1);
  await click(p,'physical');await shot(p,'physical-start-'+engine.name());
  await click(p,'validate');assert.ok((await p.locator('#scan-error').innerText()).includes('未填'));
  for(const f of 'FRBLUD'){
    await click(p,'face-'+f);
    for(let j=0;j<9;j++){
      if(j===4)continue;
      const i=offset(f)+j;
      await click(p,'paint-'+mistake[i]);
      await click(p,'cell-'+i);
    }
    if(f==='R'){
      await p.reload();await p.waitForSelector('#app[data-ready="true"]');await click(p,'physical');
    }
  }
  await click(p,'validate');await p.waitForSelector('[data-action="repair-0"]');
  assert.doesNotMatch(await p.locator('#scan-error').innerText(),/不能|不可能|角块|棱块/,'a workable orientation is not an impossible piece');
  assert.equal(await p.locator('.face-tab.error,.paint-cell.error,.net-face.wrong').count(),0);
  assert.equal(await p.locator('#scan-error').getAttribute('role'),'status');
  assert.equal(await p.locator('.face-tab.active').getAttribute('data-action'),'face-B','show the face to be aligned, not the first corner that failed');
  await shot(p,'fix-'+engine.name());await click(p,'repair-0');
  await click(p,'validate');await shot(p,'check-'+engine.name());
  await click(p,'start-physical');await settled(p);await checkFit(p);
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
  assert.equal(await state(p),after,'preview must not mark the move complete');
  await click(p,'check-before');assert.equal(await readNet(),after);
  await click(p,'check-after');await p.locator('dialog [data-action=next]').tap();await settled(p);
  assert.equal(await state(p),expected);await click(p,'prev');await settled(p);
  await p.reload();await p.waitForSelector('#app[data-ready="true"]');await click(p,'physical');await click(p,'resume');await settled(p);
  assert.equal(await state(p),after);
  await click(p,'last');assert.equal(await state(p),HOME);
  await click(p,'mode-free');assert.equal(await state(p),original);
  await close();console.log(engine.name(),'48 cells, interrupted draft, wrong orientation, review, physical tutorial, restore, finish OK');
 }finally{await browser.close()}
}
