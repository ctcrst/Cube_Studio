import { chromium, webkit } from 'playwright';
import {mkdir,copyFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {basename} from 'node:path';
import assert from 'node:assert/strict';
import {apply,parse,HOME} from '../src/core.js';
export const dir=process.env.STUDIO_E2E_RUN?`${process.env.STUDIO_E2E_RUN}/artifacts`:'qa-output';
const copy=`${dir}/${basename(process.argv[1]||'standalone').split('.')[0]}.html`;
// Automated runs must never be audible: Chromium gets its mute switches, and every
// engine also routes WebAudio through a zero-gain node (silenceAudio below) because
// Playwright WebKit/Firefox have no mute flag and headless WebKit still plays sound.
const MUTE_ARGS=['--mute-audio','--disable-audio-output'];
export const launch=engine=>engine.launch(engine===chromium
  ?{args:[...(process.platform==='darwin'?['--enable-gpu','--use-angle=metal']:[]),...MUTE_ARGS]}
  :{});
export function silenceAudio(){
  try{
    const orig=AudioNode.prototype.connect;
    const silent=new WeakMap();
    const mute=context=>{
      let node=silent.get(context);
      if(!node){node=context.createGain();node.gain.value=0;orig.call(node,context.destination);silent.set(context,node);}
      return node;
    };
    AudioNode.prototype.connect=function(destination,...rest){
      if(destination instanceof AudioNode&&destination===destination.context.destination){
        orig.call(this,mute(destination.context),...rest);return destination;
      }
      return orig.call(this,destination,...rest);
    };
    const descriptor=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'muted');
    if(descriptor?.get&&descriptor?.set){
      Object.defineProperty(HTMLMediaElement.prototype,'muted',{
        configurable:true,enumerable:descriptor.enumerable??true,
        get(){return true;},set(){},
      });
    }
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){this.muted=true;this.volume=0;return play.call(this).catch(()=>undefined);};
  }catch{}
}
export async function prepare(){
  await mkdir(dir,{recursive:true});
  await copyFile('direct.html',copy);
}
export const url=pathToFileURL(copy).href;
export const click=(p,a)=>p.locator(`[data-action="${a}"]:visible`).first().click();
export const shot=(p,n)=>{
  if(p.context().browser().browserType()===webkit)return;
  return p.screenshot({path:`${dir}/${n}.png`,animations:'disabled'});
};
export async function open(browser,w,h,touch=false,setup,deviceScaleFactor=1){
  const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,offline:true,locale:'zh-CN',deviceScaleFactor});
  await ctx.addInitScript(silenceAudio);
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
