import {launch,prepare,open,chromium,webkit,assert,click,shot} from './browser-utils.mjs';
const dims=[[320,690],[344,760],[360,600],[360,640],[360,655],[375,548],[375,720],[390,664],[390,844],[415,744],[412,912],[430,932],[600,720],[701,782],[720,816],[768,1024],[800,810],[883,768],[568,320],[667,375],[690,335],[740,360],[800,302],[844,390],[932,430],[1080,700],[1280,720],[1440,900]];
await prepare();
const issues=[];
for(const engine of [chromium,webkit]){
  const b=await launch(engine),id=engine.name();
  try{
    const {p,close}=await open(b,390,844,true,page=>page.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{value:undefined})));
    const cdp=engine===chromium&&await p.context().newCDPSession(p);
    await click(p,'theme');await click(p,'physical');await click(p,'camera');await p.waitForSelector('.cam-view[data-stage=idle]');
    await p.waitForTimeout(240);
    for(const [width,height] of dims){
      await p.setViewportSize({width,height});
      const inset=cdp&&width===844?{top:0,right:47,bottom:21,left:47}:{top:0,right:0,bottom:0,left:0};
      if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:inset});
      const failures=await p.evaluate(inset=>{
        const body=document.querySelector('dialog .dialog-main'),view=document.querySelector('.cam-view'),bad=[];
        if(body.scrollWidth-body.clientWidth>1)bad.push(['wide',body.scrollWidth-body.clientWidth]);
        if(body.scrollHeight-body.clientHeight>2)bad.push(['scroll',body.scrollHeight-body.clientHeight]);
        const minPreview={'360x640':280,'390x664':310,'390x844':360,'415x744':365,'1440x900':450};
        if(view.clientWidth<(minPreview[`${innerWidth}x${innerHeight}`]||154))bad.push(['preview',view.clientWidth]);
        const directions=document.querySelectorAll('.cam-hold strong');
        if(directions.length!==2||[...directions].some(n=>parseFloat(getComputedStyle(n).fontSize)<17||n.scrollWidth>n.clientWidth+1))bad.push(['directions']);
        if(!document.querySelector('.cam-repeat')||!document.querySelector('.cam-voice'))bad.push(['missing voice controls']);
        const header=document.querySelector('.dialog-head');
        for(const item of header.querySelectorAll('h2,.cam-count')){
          if(item.getBoundingClientRect().height>34)bad.push(['wrapped',item.textContent]);
        }
        for(const guide of document.querySelectorAll('.cam-hold,.cam-axis,.cam-note,.dialog-head,.cam-options')){
          if(guide.scrollWidth>guide.clientWidth+1||guide.scrollHeight>guide.clientHeight+1)bad.push(['clipped',guide.className]);
        }
        for(const node of document.querySelectorAll('dialog button,dialog select,.cam-privacy')){
          const r=node.getBoundingClientRect();if(!r.width)continue;
          if(r.left<inset.left-.5||r.top<inset.top-.5||r.right>innerWidth-inset.right+.5||r.bottom>innerHeight-inset.bottom+.5)bad.push(['outside',node.dataset.action||node.className]);
          const hit=document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5);
          if(!node.contains(hit)&&!node.disabled)bad.push(['covered',node.dataset.action||node.className]);
        }
        return bad;
      },inset);
      if(failures.length)issues.push([id,width,height,failures]);
      if([320,360,390,701,844,1440].includes(width))await shot(p,`cam-fit-${id}-${width}-${height}`);
    }
    await close();console.log(id,dims.length,'scanner sizes checked');
  }finally{await b.close()}
}
if(issues.length)console.log(JSON.stringify(issues));
assert.equal(issues.length,0,'all controls and privacy notice should fit in the scanner');
