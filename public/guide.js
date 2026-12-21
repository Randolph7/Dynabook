import {guides,courseFor} from "./guide-data.js";
import {sketch} from "./guide-art.js";

const $=id=>document.getElementById(id);
const id=new URLSearchParams(location.search).get("id");
const endpoint="/api/notebooks/"+encodeURIComponent(id);
const nb=await fetch(endpoint).then(res=>res.json());
if(nb.mode!=="guide"||!guides[nb.guide]){location.replace("/");throw Error("Missing notebook")}
const en=nb.lang==="en";
const tr=(zh,eng)=>en?eng:zh;
const mode=new URLSearchParams(location.search).get("view");
if(mode==="explore" || (!mode&&!nb.journey)){
  const {explore}=await (nb.guide==="gravity"?import("./fall.js"):import("./inquiry.js"));
  explore({nb,endpoint,tr});
}else{
  const back=document.createElement("a");
  back.href="?id="+encodeURIComponent(id)+"&view=explore";
  back.textContent=tr("回到手绘实验","Sketch lab");
  $("book").after(back);
if(en){
  document.documentElement.lang="en";
  for(const [id,label] of Object.entries({prev:"Back",pen:"✎ Write",play:"Replay",undo:"Undo",print:"Print notes"}))$(id).textContent=label;
  document.querySelector("summary").textContent="Ask Dynabook";
  $("reflection").placeholder="Write your explanation…";
  $("query").placeholder="Your question";
  document.querySelector("#chat button").textContent="Ask";
}
const guide=courseFor(nb.guide,nb.lang),end=guide.steps.length;
const journey=nb.journey||{page:0,record:[],chat:[],answer:"",done:false};
const j=journey;
const pageNames=[...guide.steps.map(s=>s.title),tr("回顾","Review")];
let writing=false,active=null,timer,queue=Promise.resolve(),busy=false;
const record=()=>j.record[j.page]??={selection:0,visited:[0],attempts:[]};
const page=()=>nb.pages[j.page]??={items:[]};
function add(parent,tag,text){
  const el=document.createElement(tag);
  el.textContent=text;parent.append(el);return el;
}
function save(){
  $("saved").textContent=tr("保存中…","Saving…");
  const nodes=pageNames.map((name,i)=>({name,id:"s"+i,status:j.done||j.record[i]?.passed?"done":j.page===i?"doing":"todo"}));
  const body=JSON.stringify({pages:nb.pages,journey:j,pageIndex:j.page,plan:{title:guide.title,nodes}});
  const task=queue.then(async()=>{
    const response=await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body});
    if(!response.ok)throw Error("保存失败");
    $("saved").textContent=tr("已保存","Saved");
  });
  queue=task.catch(()=>$("saved").textContent="保存失败，请重试");
  return task;
}
async function leave(){try{await save();location.href="/"}catch{$("notice").textContent="保存失败，请检查连接后重试。"}}
$("home").onclick=e=>{e.preventDefault();leave()};
function go(i){
  if(busy||i<0||i>end||i>0&&!j.record[i-1]?.passed)return;
  j.page=i;writing=false;render();save();
}
function select(i){
  const step=guide.steps[j.page],r=record();
  if(!step?.labels||i===r.selection||busy)return;
  r.selection=i;
  if(!r.visited.includes(i))r.visited.push(i);
  render(false);save();
}
function answer(i){
  if(busy)return;
  const step=guide.steps[j.page],r=record();
  if(r.passed)return;
  r.choice=i;r.selected=step.choices[i];r.attempts.push(r.selected);
  r.passed=step.correct===undefined||i===step.correct;
  render(false);save();
}
function draw(animate){
  clearInterval(timer);
  const step=guide.steps[j.page],r=record();
  $("drawing").hidden=!!step.images;
  $("image").hidden=!step.images;
  $("play").hidden=!!step.images;
  if(step.images){
    const key=step.images[r.selection];
    $("image").src="rome/"+key+".png";
    $("image").alt=step.observations?.[r.selection]||step.title;
    $("source").textContent=tr("罗马共和国微课　/　","Rome   /   ")+key;
  }else{
    $("source").textContent=guide.source;
    const paint=sketch($("drawing"),step.visual,j.page,r.selection,en);
    if(!animate||matchMedia("(prefers-reduced-motion: reduce)").matches)paint(1);
    else{
      const start=performance.now();
      paint(.02);timer=setInterval(()=>{
        const f=Math.min(1,(performance.now()-start)/2100);
        paint(f);if(f===1)clearInterval(timer);
      },125);
    }
  }
  $("pen").setAttribute("aria-pressed",writing);
  $("notes").style.cursor=writing?"crosshair":step.visual==="pair"&&j.page===1?"grab":"default";
  redraw();
}
function redraw(){
  const g=$("notes").getContext("2d");
  g.strokeStyle="#1756b3";
  g.clearRect(0,0,1000,620);g.lineWidth=3;g.lineCap=g.lineJoin="round";
  for(const item of page().items){
    g.beginPath();for(const pt of item.points)g.lineTo(...pt);g.stroke();
  }
  $("undo").disabled=!page().items.length;
}
$("pen").onclick=()=>{writing=!writing;draw(false)};
$("play").onclick=()=>draw(true);
$("undo").onclick=()=>{page().items.pop();redraw();save()};
function pointer(e){
  if(busy)return;
  const b=$("notes").getBoundingClientRect(),x=Math.round((e.clientX-b.left)*1000/b.width),y=Math.round((e.clientY-b.top)*620/b.height);
  if(e.type==="pointerdown"&&active===null){
    if(!writing&&!(guide.steps[j.page]?.visual==="pair"&&j.page===1&&Math.abs(y-270)<92&&Math.abs(x-(375+220*record().selection))<80))return;
    active=e.pointerId;$("notes").setPointerCapture(active);
    if(writing)page().items.push({points:[[x,y]]});
  }
  if(active!==e.pointerId)return;
  if(writing){
    const points=page().items.at(-1).points,[a,c]=points.at(-1);
    if(Math.hypot(a-x,c-y)>2)points.push([x,y]);
    redraw();
  }else select(Math.max(0,Math.min(2,Math.round((x-375)/220))));
  if(e.type==="pointerup"||e.type==="pointercancel"){active=null;save()}
}
for(const name of ["down","move","up","cancel"])$("notes").addEventListener("pointer"+name,pointer);
function render(animate=true){
  const i=j.page,step=guide.steps[i],r=record();
  page();clearInterval(timer);
  $("steps").replaceChildren();
  pageNames.forEach((name,k)=>{
    const btn=add($("steps"),"button",(j.record[k]?.passed||j.done?"✓ ":"0"+(k+1)+"  ")+name);
    btn.setAttribute("aria-current",i===k);btn.disabled=busy||k>0&&!j.record[k-1]?.passed;
    btn.onclick=()=>go(k);
  });
  $("question").textContent=guide.question;
  $("number").textContent=en?"NOTEBOOK    /    0"+(i+1)+"   OF   05":"学习手记　/　0"+(i+1)+"　共 "+pageNames.length+" 页";
  $("prev").disabled=i===0||busy;
  $("controls").replaceChildren();$("answers").replaceChildren();
  for(const k of ["sheet","tools"])$(k).hidden=!step;
  for(const k of ["review","conclude"])$(k).hidden=!!step;
  for(const k of ["observation","ask","feedback","response","notice"])$(k).textContent="";
  $("print").hidden=!!step||!j.done;
  $("next").disabled=busy;
  if(step){
    $("title").textContent=step.title;
    $("prompt").textContent=step.prompt;
    for(const [k,label] of (step.labels||[]).entries()){
      const btn=add($("controls"),"button",(r.visited.includes(k)?"✓ ":"")+label);
      btn.setAttribute("aria-pressed",r.selection===k);btn.onclick=()=>select(k);
    }
    $("observation").textContent=step.observations?.[r.selection]||"";
    const ready=!step.labels||step.labels.length===r.visited.length;
    $("ask").textContent=ready?step.ask||"":en?"Explore each option to compare.":"还有 "+(step.labels.length-r.visited.length)+" 处没看过，点上面的选项比较一下。";
    if(ready)step.choices.forEach((choice,k)=>{
      const btn=add($("answers"),"button",choice);btn.setAttribute("aria-pressed",k===r.choice);
      btn.onclick=()=>answer(k);btn.disabled=busy;
    });
    $("feedback").textContent=step.reply[r.choice]||"";
    $("next").disabled=!r.passed||busy;
    $("next").textContent=en?(i===end-1?"Review   →":"Next   →"):i===end-1?"整理发现　→":"下一页　→";
    draw(animate);
  }else{
    $("title").textContent=en?(j.done?"Final thought":"In your own words"):j.done?"写在最后":"用自己的话说说看";
    $("prompt").textContent=guide.reflect;
    const box=$("review");box.replaceChildren();
    add(box,"strong",guide.formula);
    add(box,"p",tr("我起初的选择　","My first idea   ·   ")+j.record[0].selected);
    for(let k=1;k<end;k++)add(box,"p",guide.steps[k].ask+"　"+j.record[k].selected+tr("。",""));
    add(box,"p",guide.summary);
    if(j.done){add(box,"p",tr("我的解释　","My answer   ·   ")+j.answer).className="learner";add(box,"small",guide.source)}
    $("reflection").hidden=j.done;
    $("reflection").value=j.answer;
    $("response").textContent=j.done?guide.answer:"";
    $("next").textContent=en?(j.done?"Done   ·   Back to shelf":"Save my answer   →"):j.done?"完成 · 回书架":"写下结论　→";
    $("next").disabled=busy||(!j.done&&!j.answer.trim());
  }
  $("messages").replaceChildren();
  for(const item of j.chat.filter(m=>m.step===i)){
    const box=item.finish?$("response"):$("messages");
    if(!item.finish)add(box,"p",tr("我　","Me   ·   ")+item.question).className="learner";
    add(box,"p",item.text);add(box,"small",item.model+" · "+item.sources.join(" / "));
  }
}
$("reflection").oninput=e=>{j.answer=e.target.value;$("next").disabled=!j.answer.trim();save()};
$("print").onclick=()=>window.print();
$("prev").onclick=()=>go(j.page-1);
$("next").onclick=async()=>{
  if(j.page<end)return go(j.page+1);
  if(j.done)return leave();
  if(!j.answer.trim())return;
  j.done=true;record().passed=true;render(false);
  await ask(j.answer,true);
};
async function ask(question,finish=false){
  if(busy||!question.trim())return;
  busy=true;$("next").disabled=true;
  $("notice").textContent=tr("正在对照本页资料…","Checking the evidence…");
  let error="";
  try{
    await save();
    const result=await fetch("/api/ai/guide",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,question,step:j.page,finish})});
    const reply=await result.json();
    if(!result.ok)throw Error(reply.error||"暂时无法回答");
    j.chat.push({...reply,question,step:j.page,finish});
    if(!finish)$("query").value="";
    await save();
  }catch(e){error=e.message}
  finally{busy=false;render(false);$("notice").textContent=error}
}
$("chat").onsubmit=e=>{e.preventDefault();ask($("query").value)};
$("book").textContent=document.title=guide.title;
render();
await save();
}
