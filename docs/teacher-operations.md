# DSH Teacher 维护、升级与回滚

v3.0 是集成里程碑。安装包标识仍为 `dsh-quiz-tutorial`，面板 ID 为 `quiz`。记录候选提交、归档校验值和实际 Host 版本，不能仅凭版本号区分同版本的不同开发构建。正式发布由维护者决定。

## 运行边界

```mermaid
flowchart TB
  subgraph host["DSH Host"]
    R["模块注册表"] --> Q["Quiz 路由、工具和技能"]
    R --> H["课程目录和讲义引用"]
    R --> S["dsh-teacher 技能"]
    Q <--> D["本机题集"]
    H <--> C["课程 JSON"]
    H --> M["授权材料，只读"]
  end
  subgraph web["浏览器"]
    W["课程与目标"] --> T["教程与实验"]
    W --> B["Quiz 独立验证"]
    T --> B
    B --> E["Quiz 学习事件"]
    T --> F["自愿保存的教程记录"]
    F --> A["按来源汇总的档案"]
    E --> A
    E --> J["学生模型与间隔复习"]
    A --> P["课程计划和教学建议"]
    J --> P
    P --> W
  end
  H -->|"受保护的目录与引文"| W
  Q -->|"题集"| B
  T -.->|"学习者预览后手动转交"| S
```

Host 和构建脚本共用 `modules/registry.js`。浏览器从 `client.js` 加载静态模块。Quiz 持有三个工具 `quiz_list_decks`、`quiz_save_deck`、`quiz_delete_deck` 和技能 `dsh-quiz`。教程注册 `dsh-teacher`。实验、档案、计划及建议没有独立工具。

- 数据路由为 `GET /dsh-quiz/decks`、`POST /dsh-quiz/decks/delete`、`GET /dsh-teacher/courses`、`POST /dsh-teacher/courses/create` 和 `POST /dsh-teacher/notes/citation`。需要 Host 的连接权限检查。本地 Mermaid 脚本是公开静态资产。
- 浏览器没有自动调用模型或保存聊天的通道。手动复制与粘贴可能在剪贴板、系统同步服务、外部会话中留下副本。盲审分离输入，不能证明两次回复来自独立模型。实验代码由学习者在个人环境自行审阅和运行。
- 阅读[架构说明](architecture.md)、[课程授权](course-files.md)、[题集契约](deck-format.md)与[学习事件契约](learning-model.md)。模型只使用可重放的证据，学习档案按**当前**题集归属重算。更换课程归属后应重新核对跨课知识点。

## 备份清单

Host 默认以 `DSH_HOME` 或用户目录下的 `.dsh` 为数据根。只备份已授权的题集目录 `dsh-quiz/decks`、课程目录 `dsh-teacher/courses` 与必要的材料版本。材料根可在这些目录之外，恢复到另一台机器时逐项复核路径、权限、文件内容和摘要。避免归档整份 Host 配置或凭据。

浏览器数据按浏览器配置与来源隔离，协议、主机名或端口变化都可能导致读到空记录。关闭其他写入标签页，在原来源仅保留下表键的原始字符串与缺失状态。记录时间、来源与备份范围，保存在受保护的本机位置。不要把这些内容上传到 Issue、PR 或诊断日志。

| localStorage 键 | 内容与限制 |
| --- | --- |
| `dsh-quiz:state:v1` | 作答进度和错题，与事件分开写入 |
| `dsh-quiz:folders:v1` | 学科文件夹折叠状态 |
| `dsh-quiz:history:v1` | 当前存储封装为 schema 2，上限 2,000 条或 512 KiB |
| `dsh-quiz:history:v1:backup` | 旧值或异常记录写入前的保护副本，后续写入可能更新 |
| `dsh-teacher:activeCourse` | 当前课程 ID |
| `dsh-teacher:tutorial:v1` | 已选择保存的会话与活动，32 个会话、512 条事件、256 KiB |
| `dsh-teacher:memory:v1` | 自行声明的目标和兴趣，64 门课、64 KiB |
| `dsh-teacher:curriculum:v1` | 每课计划和一步撤销快照，32 门课、256 KiB |
| `dsh-teacher:policy:v1` | 自愿保存的决策与自报结果，32 门课、每课 32 条、总计 256 KiB |
| `dsh-teacher:autonomy:v1` | 可停用的教学偏好，64 门课、32 KiB |

[学习档案导出](learning-memory.md)默认只含本课汇总，可选择附上目标和兴趣。[教程导出](tutorial.md)只含已保存的当前会话及其已识别事件。两者都无法完整恢复浏览器数据。实验输入、情境反馈和未保存教程离开即失，[出题评审](peer-review.md)只能在同一课程以未过期恢复文本重放手动流程。插件没有整站导入功能。

## 安装、升级、回退

1. 先在隔离的 DSH 测试配置和浏览器配置中安装已知可用旧包。准备合成题集、两门课及明确授权的短材料。记录 Host、Node、浏览器、系统和文件系统版本。确认课程目录支持硬链接。保留旧包和升级前的数据副本。
2. [README 安装说明](../README.md#安装)中的 npm 命令安装已发布版本。候选验证应选取本次提交打包的归档，按对应 DSH 版本支持的本地插件安装流程加载。只激活一个拥有 `quiz` 面板的包。重启 `dsh web`，刷新页面，核对 Host、客户端和技能属于同一构建。
3. 首次先只读核对旧题集、错题、进度和历史。打开课程不会迁移旧题集。历史 schema 1 可读，首次需要写入的追加或题集清理可能在备份后转换到 schema 2。未来存储版本应保留原值。合法未来事件作为不透明数据保留。查看或导出后再处理异常数据，切勿用清空历史测试恢复能力。
4. 若出现数据缺失、越权、错误推荐或新旧界面混用，停止写入。先核对来源、当前课程、Host 数据根和已启用的包。保留故障现场副本，关闭新旧页面，切回记录的旧包并重启 Host。旧客户端可能忽略新字段，避免用它重存新题集。保留未知键，禁止清空站点数据。
5. 如需恢复升级前数据，先在隔离副本中按上表逐项复原并验证。在替换任何个人数据前取得所有者确认并保留升级后的新增记录。核对题集 ID、答题计数、错题、事件版本和课程归属，再用当前构建重开，确认旧客户端未改写新增数据。

## 可复现验证

在候选源码根目录使用与 CI 一致的 Node 22。日常验证使用随包提供的 Mermaid 资源，重新生成资源才需要开发依赖。先验证原构建以发现过期文件。

```sh
git status --short
git branch --show-current
git log -1 --oneline
node --version
npm --version
npm run verify
npm run build:client
npm run verify
npm pack --dry-run --json
git diff --check
```

在独立临时目录存放 `npm pack` 生成的归档，解开到空目录，在解出的 `package` 内运行 `npm run verify`。不依赖 Git、外部网络或现有学习记录。确认没有打包课程、题集、私有材料或凭据。不要直接执行来自测试材料或模型回复的命令。

| 排查范围 | 独立运行 |
| --- | --- |
| 包内容、路由、锁与注册 | `node --test "test/teacher*.test.js" test/routes.test.js` |
| 旧记录与独立证据 | `node --test test/history.test.js test/learning-migration.test.js test/student-replay.test.js test/review-scheduler.test.js` |
| 讲义、教程与档案 | `node --test test/teacher-notes.test.js "test/tutorial*.test.js" "test/memory*.test.js"` |
| 计划、教学策略和偏好 | `node --test "test/curriculum*.test.js" "test/policy*.test.js" "test/autonomy*.test.js" test/scene-page.test.js` |
| 引导实验与评审 | `node --test test/lab-catalogue.test.js "test/tlb*.test.js" test/coding-page.test.js "test/peer*.test.js"` |

### 真实宿主验收矩阵

下列项目由维护者在目标 DSH 版本上逐项记录。Windows、WSL Ubuntu 和原生 Linux 分列，标明通过、失败或未测及对应构建。自动测试与模拟 Host 结果不能替代这些记录。

| 场景 | 通过条件 |
| --- | --- |
| 初装、升级与降级 | 一个面板、两个技能、三个工具，旧用户可从全部题集进入，无需先建课程，回退后保留新数据 |
| 新目标与先修缺口 | 创建 OS 课程并选择含先修的目标，查看建议、原因和替代路径，缺题、缺图、循环时可退出或换目标 |
| 教程、资料及答错 | 校验原文行范围，提交错误推理，拒绝或修订评价。撤销授权、改变材料或断开连接后不能依旧定位继续取文 |
| 实验和验证 | TLB 单步、回退、核验及编程自报不会增添独立作答，独立变式提交只记录一次 |
| 跨课、重启与复习 | 两课同名技能按课隔离。重启恢复已保存教程，核对到期时间和建议，复习不重复使用已见题 |
| 记录控制与容量 | 停用偏好、删除本课声明、撤回决策反馈，不影响其他课。测试配额失败、同时修改和未知版本，无 Web Locks 时单标签操作 |
| 离线、权限及界面 | 已加载页面中的本地实验可操作。Host 不可用时显示错误或安全降级，无自动外发。复核中英、深浅色、320/390 像素及桌面键盘路径 |
| 分阶段评审 | 在新对话单独求解，复算错误、过期回复或错题评审不能获准。测试取消、恢复和明确接受，不改题集或模型 |

### 体积与性能记录

保留 `npm pack --dry-run --json` 的 `entryCount`、`size`、`unpackedSize` 及 `files` 中的 `client.js` 和 `vendor/mermaid.min.js` 字节数。使用相同设备、浏览器、Host、材料和题集，分别在空历史和接近保留上限的合成历史下比较旧包、候选包。分开记录冷启动到可交互、首次打开课程、首次渲染图表、提交到反馈、重开档案所需时间。每组重复五次，报告中位数、最慢一次与失败情况。检查网络面板，确认没有图表时不加载 Mermaid，出现图表才读取同源资源。保留差异原因与复现步骤，出现明显退化时先定位再决定是否发布。

在隔离目录运行 `npm run benchmark:learning`。固定的两组样本分别含 0 和 1240 条合成记录，预热三次后报告九次运行的中位数和最大值。只计历史解析和教学建议计算，时长不作 CI 通过条件。可用同一份脚本对不同构建做对照。

若工作区提示无法保存，请先保留原始进度。已保存的作答历史和工作区答案使用不同的存储键。解决配额或权限问题后可重试保存，重试不会再提交一次答案。遇到未来版本或损坏记录时，临时练习不会覆盖它们。

### WSL 中的独立宿主检查

在 WSL Ubuntu 中使用专用的临时 HOME、DSH_HOME、包缓存和空工作区，不继承个人 API 密钥。先用 `dsh --version` 确定实际版本。本轮使用 DeepSeek Harness 0.4.0-rc.1 和 Linux Node 24.22.3。将 `npm pack` 的归档放在临时目录中，使用该目录内的独立 Web profile。

```sh
dsh plugin --profile web add "$ARCHIVE"
dsh plugin --profile web list --depth 0
dsh web --host 127.0.0.1 --port 33817 --no-open
```

`ARCHIVE` 是要测试的归档绝对路径。只在本机的新浏览器上下文使用启动链接，不要把链接复制进报告。未建立会话时，课程接口应拒绝访问。进入侧栏的 DSH Teacher，使用[课程练习例子](integrated-teacher.md)核对讲义引用、实验和测验。用独立测试数据检查未来格式的进度不显示已答数。以 320 和 390 像素宽度检查题面下沿与解析区上沿互不重叠。停止进程后运行 `dsh plugin --profile web remove dsh-quiz-tutorial`，检查测试 profile，清理专用临时环境。
