# dsh-teacher：把刷题场扩展成单包 umbrella —— 设计规格

日期：2026-12-01
状态：评审后修订（v2），待确认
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
- **不搬迁 quiz 的数据目录**（见 D6 与第 6 节）。

## 2. 现状（2026-12-01 实测）

| 事实 | 影响 |
|---|---|
| 仓库工作树有 20 个文件未提交改动（Mermaid + 多选 + KaTeX），`node --test` 76 项全绿，`client.js` 与源码同步 | 阶段 0 必须先把它作为 1.1.0 基线发布，否则后续无法判断回归 |
| DSH 每个包只服务一个 client bundle（`exports["./client"]`），由 `tools/build_client.mjs` 拼接 `client/src/*.js` 生成 | “单包模块化”在工程上天然成立：shell 与所有模块最终同处一个 `client.js` |
| 侧栏 `sidebar.panellist` 中每个 `id` 寻址 root 作用域 `main` keyed slot 的同名 key | “单入口 vs 多入口”是真实设计选择；本设计选单入口 |
| `ctx.webServer.register({ kind: 'exact' \| 'prefix', path, handler })` 对重复 `(kind, path)` **直接抛错**；`ctx.tools.register` 对重名工具抛错 | 新旧两包不能在同一 profile 同时启用；模块冲突必须 fail-fast |
| deck 路由依赖 `ctx.connection.requestRejection(req)` 做信任围栏（Host/Origin + 浏览器会话） | 模块拿到的 `ModuleContext` 必须保留这条围栏，不能让模块自行裸注册 HTTP |
| 数据目录 `~/.dsh/dsh-quiz/decks/<id>.json`（4 套网络题集），localStorage key `dsh-quiz:state:v1`、`dsh-quiz:folders:v1` | 磁盘与 localStorage 的命名恰好可以成为模块命名空间的自然映射 |
| `deleteUserDeck` 只删除 `userDir` 下一个文件 | 双读会让被删题集从旧目录复活；回滚删新目录会丢迁移后新建的题集 |

## 3. 已确认的决策

| # | 决策 | 结论 |
|---|---|---|
| D1 | 侧栏入口形态 | **单入口「教师」+ 内部模块切换**；quiz 的 chrome 上收给 shell |
| D2 | 包与仓库身份 | 先发 `dsh-quiz-tutorial@1.1.0`（当前工作树），`dsh-teacher` 作为独立开发线并行推进，是否公开发布另议 |
| D3 | 兼容红线 | 工具名 `quiz_*` 与 skill `dsh-quiz` **永久保留**；localStorage key `dsh-quiz:*` **永久保留**；`~/.dsh/dsh-quiz/decks` **继续作为 quiz 的主读写目录**（不再是“只读兼容”）。路由不做兼容承诺，但 quiz 模块直接声明 `routePrefix: '/dsh-quiz'`，实际零改动 |
| D4 | Course 模型厚度 | **中等**：课程是共享轴 + 外壳首页（课程列表 → 课程详情 → 模块切换），含材料引用与进度统计，不做教学计划/排期 |
| D5 | 阶段 4 第一个新模块 | **讲义模块**，能力参照 NotebookLM 的“源锚定”骨架，按第 8 节的可抄/不可抄表裁剪 |
| D6 | 数据目录迁移（评审后修订） | **取消物理迁移**。理由见 6.1；阶段 3 改为“固化目录所有权 + 可选导出/导入”，不引入 tombstone、迁移日志或重试状态机 |
| D7 | 材料读取授权（评审后新增） | 客户端永远不传路径，只传 `courseId + materialId`；Host 用 `realpath` 校验目标位于该课程已批准的 `materialRoots` 内再读行；摘要漂移必须显式暴露 |
| D8 | 契约闭合（评审后新增） | 存储声明进入静态 `meta`；固定“读取描述 → 校验 → 创建 storage → 激活模块”顺序；面板 props 最小化；Host/Client 只有**一份手写注册表**，客户端注册表由构建生成 |
| D9 | 课程归属索引（评审后新增） | `title` 与 `subjectAliases` 进入同一个归一化索引；跨课程冲突 → 归属“未归类”并列出双方；结果与文件读取顺序无关 |

## 4. 架构

### 4.1 目录

```
dsh-teacher/
  index.js                    # shell Host：读注册表，装配 ModuleContext
  modules/registry.js         # 唯一手写注册表（新增模块只加一行）
  modules/quiz/
    module.js                 # 契约元数据 + clientFiles 顺序表（纯数据，双端共用）
    host.js                   # routes / tools / skills 注册
    client/                   # base/state/components/notebook/page/panel.js
      panel.js                # 模块出口（Panel / locales / injectStyles）
  shared/host/                # storage、http 围栏、registry 校验、course-store、export-import
  shared/model/               # 纯函数：attribution（Host 与 Client 共用）
  shared/render/              # base、math、mermaid、components（MathText/MatrixView）
  client/shell/               # base、locale、styles、courses、app、face
  tools/build_client.mjs      # 读 modules/registry.js，直接生成进 client.js
```

- 客户端注册表**不单独落文件**：`build_client.mjs` 导入 `modules/registry.js`，按 `shared/render → shared/model → client/shell → 各模块 IIFE` 的顺序拼进 `client.js`；`--check` 在生成结果与磁盘不一致时失败。新增模块 = 新增目录 + 注册表一行。
- 阶段 0b 只做搬迁：新路径下文件的逻辑不得改变，`client.js` 只允许 banner 与装配段变化。

### 4.2 职责分界

**shell（Host）独占：**

- `apply(ctx)`、`DSH_HOME` 解析、`ctx.inject(['webServer','connection'])`、`ctx.inject(['tools'])`、`ctx.inject(['skills'])`；
- 信任围栏：模块的 HTTP handler 由 shell 包一层 `trustRejection`，模块无法绕过；
- 模块加载、校验、冲突检测、`ctx.effect` 生命周期、日志。

**模块只拿 `ModuleContext`：**

```js
{
  meta,                                            // 冻结后的契约元数据
  storage,                                         // 已由 shell 创建并校验
  registerRoute(path, handler, { public = false }),// 默认带信任围栏；public 仅用于无用户数据的静态资产
  registerTool(def),                               // 名字必须在 meta.tools 内
  registerSkill(def),                              // 名字必须在 meta.skills 内
  log(level, message)
}
```

`apply(ctx, options)` 的测试接缝：`options.moduleDataDirs = { quiz: '/abs/tmp/dir' }` 覆盖某模块的 `meta.storage.dir`，生产环境不传。

**shell（Client）独占：**

- 一个 `sidebar.panellist` id（`teacher`）与一个 `main` slot key；
- chrome：产品标题、课程面包屑、模块切换器、返回；与模块自身数据相关的刷新/导出/导入留在模块内容区；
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
  storage: { namespace: 'dsh-quiz', dir: 'dsh-quiz/decks' }, // dir 相对 DSH_HOME
  localeNamespace: 'dsh-quiz',    // 模块自己的词典命名空间，shell 负责注册
  requiresCourse: false,          // true = 只在进入课程后出现在切换器
}
```

**客户端入口固定为 `modules/<id>/panel.js`，必须导出：**

```js
export function Panel({ course, t }) { … }   // 必填，内容区组件
export const locales = { zh, en }            // 可选，shell 以 meta.localeNamespace 注册
export function injectStyles() { … }         // 可选，shell 在激活时调用一次
```

`module.js` 另外导出 `clientFiles`（`modules/<id>/client/` 下的文件名顺序表，`panel.js` 必须最后），构建器按它拼接并包进独立 IIFE，因此不同模块可以同名导出、互不污染。

**激活顺序（固定，不可颠倒）：**

1. 收集 `modules/registry.js` 的静态描述（纯数据，不执行模块代码）；
2. 逐模块校验：`id` / `routePrefix` / `storage.namespace` 全局唯一；`tools`/`skills` 名字全局唯一；`storage.dir` 是相对路径、无 `..`、解析后位于 `DSH_HOME` 内；`icon`/`labelKey` 在 shell 表中存在；
3. 校验通过的模块才 `createStorage` 并 `activate(moduleContext)`；校验失败只拒绝该模块并在日志列出原因，不拖垮其它模块；
4. 任何重复冲突的双方都写进错误信息，先注册者保留、后注册者被拒。

**面板最小 props：**

```js
Panel({ course, t })
// course: 当前课程对象，或 null（课程首页/未归类视图）
// t:      绑定到模块命名空间的翻译函数
// shell 负责 back / 刷新 / 面包屑，并以 key={course?.id ?? 'all'} 在切课程时重挂载
```

**不变量（可测试）：**

1. `id`、`routePrefix`、`storage.namespace` 全局唯一；任一重复 → 后者拒绝加载，错误列出冲突双方。
2. `tools` 内声明的名字即实际注册名，不允许运行时改名（D3 的兼容红线靠它保证）。
3. 所有注册包在 `ctx.effect`；模块被移除时 disposer 必须全部被调用。
4. 模块之间禁止互相 `import`，只允许依赖 `shared/`；静态检查卡住。
5. `storage.dir` 解析后必须位于 `DSH_HOME` 内（含 `..` 与符号链接用例），否则拒绝加载。
6. 客户端注册表由构建从 `modules/registry.js` 生成；`--check` 失败即视为过期。
7. 模块不得自行读取 `DSH_HOME` 或拼接绝对路径。

### 4.4 备选方案与否决理由

| 方案 | 说明 | 结论 |
|---|---|---|
| 静态注册表 + 构建生成客户端表 | 新增模块 = 加目录 + 注册表一行 | **采用**；结构最少、可静态检查、单一事实来源 |
| 构建期扫描目录自动注册 | 真正零改动 | 模块数 > 5 时再升级；当前多一层目录扫描不划算 |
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
  "materialRoots": ["/home/karliar/store/Network"],
  "materials": [
    {
      "id": "m1",
      "label": "第 5 章 链路层",
      "path": "/home/karliar/store/Network/notes/05.md",
      "kind": "markdown",
      "sha256": "…",
      "updatedAt": "2026-12-01T00:00:00+08:00"
    }
  ],
  "createdAt": "…",
  "updatedAt": "…"
}
```

- `materials[].path` 是引用而非拷贝：离线、零复制、不占额外空间；`sha256` 只用于判断“讲义是否变了”。
- 坏文件、id 与文件名不一致 → 进 `errors` 并继续加载其余课程（沿用 deck 加载的诚实策略）。
- 课程目录属于 shell，路径固定、不经模块的 `createStorage` 构造。

### 5.2 材料读取授权边界（D7）

课程文件引入的是**任意本地绝对路径**，而 HTTP 信任围栏只能回答“请求来自受信任的浏览器”，不能回答“这份文件属于这门课”。因此：

- 课程必须声明 `materialRoots`（用户添加材料时逐条确认的目录白名单），`materials[].path` 的 `realpath` 必须落在某个 root 的 `realpath` 之内；不满足则**该材料无效并报错**，课程仍可加载。
- 客户端请求引用内容时只允许传 `courseId + materialId + 行区间`，**永远不传路径**；路径由 Host 从课程文件解析。
- 解析后再次 `realpath` 校验（防符号链接逃逸），然后才读取指定行。
- 响应必须带当前内容的 `sha256`；与 `materials[].sha256` 不一致时返回 `stale: true` 并照常给出当前行，界面提示“引用已过期，原文已变”，不得静默沿用旧摘要。
- 行号越界、文件消失、材料不属于该课程 → 明确报错，不返回空内容充数。
- 该路由属于讲义模块（`/dsh-teacher/notes` 前缀），同样经过 shell 围栏；阶段 4 才实现，但 Course 模型在本阶段就把 `materialRoots` 落进格式。

### 5.3 deck → course 绑定：先推导，不写盘

- deck 新增**可选** `courseId` 字段（不改现有必填项）。
- 缺省时用纯函数推导：`subject.trim()` 归一化后查全局索引；未命中归「未归类」虚拟课程。
- **全局索引**由所有课程的 `title` 与 `subjectAliases` 共同构建（D9）：同一归一化键出现在两门课程 → 该键标记为 ambiguous，命中它的题集留在「未归类」，并在诊断里列出双方课程 id。
- 显式 `courseId` 指向不存在/已删除的课程 → 题集显示在「未归类」并给出警告；**不清空该字段**（不销毁用户数据）。
- 不变量：推导**幂等、无副作用、绝不改写旧 deck 文件**；输出的归属与诊断必须与课程文件读取顺序无关（诊断按课程 id 排序）。

## 6. 存储

### 6.1 目录所有权（D6）

每个模块拥有自己的数据目录，quiz 继续使用 `~/.dsh/dsh-quiz/decks`。**不做物理迁移**，原因：

- 双读会让已删除的题集从旧目录复活（`deleteUserDeck` 只删一个目录）；
- 迁移后“删新目录”回滚会销毁迁移后新建题集的唯一副本；
- 要做对，必须引入持久删除标记、迁移中断重试状态机、回滚前导出，复杂度与收益不成比例。

`dsh-teacher` 的命名不要求用户数据搬到它名下；`~/.dsh/dsh-teacher/` 只存 shell 自己的课程文件。

### 6.2 Storage 契约

```js
createStorage({
  namespace: 'dsh-quiz',   // localStorage 前缀 + 唯一性校验
  dir: '/abs/path/from/DSH_HOME/dsh-quiz/decks',  // shell 解析 meta.storage.dir 后传入
  fs: { readFile, writeFile, rename, mkdir, readdir, unlink },  // 测试注入
})
```

- 单目录、单读源，没有 `readDirs`/`legacyDirs`，因此不存在“删除复活”的路径。
- 阶段 1–2 的行为与 1.1.0 完全一致：同一个目录、同一套原子写、同一套大小与校验边界。
- 可选导出/导入（阶段 3）：Host 提供题集的导出/导入；**进度与折叠状态在浏览器 localStorage 里，由客户端在导出时合并、导入成功后写回**，Host 不读 localStorage。导入走正常校验与大小上限；用于换机与备份，不改变在线目录。

### 6.3 localStorage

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
4. 发布 `dsh-quiz-tutorial@1.1.0`；profile 钉到 1.1.0；重启 `dsh web` 后复验题集列表、练题、错题本、Mermaid、表格。

验收：registry 上的 1.1.0 与本地 tarball 一致；页面五个功能点可用。回滚：profile 钉回 1.0.3。

### 阶段 0b｜目录骨架（纯搬迁）

开分支 `feat/dsh-teacher`，拆出 `modules/quiz/*`、`shared/render/*`、`client/src/shell/*`，引入 `modules/registry.js` 与构建生成的客户端注册表。

验收：`npm run verify` 全绿；`client.js` 的 diff 仅限 banner 与装配段；功能与 1.1.0 等价。**禁止**在本阶段顺手改逻辑。

### 阶段 1｜shell + quiz 模块

单入口「教师」面板、模块切换器、chrome 上收；契约（静态 `meta`、激活顺序、冲突检测、`ModuleContext`、Storage 工厂）落地。

验收：
- 契约测试：重复 id / routePrefix / namespace / tool / skill 被拒绝且错误列出冲突双方；disposer 全部调用；模块间禁止 import 的静态检查通过；`storage.dir` 的 `..` 与符号链接用例被拒绝。
- **一次性 smoke 模块**：只显示当前课程名称，通过“注册表加一行 + 新增目录”接入，证明 shell 零 diff；验收通过后删除。
- `quiz_*` 工具输出与 1.1.0 **逐字段等价**（同一 deck 目录、同一输入）。
- 路由、skill、localStorage key、数据目录全部未变。
- **独立 profile 演练**（D2/D5 的前提）：在隔离的 `DSH_HOME` 副本与独立 profile 中依次执行“启用旧包 → 替换为新包 → 重启 → 检查工具、路由、既有进度”，并记录两包同时启用时确实硬失败（重复路由/工具抛错），文档写明必须二选一。
- 手动走查：入口 → 课程/题集 → 练题 → 错题本 全流程可用。

退出标准：从 1.1.0 升级到 0.x umbrella，用户行为无差异。

### 阶段 2｜Course 模型

课程读写、全局归属索引、课程首页、未归类虚拟课程；折叠改按 course 分组（文案仍显示 subject）。

验收：
- 推导幂等且无写盘（对 decks 目录做 mtime + 哈希断言）。
- 颠倒两个课程文件的读取顺序，归属与诊断完全一致。
- `title` 与另一课程 `subjectAliases` 撞键时，题集进「未归类」并列出双方。
- 悬空 `courseId` 的题集可见、有警告、字段未被清空。
- 无课程文件时页面与 1.1.0 等价。

### 阶段 3｜目录所有权 + 导出/导入

固化“模块拥有自己目录”的规则（quiz 不迁移）；新增可选导出/导入，用于换机与备份。

验收：
- `~/.dsh/dsh-teacher/` 下不出现 quiz 题集文件。
- 导出 → 删除 → 导入往返后，题集与进度字段一致。
- 导入遵循与保存相同的校验、大小上限与原子写；坏包不产生半份数据。
- 旧版 1.1.0 与新包可交替使用同一目录（不保证两版同时运行）；原子写保证不出现半截文件。

### 阶段 4｜讲义模块

见第 8 节。实现 5.2 的授权边界。

验收：新增模块只改 `modules/` 目录与 `registry.js` 一行，shell 零 diff；同一课程下讲义与题集同时可见；合法外部讲义可读；指向 root 之外的符号链接被拒；源文件改动后行号仍存在但摘要变化时返回 `stale: true`；越界行号与消失文件明确报错。

### 阶段 5｜切换 bundle

前提：1.1.0 已稳定发布，且 dsh-teacher 通过功能等价验证。

- profile bundles 由 `dsh-quiz-tutorial` 切到 `dsh-teacher`（二选一，不能并存）；README 写迁移说明；验证 localStorage 进度与题集都在。
- `npm deprecate` 只在 dsh-teacher 已公开发布、用户能实际安装时执行；不公开则本阶段只做 profile 切换与文档。
- 回滚：切回 bundle 名重装旧包；数据目录从未被改动，因此无需数据回滚。

## 8. 阶段 4：NotebookLM 的合理子集

NotebookLM 的骨架是「源集合（notebook）→ 回答带行内引用 → 由同一源集合生成学习产物」（参考 [DigitalOcean 综述](https://www.digitalocean.com/resources/articles/what-is-notebooklm)、[NotebookLM 中文站](https://notebooklm.hk/zh-cn/)、[UF 图书馆指南](https://businesslibrary.uflib.edu/gemini-notebook)）。映射到本地离线插件：

| NotebookLM 能力 | 这里 | 理由 |
|---|---|---|
| 源集合（notebook） | 采纳：课程 `materials[]` 引用本地文件 | Course 模型本身就是源集合 |
| 行内引用、可回溯原文 | 采纳：`courseId + materialId + 行区间` → Host 授权后返回行 | 离线可实现，且授权在 Host（见 5.2） |
| Study Guide / 摘要卡片 | 采纳：agent 写 Markdown，复用共享渲染层 | 无新依赖 |
| Flashcards / Quiz | 采纳：直接写成现成的 quiz deck | 最大复用：同课程下讲义与题集同屏 |
| Mind Map | 采纳：Mermaid `mindmap`（vendor 已在包内） | 离线、已有运行时 |
| Audio / Video Overview、Infographic、幻灯片、云端分享 | 不采纳 | 需要 TTS、图像生成或云服务 |
| 语义 RAG / embedding 检索 / PDF 解析 | 不采纳（至少阶段 4 不做） | 需本地模型或新增依赖，违背离线轻量 |

**诚实边界（必须写进 UI 与工具文案）：**

- 插件只能校验引用路径与行号**存在**、文件**未变**，不能校验引用内容**支持该结论**。
- 界面与工具输出禁止出现“已 grounded / 已核实 / 已验证”这类断言。
- 引用校验失败必须明确报成“引用不存在 / 已过期”，不得静默通过。

## 9. 横切风险

| 风险 | 缓解 |
|---|---|
| chrome 上收造成视觉回归 | 固定四张截图对比：题集列表、练题、错题本、窄屏（<768px） |
| `client.js` 单文件体积膨胀 | 构建期按模块报告字节数；Mermaid 保持懒加载 |
| 课程别名/标题撞键导致归属歧义 | 全局索引标记 ambiguous，归属“未归类”并报双方，不猜 |
| 阶段 0b 搬迁混入逻辑改动 | 强制 review 规则：允许的 diff 只有 import 路径与装配代码 |
| 两包同时启用 | 重复路由/工具注册直接抛错；阶段 1 起在隔离 profile 演练并写入文档 |
| 材料路径逃逸 | `realpath` 双重校验 + `materialRoots` 白名单 + 客户端不传路径 |

## 10. 开放问题（不阻塞本 spec）

1. `dsh-teacher` 是否公开发布到 npm，还是长期只在本地 profile 使用？（影响阶段 5 是否执行 deprecate）
2. 阶段 4 之后，进度看板是独立模块还是并入课程首页？
3. 导出/导入的包格式是否要与 `quiz_save_deck` 的 JSON 单题集格式保持一致？
