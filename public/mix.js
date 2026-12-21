export function chemistry(t){
 const salt=t("食盐","Salt"),oil=t("油","Oil"),names=[salt,oil],xs=[153,457];
 function drop(c,x,y,k){
  c.beginPath();c.moveTo(x,y-k);c.bezierCurveTo(x+k,y,x+k*.72,y+k,x,y+k);c.bezierCurveTo(x-k*.72,y+k,x-k,y,x,y-k);
  c.fillStyle="white";c.fill();c.strokeStyle="#111";c.lineWidth=2;c.stroke()
 }
 function explain(s,u){
  if(s.zoom===0)return [t("盐去了哪里？","Where did the salt go?"),t("盐晶体分散成离子。水分子带部分负电的氧端朝向钠离子。|点一下中央的离子，看看换成氯离子后，水分子怎么转。","Salt separated into ions. The slightly negative oxygen end of each water molecule faces the positive sodium ion.|Tap the ion. What turns when you switch to chloride?")];
  if(s.zoom===1)return [t("水分子转身了","The water turns"),t("氯离子带负电，水分子带部分正电的氢端朝向它。|水能稳定分散开的离子。回到杯子旁，圈住油层比较。","Chloride is negative. The slightly positive hydrogen ends now face inward.|Water stabilizes the separated ions. Go back and circle the oil layer to compare.")];
  if(s.zoom===2)return [t("一滴油的边界","Inside one droplet"),t("油和水之间的吸引不足以让它们充分混合。小油滴仍有边界，碰到一起还能合并。|密度决定油浮在哪一层。它不能解释为什么有两层。","Oil and water mix poorly. Even tiny droplets have a boundary and can join up again.|Density tells us which layer floats. It doesn’t explain why there are two layers.")];
  if(s.cups.every(v=>v===null))return [t("两杯清水","Two glasses of water"),t("把盐拖进一杯，把油拖进另一杯。|用笔在水里绕圈搅拌。你能让两样东西都消失吗？","Drag salt into one glass and oil into the other.|Stir with a loop of your pen. Can you make both disappear?")];
  if(s.cups.includes(null))return [t("再做一杯对照","Make a comparison"),t("把另一种材料拖进空着的那杯水。再用笔绕圈搅拌。","Drag the other ingredient to the remaining glass of water. Stir each glass with a loop.")];
  if(u<.78&&s.stirred[s.last])return [t("再等一等","Give it a moment"),t("看那些小点。它们会保持分散，还是重新聚在一起？","Follow the little dots. Will they stay apart or come back together?")];
  if(!s.stirred.every(Boolean))return [t("用笔当勺子","Your pen is a spoon"),s.stirred.some(Boolean)?t("现在用同样的动作搅拌另一杯。留意水面和杯底。","Stir the other glass the same way. Watch the surface and the bottom."):t("在任意一杯水里画个圈，看看搅拌能改变什么。","Draw a loop inside either glass. Watch what stirring changes.")];
  return [t("消失了吗？","Gone for good?"),t("盐粒看不见了。油滴却重新浮成一层。|在盐水里圈一小块，或圈住油层，看看放大后的样子。","The salt grains have vanished. The oil has gathered back into a layer.|Circle a patch of salt water or the oil layer to look closer.")];
 }
 function magnify(s,{c,line,label,circle,progress}){
  const oilView=s.zoom===2;
  label(oilView?t("油滴和水","Oil and water"):t("水分子与离子","Water around an ion"),310,51,25);
  const center=[310,290];
  circle(...center,193,"#fff","#777",1);
  function water(x,y,a){
   const ends=[-.91,.91].map(q=>[x+28*Math.cos(a+q),y+28*Math.sin(a+q)]);
   for(const p of ends)line([[x,y],p]);
   circle(x,y,16);label("O",x,y+5,15);
   for(const p of ends){circle(...p,10);label("H",p[0],p[1]+4,10)}
  }
  for(let i=0;i<6;i++){
   const a=i*Math.PI/3;
   const rot=s.flipped?(s.zoom===1?progress:1-progress):0;
   water(310+126*Math.cos(a),290+126*Math.sin(a),oilView?a+i:a+rot*Math.PI);
  }
  if(oilView){
   circle(...center,70,"#fafafa");
   for(let i=-2;i<3;i++)line(Array.from({length:7},(_,j)=>[268+j*14,290+i*20+(j%2?6:-5)]),"#333",1.8);
   label(t("边界","boundary"),485,171,18);line([[430,175],[363,244]])
  }else{
   circle(...center,38);label(s.zoom?"Cl−":"Na+",310,299,26);
   label(t("点离子切换","Tap the ion to switch"),310,535);
   label(t("氧端 δ−    氢端 δ+","Oxygen δ−      Hydrogen δ+"),310,575,17);
  }
 }
 return {
 title:t("为什么盐能溶解，油却会分层？","Why does salt dissolve while oil stays separate?"),
 name:t("化学　/　水里有什么","Chemistry　/　Inside a glass"),
 caption:t("粒子示意图，时间加速，大小与数量不按比例。","Particle model · Time compressed. Sizes and counts are illustrative."),
 tools:`<button id="cups">${t("回到杯子","Back to glasses")}</button>`,
 initial:()=>({cups:[null,null],stirred:[false,false],zoom:null}),
 step:s=>s.zoom===null?1:3,ready:s=>s.stirred.every(Boolean),
 controls(s,$){$("cups").disabled=s.zoom===null},
 bind($,change){$("cups").onclick=()=>change(s=>{s.zoom=null;return 0})},
 start(s,[x,y]){
  if(s.zoom!==null)return "ion";
  if(y<148)return x<305?"salt":"oil";
  return "glass"
 },
 release(s,a,pts){
  const [x,y]=pts.at(-1),i=x<305?0:1;
  if(a==="ion"){
   if(s.zoom!==2&&Math.hypot(x-310,y-290)<70){s.zoom=1-s.zoom;s.flipped=true;return 920}
   return
  }
  if(Math.abs(x-xs[i])>119||y<200||y>500)return;
  s.last=i;
  if(a!=="glass"){
   const k=a==="salt"?0:1;
   if(s.cups[i]!==null||s.cups.includes(k))return;
   s.cups[i]=k;return 850
  }
  if(s.cups[i]===null||pts.length<6)return;
  const xx=pts.map(p=>p[0]),yy=pts.map(p=>p[1]);
  if(Math.min(Math.max(...xx)-Math.min(...xx),Math.max(...yy)-Math.min(...yy))<17)return;
  if(!s.stirred[i]){s.stirred[i]=true;return 2850}
  s.zoom=s.cups[i]===0?0:2;s.flipped=false;return 0
 },
 render(s,g){
  if(s.zoom!==null)return magnify(s,g);
  const {c,line,label,circle,action,stroke,progress}=g;
  function item(x,y,k){
   if(k)drop(c,x,y,23);
   else for(let i=0;i<10;i++){const px=x-27+(i%4)*14+(i>7?14:0),py=y+10-Math.floor(i/4)*12;c.save();c.translate(px,py);c.rotate((i%3)*.22);c.strokeStyle="#111";c.lineWidth=1.6;c.strokeRect(-5,-5,10,10);c.restore()}
  }
  xs.forEach((x,i)=>{
   item(x,68,i);label(names[i],x,127,21);
   const k=s.cups[i],u=s.last===i?progress:1;
   line([[x-120,189],[x-107,473],[x-102,483],[x+102,483],[x+107,473],[x+120,189]],"#111",2.6);
   for(let j=0;j<6;j++)line([[x-114+j*1.5,259+j*36],[x-97+j*1.5,259+j*36]],"#555",1);
   line([[x-116,259],[x+116,259]],"#111",1.5);
   if(k!==null){
    const stirred=s.stirred[i],mix=stirred?Math.min(1,u*4):0,settle=stirred?Math.min(1,Math.max(0,(u-.45)/.55)):1;
    if(k===1){
     const h=33*(1-mix+mix*settle);
     if(h>1){line([[x-116,259+h],[x+116,259+h]]);for(let j=-113;j<102;j+=10)line([[x+j,259+h],[x+j+h*.45,260]],"#555",1)}
    }
    for(let j=0;j<44;j++){
     const px=x-84+(j*47)%168,py=300+(j*67)%156;
     const angle=u*9+j*.73;
     const tx=x+(px-x)*.65+Math.sin(angle)*32,ty=369+(py-369)*.6+Math.cos(angle)*33;
     if(k===0){
      const alpha=1-settle*mix;
      c.save();c.globalAlpha=alpha;c.strokeStyle="#222";c.lineWidth=1.3;
      c.strokeRect((1-mix)*(x-72+(j%15)*10)+tx*mix,(1-mix)*(177+u*291-10*Math.floor(j/15))+ty*mix,7,7);c.restore()
     }else if(mix>0&&settle<1)circle(tx,275+(ty-275)*mix*(1-settle),2+j%5,"white","#111",1.15)
    }
   }
   label(k===null?t("清水","Water"):names[k]+t(" + 水"," + water"),x,531,21)
  });
  if(stroke&&["salt","oil"].includes(action))item(...stroke.at(-1),Number(action==="oil"))
 },
 explain,
 summary:()=>t("两杯都搅拌过。油滴重新聚成一层，盐粒却不见了。|水分子围住分散的离子，盐还在水里。搅拌能打散油滴，却不能让油充分溶解。|在图旁写下你的发现。","Both glasses were stirred. The oil formed a layer again. The salt stayed in the water as separate ions.|Stirring breaks oil into drops. Dissolving separates salt into ions that water surrounds.|Write your discovery on the sketch.")
 }
}
