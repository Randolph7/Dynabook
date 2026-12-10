// 界面文字（中 / 英）。HTML 里用 data-i18n / data-i18n-ph / data-i18n-title 标记，脚本里用 t(key, ...args)。
export const STR = {
  zh: {
    docTitle: "Dynabook · 会思考的笔记本",
    subtitle: "会思考、会画画的学习笔记本",
    aboutMe: "关于我", settings: "设置", langToggle: "English",
    mockWarn: "当前是演示模式（用 --mock 启动）：不会调用模型，只回放固定内容，填写的 Key 不生效。要用真实模型，请关掉这个服务，双击「启动Dynabook.bat」重新启动。",
    keyWarn: "还没有配置模型的 API Key，笔记本暂时不会回应。", goSettings: "去设置",
    newNotebook: "新建笔记本",
    shelf: "‹ 书架", shelfTitle: "回到书架",
    pen: "✒ 笔", penTitle: "笔 (P)", eraser: "⌫ 橡皮", eraserTitle: "橡皮 (E)", lasso: "◌ 圈问", lassoTitle: "圈起来提问 (L)",
    undoTitle: "撤销 (Ctrl+Z)", redoTitle: "重做 (Ctrl+Y)",
    ask: "✎ 问笔记本", askTitle: "让笔记本现在回应 (空格)", autoReply: "自动回应", autoReplyTitle: "停笔一会儿后自动回应",
    accept: "✓ 接受建议", dismiss: "✗ 忽略", addPage: "＋页", addPageTitle: "新的一页",
    closeNb: "合上笔记本", closeNbTitle: "结束本次学习，更新我的档案",
    planHead: "学习地图", planEmpty: "开场后生成", seeHead: "笔记本看到的",
    nbPurpose: "这本笔记想学什么？", nbPurposePh: "比如：万有引力 / 什么是注意力机制",
    nbWhy: "为什么想学？（可选）", nbWhyPh: "好奇 / 要考试 / 工作需要读论文…",
    nbDepth: "想学到多深？", depth1: "建立直觉，知道是怎么回事", depth2: "系统理解，能讲给别人听", depth3: "能做题、应付考试", depth4: "专业深入，能推导和应用",
    nbProfile: "先介绍一下你自己（会记进你的档案，以后的笔记本都会参考）", nbProfilePh: "比如：高一学生，物理一般，喜欢看图理解，讨厌死记公式，爱踢足球",
    cancel: "取消", openFirst: "翻开第一页",
    profileTitle: "关于我 · 学习者档案", profileDesc: "笔记本会参考这份档案来调整讲法。每次「合上笔记本」，它会根据这次学习自动更新。你可以随时修改。",
    history: "更新历史", close: "关闭", save: "保存", none: "暂无",
    language: "界面和笔记语言 / Language", provider: "模型服务商",
    keySuffix: "（只保存在本机 data/config.json）", keyPh: "留空则不修改", model: "模型（留空用默认）",
    mmRegion: "MiniMax 平台（Key 在哪个平台申请的就选哪个，两边不互通）", mmIntl: "国际版 platform.minimax.io", mmCn: "国内版 platform.minimaxi.com", mmCustom: "自定义接口地址",
    eink: "墨水屏模式（只对这台设备生效）：笔迹加粗加黑，动画降帧，适合汉王等电纸本", speed: "回应速度", speedFast: "实时：边讲边画，1-3 秒开始动笔（MiniMax 用 M3）", speedDeep: "深思：画得更准更细，约 25-40 秒才动笔（MiniMax 用 M4）",
    effort: "思考深度（越低回应越快）", effLow: "low：最快", effHigh: "high：最慢、最仔细",
    keyLabel: (p) => `${p} API Key`, keyOk: (p) => `✓ 已配置 ${p} 的 API Key`, keyMissing: (p) => `尚未配置 ${p} 的 API Key`,
    stReady: "就绪", stNoKey: "还没有配置 API Key", stMock: "演示模式：不会调用模型", mockTag: "演示模式",
    stOpening: "笔记本正在翻开第一页…", stLooking: "笔记本在看…", stWriting: "笔记本在写…", stDrawing: "笔记本在画画…", sketching: "正在构图…", drawSlow: "插画师太久没动笔，先跳过这幅图", drawFailed: (e) => `插图没画出来：${e}`, stYourTurn: "轮到你了",
    stNoServer: (s) => "服务未响应：" + s, stReflecting: "正在根据这次学习更新你的档案…",
    busyWait: "笔记本还在写，稍等一下", profileUpdated: "档案已更新：", profileFailed: "档案更新失败：", profileSaved: "档案已保存", settingsSaved: "设置已保存",
    confirmDelete: (title) => `删除笔记本「${title}」？此操作无法恢复。`, del: "删除",
    meta: (pages, done, total, date) => `${pages} 页 · ${total ? `进度 ${done}/${total}` : "未开始"} · ${date}`,
    planDefault: "学习地图", profilePrefix: "## 基本背景（自述）\n",
  },
  en: {
    docTitle: "Dynabook · the notebook that thinks",
    subtitle: "A notebook that thinks, draws, and learns with you",
    aboutMe: "About me", settings: "Settings", langToggle: "中文",
    mockWarn: "Demo mode (started with --mock): no model is called, a fixed script is replayed and your key is ignored. To use a real model, stop this server and start again with 启动Dynabook.bat.",
    keyWarn: "No model API key yet, so the notebook can't reply.", goSettings: "Open settings",
    newNotebook: "New notebook",
    shelf: "‹ Shelf", shelfTitle: "Back to the shelf",
    pen: "✒ Pen", penTitle: "Pen (P)", eraser: "⌫ Eraser", eraserTitle: "Eraser (E)", lasso: "◌ Circle & ask", lassoTitle: "Circle something to ask about it (L)",
    undoTitle: "Undo (Ctrl+Z)", redoTitle: "Redo (Ctrl+Y)",
    ask: "✎ Ask", askTitle: "Ask the notebook to reply now (Space)", autoReply: "Auto-reply", autoReplyTitle: "Reply automatically when you pause",
    accept: "✓ Keep suggestion", dismiss: "✗ Dismiss", addPage: "＋Page", addPageTitle: "New page",
    closeNb: "Close notebook", closeNbTitle: "Finish this session and update my profile",
    planHead: "Learning path", planEmpty: "Appears once you start", seeHead: "What the notebook noticed",
    nbPurpose: "What do you want to learn?", nbPurposePh: "e.g. Gravity / What is attention in transformers",
    nbWhy: "Why? (optional)", nbWhyPh: "Curious / exam / need it for work…",
    nbDepth: "How deep?", depth1: "Just the intuition", depth2: "Solid understanding I could explain", depth3: "Enough to solve problems and pass exams", depth4: "Expert depth: derive and apply it",
    nbProfile: "Tell me a bit about yourself (saved to your profile and used by every notebook)", nbProfilePh: "e.g. 10th grader, so-so at physics, likes pictures, hates memorizing formulas, plays soccer",
    cancel: "Cancel", openFirst: "Open page one",
    profileTitle: "About me · learner profile", profileDesc: "The notebook adapts its teaching to this profile. Each time you close a notebook it updates the profile from that session. You can edit it any time.",
    history: "Update history", close: "Close", save: "Save", none: "None yet",
    language: "Language / 界面和笔记语言", provider: "Model provider",
    keySuffix: " (stored only on this computer, in data/config.json)", keyPh: "Leave blank to keep the current key", model: "Model (blank = default)",
    mmRegion: "MiniMax platform (pick the one your key came from; keys don't work across them)", mmIntl: "International platform.minimax.io", mmCn: "China platform.minimaxi.com", mmCustom: "Custom endpoint",
    eink: "E-ink mode (this device only): bolder learner ink, fewer animation frames, for e-paper tablets", speed: "Response speed", speedFast: "Live: starts drawing in 1-3 s (MiniMax uses M3)", speedDeep: "Deep: more precise drawings, ~25-40 s before drawing (MiniMax uses M4)",
    effort: "Thinking effort (lower = faster replies)", effLow: "low: fastest", effHigh: "high: slowest, most careful",
    keyLabel: (p) => `${p} API key`, keyOk: (p) => `✓ ${p} API key is set`, keyMissing: (p) => `No ${p} API key yet`,
    stReady: "Ready", stNoKey: "No API key set", stMock: "Demo mode: no model is called", mockTag: "DEMO",
    stOpening: "Opening the first page…", stLooking: "The notebook is looking…", stWriting: "The notebook is writing…", stDrawing: "The notebook is drawing…", sketching: "sketching…", drawSlow: "the illustrator took too long, skipped", drawFailed: (e) => `The illustration failed: ${e}`, stYourTurn: "Your turn",
    stNoServer: (s) => "Server not responding: " + s, stReflecting: "Updating your profile from this session…",
    busyWait: "Still writing, one moment", profileUpdated: "Profile updated:", profileFailed: "Couldn't update profile: ", profileSaved: "Profile saved", settingsSaved: "Settings saved",
    confirmDelete: (title) => `Delete the notebook "${title}"? This can't be undone.`, del: "Delete",
    meta: (pages, done, total, date) => `${pages} ${pages === 1 ? "page" : "pages"} · ${total ? `${done}/${total} done` : "not started"} · ${date}`,
    planDefault: "Learning path", profilePrefix: "## Background (in my own words)\n",
  },
};

let lang = "zh";
export const getLang = () => lang;
export function setLang(l) { lang = l === "en" ? "en" : "zh"; document.documentElement.lang = lang === "en" ? "en" : "zh-CN"; }
export function t(key, ...args) {
  const v = STR[lang][key] ?? STR.zh[key] ?? key;
  return typeof v === "function" ? v(...args) : v;
}
export function applyI18n(root = document) {
  document.title = t("docTitle");
  root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  root.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  root.querySelectorAll("[data-i18n-title]").forEach((el) => (el.title = t(el.dataset.i18nTitle)));
}
