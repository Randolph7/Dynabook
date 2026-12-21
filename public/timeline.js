export function historyLab(t){
 const years=[44,43,31,27],xs=[77,231,385,539],images={};
 const scenes=[
 [t("前44年 · 刺杀","44 BCE · The assassination"),t("凯撒遇刺。部分刺杀者想恢复共和。一个人消失了，权力回到元老院了吗？|圈住凯撒，翻到一年后。也可以在下方时间线上拖动。","Caesar is killed. Some conspirators hope to restore the Republic. Did power return to the Senate?|Circle Caesar to turn the page by one year, or drag along the timeline.")],
 [t("前43年 · 三人掌权","43 BCE · Three men"),t("屋大维、安东尼和雷必达结成后三头同盟，获得非常权力。|圈住一位将领，看看谁愿意为他们作战。","Octavian, Antony and Lepidus form the Second Triumvirate and receive extraordinary powers.|Circle a commander. Who would fight for these men?")],
 [t("前31年 · 亚克兴","31 BCE · Actium"),t("盟友成了对手。屋大维一方击败安东尼与克娄巴特拉的舰队。|圈住战船，追查内战的影响。或沿时间线拖到前27年。","Allies became rivals. Octavian’s forces defeated the fleet of Antony and Cleopatra.|Circle the ships to investigate civil war, or drag ahead to 27 BCE.")],
 [t("前27年 · 奥古斯都","27 BCE · Augustus"),t("屋大维获称奥古斯都。元老院还在。它的存在足以说明共和恢复了吗？|圈住奥古斯都，把职位和实权放在一起看。","Octavian receives the title Augustus. The Senate still exists. Does that mean the Republic is back?|Circle Augustus to compare public offices with actual power.")],
 [t("谁能兑现奖赏？","Who could reward troops?"),t("士兵的退役安置和奖赏常依赖将领。私人效忠可能压过对共和国的服从。|从士兵向将领画一条连线，沿这条线索继续。","Soldiers often depended on commanders for rewards and land after service. Personal loyalty could outweigh loyalty to Rome.|Draw a line from a soldier to the general.")],
 [t("内战中的筹码","An army behind a leader"),t("拥有忠实军队的政治人物能用武力争权。军队效忠只是其中一条线索。|把时间线拖到前31年，看看同盟后来怎样了。","Commanders could use loyal troops to compete for power. Military loyalty was one factor among many.|Drag to 31 BCE to see what became of the alliance.")],
 [t("机构与实权","Office and authority"),t("元老院仍在运作，奥古斯都却掌握了越来越多的权力。|沿时间线回到前43年对照，或整理你的发现。","The Senate continued to meet, yet much of the power now lay with Augustus.|Drag back to 43 BCE to compare, or collect your findings.")]
 ];
 const files=[1,2,3,4,7,8,9];
 function go(s,scene){
  s.scene=scene;s.seen=[...new Set([...s.seen,scene])];
  if(scene<4)s.year=scene;
  return 580
 }
 const yearAt=x=>Math.max(0,Math.min(3,Math.round((x-77)/154)));
 function summary(s){
  const seen=i=>s.seen.includes(i);
  return [
    seen(1)&&t("刺杀后次年，三个人获得非常权力。","One year after Caesar died, three men held extraordinary powers."),
    seen(4)&&t("将领能兑现奖赏，士兵对个人的效忠没有随凯撒消失。","Generals could secure rewards. Personal loyalties survived Caesar."),
    seen(2)&&t("亚克兴海战使屋大维击败了主要对手。","At Actium, Octavian defeated key rivals."),
    seen(3)?t("元老院仍在，实权却向奥古斯都集中。","The Senate survived, but authority shifted toward Augustus."):t("再查前27年的记录，看看元老院后来怎样。","Look at 27 BCE to check what became of the Senate."),
    t("在图旁写下你的解释。","Write your explanation on the sketch.")
  ].filter(Boolean).join("|")
 }
 return {
  title:t("为什么凯撒死后，共和国没有复原？","Why didn’t Caesar’s death restore the Republic?"),
  name:t("历史　/　追查罗马的权力","History　/　Following power in Rome"),
  caption:t("材料为现代教学插图，时间线依事件排列，间隔不代表年数。","Modern teaching illustrations · Event spacing is schematic. All dates are BCE."),
  tools:`<button id="back">${t("回到年代现场","Back to the event")}</button>`,
  initial:()=>({scene:0,year:0,seen:[0]}),
  ready:s=>s.seen.length>1,step:s=>s.scene===4?2:s.scene>4?3:1,
  controls(s,$){$("back").disabled=s.scene<4},
  bind($,change){$("back").onclick=()=>change(s=>go(s,s.year))},
  start(s,[x,y]){return y>489?"time":"inspect"},
  release(s,a,pts){
   const [x,y]=pts.at(-1);
   if(a==="time")return go(s,yearAt(x));
   if(s.scene===4){
    const [sx,sy]=pts[0];
    if(Math.abs(sx-288)>65&&sy>170&&Math.abs(x-288)<70&&y>100&&y<385)return go(s,5);
    return
   }
   const cx=pts.reduce((sum,p)=>sum+p[0],0)/pts.length,cy=pts.reduce((sum,p)=>sum+p[1],0)/pts.length;
   if(cy<85||cy>445||cx<45||cx>575||s.scene>=4)return;
   if((s.scene===0||s.scene===3)&&Math.abs(cx-310)>117)return;
   if(Math.hypot(x-pts[0][0],y-pts[0][1])>92)return;
   return go(s,[1,4,5,6][s.scene])
  },
  render(s,{c,label,line,circle,stroke,action,progress,draw}){
   const year=stroke&&action==="time"?yearAt(stroke.at(-1)[0]):s.year;
   const scene=stroke&&action==="time"?year:s.scene;
   const id=files[scene];
   if(!images[id]){
    const im=images[id]=new Image();im.onload=draw;im.src="/rome/S0"+id+".png"
   }
   const im=images[id];
   if(im.naturalWidth){
    const h=Math.min(460,605*im.height/im.width),w=h*im.width/im.height;
    c.save();c.beginPath();c.rect(0,0,620,scene<4?340:478);c.clip();
    c.filter="grayscale(1) contrast(1.28)";c.globalAlpha=.18+.82*progress;
    c.drawImage(im,310-w/2,12,w,h);c.restore()
   }
   if(scene<4)label([t("一位独裁者","One dictator"),t("后三头同盟","The Second Triumvirate"),t("同盟破裂","Allies become rivals"),t("元首制","The Principate")][scene],310,414,21);
   line([[xs[0],523],[xs[3],523]]);
   xs.forEach((x,i)=>{
    if(i===year)circle(x,523,15,"white","#111",1);
    circle(x,523,7,s.seen.includes(i)||i===year?"#111":"white");
    label(t("前"+years[i]+"年",years[i]+" BCE"),x,567,18)
   });
  },
  footer(s,{line,label}){
   if(s.seen.length<2)return;
   label(t("已查阅","My evidence"),0,408,17,"#111","left");line([[0,419],[355,419]],"#888",1);
   label(s.seen.map(i=>"S0"+files[i]).join("   "),0,452,15,"#111","left")
  },
  explain:s=>scenes[s.scene],summary
 }
}
