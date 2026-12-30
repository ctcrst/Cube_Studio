import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME,apply,parse,center,offset} from '../src/core.js';
import {validate,blankFaces} from '../src/scan.js';
import {render,visible} from './camera-fixtures.mjs';
import {readFrame,orient,mergeFaces,Stability} from '../src/vision.js';

const cube=apply(HOME,parse("F' U2 R D B L F2 L' R D2 R U' B2"));
const custom=apply(cube,parse('E S',true));
function capture(s,pose,settings={},manual=false){
  const img=render(s,pose,settings);
  const result=readFrame(img,pose.length===3,manual?img.points:null);
  assert.deepEqual(result.views,img.views,pose+' '+JSON.stringify(settings));
  assert.ok(result.steady,pose+' not confident: '+result.reason);
  return orient(result.views,s,pose.length===1?pose:null);
}
test('two opposite corners cover all six grids without mirroring the bottom, left or back',()=>{
 for(const s of [cube,custom,HOME]){
  const first=capture(s,'UFR',{pitch:18,yaw:34,angle:5,distance:8,noise:8},true);
  const next=capture(s,'DLB',{pitch:37,yaw:51,angle:-6,distance:13,noise:5},true);
  assert.equal(first.ok,true);assert.equal(next.ok,true);
  const half=mergeFaces(blankFaces(s),first.faces);
  assert.equal(half.split('?').length-1,24);
  assert.equal(mergeFaces(half,next.faces),s);
 }
});
test('automatic grid fitting and color sampling tolerate perspective, lighting and offset',()=>{
 for(const cfg of [{},{pitch:21,yaw:36,size:.75,x:.54,noise:9,angle:-3},{pitch:35,yaw:52,size:.89,x:.48,y:.52,angle:4,shadow:.61,distance:8}]){
  const first=capture(cube,'UFR',cfg),second=capture(cube,'DLB',cfg);
  const result=mergeFaces(mergeFaces(blankFaces(cube),first.faces),second.faces);
  assert.equal(result,cube);assert.ok(validate(result).ok);
 }
});
test('an imported close-up can lose a few pixels of the plastic rim without losing stickers',()=>{
 const state=apply(HOME,parse('B R2 U D'));
 const image=render(state,'UFR',{size:.995,pitch:27,yaw:39,x:.498,side:480,distance:12,angle:4});
 const match=readFrame(image,true,null,true);
 assert.ok(match.steady);assert.deepEqual(match.views,image.views);
 assert.ok(match.points.flat().every(p=>p>=0&&p<=1));
});
test('a single face can fill in a missing scan; reject wrong centers and mirrored views',()=>{
 let state=blankFaces(cube);
 for(const f of 'FRBLUD'){
  const part=capture(cube,f,{size:.74,x:.54,y:.47,angle:3,noise:5});
  assert.ok(part.ok);state=mergeFaces(state,part.faces);
 }
 assert.equal(state,cube);
 const [u,f,r]=visible(cube,'UFR');
 assert.equal(orient([f],HOME,'R').ok,false);
 assert.equal(orient([u,r,f],HOME).ok,false);
 assert.equal(orient([u,r,r],HOME).ok,false);
 assert.equal(orient([u,r,'?????????'],HOME).ok,false);
 assert.equal(center(state,'F'),state[offset('F')+4]);
});
test('a few dark stickers stay unknown until the other faces can constrain them; never infer a center',()=>{
 const covered='?'+cube.slice(1);
 const one=readFrame(render(covered,'UFR'),true,null,true);
 assert.ok(!one.steady);assert.deepEqual(one.automatic,visible(covered,'UFR'));
 for(const missing of ['???'+cube.slice(3),cube.slice(0,4)+'?'+cube.slice(5)]){
   assert.equal(readFrame(render(missing,'UFR'),true,null,true).automatic,null);
 }
});
test('a printed logo on the middle of the white cap is not the center color',()=>{
 for(const ink of [[10,10,10],[20,95,180]]){
   const img=render(cube,'D'),n=img.width;
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){
     if(Math.hypot(x+.5-n/2,y+.5-n/2)<n*.065)img.data.set(ink,4*(x+y*n));
   }
   assert.deepEqual(readFrame(img,false,null,true).automatic,img.views);
 }
});
test('a smaller center cap with a dark rim still provides a clear inner sample',()=>{
 const img=render(cube,'R'),n=img.width;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const d=Math.max(Math.abs(x+.5-n/2),Math.abs(y+.5-n/2));
   if(d>n*.078&&d<n*.13)img.data.set([10,10,10],4*(x+y*n));
 }
 assert.deepEqual(readFrame(img,false,img.points).automatic,img.views);
});
test('uniform scenes, even white ones, do not count as captured faces',()=>{
 for(const level of [0,128,255]){
  const img=render(cube,'F');img.data.fill(level);
  assert.equal(readFrame(img,false).steady,false);
  assert.equal(readFrame(img,true).steady,false);
 }
});
test('live capture requires repeated consistent frames over time, never just a stale preview',()=>{
 const gate=new Stability();
 assert.ok(!gate.accept('a',0));assert.ok(!gate.accept('a',20));assert.ok(!gate.accept('a',40));
 assert.ok(!gate.accept('b',360));assert.ok(!gate.accept('b',530));assert.ok(!gate.accept('b',680));
 assert.ok(gate.accept('b',880));gate.reset();assert.ok(!gate.accept('b',900));
 assert.ok(!gate.accept('b',2800));assert.ok(!gate.accept(null,3200));assert.ok(!gate.accept('b',3500));
});
