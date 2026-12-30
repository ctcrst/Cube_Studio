import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from 'cubejs/lib/cube.js';
import {apply,parse,HOME,isSolved} from '../src/core.js';
import {quickSolve} from '../src/quick.js';

test('short cases do not take a long detour',()=>{
  for(const t of ['',"F2", "R U'", "D R B L' U F2", "R U R' U'", "D2 U2 L2"]){
    const s=apply(HOME,parse(t)),m=quickSolve(s);
    assert.ok(m.length<=parse(t).length);
    assert.ok(isSolved(apply(s,m)));
  }
});
test('quick solve independent of scramble history',()=>{
  for(let i=0;i<8;i++){
    const s=apply(Cube.random().asString(),parse("E M'",true));
    const m=quickSolve(s);
    assert.ok(isSolved(apply(s,m)));
    assert.ok(m.length<=30);
  }
});
