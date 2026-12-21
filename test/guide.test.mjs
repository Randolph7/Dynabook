import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync} from 'node:fs';
import {guides,matchGuide,pairValues,retrieve} from '../public/guide-data.js';
test("new notebook topic matching does not intercept unrelated questions",()=>{
  for(const [s,id] of [["万有引力","gravity"],["化学","chemistry"],["历史","history"],["凯撒死后为什么共和国没有恢复","history"],["中国近代历史",""],["化学反应速率",""],["波的干涉",""]])assert.equal(matchGuide(s),id);
});
test("each guided page has feedback, evidence and a reachable conclusion",()=>{
  for(const guide of Object.values(guides)){
    assert.ok(guide.reflect&&guide.summary&&guide.answer);
    guide.steps.forEach((step,i)=>{
      assert.equal(step.reply.length,step.choices.length);
      if(i)assert.ok(step.choices[step.correct]);
      if(step.labels)assert.equal(step.labels.length,step.observations.length);
      if(step.images){
        assert.equal(step.images.length,step.labels?.length||1);
        for(const key of step.images)assert.ok(existsSync(new URL("../public/rome/"+key+".png",import.meta.url)));
      }
    });
  }
});
test("force readouts use center distances and mass products",()=>{
  assert.deepEqual([0,1,2].map(i=>pairValues(1,i).force),[1,1/4,1/9]);
  assert.equal(pairValues(2,1).force,2);
  assert.equal(pairValues(3,0).force,.5);
});
test("local retrieval includes relevant constraints and distinct sources",()=>{
  assert.ok(retrieve(guides.gravity,"两颗星的力一样大，为什么运动会不一样？",2).some(d=>d.text.includes("加速度")));
  assert.ok(retrieve(guides.chemistry,"为什么刚搅拌时看不见油层？",2).some(d=>d.text.includes("油滴")));
  const refs=retrieve(guides.history,"为什么只知道凯撒遇刺的年份不够？",2).map(d=>d.ref);
  assert.equal(new Set(refs).size,3);
  assert.ok(refs.includes("S01"));
});
