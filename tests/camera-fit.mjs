import {launch,prepare,open,chromium,webkit,assert,click,shot} from './browser-utils.mjs';
import {installFeed,released} from './webcam.mjs';
const compact=[[480,270],[540,270],[559,310]];
const dims=[[320,568],[320,690],[344,760],[360,600],[360,640],[360,655],[375,548],[375,720],[390,664],[390,844],[393,852],[415,744],[412,912],[430,932],[600,720],[701,782],[720,816],[768,1024],[800,810],[883,768],[568,320],[667,375],[690,335],[740,360],[800,302],[844,390],[932,430],[1080,700],[1280,720],[1440,900]];
await prepare();
const issues=[];
for(const engine of [chromium,webkit]){
  const b=await launch(engine),id=engine.name();
  try{for(const stage of ['idle','live'])for(const saved of [true,false]){
    const sizes=saved?[...dims,...compact]:compact;
    const {p,close}=await open(b,390,844,true,stage==='live'?installFeed:page=>page.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{value:undefined})));
    if(saved)await p.evaluate(()=>localStorage.setItem('cube-studio:direct:1:physical',JSON.stringify({start:'UUFUUFUUFRRRRRRRRRFFDFFDFFDDDBDDBDDBLLLLLLLLLUBBUBBUBB',pos:0,moves:["R'"]})));
    const cdp=engine===chromium&&await p.context().newCDPSession(p);
    if(stage==='idle')await click(p,'theme');
    await click(p,'physical');await p.waitForSelector(`.cam-view[data-stage=${stage}]`);
    await p.waitForTimeout(240);
    assert.equal(await p.locator('.cam-resume').count(),Number(saved));
    for(const [width,height] of sizes){
      await p.setViewportSize({width,height});
      const inset=cdp&&width===844?{top:0,right:47,bottom:21,left:47}:cdp&&width===393?{top:47,right:0,bottom:34,left:0}:{top:0,right:0,bottom:0,left:0};
      if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:inset});
      const failures=await p.evaluate(inset=>{
        const body=document.querySelector('dialog .dialog-main'),view=document.querySelector('.cam-view'),bad=[];
        if(body.scrollWidth-body.clientWidth>1)bad.push(['wide',body.scrollWidth-body.clientWidth]);
        if(body.scrollHeight-body.clientHeight>2)bad.push(['scroll',body.scrollHeight-body.clientHeight]);
        const minPreview={'360x640':280,'390x664':310,'390x844':360,'415x744':365,'1440x900':450};
        if(view.clientWidth<(minPreview[`${innerWidth}x${innerHeight}`]||154))bad.push(['preview',view.clientWidth]);
        const directions=document.querySelectorAll('.cam-hold strong');
        if(directions.length!==2||[...directions].some(n=>parseFloat(getComputedStyle(n).fontSize)<17||n.scrollWidth>n.clientWidth+1))bad.push(['directions']);
        if(!document.querySelector('.cam-repeat')||!document.querySelector('[data-action=cam-sound]'))bad.push(['missing voice controls']);
        for(const item of document.querySelectorAll('.dialog-head h2,.cam-count')){
          if(item.getBoundingClientRect().height>34)bad.push(['wrapped',item.textContent]);
        }
        for(const guide of document.querySelectorAll('.cam-hold,.cam-rule,.cam-prompt,.cam-note,.dialog-head,.cam-progress,.cam-connect,.cam-error,.cam-info')){
          if(guide.scrollWidth>guide.clientWidth+1||guide.scrollHeight>guide.clientHeight+1)bad.push(['clipped',guide.className]);
        }
        for(const node of document.querySelectorAll('dialog button,.cam-hold,.cam-privacy,.cam-count,.cam-rule')){
          const r=node.getBoundingClientRect();if(!r.width)continue;
          if(r.left<inset.left-.5||r.top<inset.top-.5||r.right>innerWidth-inset.right+.5||r.bottom>innerHeight-inset.bottom+.5)bad.push(['outside',node.dataset.action||node.className]);
          const hit=document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5);
          if(node.matches('button')&&!node.contains(hit)&&!node.disabled)bad.push(['covered',node.dataset.action||node.className]);
          if(node.matches('.dialog-head button')&&Math.min(r.width,r.height)<42)bad.push(['small tap target',node.dataset.action]);
        }
        return bad;
      },inset);
      if(failures.length)issues.push([id,stage,saved,width,height,failures]);
      if(saved&&[320,360,390,393,540,701,844,1440].includes(width))await shot(p,`cam-fit-${id}-${stage}-${width}-${height}`);
    }
    await click(p,'close');if(stage==='live')await released(p);
    await close();console.log(id,stage,sizes.length,'scanner sizes checked, saved route:',saved);
  }}finally{await b.close()}
}
if(issues.length)console.log(JSON.stringify(issues));
assert.equal(issues.length,0,'all controls and privacy notice should fit in the scanner');
