// Dynabook 本地服务：静态文件 + 笔记本/档案存储 + Claude 代理（API Key 只留在本机）
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT, REFLECT_PROMPT } from "./prompts.mjs";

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
  minimax: { label: "MiniMax", baseURL: "https://api.minimax.io/anthropic", model: "MiniMax-M4", envKey: "MINIMAX_API_KEY" },
  anthropic: { label: "Anthropic Claude", baseURL: "", model: "claude-opus-5-5", envKey: "ANTHROPIC_API_KEY" },
};
const DEFAULT_CONFIG = { provider: "minimax", effort: "low", keys: {}, models: {}, baseURLs: {} };
function loadConfig() {
  const raw = readJson(CONFIG_FILE, {});
  const cfg = { ...DEFAULT_CONFIG, ...raw, keys: { ...raw.keys }, models: { ...raw.models }, baseURLs: { ...raw.baseURLs } };
  if (raw.apiKey && !cfg.keys.anthropic) cfg.keys.anthropic = raw.apiKey;   // 兼容 v0.1 的配置格式
  delete cfg.apiKey; delete cfg.model;
  if (!PROVIDERS[cfg.provider]) cfg.provider = "minimax";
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
  if (!P.key) throw httpError(400, `还没有配置 ${P.label} 的 API Key：请在「设置」里填写。`);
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
  if (!nb) throw httpError(404, "笔记本不存在");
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
  const label = providerOf(cfg).label;
  if (e instanceof Anthropic.AuthenticationError) {
    return providerOf(cfg).id === "minimax"
      ? "MiniMax 的 API Key 无效：请在「设置」里检查 Key，并确认「MiniMax 平台」选对了（国内版和国际版的 Key 不互通）。"
      : `${label} 的 API Key 无效：请在「设置」里检查。`;
  }
  if (e instanceof Anthropic.RateLimitError) return "请求太频繁（限流），稍等再试。";
  if (e instanceof Anthropic.APIError) return `${label} API 错误 ${e.status ?? ""}: ${e.message}`;
  if (e?.message?.includes("apiKey") || e?.message?.includes("authentication")) return `还没有配置 ${label} 的 API Key：请在「设置」里填写。`;
  return e?.message || String(e);
}

// 按服务商拼请求，并返回对应的 messages 接口。
// MiniMax：思考常开，支持 output_config.effort；不发 betas / fallbacks / cache_control（文档未列出，它自己会自动做前缀缓存）。
// Anthropic：Opus 5.5 思考常开，用 effort 控制深度；开启服务端拒答回退；系统提示词打缓存标记。
function buildRequest(cfg, { system, messages, max_tokens = 16000, format }) {
  const P = providerOf(cfg);
  const client = getClient(cfg);
  if (P.id === "anthropic") {
    return {
      api: client.beta.messages,
      params: {
        model: P.model, max_tokens, messages,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: cfg.effort, ...(format ? { format } : {}) },
      },
    };
  }
  return {
    api: client.messages,
    params: { model: P.model, max_tokens, messages, system, output_config: { effort: cfg.effort } },
  };
}

// 从模型输出里取出 JSON 对象（MiniMax 不保证结构化输出，可能夹带说明文字或代码块）
function extractJson(text) {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("模型没有返回 JSON");
  return JSON.parse(text.slice(a, b + 1));
}

// ---------- 上下文拼装 ----------
function buildTurnContext(nb, profile, body) {
  const lines = [];
  lines.push("【学习者档案】");
  lines.push(profile.text?.trim() || "（暂无档案）");
  lines.push("");
  lines.push("【本笔记本】");
  lines.push(`目的：${nb.purpose}`);
  if (nb.motivation) lines.push(`动机：${nb.motivation}`);
  if (nb.depth) lines.push(`期望深度：${nb.depth}`);
  lines.push("");
  lines.push("【学习地图】");
  if (nb.plan?.nodes?.length) {
    const mark = { todo: "○", doing: "◐", done: "●" };
    lines.push(nb.plan.title || "");
    for (const n of nb.plan.nodes) lines.push(`${mark[n.status] || "○"} ${n.id} ${n.name}（${n.status}）`);
  } else lines.push("尚未生成（这是开场回合，请输出 plan）");
  lines.push("");
  lines.push("【最近的交流记录】（旧→新）");
  const log = (nb.log || []).slice(-20);
  if (!log.length) lines.push("（无）");
  for (const e of log) lines.push(`${e.who === "ai" ? "笔记本写" : e.who === "see" ? "笔记本看到学习者" : "系统"}：${e.text}`);
  lines.push("");
  lines.push(`【当前页面】第 ${body.pageIndex + 1} 页 / 共 ${nb.pages.length} 页`);
  lines.push(body.elements || "（空白页）");
  lines.push("");
  lines.push("【这一回合】");
  const t = body.trigger;
  if (t === "start") lines.push("学习者刚打开这本新笔记本。请开场：在第一页上手写问候、标题，并手绘出为他定制的学习地图，然后用一个小问题或小任务邀请他动笔。");
  else if (t === "lasso") lines.push(`学习者用橙色虚线圈住了区域 ${JSON.stringify(body.lasso)}，在问这块内容（附近可能写了问题）。请针对被圈的内容回应。`);
  else if (t === "ask") lines.push("学习者点了「问笔记本」，希望你现在回应他刚写画的内容。");
  else lines.push("学习者停笔了一会儿。请看他新写画的内容（红色）并回应；如果他明显还在进行中、不需要打扰，只输出 see 行即可。");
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
    return sendJson(res, 200, { provider: cfg.provider, hasKey: hasCredentials(cfg), effort: cfg.effort, providers, mock: MOCK });
  }
  if (p === "/api/config" && m === "POST") {
    const body = await readBody(req);
    const cfg = loadConfig();
    if (PROVIDERS[body.provider]) cfg.provider = body.provider;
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
      return nb && { id: nb.id, title: nb.title, purpose: nb.purpose, createdAt: nb.createdAt, updatedAt: nb.updatedAt, pages: nb.pages?.length || 0, plan: nb.plan };
    }).filter(Boolean).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    return sendJson(res, 200, list);
  }
  if (p === "/api/notebooks" && m === "POST") {
    const body = await readBody(req);
    if (!body.purpose?.trim()) throw httpError(400, "请写下这本笔记的目的");
    const now = new Date().toISOString();
    const nb = {
      id: crypto.randomUUID(),
      title: body.title?.trim() || body.purpose.trim().slice(0, 24),
      purpose: body.purpose.trim(),
      motivation: body.motivation?.trim() || "",
      depth: body.depth || "",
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
  content.push({ type: "text", text: "现在输出本回合的 JSON Lines。" });

  if (MOCK) return mockTurn(body, send, res);

  let stream;
  res.on("close", () => { if (!res.writableEnded) stream?.abort(); });
  try {
    const { api, params } = buildRequest(cfg, { system: SYSTEM_PROMPT, messages: [{ role: "user", content }] });
    stream = api.stream(params);
    stream.on("text", (t) => send("delta", { t }));
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") send("error", { message: "模型拒绝了这次请求。" });
    else if (msg.stop_reason === "max_tokens") send("error", { message: "模型输出被截断（max_tokens），可以把思考深度调低。" });
    send("done", { stop: msg.stop_reason, model: msg.model, usage: msg.usage });
  } catch (e) {
    if (!res.writableEnded) send("error", { message: apiErrorMessage(e, cfg) });
  }
  res.end();
}

// ---------- 演示模式（node server.mjs --mock）：不调用 API，回放固定指令，用来检查画板 ----------
const MOCK = process.argv.includes("--mock");
async function mockTurn(body, send, res) {
  const start = [
    { op: "see", text: "开场" },
    { op: "write", text: "你好，我是这本笔记本。", x: 80, y: 70, size: 44, w: 900 },
    { op: "plan", title: "万有引力", nodes: [{ id: "n1", name: "苹果为什么会掉", status: "doing" }, { id: "n2", name: "月亮为什么不掉", status: "todo" }, { id: "n3", name: "牛顿大炮", status: "todo" }, { id: "n4", name: "平方反比", status: "todo" }] },
    { op: "path", d: "M 200 520 Q 190 380 260 330 Q 330 300 360 380 Q 400 470 330 520 Z" },
    { op: "path", d: "M 280 520 L 285 700" },
    { op: "circle", x: 560, y: 420, w: 40, h: 40 },
    { op: "arrow", from: [580, 470], to: [580, 640] },
    { op: "write", text: "苹果往下掉。月亮呢？\n在下面画出你觉得月亮会怎么动。", x: 660, y: 450, size: 32, w: 460 },
  ];
  const reply = [
    { op: "see", text: "学习者画了一些笔迹（演示模式）" },
    { op: "suggest", items: [{ op: "path", d: "M 600 1000 A 250 250 0 1 1 599 1000" }, { op: "write", text: "像这样一直绕？", x: 880, y: 960, size: 28, w: 260 }] },
    { op: "write", text: "演示模式：灰色虚线是建议墨迹，可以接受或忽略。", x: 80, y: 1400, size: 30, w: 1000 },
  ];
  const lines = body.trigger === "start" ? start : reply;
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
  const transcript = (nb.log || []).map((e) => `${e.who === "ai" ? "笔记本" : e.who === "see" ? "学习者(笔记本观察)" : "系统"}：${e.text}`).join("\n");
  const userText = [
    "【现有档案】", profile.text || "（空）", "",
    "【这本笔记】", `目的：${nb.purpose}`, `动机：${nb.motivation || "-"}`, `深度：${nb.depth || "-"}`,
    `学习地图：${(nb.plan?.nodes || []).map((n) => `${n.name}(${n.status})`).join("；") || "-"}`, "",
    "【过程中记下的观察】", (nb.profileNotes || []).map((t) => "- " + t).join("\n") || "（无）", "",
    "【交流记录】", transcript || "（无）",
  ].join("\n");
  try {
    const { api, params } = buildRequest(cfg, {
      system: REFLECT_PROMPT,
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
    if (msg.stop_reason === "refusal") throw new Error("模型拒绝了这次请求。");
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const out = extractJson(text);
    if (typeof out.profile !== "string" || !Array.isArray(out.changes)) throw new Error("模型返回的档案格式不对");
    profile.text = out.profile;
    profile.updatedAt = new Date().toISOString();
    profile.history = [...(profile.history || []), { at: profile.updatedAt, notebook: nb.title, changes: out.changes }].slice(-50);
    writeJson(PROFILE_FILE, profile);
    return sendJson(res, 200, { ok: true, changes: out.changes, profile });
  } catch (e) {
    return sendJson(res, 500, { error: apiErrorMessage(e, cfg) });
  }
}

// ---------- 启动 ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
    else serveStatic(req, res, url.pathname);
  } catch (e) {
    if (!res.headersSent) sendJson(res, e.status || 500, { error: e.message });
    else res.end();
  }
});

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Dynabook 已启动：${url}`);
  if (MOCK) console.log("⚠ 演示模式（--mock）：不会调用模型，只回放固定内容。要用真实模型请去掉 --mock 重新启动。");
  if (process.argv.includes("--open") && process.platform === "win32") {
    // 用 Edge 的应用模式打开，看起来像独立桌面程序
    exec(`start "" msedge --app=${url} --window-size=1400,1000`, (err) => { if (err) exec(`start "" ${url}`); });
  }
});
