import {surface,origin,penUnit,velocity,fly} from "./orbit.js";

export function mountCannon({$,say,eink}) {
  const ink="#203043", blue=eink?"#111":"#215987", red=eink?"#111":"#b9412e";
  const names={
    hit:say("落地","Impact"),circle:say("圆轨道","Circular orbit"),ellipse:say("椭圆轨道","Ellipse"),
    wide:say("远轨道","Wide orbit"),escape:say("逃逸","Escape"),straight:say("直线飞行","Straight line"),return:say("将返回地面","Returns to Earth")
  };
  const hints={
    hit:say("轨迹碰到了地面。试试把箭头画得更长，沿水平方向发射。","The path meets the surface. Try a longer, horizontal arrow."),
    circle:say("你造出了一颗卫星！它在下落，地面也向下弯去。试着关掉引力。","You made a satellite! Earth curves away as it falls. Switch gravity off."),
    ellipse:say("它绕回来了！离地球越近，飞得越快。","It came back around. Notice how it speeds up near Earth."),
    wide:say("它飞出了画面，但仍受引力束缚，会沿椭圆轨道回来。","Out of view, but still bound. It will return on an ellipse."),
    escape:say("它有足够的速度逃离地球。引力仍在改变它的速度。","Fast enough to escape. Gravity is still changing its velocity."),
    straight:say("没有引力，它沿原方向匀速飞行。打开引力，用同一箭头再试。","With gravity off, velocity stays constant. Turn it on and compare."),
    return:say("它会落回地球，画面只展示了前一段。","It will hit Earth later. Only the first part is shown.")
  };
  $("board").innerHTML='<canvas id="orbit"></canvas>';
  $("notes").innerHTML=`<p class="lead">${say("从山顶向右画一箭，抬笔就发射。","Draw right from the mountaintop. Lift to launch.")}</p>
    <p class="small">${say("箭头越长，初速越大。画一条线就行，箭头会自动补上。","A longer line means a faster launch. The arrowhead is automatic.")}</p>
    <div><small>${say("初速 / 当地圆轨道速度","Initial speed / local circular speed")}</small><div id="speed" class="metric">—</div></div>
    <p id="feedback" aria-live="polite"></p>`;
  $("controls").innerHTML=`<div class="row"><button id="pause"></button><button id="again">${say("重放","Replay")}</button><button id="clear">${say("清空","Clear")}</button></div>
    <input type="range" id="time" min="0" max="1000" value="0" aria-label="${say("拖动查看飞行","Scrub flight")}">
    <div class="row choices"><label><input type="checkbox" id="gravity" checked>${say("地球引力","Gravity")}</label>
    <label><input type="checkbox" id="vectors">${say("显示方向","Vectors")}</label></div>
    <div id="challenges"></div>
    <a class="switch" href="#distance">${say("下个实验 · 拉远卫星 →","Next · Move the satellite →")}</a>
    <h2>${say("飞行记录","Flight log")}</h2><div id="history"></div>
    <p class="small">${say("点记录重放，虚线保留之前的轨迹。忽略空气阻力和地球自转，山高夸大，时间加速。","Tap a flight to replay. Dashes show earlier paths. No drag or spin. Height exaggerated, time accelerated.")}</p>`;
  const canvas=$("orbit"), c=canvas.getContext("2d");
  canvas.setAttribute("aria-label",$("notes").innerText);
  const [ox,oy]=origin, R=184, cy=oy+R;
  let scale,dx,dy,pen=null,points=[],current=null,paused=false,frame=0,elapsed=0,lastTime=0,zoom=1;
  let records=JSON.parse(localStorage.getItem("dyna.flights")||"[]").slice(0,4);
  let penSeen=false;
  const completed=new Set(JSON.parse(localStorage.getItem("dyna.missions")||"[]"));
  function missions(){
    const tasks=[["hit",say("落地","Land")],["circle",say("绕行","Orbit")],["straight",say("关引力","No gravity")],["escape",say("逃逸","Escape")]];
    $("challenges").innerHTML=tasks.map(([k,label])=>`<span class="${completed.has(k)?"passed":""}">${completed.has(k)?"✓":"○"} ${label}</span>`).join("");
  }
  const save=()=>localStorage.setItem("dyna.flights",JSON.stringify(records));
  const format=v=>Math.hypot(...v).toFixed(2)+" ×";
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(w*d); canvas.height=Math.round(h*d);
    scale=Math.min(w/800,h/720); dx=(w-scale*800)/2; dy=(h-scale*720)/2;
    c.setTransform(d*scale,0,0,d*scale,dx*d,dy*d);
    c.lineCap=c.lineJoin="round";
    draw();
  }
  function line(coords,color,width=2,dash=[]){
    c.beginPath();
    for(let i=0;i<coords.length;i++) c.lineTo(...coords[i]);
    c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);
  }
  function dot(x,y,r,fill,border=ink,width=2){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);
    if(fill){c.fillStyle=fill;c.fill()}
    if(border){c.lineWidth=width;c.strokeStyle=border;c.stroke()}
  }
  function label(text,x,y,color=blue,size=21,align="center"){
    c.textAlign=align;c.font="600 "+size+"px Georgia, KaiTi, serif";c.fillStyle=color;c.fillText(text,x,y);
  }
  function shape(path,fill,stroke=ink,w=2){
    const p=new Path2D(path);c.fillStyle=fill;c.fill(p);c.strokeStyle=stroke;c.lineWidth=w;c.stroke(p);
  }
  function earth(){
    c.save(); c.translate(ox,cy);
    const r=R*surface;
    dot(0,0,r,eink?"white":"#e4eff4",blue,3);
    c.save();c.clip();
    c.strokeStyle=eink?"#aaa":"#bdd3df";c.lineWidth=1.3;
    for(const a of [-80,-40,0,40,80]){
      c.beginPath();c.ellipse(0,a,r,17,0,0,Math.PI*2);c.stroke();
    }
    for(const w of [53,101]){
      c.beginPath();c.ellipse(0,0,w,r,0,0,Math.PI*2);c.stroke();
    }
    const land=eink?"#ddd":"#b7cfc0";
    shape("M-133 -64 L-99 -113 -65 -117 -71 -91 -47 -94 -30 -73 -52 -53 -48 -36 -80 -23 -76 -5 -91 -16 -111 -23 -126 -48 Z M-76 -6 L-49 -5 -20 14 -28 32 -47 51 -61 92 -69 54 -84 22 Z M-9 -42 L-19 -55 -4 -69 35 -85 46 -76 102 -94 136 -46 110 -26 96 -33 79 2 60 -20 35 -24 22 -37 10 -33 Z M-14 -30 L19 -28 35 -6 53 1 38 20 29 53 12 69 1 38 -3 20 -27 13 -34 -9 Z M82 47 L113 37 122 64 102 78 73 70 Z",land,blue,1.8);
    c.restore();
    dot(0,0,4,ink,null);
    label(say("地球","Earth"),0,108,blue,25);
    c.restore();
    shape("M355 246 L376 229 388 205 407 204 422 230 444 245 Q397 232 355 246Z","#fbf4de");
    for(let i=0;i<5;i++)line([[389+i*6,216+i*3],[374+i*6,234]],"#ac9472",1.6);
    c.save();c.translate(ox,oy);
    const v=pen!==null ? velocity(points) : current?.v;
    if(v)c.rotate(Math.atan2(v[1],v[0]));
    shape("M-42 -6 L0 -5 0 6 -42 9 Q-54 2 -42 -6Z",ink);
    line([[-6,-8],[-6,9]],"#a06131",4);
    dot(-29,11,11,"#e3c48b");dot(-29,11,3,ink);
    c.restore();
  }
  function arrow(v){
    const [x,y]=v, a=Math.atan2(y,x);
    c.save(); c.translate(ox,oy); c.rotate(a);
    const len=Math.hypot(x,y)*penUnit;
    line([[0,0],[len,0]],red,4);
    line([[len-16,-8],[len,0],[len-16,8]],red,4);
    c.restore();
  }
  function track(path,n,old){
    c.beginPath();
    for(let i=0;i<=n;i++){
      const [x,y]=path[i];c.lineTo(ox+R*x,cy+R*y);
    }
    c.lineWidth=(old?2.3:3.7)/zoom;c.strokeStyle=old?(eink?"#888":"#8596a2"):red;
    if(old)c.setLineDash([7/zoom,8/zoom]);
    c.stroke();c.setLineDash([]);
  }
  function vector(x,y,angle,color,dashed){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(1/zoom,1/zoom);
    line([[12,0],[85,0]],color,3,dashed?[8,5]:[]);
    line([[72,-6],[85,0],[72,6]],color,3);
    c.restore();
  }
  const cache=new Map();
  function result(rec){
    const key=JSON.stringify(rec);
    if(!cache.has(key)){
      if(cache.size>=8)cache.delete(cache.keys().next().value);
      cache.set(key,fly(rec.v,rec.g));
    }
    return cache.get(key);
  }
  function draw(){
    c.save();c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height);c.restore();
    c.save();c.translate(ox,cy);c.scale(zoom,zoom);c.translate(-ox,-cy);
    for(const r of records){
      if(r===current?.rec)continue;
      const {path}=result(r); track(path,path.length-1,true);
    }
    earth();
    if(current){
      const i=Math.min(current.path.length-1,Math.floor(elapsed/current.duration*(current.path.length-1)));
      track(current.path,i,false);
      for(let j=0;j<i;j+=Math.max(8,Math.round(current.path.length/22))){
        const [x,y]=current.path[j];dot(ox+R*x,cy+R*y,3.2/zoom,blue,null);
      }
      const [x,y]=current.path[i];
      dot(ox+R*x,cy+R*y,8/zoom,ink,"white",2/zoom);
      if($("vectors").checked){
        const [a,b]=current.path[Math.max(0,i-1)], [u,v]=current.path[Math.min(i+1,current.path.length-1)];
        vector(ox+R*x,cy+R*y,Math.atan2(v-b,u-a),blue,false);
        if(current.rec.g)vector(ox+R*x,cy+R*y,Math.atan2(-y,-x),red,true);
        label(say("实线 → 速度方向","Solid → velocity"),ox,cy-312/zoom,blue,20/zoom);
        if(current.rec.g)label(say("虚线 ⇢ 引力方向","Dashes ⇢ gravity"),ox,cy-283/zoom,red,20/zoom);
      }
    }
    if(pen!==null){
      line(points,ink,2.7);
      const v=velocity(points);if(v)arrow(v);
    }else if(!current){
      dot(ox,oy,17,null,red,2.5);dot(ox,oy,5,red,null);
      line([[ox+19,oy],[ox+penUnit,oy]],red,2.8,[8,8]);
      line([[587,187],[602,196],[587,205]],red,3);
      label(say("从这里起笔","Start here"),ox,140,red,24);
      line([[ox,151],[ox,172]],red,1.8);
      label(say("试试画到这里","Try this length"),610,168,blue,18);
    }else{
      c.globalAlpha=.6;arrow(current.v);c.globalAlpha=1;
    }
    c.restore();
  }
  function updateButtons(){
    $("time").disabled=!current;
    $("time").value=current?1000*elapsed/current.duration:0;
    $("pause").disabled=!current||elapsed>=current.duration;
    $("pause").textContent=paused?say("继续","Resume"):say("暂停","Pause");
    $("again").disabled=!current&&!records.length;
    $("clear").disabled=!records.length;
  }
  function list(){
    $("history").replaceChildren();
    for(const rec of records){
      const b=document.createElement("button");
      b.innerHTML="<span>"+format(rec.v)+"</span><span>"+names[result(rec).kind]+"</span>";
      if(rec===current?.rec)b.className="active";
      b.onclick=()=>{$("gravity").checked=rec.g;launch(rec,false)};
      $("history").append(b);
    }
    if(!records.length)$("history").textContent=say("试着留下三条不同的轨迹。","Try making three different paths.");
    updateButtons();
  }
  function tick(now){
    if(!current||paused)return;
    if(eink && lastTime && now-lastTime<125){frame=requestAnimationFrame(tick);return}
    elapsed=Math.min(current.duration,elapsed+(lastTime?Math.min(180,now-lastTime):16));
    lastTime=now;
    $("time").value=1000*elapsed/current.duration;
    const z=Math.min(1,elapsed/650);
    zoom=1+(current.target-1)*z*z*(3-2*z);
    draw();
    if(elapsed<current.duration)frame=requestAnimationFrame(tick);
    else {
      const k=current.kind;
      completed.add(["ellipse","wide"].includes(k)?"circle":k);
      localStorage.setItem("dyna.missions",JSON.stringify([...completed]));
      missions();
      $("feedback").textContent=hints[k];updateButtons();
    }
  }
  function launch(rec,add=true){
    cancelAnimationFrame(frame);
    const {path,kind}=result(rec);
    let far=1;
    for(const [x,y] of path)far=Math.max(far,Math.hypot(x,y));
    current={rec,v:rec.v,path,kind,target:Math.min(1,1.68/far),
      duration:Math.max(900,Math.min(5500,path.length*3.1))};
    elapsed=lastTime=0;zoom=1;paused=false;
    $("speed").textContent=format(rec.v);
    $("feedback").textContent=say("看，炮弹走的是哪条线？","Watch the path of the cannonball.");
    if(add){records=[rec,...records].slice(0,4);save()}
    list();draw();frame=requestAnimationFrame(tick);
  }
  function point(e){
    const box=canvas.getBoundingClientRect();
    return [(e.clientX-box.left-dx)/scale,(e.clientY-box.top-dy)/scale];
  }
  canvas.onpointerdown=e=>{
    if(e.pointerType==="pen")penSeen=true;
    if(pen!==null||e.button!==0||(penSeen&&e.pointerType==="touch"))return;
    const [px,py]=point(e);
    // Do not interpret a separately drawn arrowhead as another launch.
    if(current && Math.hypot(px-ox,py-(cy-zoom*R))>80 && Math.hypot(px-ox,py-oy)>80 && elapsed<750)return;
    e.preventDefault();pen=e.pointerId;canvas.setPointerCapture(pen);
    points=[point(e)];cancelAnimationFrame(frame);zoom=1;current=null;draw();
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==pen)return;
    points.push(point(e));
    const v=velocity(points);
    if(v)$("speed").textContent=format(v);
    draw();
  };
  function end(e){
    if(e.pointerId!==pen)return;
    if(e.type==="pointerup")points.push(point(e));
    const v=velocity(points);
    pen=null;points=[];
    if(e.type==="pointerup" && v)launch({v,g:$("gravity").checked});
    else {draw();list();$("feedback").textContent=say("画长一点，再松笔。","Draw a longer line and lift.");}
  }
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=end;
  $("vectors").onchange=draw;
  $("time").oninput=e=>{
    if(!current)return;
    cancelAnimationFrame(frame);paused=true;
    elapsed=current.duration*Number(e.target.value)/1000;
    const z=Math.min(1,elapsed/650);
    zoom=1+(current.target-1)*z*z*(3-2*z);
    $("feedback").textContent=say("打开「显示方向」。如果此刻引力消失，炮弹会沿哪根箭头飞？","Turn on vectors. If gravity disappeared now, which arrow would the ball follow?");
    draw();updateButtons();
  };
  $("pause").onclick=()=>{
    paused=!paused;cancelAnimationFrame(frame);lastTime=0;updateButtons();
    if(!paused)frame=requestAnimationFrame(tick);
  };
  $("gravity").onchange=()=>{
    const rec=current?.rec||records[0];
    if(rec)launch({v:rec.v,g:$("gravity").checked});
  };
  $("again").onclick=()=>launch(current?.rec||records[0],false);
  $("clear").onclick=()=>{
    cancelAnimationFrame(frame);current=null;records=[];zoom=1;paused=false;
    completed.clear();localStorage.removeItem("dyna.missions");
    $("speed").textContent="—";save();init();
  };
  function init(){
    $("feedback").textContent=say("先试短箭头，再试画到虚线末端。","Try a short line, then reach the dashed arrowhead.");
    missions();list();resize();
  }
  new ResizeObserver(resize).observe(canvas);
  init();
}
