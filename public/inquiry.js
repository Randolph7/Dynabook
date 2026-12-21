import {paper,findings,paragraphs} from "./paper.js";
import {chemistry} from "./mix.js";
import {historyLab} from "./timeline.js";

export function explore({nb,endpoint,tr:t}){
 const $=id=>document.getElementById(id),en=nb.lang==="en";
 const lab=(nb.guide==="history"?historyLab:chemistry)(t);
 paper({nb,tr:t},lab.title,lab.name,lab.caption,lab.tools);
 const canvas=$("paper"),c=canvas.getContext("2d"),blue="#134eb1";
 let compact,state=nb.experiment||lab.initial(),ink=!!state.done,stroke,action,queue=Promise.resolve(),frame,progress=1,version=0;
 function save(){
  const body=JSON.stringify({experiment:state});
  $("status").textContent=t("保存中","Saving");
  queue=queue.then(async()=>{
   const r=await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body});
   if(!r.ok)throw Error();
   $("status").textContent=t("已保存","Saved")
  }).catch(()=>$("status").textContent=t("保存失败","Save failed"));
 }
 const line=(points,color="#151515",w=2,dash=[])=>{
  c.beginPath();for(const p of points)c.lineTo(...p);
  c.strokeStyle=color;c.lineWidth=w;c.setLineDash(dash);c.stroke();c.setLineDash([])
 };
 function label(str,x,y,size=20,color="#141414",align="center"){
  c.textAlign=align;c.font=size+"px 'Segoe Print', KaiTi, serif";c.fillStyle=color;c.fillText(str,x,y);c.textAlign="left"
 }
 function circle(x,y,r,fill="white",color="#141414",w=1.6){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();c.strokeStyle=color;c.lineWidth=w;c.stroke()
 }
 function draw(){
  c.clearRect(0,0,1060,1050);c.save();c.beginPath();c.rect(0,0,620,600);c.clip();
  lab.render(state,{c,line,label,circle,blue,stroke,action,progress,draw});
  for(const pts of state.notes||[])line(pts,blue,2.7);
  if(stroke)line(stroke,blue,2.7);
  c.restore();
  c.save();c.translate(...(compact?[32,636]:[649,66]));
  const width=compact?556:374;
  const [title,message]=lab.explain(state,progress);
  label(state.done?t("我的发现","What I discovered"):title,0,0,24,"#111","left");
  line([[0,15],[width,15]],"#444",1);
  const y=paragraphs(c,state.done?lab.summary(state):message,width,57,en);
  if(!compact&&!state.done&&y<400)lab.footer?.(state,{c,line,label,circle,blue});
  c.restore()
 }
 function resize(){
  compact=canvas.clientWidth<680;
  const d=canvas.clientWidth/(compact?620:1060)*Math.min(2,devicePixelRatio||1);
  canvas.width=Math.round(d*(compact?620:1060));canvas.height=Math.round(d*(compact?1040:600));
  c.setTransform(d,0,0,d,0,0);c.lineCap=c.lineJoin="round";draw()
 }
 function update(){
  $("undo").disabled=!state.notes?.length;
  $("pen").setAttribute("aria-pressed",String(ink));
  $("finish").disabled=!lab.ready(state);
  $("reply").toggleAttribute("data-turn",!!state.reply);$("reply").textContent=state.reply||"";
  findings(t,state.done);lab.controls(state,$);draw()
 }
 function commit(duration=0){
  version++;state.reply="";cancelAnimationFrame(frame);
  progress=duration?0:1;update();save();
  if(duration){
   const start=performance.now();
   function tick(now){progress=Math.min(1,(now-start)/duration);draw();if(progress<1)frame=requestAnimationFrame(tick)}
   frame=requestAnimationFrame(tick)
  }
 }
 function point(e){
  const r=canvas.getBoundingClientRect(),k=(compact?620:1060)/r.width;
  return [(e.clientX-r.left)*k,(e.clientY-r.top)*k]
 }
 canvas.onpointerdown=e=>{
  if(stroke||e.button!==0)return;
  const p=point(e);if(p[1]>600||p[0]>620)return;
  canvas.setPointerCapture(e.pointerId);stroke=[p];action=ink?"ink":lab.start(state,p);draw()
 };
 canvas.onpointermove=e=>{
  if(!stroke||!canvas.hasPointerCapture(e.pointerId))return;
  const p=point(e),last=stroke.at(-1);
  if(Math.hypot(p[0]-last[0],p[1]-last[1])<1.5||stroke.length>=1400)return;
  stroke.push(p);draw()
 };
 canvas.onpointercancel=()=>{stroke=null;draw()};
 canvas.onpointerup=e=>{
  if(!stroke||!canvas.hasPointerCapture(e.pointerId))return;
  const pts=stroke;stroke=null;pts.push(point(e));
  const duration=action==="ink"?null:lab.release(state,action,pts);
  if(duration==null){
   if(pts.length>2)state.notes=[...(state.notes||[]).slice(-49),pts];
   update();save()
  }else{
   state.done=false;commit(duration)
  }
 };
 $("pen").onclick=()=>{ink=!ink;update()};
 $("undo").onclick=()=>{state.notes.pop();update();save()};
 $("reset").onclick=()=>{state=lab.initial();ink=false;commit()};
 $("finish").onclick=()=>{state.done=!state.done;ink=state.done;update();save()};
 lab.bind($,fn=>{ink=false;state.done=false;commit(fn(state))});
 $("ask").onsubmit=async e=>{
  e.preventDefault();const question=$("askBox").value.trim();if(!question)return;
  const n=version,button=e.target.querySelector("button");button.disabled=true;$("reply").removeAttribute("data-turn");
  $("reply").textContent=t("正在翻看记录…","Looking through your notes…");
  const [heading,observation]=lab.explain(state,1);
  try{
   const r=await fetch("/api/ai/guide",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:nb.id,step:lab.step(state),question,scene:{heading,observation:observation.split("|")[0]}})});
   if(!r.ok)throw Error();
   const data=await r.json();if(n!==version)return;
   state.reply=question+"\n"+data.text;$("askBox").value="";update();save()
  }catch{if(n===version)$("reply").textContent=t("暂时无法回复，请重试。","Could not reply. Try again.")}
  finally{button.disabled=false}
 };
 window.addEventListener("resize",resize);resize();update();
}
