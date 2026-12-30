import {launch,prepare,open,chromium,webkit,assert,click,shot,checkFit,state,settled,apply,parse,HOME} from './browser-utils.mjs';
import {render} from './camera-fixtures.mjs';
import {blankFaces} from '../src/scan.js';
import {offset} from '../src/core.js';
import {firefox} from 'playwright';

const cube=apply(HOME,parse("F' U2 R D B L F2 L' R D2 R U' B2"));
const denied=p=>p.addInitScript(()=>{
  window.requests=0;
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia(){
    window.requests++;return Promise.reject(new DOMException('denied','NotAllowedError'));
  }}});
});
async function photo(p,s,pose,settings={}){
  const img=render(s,pose,settings);
  const png=await p.evaluate(({side,pixels})=>{
    const c=document.createElement('canvas');c.width=c.height=side;
    const data=Uint8ClampedArray.from(atob(pixels),ch=>ch.charCodeAt(0));
    c.getContext('2d').putImageData(new ImageData(data,side,side),0,0);
    return c.toDataURL().split(',')[1];
  },{side:img.width,pixels:Buffer.from(img.data).toString('base64')});
  return {name:pose+'.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
}
const select=(p,files)=>p.locator('#popup input[type=file]').setInputFiles(files);
const started=async(p,s)=>{
  await p.waitForSelector('#app[data-mode="physical"][data-busy="false"]',{timeout:41000});
  assert.equal(await state(p),s,'all 54 positions must match the photographed cube');
  assert.equal(await p.locator('#progress').inputValue(),'0','wait for the real user to turn the first layer');
  assert.equal(await p.locator('dialog[open]').count(),0);
  await click(p,'last');await settled(p);assert.equal(await state(p),HOME);
};
await prepare();
for(const engine of [chromium,webkit,firefox]){
  const b=await launch(engine),id=engine.name();
  try{
    const {p,close}=await open(b,390,844,engine!==firefox,denied);
    await click(p,'physical');assert.equal(await p.evaluate(()=>window.requests),0);
    assert.equal(await p.getByRole('button',{name:'相机扫描'}).count(),1,'camera must be optional inside manual input');
    await click(p,'camera');await p.waitForSelector('.cam-note:has-text("相册")');
    assert.equal(await p.evaluate(()=>window.requests),1);await checkFit(p);await shot(p,'camera-start-'+id);
    const a=await photo(p,cube,'UFR',{pitch:25,yaw:36,angle:3,noise:7}),b2=await photo(p,cube,'DLB');
    const impossible=cube.slice(0,8)+cube[9]+cube.slice(9);
    await select(p,await photo(p,impossible,'UFR'));
    await p.waitForFunction(()=>document.querySelector('.cam-view').dataset.stage!=='loading');
    assert.match(await p.locator('.cam-count').innerText(),/0 \/ 6/,'a visibly impossible corner should not auto-advance');
    assert.match(await p.locator('.cam-note').innerText(),/角块/);
    await select(p,[a]);await p.waitForSelector('.cam-count:has-text("3 / 6")');
    assert.match(await p.locator('.cam-hold').innerText(),/白.*橙.*绿/s);await shot(p,'camera-half-'+id);
    await select(p,[a,b2]);await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'scan-more');await click(p,'scan-reset');
    const draft=async()=>p.evaluate(()=>JSON.parse(localStorage.getItem('cube-studio:1:draft')).state);
    await click(p,'paint-U');await click(p,'cell-18');const saved=await draft();
    await click(p,'camera');await select(p,a);await p.waitForSelector('.cam-count:has-text("3 / 6")');
    await click(p,'cam-back');assert.equal(await draft(),saved,'cancelling preserves manual input');
    await click(p,'camera');await select(p,a);await p.waitForSelector('.cam-count:has-text("3 / 6")');
    await click(p,'cam-edit');const partial=await draft();
    for(const f of 'UFRDLB'){
      const i=offset(f);assert.equal(partial.slice(i,i+9),('UFR'.includes(f)?cube:blankFaces()).slice(i,i+9));
    }
    await click(p,'unpaint');assert.equal(await draft(),saved,'one undo reverses the whole import');
    await click(p,'camera');await click(p,'cam-single');
    await select(p,{name:'corrupt.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(12)});
    await p.waitForSelector('.cam-note:has-text("无法读取")');
    const singles=await Promise.all([...'FRBLUD'].map(f=>photo(p,cube,f)));
    await select(p,singles[1]);await p.waitForSelector('.cam-view[data-stage=adjust]');
    assert.ok(await p.locator('[data-action=cam-main]').isDisabled());await shot(p,id+'-wrong-center');
    await p.selectOption('#cam-method','lesson');
    await select(p,singles);await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    const wrong=(cube[0]==='U'?'L':'U')+cube.slice(1);
    await select(p,[await photo(p,wrong,'UFR'),b2]);await p.waitForSelector('.cam-view[data-stage=problem]');
    assert.match(await p.locator('.cam-note').innerText(),/多了/);await shot(p,id+'-wrong-count');
    await p.locator('.cam-faces [data-action=cam-face-U]').click();await select(p,singles[4]);await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await click(p,'cam-single');
    const unique=apply(HOME,parse('R F2'));
    const five=async s=>Promise.all([...'FRBLU'].map(f=>photo(p,s,f)));
    await select(p,await five(unique));
    await p.waitForFunction(()=>document.querySelector('.cam-view')?.dataset.stage==='idle'||!document.querySelector('dialog[open]'));
    assert.equal(await p.locator('dialog[open]').count(),0,'do not ask for a sixth face if it is uniquely determined');
    await started(p,unique);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');await click(p,'cam-single');
    const ambiguous=apply(HOME,parse('R F B L2 U R L D R2 B L'));
    await select(p,await five(ambiguous));await p.waitForSelector('.cam-count:has-text("5 / 6")');
    await click(p,'cam-corner');assert.match(await p.locator('.cam-hold').innerText(),/白/,'include the outstanding face if switching to corner mode');
    await click(p,'cam-single');await select(p,await photo(p,ambiguous,'D'));await started(p,ambiguous);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,[await photo(p,'?'+cube.slice(1),'UFR'),b2]);await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,['screenshots/corner-front.png','screenshots/corner-opposite.png']);await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,[await photo(p,'???'+cube.slice(3),'UFR'),b2]);
    await p.waitForSelector('.cam-view[data-stage=adjust]');await click(p,'cam-main');
    await p.waitForFunction(()=>!document.querySelector('dialog[open]')||document.querySelector('.cam-view')?.dataset.stage==='idle');
    assert.equal(await p.locator('dialog[open]').count(),0,'resume the remaining photos after adjusting the first image');
    await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,[await photo(p,HOME,'UFR'),await photo(p,HOME,'DLB'),a]);
    await p.waitForSelector('.review-dialog:has-text("六面已还原")');assert.equal(await draft(),HOME,'stop processing on first valid cube');
    await close();console.log(id,'manual draft + undo, permission, invalid file, duplicate, two corners, six faces, retake, solved early stop OK');
  }finally{await b.close()}
}
