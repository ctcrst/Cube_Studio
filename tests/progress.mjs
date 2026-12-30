import {restoredPhysical} from './webcam.mjs';
import {firefox} from 'playwright';
import {launch,prepare,open,click,settled,state,apply,HOME,chromium,webkit,assert} from './browser-utils.mjs';

// Inspect the rendered pixels: a working range input can have a completely
// invisible track even when its value and computed CSS look correct.
async function checkRail(p,label){
  const slider=p.locator('#progress');
  // Check WebKit geometry without taking a sequence of screenshots.
  if(p.context().browser().browserType()===webkit){
    const rail=await slider.evaluate(el=>{
      const node=el.nextElementSibling,track=getComputedStyle(node);
      const fill=getComputedStyle(node,'::before'),thumb=getComputedStyle(node,'::after');
      const width=node.getBoundingClientRect().width;
      const px=value=>parseFloat(value)*(value.endsWith('%')?width/100:1);
      return {width,height:node.clientHeight,fraction:parseFloat(track.getPropertyValue('--pct'))/100,
        thumb:px(thumb.width),left:px(thumb.left),filled:px(fill.width),distinct:fill.backgroundColor!==track.backgroundColor};
    });
    assert.ok(rail.width>0&&rail.height>=4&&rail.thumb>=12&&rail.distinct,label);
    assert.ok(Math.abs(rail.left-rail.width*rail.fraction)<1&&Math.abs(rail.filled-rail.left)<1,JSON.stringify(rail));
    return rail.fraction;
  }
  const png=await slider.screenshot({scale:'css'});
  const result=await slider.evaluate(async(el,encoded)=>{
    const image=new Image();image.src='data:image/png;base64,'+encoded;await image.decode();
    const canvas=document.createElement('canvas'),w=canvas.width=image.width,h=canvas.height=image.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
    const data=ctx.getImageData(0,0,w,h).data;
    const pixel=(x,y)=>data.slice((y*w+x)*4,(y*w+x)*4+3);
    const luminance=rgb=>[.2126,.7152,.0722].reduce((sum,k,i)=>{
      const v=rgb[i]/255;return sum+k*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    },.05);
    const y=Math.floor(h/2),bg=luminance(pixel(Math.floor(w/2),1));
    const ratio=x=>{const a=luminance(pixel(x,y));return Math.max(bg/a,a/bg)};
    const fraction=parseFloat(getComputedStyle(el).getPropertyValue('--pct'))/100;
    const cx=Math.round(8+(w-16)*fraction);
    const minContrast=Math.min(...Array.from({length:w-32},(_,i)=>i+16).filter(x=>Math.abs(x-cx)>13).map(ratio));
    const thumb=Array.from({length:h},(_,i)=>luminance(pixel(cx,i))).filter(v=>Math.max(v/bg,bg/v)>2.9).length;
    const active=pixel(Math.round(w*.2),y),rest=pixel(Math.round(w*.8),y);
    return {fraction,thumb,minContrast,distinct:active.some((v,i)=>Math.abs(v-rest[i])>32)};
  },png.toString('base64'));
  assert.ok(result.minContrast>=3,`${label}: rail contrast ${result.minContrast.toFixed(2)}:1`);
  assert.ok(result.thumb>=12,`${label}: thumb not at actual playback position`);
  if(result.fraction>.3&&result.fraction<.7)assert.ok(result.distinct,`${label}: played and unplayed sections must differ`);
  return result.fraction;
}

await prepare();
for(const engine of [firefox,chromium,webkit]){
  const browser=await launch(engine);
  try{
    const touch=engine!==firefox;
    const {p,close}=await open(browser,390,844,touch);
    const slider=p.locator('#progress');
    const seek=async key=>{await slider.focus();await p.keyboard.press(key)};
    const original=await state(p);
    await click(p,'solve');await click(p,'pause');
    for(const theme of ['dark','light']){
      if(theme==='light')await click(p,'theme');
      await seek('Home');assert.equal(await state(p),original);
      assert.equal(await checkRail(p,theme+' start'),0);
      const r=await slider.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
      if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
      assert.ok(Math.abs(await checkRail(p,theme+' paused')-.5)<.02);
      await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(r.x+8,y,{steps:7});await p.mouse.up();
      assert.equal(await state(p),original,'drag from the middle to the start');
      await seek('End');assert.equal(await state(p),HOME);
      assert.equal(await checkRail(p,theme+' end'),1);
    }
    await click(p,'mode-learn');await checkRail(p,'lesson');
    await click(p,'mode-library');await click(p,'speed');await click(p,'rate-0.25');await click(p,'play');
    await p.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('#progress')).getPropertyValue('--pct'))>=7);
    await click(p,'pause');const fraction=await checkRail(p,'partial turn');assert.ok(fraction>0&&fraction<.25);
    await seek('ArrowDown');assert.equal(await checkRail(p,'previous detent'),0);
    await click(p,'play');
    await p.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('#progress')).getPropertyValue('--pct'))>=15);
    await click(p,'pause');await seek('ArrowUp');assert.equal(await checkRail(p,'next detent'),.25);
    await seek('Home');await seek('ArrowRight');assert.equal(await checkRail(p,'keyboard'),.25);
    await click(p,'practice');assert.ok(await slider.isDisabled());await checkRail(p,'guided');
    await click(p,'blind');await p.keyboard.press('r');await settled(p);assert.equal(await checkRail(p,'memory'),.25);
    await click(p,'watch');await click(p,'mode-free');
    await restoredPhysical(p,await state(p));
    await p.setViewportSize({width:844,height:390});await checkRail(p,'physical landscape');
    await p.setViewportSize({width:740,height:820});await checkRail(p,'physical foldable');
    await p.evaluate(()=>localStorage.setItem('cube-studio:direct:1:scores',JSON.stringify([{date:Date.now(),ms:2000,scramble:['R','U'],moves:["U'","R'"]}])));
    await p.setViewportSize({width:1366,height:800});await p.reload();await click(p,'mode-timer');await click(p,'scores');
    await p.locator('dialog[open] [data-action=record-0]').click();
    await seek('ArrowRight');assert.equal(await state(p),apply(HOME,['R']));assert.equal(await checkRail(p,'replay desktop'),.5);
    await close();console.log(engine.name(),engine===webkit?'rail geometry':'rail pixels','playback, drag, keyboard, training, physical and replay OK');
  }finally{await browser.close()}
}
