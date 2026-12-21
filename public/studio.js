import {startStage} from "./stage.js";
const $=id=>document.getElementById(id);
const world=$("world"),overlay=$("overlay"),ctx=world.getContext("2d"),pen=overlay.getContext("2d");
const storage="dynabook-studio-1";
const initial=()=>({scene:null,history:[],events:[],ink:[],round:0});
let book=initial(),past=[],stage,controller,paused=false,writing=true,active=null,broken="";
try{({book,past}=JSON.parse(localStorage.getItem(storage))||{book,past})}catch{}
function save(){
  try{localStorage.setItem(storage,JSON.stringify({book,past}))}
  catch{$("alert").textContent="浏览器存储空间不足，当前进度未保存。"}
}
function checkpoint(){
  past.push(structuredClone(book));
  past=past.slice(-8);
}
function log(message){
  const li=document.createElement("li");
  li.textContent=message;
  $("log").append(li);
  $("log").scrollTop=$("log").scrollHeight;
}
function setMode(value){
  writing=value||!book.scene;
  $("pen").setAttribute("aria-pressed",writing);
  $("play").setAttribute("aria-pressed",!writing);
  overlay.style.cursor=writing?"crosshair":"grab";
}
function drawInk(){
  pen.clearRect(0,0,1000,620);
  pen.lineCap=pen.lineJoin="round";
  pen.strokeStyle="#151515";
  pen.lineWidth=3;
  for(const stroke of book.ink){
    pen.beginPath();
    for(const [x,y] of stroke)pen.lineTo(x,y);
    pen.lineTo(stroke.at(-1)[0]+.1,stroke.at(-1)[1]);
    pen.stroke();
  }
  $("empty").hidden=!!(book.scene||book.ink.length);
  $("undo").disabled=!!controller||!book.ink.length;
}
function display(scene=book.scene){
  $("title").textContent=scene?.title||"想试点什么？";
  $("caption").textContent=scene?.caption||"写下一个问题，看笔记本一笔笔画出解释。动手试一试，或者接着追问。";
  $("source").textContent=scene?.code||"";
  $("ideas").hidden=!!scene;
  $("chapter").textContent="探索手记　/　"+String(book.round).padStart(2,"0");
  $("send").textContent=scene?"接着探索　↗":"开始探索　↗";
  $("send").hidden=!!controller;
  $("cancel").hidden=!controller;
  for(const id of ["fresh","question","review","play","pen"])$(id).disabled=!!controller;
  $("back").disabled=!!controller||!past.length;
  $("pause").disabled=!!controller||!scene;
  $("replay").disabled=!!controller||!scene?.paper;
  $("pause").textContent=paused?"继续播放":"暂停";
  drawInk();
}
function render(frame){
  ctx.clearRect(0,0,1000,620);
  ctx.drawImage(frame,0,0);
}
function resume(replay=false){
  stage?.stop();
  if(!book.scene||paused||controller)return;
  const current=book.scene;
  stage=startStage({...current,resume:true,replay},(frame,state,t)=>{
    render(frame);
    current.state=state;
    current.elapsed=t;
  },err=>{
    broken=err;
    $("alert").textContent="场景停止了。点「接着探索」让模型修正。"+err;
    log(err);
  });
}
function restore(next){
  stage?.stop();
  book=next;
  broken="";
  paused=false;
  ctx.clearRect(0,0,1000,620);
  $("alert").textContent="";
  $("status").textContent="准备就绪";
  $("question").value="";
  $("log").replaceChildren();
  for(const h of book.history)log(h.request+" → "+h.title);
  setMode(!book.scene);
  display();
  resume();
  save();
}
$("fresh").onclick=()=>{if(book.scene||book.ink.length)checkpoint();restore(initial())};
$("back").onclick=()=>restore(past.pop());
$("pause").onclick=()=>{paused=!paused;if(paused)stage?.stop();else resume();display()};
$("play").onclick=()=>setMode(false);
$("replay").onclick=()=>{if(!controller&&book.scene?.paper){paused=false;display();resume(true)}};
$("pen").onclick=()=>setMode(true);
$("undo").onclick=()=>{book.ink.pop();drawInk();save()};
window.addEventListener("pagehide",save);
function pointer(ev){
  if(controller||active!==null&&active!==ev.pointerId)return;
  const type=ev.type==="pointercancel"?"up":ev.type.slice(7);
  if(type==="down"){
    if(active!==null)return;
    active=ev.pointerId;
    overlay.setPointerCapture(active);
    if(writing)book.ink.push([]);
  }else if(active===null)return;
  const rect=overlay.getBoundingClientRect();
  const x=Math.round((ev.clientX-rect.left)*1000/rect.width);
  const y=Math.round((ev.clientY-rect.top)*620/rect.height);
  if(writing){
    const stroke=book.ink.at(-1);
    if(stroke && (!stroke.length||Math.hypot(x-stroke.at(-1)[0],y-stroke.at(-1)[1])>2))stroke.push([x,y]);
    drawInk();
  }else if(!paused){
    stage?.push({type,x,y});
    if(type!=="move")book.events=book.events.concat({type,x,y}).slice(-20);
  }
  if(type==="up"){active=null;save()}
}
for(const name of ["down","move","up","cancel"])overlay.addEventListener("pointer"+name,pointer);

function screenshot(includeInk,source=world){
  const c=document.createElement("canvas");
  c.width=1000;c.height=620;
  const g=c.getContext("2d");
  g.fillStyle="#fffef9";g.fillRect(0,0,1000,620);
  g.drawImage(source,0,0);
  if(includeInk)g.drawImage(overlay,0,0);
  return c.toDataURL("image/jpeg",.85);
}

// Test new code in a separate worker. Commit only after multiple actual frames.
function preview(scene,signal,probe=null){
  return new Promise((resolve,reject)=>{
    let count=0;
    const abort=()=>finish(signal.reason);
    const sandbox=startStage({...scene,testing:true},(frame,state,t,evidence)=>{
      count++;
      if(!probe){
        if(!scene.paper)render(frame);
        else if(count===20)scene.snapshot=screenshot(false,frame);
        scene.elapsed=t;
        if(count===20)finish(null,{state,evidence});
      }else if(count<=10){
        const [x,y,u,v]=probe;
        const f=Math.min(1,(count-1)/8);
        sandbox.push({type:count===1?"down":count===10?"up":"move",x:x+(u-x)*f,y:y+(v-y)*f});
      }else if(count===20){
        finish(null,{image:screenshot(false,frame),state,evidence});
      }
    },error=>finish(new Error(error)));
    function finish(error,state){
      sandbox.stop();
      signal.removeEventListener("abort",abort);
      if(error)reject(error);else resolve(state);
    }
    signal.addEventListener("abort",abort,{once:true});
  });
}
async function studioReply(response){
  if(!response.headers.get("content-type")?.includes("ndjson"))return response.json();
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer="";
  while(true){
    const {value,done}=await reader.read();
    if(done)throw Error("生成连接中断，请重试");
    const parts=(buffer+value).split("\n");
    buffer=parts.pop();
    for(const line of parts){
      const msg=JSON.parse(line);
      if(!msg.draft)return msg;
      $("title").textContent=msg.title||"正在画图";
      $("caption").textContent=msg.caption;
      $("chapter").textContent="初步解释 · 画面生成中";
      $("ideas").hidden=true;
    }
  }
}
async function explore(){
  if(controller||active!==null)return;
  const request=$("question").value.trim()||(book.ink.length?"读懂我的手写，按我的意思继续":book.scene?"根据刚才的操作，解释一个值得追问的新现象":"");
  if(!request){$("question").focus();return}
  controller=new AbortController();
  const {signal}=controller;
  const previous=world.cloneNode();
  previous.getContext("2d").drawImage(world,0,0);
  stage?.stop();
  $("alert").textContent="";
  display();
  const started=Date.now();
  let status="构思中",phase=broken?"repair":"create",error=broken;
  const clock=setInterval(()=>$("status").textContent=status+" · "+Math.floor((Date.now()-started)/1000)+"s",250);
  let scene=book.scene,image=scene||book.ink.length?screenshot(true):null;
  let candidate=null,accepted=false,probeImage,probeResult,drawing;
  const ink=book.ink.slice(-24).map(line=>line.filter((_,i)=>i%Math.ceil(line.length/60)===0));
  try{
    for(let i=1;i<=3;i++){
      status=({create:"正在创作",review:"检查实际画面",repair:"修正程序"})[phase];
      log(status+" · "+i+"/3");
      let action;
      try{
        const response=await fetch("/api/ai/studio",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/x-ndjson"},signal,
          body:JSON.stringify({phase,request,scene:phase==='create'&&scene?{...scene,code:undefined,hasProgram:true}:scene,image,ink,history:book.history,events:book.events,error,probeImage,probeResult,drawing})});
        action=await studioReply(response);
        if(!response.ok||action.error&&!action.action)throw Error(action.error||"模型调用失败");
      }catch(err){
        if(!candidate || (signal.aborted && signal.reason!=="use-preview"))throw err;
        if(!signal.aborted)$("alert").textContent="复查失败，已保留试运行版本。"+err.message;
        break;
      }
      $("model").textContent=action.model;
      if(action.action==="retry"){error=action.error;log(error);if(i===3&&candidate)throw Error("复查没有完成，已保留上一轮。");continue}
      if(!["build","keep"].includes(action.action))throw Error(action.error||"无效的模型回复");
      if(action.action==="keep"){
        if(phase==="create"&&action.caption.trim()===scene?.caption.trim()){
          error="The reply repeated the old caption verbatim. Answer the latest question directly, address any correction and give the examples requested.";
          log("回复重复，重新回答当前问题");
          continue;
        }
        candidate={...scene,title:action.title,caption:action.caption,thread:action.thread};
        log(phase==="review"?"模型保留了当前画面":"沿用场景");
        break;
      }
      status="试运行";
      $("accept").hidden=true;
      scene={title:action.title,caption:action.caption,thread:action.thread,principle:action.principle,code:action.code,state:book.scene?.state||{},ink,paper:action.paper,animate:action.animate};
      probeImage=probeResult=drawing=undefined;
      if(action.principle)log(action.principle);
      $("empty").hidden=true;
      overlay.style.visibility="hidden";
      try{
        const {state,evidence}=await preview(scene,signal);
        drawing=evidence;
        const snapshot=scene.snapshot;
        delete scene.snapshot;
        if(action.probe && $("review").checked){
          status="测试互动";
          const result=await preview({...scene,state,resume:true,testing:true},signal,action.probe);
          probeImage=result.image;
          const unchanged=JSON.stringify(state)===JSON.stringify(result.state)&&snapshot===result.image;
          probeResult={gesture:action.probe,state:result.state,unchanged,drawing:result.evidence};
          if(unchanged&&scene.paper&&/拖|点击|按住|轻点|drag|tap|click/i.test(scene.caption))throw Error("Test gesture had no effect on drawing or state. Check hit target, drag flag and first-frame initialization. Supply a meaningful probe.");
          log("独立测试 · "+action.probe.join(", "));
        }
        candidate={...scene,state};
        image=snapshot||screenshot(false);
        display(candidate);
        $("empty").hidden=true;
        log("已运行 20 帧 · "+scene.title);
      }catch(err){
        signal.throwIfAborted();
        phase="repair";error=err.message;log("运行错误 · "+error);continue;
      }
      if(!$("review").checked||phase==="review"||i===3)break;
      scene=candidate;
      $("accept").hidden=false;
      phase="review";error="";
    }
    if(!candidate)throw Error(error||"未生成可运行的场景");
    if(scene.code!==candidate.code)throw Error("模型尝试纠正画面，但修正版未通过检查。已回到上一轮。");
    checkpoint();
    book={scene:candidate,history:[...book.history,{request:request.slice(0,500),title:candidate.title,thread:candidate.thread,caption:candidate.caption}].slice(-8),
      events:[],ink:[],round:book.round+1};
    accepted=true;
    paused=false;
    broken="";
    setMode(false);
    $("question").value="";
    save();
  }catch(err){
    render(previous);
    if(!signal.aborted)$("alert").textContent=err.message;
    log(signal.aborted?"已停止":err.message);
  }finally{
    clearInterval(clock);
    $("status").textContent=(accepted?"已完成":"未更改")+" · "+Math.round((Date.now()-started)/1000)+"s";
    controller=null;
    $("accept").hidden=true;
    overlay.style.visibility="";
    display();
    resume(accepted&&candidate.code!==past.at(-1)?.scene?.code);
  }
}
$("cancel").onclick=()=>controller?.abort();
$("accept").onclick=()=>controller?.abort("use-preview");
$("question").onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();explore()}};
$("send").form.onsubmit=e=>{e.preventDefault();explore()};
$("ideas").onclick=e=>{if(e.target.matches("button")){$("question").value=e.target.textContent;explore()}};
restore(book);
fetch("/api/config").then(r=>r.json()).then(c=>{
  $("model").textContent=c.mock?"离线演示":"DeepSeek Flash";
  if(!c.mock&&!c.flashAvailable)$("alert").textContent="自由实验室需要 DEEPSEEK_API_KEY";
}).catch(()=>{});
