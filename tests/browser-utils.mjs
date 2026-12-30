import { chromium, webkit } from 'playwright';
import {mkdir,copyFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {basename} from 'node:path';
import assert from 'node:assert/strict';
import {apply,parse,HOME} from '../src/core.js';
export const dir='qa-output';
const copy=`${dir}/${basename(process.argv[1]||'standalone').split('.')[0]}.html`;
export const launch=engine=>engine.launch(engine===chromium&&process.platform==='darwin'?{args:['--enable-gpu','--use-angle=metal']}:{});
export async function prepare(){
  await mkdir(dir,{recursive:true});
  await copyFile('index.html',copy);
}
export const url=pathToFileURL(copy).href;
export const click=(p,a)=>p.locator(`[data-action="${a}"]:visible`).first().click();
export const shot=(p,n)=>p.screenshot({path:`${dir}/${n}.png`,animations:'disabled'});
export async function open(browser,w,h,touch=false,setup,deviceScaleFactor=1){
  const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,offline:true,locale:'zh-CN',deviceScaleFactor});
  const errors=[],network=[];
  await ctx.route(/^https?:/i,r=>{network.push(r.request().url());return r.abort()});
  const p=await ctx.newPage();p.setDefaultTimeout(14000);p.setDefaultNavigationTimeout(30000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  if(setup) await setup(p);
  await p.goto(url);
  await p.waitForSelector('#app[data-ready="true"]',{timeout:5000}).catch(e=>{throw new Error(errors.join('; ')||e.message)});
  await p.waitForTimeout(180);
  return {p,errors,network,close:async()=>{await ctx.close();assert.deepEqual(errors,[]);assert.deepEqual(network,[])}};
}
export async function checkFit(p){
 const result=await p.evaluate(()=>{
  const r=document.querySelector('#cube').getBoundingClientRect();
  const bad=[...document.querySelectorAll('header button,nav button,#dock button,.stage-tools button,dialog[open] footer button')].filter(el=>{
   const b=el.getBoundingClientRect();return b.width>0 && !el.closest('.tokens,.scroll-x') && (b.left<-.5||b.right>innerWidth+.5||b.top<-.5||b.bottom>innerHeight+.5);
  }).map(el=>el.outerHTML.slice(0,90));
  return {overflow:document.documentElement.scrollWidth>innerWidth+1,canvas:r.toJSON(),bad};
 });
 assert.equal(result.overflow,false);
 assert.deepEqual(result.bad,[]);
 assert.ok(result.canvas.height>=166&&result.canvas.width>=240,JSON.stringify(result.canvas));
}
export const state=p=>p.locator('#cube').getAttribute('data-state');
export const settled=p=>p.waitForFunction(()=>document.querySelector('#app').dataset.busy==='false');
export {chromium,webkit,assert,HOME,apply,parse};
