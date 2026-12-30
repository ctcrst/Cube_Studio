import {launch,prepare,open,chromium,webkit,assert,click,shot} from './browser-utils.mjs';
const dims=[
  [320,690],[344,760],[360,600],[360,655],[375,548],[375,720],[390,664],[390,844],[412,912],[430,932],
  [600,720],[701,782],[720,816],[768,1024],[800,810],[883,768],
  [568,320],[667,375],[690,335],[740,360],[800,302],[844,390],[932,430],
  [1080,700],[1280,720],[1440,900],[1680,1050]
];
const inspect=async(p,phase)=>{
  const failures=[];
  for(const [width,height] of dims){
    await p.setViewportSize({width,height});
    const report=await p.evaluate(()=>{
      const $=s=>document.querySelector(s),rect=el=>el.getBoundingClientRect();
      const issues=[],canvas=rect($('#cube'));
      const bounds=el=>[el.dataset.action||el.id||el.className,...['left','top','right','bottom'].map(k=>Math.round(rect(el)[k]))];
      if(canvas.width<240||canvas.height<(innerHeight<420?132:165))issues.push(['cube-size',...bounds($('#cube'))]);
      if(document.documentElement.scrollWidth>innerWidth+1)issues.push(['page-overflow',document.documentElement.scrollWidth]);
      const buttons=[...document.querySelectorAll('header button,#dock button,#keypad button,.stage-tools button,#identity button')].filter(el=>rect(el).width>0&&!el.closest('.tokens'));
      for(const el of buttons){
        const r=rect(el),inStage=el.closest('#stage');
        const right=inStage?rect(inStage).right:innerWidth;
        if(r.left<-.5||r.right>right+.5||r.top<-.5||r.bottom>innerHeight+.5)issues.push(['outside',...bounds(el)]);
        const top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        if(!el.contains(top))issues.push(['covered',...bounds(el),top?.className]);
      }
      const context=$('.dock-context'),transport=$('.transport-row');
      for(const row of [context,transport,$('.actions'),$('.stage-top'),$('#pad-head'),$('header')]){
        if(row&&row.scrollWidth>row.clientWidth+1)issues.push(['row overflow',row.className,row.scrollWidth-row.clientWidth]);
      }
      return issues;
    });
    if(report.length){
      failures.push({phase,width,height,report});
      if(failures.length<=2)await shot(p,`overflow-${phase}-${width}`);
    }
  }
  if(failures.length)console.log(JSON.stringify(failures));
  return failures.length;
};
await prepare();let bad=0;
for(const engine of [chromium,webkit]){
 const b=await launch(engine);
 try{
  const {p,close}=await open(b,390,844,true,async p=>{
    // Layout checks don't need GPU access. Avoid allocating full-size GL buffers repeatedly.
    await p.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...args){return t==='webgl2'?null:original.call(this,t,...args)}});
  });
  await click(p,'physical');await click(p,'scan-more');await click(p,'scan-current');await click(p,'validate');await click(p,'start-physical');
  await click(p,'speed');await click(p,'rate-0.25');bad+=await inspect(p,engine.name()+'-real');
  await click(p,'mode-free');bad+=await inspect(p,engine.name()+'-free');
  await p.setViewportSize({width:390,height:700});await click(p,'keys');bad+=await inspect(p,engine.name()+'-free-pad');await click(p,'close-keys');
  await click(p,'mode-library');await click(p,'formula-7');bad+=await inspect(p,engine.name()+'-library');
  await click(p,'practice');bad+=await inspect(p,engine.name()+'-practice');
  await p.setViewportSize({width:390,height:700});await click(p,'keys');bad+=await inspect(p,engine.name()+'-practice-pad');await click(p,'close-keys');
  await click(p,'mode-timer');bad+=await inspect(p,engine.name()+'-timer');
  await close();console.log(engine.name(),'layouts sampled',7*dims.length);
 }finally{await b.close()}
}
assert.equal(bad,0,'views with clipped, overlapping, or unreachable controls');
