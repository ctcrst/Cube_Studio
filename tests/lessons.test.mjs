import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from 'cubejs/lib/cube.js';
import { HOME,apply,parse,scramble,normalized,isSolved,invert } from '../src/core.js';
import { lessons, formulas, teach, stageDone, sampleFor } from '../src/lessons.js';

function independentlySolved(c,stage){
  const edges=(start,end)=>c.ep.every((a,i)=>i<start||i>=end||(a===i&&!c.eo[i]));
  return edges(4,8) && (stage<1||c.cp.every((a,i)=>i<4||(a===i&&!c.co[i]))) &&
    (stage<2||edges(8,12)) && (stage<3||c.eo.every(x=>!x)) &&
    (stage<4||c.co.every(x=>!x)) && (stage<5||c.cp.every((a,i)=>a===i)) && (stage<6||edges(0,4));
}
function prove(s){
  const seq=teach(s);
  for(const [idx,b] of seq.entries()){
    const before=Cube.fromString(normalized(s));
    assert.ok(!independentlySolved(before,b.stage));
    assert.ok(b.stage>=0&&b.stage<7&&b.moves.length);
    assert.ok(b.title&&b.why);
    assert.ok(b.moves.every((m,i,a)=>!i||a[i-1][0]!==m[0]),'remove adjacent moves on the same layer: '+b.moves.join(' '));
    s=apply(s,b.moves);
    const after=before.move(b.moves.join(' '));
    assert.equal(normalized(s),after.asString());
    if(b.stage!==seq[idx+1]?.stage) {
      assert.ok(independentlySolved(after,b.stage),b.title);
      assert.ok(stageDone(s,b.stage));
    }
  }
  assert.ok(isSolved(s));
  return seq.flatMap(b=>b.moves).length;
}
test('each lesson can be started independently with prerequisites already met',()=>{
  assert.equal(lessons.length,7);
  assert.deepEqual(teach(HOME),[]);
  lessons.forEach((lesson,i)=>{
    const s=sampleFor(i);
    assert.ok(!stageDone(s,i));
    if(i) assert.ok(stageDone(s,i-1));
    assert.equal(teach(s)[0].stage,i);
    prove(s);
  });
});
test('the seven lessons are one continuous solve, with visible intermediate goals',()=>{
  let s=sampleFor(0);
  for(let i=0;i<7;i++){
    assert.equal(sampleFor(i),s);
    const stage=teach(s).filter(b=>b.stage===i);
    assert.ok(stage.length>=(i<3?2:1));
    s=apply(s,stage.flatMap(b=>b.moves));
    assert.ok(stageDone(s,i));
    assert.equal(isSolved(s),i===6);
  }
});
test('formulas start from real cases and finish in the stated layer',()=>{
  assert.ok(formulas.length>=9);
  for(const {alg,stage} of formulas){
    const m=parse(alg),s=apply(HOME,invert(m));
    assert.ok(!stageDone(s,stage),alg);
    if(stage>0) assert.ok(stageDone(s,stage-1),alg);
    assert.equal(apply(s,m),HOME);
  }
});
test('all last-layer orientation patterns and corner permutations have valid teaching routes',()=>{
  for(let i=0;i<8;i++){
    const c=new Cube();c.eo.splice(0,3,i&1,(i>>1)&1,(i>>2)&1);
    c.eo[3]=(c.eo[0]+c.eo[1]+c.eo[2])%2;prove(c.asString());
  }
  for(let i=0;i<27;i++){
    const c=new Cube();c.co.splice(0,3,i%3,Math.floor(i/3)%3,Math.floor(i/9));
    c.co[3]=(6-c.co[0]-c.co[1]-c.co[2])%3;prove(c.asString());
  }
  let count=0;
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)for(let k=0;k<4;k++){
    const corners=[i,j,k,6-i-j-k];
    if(corners[3]<0||corners[3]>3||new Set(corners).size!==4)continue;
    const c=new Cube();c.cp.splice(0,4,...corners);
    c.ep.splice(0,4,...corners);prove(c.asString());count++;
  }
  assert.equal(count,24);
});
test('top-layer hints describe the actual starting pattern without asking for an extra setup turn',()=>{
  const c=new Cube();c.eo.splice(0,4,1,1,1,1);
  const [dot,second]=teach(c.asString());
  assert.match(dot.title,/点/);assert.doesNotMatch(dot.title,/一字|折角/);
  assert.match(second.title,/一字|折角/);
  c.eo.splice(0,4,1,0,1,0);const [line]=teach(c.asString());
  assert.match(line.why,/竖/);assert.doesNotMatch(line.why,/横放/);
  for(const i of [3,4,5,6]){
    const [group]=teach(sampleFor(i));
    assert.notEqual(group.why,lessons[i].why,`show a case-specific hint for ${i}`);
  }
});
test('all 12 legal last-edge permutations, including opposite swaps, keep the corners',()=>{
  let count=0;
  for(let i=0;i<4;i++) for(let j=0;j<4;j++) for(let k=0;k<4;k++){
    const a=[i,j,k,6-i-j-k];
    if(a[3]<0||a[3]>3||new Set(a).size<4) continue;
    if(a.reduce((s,n,h)=>s+a.slice(0,h).filter(x=>x>n).length,0)%2) continue;
    const c=new Cube(); c.ep.splice(0,4,...a); count++;
    prove(c.asString());
  }
  assert.equal(count,12);
});
test('layer solver: independent random states, slices, arbitrary center schemes and scrambles',()=>{
  const counts=[];
  for(let i=0;i<100;i++){
    let s=i%2 ? apply(HOME,scramble(25)) : Cube.random().asString();
    if(i%3===0) s=apply(s,parse("S' M E2",true));
    if(i%7===0) s=s.replace(/[RU]/g,m=>m==='R'?'U':'R');
    counts.push(prove(s));
  }
  console.log('teaching moves: min / mean / max',Math.min(...counts),counts.reduce((a,b)=>a+b)/counts.length,Math.max(...counts));
});
