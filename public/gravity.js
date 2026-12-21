import {gesture,clamp} from "./gesture.js";
export function mountGravity({$,say:s}){
  document.querySelector("h1").textContent=s("远一倍，引力还剩多少？","Twice as far. How much pull?");
  $("board").innerHTML=`<section class="sheet">
    <svg viewBox="0 0 800 405" id="distance">
      <defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8L8 0" stroke="#9fbace"/></pattern></defs>
      <circle cx="105" cy="180" r="78" stroke="#215987" fill="#e6f0f6" stroke-width="3"/>
      <circle cx="105" cy="180" r="78" fill="url(#hatch)"/>
      <circle cx="105" cy="180" r="5" fill="#203043"/>
      <text x="105" y="286">${s("地球","Earth")}</text>
      <path d="M105 180H750" stroke="#536c86" stroke-dasharray="6 6"/>
      ${[1,2,3,4].map(i=>`<path d="M${105+i*155} 227v30" stroke="#203043" stroke-width="2"/><text x="${105+i*155}" y="288">${i}r</text>`).join("")}
      <g id="sat"><path id="pull" transform="translate(-29 0)" stroke="#b43d30" fill="#b43d30"/>
      <circle r="28" stroke="#203043" stroke-width="2" fill="#f6e5bd"/>
      <circle r="42" stroke="#b43d30" stroke-dasharray="5 6" fill="transparent"/>
      <text y="-65">${s("拖动我","Drag me")}</text></g>
      <text x="400" y="366" id="value"></text>
    </svg>
    <div id="samples"></div></section>`;
  $("notes").innerHTML=`<p class="lead">${s("把小球拖到 2r，再拖到 3r。注意红箭头。","Drag the satellite to 2r and 3r. Watch the red arrow.")}</p>
    <p>${s("固定两个物体的质量。距离从地心量起，红箭头表示引力大小和方向。","Keep both masses fixed. Measure from Earth’s center. The red arrow shows gravitational force.")}</p>
    <div class="metric" id="force"></div><p id="rule"></p>`;
  $("controls").innerHTML=`<div class="stack"><h2>${s("先猜一猜","Make a prediction")}</h2>
    ${s("距离为 4r 时，引力是原来的多少？","At 4r, what fraction remains?")}
    <div class="row"><button>1/4</button><button>1/8</button><button>1/16</button></div>
    <p id="answer"></p><a class="switch" href="#gravity">${s("返回牛顿大炮","Back to the cannon")}</a></div>`;
  const measurements=new Set([1]);
  let r=1;
  function update(n){
    r=clamp(n,1,4);
    if(Math.abs(r-Math.round(r))<.09)r=Math.round(r);
    const force=1/(r*r),length=126*force,tip=Math.min(11,length*.6);
    $("sat").setAttribute("transform","translate("+(105+r*155)+" 180)");
    $("pull").setAttribute("d",`M0 -2 H${-length+tip} V-7 L${-length} 0 L${-length+tip} 7 V2 H0Z`);
    $("force").textContent=(force*100).toFixed(2)+" %";
    $("value").textContent=`${r.toFixed(2)} r     ·     F = ${force.toFixed(3)} F₀`;
  }
  function record(){
    if(Number.isInteger(r))measurements.add(r);
    $("samples").innerHTML=[1,2,3,4].map(i=>`<div>${i}r <span>${measurements.has(i)?(i===1?"F₀":"F₀ / "+i*i):"?"}</span><i style="width:${measurements.has(i)?100/(i*i):0}%"></i></div>`).join("");
    $("rule").textContent=measurements.size>=3?s("距离变成 n 倍，引力变为 1/n²。","Multiply distance by n and force becomes 1/n² as large."):"";
  }
  function drag(p){update((p.x-105)/155)}
  gesture($("distance"),{begin:()=>true,move:drag,finish:p=>{drag(p);record()}});
  document.querySelectorAll("#controls button").forEach((b,i)=>b.onclick=()=>{
    $("answer").textContent=i===2?s("对！4² = 16。","Yes! 4² = 16."):s("把小球拖到 4r，看看记录。","Drag to 4r and check your measurements.");
    if(i===2){update(4);record()}
  });
  update(1);record();
}
