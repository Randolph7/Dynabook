export function paper({nb,tr:t},title,heading,caption,tools=""){
 document.documentElement.lang=nb.lang==="en"?"en":"zh";
 document.title=title;
 document.body.innerHTML=`<style>
body{max-width:1240px;background:#fff;color:#111;padding:0 3vw}
header{padding:9px 0}header a{font-size:15px}header small{margin-left:auto}
#paper{position:static;height:auto;filter:none;display:block;width:100%;touch-action:none;cursor:crosshair}
#desk{border-block:1px solid #ddd;background:repeating-linear-gradient(0deg,white 0 34px,#f6f6f6 34px 35px)}
h1{font:600 clamp(20px,2.5vw,32px) 'Segoe Print',KaiTi,serif;margin:9px 0}
#bar{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}#bar button{padding:5px 12px}
#bar button[aria-pressed=true],#finish{background:#161616;color:white}
#bar #pen[aria-pressed=true]{background:#164fa5}
#askBox{flex:1;min-width:180px;padding:6px 10px;border:0;border-bottom:1px solid;color:#164fa5;font:17px 'Segoe Print',KaiTi,serif}
#reply[data-turn]::first-line{color:#134eb1}
#reply{font:18px/1.6 'Segoe Print',KaiTi,serif;white-space:pre-wrap;margin:8px 0}
</style>
<header><a href="/">‹　Dynabook</a><span>${heading}</span><small id="status"></small><a href="?id=${nb.id}&view=review">${t("去复习 →","Review →")}</a></header>
<h1>${title}</h1>
<div id="desk"><canvas id="paper" aria-label="${title}"></canvas></div>
<div id="bar">${tools}<button id="pen">${t("✎ 随手写","✎ Notes")}</button><button id="undo">${t("撤一笔","Undo ink")}</button><button id="reset">${t("重新探索","Start over")}</button><button id="finish">${t("整理发现","My findings")}</button></div>
<form id="ask"><input id="askBox" maxlength="400" required placeholder="${t("接着问，关于刚才的发现…","Ask about what you saw…")}"><button>${t("追问","Ask")}</button></form>
<p id="reply"></p><small>${caption}</small>`;
}

export function findings(t,active){
 document.getElementById("finish").textContent=active?t("继续探索","Keep exploring"):t("整理发现","My findings");
}
export function paragraphs(c,str,width,y=55,en=true){
 c.font="21px 'Segoe Print', KaiTi, serif";c.fillStyle="#121212";
 for(const para of str.split("|")){
  let row="";
  for(const word of en?para.split(/(?<= )/):[...para]){
   if(c.measureText(row+word).width>width){c.fillText(row,0,y);row="";y+=32}
   row+=word;
  }
  c.fillText(row,0,y);y+=50
 }
 return y;
}
