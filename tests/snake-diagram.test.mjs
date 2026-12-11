import test from 'node:test';
import assert from 'node:assert/strict';
import {snakePosition} from '../src/features/mobile/route-diagram.js';
test('snake preserves travel order through alternating rows, including an incomplete row',()=>{
 assert.deepEqual(Array.from({length:8},(_,i)=>snakePosition(i,3)),[
 {row:0,column:0},{row:0,column:1},{row:0,column:2},
 {row:1,column:2},{row:1,column:1},{row:1,column:0},
 {row:2,column:0},{row:2,column:1}]);
 for(const columns of [3,4]) {
  const cells=Array.from({length:25},(_,i)=>snakePosition(i,columns));
  assert.equal(new Set(cells.map(c=>`${c.row},${c.column}`)).size,25);
  for(let i=1;i<cells.length;i++) assert.equal(Math.abs(cells[i].row-cells[i-1].row)+Math.abs(cells[i].column-cells[i-1].column),1);
 }
});
