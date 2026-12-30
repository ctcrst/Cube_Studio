import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME,COLORS,moves,center,cells,permutation,topFace,turns,apply,parse} from '../src/core.js';
import {handCue} from '../src/panels.js';

test('physical directions agree with the displacement of the front row / column in all four side turns',()=>{
  for(const m of moves){
    const f=m[0],line=handCue(HOME,m);
    if(turns(m)===2){assert.match(line,/半圈/);continue}
    if(f==='F'||f==='B'){
      assert.ok(line.includes(COLORS[center(HOME,f)]+'心'));
      assert.ok(line.includes(turns(m)===1?'顺时针':'逆时针'));
      continue;
    }
    const origin=cells[{R:23,L:21,U:19,D:25}[f]],target=cells[permutation(m).indexOf(origin.i)];
    assert.ok(line.includes('向'+{R:'右',L:'左',U:'上',D:'下'}[target.face]),`${m}: ${line}`);
  }
});

test('front and back cues use the actual centers instead of assuming blue/green',()=>{
  const s=apply(HOME,parse('M E',true));
  for(const f of 'FB'){
    assert.ok(handCue(s,f).includes(COLORS[center(s,f)]+'心'));
    assert.ok(handCue(s,f).includes(COLORS[center(s,topFace[f])]+'心'));
  }
});
