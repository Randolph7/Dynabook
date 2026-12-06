# Dynabook：会思考、会画画的学习笔记本（原型 v0.1）

## 运行
- 双击 `启动Dynabook.bat`，会以 Edge 应用窗口打开 `http://localhost:5178`。
- 首次使用：书架页 →「设置」→ 选择模型服务商，填写对应的 API Key（只保存在本机 `data/config.json`）。
  - 默认用 **MiniMax M4**，走 MiniMax 的 Anthropic 兼容接口 `https://api.minimax.io/anthropic`。国内账号如果需要别的接口地址，可以在设置里改。
  - 也可以切换到 Anthropic Claude（`claude-opus-5-5`）。
  - 环境变量 `MINIMAX_API_KEY` / `ANTHROPIC_API_KEY` 的优先级高于设置里填的 Key。
- 不想花 API 额度、只检查画板：运行 `node server.mjs --mock --open`，会用固定指令演示一遍。

## 用法
- 新建笔记本：写下想学什么、为什么学、想学多深。第一次使用时，再写几句自我介绍，作为学习者档案的起点。
- 笔记本会手写开场，并画出为你定制的学习地图，然后请你动笔。
- 写写画画后停笔约 2.6 秒，它会自动回应。也可以点「问笔记本」或按空格键，让它立即回应。
- 「圈问」：把一块内容圈起来，它会针对被圈的部分回答。
- 灰色虚线是建议墨迹：点「接受建议」变成正式内容，点「忽略」直接清掉。
- 「合上笔记本」：它会回顾这次学习，更新你的学习者档案（书架 →「关于我」可以查看和修改）。

## 结构
- `server.mjs`：本地服务，负责存储（`data/`）、拼装上下文、调用 Claude（流式）。
- `prompts.mjs`：笔记本老师的系统提示词和 JSON Lines 指令协议；反思提示词也在这里。
- `public/app.js`：画板（压感笔迹、橡皮、圈问、撤销）、AI 指令执行器（逐笔书写/作画、建议墨迹）、书架与对话框。

### 每回合 AI 看到什么
- 一张页面截图：叠加坐标网格；新笔迹标红，AI 自己写画的内容标蓝。
- 文字信息：页面元素清单、学习者档案、本笔记本的目的、学习地图、最近交流记录。

### AI 回什么
AI 返回 JSON Lines 指令，一行一个动作：`see / write / path / arrow / circle / suggest / newpage / plan / progress / profile_note`。前端边收边画。
