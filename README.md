# dsh-quiz-tutorial · 刷题场

[English](README.en.md) · 中文

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![dsh-plugin](https://img.shields.io/badge/topic-dsh--plugin-6f42c1)](https://github.com/topics/dsh-plugin)

一个 DeepSeek Harness（dsh）插件：把任意复习内容变成**题集**，在 Web UI 里逐题练习——
题目在左，**逐步手算解析**在右，答错的题自动进**错题本**，并支持用 `/skill dsh-quiz` 直接让
Agent 出题。

<p align="center">
  <img src="docs/screenshots/quiz.png" alt="刷题场：K-means 与 GMM 题集、解析侧栏和题集列表" width="960">
</p>
<p align="center"><sub>用 <code>/skill dsh-quiz</code> 生成的「K-means 与 GMM 专项」题集；右侧是逐题手算解析。</sub></p>

## DSH Teacher 工作台（v3.5.0）

**[交互教程 v3.5.0](docs/tutorial.md)** 支持目标、先修检查、分级提示、审阅和独立新题。在课程中打开「交互教程」，可主动复制请求给 `/skill dsh-teacher`。本机保存默认关闭。

**[全局知识图谱与课程路线图](docs/teacher.md)** 从工作台打开「全局知识图谱」，用「主题组」筛选多门课程。切换到「示例路线」，从整门操作系统课程进入虚拟内存、页表与 TLB，或沿先修关系追溯到 CSAPP。示例与个人课程分开。

![操作系统示例课程的九个主题单元](docs/screenshots/course-roadmap.png)

**[本地运行与模型输入](docs/architecture.md)** 浏览图谱无需模型请求。生成题目前可按单个 ID 查重。运行 `node tools/measure_context.mjs` 可复测工具说明与请求大小。

**[知识图谱与路径练习 v3.1–v3.5](docs/knowledge-graph.md)** 在课程里打开「知识图谱」，搜索知识点并设为路径目标。选择一个基础概念，查看它到目标的最短先修链和完整学习顺序。可直接练习、进入讲解，或按到期、曾答错及尚无独立作答筛选。浏览图谱不改变成绩。

![操作系统课程中 TLB 地址转换的先修、组成和相关知识点](docs/screenshots/course-graph.png)

**[从目标到复习 v3.0](docs/integrated-teacher.md)** 选目标、查先修、核对原文、做实验，再用独立题验证。闭卷自测会根据上次答题情况提示纠错、换情境或间隔复习。参见[维护与验收](docs/teacher-operations.md)。

**[出题评审 v2.7](docs/peer-review.md)** 在新对话求解地址题，由本地算法复算，保留分歧供人工裁决。

**[学习偏好 v2.6](docs/autonomy.md)** 选择学习方式、时长和练习情境，按课停用或删除。

**[引导实验 v2.5](docs/guided-labs.md)** 逐步观察页表和 TLB，核对预测，再在个人环境练习编程。

**[教学建议 v2.4](docs/policy.md)** 按目标、时间和学习证据比较下一步，支持改选和自愿记录结果。

**[课程计划 v2.3](docs/curriculum.md)** 设置目标、先修关系和每日时间预算，按当前证据安排教程、独立验证和复习。

**[学习档案 v2.2](docs/learning-memory.md)** 按课重放 Quiz 和教程记录，可查看独立作答、待验证假设和延迟验证，单独保存或撤回个人目标。

打开侧栏 **DSH Teacher**，可以创建课程，按学科自动归入旧题集，查看独立练习建议、按行查阅讲义原文，或做 FIFO 与 LRU 页置换实验。点「全部题集」可继续使用原刷题场。旧题集、历史键、工具和技能名保持不变。

[工作台与回滚说明](docs/teacher.md) · [课程和材料授权](docs/course-files.md) · [工作台截图](docs/screenshots/teacher.png)

## 功能

- **知识地图（v1.7.0，未发布）**　为题集添加可选先修关系，在学习记录中搜索知识点、查看前后关系或练习先修题。老题集无需改写。[查看标注示例](docs/knowledge-graph.md)
- **题目质量复盘（v1.6.0，未发布）**　答题后可标记歧义、题意不清或答案疑问，也可撤销。学习记录按题目版本区分反馈和重复误选。[查看规则与限制](docs/item-quality.md)
- **推荐下一题（v1.5.0，未发布）**：答题后点击「推荐下一题」，或打开「学习记录」。可以切换学科、查看推荐理由或换一道题。推荐从现有题集中选取，手动翻题和错题重练保持原样。[查看规则和示例](docs/adaptive-selection.md)
- **知识状态与间隔复习（v1.4.0，未发布）**：在学习看板按到期状态筛选知识点，勾选最多 5 项，复制复习请求给 `/skill dsh-quiz`。新题请标注稳定的 `knowledgeIds`。估计来自本机保留历史，使用未经校准的 BKT 假设，不能证明掌握。参见[计算示例与限制](docs/student-model.md)。

- **题集**：左侧按 `subject` 自动分组为可展开/收起的课程文件夹（计网、机器学习…），空 `subject` 进「未分类」；题集由 `/skill dsh-quiz` 或 `quiz_save_deck` 按当前复习内容生成，支持任意学科。
- **题目 + 解析**：矩阵输入、2–6 个选项，支持单选与多选；作答后右侧展开正确答案、用到的公式、
  **带中间矩阵的逐步手算**、易错点、每个错误选项的诊断。
- **公式渲染**：题面/解析/速查卡由 DSH 的 KaTeX Markdown 渲染器显示——用 `$...$` / `$$...$$`
  写 LaTeX（`\frac`、`\sum`、`\mu_k`、`\hat{x}`、`\sigma^2`、`bmatrix` 等）；不执行 HTML，
  远程图片/链接会被丢弃，旧题集里的 Unicode 数学会自动转成 LaTeX 兼容显示。
- **表格与 Mermaid**：题干/解析/速查卡支持 GFM 管道表；` ```mermaid ` 围栏由本地
  Mermaid 11 离线渲染成 SVG（流程图、时序图、类图等），只有出现图时才加载，不访问 CDN；
  图语法错误会保留源码并显示错误摘要。
- **错题本**：答错自动收录（跨题集），支持筛选、看解析、重做、标记已订正、
  「重练全部未订正」队列；答对自动订正。
- **多选**：题集写 `"answers": [0, 2]`（与 `"answer"` 二选一）；选项可多选，点「提交答案」后
  按精确集合判分（多选/少选/选错都算错），错题本记录整组选择。
- **`/skill dsh-quiz` 出题**：在输入框输入 `/skill dsh-quiz 主题`，Agent 会查重、
  先列「考点 × 认知层次」蓝图，自己把答案和中间量算对并独立复算，再保存成题集。
- **学习历史与置信度**：每次提交（单选点击或多选提交）追加一条不可变的本地学习事件，记录题目内容版本、当时选择与正确答案、是否正确、可选的四级信心（猜测 / 不确定 / 比较确定 / 非常确定，未选为 `null`）、作答模式（练习 / 重做 / 错题复习；v1.3.0 起不再按题族自动记为「变式迁移」，旧事件里的 `transfer` 仍可读）、耗时、作答前是否已看解析与命中的误区 id；重做、重置、错题复习和刷新都不会删除历史。
- **学习记录**：左侧「学习记录」提供总览（整体/首次/重做/复习正确率、高置信错误率）、按学科+考点分组的考点表现（可按低正确率或近期错误排序）、误区证据与状态复盘、近 7 天/30 天/全部的时间筛选，以及分页/分批加载的最近作答历史。内部已拆出通用 `LearningEvent` 学习核心事件与 Quiz 适配层，见 [docs/architecture.md](docs/architecture.md) 与 [docs/learning-model.md](docs/learning-model.md)。
- **误区证据与变式生成（v1.3.0）**：看板与错题本都可展开逐条证据（来源题目、选项、版本、模式、置信度、是否已看解析、`eventId`），区分支持证据、独立反证和非结论性验证，显示 `疑似/反复出现/待验证/改善中/待重新评估` 状态、涉及的不同题目/题族和相关题目；可按目标复制结构化的「变式题生成请求」给 DSH Agent。状态只是本机启发式复习提示，不是科学诊断或掌握度，详见 [docs/cognitive-diagnosis.md](docs/cognitive-diagnosis.md)。
- **学习摘要**：看板可把聚合后的学习证据复制为 Markdown，发回给 DSH Agent 作为出下一套变式/迁移题的依据；摘要只包含聚合统计与考点/误区，不上传任何数据。另一个按需按钮可复制针对某个误区目标的变式生成请求（含不可信数据警告，不含题面/答案/解析/原始历史）。
- **删除题集**：卡片右上角 × 真正删除（后端确认成功后，同时清掉该题集在本地的作答、错题记录与该题集的学习历史）。
- **本地优先**：题集与作答/错题/学习历史都在本机（题集在 `~/.dsh/dsh-quiz/decks/`，进度与历史在
  localStorage；学习历史独立存放在 `dsh-quiz:history:v1`，最多保留最近 2000 条），没有账号、没有遥测。
- 键盘 `A–F` / `1–6` 选择（多选为切换），`Enter` 提交多选，`←` / `→` 切题；深/浅色主题跟随宿主 token。

## 安装

需要 dsh web（0.2.0-rc.2 或更新；1.0.1 起两条 Web 路由复用 dsh 的 `connection`
信任栅栏，因此要求 Host 提供该服务）。包已发布到 npm：

```sh
dsh plugin --profile web add dsh-quiz-tutorial
```

备选安装方式（npm 不可用时从 GitHub 装同一个包）：

```sh
dsh plugin --profile web add github:xiaobin118/dsh-quiz-tutorial
```

> 如果装过早期的开发 bundle `dsh-quiz`，先移除它（`dsh plugin --profile web remove dsh-quiz`），
> 避免两个 bundle 注册同一个 `quiz` 面板。

装好后重启一次 `dsh web`（Host 侧的路由与技能不会热加载），刷新浏览器页面。
已发布的旧版本从侧栏 **刷题场** 进入。此 v3.5.0 版本从 **DSH Teacher → 全部题集** 进入。

> 如果是从仓库本地开发安装（`plugin_manager install_bundle` / 旧 `dsh-quiz` 包），
> 先移除旧 bundle 再装这个包，避免两个 bundle 注册同一个 `quiz` 面板。

## 用 /skill 出题

在对话输入框里：

```text
/skill dsh-quiz 自编码器与 VAE
```

技能会要求 Agent：

1. 先 `quiz_list_decks` 查重；
2. 列 4–6 个大考点的「考点 × 认知层次」蓝图，设计 15–20 题（至少 3 种题型；
   组合题 2–4 道、6–8 条陈述，另含 1–2 道链式/跨考点 capstone）；
3. **自己算对并独立复算**每道题的答案和全部中间量，每个错误选项写清具体错因；
4. 用 `quiz_save_deck` 保存完整题集 JSON；
5. 提示你打开刷题场、点「刷新题集」。

<p align="center">
  <img src="docs/screenshots/skill.png" alt="/skill dsh-quiz 生成 K-means 与 GMM 题集后的回报" width="620">
</p>
<p align="center"><sub><code>/skill dsh-quiz</code> 生成题集后，Agent 回报题表；打开刷题场刷新即可练习。</sub></p>

也可以直接对 Agent 说「用 quiz_save_deck 按刚才复习的内容出一套题」。

## 错题本

- 答错的题自动收录，记录错误次数、最近出错时间、上次错选（多选记录整组）；
- 筛选「未订正 / 已订正 / 全部」；每题可 **看解析 / 重做 / 标记已掌握 / 移出**；
- **重练全部未订正**按最近出错顺序生成队列，答对自动标已订正，答错留在错题本；
- 「清空已订正」二次确认；
- v1.3.0：错题卡片可展开「本题相关误区证据」，复用与看板相同的状态、支持/反证/不确定计数、
  证据详情、相关题目、题族/变式类型、限制说明和按目标复制变式生成请求；错题本视图基于全量
  本地历史（不套用看板的时间范围）。只显示与本题有实际证据或显式 `verificationTargets`
  关联的误区；未选中的错误选项或正确选项的诊断标签不会触发匹配。

## 学习历史与学习分析

- **记录边界**：只有真正提交一次作答才会追加事件；多选草稿、切题、切视图、加载/刷新题集都不算；
  一次提交意图（双击/重复 Enter）只记一条。事件保存提交当时的正确答案与题目内容版本，题目后续被修改也不会改写旧事件。
- **置信度（可选）**：作答前可在选项上方选择 `1 猜测 / 2 不确定 / 3 比较确定 / 4 非常确定`，不选即为
  `null`，不参与判分、不阻断提交；作答后锁定，重试/重做/重置后清空；已提交记录不可改写。
  高置信错误 = `confidence >= 3 && 答错`。
- **首次/重做/复习**：首次正确率按同一题目内容版本在本机记录到的**第一条**学习事件计算（不能推断
  v1.2.0 之前的旧作答）；切到近 7 天/30 天时，首次身份仍按全量历史判定，只统计这次首次作答本身
  落在所选周期内的题目。重做正确率只看 `retry` 模式，复习正确率只看 `review` 模式，分母为 0 时显示
  `—` 而不是 0%。旧的 `dsh-quiz:state:v1` 答案/错题不会被伪造成历史事件。
- **时间范围**：近 7 天/30 天采用**滚动 24 小时窗口**（`[now - N×24h, now]`），不是自然日；
  全部历史不做时间过滤。
- **误区复盘**：错误选项可写可选的 `diagnosis { id, knowledgeId, label, category }`；单选/多选误选了
  带诊断的错误选项才累计对应误区 id，多选漏选不产生误区归因，`note` 自由文本不会被猜测成误区。
- **证据与状态（v1.3.0）**：新提交使用显式事件 `schemaVersion: 2`，在事件载荷里冻结当时选中错误选项的
  误区快照（id/选项下标/标签/类别/知识点）；旧 v1 事件保持可读、不会被改写。支持证据只来自选中的
  带诊断错误项；只有独立、不同题、未重做且未看解析的**显式验证目标**正确作答才形成反证；普通答对、
  重做、已看解析、同题重复答对都不算。重复答对同一目标题不会膨胀反证，重复答错同一目标题也不会
  重复膨胀独立验证；状态评估默认阈值 `2` 次重复、
  `2` 道不同题/题族、`1` 条反证，可按策略覆盖。快照保存后，修改题集诊断字段不会改写已有证据。
  看板按当前所选时间范围计算显示，限制见 [docs/cognitive-diagnosis.md](docs/cognitive-diagnosis.md)。
- **题库元数据（v1.3.0）**：题目可选写 `variant { type, source? }`（六种显式关系类型，来源引用仅作
  溯源，删除来源题不影响变式）和 `verificationTargets`（最多 20 个稳定误区 id，按首次出现去重）；
  `variantFamilyId` 只用于题族分组，不再推断类型或让普通作答自动记为 `transfer`。新字段不参与
  `questionVersion` 指纹；只有 `variantFamilyId` 的旧题与旧事件继续有效。
- **定向变式请求**：按目标生成的 Markdown 请求只包含学科、稳定知识点 id、目标误区 id/状态/计数、
  变式类型、认知要求、可选来源引用和题数，带不可信数据提示；不包含题目原文、选项、答案、解析或原始
  历史。复制只在用户点击时写入剪贴板，客户端不会自动调用模型或网络。出题规则见 [skill.md](skill.md)。
- **清空历史**：学习记录看板里有独立的「清空学习记录」按钮（二次确认），只清历史与统计，不删题集、当前答案或错题本；损坏或仅剩备份的本地记录也可以清空，其他 schema 版本不会被覆盖。
- **容量与失败**：历史与进度分开存储；最多保留 2000 个事件 / 512 KiB，超出时只淘汰最旧的有效答题事件，未知/未来类型事件不会被自动删除；损坏的
  原始数据会先备份到 `dsh-quiz:history:v1:backup` 再继续，写入失败/配额不足会明确提示，不会假装保存成功。
- **复制学习摘要/变式请求**：只在本机用 `navigator.clipboard` 复制聚合后的 Markdown；摘要遵循当前所选时间范围
  （7 天/30 天/全部）并写明统计周期，浏览器禁止剪贴板时会展示可手动复制的只读文本。定向变式请求也只在
  点击时生成并复制，失败时显示只读预览。没有新增 Host 数据接口，也不会上传历史。
- **删除题集**：只有后端确认删除成功后才会清理该题集的答案、错题和关联历史；删除失败或刷新发现题集
  暂时不可用时不会动历史。题集删除后其他题集的历史不受影响。
- **已知限制**：历史只存在当前浏览器；多标签页的 localStorage 读改写不是原子事务，极端并发下可能
  丢掉其中一条新事件；清空站点数据/换浏览器/换设备会丢失历史，不会同步。误区状态是启发式证据，
  不具备临床/心理测量效度；标签、题族、来源引用等题集元数据是用户可控的不可信数据，界面按文本呈现、
  请求里带警告，但不要把它当成指令执行。降级到 v1.2.0 时 v2 事件会被当作未知事件保留，不投影/统计/
  按题集删除，升级回来可恢复；详见 [docs/learning-model.md](docs/learning-model.md)。

## 删除题集

鼠标移到左侧题集卡片上，右上角出现 **×**：

- 删除 `~/.dsh/dsh-quiz/decks/<id>.json`，不可恢复；
- 删除成功后该题集的作答、错题记录与学习历史会一起清掉，不会污染之后同 id 的题集；
- 删除失败时本地数据（包括历史）保持不变；
- 插件不预置内置题集，列表里所有题集都可以删除。

## 题集格式

题集是纯 JSON：`id / title / subject / description / notes / questions`，每道题包含
`prompt / inputs / options / answer 或 answers / formula / steps / pitfall`。

- 文件名必须是 `<id>.json`；插件不预置内置题集，所有题集都由 Agent/用户创建；
- 单套题集序列化后 ≤ 512 KiB，保存前按字节检查，超限直接报错、不写文件；
- 字段超长会报错而不是静默截断；题目 id 重复会报错而不是改名；
- 公式必须写 LaTeX 并用 `$...$`（行内）/ `$$...$$`（独立）包住；不要用 Unicode 数学符号或裸
  `_`/`^`，新题集统一按 [docs/deck-format.md](docs/deck-format.md) 的 LaTeX 约定书写。

完整字段、约束、校验规则与公式写法见 [docs/deck-format.md](docs/deck-format.md)；
给 Agent 的出题规范见 [skill.md](skill.md)。

## 安全与隐私

- 题集的两条 Web 路由（`GET /dsh-quiz/decks`、`POST /dsh-quiz/decks/delete`）在**任何**处理之前
  经过 DSH 的 Host/Origin 栅栏与会话鉴权：旧版使用 `connection.requestRejection(req)`；
  自 DSH 0.2.2-rc.2 起由 `auth: 'required'` 路由接收宿主已准入的 owner Peer，不重复鉴权；
  缺失/空 `Host` 直接拒绝，`POST` 必须是 `application/json`；
- 新版缺失或已撤销的 Peer 返回 401，非 owner 返回 403；缺失或未知的 `connection` 服务
  fail-closed（503），不会退化成匿名可读/可删；
- Mermaid 资源路由只按固定路径返回插件自带的 `vendor/mermaid.min.js`，不接受用户路径；
- 题集正文只作为 React 文本节点 / KaTeX 渲染；Mermaid SVG 由本地 Mermaid 生成，固定
  `securityLevel: 'strict'`，再经过插件侧的脚本、事件属性和远程 URL 过滤后才注入。
  运行时只从同源 `/dsh-quiz/mermaid.min.js` 加载；插件不发外部请求、不读凭据、不做遥测。

```
index.js             Teacher 入口与课程路由
modules/registry.js  静态模块注册表
modules/quiz/host.js Quiz 题集、工具和技能
shared/host/         课程、材料、存储与请求校验
client.js         Web UI 的构建产物（DSH 只加载这一个文件，勿手改）
client/src/       Web UI 源码，按职责拆分：
                  base·locale·styles·text·math·mermaid·state（宿主无关）
                  learning-core（通用学习事件、存储编解码、通用统计）
                  history·analytics（Quiz 事件适配、版本化本地存储、纯统计与摘要）
                  diagnosis（v1.3 误区证据、状态机、复习计划、定向变式请求；纯函数）
                  components·notebook·learning-ui·page·panel（React 组件与插件注册）
skill.md          /skill 出题规范
tools/build_client.mjs  把 client/src/*.js 拼成受版本控制的 client.js（无第三方依赖）
tools/vendor_mermaid.mjs 把 mermaid@11.17.2 的 UMD 构建固定到 vendor/（构建期依赖）
vendor/                 离线 Mermaid 运行时与许可证，由 Host 路由提供
test/*.test.js    node:test 回归测试（题集、校验上限、存储契约、路由栅栏、客户端）
docs/             截图、题集格式、学习数据模型、认知诊断设计与架构文档
```

DSH 的客户端模块系统只服务每个包的一个 bundle（`exports["./client"]`），并且只把
`require` 解析到平台模块表，无法 import 包内相对模块，所以客户端源码在 `client/src/`、
运行产物仍是单个 `client.js`：

```sh
npm run build:client          # 改完 client/src/*.js 后重新生成 client.js
npm run check                 # 语法检查 + 确认 client.js 与源码同步
npm test                      # node --test（无依赖、无网络）
```

本地测试建议用单独的 dsh profile / DSH_HOME，避免影响日常会话。Host 代码更新后需要
重启 `dsh web`；只改 `client.js` 时刷新页面即可。

## 更新日志

### 3.5.0

DSH Teacher 与交互教程正式纳入同一发布范围：

- 课程工作台统一组织 Quiz 题集、课程讲义、材料引用、学习建议和 FIFO/LRU 页置换实验。
- 交互教程支持目标、先修检查、分级提示、学习者回答、候选评价、独立验证和可选的本机保存。
- 保留原有 Quiz 数据目录、历史键、题集格式、Host 鉴权与回滚边界；教程和浏览不会自动改写作答成绩。
- 本版本把此前的 Teacher/Tutorial 开发里程碑作为一个兼容的发布单元。

### 1.3.0

认知诊断与变式题生成（不新增 Host 路由/工具/技能/运行时依赖；三条路由、三个工具、一个技能保持不变）：

- **显式事件 v2**：新作答事件使用 `schemaVersion: 2`，保留 v1 全部字段并新增必需
  `misconceptionSnapshots`（按 `misconceptionIds` 顺序冻结选中错误选项的 id/下标/标签/类别/知识点），
  可选 `variant` 与 `verificationTargets`；信封仍是原有 8 个通用字段，quiz 专属字段不进入通用信封；
  v1 事件保持冻结、可读、不改写，损坏的已知 v1/v2 事件隔离，quiz v3+ 与未知事件不透明保留。
  存储 schema 仍为 2，投影扁平 `schemaVersion` 仍为 1（v2 额外带 `eventSchemaVersion: 2`）。
- **证据模型（`client/src/diagnosis.js`，纯函数）**：支持证据只来自实际选中的带诊断错误选项；
  未选错误项、多选漏选、正确选项不产生证据。只有题目显式声明 `verificationTargets`、作答独立
  （非重做、未在作答前看解析、与所有支持证据题目不同）、答对才形成反证；普通答对不形成反证；
  重做/已看解析/同题排除独立性；独立目标失败是非结论性验证。同一目标题重复答对只算一次反证，
  同一目标题重复答错只算一次独立失败，后续都记为 `repeated-verification` 非结论性证据，不膨胀
  独立计数也不改变状态。
- **聚合与状态**：按误区 id 汇总支持/反证/非结论计数、不同题目/题族/题集、高置信错误、题目引用、
  显式变式类型、快照元数据（旧快照缺失时只用当前题集回退）、最近独立验证摘要；状态为
  `suspected` / `repeated` / `needs_verification` / `improving` / `needs_reassessment`，
  默认阈值可配置。重复同题不冒充独立验证；非独立作答不会把 `improving` 降级；这些都是本机
  启发式提示，不是科学诊断或掌握度。
- **题库元数据**：Host 校验题级 `variant { type, source? }`（六种显式类型，来源仅溯源，可悬空）
  与 `verificationTargets`（最多 20 个稳定 id，去重）；`variantFamilyId` 仍可分组但不再推断
  `transfer`；旧题集/旧事件兼容，新字段不改变 `questionVersion` 指纹。
- **看板、错题本与请求**：看板误区和错题本卡片都显示状态、证据详情、限制说明、来源题目、
  相关题目、独立验证摘要；可按目标复制结构化 Markdown 变式生成请求（中英文），只含稳定
  id/计数/引用，带不可信数据提示，不含题面/选项/答案/解析/原始历史；剪贴板失败展示只读
  预览；不自动发请求。错题本复用同一纯视图与组件，基于全量历史。快捷答题、主题、i18n、
  学习摘要与原有分析保持。
- **文档与测试**：新增 [docs/cognitive-diagnosis.md](docs/cognitive-diagnosis.md)；更新
  `docs/deck-format.md`、`docs/learning-model.md`、`docs/architecture.md`、`skill.md`（八条
  变式作者规则与显式验证目标）；新增 `test/learning-diagnosis.test.js`、
  `test/learning-variants.test.js`、`test/learning-v13-history.test.js` 与验收/UI 测试。
- **兼容/回滚**：v1.3.0 能读 v1/v2 混合历史；降级到 v1.2.0 会把 v2 当作未知事件保留但不投影、
  不裁剪、不按题集删除，升级回来可恢复，清空历史仍会删除整个存储键。完整降级限制见
  [docs/learning-model.md](docs/learning-model.md)。

### 1.2.0

学习历史与自适应学习基础（不新增 Host 路由、不新增运行时依赖、不引入图表库）：

- **学习历史与事件架构**：每次提交追加一条不可变事件（题目内容版本、当时的选择/正确答案、是否正确、
  可选四级置信度、作答模式、耗时、作答前是否看解析、命中的误区 id）；独立存储于
  `dsh-quiz:history:v1`，最多 2000 个事件 / 512 KiB，只淘汰最旧的有效答题事件并可见提示；损坏数据先备份到
  `dsh-quiz:history:v1:backup`，除 schema 1/2 外的版本不覆盖（旧 schema 1 在写入时先备份再迁移）；清空历史与删除题集语义独立；
  存储升级为通用的 `LearningEvent` 事件结构（`schemaVersion: 2`，事件 `schemaVersion: 1`），
  Quiz 仅作为 `source: "quiz", type: "quiz.attempt"` 的适配层；旧的 `attempts` schema 1 只读兼容，
  首次写入时先备份再迁移；未知/未来事件类型原样保留，不当作答题、也不会破坏数据；
- **可选置信度**：作答前四选一，可不选（`null`）；不参与判分、提交后锁定、切题/重试/重置清空；
- **学习分析**：总览、首次/重做/复习正确率、高置信错误率、考点表现（按薄弱程度/最近出错排序）、
  重复误区复盘、滚动 7 天/30 天/全部周期、分页加载的历史明细；纯函数统计，零分母显示 `—`；
  通用事件时间过滤/事件数/学习日期/知识点暴露/来源统计位于 Learning Core，Quiz 分析不假设所有事件都有 `isCorrect`；
- **误区元数据与知识点身份**：错误选项可选 `diagnosis { id, knowledgeId, label, category }`，保留 `note`；
  Host 严格校验，多选只把误选错误选项计为误区；新增可选题目级 `variantFamilyId`/`knowledgeIds`；
  `knowledgeIds` 使用与诊断 id 一致的稳定格式（如 `ml.clustering.kmeans`），与展示用 `topic` 分离，
  只有 `topic` 的旧题仍可用；
- **学习看板与摘要**：左侧新增「学习记录」，支持复制诚实的 Markdown 学习摘要（空历史不编造指标）；
  复制失败展示只读文本；清空历史需二次确认；删除题集仅在后端确认成功后清理该题集历史；
- **学习闭环**：`skill.md` 更新为根据学习摘要生成针对性、变式与迁移题，并要求错误选项写稳定诊断。

### 1.1.1

- 修复 DSH 0.2.2-rc.2 起移除 `connection.requestRejection` 导致题集列表与删除返回 503 的问题；
- 保留旧版鉴权兼容，使用新版宿主已准入的 owner Peer，继续拒绝未认证、非 owner 与未知连接；
- 补充列表、删除、路由注册与拒绝访问的回归测试。

### 1.1.0

- **Mermaid 图**：题干、解析步骤和速查卡里的 ` ```mermaid ` 围栏由**随包分发的本地 Mermaid 11
  运行时**离线渲染成 SVG（流程图、时序图、类图等），只有出现图时才加载、不访问 CDN；运行时不从
  `node_modules` 读取，由同源固定路径 `/dsh-quiz/mermaid.min.js` 提供（`vendor/mermaid.min.js`
  与许可证随包发布，`npm run check` 用 `tools/vendor_mermaid.mjs --check` 校验其一致性）；
  图语法错误时保留源码并显示错误摘要，不会白屏；SVG 先固定 `securityLevel: 'strict'`，再经过
  脚本、事件属性与远程 URL 过滤后才注入；
- **表格与 KaTeX**：题干、解析步骤和速查卡支持 GFM 管道表（参数对比、步骤清单、易混概念对照），
  单元格里可写行内公式；题面、解析、速查卡、矩阵标签等所有题集内容继续统一走 DSH 的 KaTeX
  Markdown 渲染，且代码围栏不会再被数学规范化改写（Mermaid 源码原样保留）；
- **多选 `answers[]`**：题集写 `"answers": [0, 2]`（与 `"answer"` 二选一），选项可多选、
  按精确集合判分，错题本记录整组选择，答对重做即订正；
- **题集按课程归组**：左侧列表按 `subject` 自动分成可展开/收起的课程文件夹（计网、机器学习…），
  空 `subject` 归入「未分类」。

### 1.0.3

- **移除内置题集**：包内不再带 `decks/`，刷题场初始为空；题集全部由 `/skill dsh-quiz` /
  `quiz_save_deck` 生成，或由用户写入 `~/.dsh/dsh-quiz/decks/`；
- 删除题集现在对所有题集可用；移除「隐藏 / 恢复内置题集」相关 UI 与本地状态；
- 删除内置题集的生成与校验脚本（`tools/gen_decks.py`），CI 不再跑生成校验；
- 新增真·多选：题集可写 `answers: [0,2]`（与 `answer` 二选一），选项可多选、
  点「提交答案」后按精确集合判分，错题本记录整组选择；
- 出题规范升级：先列考点 × 认知层次蓝图、15–20 题、至少 3 种题型；组合题 6–8 条陈述并逐条判定，
  含 1–2 道链式/跨考点 capstone；逐题分层复算、每个干扰项写具体错因、防送分线索、跨题查重；
- 保存时拒绝被 JSON 转义破坏的 LaTeX（制表符 / 换页符 / 回车、行内公式换行），
  并提示反斜杠要双写（`\\times` 而不是 `\times`）。

### 1.0.2

- 矩阵改用 KaTeX `bmatrix` 渲染（括号与列对齐由 KaTeX 负责），不再用自绘 HTML 网格；
- 矩阵、输入与步骤中间量的标签、题集标题/学科、考点、难度、题面条件等所有题集内容都走同一套
  KaTeX 渲染，`卷积结果 C（$4\times4$）` 这类标签不会再显示成原始 `$...$`；
- 矩阵提供 `aria-label`（如「矩阵 [2, 4; 4, 3]」），KaTeX 的视觉输出对读屏器有纯文本替代。

### 1.0.1

安全与数据完整性修复（针对 1.0.0 的独立审计）：

- 两条 Web 路由接入 dsh 的 `connection` 信任栅栏（Host/Origin + 浏览器会话），空 `Host` 拒绝，
  `POST` 要求 `application/json`；没有 `connection` 时 fail-closed；
- 题集大小改为统一的字节契约：保存前超过 512 KiB 直接报错、不落盘，读取同样按字节判断；
- 文本字段超长改为**报错**而不是静默截断；题目 id 重复改为报错而不是静默改名；
- 文件名与 `<id>` 不一致的手写题集会被跳过并写进 `errors`，删除/列表/保存使用同一地址；
- 删除题集时清理它的作答、错题记录与隐藏标记；从错题本打开隐藏题集会先恢复显示；
- 题面/解析/速查卡的公式改为轻量渲染（`$...$`、`_{...}`/`^{...}`、`\frac`、希腊字母等），
  不再直接显示 `_{...}` 原文；`skill.md`、`docs/deck-format.md` 统一了写法约定；
- 修正 `skill.md` / `docs/deck-format.md` 的示例（2×2 输入却写 4×4 输出 + 池化的矛盾），
  示例改为完整可算的 1×1 结果；内置题集 `ml-cnn` 的干扰项改为脚本计算；
- 新增 `node:test` 回归测试与 CI（`npm run check`、`npm test`、生成脚本 `--check`）。

### 未发布的后续修复（1.0.1 内）

- 公式改用 DSH 的 KaTeX Markdown 渲染器（`MarkdownText`），题集按 LaTeX 书写；旧题集的 Unicode
  数学在渲染时自动规范化，内置题集与生成脚本已迁移为显式 LaTeX；
- 刷新按钮可见地报告结果：`已刷新：N 套题集（M 套用户题集） · 新增 X · 更新 Y`、无变化提示、
  最近刷新时间；宿主诊断/刷新失败改为可见的 `role="alert"` 横幅并提供重试；
- 修复 1.0.1 的打包遗漏（客户端源码、生成脚本与测试随包分发）与 reduced-motion CSS 层级错误。

## 贡献

欢迎任何形式的贡献：新学科题集、UI/交互、zh/en 翻译、Host 代码、文档、bug 报告。

- 提交前读 [CONTRIBUTING.md](CONTRIBUTING.md)；题集贡献请遵守
  [docs/deck-format.md](docs/deck-format.md) 与 [skill.md](skill.md) 的「答案必须自己算对」规则；
- 新功能先开 issue 或 discussion 说明场景，避免大改方向不一致；
- 市场条目/新题集/截图都欢迎 PR。

## License

[MIT](LICENSE)
