import test from 'node:test';
import {launch,prepare,open,chromium,assert,click,state,settled,HOME,apply} from './browser-utils.mjs';

await prepare();
const browser=await launch(chromium);
test.after(()=>browser.close());
async function screen(t){
  const {p,close}=await open(browser,390,844,true,p=>p.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{value:undefined})));
  t.after(close);return p;
}

test('swipes belong to the state that was touched, not a subsequent scramble',async t=>{
  const p=await screen(t);
  await click(p,'scramble-options');await p.check('#instant');await click(p,'shuffle-submit');
  await click(p,'verify');await click(p,'view-F');await p.waitForTimeout(500);
  const rect=await p.locator('#cube').boundingBox(),w=Math.min(rect.width,rect.height);
  const x=rect.x+rect.width/2+w*.19,y=rect.y+rect.height/2;
  const scramble=p.locator('[data-action=scramble]:visible').first();await scramble.focus();
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y-w*.21,{steps:5});
  const previous=await state(p);await p.keyboard.press('Enter');const replacement=await state(p);
  assert.notEqual(replacement,previous);await p.mouse.up();await settled(p);
  assert.equal(await state(p),replacement,'releasing an old swipe must not modify a replacement cube');
});

test('a new button is actionable immediately on releasing a long press',async t=>{
  const p=await screen(t);await click(p,'solve');await click(p,'pause');await click(p,'first');
  const next=await p.locator('.transport [data-action=next]').boundingBox();
  await p.mouse.move(next.x+next.width/2,next.y+next.height/2);await p.mouse.down();
  await p.waitForFunction(()=>document.querySelector('#app').dataset.busy==='true');
  await p.evaluate(()=>document.addEventListener('pointerup',()=>{
    document.querySelector('.transport [data-action=last]').click();
  },{once:true}));
  await p.mouse.up();await settled(p);
  assert.equal(await state(p),HOME,'a long press must suppress only its own trailing click');
});

test('dragging the dock and holding Next track their own pointers',async t=>{
  const p=await screen(t);await click(p,'solve');await click(p,'pause');await click(p,'first');
  const cdp=await p.context().newCDPSession(p);
  const swipe=async(type,dy=0)=>{
    const {x,y,width,height}=await p.locator('.grip').boundingBox();
    const touchPoints=type==='touchStart'||type==='touchMove'?[{x:x+width/2,y:y+height/2+dy,id:5}]:[];
    await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  };
  const next=await p.locator('.transport [data-action=next]').boundingBox();
  await p.mouse.move(next.x+next.width/2,next.y+next.height/2);await p.mouse.down();
  await swipe('touchStart');
  await p.waitForSelector('#app[data-busy=true]');
  await swipe('touchMove',-32);await swipe('touchEnd');
  const details=()=>p.locator('#dock').evaluate(el=>el.classList.contains('detailed'));
  assert.ok(await details(),'the grip responds before the other pointer lifts');
  assert.equal(await p.locator('#app').getAttribute('data-busy'),'true');
  await p.mouse.up();await settled(p);assert.ok(await details());
  await swipe('touchStart');await swipe('touchMove',32);await swipe('touchCancel');
  assert.ok(await details(),'cancelling the grip must not collapse the dock');
});

test('resume uses the validated physical route even if the teacher now groups moves differently',async t=>{
  const p=await screen(t),start=apply(HOME,['R2']);
  await p.evaluate(start=>localStorage.setItem('cube-studio:direct:1:physical',JSON.stringify({start,moves:['R','R'],pos:1,quick:false})),start);
  await click(p,'physical');await click(p,'resume');await settled(p);
  assert.equal(await state(p),apply(start,['R']));assert.equal(await p.locator('#progress').inputValue(),'1');
  const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('cube-studio:direct:1:physical')));
  assert.deepEqual(stored,{start,moves:['R','R'],pos:1,quick:false});
  await p.reload();await p.waitForSelector('#app[data-ready=true]');await click(p,'physical');await click(p,'resume');
  assert.equal(await state(p),apply(start,['R']));
  await click(p,'next');await settled(p);assert.equal(await state(p),HOME);
});
