import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME,apply,turn,parse,inverse} from '../src/core.js';
import {teach} from '../src/lessons.js';
import {Tape,History} from '../src/tape.js';

test('scrub to every step in both directions with exact stage boundaries',()=>{
  const s=apply(HOME,parse("D' U B L2 R' B U2 F B2"));
  const t=new Tape(s,teach(s));
  assert.ok(t.length>0);
  for(let i=0;i<t.length;i++){
    const {state,move,block}=t.at(i);
    assert.equal(turn(state,move),t.at(i+1).state);
    assert.equal(turn(t.at(i+1).state,inverse(move)),state);
    assert.ok(block.start<=i&&block.end>i);
  }
  assert.equal(t.at(1e3).state,HOME);
  assert.equal(t.at(-333).state,s);
});
test('branch after undo forgets the old future, redo and restart stay exact',()=>{
  const h=new History(HOME);
  h.push('R');h.push('U');h.seek(1);
  assert.equal(h.state,turn(HOME,'R'));
  h.seek(2);assert.equal(h.state,apply(HOME,['R','U']));
  h.seek(1);h.push('D');
  assert.deepEqual(h.moves,['R','D']);
  assert.equal(h.state,apply(HOME,h.moves));
  h.seek(0);assert.equal(h.state,HOME);
});
