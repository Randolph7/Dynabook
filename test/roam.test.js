import test from "node:test";
import assert from "node:assert/strict";
import { echo, extend, glyphRuns, place, localAction, validAction, repeats } from "../public/roam.js";

test("pen order preserves character components across a line wrap", () => {
  const boxes = [[100,20,12,46],[125,22,24,38],[180,19,45,54],[105,108,38,55]];
  assert.deepEqual(glyphRuns(boxes).map(r => r.indices),[[0,1],[2],[3]]);
});

test("only idle may wait, and classroom commands cannot execute", () => {
  assert.ok(validAction({tool:"wait"},"idle",false));
  for (const action of [{tool:"wait"},{op:"newpage"},{tool:"plan"},{tool:"write",text:"x".repeat(97),side:"left"},
    {tool:"echo",transform:"flip",side:"above"},{tool:"sketch",side:"below",lines:[[[0,0],[101,2]]]}])
    assert.equal(validAction(action,"ask",false),false);
});

test("a changed position alone does not count as a remix", () => {
  const a = {tool:"write",text:"风从哪里来",side:"left"};
  assert.ok(repeats({...a,side:"below"},a));
  assert.ok(!repeats({...a,text:"风停了"},a));
});

test("local improvisation always fits the same tool contract", () => {
  for (const value of [0,.4,.9]) for (const canEcho of [true,false]) {
    const action = localAction([10,10,100,40],canEcho,null,()=>value);
    assert.ok(validAction(action,"ask",canEcho));
  }
});

test("echo leaves original points intact, extension starts on the pen and stops for obstacles", () => {
  const s = {pts:[[100,100],[200,150]]};
  assert.deepEqual(echo([s],[100,100,100,50],"mirror"),[[[100,0],[0,50]]]);
  assert.deepEqual(s.pts,[[100,100],[200,150]]);
  assert.deepEqual(extend(s,"wave","right",[])[0],[200,150,.5]);
  assert.equal(extend(s,"wave","right",[[225,20,100,300]]),null);
});

test("edge placements stay on paper and dense pages can decline a draft", () => {
  const anchor = [1100,600,98,100];
  const [x,y] = place(anchor,100,100,"right",[anchor]);
  assert.ok(x>=20 && x+100<=1180 && y>=20 && y+100<=1580);
  assert.ok(x+100<1100 || y+100<600 || y>700);
  assert.equal(place(anchor,100,100,"right",[[0,0,1200,1600]]),null);
});
