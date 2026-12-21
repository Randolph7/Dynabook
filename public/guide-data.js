import {english} from "./guide-en.js";
// Content packs. A step presents observations, a question and feedback for each choice.
export const guides={
  gravity:{
    facts:[{ref:"受力与运动",text:"两颗星相互作用的力一样大，但加速度大小 a=F/m，质量越大，加速度越小。加速度表示速度变化快慢。仅凭质量或受力不能判断当前速度大小。"}],
    match:/^(万有引力|引力|牛顿引力|牛顿万有引力)(定律)?[？?。！!]*$|引力.*(质量|距离|大小|平方)|(距离|质量).*引力/,
    title:"万有引力 · 相隔多远？",source:"牛顿引力定律 · 质点模型",
    question:"两颗星离得越远，彼此的吸引力怎样变？",
    steps:[
      {title:"先猜一次",prompt:"两颗星的质量不变，中心间距变成原来的两倍。你猜引力还剩多少？",visual:"pair",choices:["一半","四分之一","不变"],reply:["你猜的是反比。下一页把间距拉到两倍，看看读数。","记住这个猜想，试着用读数验证它。","下一页只改变距离，看看读数是否保持不变。"]},
      {title:"只改变距离",prompt:"拖动右边的星，或选一个间距。先看两倍，再看三倍，比较箭头和读数。",visual:"pair",labels:["原间距","两倍","三倍"],observations:["中心间距 r，两边的引力大小相等，记为 F。","中心间距 2r，两边都受到 F/4 的力。","中心间距 3r，两边都受到 F/9 的力。"],ask:"间距变成三倍，引力还剩多少？",choices:["三分之一","九分之一"],correct:1,reply:["再看三倍间距的读数。分母是 3 × 3。","对。两倍对应四分之一，三倍对应九分之一。"]},
      {title:"让一颗星变重",prompt:"回到原间距。只增加右边那颗星的质量，比较两支箭头。",visual:"pair",labels:["质量相同","右边质量加倍"],observations:["两个质量都为 m，间距为 r，力的大小记为 F。","右边质量变成 2m，两边受力都变成 2F。箭头等长、方向相反。"],ask:"质量小的那颗星受到的引力会更大吗？",choices:["会","不会，力一样大"],correct:1,reply:["注意两边的箭头。相互作用力大小相等，质量较小的星加速度更大。","两颗星受力相等，质量小的那颗加速度更大。"]},
      {title:"把规律用一次",prompt:"右边的星质量加倍，同时把两颗星的间距拉到原来的两倍。以最初的 F 为准。",visual:"pair",ask:"两种变化合在一起，引力是多少？",choices:["2F","F/2","F/4"],correct:1,reply:["还要考虑间距翻倍使引力变为四分之一。","质量贡献 2 倍，距离贡献 1/4，合起来是 1/2。","还要乘上质量增加带来的 2 倍。"]}
    ],
    summary:"在质点模型中，两物体相互吸引，力大小相等、方向相反。质量乘积翻倍，引力翻倍；中心间距翻倍，引力变为四分之一。",
    formula:"F = G m₁ m₂ / r²",reflect:"如果两颗星的质量都加倍，距离也加倍，引力会变吗？为什么？",answer:"两份质量各乘 2，分子变为 4 倍。间距平方也变为 4 倍，所以引力不变。"
  },
  chemistry:{
    facts:[{ref:"乳化与分层",text:"搅拌会把食用油暂时打散成小油滴，整片油层不再明显。没有乳化剂的情况下，静置后油滴可聚并重新分层。油滴仍然存在，不能据此判断已经溶解。"}],
    match:/^(化学|溶解|溶解度|盐和油)[？?。]*$|食盐.*水|油.*(水|溶解)|盐.*油|水.*(溶解|油)/,
    title:"化学 · 看不见的盐",source:"化学剧本 · Solubility · 溶解与分层",
    question:"盐和油都放进水里，为什么只有盐看不见了？",
    steps:[
      {title:"两杯水",prompt:"在室温下，把少量食盐、食用油分别加入清水。搅拌后静置，你猜会看到什么？",visual:"cups",choices:["都溶解了","盐溶解，油分层","都沉到底部"],reply:["先别用搅拌时的样子下结论，等水静下来。","下一页比较刚搅拌和静置后的差别。","看一看，食用油最终在杯子的哪一层？"]},
      {title:"搅一搅，再等一等",prompt:"依次观察加入、搅拌和静置。小圆圈代表看得见的油滴，盐杯中的小点表示微观分布。",visual:"cups",labels:["加入","搅拌","静置"],observations:["左杯底部有盐粒，右杯水面有油。","盐粒逐渐溶解。油被打散成小滴，暂时分散在水中。","足量水中的少量食盐已溶解，油滴重新聚成油层。"],ask:"刚搅拌时看不到整层油，能说明它溶解了吗？",choices:["能","不能，要看静置后的分层"],correct:1,reply:["小油滴暂时分散在水里，静置后又聚到一起。","对。分散成小滴和溶解是两件事。"]},
      {title:"如果油变重呢？",visual:"density",prompt:"做个思想实验。假设只改变这层液体的密度，保持它与水不互溶。",labels:["比水轻","比水重"],observations:["不互溶的液体比水轻时在上层。","假想液体变得比水重，就沉到底层，仍然分层。"],ask:"密度能告诉我们什么？",choices:["哪一层在上面","是否一定能溶解"],correct:0,reply:["对。已知两种液体分层时，密度影响上下位置。","改变密度并没有让两层消失。"]},
      {title:"看看水分子的两端",prompt:"水分子的氧端略带负电，氢端略带正电。切换离子，看看周围的水分子怎样转向。",visual:"ions",labels:["钠离子 Na⁺","氯离子 Cl⁻"],observations:["水分子的氧端朝向带正电的钠离子。","水分子的氢端朝向带负电的氯离子。"],ask:"水分子为什么会换方向？",choices:["不同电荷相互吸引","氯离子更重"],correct:0,reply:["水分子在离子周围这样排列，有助于稳定分散在水中的离子。","注意哪一端略带正电、哪一端略带负电。"]}
    ],
    summary:"水分子能包围并稳定分散的钠离子和氯离子。食用油的主要成分与水相互作用较弱，通常分层。搅拌能分散油滴，密度影响上下位置。",formula:"分散 ≠ 溶解",reflect:"有人说油只是因为轻才不溶于水。你会用刚才哪一次观察回应？",answer:"只改变密度的思想实验里，液体从上层换到了下层，却仍不互溶。浮沉与能否溶解要分开解释。"
  },
  history:{
    match:/^(历史|罗马史|古罗马|罗马共和国)[？?。]*$|凯撒|罗马共和国.*(复兴|衰落|瓦解|帝制)|屋大维/,
    title:"历史 · 凯撒之后",source:"罗马共和国微课 · 简笔分镜 S00–S09（教学示意）",
    question:"刺杀了凯撒，为什么罗马共和国仍没能复兴？",
    steps:[
      {title:"回到元老院",prompt:"公元前 44 年，凯撒遇刺。一些刺杀者想借此恢复共和政治。如果你身在当时，最想先查哪条线索？",visual:"image",images:["S01"],choices:["谁掌握军队","土地归谁","谁能制止政治暴力"],reply:["记下军队的效忠对象。先看凯撒死后谁开始分配权力。","留意土地与财富的分配。先看看接下来谁取得了权力。","留意冲突如何解决。先看权力转移是否依靠选举。"]},
      {title:"按年份翻看现场",prompt:"从公元前 44 年往后翻。公元前的年份数字越小，时间越晚。",visual:"image",labels:["前 44 年","前 43 年","前 31 年","前 27 年"],images:["S01","S02","S03","S04"],observations:["凯撒遇刺。刺杀者的政治目标与事件的实际后果需要分开。","屋大维、安东尼和雷必达组成后三头同盟，获得非常权力。","亚克兴海战中，屋大维一方击败安东尼与克娄巴特拉的舰队。","屋大维获得“奥古斯都”称号。共和机构仍在，实际权力进一步集中。"],ask:"哪一件事最早表明权力并未直接回到原有共和秩序？",choices:["亚克兴海战","后三头同盟成立"],correct:1,reply:["海战发生在公元前 31 年。再看看公元前 43 年。","就在凯撒遇刺的次年，三人已经获得非常权力。"]},
      {title:"寻找持续的压力",visual:"image",prompt:"翻看三幅解释图。哪些矛盾会随着一个人离开而自动消失？",labels:["土地与财富","政治冲突","军队效忠"],images:["S05","S06","S07"],observations:["财富与土地集中使部分小农面临压力，社会矛盾没有随着刺杀消失。","围绕改革与权力的冲突越来越多地诉诸暴力，共和规则受到损害。","士兵的奖赏和退役安置常依赖将领。私人效忠可能压过对公共制度的服从。"],ask:"哪条线索最直接解释将领为什么能带兵争权？",choices:["士兵依赖将领兑现奖赏","凯撒死于公元前 44 年"],correct:0,reply:["这是因果机制。它提供了一种解释，但并不能单独解释全部变化。","日期能定位事件，却没有解释士兵为什么跟随将领。"]},
      {title:"形式与实权",visual:"image",prompt:"比较内战和元首制两幅图。留意共和机构还在不在，谁掌握了实际权力。",labels:["内战","元首制"],images:["S08","S09"],observations:["内战消耗了社会资源，也让掌握军队的政治人物更有影响力。","元首制保留了元老院等共和形式，权力却更多集中到屋大维手中。"],ask:"能凭元老院仍在就断定共和国已恢复吗？",choices:["能","不能，还要看谁实际掌权"],correct:1,reply:["机构的名称与它能作出的决定并不相同。","制度外形可以延续，权力分配却已经改变。"]}
    ],
    summary:"凯撒之死没有消除社会分化、政治暴力和军队对将领的私人效忠。内战与权力集中相互作用，罗马逐渐转向元首制。这是一种历史解释，结局并非注定。",formula:"机构仍在，权力已变",reflect:"选一个事件和一条长期压力，解释刺杀为什么没能恢复共和。",answer:"例如，军队对将领的依赖没有随凯撒之死消失。次年后三头同盟获得非常权力，说明刺杀并未把实权交还共和机构。"
  }
};
export function courseFor(topic,lang){
  const base=guides[topic],en=english[topic];
  if(lang!=="en"||!base||!en)return base;
  return {...base,...en,steps:base.steps.map((s,i)=>({...s,...en.steps[i]}))};
}
export function matchGuide(purpose){
  if(/^(universal gravitation|gravity|newton.s law of gravitation)$/i.test(purpose.trim()))return "gravity";
  if(/^(chemistry|solubility|salt and oil)$/i.test(purpose.trim()))return "chemistry";
  if(/^(history|ancient rome|roman republic|after caesar)$/i.test(purpose.trim()))return "history";
  return Object.keys(guides).find(key=>guides[key].match.test(purpose.trim().replace(/\s/g,"")))||"";
}
export function pairValues(step,index){
  const ratio=step===1?index+1:step===3?2:1;
  const mass=(step===2&&index===1)||step===3?2:1;
  return {ratio,mass,force:mass/(ratio*ratio)};
}
export function retrieve(guide,query,step){
  const clean=query.replace(/[\s，。？！、的了]/g,"");
  const pairs=[...new Set(Array.from(clean.slice(1),(_,i)=>clean.slice(i,i+2)))];
  const docs=guide.steps.flatMap((item,i)=>(item.observations||[item.prompt]).map((text,j)=>({
    ref:item.images?.[j]||item.title+" · "+(item.labels?.[j]||"问题"),text,step:i
  }))).concat(guide.facts||[]);
  const rank=d=>pairs.filter(pair=>d.text.includes(pair)).length*4+
    [...new Set(clean)].filter(ch=>d.text.includes(ch)).length+(d.step===step?2:0);
  const seen=new Set();
  return docs.sort((a,b)=>rank(b)-rank(a)).filter(d=>{
    if(seen.has(d.ref))return false;
    seen.add(d.ref);return true;
  }).slice(0,3).map(({ref,text})=>({ref,text}));
}
