import {republic,chronology} from "./republic.js";
function art(id,alt){
  return `<img class="art" src="rome/${id}.${id[0]==="D"?"png":"jpg"}" alt="${alt}">`;
}
export function rome({state,save,render,$,say:s}){
  const causes=[
    [s("社会不平等","Inequality"),"D02",s("财富与土地集中，普通农民的困境加剧了社会矛盾。","Wealth and land concentrated in fewer hands. Small farmers faced mounting pressures.")],
    [s("军权个人化","Military power"),"D03",s("士兵的奖赏和土地越来越依赖将领。私人忠诚可能压过对共和国的忠诚。","Soldiers depended on commanders for rewards and land. Personal loyalty could outweigh loyalty to the Republic.")],
    [s("政治冲突","Political conflict"),"D04",s("竞争者诉诸威胁和暴力，协商与制度约束受到削弱。","Threats and violence undermined negotiation and institutional checks.")]
  ];
  const events=[
    [44,s("凯撒遇刺","Caesar assassinated"),"H02",s("刺杀者希望恢复共和秩序，权力之争仍在继续。","The conspirators hoped to restore the Republic. The struggle for power continued.")],
    [43,s("后三头同盟","Second Triumvirate"),"D05",s("屋大维、安东尼和雷必达结成政治同盟。西塞罗在这一年遇害。","Octavian, Antony and Lepidus formed an alliance. Cicero was killed that year.")],
    [31,s("亚克兴海战","Actium"),"H05",s("屋大维一方击败了安东尼和克娄巴特拉的军队。","Octavian’s forces defeated those of Antony and Cleopatra.")],
    [27,s("元首制","Principate"),"H06",s("屋大维获称奥古斯都，掌握主导权，部分共和制度继续存在。","Octavian received the title Augustus. Republican institutions remained, but he held dominant power.")]
  ];
  if(state.page===0)return {
    title:s("01 · 公元前 44 年，罗马","01 · Rome, 44 BCE"),
    ...republic({$,say:s,state,save},causes),
    prompt:s("猜一猜，失去凯撒后，谁会掌权？","Who might hold power next?"),
    guide:s("划掉凯撒，共和国就能恢复吗？","Cross out Caesar. Does the Republic recover?"),
    explain:s("写下你的第一反应。最后一页会带回这段笔迹，看看你的解释发生了什么变化。","Write down your hunch. You’ll revisit this handwriting at the end.")};
  if(state.page===1)return {
    title:s("02 · 请教西塞罗","02 · Meet Cicero"),
    html:`<div class="guest">${art("H03","Cicero")}<div><h2>${s("西塞罗","Cicero")}</h2><small>106–43 BCE</small>
      <p id="voice">${s("我们试着让不同机构分享权力。如果有人能带着军队进入政坛，谁还能约束他？","We tried to share power. Who could restrain a man who brought an army into politics?")}</p></div></div>
      <small>${s("教学拟写，非史料原话。","Dramatized dialogue, not a quotation.")}</small>
      <div id="questions" class="row choices"><button>${s("谁制定法律？","Who passed laws?")}</button><button>${s("你害怕什么？","What did you fear?")}</button><button>${s("后来呢？","What came next?")}</button></div>
      ${art("D01",s("元老院、执政官和公民大会","Senate, consuls and assemblies"))}`,
    init(){
      const replies=[
        s("公民大会可以投票表决法案。元老院影响很大，但罗马并非只有元老院说了算。","Citizens voted on bills in assemblies. The Senate had influence, yet it could not decide everything."),
        s("我担心人们用军队替代辩论。即使凯撒死了，带兵的人依然能威胁对手。","I feared that armies would replace debate. Even after Caesar died, commanders could threaten their rivals."),
        s("【本子旁白】西塞罗死于公元前 43 年。他无法见证后来的海战和元首制。去时间线查证吧。","Notebook guide · Cicero died in 43 BCE. He could not witness Actium or the Principate. Check the timeline.")];
      const buttons=[...$("questions").children];
      buttons.forEach((b,i)=>b.onclick=()=>{
        buttons.forEach(el=>el.classList.toggle("on",el===b));
        $("voice").textContent=replies[i];
      });
    },
    prompt:s("你最想问他什么？","What would you ask him?"),
    guide:s("谁能制约谁？","Who could check whom?"),
    explain:s("元老院、执政官和公民大会分担权力。西塞罗是共和制度的支持者，代表了当时的一种立场。","The Senate, consuls and assemblies shared power. Cicero defended republican institutions. His is one perspective.")};
  if(state.page===2){
    const index=state.factor||0;
    return {title:s("03 · 刺杀后依旧存在的问题","03 · What survived the assassination?"),
      html:`<div class="row choices">${causes.map(([name],i)=>`<button class="${index===i?"on":""}" data-factor="${i}">${name}</button>`).join("")}</div>
      ${art(causes[index][1],causes[index][0])}<p class="result">${causes[index][2]}</p>
      <p>${s("哪一条线索最直接支持这幅图？","Which clue most directly supports this diagram?")}</p>
      <div class="row choices" id="evidenceChoice">${[s("老兵向将领要土地","Veterans turn to generals for land"),s("政敌用暴力压制对方","Rivals intimidate opponents"),s("大地产扩张，小农失地","Estates grow, smallholders lose land")].map(t=>`<button>${t}</button>`).join("")}</div>
      <p id="reason" role="status"></p>`,
      prompt:s("写两个关键词，用箭头连接它们。","Link two of your own keywords with an arrow."),
      guide:s("点开三幅图，找出它们之间的关系。","Explore the three images. How do these problems interact?"),
      explain:s("例如，争取土地的诉求如何影响士兵对将领的忠诚？","How might the need for land affect soldiers’ loyalty to commanders?"),
      init(){
        const studied=state.studied||=[];
        document.querySelectorAll("[data-factor]").forEach(b=>{
          if(studied.includes(+b.dataset.factor))b.textContent="✓ "+b.textContent;
          b.onclick=()=>{state.factor=+b.dataset.factor;save();render()};
        });
        [...$("evidenceChoice").children].forEach((b,i)=>b.onclick=()=>{
          const id=[1,2,0][i];
          if(id===index){
            if(!studied.includes(id)){studied.push(id);save();render()}
            $("reason").textContent=s("✓ 找到了直接证据。","✓ Direct match.")+" "+studied.length+" / 3";
          }else $("reason").textContent=s("有关联，但它更直接指向","Related, but it points more directly to ")+causes[id][0];
        });
      }};
  }
  if(state.page===3){
    return {title:s("04 · 接下来的十七年","04 · The next seventeen years"),
      ...chronology({$,say:s,state,save},events),
      prompt:s("哪件事最能改变你的猜想？","Which event challenges your first idea?"),
      guide:s("把每件事拖到时间线上，看看权力去了哪里。","Place events on the timeline. Where did power go?"),
      explain:s("日期按公元前排列，数字越小，时间越晚。观察军队和政治权力由谁掌握。","BCE years count down. Track control of armies and political power.")};
  }
  const links=state.links||=[];
  const cards=causes.map(c=>c[0]).concat(s("内战与政治动荡","Civil wars and instability"),s("走向元首制","Towards the Principate"));
  const coords=[[135,52],[400,52],[665,52],[400,209],[400,347]];
  const count=links.length;
  return {title:s("05 · 把原因连起来","05 · Connect the causes"),
    html:`<svg viewBox="0 0 800 405" id="map">
      <defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5 0 10Z" fill="#215987"/></marker></defs>
      ${links.map(i=>`<path d="M${coords[i][0]} ${coords[i][1]+35} L400 ${coords[i===3?4:3][1]-37}" marker-end="url(#tip)" stroke="#215987" stroke-width="4"/>`).join("")}
      ${cards.map((label,i)=>`<g transform="translate(${coords[i].join(" ")})"><rect x="${i<3?-119:-175}" y="-35" width="${i<3?238:350}" height="70" rx="10" stroke="#215987" fill="${links.includes(i)?"#e4f2ec":"#fffef9"}"/><text y="8" text-anchor="middle" fill="#203043" font-size="23">${label}</text></g>`).join("")}
      <path id="wire" stroke="#203043" stroke-width="3" fill="none"/></svg>
      <div class="row"><p id="count" class="result">${count} / 4</p><button id="unlink">${s("清除连线","Reset links")}</button></div>
      ${[0,2].filter(i=>state.ink[i].length).map(i=>`<small>${i===0?s("最初的猜想","First prediction"):s("我的关键词","My keywords")}</small><canvas class="hand" data-hand="${i}"></canvas>`).join("")}`,
    prompt:s("现在用一句话回答开头的问题。","Answer the opening question in one sentence."),
    guide:count===4?s("如果只去掉凯撒，哪些连线还在？","Remove Caesar. Which links remain?"):s("用笔把三个原因连向动荡，再从动荡连向结果。","Draw from each cause to instability, then from instability to the outcome."),
    explain:s("连线表示促成因素。多种压力互相影响，元首制只是可能结果之一。","Arrows show contributing factors. These pressures interacted. The outcome was not inevitable."),
    init(){
      $("unlink").onclick=()=>{state.links=[];save();render()};
      const map=$("map");
      let src=-1,pointer=null;
      function point(e){
        const pt=map.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
        return pt.matrixTransform(map.getScreenCTM().inverse());
      }
      map.onpointerdown=e=>{
        if(pointer!==null)return;
        const {x,y}=point(e);
        src=coords.findIndex(([a,b],i)=>i<4&&Math.abs(x-a)<(i<3?120:175)&&Math.abs(y-b)<46);
        if(src<0)return;
        pointer=e.pointerId;map.setPointerCapture(pointer);
      };
      map.onpointermove=e=>{
        if(e.pointerId!==pointer)return;
        const p=point(e);$("wire").setAttribute("d","M"+coords[src].join(" ")+" L"+p.x+" "+p.y);
      };
      map.onpointerup=map.onpointercancel=map.onlostpointercapture=e=>{
        if(e.pointerId!==pointer)return;
        pointer=null;$("wire").removeAttribute("d");
        if(e.type!=="pointerup")return;
        const p=point(e),[a,b]=coords[src===3?4:3];
        if(Math.abs(p.x-a)<185&&Math.abs(p.y-b)<54){
          if(!links.includes(src))links.push(src);
          save();render();
        }else $("count").textContent=s("试着把线画进下一个框。","End inside the next box.");
      };
    }};
}
