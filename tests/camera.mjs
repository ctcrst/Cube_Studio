import {launch,prepare,open,chromium,webkit,assert,click,shot,checkFit,state,settled,apply,parse,HOME} from './browser-utils.mjs';
import {render,trackSpeech,spoken} from './camera-fixtures.mjs';
import {blankFaces,rotateGrid} from '../src/scan.js';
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
    const {p,close}=await open(b,390,844,engine!==firefox,async page=>{
      await page.addInitScript(trackSpeech);await denied(page);
    });
    await click(p,'physical');assert.equal(await p.evaluate(()=>window.requests),0);
    assert.equal(await p.getByRole('button',{name:'相机扫描'}).count(),1,'camera must be optional inside manual input');
    await click(p,'camera');await p.waitForSelector('.cam-note:has-text("相册")');
    assert.equal(await p.evaluate(()=>window.requests),1);await checkFit(p);await shot(p,'camera-start-'+id);
    assert.equal(await p.locator('[data-action=cam-corner],[data-action=cam-single],.cam-modes').count(),0,'open directly into one-face scanning');
    assert.equal(await p.locator('.cam-faces .active').getAttribute('data-action'),'cam-face-F');
    const hold=async()=>(await p.locator('.cam-axis').allTextContents()).join('').replace(/\s/g,'');
    assert.match(await hold(),/蓝色中心朝向镜头.*黄色中心朝上/);
    const sound=p.locator('[data-action=cam-sound]'),voice=p.getByRole('switch',{name:'自动语音提示'}),repeat=p.getByRole('button',{name:'重听当前拿法'});
    assert.equal(await voice.count(),1,'provide independent voice and cue controls');
    assert.equal(await voice.getAttribute('aria-checked'),'true');
    assert.ok(await repeat.isEnabled());
    assert.equal(await sound.getAttribute('aria-pressed'),'true');
    await click(p,'cam-sound');assert.equal(await sound.getAttribute('aria-pressed'),'false');
    assert.equal(await voice.getAttribute('aria-checked'),'false');assert.ok(await repeat.isDisabled());
    // The two large cues follow the user's actual centers, even on the pole faces.
    await click(p,'cam-back');await click(p,'centers');
    await p.selectOption('[data-center=F]','B');await p.selectOption('[data-center=U]','D');
    await click(p,'scan-back');await click(p,'camera');
    assert.match(await hold(),/绿色中心朝向镜头.*白色中心朝上/);
    await click(p,'cam-face-U');assert.match(await hold(),/白色中心朝向镜头.*蓝色中心朝上/);
    assert.deepEqual(await spoken(p),[],'no speech when muted or waiting for permission');
    await click(p,'cam-sound');
    await click(p,'cam-face-F');
    await p.waitForFunction(()=>window.speechLog.at(-1)==='白上',null,{timeout:2500});
    assert.deepEqual((await spoken(p)).slice(-2),['绿镜头','白上']);
    await click(p,'cam-face-U');
    assert.deepEqual((await spoken(p)).slice(-2),['白镜头','蓝上'],'custom top and front on a retake');
    await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await p.waitForFunction(()=>!window.speakers.size,null,{timeout:1000});
    await voice.click();assert.equal(await voice.getAttribute('aria-checked'),'false');
    assert.equal(await sound.getAttribute('aria-pressed'),'true');
    const n=(await spoken(p)).length;
    await click(p,'cam-face-D');assert.equal((await spoken(p)).length,n,'chimes only');
    await repeat.click();assert.deepEqual((await spoken(p)).slice(n),['黄镜头','绿上'],'explicit replay is still available');
    await click(p,'cam-sound');
    await p.waitForFunction(()=>!window.speakers.size,null,{timeout:1000});
    await click(p,'cam-back');await click(p,'centers');await click(p,'standard-centers');await click(p,'scan-back');
    // Drafts saved by older versions can still contain fixed photo axes.
    const fixed=rotateGrid(apply(HOME,parse('R U2 F2 U2')),'F',3);
    await p.evaluate(state=>localStorage.setItem('cube-studio:1:draft',JSON.stringify({state,face:'F',color:'F',anchors:'URFDLB'})),fixed);
    const offers=p.locator('[data-action^="repair-"]');
    await p.reload();await p.waitForSelector('#app[data-ready=true]');await click(p,'physical');await click(p,'validate');
    assert.equal(await offers.count(),0,'revalidation respects the original corner frames');
    await click(p,'scan-more');await p.locator('#face-code').fill(fixed);await click(p,'scan-load');await click(p,'validate');
    assert.ok(await offers.count()>0,'pasting a separate manual entry releases the anchors');
    await click(p,'unpaint');await click(p,'validate');assert.equal(await offers.count(),0,'undo restores the anchors');
    await click(p,'scan-more');await click(p,'scan-reset');await click(p,'camera');
    assert.equal(await sound.getAttribute('aria-pressed'),'false','remember mute across reloads');
    await click(p,'cam-sound');assert.equal(await sound.getAttribute('aria-pressed'),'true');
    assert.equal(await voice.getAttribute('aria-checked'),'false','remember chimes-only across reloads');
    await voice.click();await p.waitForFunction(()=>window.speechLog.at(-1)==='黄上');
    assert.deepEqual(await spoken(p),['蓝镜头','黄上']);
    const six=s=>Promise.all([...'FRBLUD'].map(f=>photo(p,s,f)));
    const singles=await six(cube),a=singles.slice(0,3);
    // Mobile browsers may suspend output while a native picker is open.
    await p.evaluate(async()=>{
      const ctx=window.speechContext,play=ctx.createOscillator.bind(ctx);
      window.chirps=0;ctx.createOscillator=()=>{window.chirps++;return play()};
      await ctx.suspend();
    });
    await select(p,singles[0]);await p.waitForSelector('.cam-count:has-text("1 / 6")');
    await p.waitForFunction(()=>window.speechLog.includes('红镜头'));
    assert.equal(await p.evaluate(()=>window.chirps),1,'resume the cue as well as the voice');
    assert.match(await hold(),/红色中心朝向镜头.*黄色中心朝上/);
    assert.match(await p.locator('.cam-note').innerText(),/已扫好.*红色/);
    await select(p,singles[0]);await p.waitForSelector('.cam-view[data-stage=adjust]');
    assert.ok(!await repeat.isVisible(),'no hold replay during photo adjustment');
    assert.match(await p.locator('.cam-count').innerText(),/1 \/ 6/,'do not count the previous face twice');
    assert.ok(await p.locator('[data-action=cam-main]').isDisabled());
    await select(p,singles.slice(1,3));await p.waitForSelector('.cam-count:has-text("3 / 6")');
    assert.match(await hold(),/橙色中心朝向镜头.*黄色中心朝上/);await shot(p,'camera-half-'+id);
    await select(p,singles[3]);await p.waitForSelector('.cam-count:has-text("4 / 6")');
    assert.match(await hold(),/黄色中心朝向镜头.*绿色中心朝上/);
    await select(p,singles.slice(4));await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'scan-more');await click(p,'scan-reset');
    const draft=async()=>p.evaluate(()=>JSON.parse(localStorage.getItem('cube-studio:1:draft')).state);
    await click(p,'paint-U');await click(p,'cell-18');const saved=await draft();
    await click(p,'camera');await select(p,a);await p.waitForSelector('.cam-count:has-text("3 / 6")');
    await click(p,'cam-back');assert.equal(await draft(),saved,'cancelling preserves manual input');
    await click(p,'camera');await select(p,a);await p.waitForSelector('.cam-count:has-text("3 / 6")');
    await click(p,'cam-edit');const partial=await draft();
    for(const f of 'UFRDLB'){
      const i=offset(f);assert.equal(partial.slice(i,i+9),('FRB'.includes(f)?cube:blankFaces()).slice(i,i+9));
    }
    await click(p,'unpaint');assert.equal(await draft(),saved,'one undo reverses the whole import');
    await click(p,'camera');
    await select(p,{name:'corrupt.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(12)});
    await p.waitForSelector('.cam-note:has-text("无法读取")');
    await select(p,singles[1]);await p.waitForSelector('.cam-view[data-stage=adjust]');
    assert.ok(await p.locator('[data-action=cam-main]').isDisabled());await shot(p,id+'-wrong-center');
    await p.selectOption('#cam-method','lesson');
    await select(p,singles);await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    const wrong=(cube[0]==='U'?'L':'U')+cube.slice(1);
    await select(p,await six(wrong));await p.waitForSelector('.cam-view[data-stage=problem]');
    assert.ok(!await repeat.isVisible(),'no out-of-date hold during color review');
    assert.equal((await spoken(p)).at(-1),'请核对屏幕','a conflict is not a completed scan');
    assert.match(await p.locator('.cam-note').innerText(),/多了/);await shot(p,id+'-wrong-count');
    await p.locator('.cam-faces [data-action=cam-face-U]').click();await select(p,singles[4]);await started(p,cube);
    const mistaken=[...apply(HOME,parse('R U F B D'))];
    [mistaken[0],mistaken[3]]=[mistaken[3],mistaken[0]];
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,await six(mistaken.join('')));
    await p.waitForSelector('.cam-view[data-stage=problem]');
    assert.equal(await p.locator('.cam-review .tile.changed').count(),3,'mark the three individual stickers to compare');
    assert.match(await p.locator('.cam-note').innerText(),/当前拼法.*黄、黄、橙/);
    await shot(p,'camera-conflict-'+id);await click(p,'cam-main');
    assert.equal(await draft(),mistaken.join(''),'do not change colours to force an answer');
    await click(p,'unpaint');assert.equal(await draft(),cube);await click(p,'close');
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    const unique=apply(HOME,parse('R F2'));
    const five=async s=>Promise.all([...'FRBLU'].map(f=>photo(p,s,f)));
    await select(p,await five(unique));
    await p.waitForFunction(()=>document.querySelector('.cam-view')?.dataset.stage==='idle'||!document.querySelector('dialog[open]'));
    assert.equal(await p.locator('dialog[open]').count(),0,'do not ask for a sixth face if it is uniquely determined');
    await started(p,unique);
    assert.equal((await spoken(p)).at(-1),'扫描完成','a unique fifth face ends the voice guide');
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    const ambiguous=apply(HOME,parse('R F B L2 U R L D R2 B L'));
    await select(p,await five(ambiguous));await p.waitForSelector('.cam-count:has-text("5 / 6")');
    assert.match(await hold(),/白色中心朝向镜头.*蓝色中心朝上/);
    await select(p,await photo(p,ambiguous,'D'));await started(p,ambiguous);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,await six('?'+cube.slice(1)));await started(p,cube);
    // Six single-face photos, all but the left one rolled 90° counterclockwise.
    const rolled=['FFURUBBFL','RUDRRBBUD','RFLUFUFDF','BRBRDLRBL','ULDLLFFDD','LDUDBBULR'].join('');
    const aligned='BRFFUFLBUBRRURUDBDFURDFFFULRRBBDRLLBULDLLFFDDUDLLBDRBU';
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,await six(rolled));
    await p.waitForFunction(()=>!document.querySelector('dialog[open]')||document.querySelector('.cam-view')?.dataset.stage==='problem');
    assert.equal(await p.locator('dialog[open]').count(),0,'a unique rotation-only correction must not be rejected as an impossible corner');
    assert.match(await p.locator('#toast').textContent(),/对齐 5 张照片.*未改色/);
    assert.equal(await draft(),aligned);await started(p,aligned);
    // R and L' give the same six photographs with different in-plane rotations.
    const two=rotateGrid(apply(HOME,['R']),'U');
    const photos=await six(two);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,photos);
    await p.waitForFunction(()=>document.querySelector('.cam-count')?.textContent.includes('6 / 6')||!document.querySelector('dialog[open]'));
    assert.equal(await p.locator('.cam-note.warn,.cam-review .wrong').count(),0,'multiple fits are not bad stickers');
    assert.match(await p.locator('.cam-instruction').innerText(),/2 种拼法/);
    assert.equal((await spoken(p)).at(-1),'请核对屏幕','ask for confirmation rather than reading a seventh face');
    const preview=()=>p.locator('.cam-review .net').evaluate(el=>Array.from('URFDLB',f=>[...el.querySelectorAll('.net-'+f+' .tile')].map(t=>t.classList[1]).join('')).join(''));
    assert.equal(await preview(),apply(HOME,['R']));await checkFit(p);await shot(p,'camera-choices-'+id);
    await p.setViewportSize({width:375,height:548});
    assert.ok(await p.evaluate(()=>document.querySelector('.cam-flag').getBoundingClientRect().bottom<document.querySelector('.cam-review .net-U').getBoundingClientRect().top),'keep the label clear of the upper face on short screens');
    await p.setViewportSize({width:390,height:844});
    await click(p,'cam-next');assert.equal(await preview(),apply(HOME,["L'"]));
    await click(p,'cam-prev');assert.equal(await preview(),apply(HOME,['R']));
    assert.equal(await draft(),aligned,'a preview is not a new draft');
    await click(p,'cam-next');await click(p,'cam-main');await started(p,apply(HOME,["L'"]));
    // An unreadable sticker can still leave two possible nets. Don't pick one
    // or ask for a rescan when the user can simply confirm the right preview.
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    const obscured=two.slice(0,10)+'?'+two.slice(11);
    await select(p,await six(obscured));
    await p.waitForSelector('.cam-view:is([data-stage=problem],[data-stage=choose])');
    assert.match(await p.locator('.cam-instruction').innerText(),/2 种拼法/);
    assert.match(await p.locator('.cam-note').innerText(),/推算/);
    const optionA=await preview();await click(p,'cam-next');const optionB=await preview();
    assert.deepEqual(new Set([optionA,optionB]),new Set([apply(HOME,['R']),apply(HOME,["L'"])]));
    assert.equal(await draft(),apply(HOME,["L'"]));
    await click(p,'cam-main');await started(p,optionB);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,await five(rolled));
    await p.waitForFunction(()=>document.querySelector('.cam-count')?.textContent.includes('5 / 6')||!document.querySelector('dialog[open]'));
    assert.equal(await p.locator('dialog[open]').count(),0,'five rolled photos uniquely identify the sixth too');
    assert.match(await p.locator('#toast').textContent(),/对齐.*底面/);await started(p,aligned);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,await six(cube.slice(0,18)+'???'+cube.slice(21)));
    await p.waitForSelector('.cam-view[data-stage=adjust]');await click(p,'cam-main');
    await p.waitForFunction(()=>!document.querySelector('dialog[open]')||document.querySelector('.cam-view')?.dataset.stage==='idle');
    assert.equal(await p.locator('dialog[open]').count(),0,'resume the remaining photos after adjusting the first image');
    await started(p,cube);
    await click(p,'mode-free');await click(p,'physical');await click(p,'camera');
    await select(p,[...await six(HOME),singles[0]]);
    await p.waitForSelector('.review-dialog:has-text("六面已还原")');assert.equal(await draft(),HOME,'stop processing on first valid cube');
    await close();console.log(id,'custom spoken holds, replay, chimes-only, mute, manual draft + undo, permission, invalid file, duplicate, retake, photo alignment, ambiguous and conflicting grids, early stop OK');
  }finally{await b.close()}
}
