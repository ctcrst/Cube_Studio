import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME,apply,parse} from '../src/core.js';
import {validate,blankFaces} from '../src/scan.js';
import {render} from './camera-fixtures.mjs';
import {readFrame,orient,mergeFaces,Stability} from '../src/vision.js';

const cube=apply(HOME,parse("F' U2 R D B L F2 L' R D2 R U' B2"));
const custom=apply(cube,parse('E S',true));
function capture(s,settings={},manual=false){
 let state=blankFaces(s);
 for(const face of 'FRBLUD'){
  const img=render(s,face,settings);
  const result=readFrame(img,manual?img.points:null);
  assert.equal(result.view,img.view,face+' '+JSON.stringify(settings));
  assert.ok(result.steady,face+' not confident: '+result.reason);
  const part=orient(result.view,s,face);assert.ok(part.ok);
  state=mergeFaces(state,{[face]:part.view});
 }
 return state;
}
test('manually aligned faces preserve perspective, custom centers and every edge direction',()=>{
 for(const s of [cube,custom,HOME]){
  assert.equal(capture(s,{pitch:18,yaw:25,angle:5,distance:8,noise:8},true),s);
 }
});
test('automatic grid fitting and color sampling tolerate perspective, lighting and offset',()=>{
 for(const cfg of [{},{pitch:7,yaw:9,size:.75,x:.54,noise:9,angle:-3},{pitch:10,yaw:-8,size:.86,x:.48,y:.52,angle:4,shadow:.61,distance:8}]){
  const result=capture(cube,cfg);
  assert.equal(result,cube);assert.ok(validate(result).ok);
 }
});
test('an imported close-up can lose a few pixels of the plastic rim without losing stickers',()=>{
 const state=apply(HOME,parse('B R2 U D'));
 const image=render(state,'L',{size:.995,x:.498,side:480,angle:2});
 const match=readFrame(image,null,true);
 assert.ok(match.steady);assert.equal(match.view,image.view);
 assert.ok(match.points.flat().every(p=>p>=0&&p<=1));
});
test('reject wrong or missing centers and never treat multiple faces as one',()=>{
 const {view}=render(cube,'F');
 assert.equal(orient(view,HOME,'R').ok,false);
 assert.equal(orient('?????????',HOME,'F').ok,false);
 assert.equal(orient(view.repeat(3),HOME,'F').ok,false);
});
test('a few dark stickers stay unknown until the other faces can constrain them; never infer a center',()=>{
 const covered='?'+cube.slice(1);
 const one=readFrame(render(covered,'U'),null,true);
 assert.ok(!one.steady);assert.equal(one.automatic,covered.slice(0,9));
 for(const missing of ['???'+cube.slice(3),cube.slice(0,4)+'?'+cube.slice(5)]){
   assert.equal(readFrame(render(missing,'U'),null,true).automatic,null);
 }
});
test('a printed logo on the middle of the white cap is not the center color',()=>{
 for(const ink of [[10,10,10],[20,95,180]]){
   const img=render(cube,'D'),n=img.width;
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){
     if(Math.hypot(x+.5-n/2,y+.5-n/2)<n*.065)img.data.set(ink,4*(x+y*n));
   }
   assert.equal(readFrame(img,null,true).automatic,img.view);
 }
});
test('a smaller center cap with a dark rim still provides a clear inner sample',()=>{
 const img=render(cube,'R'),n=img.width;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const d=Math.max(Math.abs(x+.5-n/2),Math.abs(y+.5-n/2));
   if(d>n*.078&&d<n*.13)img.data.set([10,10,10],4*(x+y*n));
 }
 assert.equal(readFrame(img,img.points).automatic,img.view);
});
test('uniform scenes, even white ones, do not count as captured faces',()=>{
 for(const level of [0,128,255]){
  const img=render(cube,'F');img.data.fill(level);
  assert.equal(readFrame(img).steady,false);
  assert.equal(readFrame(img,null,true).steady,false);
 }
});
test('live capture requires repeated consistent frames over time, never just a stale preview',()=>{
 const gate=new Stability();
 assert.ok(!gate.accept('a',0));assert.ok(!gate.accept('a',20));assert.ok(!gate.accept('a',40));
 assert.ok(!gate.accept('b',360));assert.ok(!gate.accept('b',530));assert.ok(!gate.accept('b',680));
 assert.ok(gate.accept('b',880));gate.reset();assert.ok(!gate.accept('b',900));
 assert.ok(!gate.accept('b',2800));assert.ok(!gate.accept(null,3200));assert.ok(!gate.accept('b',3500));
});
