import test from 'node:test';
import assert from 'node:assert/strict';
import {Transport} from '../src/player.js';
import {Tape} from '../src/tape.js';
import {HOME} from '../src/core.js';

test('rewind highlights the move being undone, even at a group boundary',()=>{
  const tape=new Tape(HOME,[{moves:['R']},{moves:['U','F']}]);
  const p=new Transport(tape,{frame:()=>{},change:()=>{},schedule:()=>1,cancel:()=>{},now:()=>0});
  p.seek(3);p.play(-1);
  assert.equal(p.actionIndex,2);
  p.pause();p.seek(1);p.step(-1);p.tick(100);p.pause();
  assert.equal(p.actionIndex,0);assert.equal(p.block,tape.blocks[0]);
  p.seek(1);assert.equal(p.actionIndex,1);assert.equal(p.block,tape.blocks[1]);
});

test('changing speed or pausing a single step does not start continuous playback',()=>{
  const tape=new Tape(HOME,[{moves:['U','R','F']}]);
  const p=new Transport(tape,{frame:()=>{},change:()=>{},schedule:()=>1,cancel:()=>{},now:()=>0});
  p.step(1);p.tick(60);p.pause();p.speed=4;p.resume();p.tick(110);
  assert.equal(p.pos,1);assert.equal(p.running,false);
  p.seek(0);p.resume();p.tick(160);p.tick(320);p.tick(480);p.tick(640);
  assert.equal(p.pos,3);assert.equal(p.running,false);
});

test('pausing rewind exactly on a snapshot preserves direction, finishing clears it',()=>{
  const tape=new Tape(HOME,[{moves:['R','U','D','L']}]);
  const p=new Transport(tape,{frame:()=>{},change:()=>{},schedule:()=>1,cancel:()=>{},now:()=>0});
  p.seek(3);p.play(-1);p.speed=2;
  for(const t of [82.5,165,247.5,330])p.tick(t);
  assert.equal(p.cursor,2);p.pause();p.speed=4;p.resume();
  assert.equal(p.dir,-1);
  for(const t of [120,240,360])p.tick(t);
  assert.equal(p.pos,0);assert.equal(p.running,false);
  p.resume();assert.equal(p.dir,1);
});

test('looping a group never escapes its start/end boundary',()=>{
  const tape=new Tape(HOME,[{moves:['F']},{moves:['R','U']},{moves:['R2']}]);
  let now=0;
  const p=new Transport(tape,{frame:()=>{},change:()=>{},schedule:()=>1,cancel:()=>{},now:()=>now});
  p.speed=4;p.repeatBlock(tape.blocks[1]);
  for(let i=0;i<30;i++){
    now+=100;p.tick(now);assert.ok(p.running&&p.pos>=1&&p.pos<=3);
    assert.equal(p.block,tape.blocks[1]);
  }
  p.seek(4);assert.equal(p.loop,false);
});

test('selecting the next block at a shared boundary exits the previous loop',()=>{
  const tape=new Tape(HOME,[{moves:['F']},{moves:['R','U']}]);
  const p=new Transport(tape,{frame:()=>{},change:()=>{},schedule:()=>1,cancel:()=>{},now:()=>0});
  p.repeatBlock(tape.blocks[0]);p.seek(tape.blocks[1].start);p.resume();
  assert.equal(p.block,tape.blocks[1]);assert.equal(p.loop,false);assert.equal(p.range,null);
  assert.equal(p.pos,1);assert.equal(p.end,3);
});

test('single-move loops show the completed pose before replaying and can stop there',()=>{
  const tape=new Tape(HOME,[{moves:['R2']},{moves:['U']}]);
  let now=0;
  const shown=[];
  const p=new Transport(tape,{frame:()=>{},change:()=>shown.push(p.pos),schedule:()=>1,cancel:()=>{},now:()=>now});
  const tick=ms=>{now+=ms;p.tick(now)};
  p.speed=4;p.repeatBlock(tape.blocks[0]);
  tick(125);tick(125);
  assert.equal(shown.at(-1),1);assert.equal(p.state,tape.states[1]);assert.equal(p.block,tape.blocks[0]);
  tick(140);assert.equal(p.pos,1);
  for(let i=0;i<8&&p.pos===1;i++)tick(100);
  assert.equal(p.pos,0);assert.equal(shown.at(-1),0);
  tick(125);tick(125);p.loop=false;tick(100);
  assert.equal(p.pos,1);assert.ok(!p.running);
});

test('pause mid-turn, reverse from that pose, seek, step, loop and change speed',()=>{
  const tape=new Tape(HOME,[{moves:['R','U',"F'",'F2']}]);
  let frac=0,clock=0,draws=0;
  const t=new Transport(tape,{frame:(s,m,n)=>{frac=n;draws++},schedule:()=>1,cancel:()=>{},now:()=>clock,change:()=>{}});
  const tick=ms=>{clock+=ms;t.tick(clock)};
  t.play(1);tick(120);assert.ok(frac>0&&frac<1);
  const before=frac;t.pause();tick(1000);assert.equal(frac,before);
  t.play(-1);tick(500);assert.equal(t.pos,0);assert.equal(t.running,false);
  t.seek(2);assert.equal(t.state,tape.states[2]);
  t.step(-1);for(let i=0;i<8;i++)tick(100);
  assert.equal(t.pos,1);assert.equal(t.running,false);
  t.loop=true;t.seek(3);t.speed=4;t.play(1);
  for(let i=0;i<16;i++)tick(100);
  assert.ok(t.running&&t.actionIndex<4);t.loop=false;
  for(let i=0;i<14;i++)tick(100);
  assert.equal(t.state,tape.states[4]);assert.ok(!t.running&&draws>4);
});
