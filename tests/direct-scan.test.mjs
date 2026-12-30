import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME,apply,parse,topFace} from '../src/core.js';
import {rotateGrid} from '../src/scan.js';
import {DirectScan} from '../src/direct-scan.js';
import {render} from './camera-fixtures.mjs';

const cube=apply(HOME,parse("R U F2 L' D B2 F' U2 R L2 D2 R' U F U2"));
const right=apply(HOME,['R']),left=apply(HOME,["L'"]);
function hold(scan,s,f,t){
  const frame=render(s,f,{side:240,size:.76,angle:2});
  for(const dt of [0,150,300])assert.ok(!scan.read(frame,t+dt).captured);
  return scan.read(frame,t+450);
}
function six(scan,s){
  for(const [i,pose] of ['FU','RU','BU','LU','UB','DF'].entries()){
    const f=scan.target;
    assert.equal(f+topFace[f],pose);
    // No images from the turn, and no time constraint between holds.
    const shot=hold(scan,s,f,i*15000);
    assert.equal(shot.captured,f);
    assert.equal(scan.count,i+1);
    if(i===5)return shot.state;
    assert.ok(!shot.state,'never skip the sixth hold');
    scan.pause();
  }
}
test('directed stills distinguish right and left turns without tracking motion',()=>{
  const scan=new DirectScan();
  for(const s of [cube,right,left,HOME]){
    scan.reset();assert.equal(six(scan,s),s);
  }
});
test('wrong centre, obscured sticker, pause and speech cannot advance a hold',()=>{
  const scan=new DirectScan();
  assert.ok(!hold(scan,cube,'R',0).captured);
  assert.ok(!hold(scan,cube.slice(0,18)+'?'+cube.slice(19),'F',1000).captured);
  const frame=render(cube,'F');
  for(const t of [2000,2200,2400,2600])assert.ok(!scan.read(frame,t,false).captured);
  scan.pause();assert.equal(scan.count,0);assert.equal(hold(scan,cube,'F',2700).captured,'F');
  assert.ok(!hold(scan,cube,'F',3400).captured);
});
test('conflicting faces lead to an instructed rescan, not a colour choice or an arbitrary solution',()=>{
  for(const [s,bad,f] of [[right,rotateGrid(right,'U'),'U'],[cube,cube.slice(0,18)+'L'+cube.slice(19),'F']]){
    const scan=new DirectScan();
    assert.ok(!six(scan,bad));assert.equal(scan.target,f);assert.ok(scan.retry);
    assert.equal(hold(scan,s,f,90000).state,s);
  }
});
test('the last face still in view cannot consume its own retake',()=>{
  const bad=rotateGrid(cube,'D');
  for(const leave of [false,true]){
    const scan=new DirectScan();
    assert.ok(!six(scan,bad));assert.equal(scan.target,'D');
    const repeated=hold(scan,bad,'D',76000);
    assert.ok(!repeated.captured);assert.match(repeated.reason,/移开.*对准/);
    assert.equal(scan.target,'D');
    if(leave){
      assert.ok(!hold(scan,cube,'B',77000).captured);
      assert.equal(hold(scan,bad,'D',78000).captured,'D');
      assert.notEqual(scan.target,'D');
    }else assert.equal(hold(scan,cube,'D',77000).state,cube);
  }
});
test('persistent conflicts stop after one pass of retakes and restart with an empty scan',()=>{
  const scan=new DirectScan(),bad=rotateGrid(right,'U');
  assert.ok(!six(scan,bad));
  const retaken=new Set();
  for(let i=0;i<6;i++){
    const f=scan.target;
    assert.ok(!retaken.has(f));retaken.add(f);
    const result=hold(scan,bad,f,90000+i*1000);
    assert.ok(!result.state);assert.equal(!!result.restart,i===5);
  }
  scan.reset();assert.equal(scan.count,0);assert.equal(six(scan,cube),cube);
});
