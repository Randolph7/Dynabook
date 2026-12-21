import test from "node:test";
import assert from "node:assert/strict";
import {chemistry} from "../public/mix.js";
import {historyLab} from "../public/timeline.js";

const en=(_,e)=>e;
const gesture=(lab,state,...points)=>lab.release(state,lab.start(state,points[0]),points);
const loop=(x,y)=>Array.from({length:17},(_,i)=>[x+31*Math.cos(i*Math.PI/8),y+31*Math.sin(i*Math.PI/8)]);
test("glasses work in either order and magnification follows contents",()=>{
 const lab=chemistry(en),s=lab.initial();
 gesture(lab,s,[457,70],[153,310]);
 gesture(lab,s,[153,70],[457,310]);
 assert.deepEqual(s.cups,[1,0]);
 gesture(lab,s,...loop(153,350));
 assert.equal(lab.ready(s),false);
 gesture(lab,s,...loop(457,350));
 assert.equal(lab.ready(s),true);
 gesture(lab,s,...loop(457,350));
 assert.equal(s.zoom,0);
 gesture(lab,s,[310,290],[310,290]);
 assert.equal(s.zoom,1);
 s.zoom=null;gesture(lab,s,...loop(153,275));
 assert.equal(s.zoom,2);
});
test("no adding a second material to an occupied glass",()=>{
 const lab=chemistry(en),s=lab.initial();
 gesture(lab,s,[153,70],[153,310]);gesture(lab,s,[457,70],[153,310]);
 assert.deepEqual(s.cups,[0,null]);
});
test("historical evidence survives revisiting dates and tracks only visited scenes",()=>{
 const lab=historyLab(en),s=lab.initial();
 gesture(lab,s,...loop(310,195));assert.equal(s.year,1);
 gesture(lab,s,...loop(310,195));assert.equal(s.scene,4);
 gesture(lab,s,[105,281],[265,218]);assert.equal(s.scene,5);
 assert.doesNotMatch(lab.summary(s),/At Actium/);
 for(const x of [385,539,231,539])gesture(lab,s,[77,525],[x,524]);
 gesture(lab,s,...loop(302,200));
 assert.equal(s.scene,6);
 assert.deepEqual(s.seen,[0,1,4,5,2,3,6]);
 assert.match(lab.summary(s),/Senate survived/);
});
