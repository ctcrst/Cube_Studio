import {chromium} from 'playwright';
import {launch} from './browser-utils.mjs';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
await mkdir('qa-output',{recursive:true});
const js=(await build({stdin:{contents:`
 import {CubeView} from './src/view.js';
 import {HOME,apply,parse,turn} from './src/core.js';
 window.moves=[];window.taps=[];
 let s=apply(HOME,parse("R' L F2 L' U' R'"));
 const canvas=document.querySelector('canvas');
 const v=window.view=new CubeView(canvas,{
  canTurn:()=>true,commit:m=>{window.moves.push(m);s=turn(s,m);v.draw(s)},
  tap:c=>window.taps.push(c.i), cancel:()=>v.draw(s)
 });
 v.draw(s);`,resolveDir:process.cwd()},write:false,bundle:true,format:'iife'})).outputFiles[0].text;
const browser=await launch(chromium);
try{
 for(const fallback of [false,true]){
  const page=await browser.newPage({viewport:{width:800,height:680}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
  await page.setContent(`<body style="margin:0;background:radial-gradient(ellipse at 48% 40%,#263344,#0c111a 80%)"><div style="width:100%;height:100%;position:relative"><canvas style="width:100%;height:100%"></canvas></div></body>`);
  if(fallback)await page.evaluate(()=>{const fn=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:fn.call(this,type,...args)}});
  await page.addScriptTag({content:js});
  await page.waitForTimeout(450);
  assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>!!view.renderer),!fallback);
  if(!fallback)assert.equal(await page.evaluate(()=>view.renderer.info.render.calls),2);
  await page.screenshot({path:`qa-output/model-${fallback?'canvas':'webgl'}.png`});
  const colors=await page.evaluate(()=>{
    const sample=()=>{
      view.render();const [x,y]=view.cellXY(22).map(Math.round);
      if(view.ctx)return Array.from(view.ctx.getImageData(x,y,1,1).data);
      const gl=view.renderer.getContext(),pixel=new Uint8Array(4);
      gl.readPixels(x,view.height-y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return Array.from(pixel);
    };
    const a=sample();view.guide({move:'R',focus:true});const b=sample();view.guide();return [a,b];
  });
  assert.ok(colors[0][2]-colors[1][2]>45,'unrelated blue center should dim with the focus hint on');
  await page.evaluate(()=>{view.draw(view.state,'U',.5);view.render()});
  await page.screenshot({path:`qa-output/turn-${fallback?'canvas':'webgl'}.png`});
  await page.evaluate(()=>view.draw(view.state));
  const [x,y]=await page.evaluate(()=>view.cellXY(23));
  await page.mouse.click(x,y);
  assert.deepEqual(await page.evaluate(()=>taps),[23]);
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y-110,{steps:10});await page.mouse.up();
  assert.deepEqual(await page.evaluate(()=>moves),['R']);
  await page.evaluate(()=>view.guide({move:"R'",target:'DR',focus:true,ghost:true}));
  await page.waitForTimeout(200);
  await page.screenshot({path:`qa-output/model-guide-${fallback?'canvas':'webgl'}.png`});
  // Check where the actual cue lands, not merely the algebraic direction.
  const arrows=await page.evaluate(()=>{
    const c=view.cue,moveTo=c.moveTo,results=[];
    const dist=([x,y],[u,v])=>Math.hypot(x-u,y-v);
    for(const [f,pair] of Object.entries({U:[20,18],D:[24,26],L:[18,24],R:[26,20]})){
      for(const suffix of ['',"'",'2']){
        const path=[],move=f+suffix;
        c.moveTo=function(x,y){path.push([x,y]);moveTo.call(this,x,y)};
        view.guide({move,hand:true});view.drawCues();
        const [a,b]=suffix==="'"?pair.slice().reverse():pair;
        results.push({move,start:dist(path[0],view.cellXY(a)),end:dist(path[1],view.cellXY(b)),heads:(path.length-1)/2});
      }
    }
    c.moveTo=moveTo;view.render();return results;
  });
  for(const a of arrows){
    assert.ok(a.start<10&&a.end<10,`on the front face the arrow must match the hand cue ${JSON.stringify(a)}`);
    assert.equal(a.heads,a.move.endsWith('2')?2:1);
  }
  await page.screenshot({path:`qa-output/hand-guide-${fallback?'canvas':'webgl'}.png`});
  const alpha=await page.evaluate(()=>{
    // ResizeObserver runs after animation callbacks, just before compositing.
    // The resized backing store must already contain a frame when it returns.
    view.canvas.parentElement.style.height='575px';view.resize();
    if(view.ctx)return view.ctx.getImageData(400,288,1,1).data[3];
    const gl=view.renderer.getContext(),pixel=new Uint8Array(4);
    gl.readPixels(400,288,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return pixel[3];
  });
  assert.ok(alpha>0,'a change of canvas size must not expose an empty frame');
  assert.deepEqual(errors,[]);await page.close();
  console.log('render, pick, drag R and guide:',fallback?'2D fallback':'WebGL2','OK');
 }
}finally{await browser.close()}
