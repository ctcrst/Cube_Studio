import {restoredPhysical} from './webcam.mjs';
import {launch,prepare,open,chromium,assert,click,shot,checkFit,state,settled,apply,HOME} from './browser-utils.mjs';
await prepare();
const b=await launch(chromium);
try{
  const {p,close}=await open(b,393,852,true,undefined,3);
  const cdp=await p.context().newCDPSession(p);
  const insets=async(top,right,bottom,left)=>cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,right,bottom,left}});
  await insets(47,0,34,0);await checkFit(p);await shot(p,'touch-home');
  const send=(type,...coords)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:coords.map(([x,y],id)=>({id,x,y,radiusX:6,radiusY:6,force:.8}))});
  const canvas=p.locator('#cube');
  const tap=async a=>p.locator(`[data-action="${a}"]:visible`).first().tap();
  const move=async(x,y,dx,dy,end='touchEnd')=>{
    await send('touchStart',[x,y]);
    for(let i=1;i<=6;i++)await send('touchMove',[x+dx*i/6,y+dy*i/6]);
    await send(end);await settled(p);
  };
  const original=await state(p);
  await tap('verify');await tap('view-F');await p.waitForTimeout(600);
  const rect=await canvas.boundingBox(),w=Math.min(rect.width,rect.height),x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  await p.touchscreen.tap(x,y);assert.equal(await p.locator('.tap-bar span').innerText(),'前面');
  await tap("turn-F'");await settled(p);assert.equal(await state(p),apply(original,["F'"]));await tap('undo');await settled(p);
  await move(x+w*.19,y,0,-.21*w);assert.equal(await state(p),apply(original,['R']));
  await move(x,y-.19*w,-w*.21,0);assert.equal(await state(p),apply(original,['R','U']));
  await move(x,y,0,.2*w);const sliced=apply(original,['R','U','M']);assert.equal(await state(p),sliced);
  await move(x-w*.2,y,0,16);assert.equal(await state(p),sliced,'short swipes must snap back');
  await move(x-w*.2,y,0,w*.18,'touchCancel');assert.equal(await state(p),sliced,'touch interruption must not commit a move');
  await move(x,y+w*.2,w*.425,0);const half=apply(sliced,['D2']);assert.equal(await state(p),half);
  const before=await canvas.screenshot();
  await send('touchStart',[x-54,y],[x+54,y]);
  await send('touchMove',[x-87,y-10],[x+90,y-10]);await send('touchEnd');await p.waitForTimeout(160);
  assert.equal(await state(p),half);assert.ok(!(await canvas.screenshot()).equals(before),'pinching changes the camera');
  // A zoomed front face may fill the canvas all the way to the corners.
  await tap('view-reset');await p.waitForTimeout(540);
  await move(rect.x+10,rect.y+8,63,20);assert.equal(await state(p),half);
  await tap('view-reset');await p.waitForTimeout(540);await tap('solve');await tap('pause');await tap('last');
  assert.ok((await p.locator('#helper').innerText()).includes('六面已还原'));
  await tap('scramble');await settled(p);assert.notEqual(await state(p),HOME);
  await tap('mode-library');await checkFit(p);await shot(p,'touch-library');
  await tap('practice');await checkFit(p);await shot(p,'touch-practice');
  await tap('keys');await shot(p,'touch-keys');
  assert.equal(await p.locator('dialog[open]').count(),0,'do not blur or hide the cube when using on-screen keys');
  const beforeKeys=await state(p);await tap('turn-R');await settled(p);
  assert.equal(await state(p),apply(beforeKeys,['R']));await tap('close-keys');await tap('watch');
  await tap('mode-free');await restoredPhysical(p,await state(p),null,tap);
  await checkFit(p);await shot(p,'touch-step');
  const realStart=await state(p);
  const pressStep=async name=>{
    const r=await p.locator(`.transport [data-action=${name}]`).boundingBox();
    await send('touchStart',[r.x+r.width/2,r.y+r.height/2]);
    await p.waitForFunction(()=>document.querySelector('#app').dataset.busy==='true');
    await p.waitForTimeout(1100);await send('touchEnd');
    await p.waitForTimeout(150);
    assert.equal(await p.locator('#app').getAttribute('data-busy'),'false','lifting a finger after fast scan must stop immediately');
    const fraction=await p.locator('#progress').evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue('--pct'))*el.max/100);
    assert.ok(Math.abs(fraction-Math.round(fraction))<.00001,'fast scan must settle on a whole physical move');
  };
  const back=await p.locator('.transport [data-action=prev]').boundingBox();
  await send('touchStart',[back.x+10,back.y+12]);await p.waitForTimeout(660);await send('touchEnd');
  assert.equal(await state(p),realStart,'the disabled previous button must not rewind from the end');
  await pressStep('next');assert.notEqual(await state(p),realStart);
  const advanced=await state(p);await pressStep('prev');assert.notEqual(await state(p),advanced);
  if(await p.locator('[data-action=first]').isEnabled())await tap('first');
  assert.equal(await state(p),realStart);
  await insets(0,47,21,47);await p.setViewportSize({width:852,height:393});await p.waitForTimeout(220);
  await checkFit(p);await shot(p,'touch-landscape');
  await tap('rescan');await shot(p,'touch-landscape-input');
  const visible=await p.evaluate(()=>{
    const body=document.querySelector('dialog .dialog-main').getBoundingClientRect();
    return ['.cam-view','.cam-hold','.cam-progress'].every(q=>{
      const r=document.querySelector(q).getBoundingClientRect();return r.top>=body.top&&r.bottom<=body.bottom;
    });
  });
  assert.ok(visible,'the frame and prompt must be immediately visible in landscape');await tap('close');
  await insets(0,0,0,0);await p.setViewportSize({width:740,height:820});await checkFit(p);await shot(p,'touch-fold');
  await close();console.log('High-DPI phone, safe areas, drag, taps, short/cancel/half turn, pinch, camera retry, long-press scans, landscape and fold OK');
}finally{await b.close()}
