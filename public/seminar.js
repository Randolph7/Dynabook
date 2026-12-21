import {chemistry} from "./solubility.js";
import {rome} from "./rome.js";

export function mount(key,ctx){
  const {$,say}=ctx;
  const storage="dynabook.lesson."+key;
  const state=JSON.parse(localStorage.getItem(storage)||"null") || {page:0,ink:[[],[],[],[],[]]};
  const save=()=>localStorage.setItem(storage,JSON.stringify(state));
  function render(){
    const page=state.page;
    const lesson=(key==="chemistry"?chemistry:rome)({...ctx,state,save,render});
    $("board").innerHTML=`<section class="sheet"><h2>${lesson.title}</h2>${lesson.html}
      <div class="writing"><div><strong>${lesson.prompt}</strong><button id="erase">${say("撤一笔","Undo stroke")}</button></div>
      <canvas class="hand" id="hand" aria-label="${say("手写区","Handwriting area")}"></canvas></div></section>`;
    $("notes").innerHTML=`<small>0${page+1} / 05</small><p class="lead">${lesson.guide}</p><p>${lesson.explain}</p>`;
    $("controls").innerHTML=`<div class="row"><button id="prev" ${page===0?"disabled":""}>${say("上一页","Back")}</button>
      <button class="primary" id="next">${page===4?say("打印笔记","Print notes"):say("下一页","Next")}</button></div>
      <small>${say("笔迹保存在这台设备的浏览器中。","Handwriting is saved in this browser.")}</small>
      <button id="restart">${say("回到第一页","First page")}</button>`;
    const go=i=>{state.page=i;save();render();window.scrollTo(0,0)};
    $("prev").onclick=()=>go(page-1);
    $("next").onclick=()=>page===4?window.print():go(page+1);
    $("restart").onclick=()=>go(0);
    const ink=state.ink[page];
    const redraw=paper($("hand"),ink,save);
    $("erase").onclick=()=>{ink.pop();save();redraw()};
    document.querySelectorAll("[data-hand]").forEach(el=>paper(el,state.ink[+el.dataset.hand]));
    lesson.init?.();
  }
  render();
}

// Notes remain paths in notebook coordinates, independent of screen orientation.
function paper(canvas,ink,save){
  canvas.width=1600;canvas.height=320;
  const c=canvas.getContext("2d");
  c.lineWidth=5;c.strokeStyle="#20242a";c.lineJoin=c.lineCap="round";
  function draw(){
    c.clearRect(0,0,1600,320);
    for(const stroke of ink){
      c.beginPath();
      for(const pt of stroke)c.lineTo(...pt);
      c.lineTo(stroke.at(-1)[0]+.1,stroke.at(-1)[1]);
      c.stroke();
    }
  }
  draw();
  if(!save)return;
  let id=null;
  function append(e){
    if(e.pointerId!==id)return;
    const b=canvas.getBoundingClientRect();
    ink.at(-1).push([Math.round(1600*(e.clientX-b.left)/b.width),Math.round(320*(e.clientY-b.top)/b.height)]);
    draw();
  }
  canvas.onpointerdown=e=>{
    if(id!==null||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);id=e.pointerId;ink.push([]);append(e);
  };
  canvas.onpointermove=append;
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(id===e.pointerId){id=null;save()}
  };
  return draw;
}
