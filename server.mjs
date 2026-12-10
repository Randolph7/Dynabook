// Dynabook 本地服务：静态文件 + 笔记本/档案存储 + Claude 代理（API Key 只留在本机）
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { exec } from "node:child_process";
import os from "node:os";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM, REFLECT, CTX, ERR, ILLUSTRATOR, ILLUSTRATOR_USER } from "./prompts.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");
const DATA = path.join(ROOT, "data");
const NB_DIR = path.join(DATA, "notebooks");
const CONFIG_FILE = path.join(DATA, "config.json");
const PROFILE_FILE = path.join(DATA, "profile.json");
const PORT = Number(process.env.PORT || 5178);

fs.mkdirSync(NB_DIR, { recursive: true });

// ---------- 配置 ----------
// 两家都走 Anthropic Messages 协议：MiniMax 提供 Anthropic 兼容接口，所以同一个 SDK 换 baseURL 即可
const PROVIDERS = {
  // fastModel：「实时」模式下每回合用的快模型（M4 每回合要先思考 25-40 秒；M3 不带思考，约 1-3 秒就开始动笔，看图也准，画得没有 M4 精细）
  minimax: { label: "MiniMax", baseURL: "https://api.minimax.io/anthropic", model: "MiniMax-M4", fastModel: "MiniMax-M3", envKey: "MINIMAX_API_KEY" },
  anthropic: { label: "Anthropic Claude", baseURL: "", model: "claude-opus-5-5", envKey: "ANTHROPIC_API_KEY" },
};
const DEFAULT_CONFIG = { provider: "minimax", effort: "low", speed: "fast", lang: "zh", keys: {}, models: {}, baseURLs: {} };
const langOf = (x) => (x === "en" ? "en" : "zh");
function loadConfig() {
  const raw = readJson(CONFIG_FILE, {});
  const cfg = { ...DEFAULT_CONFIG, ...raw, keys: { ...raw.keys }, models: { ...raw.models }, baseURLs: { ...raw.baseURLs } };
  if (raw.apiKey && !cfg.keys.anthropic) cfg.keys.anthropic = raw.apiKey;   // 兼容 v0.1 的配置格式
  delete cfg.apiKey; delete cfg.model;
  if (!PROVIDERS[cfg.provider]) cfg.provider = "minimax";
  cfg.lang = langOf(cfg.lang);
  if (!["fast", "deep"].includes(cfg.speed)) cfg.speed = "fast";
  return cfg;
}
function saveConfig(cfg) { writeJson(CONFIG_FILE, cfg); }

function providerOf(cfg, id = cfg.provider) {
  const P = PROVIDERS[id];
  return {
    id, label: P.label,
    key: process.env[P.envKey] || cfg.keys[id] || "",
    model: cfg.models[id] || P.model,
    baseURL: cfg.baseURLs[id] || P.baseURL,
  };
}
function getClient(cfg) {
  const P = providerOf(cfg);
  if (P.id === "anthropic" && !P.key) return new Anthropic(); // 交给 SDK 解析环境变量 / `ant auth login`
  if (!P.key) throw httpError(400, ERR[cfg.lang].noKey(P.label));
  return new Anthropic({ apiKey: P.key, ...(P.baseURL ? { baseURL: P.baseURL } : {}) });
}
function hasCredentials(cfg, id = cfg.provider) {
  return Boolean(providerOf(cfg, id).key || (id === "anthropic" && process.env.ANTHROPIC_AUTH_TOKEN));
}

// ---------- 存储 ----------
function writeJson(file, obj) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, file);
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
const nbFile = (id) => {
  if (!/^[a-z0-9-]+$/i.test(id)) throw httpError(400, "bad id");
  return path.join(NB_DIR, id + ".json");
};
function loadProfile() { return readJson(PROFILE_FILE, { text: "", history: [], updatedAt: null }); }
function loadNotebook(id) {
  const nb = readJson(nbFile(id), null);
  if (!nb) throw httpError(404, ERR[loadConfig().lang].noNotebook);
  return nb;
}

// ---------- HTTP 工具 ----------
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}
async function readBody(req, limit = 25 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw httpError(413, "请求太大");
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
function serveStatic(req, res, pathname) {
  const rel = pathname === "/" ? "/index.html" : pathname;
  const file = path.normalize(path.join(PUBLIC, decodeURIComponent(rel)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(buf);
  });
}
function apiErrorMessage(e, cfg) {
  const P = providerOf(cfg), E = ERR[cfg.lang];
  if (e instanceof Anthropic.AuthenticationError) return P.id === "minimax" ? E.badKeyMinimax : E.badKey(P.label);
  if (e instanceof Anthropic.RateLimitError) return E.rate;
  if (e instanceof Anthropic.APIError) return E.api(P.label, e.status, e.message);
  if (e?.message?.includes("apiKey") || e?.message?.includes("authentication")) return E.noKey(P.label);
  return e?.message || String(e);
}

// 按服务商拼请求，并返回对应的 messages 接口。
// MiniMax：思考常开，支持 output_config.effort；不发 betas / fallbacks / cache_control（文档未列出，它自己会自动做前缀缓存）。
// Anthropic：Opus 5.5 思考常开，用 effort 控制深度；开启服务端拒答回退；系统提示词打缓存标记。
// quick：要快的调用（插画）。MiniMax 用 thinking.budget_tokens 限制思考长度（实测 70s → 25s，画质相当）；Claude 用低 effort。
// live：每回合的教学请求。「实时」模式下换成快模型（若该服务商有）
function buildRequest(cfg, { system, messages, max_tokens = 16000, format, quick = false, live = false }) {
  const P = providerOf(cfg);
  if (live && cfg.speed === "fast" && PROVIDERS[P.id].fastModel) P.model = PROVIDERS[P.id].fastModel;
  const client = getClient(cfg);
  if (P.id === "anthropic") {
    return {
      api: client.beta.messages,
      params: {
        model: P.model, max_tokens, messages,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: quick ? "low" : cfg.effort, ...(format ? { format } : {}) },
      },
    };
  }
  return {
    api: client.messages,
    params: { model: P.model, max_tokens, messages, system, output_config: { effort: cfg.effort }, ...(quick ? { thinking: { type: "enabled", budget_tokens: 1024 } } : {}) },
  };
}

// 从模型输出里取出 JSON 对象（MiniMax 不保证结构化输出，可能夹带说明文字或代码块）
function extractJson(text, lang) {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error(ERR[lang].noJson);
  return JSON.parse(text.slice(a, b + 1));
}

// ---------- 上下文拼装 ----------
function buildTurnContext(nb, profile, body) {
  const C = CTX[langOf(nb.lang)];
  const lines = [];
  lines.push(C.profile, profile.text?.trim() || C.noProfile, "");
  lines.push(C.notebook, `${C.purpose}: ${nb.purpose}`);
  if (nb.motivation) lines.push(`${C.motivation}: ${nb.motivation}`);
  if (nb.depth) lines.push(`${C.depth}: ${nb.depth}`);
  lines.push("", C.plan);
  if (nb.plan?.nodes?.length) {
    const mark = { todo: "○", doing: "◐", done: "●" };
    lines.push(nb.plan.title || "");
    for (const n of nb.plan.nodes) lines.push(`${mark[n.status] || "○"} ${n.id} ${n.name} (${n.status})`);
  } else lines.push(C.noPlan);
  lines.push("", C.log);
  // 按字数从新往旧取记录（约 6000 字），而不是固定条数：一个回合会写好几条，固定 20 条只够记住最近 4 轮
  const log = [];
  for (let i = (nb.log || []).length - 1, n = 0; i >= 0 && n < 6000; i--) { log.unshift(nb.log[i]); n += String(nb.log[i].text).length + 12; }
  if (!log.length) lines.push(C.none);
  for (const e of log) lines.push(`${C.who[e.who] || C.who.sys}: ${e.text}`);
  lines.push("", C.page(body.pageIndex + 1, nb.pages.length), body.elements || C.blank, "", C.turn);
  const t = body.trigger;
  if (t === "start") lines.push(C.start);
  else if (t === "lasso") lines.push(C.lasso(JSON.stringify(body.lasso)));
  else if (t === "ask") lines.push(C.ask);
  else lines.push(C.idle);
  return lines.join("\n");
}

// ---------- 路由 ----------
async function handleApi(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === "/api/config" && m === "GET") {
    const cfg = loadConfig();
    // 不把 key 本身发给前端，只告诉它配没配
    const providers = Object.fromEntries(Object.keys(PROVIDERS).map((id) => {
      const P = providerOf(cfg, id);
      return [id, { label: P.label, model: P.model, baseURL: P.baseURL, hasKey: hasCredentials(cfg, id), defaultModel: PROVIDERS[id].model, defaultBaseURL: PROVIDERS[id].baseURL }];
    }));
    return sendJson(res, 200, { provider: cfg.provider, hasKey: hasCredentials(cfg), effort: cfg.effort, speed: cfg.speed, lang: cfg.lang, providers, mock: MOCK });
  }
  if (p === "/api/config" && m === "POST") {
    const body = await readBody(req);
    const cfg = loadConfig();
    if (PROVIDERS[body.provider]) cfg.provider = body.provider;
    if (body.lang) cfg.lang = langOf(body.lang);
    if (["fast", "deep"].includes(body.speed)) cfg.speed = body.speed;
    const id = cfg.provider;
    if (typeof body.apiKey === "string" && body.apiKey.trim()) cfg.keys[id] = body.apiKey.trim();
    if (["low", "medium", "high"].includes(body.effort)) cfg.effort = body.effort;
    if (typeof body.model === "string") {
      const model = body.model.trim();
      if (!model) delete cfg.models[id];
      else if (/^[A-Za-z0-9._:@-]+$/.test(model)) cfg.models[id] = model;
    }
    if (typeof body.baseURL === "string") {
      const u = body.baseURL.trim();
      if (!u) delete cfg.baseURLs[id];
      else if (/^https:\/\/[^\s]+$/.test(u)) cfg.baseURLs[id] = u.replace(/\/+$/, "");
    }
    saveConfig(cfg);
    return sendJson(res, 200, { ok: true, hasKey: hasCredentials(cfg) });
  }

  if (p === "/api/profile" && m === "GET") return sendJson(res, 200, loadProfile());
  if (p === "/api/profile" && m === "POST") {
    const body = await readBody(req);
    const prof = loadProfile();
    prof.text = String(body.text ?? "");
    prof.updatedAt = new Date().toISOString();
    writeJson(PROFILE_FILE, prof);
    return sendJson(res, 200, prof);
  }

  if (p === "/api/notebooks" && m === "GET") {
    const list = fs.readdirSync(NB_DIR).filter((f) => f.endsWith(".json")).map((f) => {
      const nb = readJson(path.join(NB_DIR, f), null);
      return nb && { id: nb.id, title: nb.title, purpose: nb.purpose, lang: langOf(nb.lang), createdAt: nb.createdAt, updatedAt: nb.updatedAt, pages: nb.pages?.length || 0, plan: nb.plan };
    }).filter(Boolean).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    return sendJson(res, 200, list);
  }
  if (p === "/api/notebooks" && m === "POST") {
    const body = await readBody(req);
    const lang = langOf(body.lang || loadConfig().lang);
    if (!body.purpose?.trim()) throw httpError(400, ERR[lang].noPurpose);
    const now = new Date().toISOString();
    const nb = {
      id: crypto.randomUUID(),
      title: body.title?.trim() || body.purpose.trim().slice(0, 24),
      purpose: body.purpose.trim(),
      motivation: body.motivation?.trim() || "",
      depth: body.depth || "",
      lang,
      createdAt: now, updatedAt: now,
      plan: null, pages: [{ items: [] }], log: [], profileNotes: [], pageIndex: 0,
    };
    writeJson(nbFile(nb.id), nb);
    return sendJson(res, 200, nb);
  }

  let mm;
  if ((mm = p.match(/^\/api\/notebooks\/([a-z0-9-]+)$/i))) {
    if (m === "GET") return sendJson(res, 200, loadNotebook(mm[1]));
    if (m === "PUT") {
      const body = await readBody(req);
      const old = loadNotebook(mm[1]);
      const nb = { ...old, ...body, id: old.id, createdAt: old.createdAt, updatedAt: new Date().toISOString() };
      writeJson(nbFile(nb.id), nb);
      return sendJson(res, 200, { ok: true, updatedAt: nb.updatedAt });
    }
    if (m === "DELETE") {
      fs.rmSync(nbFile(mm[1]), { force: true });
      return sendJson(res, 200, { ok: true });
    }
  }

  if ((mm = p.match(/^\/api\/notebooks\/([a-z0-9-]+)\/reflect$/i)) && m === "POST") {
    return reflect(res, loadNotebook(mm[1]));
  }

  if (p === "/api/ai/turn" && m === "POST") return aiTurn(req, res);
  if (p === "/api/ai/draw" && m === "POST") return aiDraw(req, res);

  throw httpError(404, "no such api");
}

// ---------- AI 回合（SSE 流式转发 JSON Lines 指令） ----------
async function aiTurn(req, res) {
  const body = await readBody(req);
  const nb = loadNotebook(body.notebookId);
  const profile = loadProfile();
  const cfg = loadConfig();
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const content = [{ type: "text", text: buildTurnContext(nb, profile, body) }];
  if (body.image) {
    const [, mediaType, data] = body.image.match(/^data:(image\/\w+);base64,(.*)$/) || [];
    if (data) content.push({ type: "image", source: { type: "base64", media_type: mediaType, data } });
  }
  const lang = langOf(nb.lang);
  content.push({ type: "text", text: CTX[lang].go });

  if (MOCK) return mockTurn(body, send, res, lang);

  let stream;
  res.on("close", () => { if (!res.writableEnded) stream?.abort(); });
  try {
    const { api, params } = buildRequest(cfg, { system: SYSTEM[lang], messages: [{ role: "user", content }], live: true });
    if (process.env.DYNA_DUMP) fs.writeFileSync(process.env.DYNA_DUMP, JSON.stringify(params));   // 调试：保存最近一次请求
    const t0 = Date.now(); let tFirst = 0;
    stream = api.stream(params);
    stream.on("text", (t) => { if (!tFirst) tFirst = Date.now() - t0; send("delta", { t }); });
    const msg = await stream.finalMessage();
    console.log(`[turn] ${params.model} ${body.trigger} first=${(tFirst / 1000).toFixed(1)}s total=${((Date.now() - t0) / 1000).toFixed(1)}s out=${msg.usage?.output_tokens} think=${msg.usage?.output_tokens_details?.thinking_tokens}`);
    if (msg.stop_reason === "refusal") send("error", { message: ERR[cfg.lang].refusal });
    else if (msg.stop_reason === "max_tokens") send("error", { message: ERR[cfg.lang].truncated });
    send("done", { stop: msg.stop_reason, model: msg.model, usage: msg.usage });
  } catch (e) {
    if (!res.writableEnded) send("error", { message: apiErrorMessage(e, cfg) });
  }
  res.end();
}

// ---------- 插画师：老师发出 draw 指令后，单独请模型画好这一幅图（流式返回 path） ----------
async function aiDraw(req, res) {
  const body = await readBody(req);
  const nb = loadNotebook(body.notebookId);
  const cfg = loadConfig();
  const w = Math.round(Math.max(80, Math.min(1200, Number(body.w) || 500)));
  const h = Math.round(Math.max(80, Math.min(1600, Number(body.h) || 400)));
  const subject = String(body.subject || "").slice(0, 600);
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  if (MOCK) return mockDraw(send, res);
  const t0 = Date.now();
  let stream;
  res.on("close", () => { if (!res.writableEnded) stream?.abort(); });
  try {
    const { api, params } = buildRequest(cfg, { system: ILLUSTRATOR, messages: [{ role: "user", content: ILLUSTRATOR_USER(w, h, subject, nb.purpose) }], quick: true });
    stream = api.stream(params);
    stream.on("text", (t) => send("delta", { t }));
    const msg = await stream.finalMessage();
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    console.log(`[draw] ${((Date.now() - t0) / 1000).toFixed(1)}s stop=${msg.stop_reason} out=${msg.usage?.output_tokens} think=${msg.usage?.output_tokens_details?.thinking_tokens} lines=${text.split("\n").filter((l) => l.includes("\"op\"")).length} blocks=${msg.content.map((b) => b.type).join(",")}`);
    if (msg.stop_reason === "refusal") send("error", { message: ERR[cfg.lang].refusal });
    else if (!text.trim()) send("error", { message: `empty (${msg.stop_reason})` });
    send("done", { stop: msg.stop_reason, usage: msg.usage });
  } catch (e) {
    if (!res.writableEnded) send("error", { message: apiErrorMessage(e, cfg) });
  }
  res.end();
}

// ---------- 演示模式（node server.mjs --mock）：不调用 API，回放固定指令，用来检查画板 ----------
const MOCK = process.argv.includes("--mock");
const MOCK_ART = [{"op":"frame","w":400,"h":400},{"op":"path","d":"M 10 342 Q 120 332 200 340 T 390 336","width":2.5},{"op":"path","d":"M 58 348 Q 120 332 205 346 Q 130 360 58 348 Z","fill":"hatch","angle":20,"gap":6,"outline":false},{"op":"path","d":"M 95 342 C 100 282 98 232 108 192 L 130 192 C 138 242 135 292 142 342 Z","fill":"wash","fillColor":"brown","outline":false},{"op":"path","d":"M 95 342 C 100 282 98 232 108 192","width":3.5,"color":"brown"},{"op":"path","d":"M 142 342 C 135 292 138 242 130 192","width":3.5,"color":"brown"},{"op":"path","d":"M 110 300 q 6 -10 4 -22 M 126 260 q -4 -8 -2 -18","width":1.3,"color":"brown"},{"op":"path","d":"M 40 190 C 10 170 20 120 55 115 C 50 70 100 45 135 70 C 165 40 220 60 215 100 C 250 110 250 160 220 180 C 210 210 150 215 120 200 C 95 215 55 210 40 190 Z","width":3.5,"fill":"wash","fillColor":"green"},{"op":"path","d":"M 70 150 q 10 -10 20 0 M 150 100 q 10 -10 20 0 M 110 125 q 8 -8 16 0 M 185 150 q 8 -8 16 0 M 60 180 q 8 -6 16 0","width":1.6,"color":"green"},{"op":"path","d":"M 160 205 C 190 200 215 190 222 178 L 228 190 C 210 205 180 212 160 210 Z","fill":"hatch","angle":-30,"gap":5,"outline":false},{"op":"path","d":"M 83 120 a 7 7 0 1 0 14 0 a 7 7 0 1 0 -14 0 Z","width":2,"color":"red","fill":"wash","fillColor":"red"},{"op":"path","d":"M 158 135 a 7 7 0 1 0 14 0 a 7 7 0 1 0 -14 0 Z","width":2,"color":"red","fill":"wash","fillColor":"red"},{"op":"path","d":"M 193 120 a 7 7 0 1 0 14 0 a 7 7 0 1 0 -14 0 Z","width":2,"color":"red","fill":"wash","fillColor":"red"},{"op":"path","d":"M 63 168 a 7 7 0 1 0 14 0 a 7 7 0 1 0 -14 0 Z","width":2,"color":"red","fill":"wash","fillColor":"red"},{"op":"path","d":"M 123 160 a 7 7 0 1 0 14 0 a 7 7 0 1 0 -14 0 Z","width":2,"color":"red","fill":"wash","fillColor":"red"},{"op":"path","d":"M 168 256 C 160 230 178 214 196 220 C 214 222 220 240 214 262 C 220 278 210 292 198 290 L 196 268 L 174 268 C 170 282 162 286 160 276 C 158 268 166 262 168 256 Z","width":2.5,"color":"brown","fill":"wash","fillColor":"brown"},{"op":"path","d":"M 176 248 C 176 236 196 234 198 248 C 199 262 190 269 186 269 C 180 269 175 260 176 248 Z","width":2.5,"fill":"wash","fillColor":"pink"},{"op":"path","d":"M 182.2 246 a 1.8 1.8 0 1 0 3.6 0 a 1.8 1.8 0 1 0 -3.6 0 Z M 190.2 245 a 1.8 1.8 0 1 0 3.6 0 a 1.8 1.8 0 1 0 -3.6 0 Z","width":1,"fill":"solid","fillColor":"black"},{"op":"path","d":"M 180 239 q 3 -4 7 -2 M 189 237 q 4 -3 7 0","width":1.5},{"op":"path","d":"M 185.4 259 a 2.6 2.6 0 1 0 5.2 0 a 2.6 2.6 0 1 0 -5.2 0 Z","width":1.5},{"op":"path","d":"M 172 271 C 158 286 157 312 165 332 L 215 332 C 221 306 216 284 201 271 Z","width":3,"fill":"wash","fillColor":"purple"},{"op":"path","d":"M 182 290 q 2 18 -2 36 M 200 286 q 6 10 6 22","width":1.5},{"op":"path","d":"M 206 322 C 232 318 252 322 264 328 L 264 340 L 208 341","width":3},{"op":"path","d":"M 262 327 q 15 -3 18 9 l -18 3 Z","width":2,"fill":"solid","fillColor":"black"},{"op":"path","d":"M 212 182 C 208 172 220 166 226 172 C 233 168 240 178 234 188 C 230 196 216 196 212 182 Z","width":2.5,"color":"red","fill":"wash","fillColor":"red"},{"op":"path","d":"M 223 172 q 1 -7 6 -9 M 226 165 q 6 -4 10 0","width":1.6,"color":"green"},{"op":"path","d":"M 206 150 l 0 12 M 222 144 l 0 14 M 238 150 l 0 12","width":1.2,"color":"gray"}];
async function mockDraw(send, res) {
  for (const op of MOCK_ART) { send("delta", { t: JSON.stringify(op) + "\n" }); await new Promise((r) => setTimeout(r, 40)); }
  send("done", { stop: "end_turn" });
  res.end();
}
const MOCK_SCRIPT = {
  zh: {
    start: [
      { op: "see", text: "开场" },
      { op: "plan", title: "万有引力", nodes: [{ id: "n1", name: "苹果为什么会掉", status: "doing" }, { id: "n2", name: "月亮为什么不掉", status: "todo" }, { id: "n3", name: "牛顿大炮", status: "todo" }, { id: "n4", name: "平方反比", status: "todo" }] },
      {"op":"write","text":"万有引力","x":80,"y":60,"size":48,"w":700},
      {"op":"path","d":"M 80 700 Q 300 690 560 702","width":3,"id":"ground","label":"地面"},
      {"op":"path","d":"M 200 700 C 205 620 200 560 212 500 M 248 700 C 242 620 246 560 238 500","width":3.5,"label":"树干"},
      {"op":"write","text":"1666 年，一棵苹果树。","x":600,"y":250,"size":32,"w":520},
      {"op":"path","d":"M 210 505 C 130 520 100 440 150 410 C 120 350 190 300 240 330 C 280 280 360 320 340 380 C 400 400 380 480 320 480 C 300 520 240 520 210 505 Z","width":3.5,"fill":"hatch","angle":35,"gap":13,"label":"树冠"},
      {"op":"ellipse","cx":420,"cy":470,"r":20,"id":"apple","label":"苹果"},
      {"op":"path","d":"M 420 450 q 3 -12 10 -16","width":2,"label":"苹果柄"},
      {"op":"write","text":"一个苹果掉了下来——","x":600,"y":330,"size":32,"w":520},
      {"op":"arrow","from":"apple","to":[420,660],"dashed":true,"label":"下落"},
      {"op":"write","text":"它为什么往下掉，\n而不是往上飞？写一个词就行。","x":600,"y":430,"size":32,"w":520},
    ],
    reply: [
      { op: "see", text: "学习者画了一些笔迹（演示模式）" },
      { op: "suggest", items: [{ op: "path", d: "M 600 1000 A 250 250 0 1 1 599 1000", label: "绕圈轨道" }, { op: "write", text: "像这样一直绕？", x: 880, y: 960, size: 28, w: 260 }] },
      { op: "write", text: "演示模式：灰色虚线是建议墨迹，可以接受或忽略。", x: 80, y: 1400, size: 30, w: 1000 },
    ],
  },
  en: {
    start: [
      { op: "see", text: "opening" },
      { op: "plan", title: "Gravity", nodes: [{ id: "n1", name: "Why the apple falls", status: "doing" }, { id: "n2", name: "Why the Moon doesn't", status: "todo" }, { id: "n3", name: "Newton's cannon", status: "todo" }, { id: "n4", name: "The inverse square", status: "todo" }] },
      {"op":"write","text":"Gravity","x":80,"y":60,"size":48,"w":700},
      {"op":"path","d":"M 80 700 Q 300 690 560 702","width":3,"id":"ground","label":"ground"},
      {"op":"path","d":"M 200 700 C 205 620 200 560 212 500 M 248 700 C 242 620 246 560 238 500","width":3.5,"label":"trunk"},
      {"op":"write","text":"1666. An apple tree.","x":600,"y":250,"size":32,"w":520},
      {"op":"path","d":"M 210 505 C 130 520 100 440 150 410 C 120 350 190 300 240 330 C 280 280 360 320 340 380 C 400 400 380 480 320 480 C 300 520 240 520 210 505 Z","width":3.5,"fill":"hatch","angle":35,"gap":13,"label":"tree crown"},
      {"op":"ellipse","cx":420,"cy":470,"r":20,"id":"apple","label":"apple"},
      {"op":"path","d":"M 420 450 q 3 -12 10 -16","width":2,"label":"stem"},
      {"op":"write","text":"An apple drops —","x":600,"y":330,"size":32,"w":520},
      {"op":"arrow","from":"apple","to":[420,660],"dashed":true,"label":"falling"},
      {"op":"write","text":"Why down, not up?\nOne word is enough!","x":600,"y":430,"size":32,"w":520},
    ],
    reply: [
      { op: "see", text: "The learner drew something (demo mode)" },
      { op: "suggest", items: [{ op: "path", d: "M 600 1000 A 250 250 0 1 1 599 1000", label: "orbit" }, { op: "write", text: "Round and round like this?", x: 880, y: 960, size: 30, w: 280 }] },
      { op: "write", text: "Demo mode: grey dashes are suggestion ink. Keep it or dismiss it.", x: 80, y: 1400, size: 32, w: 1000 },
    ],
  },
};
async function mockTurn(body, send, res, lang) {
  const script = MOCK_SCRIPT[lang];
  const lines = body.trigger === "start" ? script.start : script.reply;
  for (const op of lines) {
    const s = JSON.stringify(op) + "\n";
    for (let i = 0; i < s.length; i += 40) { send("delta", { t: s.slice(i, i + 40) }); await new Promise((r) => setTimeout(r, 30)); }
  }
  send("done", { stop: "end_turn", model: "mock" });
  res.end();
}

// ---------- 合上笔记本：反思并更新学习者档案 ----------
async function reflect(res, nb) {
  const profile = loadProfile();
  const cfg = loadConfig();
  const lang = langOf(nb.lang), R = CTX[lang].reflect, C = CTX[lang];
  const who = { ai: R.ai, see: R.learner, sys: R.sys };
  const transcript = (nb.log || []).map((e) => `${who[e.who] || R.sys}: ${e.text}`).join("\n");
  const userText = [
    R.profile, profile.text || R.empty, "",
    R.nb, `${C.purpose}: ${nb.purpose}`, `${C.motivation}: ${nb.motivation || "-"}`, `${C.depth}: ${nb.depth || "-"}`,
    `${R.plan}: ${(nb.plan?.nodes || []).map((n) => `${n.name}(${n.status})`).join("; ") || "-"}`, "",
    R.notes, (nb.profileNotes || []).map((t) => "- " + t).join("\n") || C.none, "",
    R.log, transcript || C.none,
  ].join("\n");
  try {
    const { api, params } = buildRequest(cfg, {
      system: REFLECT[lang],
      messages: [{ role: "user", content: userText }],
      // Claude 用结构化输出保证格式；MiniMax 文档没有列出这个参数，靠提示词约束 + 宽松解析
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: { profile: { type: "string" }, changes: { type: "array", items: { type: "string" } } },
          required: ["profile", "changes"],
          additionalProperties: false,
        },
      },
    });
    const msg = await api.create(params);
    if (msg.stop_reason === "refusal") throw new Error(ERR[lang].refusal);
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const out = extractJson(text, lang);
    if (typeof out.profile !== "string" || !Array.isArray(out.changes)) throw new Error(ERR[lang].badProfile);
    profile.text = out.profile;
    profile.updatedAt = new Date().toISOString();
    profile.history = [...(profile.history || []), { at: profile.updatedAt, notebook: nb.title, changes: out.changes }].slice(-50);
    writeJson(PROFILE_FILE, profile);
    return sendJson(res, 200, { ok: true, changes: out.changes, profile });
  } catch (e) {
    return sendJson(res, 500, { error: apiErrorMessage(e, cfg) });
  }
}

// ---------- 局域网模式（--lan）：让同一 Wi-Fi 下的电纸本/平板也能用 ----------
// 本机访问不受影响；其他设备第一次打开要输入访问口令，之后用 cookie 记住（一年）。
const LAN = process.argv.includes("--lan") || process.env.DYNA_LAN === "1";
function lanCode() {
  const cfg = readJson(CONFIG_FILE, {});
  if (!/^\d{6}$/.test(cfg.lanCode || "")) { cfg.lanCode = String(crypto.randomInt(0, 1e6)).padStart(6, "0"); writeJson(CONFIG_FILE, cfg); }
  return cfg.lanCode;
}
const lanToken = () => crypto.createHash("sha256").update("dynabook-lan:" + lanCode()).digest("hex").slice(0, 40);
const isLocal = (req) => /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || "");
const cookieOf = (req, k) => (req.headers.cookie || "").split(/;\s*/).map((x) => x.split("=")).find(([a]) => a === k)?.[1];
const sameStr = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fails = new Map();   // 按来源 IP 限制猜口令：连错 5 次锁 5 分钟
function loginPage(res, msg = "") {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dynabook</title>
<body style="font:20px sans-serif;background:#fff;color:#000;display:flex;justify-content:center;padding-top:18vh">
<form method="post" action="/__login" style="display:flex;flex-direction:column;gap:16px;width:320px">
<h1 style="margin:0">Dynabook</h1><div>请输入访问口令（电脑上启动窗口里显示的 6 位数字）<br><small>Enter the 6-digit passcode shown on the computer</small></div>
<input name="code" inputmode="numeric" autocomplete="off" autofocus style="font:28px monospace;padding:10px;border:2px solid #000;letter-spacing:6px">
<button style="font:20px sans-serif;padding:12px;border:2px solid #000;background:#000;color:#fff">进入 / Enter</button>
<div style="color:#000;font-weight:bold">${msg}</div></form></body>`);
}
async function lanGate(req, res, url) {
  if (!LAN || isLocal(req)) return true;
  const tok = cookieOf(req, "dyna_lan");
  if (tok && sameStr(tok, lanToken())) return true;
  const ip = req.socket.remoteAddress || "?";
  if (url.pathname === "/__login" && req.method === "POST") {
    const f = fails.get(ip) || { n: 0, until: 0 };
    if (Date.now() < f.until) { loginPage(res, "错误次数太多，5 分钟后再试 / Too many tries, wait 5 min"); return false; }
    let raw = ""; for await (const c of req) { raw += c; if (raw.length > 1000) break; }
    const code = new URLSearchParams(raw).get("code")?.trim() || "";
    if (sameStr(code.padEnd(6).slice(0, 6), lanCode()) && code.length === 6) {
      fails.delete(ip);
      res.writeHead(303, { Location: "/", "Set-Cookie": `dyna_lan=${lanToken()}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict` });
      res.end(); return false;
    }
    f.n++; if (f.n >= 5) { f.n = 0; f.until = Date.now() + 5 * 60e3; }
    fails.set(ip, f);
    loginPage(res, "口令不对 / Wrong passcode"); return false;
  }
  if (url.pathname.startsWith("/api/")) { sendJson(res, 401, { error: "需要访问口令 / passcode required" }); return false; }
  loginPage(res); return false;
}

// ---------- 启动 ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (!(await lanGate(req, res, url))) return;
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
    else serveStatic(req, res, url.pathname);
  } catch (e) {
    if (!res.headersSent) sendJson(res, e.status || 500, { error: e.message });
    else res.end();
  }
});

server.listen(PORT, LAN ? "0.0.0.0" : "127.0.0.1", () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Dynabook 已启动：${url}`);
  if (LAN) {
    const ips = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === "IPv4" && !n.internal && !n.address.startsWith("198.18.")).map((n) => n.address);
    console.log("局域网模式：同一 Wi-Fi 下的设备用浏览器打开（选和你 Wi-Fi 同网段的那个）：");
    for (const ip of ips) console.log(`   http://${ip}:${PORT}`);
    console.log(`访问口令：${lanCode()}`);
  }
  if (MOCK) console.log("⚠ 演示模式（--mock）：不会调用模型，只回放固定内容。要用真实模型请去掉 --mock 重新启动。");
  if (process.argv.includes("--open") && process.platform === "win32") {
    // 用 Edge 的应用模式打开，看起来像独立桌面程序
    exec(`start "" msedge --app=${url} --window-size=1400,1000`, (err) => { if (err) exec(`start "" ${url}`); });
  }
});
