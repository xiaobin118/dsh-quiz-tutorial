# DSH Teacher · 刷题场

**中文** · [English](README.en.md)　|　[npm](https://www.npmjs.com/package/dsh-quiz-tutorial) · [安装](#安装) · [课程路线图](#课程路线图) · [开发](#开发) · [MIT](LICENSE)

把刚读完的讲义变成一套能做、能复盘的题。**DSH Teacher** 是 DeepSeek Harness（DSH）的 Web 插件，安装包名为 `dsh-quiz-tutorial`。你可以从一道错题追溯先修知识，在交互教程里解释自己的推理，再用一道新题检验理解。

![刷题场的 K-means 与 GMM 练习。左侧按学科选择题集，中间作答，右侧展开逐步计算与解析。](docs/screenshots/quiz.png)

想在 Codex、Claude Code 或 ChatGPT Desktop 里接续一堂课？请看独立项目 [Teacher](https://github.com/xiaobin118/Teacher)。这里提供 DSH 工作台、题集、实验和可视化图谱。两个项目的学习记录各自保存。

## 安装

需要 DSH Web 0.2.0-rc.2 或更新版本，宿主须提供 `connection` 服务。运行以下命令安装 [npm 发布版](https://www.npmjs.com/package/dsh-quiz-tutorial)：

```sh
dsh plugin --profile web add dsh-quiz-tutorial
```

重启 `dsh web` 并刷新浏览器。侧栏出现 **DSH Teacher** 即可开始。已有题集从 **全部题集** 打开，无需重新生成。

<details>
<summary>从 GitHub 安装或替换早期开发包</summary>

如果以前装过名为 `dsh-quiz` 的开发包，先运行 `dsh plugin --profile web remove dsh-quiz`，避免重复注册 `quiz` 面板。若要使用 GitHub 上的源码，以下命令与 npm 安装二选一。默认分支可能比发布版更新。

```sh
dsh plugin --profile web add github:xiaobin118/dsh-quiz-tutorial
```

</details>

## 做第一套题

**1. 在 DSH 对话里出题。** 可以先贴入复习材料，再输入下面的请求。新安装的题集列表为空，想先逛逛也可以直接打开[示例路线](#课程路线图)。

```text
/skill dsh-quiz 用 3 道题区分 TLB 未命中和缺页。学科填「操作系统」，知识点用 os.tlb。
给出页表项和访问条件，至少一题要求计算物理地址。解析写出每一步，并说明错误选项错在哪里。
```

**2. 保存后到 DSH Teacher → 全部题集 → 刷新题集。** 打开「操作系统」下的新题集。单选点击即提交，多选勾选后点「提交答案」，所选集合必须与答案完全一致。作答前可选填四级信心，不影响判分。

**3. 从错因决定下一步。** 做错的题会进入「错题本」。如果你把 TLB 未命中当成了缺页，先遮住解析，回答这个问题：

> 页表项显示页面已驻留，但 TLB 刚被清空。第一次访问时，处理器需要查什么？还需要从磁盘调页吗？

重做原题能检查订正情况。要验证能否迁移，可以换成一道分析访问轨迹的题：

```text
/skill dsh-quiz 为 os.tlb 出一道独立验证题。这次给出一段程序的访存轨迹和初始页表，
让我判断哪一次访问会触发缺页，并解释为什么。请明确 TLB 容量、替换策略和缺页处理规则。
```

## 课程路线图

打开 **DSH Teacher → 全局知识图谱 → 示例路线**。无需创建课程或调用模型。选择「操作系统」第 5 单元「虚拟内存与地址转换」，再点「TLB 命中与未命中」。

![操作系统示例路线图，按九个单元从整门课程进入具体知识点。](docs/screenshots/course-roadmap.png)

- **追一条先修链。** 从 CSAPP 的「缓存查找、命中与未命中」出发，查看缓存知识如何用于理解 TLB。再看完整学习顺序，另一条分支还需要页表和地址转换。最短路径只回答“这两个点怎么连”。
- **连接自己的课程。** 在「创建课程」中填写名称「操作系统」、ID `os`，匹配学科填 `OS,Operating Systems`。新题集可写 `"courseId": "os"`。旧题集按学科与课程名、别名匹配，原文件保持不变。
- **跨课复习。** 切回「我的课程」，勾选多门课并保存为主题组。共享知识点 ID 和显式先修关系可以跨课连接，标题相同的题不会自动合并。示例路线与个人记录分开，浏览图谱不计分。

[工作台指南](docs/teacher.md) · [知识点标注与路径规则](docs/knowledge-graph.md) · [课程图谱截图](docs/screenshots/course-graph.png)

## 选一种学习方式

| 你想做什么 | 从哪里开始 |
| --- | --- |
| 解释一个卡住的概念 | 在课程里打开[交互教程](docs/tutorial.md)。先回答诊断问题，再选择提示、反例、自我解释或独立验证。 |
| 看一段算法如何运行 | 在[引导实验](docs/guided-labs.md)里预测下一次页表访问，或用同一串访问序列比较 FIFO 与 LRU。 |
| 找出反复犯的错 | 在「学习记录」里区分首次、重做和复习，查看高信心错误。[误区证据与变式生成](docs/cognitive-diagnosis.md)依赖选中的错误选项标注，多选漏选不会自动归因。 |
| 安排明天的复习 | 用[课程计划](docs/curriculum.md)设置目标和时间预算。查看[选题理由](docs/adaptive-selection.md)或[间隔复习](docs/student-model.md)，也可以自行换题。 |
| 怀疑题目有问题 | 标记[题意或答案疑问](docs/item-quality.md)。对支持的地址计算题，可用[出题评审](docs/peer-review.md)比较独立求解与本地复算结果。 |

**把问题交给 Agent 时**，在教程里生成并检查教学请求，主动复制到 DSH 对话，调用 `/skill dsh-teacher`。需要附上自己的回答时再勾选。把返回的 JSON 粘回「审阅评价」，由你确认、修正或拒绝。教程反馈不会写入 Quiz 成绩。学习档案中的估计和建议只基于保留的证据，不能证明已经掌握。

[完整学习示例](docs/integrated-teacher.md) · [学习档案](docs/learning-memory.md) · [学习偏好](docs/autonomy.md) · [教学建议](docs/policy.md)

## 数据、隐私与删除

| 数据 | 保存位置与行为 |
| --- | --- |
| 题集与课程 | DSH 主机的 `$DSH_HOME/dsh-quiz/decks/` 和 `$DSH_HOME/dsh-teacher/courses/`。未设置 `DSH_HOME` 时使用 `~/.dsh`。 |
| 讲义 | 只有在本地课程文件中明确授权的材料才可按行引用。详见[授权与撤销](docs/course-files.md)。 |
| 作答、错题与学习记录 | 保存在当前浏览器，不自动上传或跨设备同步。作答历史和题目评价共用 2,000 条、512 KiB 的上限。清除站点数据前先考虑这些记录。 |
| 教程进度 | 默认临时，刷新前需主动开启本机保存。保存目标、步骤和结构化复核标记，不保留原始回答和评价全文。复制到对话的内容受客户端和模型服务的数据规则约束。 |

**删除题集会删除主机上的 JSON 文件。** 删除后，当前浏览器也会尝试清理该题集的作答、错题和历史。如果只想重新统计，在「全部题集」的学习记录中选择「清空学习记录」，可保留题集、当前作答和错题本。备份主机文件不能备份浏览器记录。

## 编写自己的题集

题集文件名必须为 `<id>.json`，与内容中的 `id` 一致，序列化后最多 **512 KiB**。一道题有 2–6 个选项，下标从 0 开始。单选写 `"answer": 1`，多选写 `"answers": [0, 2]`，二者只用一个。题面与解析支持矩阵、KaTeX 公式、表格和随包提供的 Mermaid 图。

[完整 JSON 示例与校验规则](docs/deck-format.md) · [出题技能](skill.md) · [教学技能](teacher-skill.md)

## 常见问题

- **安装后找不到面板或技能？** 确认安装到了 `web` 配置，重启 Host 后再刷新页面。检查是否同时装了旧开发包。
- **有题集但课程里看不到？** 先去「全部题集」刷新，检查加载错误、`courseId` 和学科别名。归属冲突的题集会留在未归类。
- **图中有目标却没有练习？** 检查先修是否缺失、冲突或成环，以及课程里是否有符合条件的新题。可以先听讲解，再用出题技能补题。

## 开发

使用 Node.js 22+。修改 `client/src/` 后运行 `npm run build:client` 生成 `client.js`。在仓库根目录运行：

```sh
npm run verify
```

该命令检查语法、客户端构建产物和随包提供的 Mermaid，再运行回归测试。用 `node tools/measure_context.mjs` 检查工具说明和请求大小。

[架构](docs/architecture.md) · [升级与回滚](docs/teacher-operations.md) · [贡献指南](CONTRIBUTING.md) · [反馈问题](https://github.com/xiaobin118/dsh-quiz-tutorial/issues)

**版本记录** · [v3.5.0](https://github.com/xiaobin118/dsh-quiz-tutorial/tree/v3.5.0) 将课程工作台、交互教程和全局图谱纳入同一发布包。旧版题集、技能名和工具名继续可用。[历史更新日志（含 1.0.1 的文件与访问控制修复）](https://github.com/xiaobin118/dsh-quiz-tutorial/blob/8ffaa7d9ccfbbad7fe423325a42da79d68695408/README.md#更新日志)
