import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from 'cubejs/lib/cube.js';
import {HOME,FACES,apply,parse,normalized} from '../src/core.js';
import {validate,rotateGrid,repairOrientations,blankFaces,completeScan,scanCandidates} from '../src/scan.js';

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
test('a conflict describes the current net and the observed colours, not the cube itself',()=>{
  const bad=cycle(apply(HOME,parse('R U F B D')),0,3);
  assert.deepEqual(repairOrientations(bad),[]);
  assert.match(validate(bad).message,/当前拼法.*上左后角块.*黄、黄、橙.*重复/);
  const other=[...bad].map(c=>'RULFDB'[FACES.indexOf(c)]).join('');
  assert.match(validate(other).message,/红、红、白/,'name the actual stickers even with a custom centre layout');
  assert.match(validate(cycle(HOME,5,39)).message,/橙、红.*相对色/);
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
test('a single shot can be rolled, but a three-face corner already fixes its axes',()=>{
  const s=apply(HOME,parse("R U F2 L' D B2 F' U2 R L2 D2 R' U F U2"));
  const bad=rotateGrid(s,'U');
  assert.deepEqual(repairOrientations(bad,'DLB'),[],'never rotate an anchored face');
  assert.deepEqual(repairOrientations(bad,''),[]);
  assert.deepEqual(repairOrientations(bad,'U'),[{state:s,changes:[{f:'U',n:3}]}]);
  assert.deepEqual(repairOrientations(s,FACES),[],'respect a correct hold');
  assert.deepEqual(repairOrientations(s.replace('U','D'),FACES),[],'never recolor a sticker');
});
test('if five photos conflict, only infer a completion shared by every possible alignment',()=>{
  const omit=s=>[...s].map((c,i)=>HOME[i]==='D'&&i%9!==4?'?':c).join('');
  const rolled=omit('FFURUBBFLRUDRRBBUDRFLUFUFDFBRBRDLRBLULDLLFFDDLDUDBBULR');
  const aligned='BRFFUFLBUBRRURUDBDFURDFFFULRRBBDRLLBULDLLFFDDUDLLBDRBU';
  assert.equal(completeScan(rolled),null);
  assert.equal(completeScan(rolled,'FRBLU'),aligned);
  assert.equal(completeScan(rolled,'FRBL'),null,'anchored top cannot rotate');
  const remap=s=>[...s].map(c=>'RULFDB'[FACES.indexOf(c)]||'?').join('');
  assert.equal(completeScan(remap(rolled),'FRBLU'),remap(aligned));
  const two=rotateGrid(apply(HOME,['R']),'U');
  assert.equal(completeScan(omit(two),'FRBLU'),null,'two consistent arrangements');
  const many=rotateGrid(apply(HOME,parse('R F B L2 U R L D R2 B L')),'U');
  assert.equal(completeScan(omit(many),'FRBLU'),null,'one orientation but multiple completions');
  assert.equal(completeScan('?'+rolled.slice(1),'FRBLU'),null,'stay within the eight-cell search limit');
});
test('an obscured sticker can leave distinct choices without changing an observed colour',()=>{
  const two=rotateGrid(apply(HOME,['R']),'U');
  const partial=two.slice(0,10)+'?'+two.slice(11);
  assert.deepEqual(scanCandidates(partial,'',13),[]);
  assert.equal(completeScan(partial,FACES),null);
  assert.deepEqual(new Set(scanCandidates(partial,FACES,13)),new Set([apply(HOME,['R']),apply(HOME,["L'"])]));
  const many=apply(HOME,parse('R F B L2 U R L D R2 B L'));
  const omit=[...many].map((c,i)=>HOME[i]==='D'&&i%9!==4?'?':c).join('');
  assert.equal(scanCandidates(omit,FACES,2).length,2);
  assert.deepEqual(scanCandidates(blankFaces(),FACES,13),[]);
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
