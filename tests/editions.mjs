import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {launch,chromium,assert,click} from './browser-utils.mjs';
import {installFeed,released} from './webcam.mjs';

const base='https://ctcrst.github.io/Cube_Studio/';
const readme=await readFile('README.md','utf8');
const entries=Array.from(readme.matchAll(/^👉 \*\*\[([^\]]+)\]\(([^)]+)\)\*\*/gm));
assert.deepEqual(entries.map(m=>m[2]),[base,base+'direct.html']);
assert.equal(entries[1][1],'直接扫描版');
assert.match(readme.slice(entries[0].index+entries[0][0].length,entries[1].index),/^\n\n$/);
const original=await readFile('index.html');
// The original entry is the frozen, independently released build at 20a2a04.
assert.equal(createHash('sha256').update(original).digest('hex'),'346b8316fdfaba251409a62f20d6b6249c0144678db3bc29e2593427876fad73');
const pages=new Map([['/Cube_Studio/',original],['/Cube_Studio/direct.html',await readFile('direct.html')]]);
const server=createServer((req,res)=>{
  const html=pages.get(req.url);res.writeHead(html?200:404,{'content-type':'text/html; charset=utf-8'});res.end(html);
});
const browser=await launch(chromium);
try{
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(7000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await installFeed(p);
  const visit=async i=>{
    const r=await p.goto(origin+new URL(entries[i][2]).pathname);assert.equal(r.status(),200);
    await p.waitForSelector('#app[data-ready=true]');assert.equal(await p.evaluate(()=>window.streams.length),0);
  };
  const saved=()=>p.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('cube-studio:1:'))));
  await visit(0);
  const button=p.locator('header [data-action=physical]');
  assert.equal(await button.innerText(),'实体复原');await button.tap();
  assert.ok(await p.locator('.paint-grid').isVisible());assert.ok(await p.locator('[data-action=camera]').isVisible());
  await click(p,'close');await click(p,'theme');const classic=await saved();assert.ok(classic['cube-studio:1:prefs']);
  await visit(1);assert.match(await p.title(),/直接扫描版/);assert.equal(await button.innerText(),'实体扫描');
  assert.equal(await p.locator('header').getByText('直接扫描版',{exact:true}).count(),1);
  await button.tap();await p.waitForSelector('.cam-view[data-stage=live]');
  assert.equal(await p.locator('#dialog-title').innerText(),'实体扫描');
  assert.equal(await p.locator('.paint-grid,input[type=file]').count(),0);
  assert.deepEqual(await p.locator('.cam-hold strong').allTextContents(),['蓝色中心朝镜头','黄色中心朝上']);
  assert.equal(await p.evaluate(()=>window.streams.length),1);
  await click(p,'cam-sound');await click(p,'close');await released(p);
  assert.deepEqual(await saved(),classic,'the direct scanner must not overwrite the original profile');
  await visit(0);assert.equal(await button.innerText(),'实体复原');
  await button.tap();assert.ok(await p.locator('.paint-grid').isVisible());
  assert.deepEqual(errors,[]);
  console.log('original SHA-256 unchanged, README link order, both phone entries and isolated preferences OK');
}finally{await browser.close();server.close()}
