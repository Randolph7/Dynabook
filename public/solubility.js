import {bench,mix,orient} from "./water.js";
function cups(s){
  const ions=Array.from({length:12},(_,i)=>{
    const x=78+(i%4)*65,y=160+Math.floor(i/4)*48;
    return `<g class="crystal" style="--x:${x}px;--y:${y}px" transform="translate(${134+i%4*16} ${235+Math.floor(i/4)*16})">
      <rect width="15" height="15" fill="#b2bfca"/><text y="12" x="7">${(i+Math.floor(i/4))%2?"Cl⁻":"Na⁺"}</text></g>`;
  }).join("");
  const glass=`<path fill="#e4f0fa" stroke="none" d="M35 120 Q105 112 170 120 T305 120 V284 Q305 300 289 300 H51 Q35 300 35 284Z"/>
    <path fill="none" stroke-width="3" d="M35 38 V284 Q35 300 51 300 H289 Q305 300 305 284 V38 M35 120 Q105 112 170 120 T305 120"/>`;
  return `<svg id="cups" viewBox="0 0 720 365" class="diagram">
    <g stroke="#20242a">${glass}<g transform="translate(370 0)">${glass}</g>
    ${ions}<ellipse id="oil" cx="540" cy="54" rx="25" ry="25" stroke-width="2.8" fill="#f8e5b6"/></g>
    <text x="170" y="342">${s("食盐 + 水","Salt + water")}</text>
    <text x="540" y="342">${s("油 + 水","Oil + water")}</text></svg>`;
}
function hydration(s){
  const ion=(cx,positive)=>`<g transform="translate(${cx} 165)">
    <circle r="37" fill="#ecf6ff"/><text y="7">${positive?"Na⁺":"Cl⁻"}</text>
    ${Array.from({length:5},(_,i)=>`<g transform="rotate(${72*i})">
    <path d="M42 0 H81" stroke-dasharray="4 5"/>
    <g transform="translate(108 0)"><g ${i===0?`id="ring${cx}"`:""} style="transform:rotate(${positive?0:180}deg)">
    ${i===0?'<circle r="37" stroke="#b43d30" fill="none" stroke-dasharray="4 5"/>':""}
    <path d="M21 -18 L0 0 21 18" fill="none"/><circle r="15" fill="#d4e7f3"/><circle cx="21" cy="-18" r="9" fill="white"/><circle cx="21" cy="18" r="9" fill="white"/></g></g></g>`).join("")}
    <text y="181">${positive?s("氧端 δ− 朝内","Oxygen δ− faces in"):s("氢端 δ+ 朝内","Hydrogen δ+ faces in")}</text></g>`;
  return `<svg id="molecules" viewBox="0 0 720 373" class="diagram" stroke="#215987" stroke-width="2">${ion(175,true)}${ion(545,false)}</svg>`;
}
export function chemistry({say:s,state,$,save,render}){
  const n=state.page;
  const questions=[
    [s("糖为什么能溶于水？","Why can sugar dissolve in water?"),[s("能和水形成氢键","It forms hydrogen bonds with water"),s("因为它比水轻","It weighs less than water")],0],
    [s("油更容易与哪种液体混合？","What mixes more readily with oil?"),[s("水","Water"),s("非极性溶剂","A nonpolar solvent")],1],
    [s("食盐能大量溶于汽油吗？","Can a lot of salt dissolve in gasoline?"),[s("能，因为是液体","Yes, it is a liquid"),s("很难，离子缺乏稳定作用","No, ions are poorly stabilized")],1]
  ];
  if(n===0)return {
    title:s("01 · 先猜一猜，再动手","01 · Predict and try"),html:bench(s),
    init(){mix({$,say:s,eink:document.body.classList.contains("eink")})},
    prompt:s("画下两杯水一会儿的样子。","Sketch both cups a moment later."),
    guide:s("用笔把盐和油拖进水里，试试放在同一杯。","Drag salt and oil into water. Try both in the same cup."),
    explain:s("在有油的水里划几圈，抬笔观察。左、右两杯都能重复试。离子用放大示意图表示。","Stir the oil with your pen. Lift it and watch. Ions are shown magnified.")};
  if(n===1)return {
    title:s("02 · 同时观察两杯水","02 · Watch both cups"),
    html:cups(s)+`<div class="row"><button id="play" class="primary">${s("开始实验","Run experiment")}</button><button id="reset">${s("复位","Reset")}</button></div>
      <label for="density">${s("思想实验 · 只改变油滴的密度","Thought experiment · Change only the drop’s density")}</label>
      <input id="density" aria-label="${s("相对水的密度","Density relative to water")}" type="range" min="70" max="130" step="1" value="85"/>
      <p class="result" id="observation" aria-live="polite"></p>`,
    guide:s("如果油比水重，沉到了杯底，它就溶解了吗？","If the oil sank to the bottom, would it be dissolved?"),
    explain:s("看粒子有没有分散到整杯水里。左杯放大显示盐中的离子，右杯显示油滴的宏观变化。","Look for particles spreading throughout the water. The left cup magnifies ions, the right shows a visible oil drop."),
    prompt:s("写下「浮」和「溶」的区别。","How is floating different from dissolving?"),
    init(){
      function experiment(){
        const d=Number($("density").value);
        $("cups").classList.add("mixed");
        $("oil").style.transform=d<100?"translateY(60px) scale(2.65,.42)":d===100?"translateY(141px)":"translateY(232px) scale(2,.46)";
        $("observation").textContent=(d/100).toFixed(2)+s(" 倍水的密度 · "," × water density · ")+
          (d<100?s("浮在水面","Floats"):d===100?s("悬浮在水中","Suspended"):s("沉到杯底","Sinks"))+s("，仍然没有溶解。"," and still separate.");
      }
      $("density").oninput=experiment;
      $("play").onclick=experiment;
      $("reset").onclick=()=>{$("cups").classList.remove("mixed");$("observation").textContent="";$("density").value=85;$("oil").style.transform=""};
    }};
  if(n===2)return {
    title:s("03 · 放大看水抓住了什么","03 · What does water attract?"),
    html:hydration(s)+`<p class="result" id="orientation">${s("大圆是氧，小圆是氢。用笔转动虚线圈里的水分子。","Large circles are oxygen, small ones hydrogen. Turn a circled water molecule.")}</p>
      <details><summary>Svante Arrhenius · 1903</summary>${s("阿伦尼乌斯研究了电解质在水中解离成离子的现象，获得了 1903 年诺贝尔化学奖。","Arrhenius received the 1903 Nobel Prize in Chemistry for his work on electrolytic dissociation.")}</details>`,
    init(){orient({$,say:s})},
    guide:s("为什么同一个水分子，在两边的朝向不同？","Why do the water molecules face different ways?"),
    explain:s("氧端略带负电，氢端略带正电。水分子包围并稳定离子，这叫水合。油中的长烃链很难与水形成同样有利的相互作用。","Water’s oxygen end is slightly negative and the hydrogen ends slightly positive. Water surrounds and stabilizes ions. Long hydrocarbon chains in oil interact less favorably with water."),
    prompt:s("画一个水分子，标出靠近 Na⁺ 的一端。","Draw water and mark the end nearest Na⁺.")};
  if(n===3)return {
    title:s("04 · 留下你的解释","04 · Explain it"),
    html:`<div class="sentence">${s("油浮起来，和它的 ______ 有关。<br>盐能溶解，和水对 ______ 的吸引有关。","Oil floats because of its ______.<br>Salt dissolves as water attracts its ______.")}</div>
      <p class="suggestion ${state.kept?"kept":""}">${s("相似相溶是一条经验规律。可以先比较粒子间的吸引作用。","Like dissolves like is a rule of thumb. Compare the attractions between particles.")}</p>
      <button id="keep">${state.kept?s("撤回提示","Undo keep"):s("保留这条提示","Keep this hint")}</button>`,
    guide:s("换成糖呢？没有离子也能溶于水吗？","What about sugar? Can something dissolve without ions?"),
    explain:s("糖分子有许多能与水形成氢键的羟基。水并不能溶解所有东西。","Sugar has many hydroxyl groups that can form hydrogen bonds with water. Water cannot dissolve everything."),
    prompt:s("用自己的话完成两句话。","Finish both sentences in your own words."),
    init(){$("keep").onclick=()=>{state.kept=!state.kept;save();render()}}};
  const answers=state.answers||=[];
  const score=questions.filter((q,i)=>answers[i]===q[2]).length;
  return {
    title:s("05 · 我的溶解笔记","05 · My solubility notes"),
    html:`<div class="mini">${cups(s)}</div>`+(state.ink[3].length?'<canvas class="hand" data-hand="3"></canvas>':"")+
      questions.map(([q,options,right],i)=>`<div class="quiz"><strong>${q}</strong><div class="row">${options.map((a,j)=>`<button data-q="${i}" data-a="${j}" class="${answers[i]===j?"on":""}">${answers[i]===j?(j===right?"✓ ":"× "):""}${a}</button>`).join("")}</div></div>`).join("")+
      `<p class="result">${score} / 3 · ${s("看吸引作用，不比谁更强。","Attraction, not strength.")}</p>`,
    prompt:s("用一句话向同学解释。","Explain it to a classmate."),
    guide:s("换一种物质，还能预测吗？","Can you predict a new substance?"),
    explain:s("可以改选答案。最后把你的手写解释和结果一起打印或保存为 PDF。","Try again if needed. Print the page with your handwriting, or save as PDF."),
    init(){
      $("cups").classList.add("mixed");
      document.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>{answers[+b.dataset.q]=+b.dataset.a;save();render()});
    }};
}
