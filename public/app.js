// Dynabook 前端：书架 / 画板 / AI 指令执行器
import { t, setLang, getLang, applyI18n } from "./i18n.js";
import {guides,matchGuide,courseFor} from "./guide-data.js";
import { echo, extend, glyphRuns, localAction, place, repeats, validAction } from "./roam.js";
const W = 1200, H = 1600;                 // 一页纸的逻辑尺寸
const IDLE_MS = 2600;                     // 停笔多久后自动回应
const FONT_ZH = 'KaiTi, STKaiti, "楷体", "Kaiti SC", serif';
const FONT_EN = '"Segoe Print", "Ink Free", "Comic Sans MS", "Chalkboard SE", cursive';   // 圆润、偏卡通的手写体
const hasCJK = (s) => /[　-鿿＀-￯]/.test(s);
const fontFor = (text) => (hasCJK(text) ? FONT_ZH : FONT_EN);
// 墨水屏模式：存在这台设备的 localStorage 里（电脑和电纸本各自设置）
let EINK = localStorage.getItem("dyna.eink") === "1" || /[?&]eink=1/.test(location.search);
const COLORS = { user: "#c62f28", ai: "#1b1b1b", ghost: "rgba(110,110,110,.8)", lasso: "#e07b00" };
// AI 可用的点缀色：柔和的墨水色，墨水屏上也能分出深浅
const PALETTE = { ink: "#1f3a8a", black: "#2a2a2a", red: "#c8423b", orange: "#d9822b", yellow: "#e9b949", green: "#3f8f5a", brown: "#8a5a3c", sky: "#4a90c8", purple: "#7a4fa0", gray: "#8a8a8a", pink: "#e07a9a" };
const colorOf = (name) => PALETTE[String(name || "").toLowerCase()] || null;
const SNAP = { userOld: "#000000", userNew: "#e00000", ai: "#1f4fd0", ghost: "#a8a8a8", lasso: "#ff8c00" };

const $ = (s) => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------------- 状态 ----------------
let cfg = { hasKey: false };
let nb = null;                 // 当前笔记本
let tool = "pen";
let live = null;               // 正在书写的笔画
let erasing = null;            // 正在擦除时被擦掉的元素
let penSeen = false;           // 用过手写笔后忽略手指触摸（防误触）
let activePointer = null;
let busy = false;              // AI 回合进行中
let idleTimer = null;
let pendingLasso = null;
let curTurn = 0;               // 当前 AI 回合的编号（同一回合画的东西互相可以重叠，比如图上的标注）
let drawing = 0;               // 后台正在画的插图数
let scale = 1, dpr = 1;
const history = new Map();     // pageIndex -> {undo:[], redo:[]}

const canvas = $("#paper");
const ctx = canvas.getContext("2d");
const base = document.createElement("canvas");   // 已定稿内容的缓存层
const bctx = base.getContext("2d");
const mctx = document.createElement("canvas").getContext("2d"); // 量字用

const page = () => nb.pages[nb.pageIndex];

// ---------------- API ----------------
async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts, body: opts.body && JSON.stringify(opts.body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

// ---------------- 文字排版 ----------------
const layoutCache = new WeakMap();
function layoutText(it) {
  const key = `${it.text}|${it.size}|${it.w}|${it.x}|${it.y}`;
  const c = layoutCache.get(it);
  if (c && c.key === key) return c;
  mctx.font = `${it.size}px ${fontFor(it.text)}`;
  const lh = it.size * 1.4, maxW = it.w || 500;
  const lines = [];
  let cur = { chars: [], xs: [], width: 0 };
  const push = () => { lines.push(cur); cur = { chars: [], xs: [], width: 0 }; };
  // 按"词"换行：英文单词（连同后面的空格）不拆开，汉字逐字可断
  // 中文标点不放在行首：把"字+后面的标点"当成一个整体
  const tokens = it.text.match(/\n|[A-Za-z0-9'’.,;:!?()\-–—"“”%+=/²³·^]+[，。！？；：、）」』”…]*\s*|\s+|[^\s][，。！？；：、）」』”…—]*/g) || [];
  for (const tok of tokens) {
    if (tok === "\n") { push(); continue; }
    const chars = [...tok];
    const widths = chars.map((ch) => mctx.measureText(ch).width);
    const tw = widths.reduce((a, b) => a + b, 0);
    if (cur.width + tw > maxW && cur.chars.length) {
      push();
      if (/^\s+$/.test(tok)) continue;   // 行首不留空格
    }
    chars.forEach((ch, i) => {
      if (cur.width + widths[i] > maxW && cur.chars.length && tw > maxW) push();  // 超长单词才硬断
      cur.chars.push(ch); cur.xs.push(cur.width); cur.width += widths[i];
    });
  }
  push();
  lines.forEach((l, i) => (l.y = it.y + i * lh));
  const out = { key, lines, lh, bbox: [it.x, it.y, Math.max(...lines.map((l) => l.width), 1), lines.length * lh] };
  layoutCache.set(it, out);
  return out;
}

// ---------------- 绘制 ----------------
function bboxOf(it) {
  if (it.t === "text") return layoutText(it).bbox;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of it.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1 - x0, y1 - y0];
}
function unionBox(boxes) {
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b[0])), y0 = Math.min(...boxes.map((b) => b[1]));
  const x1 = Math.max(...boxes.map((b) => b[0] + b[2])), y1 = Math.max(...boxes.map((b) => b[1] + b[3]));
  return [x0, y0, x1 - x0, y1 - y0].map(Math.round);
}

function itemColor(it, snap) {
  if (snap) {
    if (it.ghost) return SNAP.ghost;
    if (it.kind === "lasso") return SNAP.lasso;
    if (it.who === "ai") return SNAP.ai;
    return it.created > ((roaming() ? page().seenAt : nb.lastSeenAt) || 0) ? SNAP.userNew : SNAP.userOld;
  }
  if (it.ghost) return COLORS.ghost;
  if (it.kind === "lasso") return COLORS.lasso;
  if (it.who === "ai") return COLORS.ai;   // 纯黑白：模型给的颜色一律忽略
  return EINK ? "#000000" : COLORS.user;   // 黑白屏上红色只是灰：改成纯黑，靠加粗区分
}

function drawItem(c, it, snap = false) {
  if (!it.off && !it.faint) return drawItemRaw(c, it, snap);
  c.save();
  if (it.off) c.translate(it.off[0], it.off[1]);
  if (it.faint) c.globalAlpha = EINK ? 0.45 : 0.3;
  try { drawItemRaw(c, it, snap); } finally { c.restore(); }
}
function drawItemRaw(c, it, snap) {
  const color = itemColor(it, snap);
  if (it.t === "text") return drawText(c, it, color);
  if (it.t === "fill") return drawFill(c, it, color, snap);
  if (it.t === "hold") { if (!snap) drawHold(c, it); return; }
  const pts = it.pts;
  const n = it.prog === undefined ? pts.length : Math.min(pts.length, Math.floor(it.prog) + 1);
  if (!n) return;
  c.save();
  c.strokeStyle = color; c.fillStyle = color; c.lineCap = "round"; c.lineJoin = "round";
  if (it.ghost || it.kind === "lasso") {
    c.setLineDash(it.kind === "lasso" ? [12, 9] : [9, 7]);
    c.lineWidth = it.w;
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.stroke(); c.restore(); return;
  }
  if (n === 1) { c.beginPath(); c.arc(pts[0][0], pts[0][1], it.w * 0.6, 0, Math.PI * 2); c.fill(); c.restore(); return; }
  const wk = EINK && it.who === "user" ? 1.5 : 1;
  const width = (p) => wk * it.w * (0.45 + (p ?? 0.5) * 1.1);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let prev = pts[0];
  for (let i = 1; i < n; i++) {
    const p0 = pts[i - 1], p1 = pts[i], m = mid(p0, p1);
    c.beginPath();
    c.lineWidth = width((p0[2] + p1[2]) / 2);
    c.moveTo(prev[0], prev[1]);
    c.quadraticCurveTo(p0[0], p0[1], m[0], m[1]);
    c.stroke();
    prev = m;
  }
  const last = pts[n - 1];
  c.beginPath(); c.moveTo(prev[0], prev[1]); c.lineTo(last[0], last[1]); c.stroke();
  c.restore();
}

// 插图占位：淡铅笔虚线框 + 一行小字
function drawHold(c, it) {
  const [[x0, y0], [x1, y1]] = it.pts;
  c.save();
  c.strokeStyle = "rgba(120,120,120,.45)"; c.setLineDash([6, 8]); c.lineWidth = 1.5;
  c.strokeRect(x0, y0, x1 - x0, y1 - y0);
  c.fillStyle = "rgba(110,110,110,.7)"; c.font = `26px ${FONT_EN}`; c.textBaseline = "middle"; c.textAlign = "center";
  c.fillText("✎ " + t("sketching"), (x0 + x1) / 2, (y0 + y1) / 2);
  c.restore();
}

// 淡彩 / 实心填色：多边形（可多块），动画时慢慢"晕开"
function drawFill(c, it, color, snap) {
  const total = it.pts.length;
  const f = it.prog === undefined ? 1 : Math.min(1, it.prog / total);
  c.save();
  c.globalAlpha = (it.solid ? 0.9 : snap ? 0.25 : 0.32) * f * (it.ghost ? 0.5 : 1);
  c.fillStyle = color;
  c.beginPath();
  for (const poly of it.polys) { c.moveTo(poly[0][0], poly[0][1]); for (const p of poly) c.lineTo(p[0], p[1]); c.closePath(); }
  c.fill("evenodd");
  c.restore();
}

// 每个字固定的小抖动（由元素 id 和字序决定，重画时不变）：轻微旋转、上下浮动、大小变化，手写感更强
function jitter(seed, i) {
  let h = 2166136261;
  for (const ch of seed + ":" + i) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = (k) => (((h >>> (k * 5)) & 1023) / 1023) * 2 - 1;  // [-1, 1]
  return { rot: r(0) * 0.11, dy: r(1), sc: 1 + r(2) * 0.08 };
}

function drawText(c, it, color) {
  const L = layoutText(it);
  c.save();
  const cjk = hasCJK(it.text);
  c.font = `${it.size}px ${fontFor(it.text)}`; c.fillStyle = color; c.textBaseline = "top";
  // 英文手写体再描一圈细边，像马克笔写的，更粗、更卡通
  c.strokeStyle = color; c.lineWidth = cjk ? 0 : Math.max(0.6, it.size * 0.035); c.lineJoin = "round";
  if (it.ghost) c.globalAlpha = 0.75;
  let remain = it.prog === undefined ? Infinity : it.prog;
  let n = 0;
  const glyph = (ch, x, y, cw) => {
    const j = jitter(it.id, n);
    c.save();
    c.translate(x + cw / 2, y + it.size / 2 + j.dy * it.size * (cjk ? 0.05 : 0.08));
    c.rotate(j.rot * (cjk ? 0.6 : 1)); c.scale(j.sc, j.sc);
    c.fillText(ch, -cw / 2, -it.size / 2);
    if (c.lineWidth) c.strokeText(ch, -cw / 2, -it.size / 2);
    c.restore();
  };
  for (const line of L.lines) {
    for (let i = 0; i < line.chars.length; i++, n++) {
      if (remain <= 0) { c.restore(); return; }
      const x = it.x + line.xs[i];
      const cw = (line.xs[i + 1] ?? line.width) - line.xs[i];
      if (remain >= 1) glyph(line.chars[i], x, line.y, cw);
      else { // 正在写的这个字：从左往右"写"出来
        c.save(); c.beginPath(); c.rect(x - 4, line.y - 6, cw * remain + 4, L.lh + 8); c.clip();
        glyph(line.chars[i], x, line.y, cw); c.restore();
      }
      remain -= 1;
    }
  }
  c.restore();
}

function drawPaper(c) {
  c.fillStyle = "#fbfaf6"; c.fillRect(0, 0, W, H);
  c.strokeStyle = "#ebe6d8"; c.lineWidth = 1;
  for (let y = 120; y < H - 40; y += 60) { c.beginPath(); c.moveTo(50, y); c.lineTo(W - 50, y); c.stroke(); }
}

function renderBase() {
  bctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  drawPaper(bctx);
  for (const it of page().items) if (it.prog === undefined && !it.moving && !draft?.animating?.has(it)) drawItem(bctx, it);
  present();
}
// 墨水屏刷新慢：AI 动画最多约 8 帧/秒，最后一帧一定补上；学习者正在落笔时不限速
let lastPresent = 0, presentTail = null;
function present() {
  if (EINK && !live) {
    const now = performance.now();
    clearTimeout(presentTail);
    if (now - lastPresent < 120) { presentTail = setTimeout(() => { if (nb) presentNow(); }, 125); return; }
    lastPresent = now;
  }
  presentNow();
}
function presentNow() {
  lastPresent = performance.now();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(base, 0, 0);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  if (draft?.animating) paintDraft();
  for (const it of page().items) if (it.prog !== undefined || it.moving) drawItem(ctx, it);
  if (live) drawItem(ctx, live);
}
let presentQueued = false;
function requestPresent() {
  if (presentQueued) return;
  presentQueued = true;
  requestAnimationFrame(() => { presentQueued = false; if (nb) present(); });
}

function resize() {
  if (!nb) return;
  const stage = $("#stage");
  scale = Math.min((stage.clientWidth - 32) / W, 1.1);   // clientWidth 已扣除常驻的竖向滚动条
  dpr = window.devicePixelRatio || 1;
  canvas.style.width = W * scale + "px"; canvas.style.height = H * scale + "px";
  canvas.width = base.width = Math.round(W * scale * dpr);
  canvas.height = base.height = Math.round(H * scale * dpr);
  renderBase();
}
window.addEventListener("resize", resize);

// ---------------- 撤销 / 重做（按操作记录，不会误撤 AI 的回应） ----------------
function hist() {
  if (!history.has(nb.pageIndex)) history.set(nb.pageIndex, { undo: [], redo: [] });
  return history.get(nb.pageIndex);
}
function applyChange(ch, reverse) {
  if (roaming()) clearRoam();
  const rm = reverse ? ch.added : ch.removed, add = reverse ? ch.removed : ch.added;
  const ids = new Set(rm.map((i) => i.id));
  page().items = page().items.filter((i) => !ids.has(i.id)).concat(add);
}
function commitChange(removed, added) {
  const ch = { removed, added };
  applyChange(ch, false);
  const h = hist(); h.undo.push(ch); h.redo = [];
  afterChange();
}
function undo() { const h = hist(), ch = h.undo.pop(); if (!ch) return; applyChange(ch, true); h.redo.push(ch); afterChange(); }
function redo() { const h = hist(), ch = h.redo.pop(); if (!ch) return; applyChange(ch, false); h.undo.push(ch); afterChange(); }
function afterChange() { renderBase(); updateGhostBar(); scheduleSave(); }

// ---------------- 输入 ----------------
function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  const p = e.pointerType === "pen" ? e.pressure : 0.5;
  return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H, p || 0.5];
}

canvas.addEventListener("pointerdown", (e) => {
  if (activePointer !== null) return;
  if (e.pointerType === "pen") penSeen = true;
  if (e.pointerType === "touch" && penSeen) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  activePointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  if (roaming()) clearRoam();
  clearTimeout(idleTimer);
  const pt = toLogical(e);
  if (tool === "eraser" || e.buttons === 32) { erasing = []; eraseAt(pt); return; }
  live = { id: uid(), t: "stroke", who: "user", pts: [pt], w: tool === "lasso" ? 3 : 3.2, kind: tool === "lasso" ? "lasso" : "ink", created: Date.now() };
  requestPresent();
});

canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId !== activePointer) return;
  if (!live && !erasing) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs.length ? evs : [e]) {
    const pt = toLogical(ev);
    if (erasing) { eraseAt(pt); continue; }
    const last = live.pts[live.pts.length - 1];
    if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 1.2) live.pts.push(pt);
  }
  requestPresent();
});

function endStroke(e) {
  if (e?.pointerId != null && e.pointerId !== activePointer) return;
  activePointer = null;
  if (erasing) {
    if (erasing.length) {
      const removed = erasing; erasing = null;
      const h = hist(); h.undo.push({ removed, added: [] }); h.redo = [];
      updateGhostBar(); scheduleSave();
    }
    erasing = null; return;
  }
  if (!live) return;
  const s = live; live = null;
  if (s.kind === "lasso") {
    const b = bboxOf(s);
    if (b[2] < 20 || b[3] < 20) { requestPresent(); return; }
    if (!roaming()) commitChange([], [s]);
    else requestPresent();
    pendingLasso = b.map(Math.round);
    setTool("pen");
    armIdle(roaming() ? 250 : 1200);
    return;
  }
  commitChange([], [s]);
  armIdle(roaming() ? 1050 : IDLE_MS);
}
canvas.addEventListener("pointerup", endStroke);
canvas.addEventListener("pointercancel", endStroke);
canvas.addEventListener("lostpointercapture", endStroke);   // 松手事件丢了也能收笔
window.addEventListener("blur", endStroke);

function eraseAt([x, y]) {
  const r = 16 / Math.max(scale, 0.5);
  const hit = page().items.filter((it) => {
    if (it.prog !== undefined || it.t === "hold") return false;
    if (it.t === "text") { const [bx, by, bw, bh] = bboxOf(it); return x >= bx && x <= bx + bw && y >= by && y <= by + bh; }
    return it.pts.some((p) => Math.abs(p[0] - x) < r && Math.abs(p[1] - y) < r);
  });
  if (!hit.length) return;
  const ids = new Set(hit.map((i) => i.id));
  page().items = page().items.filter((i) => !ids.has(i.id));
  erasing.push(...hit);
  renderBase();
}

function setTool(t) {
  tool = t;
  document.querySelectorAll(".tool").forEach((b) => b.classList.toggle("active", b.dataset.tool === t));
  canvas.style.cursor = t === "eraser" ? "cell" : "crosshair";
}
document.querySelectorAll(".tool").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));
$("#btnUndo").onclick = undo;
$("#btnRedo").onclick = redo;

document.addEventListener("keydown", (e) => {
  if (!nb || $("#notebook").classList.contains("hidden")) return;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) || document.querySelector("dialog[open]")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
  else if (e.key === "p") setTool("pen");
  else if (e.key === "e") setTool("eraser");
  else if (e.key === "l") setTool("lasso");
  else if (e.key === " ") { e.preventDefault(); aiTurn("ask"); }
});

// ---------------- 自动回应 ----------------
function hasNewUserInk() {
  if (roaming()) return page().items.some(i => i.who === "user" && i.created > (page().seenAt || 0));
  return nb.pages.some((p) => p.items.some((it) => it.who === "user" && it.created > (nb.lastSeenAt || 0)));
}
function armIdle(ms) {
  clearTimeout(idleTimer);
  if (!$("#autoReply").checked && !pendingLasso) return;
  idleTimer = setTimeout(() => {
    if (live) return;
    if (busy) return armIdle(1500);
    if (pendingLasso) aiTurn("lasso");
    else if (hasNewUserInk()) aiTurn("idle");
  }, ms);
}
$("#btnAsk").onclick = () => aiTurn("ask");

// ---------------- 给 AI 看的东西 ----------------
function snapshot(lasso) {
  const S = 0.6, c = document.createElement("canvas");
  c.width = W * S; c.height = H * S;
  const g = c.getContext("2d");
  g.scale(S, S);
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "#dde4ee"; g.lineWidth = 1.5;
  g.fillStyle = "#8fa0b8"; g.font = "20px sans-serif";
  for (let x = 0; x <= W; x += 100) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); if (x) g.fillText(x, x + 3, 18); }
  for (let y = 0; y <= H; y += 100) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); if (y) g.fillText(y, 3, y - 4); }
  for (const it of page().items) drawItem(g, { ...it, prog: undefined }, true);
  if (lasso) { g.strokeStyle = SNAP.lasso; g.setLineDash([10, 8]); g.lineWidth = 3; g.strokeRect(...lasso); }
  return c.toDataURL("image/jpeg", 0.85);
}

// 两个矩形 [x,y,w,h] 是否重叠（带间距 m）
function overlaps(a, b, m = 0) {
  return a[0] < b[0] + b[2] + m && b[0] < a[0] + a[2] + m && a[1] < b[1] + b[3] + m && b[1] < a[1] + a[3] + m;
}

// 把学习者的笔画按位置聚成"一团一团"（相互靠近的算同一个东西）
function clusterStrokes(strokes, gap = 40) {
  const groups = strokes.map((s) => ({ box: bboxOf(s), items: [s] }));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      if (overlaps(groups[i].box, groups[j].box, gap)) {
        groups[i] = { box: unionBox([groups[i].box, groups[j].box]), items: groups[i].items.concat(groups[j].items) };
        groups.splice(j, 1); merged = true; break outer;
      }
    }
  }
  return groups;
}

// 给模型的页面元素清单：AI 画的每个"对象"一行（带标签），学习者的笔迹按团列出
function describeElements() {
  const items = page().items;
  const L = MSG[nb.lang === "en" ? "en" : "zh"];
  if (!items.length) return L.blank;
  const out = [];
  const box = (b) => JSON.stringify(b.map(Math.round));
  // AI 的对象（同一个指令画出的笔画共享 oid）
  const objs = new Map();
  for (const it of items) {
    if (it.who !== "ai") continue;
    const k = it.oid || (it.t === "text" || it.t === "hold" ? it.id : "legacy-drawing");
    if (!objs.has(k)) objs.set(k, []);
    objs.get(k).push(it);
  }
  for (const group of [...objs.values()].slice(-30)) {
    const first = group[0], b = unionBox(group.map(bboxOf));
    const tag = first.ghost ? L.ghostTag : "";
    if (first.t === "hold") out.push(`- ${L.holdTag}「${first.label}」${L.at} ${box(unionBox(group.map(bboxOf)))}`);
    else if (first.t === "text") out.push(`- ${tag}${L.yourText}「${first.text.replace(/\n/g, " ").slice(0, 40)}」${L.at} ${box(b)}`);
    else out.push(`- ${tag}${L.yourDrawing}${first.label ? `「${first.label}」` : ""}${first.name ? ` id=${first.name} center=[${Math.round(b[0] + b[2] / 2)},${Math.round(b[1] + b[3] / 2)}]` : ""} ${L.at} ${box(b)}`);
  }
  const seen = nb.lastSeenAt || 0;
  const ink = items.filter((i) => i.who === "user" && i.kind === "ink");
  const pg = page();
  for (const g of clusterStrokes(ink).slice(-30)) {
    const isNew = g.items.some((s) => s.created > seen);
    out.push(`- ${isNew ? L.newInk : L.oldInk}（${g.items.length} ${L.strokes}）${L.at} ${box(g.box)}`);
    // 笔画少的一团多半是画的图：逐笔列出，并给每笔一个 id（u1、u2…），箭头可以直接指向它
    // 空线 / 下划线（扁平的一笔）无论在哪一团里都单独列出：学习者留的空位，要把答案写在它上面
    const isFlat = (st) => { const b = bboxOf(st); return b[3] < 16 && b[2] > 50; };
    if (g.items.length > 8) for (const st of g.items.filter(isFlat)) {
      if (!st.uref) st.uref = "u" + (pg.inkSeq = (pg.inkSeq || 0) + 1);
      out.push(`  · id=${st.uref} ${L.blankLine} ${L.at} ${box(bboxOf(st))}`);
    }
    if (g.items.length <= 8) for (const st of g.items) {
      if (!st.uref) st.uref = "u" + (pg.inkSeq = (pg.inkSeq || 0) + 1);
      const b = bboxOf(st), p0 = st.pts[0], p1 = st.pts[st.pts.length - 1];
      const closed = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) < 0.3 * Math.hypot(b[2], b[3]) && b[2] > 20 && b[3] > 20;
      out.push(`  · id=${st.uref} ${closed ? L.loop : isFlat(st) ? L.blankLine : L.line} center=[${Math.round(b[0] + b[2] / 2)},${Math.round(b[1] + b[3] / 2)}] ${L.at} ${box(b)}`);
    }
  }
  const all = unionBox(items.map(bboxOf));
  if (all) out.push(L.lowest(Math.round(all[1] + all[3])));
  return out.join("\n");
}

// 给一块 [x,y,w,h] 找不和已有内容重叠的位置（先同一列上下找，再试别的列）
function findSpot(box, pg, skip) {
  const obstacles = pg.items.filter((i) => i !== skip && i.kind !== "lasso").map(bboxOf);
  const [x0, y0, w, h] = box;
  const ok = (x, y) => y >= 20 && y + h <= H - 20 && x >= 20 && x + w <= W - 20 && !obstacles.some((o) => overlaps([x, y, w, h], o, 14));
  if (ok(x0, y0)) return [x0, y0];
  for (let d = 16; d <= H; d += 16) { if (ok(x0, y0 + d)) return [x0, y0 + d]; if (ok(x0, y0 - d)) return [x0, y0 - d]; }
  for (const x of [60, W - 60 - w, (W - w) / 2]) for (let y = 80; y <= H - h; y += 16) if (ok(x, y)) return [x, y];
  return null;
}

// 写字前找空位：和页面上已有内容（含学习者笔迹）重叠就挪到最近的空白处
function placeText(it, pg) {
  // 小字号的标注（≤28）可以贴着本回合自己画的图写；正文仍然要避开所有线条；别的文字、学习者笔迹、之前的内容都要避开
  // 扁平的笔画（下划线、留空的横线）也不算：字就是要写在线上的，比如帮学习者补完公式的空位
  const flat = (i) => i.t === "stroke" && bboxOf(i)[3] < 14 && bboxOf(i)[2] > 40;
  const own = (i) => it.size <= 28 && i.who === "ai" && i.t === "stroke" && i.turn === it.turn;
  const obstacles = pg.items.filter((i) => i.id !== it.id && i.kind !== "lasso" && !flat(i) && !own(i)).map(bboxOf);
  // 标注可以贴着本回合的图，但不能压在线条上：按实际笔画的点判断，而不是外框
  const ownPts = pg.items.filter((i) => i.id !== it.id && own(i)).flatMap((i) => i.pts);
  const fits = () => {
    const b = bboxOf(it), m = 4;
    return b[1] >= 20 && b[1] + b[3] <= H - 20 && b[0] + b[2] <= W - 20 && !obstacles.some((o) => overlaps(b, o, 12)) &&
      !ownPts.some(([x, y]) => x > b[0] - m && x < b[0] + b[2] + m && y > b[1] - m && y < b[1] + b[3] + m);
  };
  if (fits()) return;
  const x0 = it.x, y0 = it.y, w0 = it.w;
  const tries = [];
  // 先在同一列找：优先往下（保持阅读顺序），往上的代价算 3 倍
  const col = [];
  for (let d = 16; d <= H; d += 16) col.push([d, [x0, y0 + d]], [d * 3, [x0, y0 - d]]);
  col.sort((p, q) => p[0] - q[0]).forEach(([, t]) => tries.push(t));
  for (let y = 80; y <= H; y += 16) tries.push([60, y]);                        // 再试左边距那一列
  for (const [x, y] of tries) {
    if (y < 20 || y > H - 40) continue;
    it.x = x; it.y = y; it.w = Math.max(it.size * 2, Math.min(w0, W - x - 30));
    if (fits()) return;
  }
  it.x = x0; it.y = y0; it.w = w0;   // 整页都满了：保持原位
}

// 发给模型的固定说明文字（随笔记本语言）
const MSG = {
  zh: {
    blank: "（空白页）", at: "范围", yourText: "你写的文字", yourDrawing: "你画的图形", ghostTag: "[建议墨迹] ",
    newInk: "学习者新写画的笔迹（截图中红色）", oldInk: "学习者之前的笔迹", strokes: "笔", loop: "封闭图形", line: "线条", blankLine: "空线/下划线（可能是留给答案的空位）",
    lowest: (y) => `- 已占用内容最低到 y≈${y}，其下方为空白`,
    suggested: "（给出建议墨迹）", drew: (s) => `（画了一幅图：${s}）`, holdTag: "正在画的插图（还没画完，位置已占用）", accepted: "学习者接受了建议墨迹", moved: (s) => `（让「${s}」动了起来，路上留下了残影）`, dismissed: "学习者忽略了建议墨迹",
  },
  en: {
    blank: "(blank page)", at: "box", yourText: "Your text", yourDrawing: "Your drawing", ghostTag: "[suggestion] ",
    newInk: "Learner's NEW ink (red in the screenshot)", oldInk: "Learner's earlier ink", strokes: "strokes", loop: "closed shape", line: "line", blankLine: "blank line / underline (maybe a gap left for the answer)",
    lowest: (y) => `- Content reaches down to y≈${y}; everything below is blank`,
    suggested: "(offered suggestion ink) ", drew: (s) => `(drew a picture: ${s})`, holdTag: "Illustration being drawn (not finished; space reserved)", accepted: "Learner accepted the suggestion ink", moved: (s) => `(animated "${s}", leaving a faint trail)`, dismissed: "Learner dismissed the suggestion ink",
  },
};
const M = () => MSG[nb?.lang === "en" ? "en" : "zh"];

// ---------------- 流式读取 ----------------
// 读 SSE 流，把 delta 拼成一行一行交给 onLine
async function readLines(res, onLine) {
  if (!res.ok || !res.body) throw new Error(t("stNoServer", res.status));
  const reader = res.body.getReader(), dec = new TextDecoder();
  let sse = "", buf = "", failed = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    sse += dec.decode(value, { stream: true });
    let k;
    while ((k = sse.indexOf("\n\n")) >= 0) {
      const block = sse.slice(0, k); sse = sse.slice(k + 2);
      const ev = /^event: (.*)$/m.exec(block)?.[1];
      const data = JSON.parse(/^data: (.*)$/m.exec(block)?.[1] || "{}");
      if (ev === "delta") {
        buf += data.t;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); }
      } else if (ev === "error") failed = data.message;
    }
  }
  onLine(buf);
  return failed;
}
const parseOp = (line) => {
  line = line.trim().replace(/^```(json)?/, "").trim();
  if (!line.startsWith("{")) return null;
  try { return JSON.parse(line); } catch { console.warn("无法解析的行", line); return null; }
};

// 插画师：teacher 输出 draw 指令后立刻开始请求（和老师的输出并行），执行到它时边收边画
function startIllustration(op) {
  const q = [], wake = [];
  const st = { done: false, error: null };
  const push = (x) => { q.push(x); wake.splice(0).forEach((r) => r()); };
  const w = Math.max(80, Math.min(W - 40, Number(op.w) || 500)), h = Math.max(80, Math.min(H - 40, Number(op.h) || 400));
  const ctl = new AbortController();
  const timer = setTimeout(() => { if (!q.length && !st.got) { st.error = t("drawSlow"); ctl.abort(); } }, 90000);   // 90 秒还没第一笔就放弃
  fetch("/api/ai/draw", { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notebookId: nb.id, subject: String(op.subject || op.label || ""), w, h }) })
    .then((res) => readLines(res, (line) => { const o = parseOp(line); if (o) { st.got = true; push(o); } }))
    .then((err) => { st.error ||= err; }, (e) => { st.error ||= e.message; })
    .finally(() => { clearTimeout(timer); st.done = true; wake.splice(0).forEach((r) => r()); });
  return {
    w, h, st,
    async next() {
      for (;;) {
        if (q.length) return q.shift();
        if (st.done) return null;
        await new Promise((r) => wake.push(r));
      }
    },
  };
}

async function paintIllustration(ill, target, hold, x, y, label) {
  drawing++;
  const oid = uid();
  let k = 1, n = 0;   // 插画师可以声明自己的画框（frame），按比例缩放进盒子
  try {
    for (let sub; (sub = await ill.next()); ) {
      if (sub.op === "frame") { k = Math.min(ill.w / (Number(sub.w) || ill.w), ill.h / (Number(sub.h) || ill.h)); continue; }
      if (sub.op !== "path" || !sub.d) continue;
      for (const it of opToItems({ ...sub, width: (Number(sub.width) || 3) * k }, false)) {
        const mv = (p) => { p[0] = x + p[0] * k; p[1] = y + p[1] * k; };
        (it.polys || [it.pts]).forEach((poly) => poly.forEach(mv));
        if (it.polys) it.pts = it.polys.flat();
        it.oid = oid; it.label = label;
        await animateItem(it, target, it.w < 1.5 ? 5 : 1.8);
        n++;
      }
    }
  } finally {
    target.items = target.items.filter((i) => i !== hold);
    drawing--;
    if (nb && nb.pages.includes(target)) { renderBase(); scheduleSave(); }
    if (ill.st.error || !n) setStatus(t("drawFailed", ill.st.error || "?"), "err");
    else if (!busy && !drawing) setStatus(t("stYourTurn"));
  }
}

// ---------------- AI 回合 ----------------
// Render the actual strokes again, without grid lines, compression or nearby answers.
function focusImage(group, [x,y,w,h]) {
  const c = document.createElement("canvas");
  const k = Math.min(2, 1280/(w+56), 900/(h+56));
  const runs = group.length >= 4 && group.every(i => i.t === "stroke")
    ? glyphRuns(group.map(bboxOf)) : [];
  c.width = Math.ceil((w+56)*k);
  c.height = Math.ceil((h+56)*k);
  const g = c.getContext("2d");
  g.fillStyle = "white";
  g.fillRect(0,0,c.width,c.height);
  g.save();
  g.scale(k,k);
  g.translate(28-x,28-y);
  for (const it of group) drawItem(g,{...it, created:0, who:"user", prog:undefined},true);
  g.restore();
  // Downsample long strokes while preserving both pen endpoints.
  const ink = runs.length && group.length <= 160 ? {
    groups: runs.length <= 24 ? runs.map(r => r.indices) : [],
    strokes: group.map(({pts}) => {
      const n = Math.min(200,pts.length);
      return Array.from({length:n}, (_,i) => {
        const [px,py] = pts[Math.round(i*(pts.length-1)/Math.max(1,n-1))];
        return [Math.round(px*12),Math.round(py*12)];
      }).flat();
    })
  } : null;
  return { image:c.toDataURL("image/png"), ink };
}

const roaming = () => nb?.mode === "roam";
let roamRequest, draft;
function clearRoam() {
  roamRequest?.abort();
  const animating = draft?.animating;
  roamRequest = draft = pendingLasso = null;
  clearTimeout(idleTimer);
  updateGhostBar();
  setStatus(t("free"));
  $("#readingForm").classList.add("hidden");
  if (animating) renderBase();
  else present();
}

function finishDraft(keep) {
  if (!draft) return;
  const { items, event } = draft;
  if (!keep) event.decision = "dismissed";
  clearRoam();
  if (!keep) commitChange(items, []);
}

function makeDraft(action, focus, strokes, occupied) {
  const gid = uid();
  if (action.tool === "extend") {
    const pts = extend(strokes.at(-1),action.shape,action.side,occupied);
    if (!pts) return null;
    return [{ ...strokeItem(pts,3.6,true,gid), oid:gid }];
  }
  let items;
  if (action.tool === "write") {
    items = [makeText({ text:action.text.trim(), size:31, x:40, y:40, w:action.text.length>24 ? 560 : 390 }, true, gid)];
  } else {
    const lines = action.tool === "echo" ? echo(strokes, focus, action.transform) : action.lines;
    const span = Math.max(focus[2],focus[3]);
    const scale = action.tool === "echo" ? Math.min(300,span)*(action.transform === "shrink" ? .55 : 1)
      : Math.max(145,Math.min(270,span));
    items = lines.map(line => strokeItem(line.map(([x,y]) => [x*scale/100,y*scale/100,.5]), 3.6, true, gid));
  }
  const [x,y,w,h] = unionBox(items.map(bboxOf));
  const pos = place(focus,w,h,action.side,occupied);
  if (!pos) return null;
  const dx = pos[0]-x, dy = pos[1]-y;
  for (const it of items) {
    it.oid = gid;
    if (it.t === "text") { it.x += dx; it.y += dy; }
    else it.pts = it.pts.map(([a,b,p]) => [a+dx,b+dy,p]);
  }
  return items;
}

async function requestRoam(body, signal, onStage) {
  const res = await fetch("/api/ai/roam", { method:"POST", signal,
    headers:{"Content-Type":"application/json","Accept":"application/x-ndjson"},body:JSON.stringify(body) });
  if (!res.ok) throw new Error(res.statusText);
  if (!res.body || !res.headers.get("content-type")?.includes("ndjson")) return res.json();
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const {value,done} = await reader.read();
    if (done) throw new Error("Missing response");
    buffer += decoder.decode(value,{stream:true});
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      const packet = JSON.parse(line);
      if (!packet.stage) return packet;
      if (!signal.aborted) onStage(packet.stage);
    }
  }
}

async function roamTurn(trigger, selection = pendingLasso, correction) {
  if (live || erasing) return;
  const previous = ["remix","correct"].includes(trigger) ? draft : null;
  clearRoam();
  const pg = page();
  const all = pg.items.filter(i => i.kind !== "lasso" && !previous?.items.includes(i));
  const ink = all.filter(i => i.who === "user");
  const selected = selection ? all.filter(i => overlaps(selection,bboxOf(i),1)) : null;
  const fresh = ink.filter(it => it.created > (pg.seenAt || 0));
  const group = previous?.group ?? selected ?? (fresh.length ? fresh : ink.length
    ? clusterStrokes(ink.slice(-160),65).find(g => g.items.includes(ink.at(-1))).items
    : all.filter(i => i.oid === all.at(-1)?.oid));
  const focus = unionBox(group.map(bboxOf)) || selection || [600,390,0,0];
  const strokes = group.filter(i => i.t === "stroke").sort((a,b) => a.created-b.created);
  const canEcho = strokes.length > 0 && strokes.length === group.length && Math.max(focus[2],focus[3]) > 14;
  const recent = (pg.roamLog ||= []);
  const request = roamRequest = new AbortController();
  const started = Date.now();
  let action, reason = "api";
  const useFlash = $("#flashText").checked;
  const local = !all.length || trigger === "spark" || cfg.mock || (!useFlash && !cfg.hasKey);
  let model = useFlash ? "DeepSeek Flash" : cfg.provider === "minimax" ? "MiniMax-M4" : cfg.providers[cfg.provider].model;
  if (!local) {
    let stage = "readingInk";
    const progress = () => setStatus(`${stage === "readingInk" ? "" : stage === "flash" ? "DeepSeek Flash · " : model+" · "}${t(stage === "flash" ? "answering" : stage)} ${Math.floor((Date.now()-started)/1000)}s`, "busy");
    progress();
    const timer = setInterval(progress,EINK ? 5000 : 1000);
    request.signal.addEventListener("abort", () => clearInterval(timer), {once:true});
    try {
      const result = await requestRoam({ notebookId:nb.id, image:snapshot(selection), flashVision:useFlash,
        detail:group.length ? focusImage(group,focus) : null, focus, trigger, canEcho, recent, correction },
        request.signal, mode => { stage = mode === "text" ? "answering" : "stLooking"; progress(); });
      if (validAction(result.action,trigger,canEcho)) {
        action = result.action;
        model = result.model || model;
      } else reason = result.reason || "invalid";
    } catch (e) {
      if (!request.signal.aborted) console.warn("roam",e);
    } finally { clearInterval(timer); }
  }
  if (request.signal.aborted) return;
  roamRequest = null;
  if (previous) {
    draft = previous;
    showReplyControls();
  }
  if (!local && !action) return setStatus(model+" · "+t("roamFailure",reason),"err");
  pg.seenAt = started;
  scheduleSave();
  if (action?.tool === "wait") return setStatus(model+" · "+t("free"));
  if (trigger === "remix" && action && repeats(action,recent.at(-1))) return setStatus(model+" · "+t("roamFailure","repeat"),"err");
  action ||= localAction(focus,canEcho,recent.at(-1)?.tool);
  const occupied = all.map(bboxOf);
  let items = makeDraft(action, focus, strokes, occupied);
  if (!items && action.tool === "extend" && local) {
    action = localAction(focus,false);
    items = makeDraft(action,focus,strokes,occupied);
  }
  if (!items) return setStatus(t("noRoom"));
  const event = { tool:action.tool, side:action.side, text:action.tool === "write" ? action.text : undefined,
    transform:action.tool === "echo" ? action.transform : undefined,
    shape:action.tool === "extend" ? action.shape : undefined,
    lines:action.tool === "sketch" ? action.lines.map(line => line.map(p => p.map(Math.round))) : undefined,
    reading:correction || (typeof action.reading === "string" ? action.reading.slice(0,240) : ""),
    decision:"kept" };
  if (previous) previous.event.decision = trigger;
  recent.push(event);
  if (recent.length > 6) recent.shift();
  for (const item of items) item.ghost = false;
  commitChange(previous?.items || [],items);
  draft = { items, event, selection, group, start:performance.now(), animating:EINK ? null : new Set(items) };
  showReplyControls();
  setStatus(local ? t("local") : model+" · "+t("preview")+" "+((Date.now()-started)/1000).toFixed(1)+"s");
  if (EINK) return;
  const current = draft;
  function frame() {
    if (draft !== current) return;
    if (performance.now()-current.start >= 700) {
      current.animating = null;
      renderBase();
    } else {
      present();
      requestAnimationFrame(frame);
    }
  }
  renderBase();
  frame();
}

function showReplyControls() {
  updateGhostBar();
  $("#readingForm").classList.toggle("hidden", !draft.event.reading);
  $("#readingInput").value = draft.event.reading;
}
$("#readingForm").onsubmit = e => {
  e.preventDefault();
  const correction = $("#readingInput").value.trim();
  if (draft && correction) roamTurn("correct",draft.selection,correction);
};

function paintDraft() {
  const { items, start } = draft;
  const n = Math.min(1,(performance.now()-start)/700)*items.length;
  items.forEach((it,i) => {
    if (i >= n) return;
    const length = it.t === "text" ? [...it.text].length : it.pts.length;
    drawItem(ctx, n >= i+1 ? it : { ...it, prog: (n-i)*length });
  });
}

$("#btnRemix").onclick = () => roamTurn("remix", draft?.selection);
$("#btnSpark").onclick = () => roamTurn("spark", null);
$("#autoReply").onchange = () => {
  if (roaming() && !$("#autoReply").checked && !draft) clearRoam();
};


async function aiTurn(trigger) {
  if (busy || !nb) return;
  if (roaming()) return roamTurn(trigger);
  busy = true;
  clearTimeout(idleTimer);
  const lasso = trigger === "lasso" ? pendingLasso : null;
  pendingLasso = null;
  const turnStart = Date.now();
  curTurn = turnStart;
  setStatus(trigger === "start" ? t("stOpening") : t("stLooking"), "busy");
  let chain = Promise.resolve();
  const enqueue = (op) => { chain = chain.then(() => execOp(op)).catch((e) => console.warn("op failed", op, e)); };
  const handleLine = (line) => {
    const op = parseOp(line);
    if (!op) return;
    if (op.op === "draw") op._ill = startIllustration(op);
    enqueue(op);
  };
  let failed = null;
  try {
    const image = snapshot(lasso);
    const elements = describeElements();
    await saveNow();
    const res = await fetch("/api/ai/turn", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notebookId: nb.id, pageIndex: nb.pageIndex, trigger, lasso, image, elements }),
    });
    failed = await readLines(res, handleLine);
    await chain;
  } catch (e) {
    failed = e.message;
  }
  nb.lastSeenAt = turnStart;
  busy = false;
  if (failed) setStatus(failed, "err"); else setStatus(drawing ? t("stDrawing") : t("stYourTurn"));
  renderBase();
  scheduleSave();
  if (hasNewUserInk()) armIdle(IDLE_MS);
}

function setStatus(text, cls = "") {
  const el = $("#status");
  el.textContent = text; el.className = "status " + cls;
}

// ---------------- 指令执行 ----------------
const clampX = (x) => Math.max(10, Math.min(W - 10, Number(x) || 0));
const clampY = (y) => Math.max(10, Math.min(H - 10, Number(y) || 0));

function makeText(op, ghost, gid) {
  const size = Math.max(16, Math.min(80, Number(op.size) || 34));
  const x = clampX(op.x ?? 80), y = clampY(op.y ?? 80);
  let w = Math.max(size * 2, Math.min(W - x - 30, Number(op.w) || 500));
  // 模型按自己估的字宽定 w，手写字体往往更宽：只差一点就换行的短句，放宽成一行（模型是按一行来安排后面的位置的）
  const text = String(op.text ?? "");
  if (!text.includes("\n")) {
    mctx.font = `${size}px ${fontFor(text)}`;
    const nat = mctx.measureText(text).width * 1.06 + 4;
    if (nat > w && nat <= w * 1.4) w = Math.min(W - x - 30, nat);
  }
  return { id: uid(), t: "text", who: "ai", text, x, y, w, size, ghost, gid, color: op.color, turn: curTurn, created: Date.now() };
}

// 把 SVG path 采样成点序列；遇到 M 跳转就断开成多笔
const sampler = $("#samplerPath");
function samplePath(d, step = 3) {
  sampler.setAttribute("d", d);
  let len;
  try { len = sampler.getTotalLength(); } catch { return []; }
  if (!len || !isFinite(len) || len > 40000) return [];
  const subs = [];
  let cur = [], prev = null;
  for (let s = 0; s <= len + 0.01; s += step) {
    const p = sampler.getPointAtLength(Math.min(s, len));
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) > step * 3) { if (cur.length) subs.push(cur); cur = []; }
    cur.push([p.x, p.y]);
    prev = p;
  }
  if (cur.length) subs.push(cur);
  return subs;
}

// 把一条"完美"的线变成手画的线：沿法线方向的低频轻微抖动 + 起笔渐粗、收笔渐细
function humanize(pts, amp = 1) {
  const n = pts.length;
  if (n < 3) return pts.map(([x, y]) => [x, y, 0.5]);
  let L = 0; const acc = [0];
  for (let i = 1; i < n; i++) { L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); acc.push(L); }
  const A = amp * Math.min(1.8, 0.4 + L / 260);
  const l1 = 70 + Math.random() * 60, l2 = 23 + Math.random() * 14, f1 = Math.random() * 6.28, f2 = Math.random() * 6.28;
  const base = 0.5 + Math.random() * 0.12;
  return pts.map(([x, y], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], dl = Math.hypot(dx, dy) || 1;
    const s = acc[i];
    const off = A * (0.75 * Math.sin(s / l1 + f1) + 0.25 * Math.sin(s / l2 + f2));
    const ramp = Math.min(1, s / 16, (L - s) / 22);
    const p = 0.18 + (base + 0.08 * Math.sin(s / 40) - 0.18) * Math.max(0, ramp);
    return [x - (dy / dl) * off, y + (dx / dl) * off, p];
  });
}

function strokeItem(pts, w, ghost, gid, color) {
  return { id: uid(), t: "stroke", who: "ai", kind: "ink", pts, w, ghost, gid, color, turn: curTurn, created: Date.now() };
}

function strokesFromPath(d, width, ghost, gid, color, dashed) {
  const w = Math.max(0.8, Math.min(12, Number(width) || 3));
  const subs = samplePath(d);
  return (dashed ? subs.flatMap((p) => dashify(p)) : subs).map((pts) => strokeItem(humanize(pts), w, ghost, gid, color));
}

// 排线阴影：在闭合区域内画一组斜线（每条单独一笔，略带抖动），像铅笔素描的阴影
function hatchStrokes(polys, angle = 45, gap = 9, ghost, gid, color) {
  const rad = (angle * Math.PI) / 180, ca = Math.cos(rad), sa = Math.sin(rad);
  const rot = ([x, y]) => [x * ca + y * sa, -x * sa + y * ca];      // 转到"排线方向是水平"的坐标系
  const inv = ([u, v]) => [u * ca - v * sa, u * sa + v * ca];
  const rp = polys.map((p) => p.map(rot));
  const vs = rp.flat().map((p) => p[1]);
  const v0 = Math.min(...vs), v1 = Math.max(...vs);
  const out = [];
  gap = Math.max(5, Math.min(30, Number(gap) || 9));
  for (let v = v0 + gap / 2; v < v1; v += gap) {
    const xs = [];
    for (const poly of rp) for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      if ((p[1] <= v) !== (q[1] <= v)) xs.push(p[0] + ((v - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const ua = xs[i] + 2, ub = xs[i + 1] - 2;
      if (ub - ua < 4) continue;
      const seg = [];
      for (let u = ua; u <= ub; u += 4) seg.push(inv([u, v + (Math.random() - 0.5) * 1.2]));
      seg.push(inv([ub, v]));
      out.push(strokeItem(humanize(seg, 0.4), 1.3, ghost, gid, color));
    }
  }
  return out.slice(0, 220);
}

const ellipseD = (op) => { const cx = +op.cx || 0, cy = +op.cy || 0, rx = +(op.rx ?? op.r) || 40, ry = +(op.ry ?? op.r) || rx; return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`; };
function fillItems(op, ghost, gid) {
  const polys = samplePath(String(op.d), 6).filter((p) => p.length >= 3);
  if (!polys.length) return [];
  const color = op.fillColor || op.color;
  if (op.fill === "hatch") return hatchStrokes(polys, op.angle ?? 45, op.gap, ghost, gid, color);
  if (op.fill === "solid") {
    return [{ id: uid(), t: "fill", who: "ai", kind: "ink", polys, pts: polys.flat(), solid: op.fill === "solid", ghost, gid, turn: curTurn, color: color || (op.fill === "wash" ? "sky" : "ink"), created: Date.now() }];
  }
  return [];
}

// 按 id 找页面上已画的对象（中心和外框）
// 同一页上 id 重名时（比如后面又画了一个 ball），用最近画的那一个
function namedItems(name, pg = page()) {
  const its = pg.items.filter((i) => (i.name === name || i.uref === name) && !i.faint);
  if (!its.length) return its;
  const last = its[its.length - 1];
  return last.oid ? its.filter((i) => i.oid === last.oid) : its.filter((i) => i === last);
}
function findNamed(name) {
  const its = namedItems(name);
  if (!its.length) return null;
  const b = unionBox(its.map(bboxOf));
  return { cx: b[0] + b[2] / 2, cy: b[1] + b[3] / 2, rx: b[2] / 2, ry: b[3] / 2 };
}
// 箭头端点：可以是坐标，也可以是对象 id。是 id 时，箭头停在对象的边缘外一点（不戳进去）
function resolveEnds(from, to) {
  const pt = (v) => (Array.isArray(v) ? { x: Number(v[0]) || 0, y: Number(v[1]) || 0 } : null);
  const obj = (v) => (typeof v === "string" ? findNamed(v) : null);
  const A = pt(from), B = pt(to), oa = obj(from), ob = obj(to);
  if ((!A && !oa) || (!B && !ob)) return null;   // 端点找不到（id 写错了）：不画，免得箭头从角落里飞出来
  let a = A || (oa ? { x: oa.cx, y: oa.cy } : { x: 0, y: 0 });
  let b = B || (ob ? { x: ob.cx, y: ob.cy } : { x: 0, y: 0 });
  const edge = (o, p, q) => {   // 从 o 的中心朝 q 方向，走到椭圆边缘外 8
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const r = 1 / Math.sqrt((ux / (o.rx + 8)) ** 2 + (uy / (o.ry + 8)) ** 2);
    return { x: p.x + ux * r, y: p.y + uy * r };
  };
  const a0 = a, b0 = b;
  if (oa) a = edge(oa, a0, b0);
  if (ob) b = edge(ob, b0, a0);
  return [a, b];
}
// 虚线：把一条线按长度切成一段一段
function dashify(pts, on = 16, off = 11) {
  const out = []; let cur = [], s = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (s % (on + off) < on) cur.push(pts[i]); else if (cur.length) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out.filter((p) => p.length > 1);
}
// 按关系定位，坐标由程序算：
//   "around":"earth"          圆心放在 earth 的中心（轨道、同心圆）
//   "on":"orbit","at":45      圆心放在 orbit 的轮廓上，45° 方向（0° 向右，90° 向上）
//   "on":"earth","at":90,"outside":true   贴在 earth 外面（例如标出圆周外侧的位置）
function placeByRelation(op) {
  op = { ...op };
  if (typeof op.around === "string") { const c = findNamed(op.around); if (c) { op.cx = c.cx; op.cy = c.cy; } }
  if (typeof op.on === "string") {
    const c = findNamed(op.on);
    if (c) {
      const a = ((Number(op.at) || 0) * Math.PI) / 180, r = Math.max(2, Number(op.rx ?? op.r) || 40);
      const extra = op.outside ? r + 2 : 0;
      op.cx = c.cx + (c.rx + extra) * Math.cos(a); op.cy = c.cy - (c.ry + extra) * Math.sin(a);
    }
  }
  return op;
}

// 让一个对象动起来（学习者画的图形也可以，用 u1 这样的编号）：
//   {"op":"move","id":"ball","to":"ground"}            直线落下，碰到 ground 就停；落体自动越落越快
//   {"op":"move","id":"ball","to":[600,1200]}          移到某点
//   {"op":"move","id":"moon","along":"earth","turns":0.25}  绕 earth 的中心转 1/4 圈（正数逆时针）
//   {"op":"move","id":"ball","path":"M ... "}           沿路径的形状走（从对象当前位置出发）
// 路上按相同的时间间隔留下淡淡的残影（频闪照片），动完留在新位置；紧挨着的短标注跟着一起走
async function moveObject(op, pg) {
  const id = String(op.id || "");
  const its = namedItems(id, pg).filter((i) => i.t !== "hold");
  if (!its.length) return false;
  const b = unionBox(its.map(bboxOf));
  const near = [b[0] - 25, b[1] - 25, b[2] + 50, b[3] + 50];
  const labels = pg.items.filter((i) => i.t === "text" && i.who === "ai" && i.size <= 30 && [...i.text].length <= 20 && overlaps(bboxOf(i), near));
  const c0 = [b[0] + b[2] / 2, b[1] + b[3] / 2], rad = Math.max(b[2], b[3]) / 2;
  const lim = (dx, dy) => [Math.max(20 - b[0], Math.min(W - 20 - b[0] - b[2], dx)), Math.max(20 - b[1], Math.min(H - 20 - b[1] - b[3], dy))];
  let pos, ease = (f) => f;
  if (typeof op.along === "string") {
    const c = findNamed(op.along);
    if (!c) return false;
    const R = Math.hypot(c0[0] - c.cx, c0[1] - c.cy), a0 = Math.atan2(-(c0[1] - c.cy), c0[0] - c.cx);
    const turns = Math.max(-3, Math.min(3, Number(op.turns) || 0.25));
    pos = (f) => { const a = a0 + turns * 2 * Math.PI * f; return [c.cx + R * Math.cos(a) - c0[0], c.cy - R * Math.sin(a) - c0[1]]; };
  } else if (op.path) {
    const P = samplePath(String(op.path), 4).flat();
    if (P.length < 2) return false;
    const acc = [0];
    for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L = acc[acc.length - 1] || 1;
    pos = (f) => { const d = f * L; let i = acc.findIndex((a) => a >= d); if (i < 1) i = i < 0 ? P.length - 1 : 1; return lim(P[i][0] - P[0][0], P[i][1] - P[0][1]); };
  } else {
    let dir = [0, 1], dist = H - 40 - (b[1] + b[3]);
    if (Array.isArray(op.to)) {
      const t = [Number(op.to[0]) || 0, Number(op.to[1]) || 0];
      dist = Math.hypot(t[0] - c0[0], t[1] - c0[1]);
      dir = dist ? [(t[0] - c0[0]) / dist, (t[1] - c0[1]) / dist] : [0, 1];
    } else if (typeof op.to === "string") {
      const tgt = namedItems(op.to, pg).filter((i) => i.pts);
      if (tgt.length) {
        const tb = unionBox(tgt.map(bboxOf)), flatT = tb[3] < 60 || tb[3] < tb[2] * 0.25;
        const pts = tgt.flatMap((i) => i.pts);
        if (flatT) {
          // 地面这类扁平目标：竖直落到它的高度（取正下方那段的高度；地面没画到正下方也照样落到同一高度）
          const under = pts.filter((p) => Math.abs(p[0] - c0[0]) <= rad);
          const top = Math.min(...(under.length ? under : pts).map((p) => p[1]));
          dist = Math.max(0, top - (b[1] + b[3]) - 2);
        } else {
          const dx = tb[0] + tb[2] / 2 - c0[0], dy = tb[1] + tb[3] / 2 - c0[1], d0 = Math.hypot(dx, dy) || 1;
          dir = [dx / d0, dy / d0];
          const hit = (d) => { const x = c0[0] + dir[0] * d, y = c0[1] + dir[1] * d; return pts.some((p) => Math.hypot(p[0] - x, p[1] - y) < rad + 3); };
          let d = 0;
          while (d < 1600 && hit(d)) d += 3;          // 起点就贴着目标时先离开
          while (d < 1600 && !hit(d + 3)) d += 3;
          dist = d;
        }
      }
    }
    pos = (f) => lim(dir[0] * dist * f, dir[1] * dist * f);
    ease = (f) => f * f;                           // 落体：越落越快
  }
  if (op.fall === true) ease = (f) => f * f; else if (op.fall === false) ease = (f) => f;
  const movers = [...its, ...labels];
  // 走过的总路程：决定默认时长和残影个数（路程短时少留几个，免得叠成一团）
  let travel = 0;
  for (let k = 1; k <= 40; k++) { const a = pos(ease((k - 1) / 40)), c = pos(ease(k / 40)); travel += Math.hypot(c[0] - a[0], c[1] - a[1]); }
  const dur = Math.max(500, Math.min(5000, (Number(op.dur) || (op.along ? 2.5 : 0.5 + Math.sqrt(travel) / 25)) * 1000));
  const fitTrail = Math.max(2, Math.floor(travel / Math.max(20, rad * 1.6)));
  const nTrail = op.trail === false ? 0 : Math.max(0, Math.min(10, fitTrail, Math.round(Number(op.trail) || 5)));
  const trailOid = uid(), tLabel = `${its[0].label || id}·trail`;
  let next = 0;
  const ghostAt = (tf) => {
    const [dx, dy] = pos(ease(tf));
    for (const i of its) if (i.t === "stroke") pg.items.push({ id: uid(), t: "stroke", who: "ai", pts: i.pts.map((p) => [p[0] + dx, p[1] + dy, p[2]]), w: i.w, faint: true, oid: trailOid, label: tLabel, turn: curTurn, created: Date.now() });
  };
  movers.forEach((i) => { i.moving = true; i.off = [0, 0]; });
  renderBase();
  await new Promise((resolve) => {
    const t0 = performance.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      while (next < nTrail) ghostAt(next++ / nTrail);
      const [dx, dy] = pos(ease(1));
      for (const i of movers) {
        if (i.t === "text") { i.x += dx; i.y += dy; }
        else { i.pts = i.pts.map((p) => [p[0] + dx, p[1] + dy, p[2]]); if (i.polys) i.polys = i.polys.map((poly) => poly.map((p) => [p[0] + dx, p[1] + dy])); }
        delete i.moving; delete i.off;
      }
      if (nb && page() === pg) renderBase();
      resolve();
    };
    const guard = setTimeout(finish, dur + 300);
    const step = (now) => {
      if (done) return;
      const f = Math.min(1, (now - t0) / dur);
      let added = false;
      while (next < nTrail && next / nTrail <= f) { ghostAt(next++ / nTrail); added = true; }
      if (f >= 1) return finish();
      const off = pos(ease(f));
      movers.forEach((i) => (i.off = off));
      if (nb && page() === pg) added ? renderBase() : present();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  return true;
}

function strokesFromEllipse(op, ghost, gid) {
  const cx = Number(op.cx) || 0, cy = Number(op.cy) || 0, rx = Math.max(2, Number(op.rx ?? op.r) || 40), ry = Math.max(2, Number(op.ry ?? op.r) || rx);
  const pts = [], a0 = -2.2 + Math.random() * 0.6, over = op.dashed ? 0 : 0.18;
  const step = Math.min(0.05, 4 / Math.max(rx, ry));
  for (let t = 0; t <= Math.PI * 2 + over; t += step) {
    const k = 1 + 0.025 * Math.sin(t * 1.5 + a0);   // 手画的圆：不是完美的圆，首尾略错开
    pts.push([cx + rx * k * Math.cos(a0 + t), cy + ry * k * Math.sin(a0 + t)]);
  }
  const w = Math.max(0.8, Math.min(12, Number(op.width) || 3));
  const parts = op.dashed ? dashify(pts) : [pts];
  return parts.map((p) => strokeItem(humanize(p, 0.6), w, ghost, gid));
}

function strokesFromArrow(op, ghost, gid) {
  // 切线箭头：{"from":"moon","tangent":"earth","dir":"ccw","len":150} —— 方向由程序按几何算准
  if (op.tangent && typeof op.from === "string") {
    const m = findNamed(op.from), c = findNamed(String(op.tangent));
    if (!m || !c) return [];
    const rx = m.cx - c.cx, ry = m.cy - c.cy, d = Math.hypot(rx, ry) || 1;
    const s = op.dir === "cw" ? 1 : -1, ux = (-ry / d) * s, uy = (rx / d) * s;   // 屏幕坐标 y 向下：ccw 为逆时针
    const L = Math.max(30, Math.min(600, Number(op.len) || 150)), r0 = Math.max(m.rx, m.ry) + 6;
    op = { ...op, from: [m.cx + ux * r0, m.cy + uy * r0], to: [m.cx + ux * (r0 + L), m.cy + uy * (r0 + L)] };
  }
  const ends = resolveEnds(op.from, op.to);
  if (!ends) return [];
  const [A, B] = ends;
  const x1 = A.x, y1 = A.y, x2 = B.x, y2 = B.y;
  const a = Math.atan2(y2 - y1, x2 - x1), hl = 18;
  const l = [x2 - hl * Math.cos(a - 0.45), y2 - hl * Math.sin(a - 0.45)];
  const r = [x2 - hl * Math.cos(a + 0.45), y2 - hl * Math.sin(a + 0.45)];
  return [
    ...strokesFromPath(`M ${x1} ${y1} L ${x2} ${y2}`, op.width || 3, ghost, gid, op.color, op.dashed),
    ...strokesFromPath(`M ${l[0]} ${l[1]} L ${x2} ${y2} L ${r[0]} ${r[1]}`, op.width || 3, ghost, gid, op.color),
  ];
}
function strokesFromCircle(op, ghost, gid) {
  const cx = op.x + op.w / 2, cy = op.y + op.h / 2, rx = op.w / 2 + 10, ry = op.h / 2 + 10;
  const pts = [], a0 = -2.3;
  for (let t = 0; t <= Math.PI * 2 + 0.35; t += 0.025) {
    const k = 1 + 0.05 * (t / (Math.PI * 2));   // 手绘圈：首尾错开一点
    pts.push([cx + rx * k * Math.cos(a0 + t), cy + ry * k * Math.sin(a0 + t), 0.55]);
  }
  return [strokeItem(pts, op.width || 2.5, ghost, gid, op.color)];
}

function animateItem(it, onPage, speedUp = 1) {
  return new Promise((resolve) => {
    const total = it.t === "text" ? [...it.text].length : it.pts.length;
    let dur;
    if (it.t === "text") dur = Math.min(total * 75, 6000);
    else if (it.t === "fill") dur = 450;
    else { let L = 0; for (let i = 1; i < it.pts.length; i++) L += Math.hypot(it.pts[i][0] - it.pts[i - 1][0], it.pts[i][1] - it.pts[i - 1][1]); dur = Math.max(120, Math.min(L / 1.1, 2500)); }
    dur /= speedUp;
    it.prog = 0;
    onPage.items.push(it);
    const t0 = performance.now();
    let finished = false;
    // 收尾不依赖动画帧：窗口被遮挡/最小化/节能时浏览器会暂停 requestAnimationFrame，
    // 所以另设一个按时间触发的兜底，到点一定画完并继续下一个动作。
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      delete it.prog;
      try { if (nb && page() === onPage) { drawItem(bctx, it); present(); } } catch (e) { console.warn("绘制失败", e); }
      resolve();
    };
    const guard = setTimeout(finish, dur + 300);
    const step = (now) => {
      if (finished) return;
      try {
        const f = Math.min(1, (now - t0) / dur);
        if (f >= 1) return finish();
        it.prog = f * total;
        if (nb && page() === onPage) present();
        requestAnimationFrame(step);
      } catch (e) { console.warn("动画出错", e); finish(); }
    };
    requestAnimationFrame(step);
  });
}

function opToItems(op, ghost, gid) {
  let items;
  switch (op.op) {
    case "write": items = op.text ? [makeText(op, ghost, gid)] : []; break;
    case "path":
      if (!op.d) { items = []; break; }
      // 先上色（淡彩/实心/排线），再勾线：轮廓压在颜色上面，更像先铺色后描边的漫画
      items = [...(op.fill ? fillItems(op, ghost, gid) : []), ...(op.outline === false ? [] : strokesFromPath(String(op.d), op.width, ghost, gid, op.color, op.dashed))];
      break;
    case "arrow": items = strokesFromArrow(op, ghost, gid); break;
    case "ellipse": op = placeByRelation(op); items = [...(op.fill ? fillItems({ ...op, d: ellipseD(op) }, ghost, gid) : []), ...strokesFromEllipse(op, ghost, gid)]; break;
    case "circle": items = strokesFromCircle({ x: clampX(op.x), y: clampY(op.y), w: Number(op.w) || 100, h: Number(op.h) || 60, width: op.width, color: op.color }, ghost, gid); break;
    default: items = [];
  }
  // 同一个指令画出的笔画属于同一个"对象"，带上模型给的标签，方便它下回合引用
  const oid = uid(), label = typeof op.label === "string" ? op.label.slice(0, 40) : undefined;
  const name = typeof op.id === "string" ? op.id.slice(0, 30) : undefined;
  for (const it of items) { it.oid = oid; if (label) it.label = label; if (name) it.name = name; }
  return items;
}

// 圈：落在本回合自己写的字上时，按那段字实际排出来的位置重新套圈（模型估的位置常因换行、挪位而偏）；并且不出页面
function fitCircle(op, pg) {
  let box = [Number(op.x) || 0, Number(op.y) || 0, Number(op.w) || 100, Number(op.h) || 60];
  const area = (b) => Math.max(0, b[2]) * Math.max(0, b[3]);
  const inter = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])];
  let best = null, bestA = 0;
  for (const it of pg.items) {
    if (it.t !== "text" || it.who !== "ai" || it.turn !== curTurn) continue;
    const a = area(inter(box, bboxOf(it)));
    if (a > bestA) { bestA = a; best = it; }
  }
  if (best && bestA > area(box) * 0.15) box = bboxOf(best).slice();
  box[0] = Math.max(20, box[0]); box[1] = Math.max(20, box[1]);
  box[2] = Math.min(box[2], W - 30 - box[0]); box[3] = Math.min(box[3], H - 30 - box[1]);
  return { ...op, x: box[0], y: box[1], w: box[2], h: box[3] };
}

async function drawOpItems(op, target, ghost, gid, speedUp) {
  if (op.op === "circle") op = fitCircle(op, target);
  for (const it of opToItems(op, ghost, gid)) {
    if (it.t === "text") placeText(it, target);
    await animateItem(it, target, (speedUp || 1) * (it.w < 1.5 ? 4 : 1));
  }
}

async function execOp(op) {
  if (!nb) return;
  switch (op.op) {
    case "see":
      if (op.text && !/^(开场|opening)$/i.test(op.text.trim())) { nb.log.push({ who: "see", text: op.text, at: Date.now() }); addSee(op.text); }
      setStatus(t("stWriting"), "busy");
      return;
    case "write": case "path": case "arrow": case "circle": case "ellipse": {
      if (op.op === "write" && op.text) nb.log.push({ who: "ai", text: op.text, at: Date.now() });
      await drawOpItems(op, page(), false);
      return;
    }
    case "draw": {
      const ill = op._ill || startIllustration(op);
      const target = page();
      let x = clampX(op.x ?? 80), y = clampY(op.y ?? 200);
      const spot = findSpot([x, y, ill.w, ill.h], target);
      if (spot) [x, y] = spot;
      const subject = String(op.subject || op.label || "");
      nb.log.push({ who: "ai", text: M().drew(subject), at: Date.now() });
      const label = String(op.label || subject).slice(0, 40);
      const hold = { id: uid(), t: "hold", who: "ai", kind: "hold", label, pts: [[x, y], [x + ill.w, y + ill.h]], created: Date.now() };
      target.items.push(hold);
      renderBase();
      paintIllustration(ill, target, hold, x, y, label);   // 不等它画完
      return;
    }
    case "suggest": {
      const gid = uid(), target = page();
      const texts = (op.items || []).filter((s) => s.op === "write").map((s) => s.text);
      nb.log.push({ who: "ai", text: M().suggested + texts.join(" "), at: Date.now() });
      for (const sub of op.items || []) await drawOpItems(sub, target, true, gid, 1.6);
      updateGhostBar();
      return;
    }
    case "move": {
      const target = page(), it = target.items.find((i) => i.name === op.id || i.uref === op.id);
      if (await moveObject(op, target)) nb.log.push({ who: "ai", text: M().moved(it?.label || op.id), at: Date.now() });
      return;
    }
    case "newpage":
      nb.pages.push({ items: [] });
      goPage(nb.pages.length - 1);
      await new Promise((r) => setTimeout(r, 400));
      return;
    case "plan":
      nb.plan = { title: op.title || t("planDefault"), nodes: (op.nodes || []).map((n, i) => ({ id: n.id || "n" + (i + 1), name: n.name || "", status: n.status || "todo" })) };
      renderPlan();
      return;
    case "progress": {
      const n = nb.plan?.nodes.find((x) => x.id === op.id);
      if (n && ["todo", "doing", "done"].includes(op.status)) { n.status = op.status; renderPlan(); }
      return;
    }
    case "profile_note":
      if (op.text) nb.profileNotes.push(op.text);
      return;
  }
}

// ---------------- 建议墨迹 ----------------
function updateGhostBar() {
  const has = nb && page().items.some((i) => i.ghost && i.prog === undefined);
  $("#ghostBar").classList.toggle("hidden", !has && !draft);
}
$("#btnAccept").onclick = () => {
  if (roaming()) return finishDraft(true);
  const ghosts = page().items.filter((i) => i.ghost && i.prog === undefined);
  commitChange(ghosts, ghosts.map((g) => ({ ...g, id: uid(), ghost: false })));
  nb.log.push({ who: "sys", text: M().accepted, at: Date.now() });
};
$("#btnDismiss").onclick = () => {
  if (roaming()) return finishDraft(false);
  const ghosts = page().items.filter((i) => i.ghost && i.prog === undefined);
  commitChange(ghosts, []);
  nb.log.push({ who: "sys", text: M().dismissed, at: Date.now() });
};

// ---------------- 侧栏 / 翻页 ----------------
function renderPlan() {
  const el = $("#planView");
  if (!nb.plan?.nodes?.length) { el.innerHTML = '<p class="muted"></p>'; el.firstChild.textContent = t("planEmpty"); return; }
  const dot = { todo: "○", doing: "◐", done: "●" };
  el.innerHTML = `<div class="plan-title"></div><ol></ol>`;
  el.querySelector(".plan-title").textContent = nb.plan.title;
  const ol = el.querySelector("ol");
  for (const n of nb.plan.nodes) {
    const li = document.createElement("li");
    li.className = n.status;
    li.innerHTML = `<span class="dot">${dot[n.status] || "○"}</span><span></span>`;
    li.lastChild.textContent = n.name;
    ol.appendChild(li);
  }
}
function addSee(text) {
  const ul = $("#seeView");
  const li = document.createElement("li");
  li.textContent = text;
  ul.prepend(li);
  while (ul.children.length > 8) ul.lastChild.remove();
}
function goPage(i) {
  if (roaming()) clearRoam();
  nb.pageIndex = Math.max(0, Math.min(nb.pages.length - 1, i));
  $("#pageNo").textContent = `${nb.pageIndex + 1} / ${nb.pages.length}`;
  renderBase(); updateGhostBar(); scheduleSave();
}
$("#btnPrev").onclick = () => goPage(nb.pageIndex - 1);
$("#btnNext").onclick = () => goPage(nb.pageIndex + 1);
$("#btnAddPage").onclick = () => { nb.pages.push({ items: [] }); goPage(nb.pages.length - 1); };

// ---------------- 保存 ----------------
let saveTimer = null, savePromise = Promise.resolve();
function serialize() {
  return JSON.stringify(nb, (k, v) => (k === "prog" ? undefined : v));
}
function saveNow() {
  clearTimeout(saveTimer);
  if (!nb) return savePromise;
  const body = serialize(), id = nb.id;
  savePromise = savePromise.then(() => fetch(`/api/notebooks/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body })).catch((e) => console.warn("保存失败", e));
  return savePromise;
}
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 800); }

// ---------------- 书架 ----------------
async function loadShelf() {
  cfg = await api("/api/config");
  setLang(cfg.lang); applyI18n();
  for (const link of document.querySelectorAll(".lessons a,#openCannon")) link.search="?lang="+getLang();
  $("#mockWarn").classList.toggle("hidden", !cfg.mock);
  $("#keyWarn").classList.toggle("hidden", cfg.hasKey || cfg.mock);
  const list = await api("/api/notebooks");
  const books = $("#books");
  books.querySelectorAll(".book:not(.book-new)").forEach((b) => b.remove());
  for (const b of list) {
    const el = document.createElement("button");
    el.className = "book";
    const done = b.plan?.nodes?.filter((n) => n.status === "done").length || 0, total = b.plan?.nodes?.length || 0;
    el.innerHTML = `<h4></h4><p></p><div class="meta"></div><span class="del">×</span>`;
    el.querySelector(".del").title = t("del");
    el.querySelector("h4").textContent = b.title;
    el.querySelector("p").textContent = b.purpose;
    el.querySelector(".meta").textContent = t("meta", b.pages, done, total, new Date(b.updatedAt).toLocaleDateString(getLang() === "en" ? "en-US" : "zh-CN"));
    el.onclick = (e) => {
      if (e.target.classList.contains("del")) {
        if (confirm(t("confirmDelete", b.title))) api(`/api/notebooks/${b.id}`, { method: "DELETE" }).then(loadShelf);
        return;
      }
      openNotebook(b.id);
    };
    books.appendChild(el);
  }
}

async function openNotebook(id) {
  nb = await api(`/api/notebooks/${id}`);
  if(nb.mode==="discovery"){location.href="discovery.html?id="+encodeURIComponent(id);return}
  if(nb.mode==="guide"){location.href="guide.html?id="+encodeURIComponent(id);return}
  pendingLasso = null;
  $("#roamHelp").classList.toggle("hidden", !roaming());
  $("#flashWrap").classList.toggle("hidden", !roaming() || !cfg.flashAvailable || cfg.mock);
  $("#flashText").checked = !!cfg.flashAvailable && localStorage.getItem("dyna.flashVision") === "1";
  $("#flashText").onchange = e => {
    clearRoam();
    localStorage.setItem("dyna.flashVision",e.target.checked ? "1" : "0");
    setStatus(e.target.checked ? "DeepSeek Flash · "+t("flashHint") : t("free"));
  };
  $("#notebook").classList.toggle("roaming", roaming());
  $("#btnRemix").classList.toggle("hidden", !roaming());
  $("#btnClose").title = t(roaming() ? "shelfTitle" : "closeNbTitle");
  $("#btnAsk").textContent = t(roaming() ? "join" : "ask");
  $("#btnAccept").classList.toggle("hidden", roaming());
  $("#btnAccept").textContent = t("accept");
  $("#btnDismiss").textContent = t(roaming() ? "drop" : "dismiss");
  nb.log ||= []; nb.profileNotes ||= []; nb.pages ||= [{ items: [] }];
  history.clear();
  $("#shelf").classList.add("hidden");
  $("#notebook").classList.remove("hidden");
  $("#nbTitle").textContent = nb.title;
  $("#openCannon").classList.toggle("hidden",roaming() || !/引力|重力|牛顿|gravit|newton/i.test(nb.title+" "+nb.purpose));
  if (cfg.mock) $("#nbTitle").insertAdjacentHTML("beforeend", `<span class="mock-tag">${t("mockTag")}</span>`);
  $("#seeView").innerHTML = "";
  nb.log.filter((e) => e.who === "see").slice(-8).forEach((e) => addSee(e.text));
  renderPlan();
  setTool("pen");
  if (cfg.mock) setStatus(t("stMock"), "err");
  else setStatus(cfg.hasKey ? t("stReady") : t("stNoKey"), cfg.hasKey ? "" : "err");
  resize();
  goPage(nb.pageIndex || 0);
  if (!roaming() && !nb.log.length && !nb.pages.some((p) => p.items.length)) aiTurn("start");
}

async function backToShelf() {
  if (roaming()) clearRoam();
  clearTimeout(idleTimer);
  await saveNow();
  nb = null;
  $("#notebook").classList.add("hidden");
  $("#shelf").classList.remove("hidden");
  loadShelf();
}
$("#btnBack").onclick = backToShelf;

$("#btnClose").onclick = async () => {
  if (roaming()) return backToShelf();
  if (busy) return toast(t("busyWait"));
  await saveNow();
  setStatus(t("stReflecting"), "busy");
  try {
    const r = await api(`/api/notebooks/${nb.id}/reflect`, { method: "POST" });
    toast(t("profileUpdated") + "\n" + r.changes.map((c) => "· " + c).join("\n"), 7000);
  } catch (e) {
    toast(t("profileFailed") + e.message, 6000);
  }
  backToShelf();
};

// ---------------- 对话框 ----------------
$("#btnRoam").onclick = async () => {
  try {
    const book = await api("/api/notebooks", { method:"POST",
      body:{ mode:"roam", lang:getLang(), title:t("roam"), purpose:t("roamSub") } });
    await openNotebook(book.id);
  } catch (e) { toast(e.message); }
};
const guideMatch=matchGuide;
$("#dlgNew [name=purpose]").oninput=e=>{
  const topic=guideMatch(e.target.value);
  $("#guideOffer").classList.toggle("hidden",!e.target.value.trim());
  const en=/^[a-z]/i.test(e.target.value.trim());
  $("#guideTitle").textContent=topic?(en?"Available · ":"可用资料 · ")+courseFor(topic,en?"en":"zh").title:"";
  const opts=$("#guideOffer select").options;
  opts[0].textContent=en?"Let the agent invent an experiment":"让 Agent 现场设计互动";
  opts[1].hidden=!topic;
  if(!topic&&opts[1].selected)opts[0].selected=true;
  opts[1].textContent=topic==="gravity"?(en?"Sketch lab · Newton’s cannon":"动手探索 · 牛顿大炮"):(en?"Sketch lab · Explore":"动手探索 · 黑白互动笔记");
  opts[2].textContent=en?"Open notebook":"普通笔记本";
};
$("#btnNew").onclick = async () => {
  $("#guideOffer").classList.add("hidden");
  const prof = await api("/api/profile");
  $("#newProfileWrap").classList.toggle("hidden", Boolean(prof.text?.trim()));
  const f = $("#dlgNew form"); f.reset();
  $("#dlgNew").showModal();
};
$("#dlgNew").addEventListener("close", async () => {
  if ($("#dlgNew").returnValue !== "ok") return;
  const f = new FormData($("#dlgNew form"));
  try {
    const profileText = f.get("profile")?.trim();
    if (profileText) await api("/api/profile", { method: "POST", body: { text: t("profilePrefix") + profileText } });
    const guide=f.get("guide")==="yes"?guideMatch(f.get("purpose")):"";
    const created = await api("/api/notebooks", { method: "POST", body: { mode:f.get("guide")==="agent"?"discovery":undefined, guide, purpose: f.get("purpose"), motivation: f.get("motivation"), depth: f.get("depth"), lang: (guide||f.get("guide")==="agent")?(/^[a-z]/i.test(f.get("purpose").trim())?"en":"zh"):getLang() } });
    openNotebook(created.id);
  } catch (e) { toast(e.message); }
});

$("#btnProfile").onclick = async () => {
  const prof = await api("/api/profile");
  $("#profileText").value = prof.text || "";
  $("#profileHistory").innerHTML = (prof.history || []).slice().reverse().map((h) =>
    `<li>${new Date(h.at).toLocaleString()} 《${escapeHtml(h.notebook)}》: ${h.changes.map(escapeHtml).join("; ")}</li>`).join("") || `<li>${t("none")}</li>`;
  $("#dlgProfile").showModal();
};
$("#dlgProfile").addEventListener("close", async () => {
  if ($("#dlgProfile").returnValue === "save") { await api("/api/profile", { method: "POST", body: { text: $("#profileText").value } }); toast(t("profileSaved")); }
});

function fillProviderFields(id) {
  const P = cfg.providers[id];
  $("#keyLabel").textContent = t("keyLabel", P.label);
  $("#keyState").textContent = P.hasKey ? t("keyOk", P.label) : t("keyMissing", P.label);
  $("#apiKey").value = "";
  $("#modelName").placeholder = P.defaultModel;
  $("#modelName").value = P.model === P.defaultModel ? "" : P.model;
  $("#baseURLWrap").classList.toggle("hidden", id !== "minimax");
  const region = P.baseURL === MM_URLS.intl ? "intl" : P.baseURL === MM_URLS.cn ? "cn" : "custom";
  $("#mmRegion").value = region;
  $("#baseURL").value = P.baseURL;
  $("#baseURL").classList.toggle("hidden", region !== "custom");
}
const MM_URLS = { intl: "https://api.minimax.io/anthropic", cn: "https://api.minimaxi.com/anthropic" };
$("#mmRegion").onchange = () => {
  const r = $("#mmRegion").value;
  $("#baseURL").classList.toggle("hidden", r !== "custom");
  if (r !== "custom") $("#baseURL").value = MM_URLS[r];
};
const openSettings = async () => {
  cfg = await api("/api/config");
  $("#provider").value = cfg.provider;
  $("#langSel").value = cfg.lang;
  $("#effort").value = cfg.effort;
  $("#speed").value = cfg.speed || "fast";
  $("#eink").checked = EINK;
  fillProviderFields(cfg.provider);
  $("#dlgSettings").showModal();
};
$("#provider").onchange = () => fillProviderFields($("#provider").value);
$("#btnSettings").onclick = openSettings;
$("#keyWarnLink").onclick = (e) => { e.preventDefault(); openSettings(); };
$("#dlgSettings").addEventListener("close", async () => {
  if ($("#dlgSettings").returnValue !== "save") return;
  setEink($("#eink").checked);
  const provider = $("#provider").value;
  await api("/api/config", { method: "POST", body: {
    lang: $("#langSel").value, provider, apiKey: $("#apiKey").value, model: $("#modelName").value.trim(), effort: $("#effort").value, speed: $("#speed").value,
    ...(provider === "minimax" ? { baseURL: $("#baseURL").value.trim() } : {}),
  } });
  loadShelf();
  toast(t("settingsSaved"));
});

function setEink(on) {
  EINK = on;
  localStorage.setItem("dyna.eink", on ? "1" : "0");
  document.body.classList.toggle("eink", on);
  if (nb) renderBase();
}
document.body.classList.toggle("eink", EINK);

function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
let toastTimer;
function toast(msg, ms = 3000) {
  const el = $("#toast"); el.textContent = msg; el.classList.remove("hidden");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add("hidden"), ms);
}

// 书架上的一键切换语言（界面语言；新建的笔记本也用这个语言）
$("#btnLang").onclick = async () => {
  await api("/api/config", { method: "POST", body: { lang: getLang() === "en" ? "zh" : "en" } });
  loadShelf();
};

loadShelf();

// ---------------- 开发测试接口（地址带 ?dev=1 才开启）：用脚本模拟手写、手绘、圈问 ----------------
if (new URLSearchParams(location.search).has("dev")) {
  // 文字 → 手写笔画：把字渲染出来，细化成骨架，再沿骨架描成一笔一笔
  const textStrokes = (text, x0, y0, size = 40, font = '"Microsoft YaHei", sans-serif') => {
    const R = 2, lines = String(text).split("\n"), out = [];
    lines.forEach((line, li) => {
      const cv = document.createElement("canvas"), g = cv.getContext("2d");
      g.font = `${size * R}px ${font}`;
      const tw = Math.ceil(g.measureText(line).width) + 8, th = Math.ceil(size * R * 1.4);
      cv.width = tw; cv.height = th;
      g.font = `${size * R}px ${font}`; g.textBaseline = "top"; g.fillStyle = "#000"; g.fillText(line, 4, size * R * 0.15);
      const d = g.getImageData(0, 0, tw, th).data, img = new Uint8Array(tw * th);
      for (let i = 0; i < tw * th; i++) img[i] = d[i * 4 + 3] > 110 ? 1 : 0;
      // Zhang-Suen 细化
      const at = (x, y) => (x < 0 || y < 0 || x >= tw || y >= th ? 0 : img[y * tw + x]);
      for (let changed = true; changed; ) {
        changed = false;
        for (const pass of [0, 1]) {
          const del = [];
          for (let y = 1; y < th - 1; y++) for (let x = 1; x < tw - 1; x++) {
            if (!at(x, y)) continue;
            const p = [at(x, y - 1), at(x + 1, y - 1), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1), at(x - 1, y + 1), at(x - 1, y), at(x - 1, y - 1)];
            const B = p.reduce((a, b) => a + b, 0);
            let A = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++;
            if (B < 2 || B > 6 || A !== 1) continue;
            if (pass === 0 ? p[0] * p[2] * p[4] || p[2] * p[4] * p[6] : p[0] * p[2] * p[6] || p[0] * p[4] * p[6]) continue;
            del.push(y * tw + x);
          }
          if (del.length) { changed = true; for (const i of del) img[i] = 0; }
        }
      }
      // 沿骨架走成折线：先从端点出发，再处理剩下的环
      const N = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
      const nb8 = (x, y) => N.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => at(a, b));
      const seen = new Uint8Array(tw * th);
      const walk = (x, y) => {
        const pts = [[x, y]]; seen[y * tw + x] = 1;
        for (;;) {
          const nx = nb8(x, y).find(([a, b]) => !seen[b * tw + a]);
          if (!nx) break;
          [x, y] = nx; seen[y * tw + x] = 1; pts.push([x, y]);
        }
        return pts;
      };
      const paths = [];
      for (const ends of [true, false]) for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
        if (!at(x, y) || seen[y * tw + x]) continue;
        if (ends && nb8(x, y).length !== 1) continue;
        const p = walk(x, y); if (p.length > 2) paths.push(p);
      }
      // 按书写顺序排：先按字的位置从左到右，同一个字里从上到下；每笔从左/上端起笔
      const cell = size * R * 0.55;
      const box = (p) => { let x = Infinity, y = Infinity; for (const [a, b] of p) { x = Math.min(x, a); y = Math.min(y, b); } return [x, y]; };
      for (const p of paths) { const [a, b] = p[0], [c, d] = p[p.length - 1]; if (c + d * 0.5 < a + b * 0.5) p.reverse(); p.k = box(p); }
      paths.sort((p, q) => Math.floor(p.k[0] / cell) - Math.floor(q.k[0] / cell) || p.k[1] - q.k[1] || p.k[0] - q.k[0]);
      for (const p of paths) {
        const pts = p.filter((_, i) => i % 3 === 0 || i === p.length - 1).map(([px, py]) => [x0 + px / R, y0 + li * size * 1.4 + py / R]);
        out.push(pts);
      }
    });
    return out;
  };
  const userStroke = (pts) => ({ id: uid(), t: "stroke", who: "user", kind: "ink", w: 3.2, created: Date.now(),
    pts: pts.map(([x, y]) => [x + (Math.random() - 0.5) * 0.8, y + (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.1]) });
  const idle = () => new Promise((r) => { const tick = () => (busy ? setTimeout(tick, 300) : r()); tick(); });
  window.dyna = {
    // 手写一段字（学习者的红色新笔迹）
    write(text, x, y, size = 36) { commitChange([], textStrokes(text, x, y, size).map(userStroke)); clearTimeout(idleTimer); },
    // 录演示视频用：和 write / sketch / lasso 一样，但一笔一笔按手写速度画出来
    async inkAnim(strokes, msPerPt = 9) {
      for (const st of strokes) {
        const full = st.pts, step = Math.max(1, Math.ceil(full.length / 40));
        for (let k = 2; k <= full.length + step; k += step) { live = { ...st, pts: full.slice(0, Math.min(k, full.length)) }; requestPresent(); await new Promise((r) => setTimeout(r, msPerPt * step)); }
        live = null; commitChange([], [st]); clearTimeout(idleTimer);
        await new Promise((r) => setTimeout(r, 40));
      }
    },
    handWrite(text, x, y, size = 36) { return this.inkAnim(textStrokes(text, x, y, size).map(userStroke), 4); },
    handSketch(d) { return this.inkAnim(samplePath(d, 3).map((p) => userStroke(humanize(p, 1.2))), 5); },
    async handLasso(x, y, w, h) {
      const pts = []; for (let a = -2.3; a <= Math.PI * 2 - 2.1; a += 0.05) pts.push([x + w / 2 + (w / 2 + 8) * Math.cos(a), y + h / 2 + (h / 2 + 8) * Math.sin(a), 0.5]);
      const st = { id: uid(), t: "stroke", who: "user", kind: "lasso", w: 3, pts, created: Date.now() };
      for (let k = 2; k <= pts.length + 3; k += 3) { live = { ...st, pts: pts.slice(0, Math.min(k, pts.length)) }; requestPresent(); await new Promise((r) => setTimeout(r, 16)); }
      live = null; if (!roaming()) commitChange([], [st]);
      pendingLasso = [x, y, w, h]; aiTurn("lasso"); return "started";
    },
    // 手绘：SVG path，按 M 断成多笔
    sketch(d) { commitChange([], samplePath(d, 3).map((p) => userStroke(humanize(p, 1.2)))); clearTimeout(idleTimer); },
    // 圈问：在 (x,y,w,h) 画一个橙色虚线圈，然后让笔记本回应
    async lasso(x, y, w, h) {
      const pts = []; for (let a = -2.3; a <= Math.PI * 2 - 2.1; a += 0.05) pts.push([x + w / 2 + (w / 2 + 8) * Math.cos(a), y + h / 2 + (h / 2 + 8) * Math.sin(a), 0.5]);
      if (!roaming()) commitChange([], [{ id: uid(), t: "stroke", who: "user", kind: "lasso", w: 3, pts, created: Date.now() }]);
      pendingLasso = [x, y, w, h]; await idle(); await aiTurn("lasso");
    },
    async ask() { clearTimeout(idleTimer); await idle(); await aiTurn("ask"); },
    accept() { $("#btnAccept").click(); }, dismiss() { $("#btnDismiss").click(); },
    newPage() { $("#btnAddPage").click(); },
    // 直接把一段插画师输出（JSON Lines）画到 (x,y,w,h)，用来看画风
    paint(jsonl, x, y, w, h) {
      const ops = jsonl.split("\n").map(parseOp).filter(Boolean);
      const ill = { w, h, st: { done: true }, next: async () => ops.shift() || null };
      const hold = { id: uid(), t: "hold", who: "ai", kind: "hold", label: "test", pts: [[x, y], [x + w, y + h]] };
      page().items.push(hold);
      return paintIllustration(ill, page(), hold, x, y, "test");
    },
    // 把一段老师输出（JSON Lines）在新的一页上重放，用来比较不同模型的画面
    async replay(jsonl) {
      this.newPage();
      for (const op of jsonl.split("\n").map(parseOp).filter(Boolean)) if (op.op !== "plan" && op.op !== "progress") await execOp(op);
      return "done";
    },
    idle,
    elements: () => describeElements(),
    log: (n = 12) => nb.log.slice(-n).map((e) => `${e.who}: ${e.text}`).join("\n"),
    status: () => $("#status").textContent,
    busy: () => busy || drawing > 0,
    // 不等回应：发起后立刻返回（脚本里再轮询 busy()）
    go(kind = "ask") { clearTimeout(idleTimer); aiTurn(kind); return "started"; },
    goLasso(x, y, w, h) { this.lasso(x, y, w, h); return "started"; },
    page: () => nb.pageIndex,
  };
}
