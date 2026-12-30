import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {speakHold,speakComplete,speaking,stopVoice} from '../src/scan-voice.js';

test('speak front then up for all six original holds, followed by completion',async()=>{
  const clips=[],tones=[];
  globalThis.document={hidden:false};
  globalThis.SCAN_VOICE=(await readFile('src/scan-voice.mp3')).toString('base64');
  globalThis.AudioContext=class{
    state='running';currentTime=0;
    decodeAudioData(){return Promise.resolve({})}
    createGain(){return {connect(){},gain:{setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}}}
    createBufferSource(){return {connect:x=>x,start:(_,offset,duration)=>clips.push([Math.round(offset*10),duration]),stop(){},context:this}}
    createOscillator(){return {connect:x=>x,frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},start:t=>tones.push(t),stop(){},context:this}}
  };
  const pending=speakHold('F','U',{voice:true,accepted:false});
  assert.ok(speaking(),'reserve the instruction before asynchronous audio setup');
  stopVoice();await pending;
  assert.ok(!speaking(),'a cancelled prompt must not delay the scan');
  for(const [f,up] of ['FU','RU','BU','LU','UB','DF'])await speakHold(f,up,{voice:true,accepted:f!=='F'});
  await speakComplete(true);stopVoice();
  assert.deepEqual(clips,[2,6,1,6,5,6,4,6,0,11,3,8,12].map(i=>[14*i,1.4]));
  assert.equal(tones.length,7);
});
