import {paper,findings,paragraphs} from "./paper.js";
import {fly,velocity,surface} from "./orbit.js";

export function explore({nb,endpoint,tr:t}){
const $=id=>document.getElementById(id);
paper({nb,tr:t},t("能不能让炮弹一直落，却碰不到地面？","Can a cannonball fall forever?"),t("万有引力　/　牛顿大炮","Gravity　/　Newton’s cannon"),t("理想模型 · 忽略空气阻力与自转，山高夸大，飞行加速。近水平笔画会吸附到水平与附近的圆轨道速度。","Ideal model · No drag or spin. Height exaggerated, time accelerated. Near-horizontal strokes snap to level and nearby circular speed."),`<button id="gravity"></button><button id="replay">${t("重放","Replay")}</button>`);
const canvas=$("paper"),c=canvas.getContext("2d"),black="#141414",blue="#134eb1";
const [X,Y,R]=[308,303,232],O=[X,Y-R],dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const blank=()=>({shots:[],ink:[],gravity:true});
let s=nb.experiment||blank(),stroke,action,pen=false,frame,part=1,opening=0,queue=Promise.resolve(),small;
let flights=[],focus=null;
function save(){
 const body=JSON.stringify({experiment:{...s,focus}});
 $("status").textContent=t("保存中","Saving");
 queue=queue.then(async()=>{
   const r=await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body});
   if(!r.ok)throw Error();
   $("status").textContent=t("已保存","Saved");
 }).catch(()=>$("status").textContent=t("保存失败","Save failed"));
}
function line(points,color=black,w=2,dash=[]){
 c.beginPath();for(const p of points)c.lineTo(...p);
 c.strokeStyle=color;c.lineWidth=w;c.setLineDash(dash);c.stroke();c.setLineDash([]);
}
function dot([x,y],r,color=black){c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=color;c.fill()}
function label(str,x,y,size=19,color=black){
 c.font=size+"px 'Segoe Print', KaiTi, serif";c.fillStyle=color;c.fillText(str,x,y)
}
function arrow(a,b,color=black){
 const d=Math.atan2(b[1]-a[1],b[0]-a[0]);
 line([a,b],color,2.6);line([-.48,.48].map(r=>[b[0]-12*Math.cos(d+r),b[1]-12*Math.sin(d+r)]).toSpliced(1,0,b),color,2.6)
}
function planet(){
 const r=surface*R;
 c.save();c.beginPath();c.arc(X,Y,r,0,7);c.clip();
 const land=[[-170,-63],[-138,-103],[-86,-148],[-49,-132],[-53,-112],[-80,-102],[-76,-78],[-114,-53],[-110,-26],[-91,-19],[-74,10],[-51,13],[-24,39],[-48,81],[-65,91],[-92,139],[-90,77],[-108,53],[-101,12],[-134,-12],[-170,-63]];
 for(const poly of [land,[[0,-169],[63,-146],[99,-150],[155,-108],[118,-87],[87,-89],[76,-58],[47,-61],[38,-43],[82,-40],[109,-11],[135,-24],[110,7],[84,18],[78,59],[46,91],[35,67],[33,29],[1,15],[9,-17],[32,-40],[12,-64],[32,-85],[53,-91],[18,-110],[0,-169]],[[110,78],[130,55],[159,74],[157,105],[112,99],[110,78]]]){
  c.save();line(poly.map(([a,b])=>[X+a,Y+b]),"#979797",1.2);c.clip();
  for(let k=-340;k<340;k+=8)line([[X+k,Y-190],[X+k-150,Y+190]],"#ccc",.9);
  c.restore()
 }
 c.restore();
 const ring=Array.from({length:241},(_,i)=>{const a=i*Math.PI/120,l=r+.62*Math.sin(13*a);return [X+l*Math.cos(a),Y+l*Math.sin(a)]});
 line(ring.slice(0,Math.ceil(241*Math.min(1,opening*1.6))));
 if(opening<.62)return;
 line([[X-34,128],[X-21,105],[X-16,109],O,[X+13,94],[X+17,91],[X+37,128]]);
 for(let i=0;i<8;i++)line([[X+i*2,80+i*3],[X-10+i,108+i*2]],"#777",1);
 dot([X,Y],3);label(t("地心","Earth"),X-24,Y+30,17);
 dot(O,7);if(!flights.length){line([[X+13,O[1]],[X+104,O[1]]],"#555",1.7,[5,6]);label(t("从这里起笔 →","Start here →"),X-51,42,18)}
}
function simulate(shot){
 const f=fly(shot.v,shot.gravity);
 return {...f,points:f.path.map(([x,y])=>[X+x*R,Y+y*R])}
}
function directions(f,i){
 const p=f.points[i],a=f.points[Math.max(0,i-1)],b=f.points[Math.min(i+1,f.points.length-1)];
 const name=(x,y)=>[t("右","right"),t("右下","down-right"),t("下","down"),t("左下","down-left"),t("左","left"),t("左上","up-left"),t("上","up"),t("右上","up-right")][(8+Math.round(Math.atan2(y,x)*4/Math.PI))%8];
 return {motion:name(b[0]-a[0],b[1]-a[1]),pull:s.gravity?name(X-p[0],Y-p[1]):t("无","none")}
}
function inspect(f,i){
 const p=f.points[i],a=f.points[Math.max(0,i-1)],b=f.points[Math.min(i+1,f.points.length-1)];
 const end=(u,v,len)=>u.map((k,j)=>p[j]+(v[j]-k)*len/(dist(u,v)||1));
 const v=end(a,b,72),g=end(p,[X,Y],76);
 function mark(end,text){
  arrow(p,end);
  const vertical=Math.abs(end[1]-p[1])>50;
  const x=Math.max(5,Math.min(552,end[0]+(vertical?10:-24))),y=Math.max(20,Math.min(580,end[1]+(vertical?4:-14)));
  c.font="16px 'Segoe Print', KaiTi, serif";c.fillStyle="white";c.fillRect(x-1,y-16,c.measureText(text).width+2,21);
  label(text,x,y,16)
 }
 dot(p,6);mark(v,t("飞行","motion"));if(s.gravity)mark(g,t("引力","pull"))
}
function message(f){
 if(s.done){
  const kinds=flights.map(f=>f.kind);
  const orbit=kinds.includes("ellipse")||kinds.includes("circle");
  return [
   kinds.includes("hit")&&t("短短一笔，球飞出一段就落地了。","One flight ended on the ground."),
   orbit&&t("球横着飞得够快时，地面弯离它的速度正好让它一直落空。这就是轨道。","With enough sideways speed, the ground curves away as the ball falls. It keeps missing Earth. That’s an orbit."),
   kinds.includes("straight")&&t("关掉引力，同一笔飞成直线。","Without gravity, the same launch traced a straight line."),
   !orbit&&t("试着水平画到刻线，让球绕回来。","Try a level stroke to the tick to see an orbit."),
   t("把你的发现写在图旁。","Write your discovery beside the sketch.")
  ].filter(Boolean).join("|");
 }
 if(focus!==null&&!s.gravity)return t("没有引力改变方向。球沿着发射方向一直飞。","Nothing turns the ball here. It keeps its launch direction.");
 if(focus!==null){
  const {motion,pull}=directions(f,focus);
  return t(`这里，球正往${motion}飞，引力却朝${pull}，指向地心。它改变的是球接下来怎么飞。|把引力关掉，让同一笔再飞一次。`,`Here the ball moves ${motion}. Gravity pulls ${pull}, toward the center. That changes where the ball goes next.|Turn gravity off. Try the very same stroke.`)
 }
 if(!f)return t("站在山顶，把一颗球横着扔出去。它会落在哪儿？|从山顶向右画一小笔。抬笔，球就飞了。","Imagine throwing a ball sideways from a mountaintop. Where will it land?|Draw a short line to the right from the summit. Lift to launch.");
 if(part<1)return t("看着球和地面之间的空隙……","Watch the gap between the ball and the ground…");
 if(!s.gravity)return t("还是刚才那一笔。这次没有引力，球沿直线飞走了。|再打开引力。比较虚线和实线，它们从哪里开始分开？","Same launch, no gravity. The ball goes straight.|Turn gravity back on. Where do the two paths begin to part?");
 if(f.kind==="hit"||f.kind==="return")return t("球一边向前飞，一边向地面落。地面也在向下弯。|再画一笔，水平画到小刻线附近。让地面也来不及接住它。","The ball falls as it moves forward. Look how the ground curves away, too.|Draw again, level with the little tick. Can the ground curve away fast enough?");
 if(f.kind==="escape"||f.kind==="wide")return (f.kind==="escape"?t("这一笔足够快，球逃离了地球。","Fast enough to escape Earth."):t("球飞出了纸面，但还会回来。","The ball leaves the page but is still bound."))+t("|试着画短一点，沿水平方向画到刻线。","|Try a shorter, horizontal stroke to the tick.");
 return t("它绕回来了。球一直在下落，弯曲的地面也一直在它下方。|用笔圈住轨迹上的一小段，看看那里发生了什么。","It came back around! The ball keeps falling, but Earth curves away beneath it.|Circle a small piece of its path to see what’s happening there.");
}
function draw(){
 c.clearRect(0,0,1060,980);c.save();c.beginPath();c.rect(0,0,620,600);c.clip();
 planet();
 const f=flights.at(-1);
 for(const prev of flights.slice(0,-1))line(prev.points,"#888",1.45,[5,6]);
 if(f){
  const n=Math.floor((f.points.length-1)*part);
  line(f.points.slice(0,n+1));dot(f.points[n],6);
  const shot=s.shots.at(-1);
  line(shot.line,blue,2.6);
  if(part===1&&focus===null&&!["circle","ellipse","straight"].includes(f.kind)){
   line([[510,61],[510,81]]);line([[318,71],[510,71]],"#777",1,[3,6])
  }
  if(focus!==null)inspect(f,focus);
 }
 for(const p of s.ink)line(p,blue,2.6);
 if(stroke)line(stroke,blue,2.6);
 c.restore();
 if(opening<.6)return;
 c.save();c.translate(...(small?[40,620]:[653,86]));
 const width=small?535:362;
 label(s.done?t("我的发现","What I discovered"):t("牛顿的山顶","On Newton’s mountain"),0,0,24);
 line([[0,13],[width,13]],"#555",1.1);
 paragraphs(c,message(f),width,55,nb.lang==="en");
 if(f&&!small&&!s.done){
  label(t("我的发射记录","My launches"),0,365,17);
  s.shots.forEach(({line:pts,gravity},i)=>{
   const a=[0,401+i*23],v=velocity(pts);
   arrow(a,[Math.hypot(...v)*104,a[1]],blue);
   label(gravity?t("有引力","gravity on"):t("无引力","gravity off"),228,a[1]+5,15)
  })
 }
 c.restore()
}
function resize(){
 small=canvas.clientWidth<680;
 const d=Math.min(2,devicePixelRatio||1)*canvas.clientWidth/(small?620:1060);
 canvas.width=Math.round(d*(small?620:1060));canvas.height=Math.round(d*(small?960:600));
 c.setTransform(d,0,0,d,0,0);c.lineCap=c.lineJoin="round";draw()
}
function update(){
 findings(t,s.done);$("finish").disabled=!s.shots.length;
 flights=s.shots.map(simulate);
 $("gravity").textContent=s.gravity?t("关掉引力","Turn gravity off"):t("打开引力","Turn gravity on");
 $("gravity").disabled=$("replay").disabled=!flights.length;
 $("pen").setAttribute("aria-pressed",String(pen));
 $("undo").disabled=!s.ink.length;
 draw()
}
function animate(intro=false){
 cancelAnimationFrame(frame);focus=null;
 const start=performance.now(),duration=intro?950:Math.min(3200,1100+flights.at(-1).points.length*.9);
 function tick(now){
  const progress=Math.min(1,Math.max(0,(now-start)/duration));
  if(intro)opening=progress;else part=progress;
  draw();if(progress<1)frame=requestAnimationFrame(tick)
 }
 tick(start)
}
function shoot(pts){
 const v=velocity(pts);if(!v)return draw();
 s.done=false;s.reply="";$("reply").textContent="";
 s.shots=[...s.shots.slice(-3),{line:pts,v,gravity:s.gravity}];
 focus=null;part=0;update();animate();save()
}
const point=e=>{
 const b=canvas.getBoundingClientRect(),k=(small?620:1060)/b.width;
 return [(e.clientX-b.left)*k,(e.clientY-b.top)*k]
};
canvas.onpointerdown=e=>{
 if(stroke||e.button!==0)return;
 const p=point(e);if(p[0]>620||p[1]>600)return;
 cancelAnimationFrame(frame);opening=part=1;
 canvas.setPointerCapture(e.pointerId);
 action=!pen&&dist(p,O)<33?"launch":pen?"ink":"inspect";
 stroke=action==="launch"?[O]:[p];draw()
};
canvas.onpointermove=e=>{
 if(!stroke||!canvas.hasPointerCapture(e.pointerId))return;
 const p=point(e);if(dist(p,stroke.at(-1))>=1.5&&stroke.length<1600){stroke.push(p);draw()}
};
canvas.onpointercancel=()=>{stroke=null;draw()};
canvas.onpointerup=e=>{
 if(!stroke||!canvas.hasPointerCapture(e.pointerId))return;
 const pts=stroke;stroke=null;pts.push(point(e));
 if(action==="launch")return shoot(pts);
 const f=flights.at(-1);
 if(action==="inspect"&&f){
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  if(dist(pts[0],pts.at(-1))<Math.max(12,Math.min(w,h)*.8)){
   let best=Math.max(18,Math.max(w,h)*.58);
   f.points.forEach((p,i)=>{const d=dist([x+w/2,y+h/2],p);if(d<best){best=d;focus=i}});
  }
 }
 if(pts.length>2)s.ink=[...s.ink.slice(-39),pts];
 update();save()
};
$("gravity").onclick=()=>{s.gravity=!s.gravity;shoot(s.shots.at(-1).line)};
$("finish").onclick=()=>{s.done=!s.done;pen=s.done;update();save()};
$("replay").onclick=()=>animate();
$("pen").onclick=()=>{pen=!pen;update()};
$("undo").onclick=()=>{s.ink.pop();focus=null;update();save()};
$("reset").onclick=()=>{s=blank();pen=false;focus=null;part=1;$("reply").textContent="";update();animate(true);save()};
$("ask").onsubmit=async e=>{
 e.preventDefault();
 const question=$("askBox").value.trim();if(!question)return;
 const current=s,shot=s.shots.at(-1),f=flights.at(-1);
 const observation={velocity:shot?.v,gravity:s.gravity,result:f?.kind,location:focus===null?null:f.path[focus],directions:focus===null?null:directions(f,focus)};
 const button=e.target.querySelector("button");button.disabled=true;$("reply").removeAttribute("data-turn");
 $("reply").textContent=t("正在看你的轨迹…","Looking at your flight…");
 try{
  const r=await fetch("/api/ai/guide",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:nb.id,step:0,question,observation})});
  const data=await r.json();if(!r.ok)throw Error();
  if(s!==current||shot!==s.shots.at(-1))return;
  $("reply").setAttribute("data-turn","");s.reply=question+"\n"+data.text;$("reply").textContent=s.reply;$("askBox").value="";save()
 }catch{if(s===current)$("reply").textContent=t("暂时无法回复，可以重新提问。","Could not reply. Try again.")}
 finally{button.disabled=false}
};
$("reply").toggleAttribute("data-turn",!!s.reply);$("reply").textContent=s.reply||"";
window.addEventListener("resize",resize);resize();pen=!!s.done;update();focus=s.focus??null;
if(!flights.length)animate(true);else{opening=1;draw()}
}
