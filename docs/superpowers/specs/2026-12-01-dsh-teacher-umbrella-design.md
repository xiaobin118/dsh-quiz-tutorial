# dsh-teacher：把刷题场扩展成单包 umbrella —— 设计规格

日期：2026-12-01
状态：待评审
作者：karliar + DSH

## 1. 背景与目标

`dsh-quiz-tutorial`（1.0.3，工作树已含未发布的 Mermaid / 多选 / KaTeX 改动）目前是一个单功能插件的完整实现：Host 侧三个 deck 工具、一个 deck 路由、一个 skill；Client 侧一个「刷题场」面板。它在结构上已经把关注点拆成了 `client/src/*.js` 十来个模块，但**产品层面只有一个功能入口**。

目标是把这条线扩展成一个**教师工作台**：

- 一个 npm 包、一次安装、一个侧栏入口；
- quiz 从“整个产品”降级为“第一个模块”；
- 后续模块（讲义/进度等）通过实现统一契约接入，**不改外壳**；
- 完全离线，不依赖任何 CDN、云服务或本地模型；
- 用户既有数据（`~/.dsh/dsh-quiz/decks`、`localStorage` 中的进度与错题本）在整条演进线上不丢。

### 1.1 非目标

- 不拆成多个 npm 包，不做独立模块的发布/版本管理。
- 不做在线分享、多人协作、云同步。
- 阶段 1–3 不引入任何新的运行时依赖（Mermaid 仍是包内 vendor）。
- 不改变题集 JSON 现有字段的语义；阶段 2 只**新增可选** `courseId`，缺失时行为与 1.1.0 完全一致（`docs/deck-format.md` 在阶段 2 补一节说明，不改旧字段）。

## 2. 现状（2026-12-01 实测）

| 事实 | 影响 |
|---|---|
| 仓库工作树有 20 个文件未提交改动（Mermaid + 多选 + KaTeX），`node --test` 76 项全绿，`client.js` 与源码同步 | 阶段 0 必须先把它作为 1.1.0 基线发布，否则后续无法判断回归 |
| DSH 每个包只服务一个 client bundle（`exports["./client"]`），由 `tools/build_client.mjs` 拼接 `client/src/*.js` 生成 | “单包模块化”在工程上天然成立：shell 与所有模块最终同处一个 `client.js` |
| 侧栏 `sidebar.panellist` 中每个 `id` 寻址 root 作用域 `main` keyed slot 的同名 key | “单入口 vs 多入口”是真实设计选择；本设计选单入口 |
| `ctx.webServer.register({ kind: 'exact' \| 'prefix', path, handler })`，路由是具名注册表，不需要包名前缀 | 模块可以自选 `routePrefix`，quiz 沿用 `/dsh-quiz` 即可零改动 |
| deck 路由依赖 `ctx.connection.requestRejection(req)` 做信任围栏（Host/Origin + 浏览器会话） | 模块拿到的 `ModuleContext` 必须保留这条围栏，不能让模块自行裸注册 HTTP |
| 数据目录 `~/.dsh/dsh-quiz/decks/<id>.json`（4 套网络题集），localStorage key `dsh-quiz:state:v1`、`dsh-quiz:folders:v1` | 磁盘与 localStorage 的命名恰好可以成为模块命名空间的自然映射 |

## 3. 已确认的决策

| # | 决策 | 结论 |
|---|---|---|
| D1 | 侧栏入口形态 | **单入口「教师」+ 内部模块切换**；quiz 的 chrome 上收给 shell |
| D2 | 包与仓库身份 | 先发 `dsh-quiz-tutorial@1.1.0`（当前工作树），`dsh-teacher` 作为独立开发线并行推进，是否公开发布另议 |
| D3 | 兼容红线 | 工具名 `quiz_*` 与 skill `dsh-quiz` **永久保留**；localStorage key `dsh-quiz:*` **永久保留**；旧数据目录 `~/.dsh/dsh-quiz/decks` **永久只读兼容**。路由不做兼容承诺，但 quiz 模块直接声明 `routePrefix: '/dsh-quiz'`，实际零改动 |
| D4 | Course 模型厚度 | **中等**：课程是共享轴 + 外壳首页（课程列表 → 课程详情 → 模块切换），含材料引用与进度统计，不做教学计划/排期 |
| D5 | 阶段 4 第一个新模块 | **讲义模块**，能力参照 NotebookLM 的“源锚定”骨架，按第 8 节的可抄/不可抄表裁剪 |

## 4. 架构

### 4.1 目录

```
dsh-teacher/
  index.js                    # shell Host：读注册表，装配 ModuleContext
  modules/registry.js         # 唯一静态模块清单（新增模块只加一行）
  modules/quiz/
    module.js                 # 契约元数据（纯数据，双端共用）
    host.js                   # routes / tools / skills 注册
    panel.js                  # React 面板（只画内容区）
  shared/render/              # 从 quiz 提取：MathText/KaTeX、Mermaid、表格、Markdown
  client/src/shell/           # 侧栏入口、模块切换器、课程首页、chrome
  client/src/registry.js      # 客户端模块清单（构建期校验与 modules/registry.js 一致）
  tools/build_client.mjs      # 扩展：按模块拼接 + 字节数报告
```

阶段 0b 只做搬迁：新路径下文件的逻辑不得改变，`client.js` 只允许 banner 与装配段变化。

### 4.2 职责分界

**shell（Host）独占：**

- `apply(ctx)`、`DSH_HOME` 解析、`ctx.inject(['webServer','connection'])`、`ctx.inject(['tools'])`、`ctx.inject(['skills'])`；
- 信任围栏：模块的 HTTP handler 由 shell 包一层 `trustRejection`，模块无法绕过；
- 模块加载、冲突检测、`ctx.effect` 生命周期、日志。

**模块只拿 `ModuleContext`：**

```js
{
  meta,                                  // 契约元数据（冻结）
  storage,                               // createStorage(...) 实例
  registerRoute(path, handler),          // 已带围栏与 method 校验
  registerTool(def),                     // 名字必须在 meta.tools 内
  registerSkill(def),                    // 名字必须在 meta.skills 内
  log(level, message)
}
```

**shell（Client）独占：**

- 一个 `sidebar.panellist` id（`teacher`）与一个 `main` slot key；
- chrome：标题、课程面包屑、刷新、返回；
- 课程首页与模块切换器；
- 全局样式注入与 locale 注册的根命名空间。

**模块只导出面板组件**，不注册 slot、不画 topbar、不注入全局样式（样式走模块命名空间下的 CSS 前缀）。

### 4.3 模块契约

```js
// modules/quiz/module.js
export const meta = {
  id: 'quiz',
  labelKey: 'module.quiz',        // shell locale 命名空间下的 key
  icon: 'grid',                   // shell 图标表查表
  order: 10,
  routePrefix: '/dsh-quiz',
  tools: ['quiz_list_decks', 'quiz_save_deck', 'quiz_delete_deck'],
  skills: ['dsh-quiz'],
  storageNamespace: 'dsh-quiz',
  panel: 'quiz',
  requiresCourse: false,          // true = 只在进入课程后出现在切换器
}
```

**不变量（可测试）：**

1. `id`、`routePrefix`、`storageNamespace` 全局唯一；任一重复 → 该模块整体拒绝加载，错误信息列出冲突双方。
2. `tools` 内声明的名字即实际注册名，不允许运行时改名（D3 的兼容红线靠它保证）。
3. 所有注册包在 `ctx.effect`；模块被移除时 disposer 必须全部被调用。
4. 模块之间禁止互相 `import`，只允许依赖 `shared/`；静态检查卡住。
5. `dataDirs` / `readDirs` 解析后必须位于 `DSH_HOME` 内（含 `..` 与符号链接用例），否则拒绝加载。
6. 客户端模块清单与 `modules/registry.js` 的 id 集合不一致时，`npm run check` 失败。

### 4.4 备选方案与否决理由

| 方案 | 说明 | 结论 |
|---|---|---|
| 静态注册表 + 一致性测试 | 新增模块 = 加目录 + registry 一行 | **采用**；结构最少、可静态检查 |
| 构建期扫描目录生成注册表 | 真正零改动 | 模块数 > 5 时再升级；当前多一层代码生成不划算 |
| 运行时自注册 | 模块文件自行 `defineModule()` | 单包内无收益，加载顺序敏感、难测试，否决 |

## 5. 数据模型

### 5.1 课程文件

路径：`<DSH_HOME>/dsh-teacher/courses/<courseId>.json`，人可读、可手改、原子写（temp + rename，沿用现有 deck 的写法）。

```json
{
  "formatVersion": 1,
  "id": "network",
  "title": "计算机网络",
  "description": "HIT 2026 秋 · 精讲 + 真题",
  "subjectAliases": ["计算机网络", "Network"],
  "order": 10,
  "materials": [
    {
      "id": "m1",
      "label": "第 5 章 链路层",
      "path": "/home/.../Network/notes/05.md",
      "kind": "markdown",
      "sha256": "…",
      "updatedAt": "2026-12-01T00:00:00+08:00"
    }
  ],
  "createdAt": "…",
  "updatedAt": "…"
}
```

- `materials[].path` 是引用而非拷贝：离线、零复制、不占额外空间；`sha256` 只用于阶段 4 判断“讲义是否变了”。
- 坏文件、id 与文件名不一致 → 进 `errors` 并继续加载其余课程（沿用 deck 加载的诚实策略）。
- `subjectAliases` 归一化后不得重复，重复即该课程被判无效并报错。
- 课程目录属于 shell，路径固定、不经模块的 `createStorage` 构造；模块的 `dataDirs` 只用于模块自己的数据。

### 5.2 deck → course 绑定：先推导，不写盘

- deck 新增**可选** `courseId` 字段（不改现有必填项，不改 `docs/deck-format.md` 的既有语义）。
- 缺省时用纯函数推导：`subject.trim()` → 与各课程 `subjectAliases`/`title` 的归一化值比对 → 命中即归属；未命中归「未归类」虚拟课程。
- 不变量：推导**幂等、无副作用、绝不改写旧 deck 文件**。阶段 2 结束后旧 decks 目录的 mtime 与内容哈希不变。
- “落盘绑定”是后续可选动作（用户点“整理进课程”或新模块保存时写入），不是迁移步骤。

## 6. 存储与迁移

### 6.1 Storage 契约

```js
createStorage({
  namespace: 'dsh-quiz',          // localStorage 前缀 + 唯一性校验
  dataDirs: [<主目录>],            // 写这里
  readDirs: [<主目录>, <旧目录>],  // 读主 + 旧；同 id 冲突以主目录为准并报 conflict
  fs: { readFile, writeFile, rename, mkdir, readdir, unlink },  // 测试注入
})
```

- `dataDirs` / `readDirs` 由模块的 `host.js` 在加载时声明并传给 `createStorage`；shell 负责校验（存在性、位于 `DSH_HOME` 内、唯一冲突），模块不自行拼接 `DSH_HOME`。
- 阶段 1–2：quiz 的 `dataDirs = readDirs = ~/.dsh/dsh-quiz/decks`，行为零变化。
- 阶段 3：`dataDirs = ~/.dsh/dsh-teacher/quiz/decks`，`readDirs = [新目录, 旧目录]`。
- 迁移 = **copy，不 move、不删除旧文件**；迁移完成后不再写旧目录。
- 回滚 = 删新目录；旧插件与 1.1.0 继续读旧目录，用户数据不存在单点破坏。

### 6.2 localStorage

| key | 归属 | 阶段 2 后 |
|---|---|---|
| `dsh-quiz:state:v1`（进度、错题本、当前题） | quiz | 原样使用，永不改 |
| `dsh-quiz:folders:v1`（折叠状态） | quiz | 原样使用 |
| `dsh-teacher:activeCourse` | shell | 新增 |

## 7. 阶段与验收

阶段 0a / 1 / 2 / 3 / 5 各自可发布、可回滚、可用命令验证；0b 是 0a 与阶段 1 之间的纯搬迁准备，不单独发布。

### 阶段 0a｜发布 1.1.0（先做）

1. 提交当前工作树（Mermaid + 多选 + KaTeX，76 测试）。
2. `package.json` 版本 1.1.0；更新 README 的版本日志段与 `skill.md` 中与 Mermaid/多选相关的说明。
3. `npm run verify`（含 `node --check`、`build_client --check`、`vendor_mermaid --check`、全部测试）。
4. 发布 `dsh-quiz-tutorial@1.1.0`；profile 钉到 1.1.0；重启 `dsh web` 后在页面上复验题集列表、练题、错题本、Mermaid、表格。

验收：registry 上的 1.1.0 与本地 tarball 一致；页面五个功能点可用。回滚：profile 钉回 1.0.3。

### 阶段 0b｜目录骨架（纯搬迁）

开分支 `feat/dsh-teacher`，把 `index.js` 拆到 `modules/quiz/host.js`、把渲染层提到 `shared/render/`、把 chrome 提到 `client/src/shell/`，新增 `modules/registry.js` 与客户端注册表。

验收：`npm run verify` 全绿；`client.js` 的 diff 仅限 banner 与装配段；功能与 1.1.0 等价。**禁止**在本阶段顺手改逻辑。

### 阶段 1｜shell + quiz 模块

单入口「教师」面板、模块切换器、chrome 上收；契约与 `ModuleContext`、冲突检测、声明式注册、Storage 工厂落地。

验收：
- 契约测试：重复 id / route / tool / namespace 被拒绝且错误列出冲突项；disposer 全部调用；模块间禁止 import 的静态检查通过。
- `quiz_*` 工具输出与 1.1.0 **逐字段等价**（同一 deck 目录、同一输入）。
- 路由、skill、localStorage key、数据目录全部未变。
- 手动走查：入口 → 课程/题集 → 练题 → 错题本 全流程可用。

退出标准：从 1.1.0 升级到 0.x umbrella，用户行为无差异。

### 阶段 2｜Course 模型

课程读写、推导纯函数、课程首页、未归类虚拟课程；折叠改按 course 分组（文案仍显示 subject）。

验收：推导幂等且无写盘（对旧 decks 目录做 mtime + 哈希断言）；无课程文件时页面与 1.1.0 等价。

### 阶段 3｜数据目录迁移

双读、copy 迁移、迁移状态可见（页面一行状态 + 可选工具）；旧目录只读。

验收：
- 迁移前后 `quiz_list_decks` 返回的 `decks` 数组逐字段相等。
- 旧目录设为只读时写入新目录成功，旧目录零修改。
- 同 id 冲突以新目录为准并报 conflict。
- 回滚演练：删新目录后 1.1.0 仍能读旧目录。

### 阶段 4｜讲义模块

见第 8 节。验收：新增模块只改 `modules/` 与 `registry.js` 一行，shell 零 diff；同一课程下讲义与题集同时可见。

### 阶段 5｜下线旧 bundle

profile bundles 由 `dsh-quiz-tutorial` 切到 `dsh-teacher`；旧包 `npm deprecate` 指向新包；README 写迁移说明；验证 localStorage 进度与题集都在。

前提：1.1.0 已稳定发布，且 dsh-teacher 通过功能等价验证。回滚：切回 bundle 名重装旧包；旧目录从未删除，数据不受影响。

## 8. 阶段 4：NotebookLM 的合理子集

NotebookLM 的骨架是「源集合（notebook）→ 回答带行内引用 → 由同一源集合生成学习产物」（参考 [DigitalOcean 综述](https://www.digitalocean.com/resources/articles/what-is-notebooklm)、[NotebookLM 中文站](https://notebooklm.hk/zh-cn/)、[UF 图书馆指南](https://businesslibrary.uflib.ufl.edu/gemini-notebook)）。映射到本地离线插件：

| NotebookLM 能力 | 这里 | 理由 |
|---|---|---|
| 源集合（notebook） | 采纳：课程 `materials[]` 引用本地文件 | Course 模型本身就是源集合 |
| 行内引用、可回溯原文 | 采纳：`path#Lx–Ly` 锚点，点击复制/跳转 | 离线可实现，是“有据可查”的核心 |
| Study Guide / 摘要卡片 | 采纳：agent 写 Markdown，复用共享渲染层 | 无新依赖 |
| Flashcards / Quiz | 采纳：直接写成现成的 quiz deck | 最大复用：同课程下讲义与题集同屏 |
| Mind Map | 采纳：Mermaid `mindmap`（vendor 已在包内） | 离线、已有运行时 |
| Audio / Video Overview、Infographic、幻灯片、云端分享 | 不采纳 | 需要 TTS、图像生成或云服务 |
| 语义 RAG / embedding 检索 / PDF 解析 | 不采纳（至少阶段 4 不做） | 需本地模型或新增依赖，违背离线轻量 |

**诚实边界（必须写进 UI 与工具文案）：**

- 插件只能校验引用路径与行号**存在**，不能校验引用内容**支持该结论**。
- 界面与工具输出禁止出现“已 grounded / 已核实 / 已验证”这类断言。
- 引用校验失败必须明确报成“引用不存在”，不得静默通过。

## 9. 横切风险

| 风险 | 缓解 |
|---|---|
| chrome 上收造成视觉回归 | 固定四张截图对比：题集列表、练题、错题本、窄屏（<768px） |
| `client.js` 单文件体积膨胀 | 构建期按模块报告字节数；Mermaid 保持懒加载 |
| 课程别名重复导致归属歧义 | 加载期拒绝该课程并报错，不做“猜一个” |
| 阶段 0b 搬迁混入逻辑改动 | 强制 review 规则：允许的 diff 只有 import 路径与装配代码 |
| 迁移期间新旧版本并存 | 只写新、双读；旧目录永久只读；回滚只删新目录 |

## 10. 开放问题（不阻塞本 spec）

1. `dsh-teacher` 是否公开发布到 npm，还是长期只在本地 profile 使用？
2. 阶段 4 之后，进度看板是独立模块还是并入课程首页？
3. 课程文件是否需要“导入/导出”，以便在机器之间搬运？
