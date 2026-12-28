# Personalized Curriculum Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development for independent implementation and review. Steps use checkbox syntax.

**Goal** 在用户给定的时间内，按真实知识图和当前证据选择可执行任务，可调整、跳过、暂停和撤回。

**Architecture** 按课程持久化用户明确编辑的目标及关系。用当前目录、知识图、学习档案和时间重新生成建议。每天的建议只读，手动顺序独立于排序建议。活动状态与知识估计分别展示。

**Tech Stack** Node.js 22+、React、浏览器 Web Locks。保持静态注册表和零新增运行时依赖。

**Spec** [Issue #13 §6](https://github.com/xiaobin118/dsh-quiz-tutorial/issues/13) 与 [证据契约](../../learning-memory.md)。

## Global Constraints

用户对学习活动保有最终决定权。每课最多 24 个目标和 48 条关系，时间预算 5–480 分钟。默认不创建计划。禁止把点击、活动完成或模型反馈当作判分。禁止自动导入模型建议。无提醒和网络模型接口。

## Review Focus

1. 同名技能出现在另一课程时，不引入其他课的题目、记忆或目标。
2. 前置图变更、循环或冲突时说明原因，软关系不能升级为先修边。
3. 跳过熟悉内容、人工重排与撤回后，其他活动进度保持不变。
4. 其他标签页修改后拒绝陈旧写入，额度不足时保留 Quiz 与课程计划。
5. 没有验证题或材料已移除时不得跳转到另一个题目或未授权材料。

## Tasks

- [x] test/curriculum-state.test.js 与 client/src/curriculum-state.js 验证 emptyCurriculum、validCurriculum 和 changeCurriculum，固定 revision、合法状态、单步撤回和手动排序。
- [x] test/curriculum-store.test.js 与 client/src/curriculum-store.js 验证 readCurriculum 和 commitCurriculum，显式提交、按课删除、锁与降级。history.js 保护共享配额。
- [x] test/curriculum-selector.test.js 与 client/src/curriculum-selector.js 验证 buildDailyCurriculum 使用完整课程内证据、现有图和时间预算，分别返回手动顺序 items 与建议 daily。
- [x] client/src/curriculum-page.js 接入课程和活动入口。人工输入方案，逐项审阅目标或关系，按课跳转并复查独立题。注册模块、打包清单和双语布局。
- [x] 从 OS 或 CS336 实测进入先修、教程、验证、复习。独立复审。npm run build:client、npm run verify、npm pack --dry-run、git diff --check 通过后单独提交，再核实远程基线及已有 PR。
