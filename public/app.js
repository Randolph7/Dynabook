// Dynabook 前端：书架 / 画板 / AI 指令执行器
import { t, setLang, getLang, applyI18n } from "./i18n.js";
const W = 1200, H = 1600;                 // 一页纸的逻辑尺寸
const IDLE_MS = 2600;                     // 停笔多久后自动回应
const FONT_ZH = 'KaiTi, STKaiti, "楷体", "Kaiti SC", serif';
const FONT_EN = '"Segoe Print", "Ink Free", "Comic Sans MS", "Chalkboard SE", cursive';   // 圆润、偏卡通的手写体
const hasCJK = (s) => /[　-鿿＀-￯]/.test(s);
const fontFor = (text) => (hasCJK(text) ? FONT_ZH : FONT_EN);
const COLORS = { user: "#1a1a1a", ai: "#1f3a8a", ghost: "rgba(110,110,110,.8)", lasso: "#e07b00" };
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
let busy = false;              // AI 回合进行中
let idleTimer = null;
let pendingLasso = null;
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
  const tokens = it.text.match(/\n|[A-Za-z0-9'’.,;:!?()\-–—"“”%+=/²³·^]+\s*|\s+|[^\s]/g) || [];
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
    return it.created > (nb.lastSeenAt || 0) ? SNAP.userNew : SNAP.userOld;
  }
  if (it.ghost) return COLORS.ghost;
  if (it.kind === "lasso") return COLORS.lasso;
  return it.who === "ai" ? COLORS.ai : COLORS.user;
}

function drawItem(c, it, snap = false) {
  const color = itemColor(it, snap);
  if (it.t === "text") return drawText(c, it, color);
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
  const width = (p) => it.w * (0.45 + (p ?? 0.5) * 1.1);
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
  for (const it of page().items) if (it.prog === undefined) drawItem(bctx, it);
  present();
}
function present() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(base, 0, 0);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  for (const it of page().items) if (it.prog !== undefined) drawItem(ctx, it);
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
  if (e.pointerType === "pen") penSeen = true;
  if (e.pointerType === "touch" && penSeen) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  clearTimeout(idleTimer);
  const pt = toLogical(e);
  if (tool === "eraser" || e.buttons === 32) { erasing = []; eraseAt(pt); return; }
  live = { id: uid(), t: "stroke", who: "user", pts: [pt], w: tool === "lasso" ? 3 : 3.2, kind: tool === "lasso" ? "lasso" : "ink", created: Date.now() };
  requestPresent();
});

canvas.addEventListener("pointermove", (e) => {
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

function endStroke() {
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
    commitChange([], [s]);
    pendingLasso = b.map(Math.round);
    setTool("pen");
    armIdle(1200);
    return;
  }
  commitChange([], [s]);
  armIdle(IDLE_MS);
}
canvas.addEventListener("pointerup", endStroke);
canvas.addEventListener("pointercancel", endStroke);
canvas.addEventListener("lostpointercapture", endStroke);   // 松手事件丢了也能收笔
window.addEventListener("blur", endStroke);

function eraseAt([x, y]) {
  const r = 16 / Math.max(scale, 0.5);
  const hit = page().items.filter((it) => {
    if (it.prog !== undefined) return false;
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
    const k = it.oid || (it.t === "text" ? it.id : "legacy-drawing");
    if (!objs.has(k)) objs.set(k, []);
    objs.get(k).push(it);
  }
  for (const group of [...objs.values()].slice(-30)) {
    const first = group[0], b = unionBox(group.map(bboxOf));
    const tag = first.ghost ? L.ghostTag : "";
    if (first.t === "text") out.push(`- ${tag}${L.yourText}「${first.text.replace(/\n/g, " ").slice(0, 40)}」${L.at} ${box(b)}`);
    else out.push(`- ${tag}${L.yourDrawing}${first.label ? `「${first.label}」` : ""} ${L.at} ${box(b)}`);
  }
  const seen = nb.lastSeenAt || 0;
  const ink = items.filter((i) => i.who === "user" && i.kind === "ink");
  for (const g of clusterStrokes(ink).slice(-30)) {
    const isNew = g.items.some((s) => s.created > seen);
    out.push(`- ${isNew ? L.newInk : L.oldInk}（${g.items.length} ${L.strokes}）${L.at} ${box(g.box)}`);
  }
  const all = unionBox(items.map(bboxOf));
  if (all) out.push(L.lowest(Math.round(all[1] + all[3])));
  return out.join("\n");
}

// 写字前找空位：和页面上已有内容（含学习者笔迹）重叠就挪到最近的空白处
function placeText(it, pg) {
  const obstacles = pg.items.filter((i) => i.id !== it.id && i.kind !== "lasso").map(bboxOf);
  const fits = () => {
    const b = bboxOf(it);
    return b[1] >= 20 && b[1] + b[3] <= H - 20 && b[0] + b[2] <= W - 20 && !obstacles.some((o) => overlaps(b, o, 12));
  };
  if (fits()) return;
  const x0 = it.x, y0 = it.y, w0 = it.w;
  const tries = [];
  for (let d = 16; d <= H; d += 16) tries.push([x0, y0 + d], [x0, y0 - d]);   // 先在同一列上下找最近的空位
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
    newInk: "学习者新写画的笔迹（截图中红色）", oldInk: "学习者之前的笔迹", strokes: "笔",
    lowest: (y) => `- 已占用内容最低到 y≈${y}，其下方为空白`,
    suggested: "（给出建议墨迹）", accepted: "学习者接受了建议墨迹", dismissed: "学习者忽略了建议墨迹",
  },
  en: {
    blank: "(blank page)", at: "box", yourText: "Your text", yourDrawing: "Your drawing", ghostTag: "[suggestion] ",
    newInk: "Learner's NEW ink (red in the screenshot)", oldInk: "Learner's earlier ink", strokes: "strokes",
    lowest: (y) => `- Content reaches down to y≈${y}; everything below is blank`,
    suggested: "(offered suggestion ink) ", accepted: "Learner accepted the suggestion ink", dismissed: "Learner dismissed the suggestion ink",
  },
};
const M = () => MSG[nb?.lang === "en" ? "en" : "zh"];

// ---------------- AI 回合 ----------------
async function aiTurn(trigger) {
  if (busy || !nb) return;
  busy = true;
  clearTimeout(idleTimer);
  const lasso = trigger === "lasso" ? pendingLasso : null;
  pendingLasso = null;
  const turnStart = Date.now();
  setStatus(trigger === "start" ? t("stOpening") : t("stLooking"), "busy");
  let chain = Promise.resolve();
  const enqueue = (op) => { chain = chain.then(() => execOp(op)).catch((e) => console.warn("op failed", op, e)); };
  let textBuf = "";
  const handleLine = (line) => {
    line = line.trim().replace(/^```(json)?/, "").trim();
    if (!line.startsWith("{")) return;
    try { enqueue(JSON.parse(line)); } catch { console.warn("无法解析的行", line); }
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
    if (!res.ok || !res.body) throw new Error(t("stNoServer", res.status));
    const reader = res.body.getReader(), dec = new TextDecoder();
    let sse = "";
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
          textBuf += data.t;
          let i;
          while ((i = textBuf.indexOf("\n")) >= 0) { handleLine(textBuf.slice(0, i)); textBuf = textBuf.slice(i + 1); }
        } else if (ev === "error") failed = data.message;
      }
    }
    handleLine(textBuf);
    await chain;
  } catch (e) {
    failed = e.message;
  }
  nb.lastSeenAt = turnStart;
  busy = false;
  if (failed) setStatus(failed, "err"); else setStatus(t("stYourTurn"));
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
  const w = Math.max(size * 2, Math.min(W - x - 30, Number(op.w) || 500));
  return { id: uid(), t: "text", who: "ai", text: String(op.text ?? ""), x, y, w, size, ghost, gid, created: Date.now() };
}

// 把 SVG path 采样成点序列；遇到 M 跳转就断开成多笔
const sampler = $("#samplerPath");
function strokesFromPath(d, width, ghost, gid) {
  sampler.setAttribute("d", d);
  let len;
  try { len = sampler.getTotalLength(); } catch { return []; }
  if (!len || !isFinite(len)) return [];
  const step = 3, strokes = [];
  let cur = [], prev = null, k = 0;
  for (let s = 0; s <= len; s += step) {
    const p = sampler.getPointAtLength(s);
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) > step * 3) { if (cur.length) strokes.push(cur); cur = []; }
    const pr = 0.5 + 0.15 * Math.sin(k++ / 9);  // 轻微的压感变化，更像手写
    cur.push([p.x + (Math.random() - 0.5) * 0.6, p.y + (Math.random() - 0.5) * 0.6, pr]);
    prev = p;
  }
  if (cur.length) strokes.push(cur);
  const w = Math.max(1, Math.min(10, Number(width) || 3));
  return strokes.map((pts) => ({ id: uid(), t: "stroke", who: "ai", kind: "ink", pts, w, ghost, gid, created: Date.now() }));
}
function strokesFromArrow(op, ghost, gid) {
  const [x1, y1] = op.from || [0, 0], [x2, y2] = op.to || [0, 0];
  const a = Math.atan2(y2 - y1, x2 - x1), hl = 18;
  const l = [x2 - hl * Math.cos(a - 0.45), y2 - hl * Math.sin(a - 0.45)];
  const r = [x2 - hl * Math.cos(a + 0.45), y2 - hl * Math.sin(a + 0.45)];
  return [
    ...strokesFromPath(`M ${x1} ${y1} L ${x2} ${y2}`, op.width || 3, ghost, gid),
    ...strokesFromPath(`M ${l[0]} ${l[1]} L ${x2} ${y2} L ${r[0]} ${r[1]}`, op.width || 3, ghost, gid),
  ];
}
function strokesFromCircle(op, ghost, gid) {
  const cx = op.x + op.w / 2, cy = op.y + op.h / 2, rx = op.w / 2 + 10, ry = op.h / 2 + 10;
  const pts = [], a0 = -2.3;
  for (let t = 0; t <= Math.PI * 2 + 0.35; t += 0.025) {
    const k = 1 + 0.05 * (t / (Math.PI * 2));   // 手绘圈：首尾错开一点
    pts.push([cx + rx * k * Math.cos(a0 + t), cy + ry * k * Math.sin(a0 + t), 0.55]);
  }
  return [{ id: uid(), t: "stroke", who: "ai", kind: "ink", pts, w: op.width || 2.5, ghost, gid, created: Date.now() }];
}

function animateItem(it, onPage, speedUp = 1) {
  return new Promise((resolve) => {
    const total = it.t === "text" ? [...it.text].length : it.pts.length;
    let dur;
    if (it.t === "text") dur = Math.min(total * 75, 6000);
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
    case "path": items = op.d ? strokesFromPath(String(op.d), op.width, ghost, gid) : []; break;
    case "arrow": items = strokesFromArrow(op, ghost, gid); break;
    case "circle": items = strokesFromCircle({ x: clampX(op.x), y: clampY(op.y), w: Number(op.w) || 100, h: Number(op.h) || 60, width: op.width }, ghost, gid); break;
    default: items = [];
  }
  // 同一个指令画出的笔画属于同一个"对象"，带上模型给的标签，方便它下回合引用
  const oid = uid(), label = typeof op.label === "string" ? op.label.slice(0, 40) : undefined;
  for (const it of items) { it.oid = oid; if (label) it.label = label; }
  return items;
}

async function drawOpItems(op, target, ghost, gid, speedUp) {
  for (const it of opToItems(op, ghost, gid)) {
    if (it.t === "text") placeText(it, target);
    await animateItem(it, target, speedUp);
  }
}

async function execOp(op) {
  if (!nb) return;
  switch (op.op) {
    case "see":
      if (op.text && !/^(开场|opening)$/i.test(op.text.trim())) { nb.log.push({ who: "see", text: op.text, at: Date.now() }); addSee(op.text); }
      setStatus(t("stWriting"), "busy");
      return;
    case "write": case "path": case "arrow": case "circle": {
      if (op.op === "write" && op.text) nb.log.push({ who: "ai", text: op.text, at: Date.now() });
      await drawOpItems(op, page(), false);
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
  $("#ghostBar").classList.toggle("hidden", !has);
}
$("#btnAccept").onclick = () => {
  const ghosts = page().items.filter((i) => i.ghost && i.prog === undefined);
  commitChange(ghosts, ghosts.map((g) => ({ ...g, id: uid(), ghost: false })));
  nb.log.push({ who: "sys", text: M().accepted, at: Date.now() });
};
$("#btnDismiss").onclick = () => {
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
  nb.log ||= []; nb.profileNotes ||= []; nb.pages ||= [{ items: [] }];
  history.clear();
  $("#shelf").classList.add("hidden");
  $("#notebook").classList.remove("hidden");
  $("#nbTitle").textContent = nb.title;
  if (cfg.mock) $("#nbTitle").insertAdjacentHTML("beforeend", `<span class="mock-tag">${t("mockTag")}</span>`);
  $("#seeView").innerHTML = "";
  nb.log.filter((e) => e.who === "see").slice(-8).forEach((e) => addSee(e.text));
  renderPlan();
  setTool("pen");
  if (cfg.mock) setStatus(t("stMock"), "err");
  else setStatus(cfg.hasKey ? t("stReady") : t("stNoKey"), cfg.hasKey ? "" : "err");
  resize();
  goPage(nb.pageIndex || 0);
  if (!nb.log.length && !nb.pages.some((p) => p.items.length)) aiTurn("start");
}

async function backToShelf() {
  clearTimeout(idleTimer);
  await saveNow();
  nb = null;
  $("#notebook").classList.add("hidden");
  $("#shelf").classList.remove("hidden");
  loadShelf();
}
$("#btnBack").onclick = backToShelf;

$("#btnClose").onclick = async () => {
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
$("#btnNew").onclick = async () => {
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
    const created = await api("/api/notebooks", { method: "POST", body: { purpose: f.get("purpose"), motivation: f.get("motivation"), depth: f.get("depth"), lang: getLang() } });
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
  fillProviderFields(cfg.provider);
  $("#dlgSettings").showModal();
};
$("#provider").onchange = () => fillProviderFields($("#provider").value);
$("#btnSettings").onclick = openSettings;
$("#keyWarnLink").onclick = (e) => { e.preventDefault(); openSettings(); };
$("#dlgSettings").addEventListener("close", async () => {
  if ($("#dlgSettings").returnValue !== "save") return;
  const provider = $("#provider").value;
  await api("/api/config", { method: "POST", body: {
    lang: $("#langSel").value, provider, apiKey: $("#apiKey").value, model: $("#modelName").value.trim(), effort: $("#effort").value,
    ...(provider === "minimax" ? { baseURL: $("#baseURL").value.trim() } : {}),
  } });
  loadShelf();
  toast(t("settingsSaved"));
});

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
