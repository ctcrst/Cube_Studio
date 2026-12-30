import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME} from '../src/core.js';
import {History} from '../src/tape.js';
import {store} from '../src/ui.js';
import {restored,saveFree,loadScores,getSettings} from '../src/session.js';
import {savedPhysical} from '../src/physical.js';

test('ignore obsolete drafts and malformed resume positions, but keep the old chimes-only setting',t=>{
  for(const start of [{toString:null},[HOME],23,false]){
    t.mock.method(store,'load',key=>{
      assert.notEqual(key,'draft');
      return key==='physical'?{start}:key==='scanVoice'?false:{};
    });
    assert.equal(savedPhysical(),null);
    assert.equal(getSettings().scanVoice,false);
    assert.equal(getSettings().scanLesson,false);
    t.mock.restoreAll();
  }
});

test('long practice sessions reload at the exact position, including after undo',t=>{
  let saved;
  t.mock.method(store,'save',(key,value)=>{saved=structuredClone(value);return true});
  t.mock.method(store,'load',()=>saved);
  const history=new History(HOME);history.shuffle=[];
  for(let i=0;i<12001;i++)history.push(i%2?'L':'R');
  for(const pos of [12001,12000,1,0]){
    history.seek(pos);saveFree(history);const copy=restored(['B']);
    assert.equal(copy.state,history.state);
    if(pos){copy.seek(copy.pos-1);assert.equal(copy.state,history.states[pos-1]);copy.seek(copy.pos+1)}
    if(pos<history.moves.length){copy.seek(copy.pos+1);assert.equal(copy.state,history.states[pos+1])}
    assert.equal(history.pos,pos);
  }
});

test('long completed challenges survive reload without truncating the replay',t=>{
  const moves=[...Array(12000).fill('R'),"F'","U'"];
  const score={date:2000,ms:1000,scramble:['U','F'],moves};
  t.mock.method(store,'load',()=>[score,{...score,moves:['X']},{...score,moves:[]},{...score,moves:["F'"]}]);
  const saved=loadScores();assert.equal(saved.length,1);assert.deepEqual(saved[0],score);
});
