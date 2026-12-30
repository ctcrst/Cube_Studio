import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion,Euler} from 'three';
import {cells,permutation,parse,normal,HOME} from '../src/core.js';
import {pose,dragAxis,makeTile,makeCubies} from '../src/geometry.js';

test('each animated quarter and half turn lands on the exact address of all 54 facelets',()=>{
  for(const f of 'URFDLBMES')for(const m of [f,f+"'",f+'2']){
    const perm=permutation(m);
    for(const cell of cells){
      const {position,rotation}=pose(cell.p,m,1), target=cells[perm.indexOf(cell.i)];
      assert.ok(position.distanceTo(new Vector3(...target.p))<1e-6,m);
      assert.ok(new Vector3(...cell.n).applyQuaternion(rotation).distanceTo(new Vector3(...target.n))<1e-6,m);
    }
  }
});
test('dragging right column up gives R, upper row left gives U, including angled views',()=>{
  for(const angle of [0,.36,.71]){
    const q=new Quaternion().setFromEuler(new Euler(.32,-angle,0,'XYZ'));
    const project=p=>{const v=p.clone().applyQuaternion(q);return [v.x*71,-v.y*71]};
    const drag=(i,x,y)=>dragAxis(cells[i],[x,y],project).move;
    assert.equal(drag(23,1,-24),'R');
    assert.equal(drag(21,-1,-24),"L'");
    assert.equal(drag(19,-30,-3),'U');
    assert.equal(drag(22,0,21),'M');
    assert.equal(drag(25,30,1),'D');
  }
});
test('rounded tiles have finite normals, model has all external pieces and facelets',()=>{
  const g=makeTile(.9,.125);
  assert.ok(g.attributes.position.count>80);
  assert.ok(g.attributes.normal.array.every(Number.isFinite));
  const model=makeCubies();
  assert.equal(model.parts.length,26);
  assert.equal(model.tiles.length,54);
  assert.equal(model.shells?.count,26,'shells rendered in a single GPU batch');
  assert.equal(model.faces?.count,54,'caps rendered in a single GPU batch');
  assert.equal(new Set(model.tiles.map(t=>t.userData.cell.i)).size,54);
  for(const tile of model.tiles) assert.equal(tile.userData.cell.face,HOME[tile.userData.cell.i]);
});
