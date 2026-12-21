import {captions} from "./guide-en.js";
import {inkPen} from "./inkpen.js";
import {pairValues} from "./guide-data.js";

function pair(p,page,index){
  const {ratio,mass,force}=pairValues(page,index);
  const x=155,y=270,u=x+220*ratio;
  p.text(page===2?"固定间距，改变质量":page===3?"两个条件同时改变":"比较两颗星的中心间距",65,60,32);
  for(const [cx,r,m] of [[x,47,"m"],[u,mass===1?47:63,mass===1?"m":"2m"]]){
    p.circle(cx,y,r);p.dot(cx,y);
    p.arc(cx+10,y-5,r-5,1.74,2.92,2);
    p.arc(cx-7,y-10,12,3.6,5.5,2);
    p.text(m,cx,y-r-34,30,"center");
    p.line(cx,y+r+8,cx,405,2,true);
  }
  p.line(x,401,u,401);p.line(x,391,x,411);p.line(u,391,u,411);
  p.text((ratio===1?"":ratio)+"r",(u+x)/2,440,34,"center");
  if(page===1||page===2){
    // Direction is independent of the quantitative scale below.
    for(const [start,sign] of [[x,1],[u,-1]]){
      p.arrow(start,y,start+sign*84,y,4);
    }
    p.text("箭头只表示方向",763,58,22,"center");
    p.text("引力大小",68,533,26);
    p.line(215,532,805,532,2,true);
    p.line(215,532,215+force*275,532,9);
    p.text(force===1?"F":force===2?"2F":"F / "+Math.round(1/force),820,532,30);
    if(page===1){p.text("左右拖动",u,112,24,"center");p.line(375,143,815,143,1.8,true)}
  }else p.text("引力会变成原来的多少？",500,530,31,"center");
}
function cup(p,x,y){
  p.poly([[x-140,y-125],[x-128,y+116],[x-119,y+125],[x+119,y+125],[x+128,y+116],[x+140,y-125]],4);
  p.line(x-135,y-65,x+135,y-65);
  for(let i=0;i<5;i++)p.line(x-130,y-34+i*28,x-110+i%2*7,y-34+i*28,2);
}
function layer(p,x,y){
  p.line(x-127,y,x+127,y);p.line(x-129,y+42,x+129,y+42);
  for(let i=-118;i<110;i+=15)p.line(x+i,y+39,x+i+15,y+3,2);
}
function cups(p,page,i,density){
  const y=302;
  if(density){
    p.text("思想实验  /  只改变密度",65,60,32);
    cup(p,430,y);const top=i?y+81:y-65;layer(p,430,top);
    p.line(484,top+21,624,top+21,2);p.text("假想液体",640,top+21,26);
    p.text("水",430,i?y:y+63,30,"center");
    p.text(i?"比水重，沉到下层":"比水轻，浮在上层",500,520,32,"center");return;
  }
  p.text(page===0?"同样多的水，分别加入两种物质":["刚加入","刚搅拌","静置之后"][i],64,62,32);
  for(const [x,name] of [[274,"少量食盐"],[726,"食用油"]]){
    cup(p,x,y);p.text(name,x,495,30,"center");
  }
  for(let k=0;k<24;k++){
    const a=k%8,b=Math.floor(k/8);
    if(!i){const x=203+a*19+b*3,v=396+b*10;p.poly([[x,v],[x+7,v],[x+7,v+7],[x,v+7],[x,v]],2)}
    else p.dot(180+a*27+Math.sin(k)*6,262+b*60+Math.cos(k)*10,3);
  }
  if(i===1){
    for(let k=0;k<19;k++)p.circle(643+k%5*40+7*Math.sin(k),260+Math.floor(k/5)*46,5+(k%4)*2,2);
  }else layer(p,726,237);
  p.text(i?"小点表示溶解的离子，实际肉眼看不到":"观察杯底与水面",500,565,23,"center");
}
function ions(p,i){
  p.text("水分子怎样围住离子？",68,60,32);
  const x=427,y=321;
  p.circle(x,y,56);p.text(i?"Cl⁻":"Na⁺",x,y,36,"center");
  for(let n=0;n<6;n++){
    const a=n*Math.PI/3,sign=i?-1:1;
    const ox=x+(i?202:151)*Math.cos(a),oy=y+(i?202:151)*Math.sin(a);
    for(const b of [a-.91,a+.91]){
      const hx=ox+sign*63*Math.cos(b),hy=oy+sign*63*Math.sin(b);
      p.line(ox+28*sign*Math.cos(b),oy+28*sign*Math.sin(b),hx-17*sign*Math.cos(b),hy-17*sign*Math.sin(b),2);p.circle(hx,hy,17);p.text("H",hx,hy,22,"center");
    }
    p.circle(ox,oy,28);p.text("O",ox,oy,28,"center");
  }
  p.text("O  氧端  δ−",737,245,26);
  p.text("H  氢端  δ+",737,313,26);
  p.text("δ 表示部分电荷",737,394,22);
}
export function sketch(canvas,kind,page,index,en=false){
  const pen=inkPen(canvas.getContext("2d")),p=pen.tools;
  if(en){
    const text=p.text;
    p.text=(label,x,y,size,align)=>text(captions[label]||label,x,y,size,align);
  }
  if(kind==="pair")pair(p,page,index);
  if(kind==="cups"||kind==="density")cups(p,page,index,kind==="density");
  if(kind==="ions")ions(p,index);
  return pen.paint;
}
