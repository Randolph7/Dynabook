import {gesture,clamp} from "./gesture.js";
export function republic({$,say:s,state,save},causes,events){
  const bottom=s("权力如何重新分配？","Who takes power now?");
  const clues=[
    s("土地与财富的分配，会因一人离场而自动改变吗？","Did removing one man redistribute land and wealth?"),
    s("老兵仍需安置。谁能给他们土地和报酬？","Veterans still needed land. Who could reward them?"),
    s("元老院各派与将领的权力竞争还在继续。","Rival senators and commanders continued to compete.")
  ];
  const coords=[133,400,667];
  const html=`<svg viewBox="0 0 800 447" class="diagram" id="puzzle">
    <defs><clipPath id="bust"><circle cx="400" cy="108" r="79"/></clipPath></defs>
    <g id="rays" stroke="#7e94a8" stroke-width="2" stroke-dasharray="6 5">
      ${coords.map(x=>`<path d="M400 169 L${x} 260"/>`).join("")}</g>
    <g id="person"><circle cx="400" cy="108" r="86" stroke="#203043" fill="#fffef9" stroke-width="2"/>
    <image href="rome/H01.jpg" x="310" y="23" width="180" height="195" preserveAspectRatio="xMidYMid slice" clip-path="url(#bust)"/>
    <text x="400" y="224">${s("凯撒","Caesar")}</text></g>
    <text id="year44" x="400" y="105">${s("公元前 44 年","44 BCE")}</text>
    <text id="after44" x="400" y="143">${s("凯撒遇刺","Caesar assassinated")}</text>
    ${coords.map((x,i)=>`<g id="cause${i}"><rect x="${x-120}" y="257" width="240" height="70" rx="10" stroke="#215987" stroke-width="2" fill="#f4f8fb"/><text x="${x}" y="300">${causes[i][0]}</text></g>`).join("")}
    <g id="remaining"><path stroke="#b43d30" fill="none" stroke-width="2" d="M133 327 L315 385 M400 327V385 M667 327 L485 385"/><text x="400" y="420">${bottom}</text></g>
    <path id="cross" fill="none" stroke="#b43d30" stroke-width="6" stroke-linecap="round"/></svg>
    <div class="row"><button id="restore">${s("回到遇刺前","Before the assassination")}</button><button id="compare">${s("查看后世画作","See a later painting")}</button></div>
    <p id="clue" class="result" aria-live="polite"></p>
    <figure id="painting" hidden><img class="art" src="rome/H02.jpg" alt="Caesar"><figcaption>${s("后世的艺术重构，不能当作现场记录。","A later reconstruction, not eyewitness evidence.")}</figcaption></figure>`;
  function init(){
    const svg=$("puzzle");
    let start,stroke,hits,choice;
    function set(removed){
      svg.classList.toggle("removed",removed);
      $("cross").setAttribute("d","");
      $("clue").textContent=removed?s("三项问题都还在。用笔点一项，看看为什么。","All three remain. Tap one to investigate."):s("用笔划过凯撒的肖像。哪些问题会跟着消失？","Strike through Caesar’s portrait. Which pressures disappear?");
      for(let i=0;i<3;i++)$("cause"+i).classList.remove("chosen");
    }
    set(false);
    gesture(svg,{
      begin(p){
        start=p; hits=false;stroke="M"+p.x+" "+p.y;
        choice=coords.findIndex(x=>Math.abs(p.x-x)<121&&p.y>=250&&p.y<=340);
      },
      move(p){
        if(choice!==-1||svg.classList.contains("removed"))return;
        stroke+=" L"+p.x+" "+p.y;
        if(Math.hypot(p.x-400,p.y-108)<76)hits=true;
        $("cross").setAttribute("d",stroke);
      },
      finish(p){
        if(choice!==-1){
          state.factor=choice;save();
          for(let j=0;j<3;j++)$("cause"+j).classList.toggle("chosen",j===choice);
          $("clue").textContent=clues[choice];return;
        }
        if(svg.classList.contains("removed"))return;
        const length=Math.hypot(p.x-start.x,p.y-start.y);
        const t=clamp(((400-start.x)*(p.x-start.x)+(108-start.y)*(p.y-start.y))/(length*length||1),0,1);
        const distance=Math.hypot(start.x+t*(p.x-start.x)-400,start.y+t*(p.y-start.y)-108);
        if(length>65&&(hits||distance<70))set(true);
        else $("cross").setAttribute("d","");
      },cancel(){$("cross").setAttribute("d","")}
    });
    $("restore").onclick=()=>set(false);
    $("compare").onclick=()=>{$("painting").hidden=!$("painting").hidden};
  }
  return {html,init};
}

export function chronology({$,say:s,state,save},events){
  const order=[2,0,3,1], slots=[103,301,499,697];
  const html=`<svg viewBox="0 0 800 252" class="diagram" id="chronology">
  <path d="M44 183 H758" stroke="#6a88a3" stroke-width="2" stroke-dasharray="5 5"/>
  ${slots.map((x,i)=>`<rect id="slot${i}" x="${x-91}" y="155" width="182" height="84" rx="7" fill="#fffef9" stroke="#215987" stroke-dasharray="5 5"/><text x="${x}" y="219">${s("前 "+events[i][0],events[i][0]+" BCE")}</text>`).join("")}
  ${order.map((i,j)=>`<g id="event${i}" transform="translate(${slots[j]} 54)">
    <rect x="-91" y="-40" width="182" height="80" rx="8" fill="#fff5df" stroke="#997648"/>
    <text style="font-size:19px" y="6">${s(events[i][1],["Assassination","Triumvirate","Actium","Principate"][i])}</text></g>`).join("")}
  </svg>
  <div class="row"><button id="shuffle">${s("重新排","Try again")}</button><button id="reveal">${s("查看顺序","Show order")}</button></div>
  <p id="dateHint" class="result"></p><div id="evidence"></div>`;
  function init(){
    const svg=$("chronology");
    const done=state.placed||=[];
    let index;
    function show(i){
      const [year,name,id,description]=events[i];
      $("evidence").innerHTML=`<div class="guest"><img class="art" src="rome/${id}.${id[0]==="D"?"png":"jpg"}" alt="${name}"><div><strong>${year} BCE · ${name}</strong><p>${description}</p></div></div>`;
    }
    function draw(){
      events.forEach((e,i)=>{
        const placed=done.includes(i), node=$("event"+i);
        node.setAttribute("transform",placed?`translate(${slots[i]} 142)`:`translate(${slots[order.indexOf(i)]} 54)`);
        node.classList.toggle("placed",placed);
      });
      $("dateHint").textContent=done.length===4?s("从左往右点事件，重看证据。","Tap each event to revisit the evidence."):
        s("把上方事件拖到对应的年份。","Drag an event to its date.")+"  "+done.length+" / 4";
      save();
    }
    draw();if(done.length)show(done.at(-1));
    gesture(svg,{
      begin(p){
        const j=slots.findIndex(x=>Math.abs(p.x-x)<96);
        if(j<0)return false;
        if(p.y>100){if(done.includes(j))show(j);return false}
        index=order[j];if(done.includes(index))return false;
        svg.append($("event"+index));
      },
      move(p){$("event"+index).setAttribute("transform",`translate(${clamp(p.x,91,709)} ${clamp(p.y,40,210)})`)},
      finish(p){
        const target=slots.findIndex(x=>Math.abs(p.x-x)<98);
        if(p.y>102 && target===index){done.push(index);draw();show(index)}
        else{
          draw();
          if(p.y>102&&target>=0)$("dateHint").textContent=index>target?s("这件事发生得更晚，再往右试试。","It happened later. Try further right."):s("这件事发生得更早，再往左试试。","It happened earlier. Try further left.");
        }
      },cancel:draw
    });
    $("shuffle").onclick=()=>{done.length=0;$("evidence").replaceChildren();draw()};
    $("reveal").onclick=()=>{done.splice(0,done.length,0,1,2,3);draw();show(0)};
  }
  return {html,init};
}
