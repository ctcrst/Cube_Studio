import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from 'cubejs/lib/cube.js';
import { FACES, HOME, cells, parse, turn, apply, inverse, scramble, normalized, isSolved } from '../src/core.js';

test('all 54 addresses agree with the six face grids, including the back and bottom', () => {
  assert.equal(new Set(cells.map(({p,n})=>`${p}|${n}`)).size,54);
  assert.deepEqual(cells[0].p,[-1,1,-1]);
  assert.deepEqual(cells[27].p,[-1,-1,1]);
  assert.deepEqual(cells[45].p,[1,1,-1]);
  assert.equal(HOME,new Cube().asString());
});
test('layer and slice turns follow Singmaster conventions and never lose orientation', () => {
  let state=HOME;
  const c = new Cube();
  const list=parse("R U R’ U′F2 D L B' M E' S2",true);
  for (const m of list) {
    c.move(m); state=turn(state,m);
    assert.equal(state,c.asString(),m);
    assert.equal(turn(turn(state,m),inverse(m)),state);
  }
  assert.equal(apply(state,list.toReversed().map(inverse)),HOME);
  assert.equal(isSolved(apply(HOME,parse("R M' L'",true))),true);
  assert.equal(normalized(state).split('').filter((x,i)=>i%9===4).join(''),FACES);
});
test('strict input and playable randomized lengths',()=>{
  for(const x of ["U3", "F''", 'abc',"M", '1', 'R2′', '<script>']) assert.throws(()=>parse(x));
  for(const n of [3,8,15,25,80]){
    const a=scramble(n);
    assert.equal(a.length,n);
    assert.ok(a.every((m,i)=>!i||a[i-1][0]!==m[0]));
    assert.equal(apply(HOME,a),new Cube().move(a.join(' ')).asString());
    assert.ok(!isSolved(apply(HOME,a)));
  }
});
