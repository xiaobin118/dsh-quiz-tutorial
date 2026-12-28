# Integrated Teacher implementation plan

**Goal** [Issue #13 §11](https://github.com/xiaobin118/dsh-quiz-tutorial/issues/13)。把学习者选定的课程目标、先修、教程、讲义、实验、独立测验、证据和复习建议串成可退出的日常流程。

**Architecture** 课程首页按课程和目标读取同一份本机快照。选择仅属本次页面。按已验证策略解释建议，手动阅读、课程计划和 Quiz 独立可用。已有教程承载讲义预览与临时实验。无新存储、事件、工具或依赖。React、Node、Edge、Windows 与 WSL。

- [x] 核对旧 Teacher 快捷入口的损坏数据降级和题目版本绑定。
- [x] 接入原文核对、TLB 讲解与嵌套实验，复查返回后的材料和权限。
- [x] 接入 CourseJourney、单目标建议、可追踪证据及到期复习，确认课程切换和过时选择隔离。
- [x] 交付维护文档、分发清单守卫与可重放路径验证。独立复审后复验。
- [x] 以模拟宿主和真实浏览器验收完整路径。分别记录生产宿主、发布和维护者审批状态。
