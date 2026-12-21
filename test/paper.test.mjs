import test from "node:test";
import assert from "node:assert/strict";
import {inkPen} from "../public/inkpen.js";
import {unwrapProgram,parseScene} from "../studio.mjs";

test("clean provider wrapping without stripping a valid last brace",()=>{
  const code='if(first){s.x=3}';
  assert.equal(unwrapProgram(code),code);
  assert.equal(unwrapProgram(code+'}'),code);
  assert.equal(unwrapProgram(code+'"  }'),code);
  assert.equal(unwrapProgram(JSON.stringify("\n"+code).slice(1)+'}'),code);
  assert.equal(unwrapProgram("function(s,e,t,dt,ctx){"+code+"}"),code);
  assert.equal(parseScene('{"action":"build","caption":"test"}\n'+code+"</invoke>",{}).code,code);
});

test("the visible shadow must lie on the ray through the top",()=>{
  const s={sunX:200,sunY:100,rodX:500,rodH:150};
  function check(end){
    const pen=inkPen({});
    pen.tools.circle(200,100,25);
    pen.tools.line(500,500,500,350,6);
    pen.tools.line(500,500,end,500,8);
    pen.checkProjection(s);
  }
  assert.throws(()=>check(320),/Shadow error/);
  assert.throws(()=>check(780),/Shadow error/);
  check(680);
});
test("slider follows drag, clamps at ends and releases",()=>{
  const state={};
  const value=(type,x)=>inkPen({},state,{type,x,y:200}).tools.slider("wind",100,900,200,150);
  assert.equal(value("tick"),150);
  assert.equal(value("down",150),150);
  assert.equal(value("move",660),660);
  assert.equal(value("up",990),900);
  assert.equal(value("move",400),900);
});
test("ink replay draws one and two full sine cycles in equal widths",()=>{
  for(const cycles of [1,2]){
    const points=[];
    const ctx=new Proxy({lineTo:(x,y)=>points.push([x,y])},{get:(obj,k)=>obj[k]||(()=>{})});
    const pen=inkPen(ctx);
    pen.tools.wave(50,200,320,40,cycles);
    pen.paint(1);
    const sign=points.map(([,y])=>y-200).filter(v=>Math.abs(v)>1e-6).map(Math.sign);
    assert.equal(sign.filter((v,i)=>v!==sign[i-1]).length,2*cycles);
    assert.equal(points.at(-1)[0],370);
  }
});
