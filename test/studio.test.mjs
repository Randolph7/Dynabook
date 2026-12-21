import {test} from "node:test";
import assert from "node:assert/strict";
import {parseScene,demoScene} from "../studio.mjs";

const header={action:"build",caption:"拖动试试 }",title:"变化"};
const js="if(first){s.x=10}\nctx.fillRect(s.x,0,1,1);";
test("studio reads multiline metadata and strips provider fences",()=>{
  const fenced=["```json",JSON.stringify(header,null,2),"```","```js",js,"```"].join("\n");
  assert.equal(parseScene(fenced,{}).code,js);
  assert.equal(parseScene(JSON.stringify(header)+"\n"+js+"]<]minimax[>[</input>",{}).code,js);
  assert.equal(parseScene(JSON.stringify({...header,code:js}),{}).code,js);
});
test("studio requires code to start and to recover from an error",()=>{
  const keep=JSON.stringify({action:"keep",caption:"继续"});
  for(const text of ["",keep,"bad",JSON.stringify(header)])assert.equal(parseScene(text,{}).action,"retry");
  const scene={code:js};
  assert.equal(parseScene(keep,{scene,phase:"review"}).action,"keep");
  assert.equal(parseScene(keep,{scene,phase:"repair"}).action,"retry");
});
test("mock goes through the same build and review contract",()=>{
  const scene=demoScene({});
  assert.equal(scene.action,"build");
  assert.equal(demoScene({phase:"review",scene}).action,"keep");
});
test("only four on-canvas coordinates can drive the isolated interaction test",()=>{
  const parse=probe=>parseScene(JSON.stringify({...header,probe})+"\n"+js,{}).probe;
  assert.deepEqual(parse([0,0,1000,620]),[0,0,1000,620]);
  for(const invalid of [[0,0,1001,0],[0,-1,0,0],["1",2,3,4],[0,0]])assert.equal(parse(invalid),null);
});
