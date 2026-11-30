# dsh-teacher umbrella（阶段 0a–3）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `dsh-quiz-tutorial` 改造成单包 umbrella `dsh-teacher`：一个侧栏入口、shell + 模块契约、quiz 成为第一个模块并保持行为等价，再叠加共享 Course 模型与数据所有权（不做目录迁移）。

**Architecture:** Host 侧 `index.js` 是 shell：读静态注册表、校验模块、创建 storage、用 `ctx.effect` 装配注册并统一包信任围栏。Client 侧只有一个 `client.js`，由 `tools/build_client.mjs` 从 `modules/registry.js` 生成：共享渲染层 → shell → 每个模块的 `client/*.js`（IIFE 包裹）→ `pluginFace()`。问卷模块继续持有自己的 deck 读写、答题状态与错题本；shell 只拥有入口、课程导航与 chrome。

**Tech Stack:** Node 24 ESM（Host）、无依赖 classic script + React（Client）、`node:test`、`node:vm` 客户端测试、现有 `tools/build_client.mjs` 拼接器。

**Spec:** `docs/superpowers/specs/2026-12-01-dsh-teacher-umbrella-design.md`

## Global Constraints

- 单 npm 包、不拆包；离线；阶段 0–3 不新增任何运行时依赖。
- 工具名 `quiz_list_decks` / `quiz_save_deck` / `quiz_delete_deck`、skill `dsh-quiz`、localStorage key `dsh-quiz:state:v1` / `dsh-quiz:folders:v1`、数据目录 `~/.dsh/dsh-quiz/decks` 永久不变。
- quiz 数据**单目录**读写；不实现双读、不实现迁移、不引入删除标记。
- 客户端注册表只能由 `tools/build_client.mjs` 生成；手写的模块清单只有 `modules/registry.js`。
- 模块不得 import 其它模块、不得读取 `DSH_HOME`、不得拼接绝对存储路径、不得接触 `ctx.locale` / `ctx.slots` / `ctx.webServer`。
- 每个任务结束必须 `npm run verify` 全绿；每个任务一次 commit。
- 1.1.0 发布完成前，不改动仓库结构。

## Review Focus

- **旧题集/进度在升级后消失、重复或被改写**：用户期望升级后同一批题集原样出现、进度不丢。测试归属 Task 2（golden 基线）与 Task 6（升级等价）。
- **两个模块或新旧两包重名导致注册崩溃、只注册一半**：用户期望要么完整可用、要么明确报错，不能半激活。测试归属 Task 3（校验与冲突）与 Task 6（两包并存失败演练）。
- **删除题集后它从别处复活**：用户期望删除就是删除。测试归属 Task 6（单目录断言，含重启后再列）。
- **课程归属随课程文件读取顺序变化**：用户期望同一批文件每次得到同一归属。测试归属 Task 8（顺序无关）。
- **chrome 上收后返回/刷新/窄屏/键盘操作失效**：用户期望入口能回到对话、练题键盘快捷键仍可用。测试归属 Task 5（客户端渲染断言 + 四张截图走查）。

---

### Task 1: 发布 dsh-quiz-tutorial 1.1.0（人工门）

**Files:**
- Modify: `package.json`（version）
- Modify: `README.md`、`README.en.md`（版本日志段）
- Test: 无新增；用既有 `npm run verify`

**Interfaces:**
- Consumes: 当前工作树（Mermaid + 多选 + KaTeX，76 测试）
- Produces: npm 上的 `dsh-quiz-tutorial@1.1.0`；profile 钉到该版本；后续任务的基线

- [ ] **Step 1: 确认工作树只含预期的 20 个改动**

Run: `git status --short`
Expected: 只出现 Mermaid/多选/KaTeX 相关文件（README、client.js、client/src/*、docs/deck-format.md、index.js、locale、package.json、skill.md、test/*、tools/build_client.mjs、vendor/），无临时文件。

- [ ] **Step 2: 提交基线**

```bash
git add -A
git commit -m "feat: Mermaid runtime, multi-select answers, KaTeX markdown (1.1.0)"
```

- [ ] **Step 3: 版本号改为 1.1.0**

`package.json` 的 `"version": "1.0.3"` 改成 `"1.1.0"`，其余字段不动。

- [ ] **Step 4: README 两个语言版本各加一段 1.1.0 版本日志**

内容三项：Mermaid 图（本地 vendor 运行时，离线）、表格与 KaTeX 数学渲染、多选 `answers[]`。措辞沿用现有 1.0.3 段落的格式。

- [ ] **Step 5: 全量验证**

Run: `npm run verify`
Expected: `client.js: up to date`、mermaid 校验通过、`# pass` 数量 ≥ 76、`# fail 0`。

- [ ] **Step 6: 检查发布内容**

Run: `npm pack --dry-run`
Expected: 文件列表包含 `client.js`、`client/src/*.js`、`vendor/mermaid.min.js`、`vendor/README.md`、`skill.md`、`locale/*.json`、`docs/deck-format.md`。

- [ ] **Step 7（人工门）: 发布并钉住 profile**

```bash
npm publish
npm view dsh-quiz-tutorial@1.1.0 dist.tarball
cd ~/.dsh/profiles/web && npx --yes pnpm@10.18.3 add dsh-quiz-tutorial@1.1.0
```

然后重启 `dsh web`，在页面上复验：题集列表、练题、错题本、Mermaid 图、表格。

- [ ] **Step 8: 打 tag 并提交文档改动**

```bash
git add package.json README.md README.en.md
git commit -m "chore: release 1.1.0"
git tag v1.1.0
git push origin main --tags
```

---

### Task 2: 行为基线（golden 测试）

**Files:**
- Create: `test/equivalence.test.js`
- Create: `test/fixtures/quiz-1.1-golden.json`（由测试生成）
- Test: 自身

**Interfaces:**
- Consumes: `apply(ctx, options)`、`__internal`、`stubContext()`、`tempDirs()`（`test/helpers.mjs`）
- Produces: `test/fixtures/quiz-1.1-golden.json`，结构 `{ save, list, delete, listAfter }`，所有临时根路径替换为 `"<root>"`

- [ ] **Step 1: 写失败测试**

```js
// test/equivalence.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { apply } from '../index.js'
import { stubContext, tempDirs } from './helpers.mjs'

const FIXTURE = new URL('./fixtures/quiz-1.1-golden.json', import.meta.url)

function normalize(value, root) {
  return JSON.parse(JSON.stringify(value).split(root).join('<root>'))
}

async function record() {
  const dirs = tempDirs()
  const stub = stubContext()
  apply(stub.ctx, { userDir: dirs.userDir })
  const [list, save, remove] = stub.tools
  const saved = await save.execute({ deck: JSON.stringify(deck('golden')) })
  const listed = await list.execute()
  const deleted = await remove.execute({ id: 'golden' })
  const after = await list.execute()
  dirs.cleanup()
  return normalize({ save: saved, list: listed, delete: deleted, listAfter: after }, dirs.root)
}
```

`deck(id)` 用 8 题以内的合法题集（含 1 个多选 `answers: [0, 2]`、1 个 `matrix` 选项、1 个 `steps[].matrices`）。

- [ ] **Step 2: 运行确认失败**

Run: `node --test test/equivalence.test.js`
Expected: FAIL，`quiz-1.1-golden.json` 不存在。

- [ ] **Step 3: 生成 fixture 并固化**

测试里加：当 `process.env.UPDATE_GOLDEN === '1'` 时 `writeFileSync(FIXTURE, JSON.stringify(record(), null, 2))` 并跳过断言。先跑一次生成，再跑正常断言。

Run: `UPDATE_GOLDEN=1 node --test test/equivalence.test.js && node --test test/equivalence.test.js`
Expected: 第二次 PASS。

- [ ] **Step 4: 提交**

```bash
git add test/equivalence.test.js test/fixtures/quiz-1.1-golden.json
git commit -m "test: golden baseline for quiz tool behaviour"
```

---

### Task 3: Host 拆分与模块契约

**Files:**
- Create: `modules/registry.js`、`modules/quiz/module.js`、`modules/quiz/host.js`
- Create: `test/shell.test.js`（围栏断言从 routes.test.js 迁入）
- Create: `shared/host/storage.js`、`shared/host/http.js`、`shared/host/registry-validate.js`
- Modify: `index.js`（变成 shell）、`test/routes.test.js`（信任围栏断言移到 shell 层）
- Test: `test/registry.test.js`（新建）

**Interfaces:**
- Consumes: `index.js` 现有 deck 校验/读写/路由/工具代码（原样搬移，不改逻辑）
- Produces:
  - `modules/quiz/module.js`：`export const meta`，字段与 spec 4.3 完全一致（含 `localeNamespace`、`storage`、无 `panel` 字段）
  - `modules/quiz/host.js`：`export function activate(context)`、`export const __internal`
  - `shared/host/registry-validate.js`：`validateRegistry(entries, {dshHome, icons}) -> { modules, errors }`，`errors: [{id, code, message}]`
  - `shared/host/storage.js`：`resolveStorageDir(rel, dshHome) -> abs`、`createStorage({namespace, dir, fs?}) -> {namespace, dir, fs}`
  - `shared/host/http.js`：`guardRequest(connection, req) -> status|undefined`、`sendJson`、`sendError`
  - shell `apply(ctx, options)`：`options.moduleDataDirs` 覆盖模块 storage 目录

- [ ] **Step 1: 写失败测试**

```js
// test/registry.test.js
test('duplicate ids, routes, namespaces, tools and skills are rejected with both sides named', () => {
  const { modules, errors } = validateRegistry([entry('a'), entry('a')], { dshHome: '/tmp/h', icons: ['grid'] })
  assert.equal(modules.length, 1)
  assert.match(errors[0].message, /a/)
})
test('storage.dir must be relative and stay inside DSH_HOME', () => { … '/abs' 与 'x/../../y' 均被拒 … })
test('an unknown icon or labelKey is rejected', () => { … })
```

每个用例断言 `code` 取值：`duplicate-id`、`duplicate-route`、`duplicate-namespace`、`duplicate-tool`、`duplicate-skill`、`invalid-storage-dir`、`unknown-icon`。`entry(id)` 是本文件内的辅助函数，返回最小合法 `{ meta, activate() {} }`；`meta.storage.dir` 用 `x/y`。

- [ ] **Step 2: 运行确认失败**

Run: `node --test test/registry.test.js`
Expected: FAIL，`validateRegistry is not a function`。

- [ ] **Step 3: 实现 `shared/host/registry-validate.js`**

规则照 spec 4.3 的 7 条不变量：先建 `id/routePrefix/namespace/tool/skill` 五张已占用表，重复时保留先注册者并把双方写进 `message`；`storage.dir` 用 `path.posix.isAbsolute` 与 `split('/').includes('..')` 拒绝；`icon` 不在 `icons` 时报错。

- [ ] **Step 4: 实现 `shared/host/storage.js` 与 `shared/host/http.js`**

`createStorage` 只返回 `{namespace, dir, fs}`（`fs` 缺省为 `node:fs`），不封装读写；`guardRequest` 从现有 `trustRejection` 搬来（空 Host → 403，缺 connection → 503，其余交给 `connection.requestRejection`），返回与现状完全一致的 401/403/503 语义。

- [ ] **Step 5: 搬 quiz 到 `modules/quiz/host.js`**

把 `index.js` 里 `LIMITS`、`DECK_SCHEMA_HINT`、`normalizeDeck`、`loadDecks`、`saveDeckFile`、`deleteUserDeck`、`createDeckRoutes`、`createMermaidRoute`、三个工具、skill 内容与 `__internal` 原样搬入；导出 `activate(context)`，内部用：
- `context.storage.dir` 作为 `userDir`
- `context.registerRoute('/dsh-quiz/decks', handler)` 等三个路由（mermaid 路由传 `{ public: true }`）
- `context.registerTool(...)` / `context.registerSkill(...)`

路由 handler 不再自己做围栏，改为裸 handler（围栏已由 shell 包）。

- [ ] **Step 6: 把 `index.js` 改成 shell**

```js
export function apply(ctx, options = {}) {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const { modules, errors } = validateRegistry(MODULES, { dshHome, icons: ICONS })
  for (const error of errors) console.warn(`[dsh-teacher] ${error.id}: ${error.message}`)
  for (const entry of modules) activateModule(ctx, entry, { dshHome, override: options.moduleDataDirs?.[entry.meta.id] })
}
export const __internal = quizInternal
```

`activateModule` 按 spec 4.3 的四步顺序：校验已完成 → `createStorage` → 建 `ModuleContext`（每个注册方法内部都用 `ctx.effect`）→ `activate(context)`。`registerRoute` 的实现：

```js
registerRoute(path, handler, { public: isPublic = false } = {}) {
  pluginCtx.inject(['webServer', 'connection'], (webCtx) => {
    const guarded = isPublic ? handler : wrapWithGuard(webCtx.connection, handler)
    webCtx.effect(() => webCtx.webServer.register({ kind: 'exact', path, handler: guarded }), `dsh-teacher:${meta.id}:${path}`)
  })
}
```

- [ ] **Step 7: 更新测试导入与围栏断言**

`test/routes.test.js` 顶部改成 `import { apply, __internal } from '../index.js'`（不变）与 `apply(stub.ctx, { moduleDataDirs: { quiz: dirs.userDir } })`；把“缺 Host/401/403/503”三条断言移到新文件 `test/shell.test.js`，断言的是 `wrapWithGuard` 包装后的 handler 行为与原 `createDeckRoutes` 完全一致。

- [ ] **Step 8: 全量验证**

Run: `npm run verify`
Expected: 全部通过，含 golden 基线（Task 2）不回归。

- [ ] **Step 9: 提交**

```bash
git add index.js modules shared test/registry.test.js test/shell.test.js test/routes.test.js
git commit -m "refactor: split quiz into modules/quiz and add host module contract"
```

---

### Task 4: Client 拆分与构建生成

**Files:**
- Create: `client/shell/base.js`、`client/shell/face.js`、`client/shell/app.js`
- Create: `shared/render/base.js`、`shared/render/math.js`、`shared/render/mermaid.js`、`shared/render/components.js`
- Create: `modules/quiz/client/{state.js,components.js,notebook.js,page.js,panel.js}`
- Modify: `tools/build_client.mjs`、`client.js`（生成物）
- Test: `test/registry.test.js` 增加生成一致性用例；`test/client.test.js` 改加载路径

**Interfaces:**
- Consumes: Task 3 的 `modules/registry.js`、`meta`
- Produces:
  - `build_client.mjs` 导出 `buildClientSource({ modules }) -> string` 与 `runCli(argv)`
  - `modules/quiz/panel.js`：`Panel({course, t})`、`locales`、`injectStyles`
  - `client/shell/face.js`：`pluginFace()` 注册 `main`/`sidebar.panellist`（Task 4 仍用 id `quiz`，Task 5 改 `teacher`）
  - `shared/render/base.js`：`APP_BASE`

- [ ] **Step 1: 写失败测试**

```js
// test/registry.test.js 追加
test('the served client.js is generated from modules/registry.js', async () => {
  const expected = buildClientSource({ modules: MODULES })
  assert.equal(readFileSync('client.js', 'utf8'), expected)
})
test('every module declares clientFiles in build order and panel.js is last', () => { … })
```

Run: `node --test test/registry.test.js`
Expected: FAIL，`buildClientSource` 未导出。

- [ ] **Step 2: 改 `tools/build_client.mjs`**

`import { MODULES } from '../modules/registry.js'`。生成顺序：`shared/render/*.js`（base、math、mermaid、components）→ `shared/model/attribution.js`（Task 8 引入前不存在则跳过）→ `client/shell/*.js`（按文件名排序，`face.js` 最后）→ 每个模块一段 IIFE：

```js
const __mod_quiz = (() => {
  /* modules/quiz/client/*.js 按 meta.clientFiles 顺序拼接 */
  return { Panel, locales, injectStyles }
})()
```

→ `const MODULES_CLIENT = [{ meta: <序列化的 meta JSON>, ...__mod_quiz }]` → `return pluginFace()`。导出 `buildClientSource`，CLI 仍支持 `--check`。

- [ ] **Step 3: 搬共享渲染层**

`client/src/math.js` → `shared/render/math.js`（原样）；`client/src/mermaid.js` → `shared/render/mermaid.js`（原样）；`client/src/components.js` 里的 `MathText`、`MatrixView` 移到 `shared/render/components.js`；`APP_BASE` 计算移到 `shared/render/base.js`，quiz 的 `ENDPOINT`/`DELETE_ENDPOINT`/`NS`/`STORAGE_KEY`/`FOLDER_STORAGE_KEY` 移到 `modules/quiz/client/base.js`。全部原样搬移，不改逻辑。

- [ ] **Step 4: 新增最小 shell 面（行为不变）**

`client/shell/app.js` 导出 `ShellApp({ t })`：只渲染 `MODULES_CLIENT[0].Panel`，不画任何新 chrome。`client/shell/face.js` 导出 `pluginFace()`：注册模块 locale（`meta.localeNamespace` + `locales`）、调用 `injectStyles()`、注册 `main` key 与 `sidebar.panellist` **仍用 id `quiz`、label 取 `meta.labelKey`、order 取 `meta.order`**。这一步只换装配方式，页面外观不允许变化。

- [ ] **Step 5: 搬 quiz 客户端到模块目录**

`client/src/{state,components,notebook,page}.js` → `modules/quiz/client/`；新增 `panel.js` 作为模块出口：

```js
function Panel({ course, t }) { return h(QuizPage, { t, course }) }
const locales = { zh, en }
function injectStyles() { … }
```

`modules/quiz/module.js` 增加 `export const clientFiles = ['base.js','state.js','components.js','notebook.js','page.js','panel.js']`。Task 4 阶段 `QuizPage` 仍使用原 `dsh-q` 结构，只把 `onBack` 的调用改成 `props.onBack ?? (() => {})`，行为不变。

- [ ] **Step 6: 更新 `test/client.test.js`**

把 `loadClient()` 的读取路径与 `__test` 断言改成新结构；断言 `pluginFace()` 注册的 slot 仍是 `main` + `sidebar.panellist`，`__test` 仍暴露 `MathText/MatrixView/matrixToLatex/matrixToPlain`。

- [ ] **Step 7: 重建并全量验证**

Run: `npm run build:client && npm run verify`
Expected: `client.js: up to date`，全部测试通过。

- [ ] **Step 8: 提交**

```bash
git add client.js client shared modules tools/build_client.mjs test
git commit -m "refactor: extract shell and generate client registry from module manifest"
```

---

### Task 5: 单入口、模块切换与 chrome 上收

**Files:**
- Create: `client/shell/locale.js`、`client/shell/styles.js`
- Modify: `client/shell/face.js`、`client/shell/app.js`
- Modify: `modules/quiz/client/page.js`（去掉返回按钮，header 降级为内容区标题）
- Test: `test/client.test.js`

**Interfaces:**
- Consumes: `MODULES_CLIENT`、`meta.labelKey`、`meta.icon`、`meta.requiresCourse`
- Produces: `ShellApp({ t, onBack, modules })`；`main` slot key `teacher`；`sidebar.panellist` id `teacher`；模块只为内容区渲染

- [ ] **Step 1: 写失败测试**

```js
test('the sidebar has exactly one entry and it is the teacher shell', () => {
  const face = materialize()
  assert.deepEqual(face.panellist.map((entry) => entry.id), ['teacher'])
  assert.deepEqual(face.main.map((entry) => entry.key), ['teacher'])
})
test('the module switcher renders one tab per registered module and calls select on click', () => { … })
test('the shell back button clears the selected panel', () => { … layout.selectPanel 收到 null … })
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test test/client.test.js`
Expected: FAIL，panellist id 仍是 `quiz`。

- [ ] **Step 3: 实现 shell 面**

`face.js` 注册 locale `dsh-teacher`（新增 `client/shell/locale.js` 词典：`app.title=教师`、`course.all`、`module.more`、`action.back`），注册 `sidebar.panellist` id `teacher`（icon 用现有方块图标）、`main` key `teacher`；`onBack` 调 `ctx.layout.selectPanel(null)`。注册每个模块的 locale（`meta.localeNamespace` + `locales`）和样式（`injectStyles()`），单个模块注册失败只记录日志。

- [ ] **Step 4: 实现模块切换与内容区**

`app.js` 渲染：shell 顶栏（产品名 + 返回 + 模块 tabs）→ 当前模块 `Panel({ course: null, t })`。tabs 来自 `MODULES_CLIENT.filter((m) => !m.meta.requiresCourse)`，点击 `setActiveModule(id)`，用 `useState` 保存，不写 localStorage。

- [ ] **Step 5: quiz 页头降级**

`page.js` 删除顶栏里的返回按钮与 `onBack` 调用；保留标题、subject、分数 chips 与刷新按钮作为内容区 header。键盘监听、错题本、刷新逻辑不动。`t('app.back')` 不再使用（保留词典条目，避免无关键改动）。

- [ ] **Step 6: 重建并验证**

Run: `npm run build:client && node --test test/client.test.js && npm run verify`
Expected: 全部通过。

- [ ] **Step 7: 手动走查 + 四张截图**

在 `dsh web` 上依次验证：入口 → 刷题场 → 选 deck → 答题 → 错题本 → 窄屏（<768px）→ 返回对话。截图存 `docs/screenshots/teacher-{list,practice,notebook,narrow}.png`。

- [ ] **Step 8: 提交**

```bash
git add client.js client modules docs/screenshots test/client.test.js
git commit -m "feat: single teacher entry with in-shell module switcher"
```

---

### Task 6: 升级等价与两包切换演练

**Files:**
- Modify: `test/equivalence.test.js`
- Create: `docs/UPGRADING.md`
- Test: `test/equivalence.test.js`、`test/client.test.js`

**Interfaces:**
- Consumes: Task 3–5 的 shell
- Produces: 升级等价断言；`docs/UPGRADING.md` 中的隔离演练步骤

- [ ] **Step 1: 扩展等价测试（先失败）**

```js
test('upgrade keeps tool names, routes, skill name and the deck directory', async () => {
  const stub = stubContext()
  apply(stub.ctx, { moduleDataDirs: { quiz: dirs.userDir } })
  assert.deepEqual(stub.routes.map((r) => r.path), ['/dsh-quiz/decks', '/dsh-quiz/decks/delete', '/dsh-quiz/mermaid.min.js'])
  assert.deepEqual(stub.tools.map((t) => t.name), ['quiz_list_decks', 'quiz_save_deck', 'quiz_delete_deck'])
  assert.deepEqual(stub.skills.map((s) => s.name), ['dsh-quiz'])
  const golden = JSON.parse(readFileSync(new URL('./fixtures/quiz-1.1-golden.json', import.meta.url), 'utf8'))
  assert.deepEqual(await stub.tools[0].execute(), golden.listAfter)   // 与 Task 2 fixture 对齐
})
test('a deleted deck stays deleted after a fresh list and a new apply()', async () => { … })
```

第二个用例覆盖 Review Focus 的“删除复活”：删掉 deck 后重新 `apply()` 并再列一次，断言为空。

- [ ] **Step 2: 运行确认失败**

Run: `node --test test/equivalence.test.js`
Expected: 新用例 FAIL（若 Task 3 已通过则此处是断言差异，按实际输出修正预期而不是放宽断言）。

- [ ] **Step 3: 修正到通过**

只允许改测试预期的**路径归一化**与 fixture 生成，不允许改生产代码来迁就断言。

Run: `npm run verify`
Expected: PASS。

- [ ] **Step 4: 写 `docs/UPGRADING.md`**

内容：
- 两包**不能并存**（重复路由/工具注册会抛错，且可能只注册一半）；
- 隔离演练命令：`DSH_HOME=/tmp/dsh-teacher-rehearsal dsh --profile web`，在该 home 里 `dsh plugin --profile web add dsh-quiz-tutorial@1.1.0`，再用本地 tarball `add ./dsh-teacher-0.x.y.tgz`；
- 演练清单：工具 3 个、路由 3 条、skill 1 个、题集可见、错题本进度在；
- 数据目录从未改动，回滚只需切回 bundle 名。

- [ ] **Step 5: 执行演练并记录实际结果**

Run（按文档逐条执行），把“两包同时启用”的实际报错文本贴进 `docs/UPGRADING.md`。
Expected: 明确抛 `duplicate exact route` 或 `tool "quiz_list_decks" is already registered`。

- [ ] **Step 6: 提交**

```bash
git add test/equivalence.test.js docs/UPGRADING.md
git commit -m "test: pin 1.1 equivalence and document the two-package switch"
```

---

### Task 7: Course 存储

**Files:**
- Create: `shared/host/course-store.js`
- Create: `test/courses.test.js`
- Modify: `modules/quiz/module.js`（仅当需要共享常量时）

**Interfaces:**
- Consumes: `shared/host/storage.js`
- Produces:
  - `COURSES_SUBDIR = 'dsh-teacher/courses'`
  - `loadCourses({ dir }) -> { courses, errors }`
  - `saveCourse(course, { dir }) -> { path, bytes }`
  - `deleteCourse(id, { dir }) -> { ok, code?, message }`
  - `validateCourse(value) -> { course, errors }`

- [ ] **Step 1: 写失败测试**

```js
test('a course file round-trips through save and load', () => { … })
test('a broken file is reported and the other courses still load', () => { write 'x.json' 非法 JSON + 'good.json' … })
test('a material outside every materialRoot is rejected', () => { path '/etc/passwd', roots ['/tmp/x'] … })
test('a symlink inside a materialRoot pointing outside is rejected', () => { … fs.symlinkSync … })
test('duplicate normalized aliases inside one course are rejected', () => { … })
test('unsafe ids and oversized titles are rejected', () => { … })
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test test/courses.test.js`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现校验与原子写**

`validateCourse` 检查 `formatVersion===1`、`id` 匹配 `/^[a-z0-9][a-z0-9_-]{0,63}$/`、`title` ≤120、`subjectAliases` 归一化后无重复、`materialRoots` 全为绝对路径、每个 `materials[].path` 的 `realpath` 落在某个 root 的 `realpath` 内（文件不存在 → 该材料报错，课程仍加载）。写盘沿用 deck 的 temp+rename。

- [ ] **Step 4: 全量验证并提交**

Run: `npm run verify`
Expected: PASS。

```bash
git add shared/host/course-store.js test/courses.test.js
git commit -m "feat: course store with material-root validation"
```

---

### Task 8: 归属索引与顺序无关

**Files:**
- Create: `shared/model/attribution.js`
- Create: `test/attribution.test.js`
- Modify: `tools/build_client.mjs`（把 `shared/model/attribution.js` 加入共享段）

**Interfaces:**
- Consumes: 课程数组（含 `id/title/subjectAliases`）、deck 数组（含 `id/subject/courseId`）
- Produces:
  - `normalizeKey(text) -> string`（NFKC + trim + toLowerCase）
  - `buildCourseIndex(courses) -> { byKey: Map<string, {courseId} | {ambiguous: [id, id]}> }`
  - `attributeDecks(decks, index) -> { groups: [{courseId, deckIds}], warnings: [{deckId, code, message}] }`

- [ ] **Step 1: 写失败测试**

```js
test('the same deck set yields identical attribution regardless of course order', () => {
  const a = attributeDecks(decks, buildCourseIndex([net, network]))
  const b = attributeDecks(decks, buildCourseIndex([network, net]))
  assert.deepEqual(a, b)
})
test('a title colliding with another course alias leaves the deck uncategorized and names both', () => {
  // 课程 A.title = 'Network'，课程 B.subjectAliases 含 'network'
  assert.equal(groups.find(g => g.courseId === '').deckIds.includes('d1'), true)
  assert.match(warnings[0].message, /a.*b|b.*a/)
})
test('an explicit courseId wins over subject matching', () => { … })
test('a dangling courseId is reported and never silently cleared', () => { … })
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test test/attribution.test.js`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现**

`buildCourseIndex` 遍历每门课的 `title` 与 `subjectAliases`；同一 key 已被别的课程占用 → 记 `{ambiguous:[前id, 后id]}`；`attributeDecks` 先看显式 `courseId`（不存在 → 未归类 + `dangling-course` 警告），再查索引（ambiguous → 未归类 + `ambiguous-subject` 警告），未命中 → 未归类且不告警。输出前对 `warnings` 按 `deckId` 排序，`groups` 按 `courseId` 排序（`''` 最后）。

- [ ] **Step 4: 全量验证并提交**

Run: `npm run verify`
Expected: PASS。

```bash
git add shared/model/attribution.js tools/build_client.mjs client.js test/attribution.test.js
git commit -m "feat: order-independent course attribution index"
```

---

### Task 9: 课程首页 + quiz 按课程分组

**Files:**
- Create: `client/shell/courses.js`
- Modify: `client/shell/app.js`、`modules/quiz/client/page.js`、`modules/quiz/client/state.js`
- Modify: `index.js`（shell 路由 `/dsh-teacher/courses`）
- Create: `test/course-route.test.js`
- Test: `test/client.test.js` 增加分组用例

**Interfaces:**
- Consumes: Task 7 的 `loadCourses`、Task 8 的 `buildCourseIndex`/`attributeDecks`
- Produces:
  - `GET /dsh-teacher/courses` → `{ ok, courses, errors, attribution: { groups, warnings } }`（经 shell 围栏）
  - `ShellApp` 的 `activeCourse` 状态，key `dsh-teacher:activeCourse`
  - `QuizPage` 用 `course` 过滤 deck，并按 course 折叠（文案仍显示 subject）

- [ ] **Step 1: 写失败的 Host 路由测试**

```js
test('the courses route lists courses and attribution through the fence', async () => {
  // 两门课程 + 三个 deck（含一个悬空 courseId）
  // 断言 status 200、courses 数量、attribution.groups 归组、warnings 有 dangling
})
test('the courses route refuses a rejected connection and a missing Host', async () => { … 401/403 … })
```

Run: `node --test test/course-route.test.js`
Expected: FAIL，路由不存在。

- [ ] **Step 2: 实现 shell 路由**

shell 在 `apply` 内注册 `/dsh-teacher/courses`（`kind: 'exact'`，走围栏），handler 用 `loadCourses` + `buildCourseIndex` + `attributeDecks`，deck 列表复用 quiz 的 `loadDecks`（通过 `__internal` 或共享函数，不允许复制实现）。

- [ ] **Step 3: 写失败的客户端分组测试**

```js
test('quiz groups decks by attributed course, not by raw subject', () => {
  // 两门课都叫“网络”别名冲突时，deck 进“未归类”
  // 断言渲染出的 folder 标签与顺序
})
```

Run: `node --test test/client.test.js`
Expected: FAIL。

- [ ] **Step 4: 实现课程首页与过滤**

`courses.js`：课程列表（卡片行 + 「未归类」虚拟课程）+ 进入课程。`app.js`：未选课程时显示课程首页，选中后显示模块 tabs；`activeCourse` 持久化到 localStorage。`QuizPage` 收到 `course` 后只用该组 deck；折叠键改用 `courseId`，显示文案用 subject。

- [ ] **Step 5: 全量验证 + 手动走查**

Run: `npm run build:client && npm run verify`
Expected: PASS。手动：无课程文件时页面与 1.1.0 等价；有两门课时分组正确。

- [ ] **Step 6: 提交**

```bash
git add client.js client modules index.js shared test
git commit -m "feat: course home and course-scoped quiz grouping"
```

---

### Task 10: 导出/导入

**Files:**
- Create: `shared/host/export-import.js`
- Modify: `index.js`（shell 路由 `POST /dsh-quiz/decks/import` 由 quiz 模块注册）
- Modify: `modules/quiz/host.js`、`modules/quiz/client/page.js`（两个按钮）
- Create: `test/export-import.test.js`

**Interfaces:**
- Consumes: `normalizeDeck`、`saveDeckFile`、`loadDecks`
- Produces:
  - bundle 格式 `{ formatVersion: 1, exportedAt, decks: [...], progress?: { answers, mistakes, collapsedFolders } }`；`progress` 由客户端从 localStorage 组装，Host 只校验 `decks` 并忽略 `progress`
  - `validateBundle(value) -> { decks, errors }`
  - `POST /dsh-quiz/decks/import` → `{ ok, imported, skipped, errors }`；`GET /dsh-quiz/decks/export` → `{ ok, bundle }`（经围栏）
  - 客户端：导出下载 `dsh-quiz-export-<date>.json`（含 progress）；导入成功后把 progress 写回 localStorage 并刷新列表

- [ ] **Step 1: 写失败测试**

```js
test('export -> delete -> import restores identical decks', () => { … })
test('an invalid deck in the bundle is reported and not written', () => { … 其他合法 deck 仍写入 … })
test('a bundle over the size cap is refused before writing', () => { … })
test('the import route requires POST, JSON content-type and the fence', () => { … })
test('progress survives an export -> import round trip on the client', () => { … 伪造 localStorage，断言写回 … })
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test test/export-import.test.js`
Expected: FAIL。

- [ ] **Step 3: 实现 Host 侧**

`export-import.js` 只做校验与编解码；读写仍调用 quiz 现有的 `loadDecks`/`saveDeckFile`，逐 deck `normalizeDeck`，坏 deck 进 `errors`、好 deck 写入，返回计数。

- [ ] **Step 4: 实现客户端按钮**

`page.js` 内容区 header 增加「导出/导入」两个按钮；导入用 `<input type="file">` 读取后 POST，禁止 `alert`/`confirm`，结果用现有 `actionError`/`refreshReport` 展示。

- [ ] **Step 5: 全量验证 + 提交**

Run: `npm run build:client && npm run verify`
Expected: PASS。

```bash
git add shared/host/export-import.js index.js modules/quiz client.js test/export-import.test.js
git commit -m "feat: deck export/import for backup and machine migration"
```

---

## 后续计划（不在本计划执行范围）

- **阶段 4｜讲义模块**：`modules/notes/` + `GET /dsh-teacher/notes/:courseId/material/:materialId/lines`（Host 授权、`realpath` 双重校验、`stale` 标记）+ Markdown/Mermaid 渲染复用。等 Task 9 的课程 UI 落地后另写计划，因为面板交互与引用锚点的形态还没定。
- **阶段 5｜切换 bundle**：按 `docs/UPGRADING.md` 的隔离演练结果执行；`npm deprecate` 以 dsh-teacher 已公开发布为前提。

## 完成定义

Task 1–10 全部通过后：profile 可从 `dsh-quiz-tutorial` 切到 `dsh-teacher`；工具名、路由、skill、localStorage、数据目录与 1.1.0 完全一致；新增一个只显示课程名的 smoke 模块只改 `modules/registry.js` 一行；课程首页与按课程分组的刷题场可用；导出/导入往返一致。
