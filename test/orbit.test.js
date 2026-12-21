import test from "node:test";
import assert from "node:assert/strict";
import {fly,velocity,penUnit,surface} from "../public/orbit.js";

test("a trailing arrowhead does not shorten the launch vector",()=>{
  assert.deepEqual(velocity([[200,300],[200+penUnit,302],[370,321]]),[1,0]);
  assert.deepEqual(velocity([[300,300],[98,300]]),[-1,0]);
  assert.equal(velocity([[3,4],[6,7]]),null);
});
test("short, orbital and escaping arrows produce different paths",()=>{
  const short=fly([.47,0]);
  assert.equal(short.kind,"hit");
  assert.ok(Math.abs(Math.hypot(...short.path.at(-1))-surface)<1e-8);
  assert.equal(fly([1.08,0]).kind,"ellipse");
  assert.equal(fly([1.35,0]).kind,"wide");
  assert.equal(fly([Math.SQRT2,0]).kind,"escape");
  assert.equal(fly([0,1.6]).kind,"hit");
});
test("a circular shot closes and stays at the launch radius",()=>{
  for(const v of [-1,1]){
    const shot=fly([v,0]);
    assert.equal(shot.kind,"circle");
    assert.ok(shot.path.every(p=>Math.abs(Math.hypot(...p)-1)<1e-5));
    const [x,y]=shot.path.at(-1);
    assert.ok(Math.hypot(x,y+1)<.00005);
  }
});
test("gravity toggle preserves the initial vector and removes curvature",()=>{
  const shot=fly([1,0],false);
  assert.equal(shot.kind,"straight");
  assert.ok(shot.path.every(([x,y])=>y===-1 && x>=0));
  assert.equal(fly([0,1],false).kind,"hit");
});
