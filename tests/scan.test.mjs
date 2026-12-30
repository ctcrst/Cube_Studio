import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from 'cubejs/lib/cube.js';
import {HOME,FACES,apply,parse,normalized} from '../src/core.js';
import {validate,rotateGrid,repairOrientations,blankFaces,completeScan} from '../src/scan.js';

function cycle(s,...indices) {
  const a=[...s];
  indices.forEach((i,k)=>a[i]=s[indices[(k+1)%indices.length]]);
  return a.join('');
}
test('physical input: blanks, center differences, counts and impossible pieces',()=>{
  assert.equal(validate(blankFaces()).code,'blank');
  assert.equal(validate(cycle(HOME,4,10)).code,'center');
  assert.equal(validate(HOME.replace('U','D')).code,'count');
  assert.equal(validate(cycle(HOME,5,28)).code,'piece');
  assert.equal(validate(cycle(HOME,5,10)).code,'flip');
  assert.equal(validate(cycle(HOME,8,9,20)).code,'twist');
  assert.equal(validate(cycle(HOME,10,19)).code,'parity');
  assert.equal(validate(cycle(HOME,9,20)).code,'piece');
  assert.equal(validate(HOME).ok,true);
});
test('nonstandard center schemes and whole reorientations normalize safely',()=>{
  for(let i=0;i<200;i++){
    const s=Cube.random().asString();
    const remapped=[...s].map(c=>'RULFDB'[FACES.indexOf(c)]).join('');
    assert.equal(normalized(remapped),s);
    assert.ok(validate(remapped).ok);
    assert.ok(validate(apply(s,parse("M E S'",true))).ok);
  }
});
test('face rotation suggestions restore exact original without recoloring',()=>{
  const s=apply(HOME,parse("R U F2 L' D B2 F' U2 R L2 D2 R' U F U2"));
  const bad=rotateGrid(rotateGrid(s,'U',1),'B',3);
  assert.ok(!validate(bad).ok);
  assert.equal(rotateGrid(rotateGrid(bad,'U',3),'B',1),s);
  const repairs=repairOrientations(bad);
  assert.ok(repairs.some(p=>p.state===s && p.changes.length===2));
  assert.ok(repairs.every(p=>validate(p.state).ok));
  assert.deepEqual(repairOrientations(cycle(HOME,5,10)),[]);
});
test('stop scanning at five faces only if the sixth has exactly one legal completion',()=>{
  const omit=(s,f)=>[...s].map((c,i)=>HOME[i]===f&&i%9!==4?'?':c).join('');
  const unique=apply(HOME,parse('R F2'));
  const ambiguous=apply(HOME,parse('R F B L2 U R L D R2 B L'));
  assert.equal(completeScan(omit(unique,'D')),unique);
  assert.equal(completeScan(omit(ambiguous,'D')),null);
  assert.equal(completeScan(omit(cycle(HOME,5,10),'D')),null,'a flipped edge cannot be hidden by adding eight yellow or white tiles');
  assert.equal(completeScan(blankFaces()),null);
  assert.equal(completeScan('?'+ambiguous.slice(1)),ambiguous);
  const recolored=[...unique].map(c=>'RULFDB'[FACES.indexOf(c)]).join('');
  assert.equal(completeScan(omit(recolored,'D')),recolored);
  for(let i=0;i<20;i++){
    const s=Cube.random().asString();
    for(const f of FACES){const result=completeScan(omit(s,f));assert.ok(result===null||result===s)}
  }
});
