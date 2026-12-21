import {mountCannon} from "./cannon.js";
export const $ = id=>document.getElementById(id);
const en=(localStorage.getItem("lab.lang") || new URLSearchParams(location.search).get("lang"))==="en";
export const say=(zh,eng)=>en?eng:zh;
export const eink=localStorage.getItem("dyna.eink")==="1" || location.search.includes("eink=1");
document.body.classList.toggle("eink",eink);
document.documentElement.lang=en?"en":"zh-CN";
$("lang").textContent=say("English","中文");
$("lang").onclick=()=>{localStorage.setItem("lab.lang",en?"zh":"en");location.reload()};
const lessons=[
 ["gravity",say("牛顿大炮","Newton’s cannon"),say("炮弹能绕地球一圈吗？","Can a cannonball orbit Earth?")],
 ["chemistry",say("溶解","Solubility"),say("盐和油，谁溶进了水？","Why does salt dissolve but oil doesn’t?")],
 ["history",say("罗马共和国","Rome"),say("凯撒死后，共和国为何没能复兴？","Why didn’t Caesar’s death save the Republic?")]
];
const index=Math.max(0,lessons.findIndex(([key])=>location.hash==="#"+key));
const [key,label,title]=lessons[index];
$("tabs").innerHTML=lessons.map(([id,name])=>`<a class="${key===id?"on":""}" href="#${id}">${name}</a>`).join("");
window.addEventListener("hashchange",()=>location.reload());
$("number").textContent="0"+(index+1);
document.querySelector("h1").textContent=title;
document.title=label+" · Dynabook";
if (location.hash==="#distance") import("./gravity.js").then(m=>m.mountGravity({$,say,eink}));
else if (!index) mountCannon({$,say,eink});
else import("./seminar.js").then(m=>m.mount(key,{$,say,eink}));
