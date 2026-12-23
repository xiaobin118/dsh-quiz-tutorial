/**
 * dsh-quiz — Client half.  GENERATED FILE — do not edit.
 *
 * Source lives in client/src/*.js (one module per concern):
 *   base.js        routes/keys derived from this script's URL
 *   locale.js      zh/en dictionaries (namespace dsh-quiz)
 *   styles.js      theme-token CSS + injector
 *   text.js        display helpers
 *   math.js        math-lite tokenizer for authored deck prose
 *   state.js       pure answers/mistakes/hidden helpers
 *   learning-core.js general learning events, store codec, general analytics
 *   history.js     quiz event adapter + versioned local history storage
 *   analytics.js   quiz analytics + Markdown summary
 *   mermaid.js     lazy local Mermaid runtime + diagram component
 *   components.js  icons, matrix, options, solution cards, notes
 *   notebook.js    mistake log
 *   learning-ui.js confidence picker, learning dashboard, stats icon
 *   page.js        the stateful QuizPage
 *   panel.js       plugin face (locale/styles/panels)
 *
 * `components`/`notebook`/`page`/`panel` are factory bodies, written with
 * the 4-space factory indent because this script inlines them verbatim.  Edit a
 * source file, then run `npm run build:client`; `npm run check` fails when
 * client.js is stale.  DSH serves this single bundle, so keep it in sync.
 */

/**
 * @module base
 * Runtime addresses and storage keys.  `APP_BASE` is derived from this script's
 * own URL so the routes work under any deployment mount; nothing else in the
 * client depends on the page.
 *
 * Provides: APP_BASE, ENDPOINT, DELETE_ENDPOINT, NS, PANEL_ID, STORAGE_KEY,
 * FOLDER_STORAGE_KEY, HISTORY_KEY, HISTORY_BACKUP_KEY, HISTORY_MAX_ATTEMPTS,
 * HISTORY_MAX_BYTES.
 */

const APP_BASE = (() => {
  try {
    const src = document.currentScript && document.currentScript.src
    if (typeof src === 'string' && src !== '') {
      const url = new URL(src, window.location.href)
      const match = /^(.*)\/plugins\/dsh-quiz-tutorial\/client\.js$/.exec(url.pathname)
      if (match) return match[1]
    }
  } catch {
    /* fall through to root deployment */
  }
  return ''
})()

const ENDPOINT = `${APP_BASE}/dsh-quiz/decks`
const DELETE_ENDPOINT = `${APP_BASE}/dsh-quiz/decks/delete`
const NS = 'dsh-quiz'
const PANEL_ID = 'quiz'
const STORAGE_KEY = 'dsh-quiz:state:v1'
const FOLDER_STORAGE_KEY = 'dsh-quiz:folders:v1'
// v1.2 learning history is an independent, append-only store.  Keep it out of
// STORAGE_KEY so progress writes and history failures cannot corrupt each other.
const HISTORY_KEY = 'dsh-quiz:history:v1'
const HISTORY_BACKUP_KEY = 'dsh-quiz:history:v1:backup'
const HISTORY_MAX_ATTEMPTS = 2000
const HISTORY_MAX_BYTES = 512 * 1024

/**
 * @module locale
 * zh/en dictionaries registered under the `dsh-quiz` namespace.  Every visible
 * string goes through `ctx.locale`; keep both dictionaries in sync.
 *
 * Provides: zh, en.
 */

const zh = {
  'panel.label': '刷题场',
  'app.title': '刷题场',
  'app.subtitle': '按当前复习内容生成题集，逐题手算、即时解析',
  'app.back': '返回对话',
  'app.notebook': '错题本',
  'mistakes.title': '错题本',
  'mistakes.sub': '做错的题会自动收进来；重做答对后自动标记为已订正。',
  'mistakes.openCount': '{n} 道未订正',
  'mistakes.open': '未订正',
  'mistakes.mastered': '已订正',
  'mistakes.total': '共',
  'mistakes.filter.open': '未订正',
  'mistakes.filter.mastered': '已订正',
  'mistakes.filter.all': '全部',
  'mistakes.empty': '错题本还是空的',
  'mistakes.emptyHint': '刷题时答错的题会自动出现在这里。',
  'mistakes.emptyFiltered': '这个筛选下暂时没有题。',
  'mistakes.back': '返回刷题',
  'mistakes.stats': '错题统计',
  'mistakes.reviewAll': '重练全部未订正（{n}）',
  'mistakes.clearMastered': '清空已订正（{n}）',
  'mistakes.clearConfirm': '确定要清空 {n} 道已订正的错题记录吗？',
  'mistakes.explainTitle': '怎么用',
  'mistakes.explainBody': '答错的题自动记录；点「重做」会清掉这道题的原答案，重做答对后自动标记已订正；也可以手动标记或移出。',
  'mistakes.explainHint': '「重练全部未订正」按最近出错顺序重来一遍；开始时这些题的原作答会被清空，错题记录保留。',
  'mistakes.lastWrong': '上次答错：{pick} · 正确答案：{answer}',
  'mistakes.wrongTimes': '错 {n} 次',
  'mistakes.lastAt': '最近 {time}',
  'mistakes.masteredAt': '订正于 {time}',
  'mistakes.redo': '重做',
  'mistakes.viewSolution': '看解析',
  'mistakes.markMastered': '标记已掌握',
  'mistakes.reopen': '重新打开',
  'mistakes.remove': '移出错题本',
  'mistakes.missingDeck': '对应题集已不存在。',
  'review.title': '错题重练',
  'review.sub': '按错误记录逐题重做；答对会自动标记已订正。',
  'review.progress': '第 {n}/{m} 题',
  'review.exit': '退出重练',
  'review.done': '本轮错题重练完成：答对 {c}/{n}',
  'review.again': '再来一轮',
  'review.skip': '跳过这条',
  'review.autoMaster': '答对自动订正',
  'app.refresh': '刷新题集',
  'app.loading': '正在加载题集…',
  'app.error': '题集加载失败',
  'app.retry': '重试',
  'app.dismiss': '知道了',
  'markdown.copy': '复制代码',
  'markdown.copied': '已复制',
  'markdown.code': '代码',
  'markdown.wrap': '自动换行',
  'markdown.unwrap': '取消自动换行',
  'markdown.footnotes': '脚注',
  'mermaid.loading': '正在渲染图表…',
  'mermaid.diagram': 'Mermaid 图表',
  'mermaid.failed': '图表渲染失败',
  'refresh.failed': '题集刷新失败',
  'refresh.retry': '重试',
  'refresh.result': '已刷新：{total} 套题集',
  'refresh.added': '新增 {n}',
  'refresh.updated': '更新 {n}',
  'refresh.removed': '移除 {n}',
  'refresh.noChange': '没有变化',
  'refresh.lastAt': '最近刷新 {time}',
  'app.empty': '还没有题集',
  'app.emptyHint': '让 DSH 按复习内容出题：在对话里说「用 quiz_save_deck 为刚才复习的内容出一套题」，保存后回到这里点「刷新题集」。',
  'app.refreshing': '刷新中…',
  'rail.title': '题集',
  'folder.uncategorized': '未分类',
  'folder.expand': '展开',
  'folder.collapse': '收起',
  'rail.hint': '出题：在对话里输入 /skill dsh-quiz 主题；卡片右上角 × 可删除题集。',
  'deck.count': '{n} 题',
  'deck.done': '{done}/{n}',
  'deck.remove': '删除题集',
  'deck.removeConfirm': '删除题集「{title}」？题集文件会从磁盘删除，无法恢复；本机中这套题的学习记录也会一并删除（其他题集的学习记录保留）。',
  'deck.removeFailed': '删除题集失败',
  'deck.removing': '删除中…',
  'deck.restartRequired': '当前宿主还没有加载删除接口，请重启 DSH 后再试。',
  'quiz.index': '第 {n} 题',
  'quiz.of': '共 {m} 题',
  'quiz.prev': '上一题',
  'quiz.next': '下一题',
  'quiz.reset': '重做本套',
  'quiz.retry': '再试一次',
  'quiz.correct': '回答正确',
  'quiz.wrong': '回答错误',
  'quiz.yourPick': '你的选择',
  'quiz.answerLabel': '正确答案',
  'quiz.pickHint': '选一个选项后，右侧会展开逐步手算与易错点。',
  'quiz.pickHintMulti': '选出所有正确项并提交后，右侧会展开逐步手算与易错点。',
  'quiz.multi': '多选',
  'quiz.multiHint': '多选题：选出所有正确项（已选 {n} 个，至少 2 个）',
  'quiz.submit': '提交答案',
  'quiz.answersLabel': '正确答案（多选）',
  'quiz.keyboardHintMulti': '键盘：A–F 选择/取消，Enter 提交，← / → 切题',
  'quiz.conditions': '条件',
  'app.deckDiagnostics': '题集诊断',
  'quiz.summary': '本套完成：答对 {c}/{n} 题，正确率 {p}%',
  'quiz.notesTab': '速查卡',
  'quiz.asideTab': '本题解析',
  'quiz.keyboardHint': '键盘：A–F 选答案，← / → 切题',
  'aside.empty': '先作答，再看解析。',
  'aside.steps': '手算步骤',
  'aside.formula': '用到的公式',
  'aside.pitfall': '易错点',
  'aside.diagnostics': '选项诊断',
  'aside.notesTitle': '公式速查',
  'aside.notesEmpty': '本题集没有速查卡。',
  'stats.correct': '正确',
  'stats.wrong': '错误',
  'stats.rate': '正确率',
  'common.refresh': '刷新',
  'app.analytics': '学习记录',
  'analytics.title': '学习统计',
  'analytics.kicker': '学习记录',
  'analytics.sub': '仅保存在本机浏览器的作答记录：正确率、薄弱知识点、易错点回顾与历史明细。',
  'analytics.railMeta': '{n} 次作答',
  'analytics.back': '返回刷题',
  'analytics.period.7d': '近 7 天',
  'analytics.period.30d': '近 30 天',
  'analytics.period.all': '全部',
  'analytics.periodNote': '当前周期：{period}',
  'analytics.overview': '总览',
  'analytics.topics': '知识点表现',
  'analytics.misconceptions': '易错点回顾',
  'analytics.history': '学习记录',
  'analytics.attempts': '作答次数',
  'analytics.attemptsAll': '作答次数（全部）',
  'analytics.uniqueQuestions': '涉及题目',
  'analytics.overallAccuracy': '总正确率',
  'analytics.firstAccuracy': '首次作答正确率',
  'analytics.firstAccuracyAll': '首次作答正确率（全部）',
  'analytics.retryAccuracy': '重做正确率',
  'analytics.reviewAccuracy': '错题重练正确率',
  'analytics.highConfidenceErrors': '高置信度错误',
  'analytics.highConfidenceErrorsAll': '高置信度错误（全部）',
  'analytics.highConfidenceRate': '高置信度错误率',
  'analytics.firstHint': '“首次作答”始终按本机全量记录判定该题最早的一次作答；周期视图只统计这次首次作答本身落在所选周期内的题目。v1.2.0 之前的旧作答不会被补造成历史记录。',
  'analytics.samples': '{n} 个样本',
  'analytics.topic.subject': '学科',
  'analytics.topic.topic': '知识点',
  'analytics.topic.attempts': '作答',
  'analytics.topic.uniqueQuestions': '题目数',
  'analytics.topic.firstAccuracy': '首次正确率',
  'analytics.topic.accuracy': '总正确率',
  'analytics.topic.lastPracticed': '最近练习',
  'analytics.topics.empty': '当前周期内没有知识点记录。',
  'analytics.untaggedTopic': '未标注知识点',
  'analytics.untaggedSubject': '未分类',
  'analytics.sort.weakness': '按薄弱程度',
  'analytics.sort.recent': '按最近出错',
  'analytics.misconceptions.empty': '还没有可回顾的易错点',
  'analytics.misconceptions.emptyHint': '持续答错的知识点会汇总到这里，并尽量链接回原题。',
  'analytics.misconceptions.occurrences': '出现 {n} 次',
  'analytics.misconceptions.questions': '涉及 {n} 题',
  'analytics.misconceptions.decks': '涉及 {n} 套题集',
  'analytics.misconceptions.last': '最近 {time}',
  'analytics.misconceptions.open': '打开原题',
  'analytics.history.empty': '还没有学习记录',
  'analytics.history.emptyHint': '学习记录从 v1.2.0 开始保存于本机，之前的作答不会被补录。',
  'analytics.history.selected': '你的选择',
  'analytics.history.answer': '正确答案',
  'analytics.history.confidence': '确定程度',
  'analytics.history.mode': '模式',
  'analytics.history.attempt': '第 {n} 次作答',
  'analytics.history.loadingMore': '正在加载更多记录…',
  'analytics.history.showing': '显示 {shown}/{total}',
  'analytics.loadMore': '加载更多',
  'analytics.copy': '复制学习总结',
  'analytics.copyDone': '已复制学习总结',
  'analytics.copyFailed': '无法自动复制，请手动复制下方内容。',
  'analytics.clearHistory': '清空学习记录（{n}）',
  'analytics.clearFailed': '无法清空学习记录',
  'analytics.cleared': '学习记录已清空',
  'analytics.clearConfirm': '只清空本机的学习记录；不会删除题集、当前作答或错题本。确定继续吗？',
  'analytics.correct': '正确',
  'analytics.wrong': '错误',
  'analytics.mode.practice': '练习',
  'analytics.mode.retry': '重做',
  'analytics.mode.review': '错题重练',
  'analytics.mode.transfer': '迁移练习',
  'analytics.empty': '还没有学习记录',
  'analytics.emptyHint': '做完至少一道题后，这里会汇总正确率、薄弱知识点和历史记录。',
  'analytics.asideTitle': '学习统计',
  'analytics.asideExplain': '每次提交都会记入本机学习记录；首次作答、重做与错题重练分开统计。',
  'analytics.asideAllTime': '以下指标按全部本地历史计算。',
  'analytics.privacyNote': '学习记录只保存在当前浏览器，不上传、不同步、不做遥测。',
  'analytics.historyLimit': '最多保留最近 2000 条作答记录；只保存在本机浏览器，不上传、不同步。',
  'analytics.historyUnavailable': '此浏览器无法使用本地学习记录存储。',
  'analytics.historyCorrupt': '本地学习记录已损坏；新的作答会先尝试备份损坏数据再保存。',
  'analytics.historyNewer': '本地学习记录使用了此版本不支持的 schema 版本；此版本不会覆盖它。',
  'analytics.historyPartial': '已忽略 {n} 条格式异常或重复的本地学习记录。',
  'analytics.historyPruned': '为遵守 2000 条记录上限，已移除 {n} 条较早的记录。',
  'analytics.historyPrunedBytes': '为遵守 512 KiB 存储上限，已移除 {n} 条较早的记录。',
  'analytics.historyBackedUp': '检测到异常的学习记录，已备份原数据后继续保存。',
  'analytics.historyMigrated': '已升级本地学习记录格式，原数据已备份。',
  'analytics.historySaveFailed': '这次作答未能保存到学习记录：{message}',
  'analytics.historyPurgeFailed': '题集已删除，但它的学习记录未能清理：{message}',
  'analytics.historyQuota': '存储空间紧张，只保留了最新的 {n} 条记录。',
  'analytics.historyClearFailed': '无法清空学习记录：{message}',
  'analytics.historyDeckRemoved': '已移除被删除题集的 {n} 条学习记录。',
  'confidence.label': '确定程度',
  'confidence.hint': '作答前标记，也可以不选；它帮助区分“蒙对”和“高置信度错误”。',
  'confidence.1': '猜测',
  'confidence.2': '不确定',
  'confidence.3': '比较确定',
  'confidence.4': '非常确定',
  'confidence.locked': '已作答，确定程度已锁定。',
  'confidence.none': '未标记',
}

const en = {
  'panel.label': 'Quiz',
  'app.title': 'Quiz',
  'app.subtitle': 'Turn review context into practice sets; hand-worked solutions on the side.',
  'app.back': 'Back to chat',
  'app.notebook': 'Mistake log',
  'mistakes.title': 'Mistake log',
  'mistakes.sub': 'Wrong answers are collected automatically; a correct retry marks them as fixed.',
  'mistakes.openCount': '{n} open',
  'mistakes.open': 'Open',
  'mistakes.mastered': 'Fixed',
  'mistakes.total': 'Total',
  'mistakes.filter.open': 'Open',
  'mistakes.filter.mastered': 'Fixed',
  'mistakes.filter.all': 'All',
  'mistakes.empty': 'The mistake log is empty',
  'mistakes.emptyHint': 'Questions you answer incorrectly show up here automatically.',
  'mistakes.emptyFiltered': 'Nothing under this filter yet.',
  'mistakes.back': 'Back to practice',
  'mistakes.stats': 'Mistake stats',
  'mistakes.reviewAll': 'Review all open ({n})',
  'mistakes.clearMastered': 'Clear fixed ({n})',
  'mistakes.clearConfirm': 'Clear {n} fixed mistake records?',
  'mistakes.explainTitle': 'How it works',
  'mistakes.explainBody': 'Wrong answers are recorded; Redo clears that question\'s answer, and a correct retry marks it fixed. You can also mark or remove manually.',
  'mistakes.explainHint': '"Review all open" walks through them most recent first; starting it clears those answers but keeps the mistake records.',
  'mistakes.lastWrong': 'Last pick: {pick} · Answer: {answer}',
  'mistakes.wrongTimes': 'Wrong {n}×',
  'mistakes.lastAt': 'Last {time}',
  'mistakes.masteredAt': 'Fixed {time}',
  'mistakes.redo': 'Redo',
  'mistakes.viewSolution': 'Solution',
  'mistakes.markMastered': 'Mark fixed',
  'mistakes.reopen': 'Reopen',
  'mistakes.remove': 'Remove',
  'mistakes.missingDeck': 'The source deck no longer exists.',
  'review.title': 'Mistake review',
  'review.sub': 'Redo recorded mistakes one by one; a correct answer marks it fixed.',
  'review.progress': '{n}/{m}',
  'review.exit': 'Exit review',
  'review.done': 'Review complete: {c}/{n} correct',
  'review.again': 'Another round',
  'review.skip': 'Skip this one',
  'review.autoMaster': 'Correct = fixed',
  'app.refresh': 'Refresh decks',
  'app.loading': 'Loading decks…',
  'app.error': 'Could not load decks',
  'app.retry': 'Retry',
  'app.dismiss': 'Dismiss',
  'markdown.copy': 'Copy code',
  'markdown.copied': 'Copied',
  'markdown.code': 'Code',
  'markdown.wrap': 'Wrap lines',
  'markdown.unwrap': 'No wrap',
  'markdown.footnotes': 'Footnotes',
  'mermaid.loading': 'Rendering diagram…',
  'mermaid.diagram': 'Mermaid diagram',
  'mermaid.failed': 'Could not render diagram',
  'refresh.failed': 'Could not refresh decks',
  'refresh.retry': 'Retry',
  'refresh.result': 'Refreshed: {total} decks',
  'refresh.added': 'added {n}',
  'refresh.updated': 'updated {n}',
  'refresh.removed': 'removed {n}',
  'refresh.noChange': 'No changes',
  'refresh.lastAt': 'last refresh {time}',
  'app.empty': 'No decks yet',
  'app.emptyHint': 'Ask DSH to build a deck from the current review context: "use quiz_save_deck for the topic we just reviewed", then press Refresh.',
  'app.refreshing': 'Refreshing…',
  'rail.title': 'Decks',
  'folder.uncategorized': 'Uncategorized',
  'folder.expand': 'Expand',
  'folder.collapse': 'Collapse',
  'rail.hint': 'Generate: send /skill dsh-quiz <topic>; use the × on a deck card to delete it.',
  'deck.count': '{n} questions',
  'deck.done': '{done}/{n}',
  'deck.remove': 'Remove deck',
  'deck.removeConfirm': 'Delete deck "{title}"? The deck file is removed from disk and cannot be restored; this deck\'s local learning history is removed too (other decks\' history stays).',
  'deck.removeFailed': 'Could not remove deck',
  'deck.removing': 'Removing…',
  'deck.restartRequired': 'This host has not loaded the removal endpoint yet. Restart DSH and try again.',
  'quiz.index': 'Question {n}',
  'quiz.of': 'of {m}',
  'quiz.prev': 'Previous',
  'quiz.next': 'Next',
  'quiz.reset': 'Restart deck',
  'quiz.retry': 'Try again',
  'quiz.correct': 'Correct',
  'quiz.wrong': 'Not quite',
  'quiz.yourPick': 'Your pick',
  'quiz.answerLabel': 'Answer',
  'quiz.pickHint': 'Pick an option to unfold the step-by-step work and pitfalls here.',
  'quiz.pickHintMulti': 'Choose every correct option, then submit to unfold the step-by-step work and pitfalls here.',
  'quiz.multi': 'Multi',
  'quiz.multiHint': 'Multi-select: choose every correct option ({n} selected, at least 2)',
  'quiz.submit': 'Submit',
  'quiz.answersLabel': 'Answers',
  'quiz.keyboardHintMulti': 'Keys: A–F toggle, Enter submit, ← / → to move',
  'quiz.conditions': 'Conditions',
  'app.deckDiagnostics': 'Deck diagnostics',
  'quiz.summary': 'Deck complete: {c}/{n} correct, {p}% accuracy',
  'quiz.notesTab': 'Cheat sheet',
  'quiz.asideTab': 'Solution',
  'quiz.keyboardHint': 'Keys: A–F to answer, ← / → to move',
  'aside.empty': 'Answer first, then read the solution.',
  'aside.steps': 'Step by step',
  'aside.formula': 'Formula',
  'aside.pitfall': 'Pitfall',
  'aside.diagnostics': 'Option check',
  'aside.notesTitle': 'Formula cheat sheet',
  'aside.notesEmpty': 'This deck has no cheat sheet.',
  'stats.correct': 'Correct',
  'stats.wrong': 'Wrong',
  'stats.rate': 'Accuracy',
  'common.refresh': 'Refresh',
  'app.analytics': 'Learning',
  'analytics.title': 'Learning stats',
  'analytics.kicker': 'Learning history',
  'analytics.sub': 'Attempts stored in this browser only: accuracy, weak topics, misconception review, and the full local history.',
  'analytics.railMeta': '{n} answers',
  'analytics.back': 'Back to practice',
  'analytics.period.7d': 'Last 7 days',
  'analytics.period.30d': 'Last 30 days',
  'analytics.period.all': 'All time',
  'analytics.periodNote': 'Current period: {period}',
  'analytics.overview': 'Overview',
  'analytics.topics': 'Topic performance',
  'analytics.misconceptions': 'Misconception review',
  'analytics.history': 'Learning history',
  'analytics.attempts': 'Attempts',
  'analytics.attemptsAll': 'Attempts (all)',
  'analytics.uniqueQuestions': 'Unique questions',
  'analytics.overallAccuracy': 'Overall accuracy',
  'analytics.firstAccuracy': 'First-attempt accuracy',
  'analytics.firstAccuracyAll': 'First-attempt accuracy (all)',
  'analytics.retryAccuracy': 'Retry accuracy',
  'analytics.reviewAccuracy': 'Review accuracy',
  'analytics.highConfidenceErrors': 'High-confidence errors',
  'analytics.highConfidenceErrorsAll': 'High-confidence errors (all)',
  'analytics.highConfidenceRate': 'High-confidence error rate',
  'analytics.firstHint': '"First attempt" is always the earliest locally recorded attempt for a question across all local history; a period view counts it only when that first attempt itself falls in the selected period. Answers from before v1.2.0 are not fabricated as history.',
  'analytics.samples': '{n} samples',
  'analytics.topic.subject': 'Subject',
  'analytics.topic.topic': 'Topic',
  'analytics.topic.attempts': 'Attempts',
  'analytics.topic.uniqueQuestions': 'Questions',
  'analytics.topic.firstAccuracy': 'First accuracy',
  'analytics.topic.accuracy': 'Accuracy',
  'analytics.topic.lastPracticed': 'Last practiced',
  'analytics.topics.empty': 'No topic records in this period.',
  'analytics.untaggedTopic': 'Untagged topic',
  'analytics.untaggedSubject': 'Uncategorized',
  'analytics.sort.weakness': 'Weakest first',
  'analytics.sort.recent': 'Most recent error',
  'analytics.misconceptions.empty': 'No misconceptions to review yet',
  'analytics.misconceptions.emptyHint': 'Recurring mistakes are grouped here and linked back to the original questions when available.',
  'analytics.misconceptions.occurrences': '{n} occurrences',
  'analytics.misconceptions.questions': '{n} questions',
  'analytics.misconceptions.decks': '{n} decks',
  'analytics.misconceptions.last': 'Last {time}',
  'analytics.misconceptions.open': 'Open question',
  'analytics.history.empty': 'No learning history yet',
  'analytics.history.emptyHint': 'Learning history is stored on this device starting with v1.2.0; earlier answers are not backfilled.',
  'analytics.history.selected': 'Your pick',
  'analytics.history.answer': 'Correct answer',
  'analytics.history.confidence': 'Confidence',
  'analytics.history.mode': 'Mode',
  'analytics.history.attempt': 'Attempt {n}',
  'analytics.history.loadingMore': 'Loading more records…',
  'analytics.history.showing': 'Showing {shown}/{total}',
  'analytics.loadMore': 'Load more',
  'analytics.copy': 'Copy learning summary',
  'analytics.copyDone': 'Learning summary copied',
  'analytics.copyFailed': 'Could not copy automatically; copy the text below manually.',
  'analytics.clearHistory': 'Clear learning history ({n})',
  'analytics.clearFailed': 'Could not clear learning history',
  'analytics.cleared': 'Learning history cleared',
  'analytics.clearConfirm': 'This clears only local learning history; it does not delete decks, current answers, or the mistake log. Continue?',
  'analytics.correct': 'Correct',
  'analytics.wrong': 'Incorrect',
  'analytics.mode.practice': 'Practice',
  'analytics.mode.retry': 'Retry',
  'analytics.mode.review': 'Review',
  'analytics.mode.transfer': 'Transfer',
  'analytics.empty': 'No learning history yet',
  'analytics.emptyHint': 'Answer at least one question and this page will summarize accuracy, weak topics, and history.',
  'analytics.asideTitle': 'Learning stats',
  'analytics.asideExplain': 'Each submission is recorded locally; first attempts, retries, and mistake reviews are counted separately.',
  'analytics.asideAllTime': 'These figures use all local history.',
  'analytics.privacyNote': 'Learning history stays in this browser only; no upload, sync, or telemetry.',
  'analytics.historyLimit': 'The latest 2000 attempts are kept; stored in this browser only, with no upload, sync, or telemetry.',
  'analytics.historyUnavailable': 'Local learning history storage is unavailable in this browser.',
  'analytics.historyCorrupt': 'Local learning history is corrupt; new submissions will try to back it up before saving.',
  'analytics.historyNewer': 'Local learning history uses a schema version this build does not support; this version will not overwrite it.',
  'analytics.historyPartial': 'Ignored {n} malformed or duplicate local learning records.',
  'analytics.historyPruned': 'Removed {n} older records to stay within the 2000-record cap.',
  'analytics.historyPrunedBytes': 'Removed {n} older records to stay within the 512 KiB storage cap.',
  'analytics.historyBackedUp': 'Abnormal history was backed up before continuing.',
  'analytics.historyMigrated': 'Local learning history was upgraded to the event format; the original data was backed up.',
  'analytics.historySaveFailed': 'This answer could not be saved to learning history: {message}',
  'analytics.historyPurgeFailed': 'The deck was deleted, but its learning history could not be cleaned: {message}',
  'analytics.historyQuota': 'Storage was tight; only the newest {n} records were kept.',
  'analytics.historyClearFailed': 'Could not clear learning history: {message}',
  'analytics.historyDeckRemoved': 'Removed {n} learning records for the deleted deck.',
  'confidence.label': 'Confidence',
  'confidence.hint': 'Mark before answering, or skip it; it separates lucky guesses from high-confidence errors.',
  'confidence.1': 'Guessing',
  'confidence.2': 'Unsure',
  'confidence.3': 'Fairly confident',
  'confidence.4': 'Very confident',
  'confidence.locked': 'Answered — confidence is locked.',
  'confidence.none': 'Not set',
}

/**
 * @module styles
 * The plugin's CSS (theme tokens only: `--dsw-alias-*`) and its injector.
 * `injectStyles` is called once from `apply`, and its disposer removes the tag.
 *
 * Provides: CSS, injectStyles.  Requires: nothing.
 */

const CSS = `
.dshq-page {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.65;
}
.dshq-topbar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 18px 24px 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  flex: 0 0 auto;
}
.dshq-heading { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.dshq-logo {
  width: 38px; height: 38px; flex: 0 0 auto; border-radius: 10px;
  display: grid; place-items: center;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent);
}
.dshq-kicker {
  font-size: 11px; letter-spacing: .08em; text-transform: uppercase;
  color: var(--dsw-alias-label-tertiary);
}
.dshq-title { margin: 1px 0 0; font-size: 18px; line-height: 1.35; font-weight: 600; }
.dshq-sub { margin: 3px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); max-width: 62ch; }
.dshq-head-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dshq-score { display: flex; gap: 6px; }
.dshq-score-chip {
  display: inline-flex; align-items: center; gap: 5px;
  height: 26px; padding: 0 9px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  font-size: 12px; font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.dshq-score-chip.is-good { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, transparent); }
.dshq-score-chip.is-bad { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent); }
.dshq-button {
  display: inline-flex; align-items: center; gap: 6px;
  height: 30px; padding: 0 12px; border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit; cursor: pointer;
}
.dshq-button:hover { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-border-l2); }
.dshq-button:disabled { opacity: .5; cursor: default; }
.dshq-button.is-primary {
  background: var(--dsw-alias-button-primary-fill);
  border-color: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-inverted);
}
.dshq-button.is-primary:hover { background: var(--dsw-alias-button-primary-hover); border-color: var(--dsw-alias-button-primary-hover); }
.dshq-icon-button {
  display: inline-grid; place-items: center; width: 30px; height: 30px;
  border-radius: 8px; border: 1px solid transparent; background: transparent;
  color: var(--dsw-alias-label-secondary); cursor: pointer;
}
.dshq-icon-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshq-layout {
  flex: 1 1 auto; min-height: 0;
  display: grid;
  grid-template-columns: 212px minmax(0, 1fr) 384px;
}
.dshq-alert {
  display: flex; align-items: flex-start; gap: 10px;
  margin: 8px 14px 0; padding: 8px 12px;
  border-radius: 9px; font-size: 12.5px; line-height: 1.5;
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent);
}
.dshq-alert-body { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.dshq-alert-title { display: block; margin-bottom: 2px; }
.dshq-alert-line { font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.dshq-refresh-status {
  margin: 8px 14px 0; padding: 6px 12px;
  border-radius: 9px; font-size: 12px; line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-fill-l1);
  border: 1px solid var(--dsw-alias-border-l1);
}
.dshq-last-refresh { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
.dshq-rail {
  min-height: 0; overflow: auto;
  padding: 14px 10px 18px;
  border-right: 1px solid var(--dsw-alias-border-l1);
  display: flex; flex-direction: column; gap: 4px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 45%, transparent);
}
.dshq-rail-title {
  font-size: 11px; letter-spacing: .08em; text-transform: uppercase;
  color: var(--dsw-alias-label-tertiary); padding: 0 8px 6px;
}
.dshq-deck {
  display: flex; flex-direction: column; gap: 2px; width: 100%;
  padding: 8px 9px; border-radius: 9px; text-align: left;
  border: 1px solid transparent; background: transparent;
  color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer;
}
.dshq-deck:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshq-deck.is-active {
  background: var(--dsw-alias-bg-layer-1);
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary);
}
.dshq-folder { display: flex; flex-direction: column; gap: 2px; }
.dshq-folder + .dshq-folder { margin-top: 6px; }
.dshq-folder-head {
  display: flex; align-items: center; gap: 6px; width: 100%;
  padding: 5px 8px; border: 0; border-radius: 7px;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 11px; text-align: left; cursor: pointer;
}
.dshq-folder-head:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshq-folder-head.is-active { color: var(--dsw-alias-brand-primary); }
.dshq-folder-chevron { display: grid; place-items: center; width: 12px; flex: 0 0 auto; color: var(--dsw-alias-label-tertiary); }
.dshq-folder-name {
  flex: 1 1 auto; min-width: 0; font-weight: 600; letter-spacing: .02em;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dshq-folder-count { flex: 0 0 auto; font-size: 10.5px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshq-folder-dot { width: 5px; height: 5px; flex: 0 0 auto; border-radius: 50%; background: var(--dsw-alias-brand-primary); }
.dshq-folder-body {
  display: flex; flex-direction: column; gap: 2px;
  margin-left: 13px; padding-left: 7px;
  border-left: 1px solid var(--dsw-alias-border-l1);
}
.dshq-folder-body[hidden] { display: none; }
.dshq-deck-subject { font-size: 10px; letter-spacing: .06em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.dshq-deck-title { font-size: 12.5px; line-height: 1.45; color: inherit; }
.dshq-deck-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshq-rail-restore {
  width: 100%; margin-top: 4px; padding: 6px 8px; border-radius: 8px;
  border: 1px dashed var(--dsw-alias-border-l2); background: transparent;
  color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 11.5px;
  text-align: left; cursor: pointer;
}
.dshq-rail-restore:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l3); }
.dshq-rail-hint {
  margin-top: 12px; padding: 10px 9px; border-radius: 9px;
  border: 1px dashed var(--dsw-alias-border-l2);
  font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-tertiary);
}
.dshq-main { min-height: 0; overflow: auto; position: relative; }
.dshq-main-inner { padding: 16px 24px 22px; display: flex; flex-direction: column; gap: 12px; min-height: 100%; }
.dshq-progress { height: 3px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; flex: 0 0 auto; }
.dshq-progress-fill { height: 100%; background: var(--dsw-alias-brand-primary); border-radius: inherit; transition: width .2s ease; }
.dshq-question-card {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  padding: 16px 18px 18px;
  display: flex; flex-direction: column; gap: 12px;
}
.dshq-qhead { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dshq-qindex { font-size: 14px; font-weight: 600; }
.dshq-qof { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.dshq-tag.is-multi { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 32%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
.dshq-tag {
  display: inline-flex; align-items: center; height: 20px; padding: 0 7px;
  border-radius: 999px; font-size: 10.5px; letter-spacing: .02em;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
}
.dshq-topic { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dshq-stem { margin: 0; font-size: 13.5px; line-height: 1.7; }
.dshq-inputs { display: flex; flex-wrap: wrap; gap: 16px 22px; align-items: center; }
.dshq-matrix-block { display: flex; flex-direction: column; gap: 4px; min-width: 0; align-items: flex-start; }
.dshq-matrix-block.is-small { gap: 2px; }
.dshq-matrix-label { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); letter-spacing: .04em; }
.dshq-scalar { display: flex; align-items: baseline; gap: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.dshq-scalar-value { font-size: 13px; }
.dshq-conditions {
  display: flex; gap: 8px; align-items: baseline;
  font-size: 12px; color: var(--dsw-alias-label-secondary);
  padding: 7px 10px; border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 70%, transparent);
  border: 1px solid var(--dsw-alias-border-l1);
}
.dshq-cond-label { font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); flex: 0 0 auto; }
.dshq-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.dshq-submit-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
.dshq-submit-row .dshq-button { margin-left: auto; }
.dshq-option {
  display: flex; align-items: center; gap: 10px;
  min-width: 0; padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit; text-align: left; cursor: pointer;
  transition: border-color .15s ease, background .15s ease;
}
.dshq-option.is-text { grid-column: 1 / -1; }
.dshq-option.is-selected { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent); box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary); }
.dshq-option.is-selected .dshq-opt-letter { color: var(--dsw-alias-label-primary-inverted); background: var(--dsw-alias-brand-primary); border-color: transparent; }
.dshq-option:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-interactive-bg-hover); }
.dshq-option:disabled { cursor: default; }
.dshq-option.is-picked-correct { border-color: var(--dsw-alias-state-success-primary); box-shadow: inset 0 0 0 1px var(--dsw-alias-state-success-primary); }
.dshq-option.is-picked-wrong { border-color: var(--dsw-alias-state-error-primary); box-shadow: inset 0 0 0 1px var(--dsw-alias-state-error-primary); }
.dshq-option.is-reveal-correct { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, transparent); }
.dshq-option.is-dim { opacity: .55; }
.dshq-opt-letter {
  flex: 0 0 auto; width: 22px; height: 22px; border-radius: 6px;
  display: grid; place-items: center;
  font-size: 11.5px; font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
}
.dshq-option.is-picked-correct .dshq-opt-letter { color: var(--dsw-alias-label-primary-inverted); background: var(--dsw-alias-state-success-primary); border-color: transparent; }
.dshq-option.is-picked-wrong .dshq-opt-letter { color: var(--dsw-alias-label-primary-inverted); background: var(--dsw-alias-state-error-primary); border-color: transparent; }
.dshq-opt-body { min-width: 0; flex: 1 1 auto; display: flex; align-items: center; }
.dshq-opt-value { min-width: 0; font-size: 12.5px; text-align: left; }
/* Matrices are KaTeX bmatrices: brackets and cell alignment come from KaTeX. */
.dshq-matrix-math { min-width: 0; max-width: 100%; overflow-x: auto; overflow-y: hidden; }
.dshq-matrix-math .dshq-md > div { margin: 0; }
.dshq-matrix-math .katex-display { margin: 0; }
.dshq-matrix-math .katex { font-size: 1.06em; }
.dshq-matrix-block.is-small .dshq-matrix-math .katex { font-size: .96em; }
.dshq-md.is-inline { display: inline; }
.dshq-md.is-inline > div { display: inline; }
.dshq-md.is-inline > div > p { display: inline; margin: 0; }
.dshq-opt-mark { flex: 0 0 auto; display: inline-flex; }
.dshq-opt-mark.is-good { color: var(--dsw-alias-state-success-primary); }
.dshq-opt-mark.is-bad { color: var(--dsw-alias-state-error-primary); }
.dshq-pager { display: flex; align-items: center; gap: 10px; justify-content: space-between; padding: 2px 2px 0; }
.dshq-dots { display: flex; gap: 5px; flex-wrap: wrap; justify-content: center; }
.dshq-dot {
  width: 18px; height: 18px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-tertiary);
  font-size: 10px; font-variant-numeric: tabular-nums; cursor: pointer; display: grid; place-items: center;
  padding: 0;
}
.dshq-dot:hover { border-color: var(--dsw-alias-border-l2); }
.dshq-dot.is-current { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary); }
.dshq-dot.is-good { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, transparent); color: var(--dsw-alias-state-success-primary); }
.dshq-dot.is-bad { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent); color: var(--dsw-alias-state-error-primary); }
.dshq-summary {
  display: flex; align-items: center; gap: 12px; justify-content: space-between; flex-wrap: wrap;
  padding: 10px 12px; border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  font-size: 12.5px;
}
.dshq-aside {
  min-height: 0; overflow: auto;
  border-left: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 55%, transparent);
  display: flex; flex-direction: column;
}
.dshq-aside-head {
  position: sticky; top: 0; z-index: 1;
  padding: 12px 16px 10px;
  background: var(--dsw-alias-bg-base);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dshq-tabs { display: inline-flex; padding: 2px; gap: 2px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
.dshq-tab {
  border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
  padding: 4px 10px; border-radius: 6px; font: inherit; font-size: 12px; cursor: pointer;
}
.dshq-tab.is-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-bg-mask-2) 60%, transparent); }
.dshq-aside-body { padding: 14px 16px 24px; display: flex; flex-direction: column; gap: 12px; }
.dshq-card {
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  padding: 12px 13px;
}
.dshq-verdict { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 13px; }
.dshq-verdict.is-good { color: var(--dsw-alias-state-success-primary); }
.dshq-verdict.is-bad { color: var(--dsw-alias-state-error-primary); }
.dshq-answer-row { display: flex; gap: 14px; flex-wrap: wrap; align-items: flex-start; margin-top: 6px; }
.dshq-pick { display: flex; flex-direction: column; gap: 4px; }
.dshq-pick-label { font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.dshq-pick-value { display: flex; align-items: center; gap: 8px; font-size: 12.5px; }
.dshq-chip-letter {
  width: 20px; height: 20px; border-radius: 5px; display: grid; place-items: center;
  font-size: 10.5px; font-weight: 600; background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary);
}
.dshq-chip-letter.is-good { color: var(--dsw-alias-label-primary-inverted); background: var(--dsw-alias-state-success-primary); border-color: transparent; }
.dshq-chip-letter.is-bad { color: var(--dsw-alias-label-primary-inverted); background: var(--dsw-alias-state-error-primary); border-color: transparent; }
.dshq-section-title { font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); margin: 0 0 8px; }
.dshq-formula {
  font-size: 12px; color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px; padding: 8px 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  line-height: 1.55; overflow-wrap: anywhere;
}
.dshq-step { padding-top: 12px; margin-top: 12px; border-top: 1px dashed var(--dsw-alias-border-l1); }
.dshq-step:first-child { padding-top: 0; margin-top: 0; border-top: 0; }
.dshq-step-title { margin: 0 0 5px; font-size: 12.5px; font-weight: 600; }
.dshq-step-body { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.dshq-step-matrices { display: flex; flex-wrap: wrap; gap: 12px 18px; margin-top: 8px; }
.dshq-diagnostics { display: flex; flex-direction: column; gap: 7px; }
.dshq-diagnostic { display: flex; gap: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dshq-diagnostic .dshq-chip-letter { flex: 0 0 auto; }
.dshq-diagnostic.is-picked .dshq-chip-letter { border-color: var(--dsw-alias-state-error-primary); }
.dshq-note-card { display: flex; flex-direction: column; gap: 4px; }
.dshq-note-title { margin: 0; font-size: 12.5px; font-weight: 600; }
.dshq-note-body { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.dshq-empty {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; text-align: center; padding: 48px 24px; color: var(--dsw-alias-label-secondary);
}
.dshq-empty h2 { margin: 0; font-size: 15px; color: var(--dsw-alias-label-primary); }
.dshq-empty p { margin: 0; max-width: 46ch; font-size: 12.5px; }
.dshq-loader { display: flex; align-items: center; gap: 8px; justify-content: center; padding: 60px 20px; color: var(--dsw-alias-label-secondary); }
/* Deck prose is rendered by DSH's Markdown/KaTeX primitive inside .dshq-md.
   Zero the first/last block margins so existing card spacing is preserved,
   and let long display math scroll instead of breaking the layout. */
.dshq-md { min-width: 0; max-width: 100%; }
.dshq-md > div { margin: 0; }
.dshq-md > div > :first-child { margin-top: 0; }
.dshq-md > div > :last-child { margin-bottom: 0; }
.dshq-md .katex-display {
  margin: 6px 0; padding: 2px 0 4px;
  overflow-x: auto; overflow-y: hidden;
}
.dshq-md .katex { font-size: 1.02em; }
.dshq-md.is-fallback { white-space: pre-wrap; overflow-wrap: anywhere; }
.dshq-condition .dshq-md, .dshq-cond-value .dshq-md { display: inline; }
.dshq-opt-value .dshq-md > div { display: inline-block; }
.dshq-pick-text .dshq-md > div { display: inline-block; }
.dshq-md .dshq-mermaid {
  margin: 8px 0;
  padding: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
  overflow-x: auto;
}
.dshq-md .dshq-mermaid-svg svg {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
  background: transparent;
}
.dshq-md .dshq-mermaid.is-loading {
  min-height: 72px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.dshq-md .dshq-mermaid.is-error {
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
}
.dshq-md .dshq-mermaid-error-title { font-weight: 600; }
.dshq-md .dshq-mermaid-error-detail { margin-top: 2px; color: var(--dsw-alias-label-secondary); }
.dshq-md .dshq-mermaid-error-code {
  margin: 8px 0 0;
  padding: 8px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dshq-code-fallback {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  overflow-x: auto;
}
.dshq-diagnostic-note { min-width: 0; }
.dshq-loader-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-brand-primary); animation: dshq-pulse 1s infinite ease-in-out; }
.dshq-loader-dot:nth-child(2) { animation-delay: .15s; }
.dshq-loader-dot:nth-child(3) { animation-delay: .3s; }
@keyframes dshq-pulse { 0%, 100% { opacity: .25; transform: translateY(0); } 50% { opacity: 1; transform: translateY(-2px); } }
/* Keep this at the top level: a media query nested inside a keyframes rule is
   invalid CSS and browsers drop it (the 1.0.1 build shipped it inside). */
@media (prefers-reduced-motion: reduce) { .dshq-loader-dot { animation: none; opacity: .6; } }
.dshq-hint { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.dshq-kbd-hint { display: flex; gap: 10px; flex-wrap: wrap; }

.dshq-deck-row { position: relative; display: flex; align-items: stretch; }
.dshq-deck-row > .dshq-deck { flex: 1 1 auto; min-width: 0; padding-right: 26px; }
.dshq-deck-remove {
  position: absolute; right: 4px; top: 5px; width: 20px; height: 20px;
  border: 0; border-radius: 6px; padding: 0;
  display: grid; place-items: center;
  background: transparent; color: var(--dsw-alias-label-tertiary);
  cursor: pointer; opacity: 0; transition: opacity .12s ease, background .12s ease, color .12s ease;
}
.dshq-deck-row:hover .dshq-deck-remove,
.dshq-deck-remove:focus-visible { opacity: 1; }
.dshq-deck-remove:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.dshq-deck-remove:disabled { opacity: .4; cursor: default; }
@media (hover: none) { .dshq-deck-remove { opacity: .65; } }
.dshq-rail-note {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 8px 9px; margin-bottom: 8px; border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary); font: inherit; text-align: left; cursor: pointer;
}
.dshq-rail-note:hover { border-color: var(--dsw-alias-border-l2); }
.dshq-rail-note.is-active {
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary);
}
.dshq-rail-note-icon { display: inline-flex; color: var(--dsw-alias-brand-primary); flex: 0 0 auto; }
.dshq-rail-note-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 auto; }
.dshq-rail-note-title { font-size: 12.5px; line-height: 1.4; }
.dshq-rail-note-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshq-rail-badge {
  flex: 0 0 auto; min-width: 18px; height: 18px; padding: 0 5px;
  border-radius: 999px; display: grid; place-items: center;
  background: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-label-primary-inverted);
  font-size: 10.5px; font-variant-numeric: tabular-nums;
}
.dshq-notebook { padding: 16px 24px 24px; display: flex; flex-direction: column; gap: 12px; }
.dshq-notebook-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.dshq-notebook-title { margin: 0; font-size: 16px; }
.dshq-notebook-sub { margin: 3px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); max-width: 62ch; }
.dshq-filters { display: flex; gap: 6px; flex-wrap: wrap; }
.dshq-filter {
  height: 26px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 11.5px; cursor: pointer;
}
.dshq-filter:hover { border-color: var(--dsw-alias-border-l2); }
.dshq-filter.is-active {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary);
}
.dshq-mistake-list { display: flex; flex-direction: column; gap: 10px; }
.dshq-mistake {
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1); padding: 12px 14px;
  display: flex; flex-direction: column; gap: 8px;
}
.dshq-mistake-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dshq-mistake-deck { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.dshq-mistake-topic { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.dshq-mistake-badge {
  margin-left: auto; padding: 1px 7px; border-radius: 999px;
  font-size: 10.5px; font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent);
}
.dshq-mistake-done {
  padding: 1px 7px; border-radius: 999px; font-size: 10.5px;
  color: var(--dsw-alias-state-success-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-success-primary) 30%, transparent);
}
.dshq-mistake-prompt {
  margin: 0; font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-label-primary);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.dshq-mistake-meta { display: flex; gap: 14px; flex-wrap: wrap; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.dshq-mistake-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.dshq-mistake-actions .dshq-button { height: 26px; padding: 0 9px; font-size: 11.5px; }
.dshq-mistake-stats { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0 12px; }
.dshq-stat {
  flex: 1 1 60px; min-width: 60px; border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base); padding: 8px 9px;
}
.dshq-stat-value { font-size: 18px; line-height: 1.2; font-weight: 600; font-variant-numeric: tabular-nums; }
.dshq-stat-label { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
.dshq-stat.is-open .dshq-stat-value { color: var(--dsw-alias-state-error-primary); }
.dshq-stat.is-done .dshq-stat-value { color: var(--dsw-alias-state-success-primary); }
.dshq-review-bar {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 8px 11px; border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  font-size: 12px;
}
.dshq-review-title { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: var(--dsw-alias-brand-primary); }
.dshq-review-bar .dshq-button { margin-left: auto; }
.dshq-summary-actions { display: flex; gap: 8px; flex-wrap: wrap; }

@media (max-width: 1180px) and (min-width: 981px) {
  .dshq-layout { grid-template-columns: 168px minmax(0, 1fr) 324px; }
}
@media (max-width: 980px) {
  .dshq-layout { display: flex; flex-direction: column; overflow: auto; }
  .dshq-rail {
    flex-direction: row; align-items: stretch; overflow-x: auto; overflow-y: hidden;
    border-right: 0; border-bottom: 1px solid var(--dsw-alias-border-l1);
    padding: 8px 12px; gap: 6px; flex: 0 0 auto;
  }
  .dshq-rail-title, .dshq-rail-hint { display: none; }
  .dshq-rail-note { width: auto; min-width: 158px; flex: 0 0 auto; margin-bottom: 0; }
  .dshq-folder { display: contents; }
  .dshq-folder-head { min-width: 132px; flex: 0 0 auto; }
  .dshq-folder-body { display: contents; }
  .dshq-folder-body[hidden] { display: none; }
  .dshq-deck-row { min-width: 172px; flex: 0 0 auto; }
  .dshq-deck-row > .dshq-deck { min-width: 0; flex: 1 1 auto; }
  .dshq-deck { min-width: 172px; flex: 0 0 auto; }
  .dshq-main { overflow: visible; }
  .dshq-aside { border-left: 0; border-top: 1px solid var(--dsw-alias-border-l1); overflow: visible; }
}
@media (max-width: 620px) {
  .dshq-options { grid-template-columns: minmax(0, 1fr); }
  .dshq-topbar { padding: 14px 16px 10px; }
  .dshq-main-inner { padding: 12px 16px 18px; }
}

/* Confidence picker: compact, optional, no error colouring. */
.dshq-confidence {
  min-width: 0; margin: 0; padding: 8px 10px 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 55%, transparent);
  display: flex; flex-direction: column; gap: 6px;
}
.dshq-confidence-legend { padding: 0; margin: 0; display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.dshq-confidence-label { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dshq-confidence-hint { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.dshq-confidence-options { display: flex; flex-wrap: wrap; gap: 6px; }
.dshq-confidence-option {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 10px 4px 8px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px; line-height: 1.5; cursor: pointer; user-select: none;
  transition: border-color .12s ease, background .12s ease, color .12s ease;
}
.dshq-confidence:not(.is-disabled) .dshq-confidence-option:hover {
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}
.dshq-confidence-option input {
  appearance: none; -webkit-appearance: none;
  flex: 0 0 auto; width: 13px; height: 13px; margin: 0;
  border-radius: 50%;
  border: 1.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  cursor: inherit;
}
.dshq-confidence-option input:checked {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-brand-primary);
  box-shadow: inset 0 0 0 2px var(--dsw-alias-bg-base);
}
.dshq-confidence-option:has(input:checked),
.dshq-confidence-option.is-selected {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
  color: var(--dsw-alias-label-primary);
}
.dshq-confidence-option input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px;
}
.dshq-confidence-option:has(input:focus-visible) {
  outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px;
}
.dshq-confidence-option:has(input:focus-visible) input:focus-visible { outline: none; }
.dshq-confidence.is-disabled { background: transparent; border-color: var(--dsw-alias-border-l1); }
.dshq-confidence.is-disabled .dshq-confidence-option {
  cursor: default; color: var(--dsw-alias-label-tertiary);
  background: transparent; border-color: var(--dsw-alias-border-l1);
}
.dshq-confidence.is-disabled .dshq-confidence-option input { opacity: .65; }
.dshq-confidence.is-disabled .dshq-confidence-option:has(input:checked),
.dshq-confidence.is-disabled .dshq-confidence-option.is-selected {
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border-color: var(--dsw-alias-border-l2);
}
.dshq-confidence-locked { font-size: 11px; color: var(--dsw-alias-label-tertiary); }

/* Learning dashboard (inside the shared notebook/main surfaces). */
.dshq-learning { gap: 14px; }
.dshq-learning-warning, .dshq-learning-notice {
  margin: 0; padding: 8px 11px; border-radius: 9px;
  font-size: 12px; line-height: 1.55; overflow-wrap: anywhere;
}
.dshq-learning-warning {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent);
}
.dshq-learning-notice {
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-fill-l1);
  border: 1px solid var(--dsw-alias-border-l1);
}
.dshq-learning-status {
  margin: 0; font-size: 12px; line-height: 1.5; overflow-wrap: anywhere;
  color: var(--dsw-alias-label-secondary);
}
.dshq-learning-status.is-ok { color: var(--dsw-alias-state-success-primary); }
.dshq-learning-status.is-error { color: var(--dsw-alias-state-error-primary); }
.dshq-learning-section {
  display: flex; flex-direction: column; gap: 10px; min-width: 0;
  padding: 13px 15px; border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.dshq-learning-section-head {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px 12px; flex-wrap: wrap; min-width: 0;
}
.dshq-learning-section-title {
  margin: 0; font-size: 13px; font-weight: 600;
  letter-spacing: .01em; color: var(--dsw-alias-label-primary);
}
.dshq-learning-section-note {
  margin: 0; font-size: 11.5px; line-height: 1.55;
  color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere;
}
.dshq-learning-empty-note {
  margin: 0; padding: 12px; border-radius: 10px;
  border: 1px dashed var(--dsw-alias-border-l2);
  font-size: 12px; color: var(--dsw-alias-label-tertiary); text-align: center;
}
.dshq-learning-stats {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
  gap: 8px; min-width: 0;
}
.dshq-learning-stats .dshq-stat {
  flex: initial; min-width: 0; padding: 9px 10px;
  display: flex; flex-direction: column; gap: 1px;
}
.dshq-learning-stats .dshq-stat-value { font-size: 17px; }
.dshq-stat-sub {
  font-size: 10.5px; line-height: 1.45; color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
}
.dshq-learning-period { margin: 0; font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.dshq-learning-list { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
.dshq-learning-topic-row {
  display: flex; flex-direction: column; gap: 7px; min-width: 0;
  padding: 9px 11px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}
.dshq-learning-topic-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.dshq-learning-topic-name {
  font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary);
  min-width: 0; overflow-wrap: anywhere;
}
.dshq-learning-metrics {
  display: flex; flex-wrap: wrap; align-items: baseline;
  gap: 6px 16px; min-width: 0;
}
.dshq-learning-metric { display: inline-flex; align-items: baseline; gap: 5px; min-width: 0; }
.dshq-learning-metric-label {
  font-size: 10px; letter-spacing: .05em; text-transform: uppercase;
  color: var(--dsw-alias-label-tertiary);
}
.dshq-learning-metric-value {
  font-size: 12px; color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
}
.dshq-learning-misconception {
  display: flex; align-items: flex-start; justify-content: space-between;
  gap: 8px 12px; flex-wrap: wrap; min-width: 0;
  padding: 9px 11px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}
.dshq-learning-misconception-body {
  display: flex; flex-direction: column; gap: 4px;
  flex: 1 1 220px; min-width: 0;
}
.dshq-learning-misconception-label {
  font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.dshq-learning-misconception-tags {
  display: flex; flex-wrap: wrap; gap: 4px 10px;
  font-size: 11px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere;
}
.dshq-learning-misconception-meta {
  display: flex; flex-wrap: wrap; gap: 4px 14px;
  font-size: 11px; color: var(--dsw-alias-label-secondary);
}
.dshq-learning-misconception .dshq-button { height: 26px; padding: 0 9px; font-size: 11.5px; }
.dshq-learning-history-row {
  display: flex; flex-direction: column; gap: 5px; min-width: 0;
  padding: 8px 11px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}
.dshq-learning-history-top {
  display: flex; align-items: center; gap: 6px 10px; flex-wrap: wrap;
  font-size: 11.5px; min-width: 0;
}
.dshq-learning-history-time {
  flex: 0 0 auto; color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.dshq-learning-history-deck, .dshq-learning-history-topic {
  min-width: 0; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere;
}
.dshq-learning-verdict {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 11.5px; font-weight: 600; color: var(--dsw-alias-label-secondary);
}
.dshq-learning-verdict.is-good { color: var(--dsw-alias-state-success-primary); }
.dshq-learning-verdict.is-bad { color: var(--dsw-alias-state-error-primary); }
.dshq-learning-history-meta {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px;
  font-size: 11px; color: var(--dsw-alias-label-tertiary); min-width: 0;
}
.dshq-learning-history-answers {
  display: flex; flex-wrap: wrap; gap: 4px 14px;
  font-size: 11.5px; color: var(--dsw-alias-label-secondary); min-width: 0;
}
.dshq-learning-more {
  display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap;
  font-size: 11.5px; color: var(--dsw-alias-label-tertiary);
}
.dshq-learning-more .dshq-button { height: 26px; padding: 0 9px; font-size: 11.5px; }
.dshq-learning-actions {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
}
.dshq-learning-actions .dshq-button { height: 28px; font-size: 12px; }
.dshq-summary-preview {
  margin: 0; padding: 10px 12px; max-height: 240px; overflow: auto;
  border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px; line-height: 1.55;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  white-space: pre-wrap; overflow-wrap: anywhere;
  user-select: text;
}
.dshq-summary-preview:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px;
}
.dshq-learning-footnotes { display: flex; flex-direction: column; gap: 4px; }
.dshq-learning-footnote {
  margin: 0; font-size: 11.5px; line-height: 1.55;
  color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere;
}
.dshq-learning .dshq-button:focus-visible,
.dshq-learning .dshq-filter:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px;
}
.dshq-learning-periods { align-items: center; }

@media (max-width: 720px) {
  .dshq-learning { padding: 12px 16px 18px; }
  .dshq-learning-section { padding: 11px 12px; }
  .dshq-learning-stats { grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); }
  .dshq-learning-actions .dshq-button { flex: 1 1 auto; justify-content: center; }
}
`

function injectStyles() {
  if (typeof document === 'undefined') return () => {}
  const tag = document.createElement('style')
  tag.dataset.plugin = 'dsh-quiz'
  tag.textContent = CSS
  document.head.appendChild(tag)
  return () => tag.remove()
}

/**
 * @module text
 * Tiny display helpers shared by the deck view and the accessible labels.
 *
 * Provides: letterOf.  Requires: nothing.
 */

function letterOf(index) {
  return String.fromCharCode(65 + index)
}

/**
 * @module math
 * LaTeX authoring support for deck prose.
 *
 * Decks are rendered by DSH's KaTeX-backed `MarkdownText`, so the authoring
 * convention is `$...$` (inline) and `$$...$$` (display).  Two helpers live
 * here, both pure and testable without React:
 *
 * - `toLatexMarkdown(text)` normalizes legacy decks: decks written before the
 *   convention used bare `_`/`^` scripts and Unicode math (`Σ`, `μ`, `²`).
 *   Text that already contains a `$` delimiter is returned untouched.  Other
 *   text is scanned for math-looking runs, those runs are converted to LaTeX
 *   commands and wrapped in `$...$`, and Chinese prose between them is left
 *   alone.  Unbalanced braces/commands leave the run as literal text instead
 *   of producing broken math.
 * - `latexPlainText(text)` produces a readable label for `aria-label`, where
 *   `MarkdownText` cannot be used.
 *
 * The renderer itself lives in components.js and only ever calls KaTeX through
 * `MarkdownText`; this module must not grow a second (Unicode) render path.
 */

const GREEK = {
  α: '\\alpha', β: '\\beta', γ: '\\gamma', δ: '\\delta', ε: '\\varepsilon',
  ζ: '\\zeta', η: '\\eta', θ: '\\theta', ι: '\\iota', κ: '\\kappa',
  λ: '\\lambda', μ: '\\mu', ν: '\\nu', ξ: '\\xi', π: '\\pi', ρ: '\\rho',
  σ: '\\sigma', τ: '\\tau', υ: '\\upsilon', φ: '\\varphi', χ: '\\chi',
  ψ: '\\psi', ω: '\\omega',
  Γ: '\\Gamma', Δ: '\\Delta', Θ: '\\Theta', Λ: '\\Lambda', Ξ: '\\Xi',
  Π: '\\Pi', Σ: '\\Sigma', Υ: '\\Upsilon', Φ: '\\Phi', Ψ: '\\Psi', Ω: '\\Omega',
}

const SYMBOLS = {
  '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∞': '\\infty', '√': '\\sqrt',
  '∈': '\\in', '∉': '\\notin', '×': '\\times', '·': '\\cdot', '⋅': '\\cdot',
  '÷': '\\div', '±': '\\pm', '∓': '\\mp', '≤': '\\le', '≥': '\\ge',
  '≠': '\\ne', '≈': '\\approx', '≡': '\\equiv', '∼': '\\sim', '~': '\\sim',
  '∝': '\\propto', '→': '\\to', '⇒': '\\Rightarrow', '↔': '\\leftrightarrow',
  '∪': '\\cup', '∩': '\\cap', '⊂': '\\subset', '⊆': '\\subseteq',
  '∅': '\\emptyset', '∀': '\\forall', '∃': '\\exists', '¬': '\\neg',
  '∧': '\\wedge', '∨': '\\vee', '∂': '\\partial', '∇': '\\nabla',
  '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil',
  '⟨': '\\langle', '⟩': '\\rangle', '⋯': '\\cdots', '…': '\\ldots',
  '⊙': '\\odot', '⊗': '\\otimes', '‖': '\\|', '−': '-', '′': "'",
  '½': '\\frac{1}{2}', '⅓': '\\frac{1}{3}', '¼': '\\frac{1}{4}', '¾': '\\frac{3}{4}',
}

const SUPERSCRIPT_DIGITS = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-',
}

const SUBSCRIPT_DIGITS = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  'ₐ': 'a', 'ₑ': 'e', 'ᵢ': 'i', 'ⱼ': 'j', 'ₖ': 'k', 'ₙ': 'n', 'ₚ': 'p', 'ᵣ': 'r', 'ₛ': 's', 'ₜ': 't',
  'ₓ': 'x', 'ₔ': 'e',
}

const COMBINING = {
  '\u0302': 'hat', '\u0304': 'bar', '\u0305': 'overline', '\u0307': 'dot',
  '\u0308': 'ddot', '\u0303': 'tilde', '\u030C': 'check',
}

const OPERATORS = new Set(['=', '+', '-', '*', '/', '<', '>', '|', '(', ')', '[', ']', '^', '_', '{', '}', ',', ';', ':'])
const OPENERS = new Set(['(', '[', '{', '|'])
const COMMAND_END = /[A-Za-z]/

function isAsciiLetter(ch) {
  return ch !== undefined && /[A-Za-z]/.test(ch)
}

function isDigit(ch) {
  return ch !== undefined && /[0-9]/.test(ch)
}

function isMathSymbol(ch) {
  return ch !== undefined && (Object.prototype.hasOwnProperty.call(GREEK, ch)
    || Object.prototype.hasOwnProperty.call(SYMBOLS, ch)
    || Object.prototype.hasOwnProperty.call(SUPERSCRIPT_DIGITS, ch)
    || Object.prototype.hasOwnProperty.call(SUBSCRIPT_DIGITS, ch)
    || Object.prototype.hasOwnProperty.call(COMBINING, ch))
}

function isOperator(ch) {
  return ch !== undefined && OPERATORS.has(ch)
}

/** Candidate starter: a backslash command, a math symbol, or a word/digit id. */
function startsMath(source, index) {
  const ch = source[index]
  // "·" and "…" are also Chinese separators; they may continue a run but never
  // start one, or "第 3 步 · 2×2" would become "$\cdot 2\times2$".
  if (ch === '·' || ch === '…' || ch === '⋯') return false
  if (ch === '\\') return true
  if (isMathSymbol(ch)) return true

  if (isAsciiLetter(ch)) {
    if (index > 0 && (isAsciiLetter(source[index - 1]) || isDigit(source[index - 1]))) return false
    let end = index
    while (end < source.length && isAsciiLetter(source[end])) end += 1
    const next = source[end]
    if (next === '_' || next === '^' || next === '(' || next === '[' || next === '|' || next === '\\') return true
    if (isDigit(next)) return true
    if (next === ':' && (isAsciiLetter(source[end + 1]) || isDigit(source[end + 1]) || isMathSymbol(source[end + 1]))) return true
    if (next !== undefined && isMathSymbol(next)) return true
    if (next === '-' && !isAsciiLetter(source[end + 1])) return true
    if (next !== undefined && isOperator(next) && next !== ',' && next !== ';' && next !== ':' && next !== '|') return true
    // "MSE = ..." / "min || ...": skip spaces before an operator or symbol
    let spaced = end
    while (spaced < source.length && source[spaced] === ' ') spaced += 1
    if (spaced > end && spaced < source.length) {
      const after = source[spaced]
      if (after === '=' || after === '|' || after === '+' || after === '-' || after === '/'
        || after === '<' || after === '>' || after === '×' || after === '·' || isMathSymbol(after)) return true
    }
    return false
  }

  if (isDigit(ch)) {
    if (index > 0 && (isAsciiLetter(source[index - 1]) || isDigit(source[index - 1]) || source[index - 1] === '.')) return false
    let end = index
    while (end < source.length && isDigit(source[end])) end += 1
    const next = source[end]
    if (next === ',' && isDigit(source[end + 1])) return true
    if (next === '.' && isDigit(source[end + 1])) return true
    if (next === '_' || next === '^' || next === '(' || next === '[') return true
    if (next !== undefined && isMathSymbol(next)) return true
    if (next !== undefined && isOperator(next) && next !== ',' && next !== ';' && next !== ':' && next !== '|') return true
    return false
  }

  return false
}

/** Whether a space at `space` may continue the run (next char is math-ish). */
function spaceContinues(source, space, previous, insideGroup = false) {
  let next = space
  while (next < source.length && source[next] === ' ') next += 1
  if (next >= source.length) return -1
  const ch = source[next]
  if (isDigit(ch) || isMathSymbol(ch) || isOperator(ch)) return next
  // Inside brackets/braces a space before a word is still math: f(x, y), E_q[log p(x)].
  if (isAsciiLetter(ch) && (insideGroup || OPERATORS.has(previous) || isMathSymbol(previous))) return next
  return -1
}

function scanRun(source, start) {
  let end = start
  let parenDepth = 0
  let braceDepth = 0
  while (end < source.length) {
    const ch = source[end]
    if (isAsciiLetter(ch) || isDigit(ch) || ch === '\\' || ch === "'") {
      end += 1
      continue
    }
    if (ch === '{') {
      braceDepth += 1
      end += 1
      continue
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1)
      end += 1
      continue
    }
    if (isMathSymbol(ch)) {
      end += 1
      continue
    }
    if (ch === '.' && isDigit(source[end - 1]) && isDigit(source[end + 1])) {
      end += 1
      continue
    }
    if (ch === '(' || ch === '[') {
      parenDepth += 1
      end += 1
      continue
    }
    if (ch === ')' || ch === ']') {
      parenDepth = Math.max(0, parenDepth - 1)
      end += 1
      continue
    }
    if (ch === ',' || ch === ';' || ch === ':') {
      const thousands = ch === ',' && isDigit(source[end - 1]) && isDigit(source[end + 1])
      if (parenDepth > 0 || braceDepth > 0 || thousands) {
        end += 1
        continue
      }
      break
    }
    if (ch === '|' || ch === '_' || ch === '^' || ch === '=' || ch === '+' || ch === '*' || ch === '<' || ch === '>') {
      end += 1
      continue
    }
    if (ch === '-') {
      // a hyphenated word ("K-means") is prose, not subtraction
      if (end > start && isAsciiLetter(source[end - 1]) && isAsciiLetter(source[end + 1])) break
      end += 1
      continue
    }
    if (ch === '/') {
      end += 1
      continue
    }
    if (ch === ' ') {
      const next = spaceContinues(source, end, source[end - 1], parenDepth > 0 || braceDepth > 0)
      if (next < 0) break
      end = next
      continue
    }
    break
  }
  return end
}

/** Convert one math run to LaTeX; returns null when it is not safe. */
function runToLatex(source, start, end) {
  let trimmed = end
  while (trimmed > start && /[\s=+\-*/^_,;:(<|]/.test(source[trimmed - 1])) trimmed -= 1
  if (trimmed <= start) return null
  const run = source.slice(start, trimmed)

  let depth = 0
  for (const ch of run) {
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth < 0) return null
    }
  }
  if (depth !== 0) return null
  if (/\\$/.test(run)) return null

  let latex = ''
  for (let i = 0; i < run.length; i += 1) {
    const ch = run[i]
    const combining = COMBINING[ch]
    if (combining !== undefined) {
      // attach to the previous single-letter atom: x̂ -> \hat{x}
      const match = /([A-Za-z])$/u.exec(latex)
      if (match) latex = `${latex.slice(0, -1)}\\${combining}{${match[1]}}`
      continue
    }
    if (SUPERSCRIPT_DIGITS[ch] !== undefined) {
      latex += `^${SUPERSCRIPT_DIGITS[ch]}`
      continue
    }
    if (SUBSCRIPT_DIGITS[ch] !== undefined) {
      latex += `_${SUBSCRIPT_DIGITS[ch]}`
      continue
    }
    const command = GREEK[ch] ?? SYMBOLS[ch]
    if (command !== undefined) {
      latex += command
      if (COMMAND_END.test(run[i + 1] ?? '')) latex += ' '
      continue
    }
    latex += ch
  }

  // Normalize `x_i` / `H_out` into `x_{i}` / `H_{out}` so LaTeX groups the
  // whole subscript, and leave already-braced scripts alone.
  latex = latex.replace(/(?<![\\])([_^])(?![{^])([A-Za-z0-9]+)/g, '$1{$2}')

  // A run must carry a math signal; otherwise "note (see)" would become math.
  const hasCore = /[_^\\{}]/.test(latex)
    || /[=+\-*/|<>]/.test(latex)
    || /[0-9]/.test(latex)
    || /[A-Za-z]\(/.test(latex)
  if (!hasCore) return null
  // "·" is also a Chinese list separator; never turn a lone one into $\cdot$.
  if (/^\\cdot$/.test(latex) || /^\\ldots$/.test(latex)) return null
  return { latex, end: trimmed }
}

/**
 * Normalize deck prose to the KaTeX Markdown convention.
 * @param value - authored deck text (LaTeX or legacy Unicode math)
 * @returns Markdown whose math is inside `$...$`
 */
function toLatexMarkdown(value) {
  const source = String(value ?? '')
  if (source.includes('$')) return source
  try {
    let out = ''
    let index = 0
    while (index < source.length) {
      if (!startsMath(source, index)) {
        out += source[index]
        index += 1
        continue
      }
      // Pick up letters/digits glued to a symbol, plus an immediately adjacent
      // opening bracket: "(0,0)" is one atom, not "($0,0)$".
      let start = index
      while (start > 0 && (isAsciiLetter(source[start - 1]) || isDigit(source[start - 1]))) {
        if (out.endsWith('$')) break
        out = out.slice(0, -1)
        start -= 1
      }
      if (start > 0 && (source[start - 1] === '(' || source[start - 1] === '[') && !out.endsWith('$')) {
        out = out.slice(0, -1)
        start -= 1
      }
      let run = runToLatex(source, start, scanRun(source, start))
      if (run !== null && (source[run.end] === ')' || source[run.end] === ']')) {
        const expected = source[run.end] === ')' ? '(' : '['
        if (run.latex.split(expected).length === run.latex.split(expected === '(' ? ')' : ']').length) {
          run = { latex: `${run.latex}${source[run.end]}`, end: run.end + 1 }
        }
      }
      if (run === null) {
        out += source[index]
        index += 1
        continue
      }
      out += `$${run.latex}$`
      index = run.end
    }
    return out
  } catch {
    return source
  }
}

/**
 * Deck text is agent-authored; `MarkdownText` would happily render an HTTP(S)
 * image or link, which would fetch a remote URL from the local UI.  Drop image
 * and link syntax before rendering, keeping only the visible text (the panel's
 * "no external requests" property must survive Markdown support).
 */
function neutralizeMarkdownMedia(value) {
  try {
    return String(value ?? '')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  } catch {
    return String(value ?? '')
  }
}

/**
 * Split a markdown document into fenced-code and prose segments, applying
 * `transform` only to prose.  An unclosed fence is preserved verbatim rather
 * than partially normalized.  Fences are CommonMark-shaped: up to three
 * leading spaces, then three or more backticks or tildes; a closing fence must
 * use the same character and be at least as long.
 */
function mapOutsideFences(value, transform) {
  const text = String(value ?? '')
  const lines = text.split('\n')
  const out = []
  let prose = []
  let fence = null

  const flushProse = () => {
    if (prose.length === 0) return
    out.push(transform(prose.join('\n')))
    prose = []
  }

  for (const line of lines) {
    const bare = line.endsWith('\r') ? line.slice(0, -1) : line
    if (fence === null) {
      const open = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(bare)
      if (open !== null) {
        flushProse()
        fence = { char: open[1][0], length: open[1].length, lines: [line] }
      } else {
        prose.push(line)
      }
      continue
    }

    fence.lines.push(line)
    const close = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/.exec(bare)
    if (close !== null && close[1][0] === fence.char && close[1].length >= fence.length) {
      out.push(fence.lines.join('\n'))
      fence = null
    }
  }

  if (fence !== null) out.push(fence.lines.join('\n'))
  else flushProse()
  return out.join('\n')
}

/**
 * Normalize deck prose for `MarkdownText` while leaving fenced code untouched.
 * Mermaid source is not math: `A[输入 x_1] --> B` must reach the diagram
 * renderer byte-for-byte, and media-looking markup inside a fence must stay
 * literal.  Prose still gets the legacy Unicode→LaTeX pass and the remote-media
 * guard.
 */
function normalizeDeckMarkdown(value) {
  try {
    return mapOutsideFences(value, (segment) => neutralizeMarkdownMedia(toLatexMarkdown(segment)))
  } catch {
    return String(value ?? '')
  }
}

/** Escape one user-authored cell for LaTeX text mode. */
function latexEscapeCell(value) {
  let out = ''
  for (const ch of String(value ?? '')) {
    if (ch === '\\') out += '\\textbackslash{}'
    else if ('&%#$_{}'.includes(ch)) out += `\\${ch}`
    else if (ch === '~') out += '\\textasciitilde{}'
    else if (ch === '^') out += '\\textasciicircum{}'
    else out += ch
  }
  return out
}

/** One numeric cell: ASCII digits and minus (KaTeX rejects U+2212). */
function latexCell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return latexEscapeCell(value)
}

/**
 * Build a KaTeX bmatrix from a rectangular numeric/string matrix.
 * @param matrix - rows of cells (already validated by the Host)
 * @returns LaTeX source without delimiters: `\begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix}`
 */
function matrixToLatex(matrix) {
  const rows = (matrix ?? []).map((row) => row.map(latexCell).join(' & '))
  return `\\begin{bmatrix} ${rows.join(' \\\\ ')} \\end{bmatrix}`
}

/** Plain, accessible view of a matrix: "[1, 2; 3, 4]". */
function matrixToPlain(matrix) {
  const rows = (matrix ?? []).map((row) => row.map((cell) => (
    typeof cell === 'number' && Number.isFinite(cell) ? String(cell) : String(cell ?? '')
  )).join(', '))
  return `[${rows.join('; ')}]`
}

const LATEX_TO_TEXT = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', varepsilon: 'ε', epsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ',
  varphi: 'φ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ',
  Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  sum: 'Σ', prod: 'Π', int: '∫', infty: '∞', in: '∈', notin: '∉', times: '×',
  cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', ge: '≥', ne: '≠',
  approx: '≈', equiv: '≡', sim: '∼', propto: '∝', to: '→',
  Rightarrow: '⇒', leftrightarrow: '↔', cup: '∪', cap: '∩', subset: '⊂',
  subseteq: '⊆', emptyset: '∅', forall: '∀', exists: '∃', neg: '¬', land: '∧',
  lor: '∨', partial: '∂', nabla: '∇', lfloor: '⌊', rfloor: '⌋', lceil: '⌈',
  rceil: '⌉', langle: '⟨', rangle: '⟩', cdots: '⋯', ldots: '…', odot: '⊙',
  otimes: '⊗', hat: '', bar: '', overline: '', frac: '/', sqrt: '√',
}

/** Readable plain text for `aria-label` / titles that cannot host Markdown. */
function latexPlainText(value) {
  try {
    return neutralizeMarkdownMedia(toLatexMarkdown(value))
      .replace(/\$\$?/g, '')
      .replace(/\\(?:left|right|big|Big|bigg|Bigg|quad|qquad|,|;|:|!)/g, ' ')
      .replace(/\\([A-Za-z]+)/g, (match, name) => (LATEX_TO_TEXT[name] ?? name))
      .replace(/[{}]/g, '')
      .replace(/[_^]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  } catch {
    return String(value ?? '')
  }
}

/**
 * @module state
 * Pure progress/queue helpers over the persisted shape:
 * `{ deckId, qi, answers, mistakes, tab, view }`.
 *
 * Every function here is pure and side-effect free; the page component owns the
 * React state.
 *
 * Provides: folderKeyOf, groupDecks, normalizeCollapsedFolders,
 * toggleCollapsedFolder, withoutDeckAnswers, withoutDeckMistakes, readStored, MISTAKE_SEP,
 * mistakeKey, splitMistakeKey, normalizeMistakes, resolveQueueItem, mistakeRows,
 * isMultiAnswer, correctIndexes, toPickIndexes, togglePickIndex, isCorrectAnswer, lettersFor,
 * optionState,
 * formatTime, deckFingerprint, diffDecks, refreshSummary, fetchDecks.
 * Requires: STORAGE_KEY (base.js).
 */

/** Folder key is the deck's trimmed subject; an empty subject is uncategorized. */
function folderKeyOf(deck) {
  return deck !== null && typeof deck === 'object' && typeof deck.subject === 'string'
    ? deck.subject.trim()
    : ''
}

/**
 * Group decks into course folders without changing their per-folder order.
 * The uncategorized group (`''`) always sorts last.
 */
function groupDecks(decks) {
  const groups = new Map()
  for (const deck of Array.isArray(decks) ? decks : []) {
    const key = folderKeyOf(deck)
    if (!groups.has(key)) groups.set(key, { key, decks: [] })
    groups.get(key).decks.push(deck)
  }
  return [...groups.values()].sort((left, right) => {
    if (left.key === '') return 1
    if (right.key === '') return -1
    return left.key.localeCompare(right.key, 'zh')
  })
}

/** Accept only unique folder-name strings; `''` is the uncategorized folder. */
function normalizeCollapsedFolders(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const key = item.trim()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

/** Toggle one folder key; returns a fresh normalized array. */
function toggleCollapsedFolder(collapsed, key) {
  const current = normalizeCollapsedFolders(collapsed)
  if (typeof key !== 'string') return current
  const normalized = key.trim()
  return current.includes(normalized)
    ? current.filter((item) => item !== normalized)
    : [...current, normalized]
}

function withoutDeckAnswers(answers, deckId) {
  const next = { ...answers }
  delete next[deckId]
  return next
}

function withoutDeckMistakes(mistakes, deckId) {
  const next = {}
  for (const [key, record] of Object.entries(mistakes)) {
    const parts = splitMistakeKey(key)
    if (parts !== null && parts[0] === deckId) continue
    next[key] = record
  }
  return next
}

function readStored() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

const MISTAKE_SEP = '::'

function mistakeKey(deckId, qid) {
  return `${deckId}${MISTAKE_SEP}${qid}`
}

function splitMistakeKey(key) {
  const at = key.indexOf(MISTAKE_SEP)
  if (at <= 0 || at + MISTAKE_SEP.length >= key.length) return null
  return [key.slice(0, at), key.slice(at + MISTAKE_SEP.length)]
}

function normalizeMistakes(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out = {}
  for (const [key, record] of Object.entries(raw)) {
    if (record === null || typeof record !== 'object' || Array.isArray(record)) continue
    const wrong = Number.isFinite(record.wrong) && record.wrong > 0 ? Math.floor(record.wrong) : 1
    const lastAt = Number.isFinite(record.lastAt) ? record.lastAt : Date.now()
    const masteredAt = Number.isFinite(record.masteredAt) ? record.masteredAt : null
    const rawPick = Array.isArray(record.lastPick)
      ? record.lastPick.filter((entry) => Number.isInteger(entry)).sort((left, right) => left - right)
      : record.lastPick
    const lastPick = Array.isArray(rawPick)
      ? (rawPick.length > 0 ? rawPick : null)
      : (Number.isInteger(rawPick) ? rawPick : null)
    out[key] = { wrong, lastAt, masteredAt, lastPick }
  }
  return out
}

/** True for a deck question that carries `answers` instead of `answer`. */
function isMultiAnswer(question) {
  return question !== null && typeof question === 'object' && Array.isArray(question.answers)
}

/** The correct option indexes for either question shape. */
function correctIndexes(question) {
  if (isMultiAnswer(question)) return question.answers
  return question && Number.isInteger(question.answer) ? [question.answer] : []
}

/** Normalize a stored answer (number, array, or junk) to an index list. */
function toPickIndexes(value) {
  if (Array.isArray(value)) return value.filter((entry) => Number.isInteger(entry))
  return Number.isInteger(value) ? [value] : []
}

/** Toggle one index in a sorted multi-select list. */
function togglePickIndex(picks, index) {
  const current = toPickIndexes(picks)
  return current.includes(index)
    ? current.filter((entry) => entry !== index)
    : [...current, index].sort((left, right) => left - right)
}

/** Exact set match: multi-select has no partial credit. */
function isCorrectAnswer(question, value) {
  const correct = [...correctIndexes(question)].sort((left, right) => left - right)
  const picks = [...toPickIndexes(value)].sort((left, right) => left - right)
  if (picks.length !== correct.length) return false
  return picks.every((pick, index) => pick === correct[index])
}

/** "A, C" for a value; used by verdict cards and the mistake log. */
function lettersFor(value) {
  return [...toPickIndexes(value)].sort((left, right) => left - right).map(letterOf).join(', ')
}

/**
 * Visual state of one option after (or before) answering.  `selected` is the
 * pre-submit draft state for multi-select and is handled by the component; this
 * function only describes the graded states.
 */
function optionState(question, picked, index) {
  if (picked === null || picked === undefined) return 'idle'
  if (isMultiAnswer(question)) {
    const picks = new Set(toPickIndexes(picked))
    const correct = new Set(correctIndexes(question))
    if (picks.has(index)) return correct.has(index) ? 'picked-correct' : 'picked-wrong'
    return correct.has(index) ? 'reveal-correct' : 'dim'
  }
  if (picked === question.answer) return index === picked ? 'picked-correct' : 'dim'
  if (index === picked) return 'picked-wrong'
  if (index === question.answer) return 'reveal-correct'
  return 'dim'
}

function resolveQueueItem(decks, item) {
  const deck = decks.find((entry) => entry.id === item.deckId)
  if (!deck) return null
  const question = deck.questions.find((entry) => entry.id === item.qid)
  if (!question) return null
  return { deck, question }
}

function mistakeRows(decks, mistakes) {
  const rows = []
  for (const [key, rec] of Object.entries(mistakes)) {
    const parts = splitMistakeKey(key)
    if (!parts) continue
    const [deckId, qid] = parts
    const deck = decks.find((entry) => entry.id === deckId) ?? null
    const question = deck ? (deck.questions.find((entry) => entry.id === qid) ?? null) : null
    rows.push({ key, deckId, qid, deck, question, rec })
  }
  rows.sort((left, right) => {
    const leftOpen = left.rec.masteredAt === null ? 0 : 1
    const rightOpen = right.rec.masteredAt === null ? 0 : 1
    if (leftOpen !== rightOpen) return leftOpen - rightOpen
    return (right.rec.lastAt || 0) - (left.rec.lastAt || 0)
  })
  return rows
}

function formatTime(ts) {
  if (!Number.isFinite(ts)) return ''
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    })
  } catch {
    return ''
  }
}

/**
 * Fingerprint one deck for change detection.  The Host sends whole decks, so a
 * stable JSON string is enough to tell "same deck" from "same id, new content"
 * (a `quiz_save_deck` overwrite) without a version field.
 */
function deckFingerprint(deck) {
  return JSON.stringify(deck)
}

/**
 * Compare two deck lists by id + content.
 * @returns {{added: string[], updated: string[], removed: string[]}}
 */
function diffDecks(previous, next) {
  const before = new Map((previous ?? []).map((deck) => [deck.id, deckFingerprint(deck)]))
  const after = new Map((next ?? []).map((deck) => [deck.id, deckFingerprint(deck)]))
  const added = [...after.keys()].filter((id) => !before.has(id))
  const updated = [...after.keys()].filter((id) => before.has(id) && before.get(id) !== after.get(id))
  const removed = [...before.keys()].filter((id) => !after.has(id))
  return { added, updated, removed }
}

/** What the refresh status line reports: totals plus the delta since last load. */
function refreshSummary(previous, next, at = Date.now()) {
  const diff = diffDecks(previous, next)
  const list = next ?? []
  return {
    at,
    total: list.length,
    userCount: list.length,
    added: diff.added,
    updated: diff.updated,
    removed: diff.removed,
    changed: diff.added.length + diff.updated.length + diff.removed.length,
  }
}

async function fetchDecks(signal) {
  const response = await fetch(`${ENDPOINT}?ts=${Date.now()}`, {
    signal,
    headers: { accept: 'application/json' },
    cache: 'no-store',
    credentials: 'same-origin',
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = await response.json()
  if (data === null || typeof data !== 'object' || !Array.isArray(data.decks)) {
    throw new Error('unexpected payload')
  }
  return data
}

/**
 * @module learning-core
 * Framework-free Learning Core: generic LearningEvent envelopes, the versioned
 * event-store JSON codec, knowledge-id normalization, period filtering and
 * activity summaries over envelope fields only.
 *
 * Boundary: this module never interprets a source/type-specific payload and
 * has no browser, framework, persistence or module dependencies. Source
 * producers own payload validation and event projection; source-specific
 * analytics consume their own projected records. Keys, backups, caps, legacy
 * adapters and UI concerns stay outside this file.
 *
 * Everything is a top-level declaration because the build concatenates this
 * file before its consumers; there are no imports or exports.
 *
 * Provides: LEARNING_EVENT_SCHEMA_VERSION, LEARNING_STORE_SCHEMA_VERSION,
 * LEARNING_EVENT_ID_MAX, validateLearningEnvelope,
 * normalizeLearningKnowledgeIds, emptyLearningStore, serializeLearningStore,
 * parseLearningStoreValue, parseLearningStore,
 * filterLearningEventsByPeriod, summarizeLearningActivity.
 * Requires: none.
 */

const LEARNING_EVENT_SCHEMA_VERSION = 1
const LEARNING_STORE_SCHEMA_VERSION = 2
const LEARNING_EVENT_ID_MAX = 128
const LEARNING_CORE_CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/* ------------------------------------------------------- generic helpers */

/** Own-property read that never consults the prototype chain. */
function learningCoreOwn(value, key) {
  return value !== null && typeof value === 'object'
    && Object.prototype.hasOwnProperty.call(value, key)
}

/** Trimmed string, or '' for any non-string. */
function learningCoreString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * A JSON value, as accepted by JSON.stringify: null, string, finite number,
 * boolean, or a plain object/array whose nested values are all JSON values.
 * Rejects cycles and non-plain objects (dates, maps, functions, undefined).
 */
function learningCoreIsJsonValue(value, ancestors) {
  if (value === null) return true
  const type = typeof value
  if (type === 'string' || type === 'boolean') return true
  if (type === 'number') return Number.isFinite(value)
  if (type !== 'object') return false
  if (ancestors.has(value)) return false
  ancestors.add(value)
  let valid = true
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!learningCoreIsJsonValue(value[index], ancestors)) {
        valid = false
        break
      }
    }
  } else if (Object.prototype.toString.call(value) !== '[object Object]') {
    valid = false
  } else {
    const keys = Object.keys(value)
    for (let index = 0; index < keys.length; index += 1) {
      if (!learningCoreIsJsonValue(value[keys[index]], ancestors)) {
        valid = false
        break
      }
    }
  }
  ancestors.delete(value)
  return valid
}

/** Compare strings by Unicode code point, not UTF-16 code unit or locale. */
function learningCoreCompareCodePoints(left, right) {
  const a = String(left)
  const b = String(right)
  if (a === b) return 0
  const leftChars = Array.from(a)
  const rightChars = Array.from(b)
  const shared = Math.min(leftChars.length, rightChars.length)
  for (let index = 0; index < shared; index += 1) {
    const x = leftChars[index].codePointAt(0)
    const y = rightChars[index].codePointAt(0)
    if (x !== y) return x < y ? -1 : 1
  }
  if (leftChars.length === rightChars.length) return 0
  return leftChars.length < rightChars.length ? -1 : 1
}

/** UTC calendar day for an epoch millisecond, or null when out of Date range. */
function learningCoreUtcDate(timestamp) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().slice(0, 10)
}

/* --------------------------------------------------------- envelope API */

/**
 * Validate only the generic envelope. No payload field is interpreted.
 *
 * v1 requires id (trimmed, 1..128), source/type (trimmed, nonempty, no control
 * characters), finite timestamp, string subject, an array of trimmed nonempty
 * string knowledgeIds, and an own JSON-value payload. Future envelope versions
 * (integer > 1) require only id, version, source, type and an own payload so
 * their extra fields and payloads can round-trip without this version
 * understanding them. The input object is never mutated and is returned as
 * `event`; unknown fields and payload values are preserved as-is.
 *
 * @param {*} raw candidate event
 * @returns {null|{kind:'v1'|'future', event:Object, id:string, source:string, type:string, schemaVersion:number}}
 */
function validateLearningEnvelope(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const version = raw.schemaVersion
  if (!Number.isInteger(version) || version < 1) return null

  const id = learningCoreString(raw.id)
  if (id === '' || id.length > LEARNING_EVENT_ID_MAX) return null

  const source = learningCoreString(raw.source)
  const type = learningCoreString(raw.type)
  if (source === '' || LEARNING_CORE_CONTROL_CHARS.test(source)) return null
  if (type === '' || LEARNING_CORE_CONTROL_CHARS.test(type)) return null

  if (!learningCoreOwn(raw, 'payload')) return null
  if (!learningCoreIsJsonValue(raw.payload, new Set())) return null

  if (version === LEARNING_EVENT_SCHEMA_VERSION) {
    if (!Number.isFinite(raw.timestamp)) return null
    if (typeof raw.subject !== 'string') return null
    if (!Array.isArray(raw.knowledgeIds)) return null
    for (let index = 0; index < raw.knowledgeIds.length; index += 1) {
      const knowledgeId = raw.knowledgeIds[index]
      if (typeof knowledgeId !== 'string' || knowledgeId.trim() === '') return null
    }
  }

  return {
    kind: version === LEARNING_EVENT_SCHEMA_VERSION ? 'v1' : 'future',
    event: raw,
    id,
    source,
    type,
    schemaVersion: version,
  }
}

/**
 * Normalize knowledge ids for producers: trimmed nonempty strings, unique in
 * first-seen order. Non-arrays and invalid entries contribute nothing. No
 * syntax rule, length cap or count cap is imposed here; the Host owns the
 * authoring-time acceptance policy.
 *
 * @param {*} value candidate knowledge-id list
 * @returns {string[]}
 */
function normalizeLearningKnowledgeIds(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const id = entry.trim()
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/* ------------------------------------------------------------ store API */

/** A new empty schema-2 event store. */
function emptyLearningStore() {
  return { schemaVersion: LEARNING_STORE_SCHEMA_VERSION, events: [] }
}

/**
 * Serialize a schema-2 store. Only base-valid envelopes are included; valid
 * unknown/future events are written as the same objects, in input order,
 * without normalization or id de-duplication. Malformed entries are skipped
 * and nothing in the input is mutated.
 *
 * @param {*} events candidate events
 * @returns {string} JSON for `{schemaVersion: 2, events: [...]}`
 */
function serializeLearningStore(events) {
  const retained = []
  if (Array.isArray(events)) {
    for (const candidate of events) {
      const validated = validateLearningEnvelope(candidate)
      if (validated !== null) retained.push(validated.event)
    }
  }
  return JSON.stringify({
    schemaVersion: LEARNING_STORE_SCHEMA_VERSION,
    events: retained,
  })
}

/** Corrupt/unsupported parse result with the common shape. */
function learningCoreStoreFailure(status, error) {
  return { status, events: [], dropped: 0, duplicates: 0, error }
}

/**
 * Parse an already-JSON-parsed schema-2 store. Only the generic store envelope
 * is checked; payloads are opaque. Malformed base envelopes are dropped and
 * counted. Ids are unique across all types (first occurrence wins), so a
 * duplicate is counted and omitted, never rewritten. Valid unknown/future
 * events are included as the original objects. No source/type classification is
 * attempted here.
 *
 * @param {*} parsed decoded JSON value
 * @returns {{status:'ok'|'corrupt'|'unsupported', events:Object[], dropped:number, duplicates:number, error:string|null}}
 */
function parseLearningStoreValue(parsed) {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return learningCoreStoreFailure('corrupt', 'invalid-schema')
  }
  if (parsed.schemaVersion !== LEARNING_STORE_SCHEMA_VERSION) {
    return learningCoreStoreFailure('unsupported', 'unsupported-version')
  }
  if (!Array.isArray(parsed.events)) {
    return learningCoreStoreFailure('corrupt', 'invalid-schema')
  }

  const events = []
  const seen = new Set()
  let dropped = 0
  let duplicates = 0
  for (const candidate of parsed.events) {
    const validated = validateLearningEnvelope(candidate)
    if (validated === null) {
      dropped += 1
      continue
    }
    if (seen.has(validated.id)) {
      duplicates += 1
      continue
    }
    seen.add(validated.id)
    events.push(validated.event)
  }
  return { status: 'ok', events, dropped, duplicates, error: null }
}

/**
 * Parse a raw stored string. Null and '' mean an empty store; bad JSON or any
 * other non-string value is corrupt; otherwise the parsed value goes through
 * parseLearningStoreValue. Never mutates anything.
 *
 * @param {*} raw stored JSON text (or missing value)
 * @returns {{status:'ok'|'empty'|'corrupt'|'unsupported', events:Object[], dropped:number, duplicates:number, error:string|null}}
 */
function parseLearningStore(raw) {
  if (raw === null || raw === '') {
    return { status: 'empty', events: [], dropped: 0, duplicates: 0, error: null }
  }
  if (typeof raw !== 'string') return learningCoreStoreFailure('corrupt', 'invalid-json')
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return learningCoreStoreFailure('corrupt', 'invalid-json')
  }
  return parseLearningStoreValue(parsed)
}

/* ----------------------------------------------------- generic analytics */

/**
 * Rolling-window filter over envelope timestamps. Mirrors the existing
 * period-filter semantics: non-array input -> []; 'all' and any unknown period
 * return a shallow copy of every entry; '7d' and '30d' keep entries whose
 * timestamp (read with getTimestamp, default event.timestamp) falls in the
 * inclusive UTC-epoch window. Non-object entries and non-finite timestamps are
 * skipped in windowed modes. Input is never mutated.
 *
 * @param {*} events candidate events
 * @param {*} period '7d' | '30d' | anything else for no window
 * @param {number} [now] window end in epoch milliseconds
 * @param {function(Object):number} [getTimestamp] envelope timestamp reader
 * @returns {Array}
 */
function filterLearningEventsByPeriod(
  events,
  period,
  now = Date.now(),
  getTimestamp = (event) => event.timestamp,
) {
  if (!Array.isArray(events)) return []
  if (period !== '7d' && period !== '30d') return events.slice()
  const days = period === '7d' ? 7 : 30
  const cutoff = now - days * 86400000
  const readTimestamp = typeof getTimestamp === 'function'
    ? getTimestamp
    : (event) => event.timestamp
  const inWindow = []
  for (const event of events) {
    if (!event || typeof event !== 'object') continue
    const timestamp = readTimestamp(event)
    if (!Number.isFinite(timestamp)) continue
    if (timestamp >= cutoff && timestamp <= now) inWindow.push(event)
  }
  return inWindow
}

/**
 * Summarize general learning activity using envelope fields only. An event is
 * counted when it is a non-array object with a finite timestamp and a trimmed
 * nonempty string source. It contributes to eventCount, its source, its UTC
 * activity day (timestamp floored), and its knowledge ids. Events with no
 * valid knowledge ids still count everywhere else and also increment
 * untaggedEventCount. Knowledge ids are unique per event. Payload is never
 * read, so reading/experiment-style and unknown event types participate
 * without needing any source-specific field.
 *
 * Rows: activeDates sorted by date ascending; sources and knowledgeExposure
 * sorted by eventCount descending, then code-point ascending.
 *
 * @param {*} events candidate events
 * @returns {{eventCount:number, activeDates:Array, sources:Array, knowledgeExposure:Array, untaggedEventCount:number}}
 */
function summarizeLearningActivity(events) {
  const summary = {
    eventCount: 0,
    activeDates: [],
    sources: [],
    knowledgeExposure: [],
    untaggedEventCount: 0,
  }
  if (!Array.isArray(events)) return summary

  const dates = new Map()
  const sources = new Map()
  const knowledge = new Map()

  for (const event of events) {
    if (event === null || typeof event !== 'object' || Array.isArray(event)) continue
    if (!Number.isFinite(event.timestamp)) continue
    const source = learningCoreString(event.source)
    if (source === '') continue

    summary.eventCount += 1
    sources.set(source, (sources.get(source) || 0) + 1)

    const day = learningCoreUtcDate(Math.floor(event.timestamp))
    if (day !== null) dates.set(day, (dates.get(day) || 0) + 1)

    const ids = normalizeLearningKnowledgeIds(event.knowledgeIds)
    if (ids.length === 0) {
      summary.untaggedEventCount += 1
    } else {
      for (const id of ids) knowledge.set(id, (knowledge.get(id) || 0) + 1)
    }
  }

  summary.activeDates = Array.from(dates, ([date, eventCount]) => ({ date, eventCount }))
    .sort((left, right) => (
      left.date < right.date ? -1 : left.date > right.date ? 1 : 0
    ))
  summary.sources = Array.from(sources, ([source, eventCount]) => ({ source, eventCount }))
    .sort((left, right) => (
      (right.eventCount - left.eventCount)
      || learningCoreCompareCodePoints(left.source, right.source)
    ))
  summary.knowledgeExposure = Array.from(knowledge, ([knowledgeId, eventCount]) => ({
    knowledgeId,
    eventCount,
  })).sort((left, right) => (
    (right.eventCount - left.eventCount)
    || learningCoreCompareCodePoints(left.knowledgeId, right.knowledgeId)
  ))

  return summary
}

/**
 * @module history
 * Learning history: stable question fingerprints, per-attempt normalization,
 * the quiz `quiz.attempt` event adapter, and a guarded versioned localStorage
 * store.
 *
 * The current store is schema 2 (`{schemaVersion: 2, events: [...]}`) and holds
 * generic LearningEvent envelopes. Quiz attempts are encoded as the exact
 * `(source: 'quiz', type: 'quiz.attempt', schemaVersion: 1)` event. A legacy
 * schema-1 `{schemaVersion: 1, attempts: [...]}` value is read as quiz events
 * in memory and is only converted on the first write, after its exact raw
 * string has been copied to the backup key. Reads never write.
 *
 * Everything here is plain top-level script code (the build concatenates it
 * into one classic bundle): no imports/exports, no TextEncoder/BigInt/crypto
 * at load time, and every storage access is wrapped so a broken or full
 * localStorage can never throw into the UI.
 *
 * Provides: HISTORY_SCHEMA_VERSION, HISTORY_STORE_SCHEMA_VERSION,
 * QUIZ_EVENT_SOURCE, QUIZ_EVENT_TYPE, CONFIDENCE_LEVELS, LEARNING_MODES,
 * canonicalQuestionForVersion, questionVersion, createAttemptId,
 * misconceptionEvidence, buildLearningAttempt, normalizeAttempt,
 * toQuizAttemptEvent, quizAttemptFromEvent, attemptsFromEvents, emptyHistory,
 * parseHistory, serializeHistory, getHistoryStorage, readHistory, appendAttempt,
 * clearLearningHistory, purgeDeckHistory, subscribeHistory,
 * countQuestionAttempts, utf8ByteLength.
 * Requires: HISTORY_KEY, HISTORY_BACKUP_KEY, HISTORY_MAX_ATTEMPTS,
 * HISTORY_MAX_BYTES (base.js), correctIndexes / isMultiAnswer (state.js),
 * learning-core.js (envelope + store codec).
 */

const HISTORY_SCHEMA_VERSION = 1
// Current store envelope schema; schema 1 is the read-only legacy flat store.
const HISTORY_STORE_SCHEMA_VERSION = LEARNING_STORE_SCHEMA_VERSION
const QUIZ_EVENT_SOURCE = 'quiz'
const QUIZ_EVENT_TYPE = 'quiz.attempt'
const CONFIDENCE_LEVELS = Object.freeze([1, 2, 3, 4])
const LEARNING_MODES = Object.freeze(['practice', 'retry', 'review', 'transfer'])
const HISTORY_QUESTION_VERSION_PATTERN = /^qfv1:[0-9a-f]{16}$/
const HISTORY_ID_MAX = 128

/* Exact quiz-event shape.  Both the envelope and the payload are closed: an
 * extra/missing key quarantines the raw event instead of guessing. */
const HISTORY_QUIZ_EVENT_KEYS = ['id', 'schemaVersion', 'source', 'type', 'timestamp', 'subject', 'knowledgeIds', 'payload']
const HISTORY_QUIZ_PAYLOAD_REQUIRED_KEYS = [
  'deckId', 'questionId', 'questionVersion', 'topic', 'selected', 'correctAnswers',
  'isCorrect', 'confidence', 'mode', 'attemptNumber', 'explanationViewedBefore', 'misconceptionIds',
]
const HISTORY_QUIZ_PAYLOAD_OPTIONAL_KEYS = ['startedAt', 'activeDurationMs', 'variantFamilyId']

/* ---------------------------------------------------------------- helpers */

/** Own-property read; prototype-pollution-esque keys are never consulted. */
function historyOwn(value, key) {
  return value !== null && typeof value === 'object'
    && Object.prototype.hasOwnProperty.call(value, key)
}

function historyObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null
}

/** True when `object` owns exactly the keys in `keys` (no missing, no extra). */
function historyExactKeys(object, keys) {
  const source = historyObject(object)
  if (source === null) return false
  const actual = Object.keys(source)
  if (actual.length !== keys.length) return false
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) return false
  }
  return true
}

function historyTrimmed(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Semantic JSON equality (object key order is irrelevant). */
function historyJsonEqual(left, right) {
  if (left === right) return true
  if (left === null || right === null) return false
  if (typeof left !== typeof right) return false
  if (typeof left !== 'object') return false
  const leftIsArray = Array.isArray(left)
  const rightIsArray = Array.isArray(right)
  if (leftIsArray !== rightIsArray) return false
  if (leftIsArray) {
    if (left.length !== right.length) return false
    for (let index = 0; index < left.length; index += 1) {
      if (!historyJsonEqual(left[index], right[index])) return false
    }
    return true
  }
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) return false
  for (const key of leftKeys) {
    if (!historyOwn(right, key) || !historyJsonEqual(left[key], right[key])) return false
  }
  return true
}

/** Trimmed id of 1..128 chars, or '' when missing/blank/too long. */
function historyIdValue(value) {
  const text = historyTrimmed(value)
  return text.length >= 1 && text.length <= HISTORY_ID_MAX ? text : ''
}

/** Unique trimmed nonempty strings, in first-seen order. */
function historyStringList(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const text = entry.trim()
    if (text === '' || seen.has(text)) continue
    seen.add(text)
    out.push(text)
  }
  return out
}

/**
 * Sort/dedupe a selection value (number or array), dropping anything that is
 * not a nonnegative integer index.  Empty means "nothing usable selected".
 */
function historyIndexList(value) {
  if (!Array.isArray(value) && !Number.isInteger(value)) return []
  const seen = new Set()
  for (const entry of Array.isArray(value) ? value : [value]) {
    if (!Number.isInteger(entry) || entry < 0) continue
    seen.add(entry)
  }
  return [...seen].sort((left, right) => left - right)
}

/** Strict index list for stored records/build input: any invalid entry rejects it. */
function historyStrictIndexList(value) {
  if (!Array.isArray(value) || value.length === 0) return null
  const seen = new Set()
  for (const entry of value) {
    if (!Number.isInteger(entry) || entry < 0) return null
    seen.add(entry)
  }
  return [...seen].sort((left, right) => left - right)
}

/** A single selection value: a nonnegative integer or a non-empty list of them. */
function historyStrictSelection(value) {
  if (Number.isInteger(value) && value >= 0) return [value]
  return historyStrictIndexList(value)
}

function historyCloneValue(value) {
  if (Array.isArray(value)) {
    const out = []
    for (let index = 0; index < value.length; index += 1) {
      out.push(historyCloneValue(value[index]))
    }
    return out
  }
  const object = historyObject(value)
  if (object !== null) {
    const out = {}
    for (const key of Object.keys(object)) out[key] = historyCloneValue(object[key])
    return out
  }
  return value
}

/* ------------------------------------------- canonical question fingerprint */

function historyCanonicalInput(entry) {
  const object = historyObject(entry)
  const label = object !== null && typeof object.label === 'string' ? object.label : ''
  if (object !== null && historyOwn(object, 'matrix')) {
    return { label, matrix: historyCloneValue(object.matrix) }
  }
  return { label, scalar: object !== null ? historyCloneValue(object.scalar) : null }
}

function historyCanonicalOption(entry) {
  const object = historyObject(entry) || {}
  const rawKind = typeof object.kind === 'string' ? object.kind : ''
  const hasMatrix = historyOwn(object, 'matrix')
  const text = typeof object.text === 'string' ? object.text : ''
  if (rawKind === 'matrix' || (rawKind !== 'text' && hasMatrix)) {
    return { kind: 'matrix', matrix: historyCloneValue(object.matrix) }
  }
  return { kind: rawKind === '' ? 'text' : rawKind, text }
}

/**
 * The canonical answer-semantics object for a question.  Display/editorial
 * fields (id, topic, level, formula, steps, pitfall, option note/diagnosis,
 * deck metadata, knowledge ids, variant family) are deliberately excluded;
 * option order and input order are preserved because they are part of what a
 * recorded answer index means.
 */
function canonicalQuestionForVersion(question) {
  const object = historyObject(question)
  if (object === null) return null
  const prompt = typeof object.prompt === 'string' ? object.prompt : ''
  const conditions = typeof object.conditions === 'string' ? object.conditions : ''
  const inputs = Array.isArray(object.inputs)
    ? object.inputs.map((entry) => historyCanonicalInput(entry))
    : []
  const options = Array.isArray(object.options)
    ? object.options.map((entry) => historyCanonicalOption(entry))
    : []
  const kind = isMultiAnswer(object) ? 'multi' : 'single'
  return {
    prompt,
    conditions,
    inputs,
    options,
    kind,
    answers: historyIndexList(correctIndexes(object)),
  }
}

/**
 * Deterministic canonical text: object keys are emitted in sorted order and
 * only primitives go through JSON.stringify, so the hash can never depend on
 * object insertion order.
 */
function historyCanonicalText(value) {
  if (value === null || value === undefined) return 'null'
  const type = typeof value
  if (type === 'string') return JSON.stringify(value)
  if (type === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null'
  if (type === 'boolean') return value ? 'true' : 'false'
  if (Array.isArray(value)) {
    const parts = []
    for (let index = 0; index < value.length; index += 1) {
      parts.push(historyCanonicalText(value[index]))
    }
    return `[${parts.join(',')}]`
  }
  if (type === 'object') {
    const keys = Object.keys(value).sort()
    const parts = []
    for (const key of keys) {
      parts.push(`${JSON.stringify(key)}:${historyCanonicalText(value[key])}`)
    }
    return `{${parts.join(',')}}`
  }
  return 'null'
}

/** One 32-bit FNV-1a-style channel over UTF-16 code units, with avalanche. */
function historyHash32(text, basis, prime) {
  let hash = basis >>> 0
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, prime)
  }
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x85ebca6b)
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0xc2b2ae35)
  hash ^= hash >>> 16
  return hash >>> 0
}

function historyHex8(value) {
  return (value >>> 0).toString(16).padStart(8, '0')
}

/** `qfv1:` + 16 lowercase hex chars, or null for a non-object question. */
function questionVersion(question) {
  const canonical = canonicalQuestionForVersion(question)
  if (canonical === null) return null
  const text = historyCanonicalText(canonical)
  const first = historyHash32(text, 0x811c9dc5, 0x01000193)
  const second = historyHash32(text, 0x9e3779b9, 0x85ebca6b)
  return `qfv1:${historyHex8(first)}${historyHex8(second)}`
}

/* ------------------------------------------------------------- identifiers */

let historyAttemptSequence = 0

/**
 * Unique attempt id.  Prefers crypto.randomUUID when the environment exposes
 * it; otherwise timestamp + random + a process-local monotonic sequence, so
 * even identical (now, random) arguments still yield distinct ids.
 */
function createAttemptId(now = Date.now(), random = Math.random) {
  historyAttemptSequence += 1
  const sequence = historyAttemptSequence
  try {
    const root = typeof globalThis !== 'undefined' ? globalThis : null
    const cryptoObject = root !== null ? root.crypto : null
    if (cryptoObject && typeof cryptoObject.randomUUID === 'function') {
      const generated = cryptoObject.randomUUID()
      if (typeof generated === 'string' && generated !== '' && generated.length <= HISTORY_ID_MAX) {
        return generated
      }
    }
  } catch {
    /* fall through to the deterministic-ish fallback */
  }
  const time = Number.isFinite(now) ? Math.floor(now) : Date.now()
  let fraction = 0
  try {
    const raw = typeof random === 'function' ? random() : Math.random()
    if (Number.isFinite(raw)) {
      const whole = Math.floor(raw)
      fraction = Math.floor((raw - whole) * 0x100000000) >>> 0
    }
  } catch {
    fraction = 0
  }
  const id = `att-${time.toString(36)}-${fraction.toString(36)}-${sequence.toString(36)}`
  if (id.length <= HISTORY_ID_MAX) return id
  return `att-${sequence.toString(36)}-${fraction.toString(36)}`
}

/* ------------------------------------------------------- misconception data */

/**
 * Set-difference evidence for one selection.  Misconception ids come only
 * from `option.diagnosis.id` on the WRONG options the user selected; free-form
 * notes and the question text are never mined for ids.
 */
function misconceptionEvidence(question, selected) {
  const picks = historyIndexList(selected)
  const correct = historyIndexList(correctIndexes(question))
  const correctSet = new Set(correct)
  const pickedSet = new Set(picks)
  const falsePositiveIndexes = picks.filter((index) => !correctSet.has(index))
  const falseNegativeIndexes = correct.filter((index) => !pickedSet.has(index))
  const options = question !== null && typeof question === 'object' && Array.isArray(question.options)
    ? question.options
    : []
  const misconceptionIds = []
  const seen = new Set()
  for (const index of falsePositiveIndexes) {
    const option = historyObject(options[index])
    const diagnosis = option !== null ? historyObject(option.diagnosis) : null
    const id = diagnosis !== null ? historyTrimmed(diagnosis.id) : ''
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    misconceptionIds.push(id)
  }
  return { falsePositiveIndexes, falseNegativeIndexes, misconceptionIds }
}

/* ------------------------------------------------------------ attempt shape */

/**
 * Pure constructor for one submitted attempt.  Returns null when the deck or
 * question identity is missing, the question has no valid fingerprint or
 * answer, or nothing usable was selected.
 */
function buildLearningAttempt(input = {}) {
  const source = historyObject(input) || {}
  const deck = historyObject(source.deck)
  const question = historyObject(source.question)
  if (deck === null || question === null) return null
  const deckId = historyIdValue(deck.id)
  const questionId = historyIdValue(question.id)
  if (deckId === '' || questionId === '') return null
  const version = questionVersion(question)
  if (version === null) return null
  const selected = historyStrictSelection(source.selected)
  if (selected === null) return null
  const correctAnswers = historyIndexList(correctIndexes(question))
  if (correctAnswers.length === 0) return null

  const submittedRaw = source.submittedAt === undefined ? Date.now() : source.submittedAt
  if (!Number.isFinite(submittedRaw)) return null
  const submittedAt = Math.floor(submittedRaw)

  const providedId = historyTrimmed(source.id)
  const id = providedId === '' ? createAttemptId(submittedAt) : providedId
  if (id.length > HISTORY_ID_MAX) return null

  const startedRaw = source.startedAt
  const startedAt = Number.isFinite(startedRaw) ? Math.floor(startedRaw) : null
  const activeDurationMs = startedAt !== null && startedAt <= submittedAt
    ? submittedAt - startedAt
    : null

  const confidence = Number.isInteger(source.confidence) && CONFIDENCE_LEVELS.includes(source.confidence)
    ? source.confidence
    : null
  const mode = typeof source.mode === 'string' && LEARNING_MODES.includes(source.mode)
    ? source.mode
    : 'practice'
  const attemptNumber = Number.isInteger(source.attemptNumber) && source.attemptNumber > 0
    ? source.attemptNumber
    : 1
  const isCorrect = selected.length === correctAnswers.length
    && selected.every((index, position) => index === correctAnswers[position])
  const misconceptionIds = misconceptionEvidence(question, selected).misconceptionIds

  let variantFamilyId = historyTrimmed(source.variantFamilyId)
  if (variantFamilyId === '') variantFamilyId = historyTrimmed(question.variantFamilyId)

  const attempt = {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    id,
    deckId,
    questionId,
    questionVersion: version,
    subject: historyTrimmed(deck.subject),
    topic: historyTrimmed(question.topic),
    knowledgeIds: historyStringList(question.knowledgeIds),
    selected,
    correctAnswers,
    isCorrect,
    confidence,
    submittedAt,
  }
  if (startedAt !== null) attempt.startedAt = startedAt
  if (activeDurationMs !== null) attempt.activeDurationMs = activeDurationMs
  attempt.attemptNumber = attemptNumber
  attempt.mode = mode
  attempt.explanationViewedBefore = source.explanationViewedBefore === true
  attempt.misconceptionIds = misconceptionIds
  if (variantFamilyId !== '') attempt.variantFamilyId = variantFamilyId
  return attempt
}

/**
 * Strict whitelist rebuild of a stored attempt.  Accepts unsorted/duplicate
 * index lists (dedupes and sorts) and missing optional fields, but rejects
 * mismatched isCorrect, bad ids/versions and an unknown mode.  Idempotent.
 */
function normalizeAttempt(raw) {
  const source = historyObject(raw)
  if (source === null) return null
  if (!historyOwn(source, 'schemaVersion') || source.schemaVersion !== HISTORY_SCHEMA_VERSION) return null
  const id = historyIdValue(source.id)
  const deckId = historyIdValue(source.deckId)
  const questionId = historyIdValue(source.questionId)
  if (id === '' || deckId === '' || questionId === '') return null
  const version = historyOwn(source, 'questionVersion') ? source.questionVersion : ''
  if (typeof version !== 'string' || !HISTORY_QUESTION_VERSION_PATTERN.test(version)) return null
  const selected = historyStrictIndexList(source.selected)
  const correctAnswers = historyStrictIndexList(source.correctAnswers)
  if (selected === null || correctAnswers === null) return null
  if (typeof source.isCorrect !== 'boolean') return null
  const isCorrect = selected.length === correctAnswers.length
    && selected.every((index, position) => index === correctAnswers[position])
  if (source.isCorrect !== isCorrect) return null
  if (!historyOwn(source, 'submittedAt') || !Number.isFinite(source.submittedAt)) return null
  const submittedAt = Math.floor(source.submittedAt)
  const mode = typeof source.mode === 'string' && LEARNING_MODES.includes(source.mode) ? source.mode : null
  if (mode === null) return null
  const confidence = Number.isInteger(source.confidence) && CONFIDENCE_LEVELS.includes(source.confidence)
    ? source.confidence
    : null
  const attemptNumber = Number.isInteger(source.attemptNumber) && source.attemptNumber > 0
    ? source.attemptNumber
    : 1

  let startedAt = null
  if (Number.isFinite(source.startedAt) && source.startedAt >= 0) {
    const candidate = Math.floor(source.startedAt)
    if (candidate <= submittedAt) startedAt = candidate
  }
  let activeDurationMs = null
  if (startedAt !== null) {
    activeDurationMs = submittedAt - startedAt
  } else if (Number.isFinite(source.activeDurationMs) && source.activeDurationMs >= 0) {
    activeDurationMs = Math.floor(source.activeDurationMs)
  }

  const variantFamilyId = historyTrimmed(source.variantFamilyId)
  const attempt = {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    id,
    deckId,
    questionId,
    questionVersion: version,
    subject: historyTrimmed(source.subject),
    topic: historyTrimmed(source.topic),
    knowledgeIds: historyStringList(source.knowledgeIds),
    selected,
    correctAnswers,
    isCorrect,
    confidence,
    submittedAt,
  }
  if (startedAt !== null) attempt.startedAt = startedAt
  if (activeDurationMs !== null) attempt.activeDurationMs = activeDurationMs
  attempt.attemptNumber = attemptNumber
  attempt.mode = mode
  attempt.explanationViewedBefore = source.explanationViewedBefore === true
  attempt.misconceptionIds = historyStringList(source.misconceptionIds)
  if (variantFamilyId !== '') attempt.variantFamilyId = variantFamilyId
  return attempt
}

/* ------------------------------------------------------ quiz event adapter */

/**
 * A known quiz v1 candidate is keyed by the trimmed `(source, type, version)`
 * triple.  The value-level match against the raw event (no padding, exact key
 * sets, valid payload) happens in `quizAttemptFromEvent`; a candidate that
 * fails it is quarantined, never projected.
 */
function historyIsQuizV1Candidate(validation) {
  return validation !== null
    && validation.kind === 'v1'
    && validation.schemaVersion === LEARNING_EVENT_SCHEMA_VERSION
    && validation.source === QUIZ_EVENT_SOURCE
    && validation.type === QUIZ_EVENT_TYPE
}

function historyQuizPayloadHasShape(payload) {
  const object = historyObject(payload)
  if (object === null) return false
  for (const key of HISTORY_QUIZ_PAYLOAD_REQUIRED_KEYS) {
    if (!historyOwn(object, key)) return false
  }
  for (const key of Object.keys(object)) {
    if (!HISTORY_QUIZ_PAYLOAD_REQUIRED_KEYS.includes(key)
      && !HISTORY_QUIZ_PAYLOAD_OPTIONAL_KEYS.includes(key)) {
      return false
    }
  }
  return true
}

/**
 * Encode one normalized flat attempt as a canonical `quiz.attempt` envelope.
 * Returns null for an invalid attempt.  Payload values are copied, never
 * aliased; optional fields appear only when the normalized attempt has them.
 */
function toQuizAttemptEvent(attempt) {
  const normalized = normalizeAttempt(attempt)
  if (normalized === null) return null
  const payload = {
    deckId: normalized.deckId,
    questionId: normalized.questionId,
    questionVersion: normalized.questionVersion,
    topic: normalized.topic,
    selected: normalized.selected.slice(),
    correctAnswers: normalized.correctAnswers.slice(),
    isCorrect: normalized.isCorrect,
    confidence: normalized.confidence,
    mode: normalized.mode,
    attemptNumber: normalized.attemptNumber,
    explanationViewedBefore: normalized.explanationViewedBefore,
    misconceptionIds: normalized.misconceptionIds.slice(),
  }
  if (historyOwn(normalized, 'startedAt')) payload.startedAt = normalized.startedAt
  if (historyOwn(normalized, 'activeDurationMs')) payload.activeDurationMs = normalized.activeDurationMs
  if (historyOwn(normalized, 'variantFamilyId')) payload.variantFamilyId = normalized.variantFamilyId
  return {
    id: normalized.id,
    schemaVersion: LEARNING_EVENT_SCHEMA_VERSION,
    source: QUIZ_EVENT_SOURCE,
    type: QUIZ_EVENT_TYPE,
    timestamp: normalized.submittedAt,
    subject: normalized.subject,
    knowledgeIds: normalizeLearningKnowledgeIds(normalized.knowledgeIds),
    payload,
  }
}

/**
 * Strict decoder for a known quiz v1 event.  The raw envelope must have exactly
 * the eight quiz fields with exact `source`/`type`/`version`, the payload must
 * have exactly the quiz field set, and the raw event must be value-identical to
 * the canonical event rebuilt from the normalized attempt (so grading
 * consistency, ids, versions, modes, index lists and every other field keep
 * their existing strictness).  Unknown/future events return null.
 */
function quizAttemptFromEvent(event) {
  const validation = validateLearningEnvelope(event)
  if (validation === null || !historyIsQuizV1Candidate(validation)) return null
  const raw = validation.event
  if (raw.source !== QUIZ_EVENT_SOURCE || raw.type !== QUIZ_EVENT_TYPE
    || raw.schemaVersion !== LEARNING_EVENT_SCHEMA_VERSION) {
    return null
  }
  if (!historyExactKeys(raw, HISTORY_QUIZ_EVENT_KEYS)) return null
  const payload = historyObject(raw.payload)
  if (!historyQuizPayloadHasShape(payload)) return null
  const candidate = {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    id: raw.id,
    deckId: payload.deckId,
    questionId: payload.questionId,
    questionVersion: payload.questionVersion,
    subject: raw.subject,
    topic: payload.topic,
    knowledgeIds: raw.knowledgeIds,
    selected: payload.selected,
    correctAnswers: payload.correctAnswers,
    isCorrect: payload.isCorrect,
    confidence: payload.confidence,
    submittedAt: raw.timestamp,
  }
  if (historyOwn(payload, 'startedAt')) candidate.startedAt = payload.startedAt
  if (historyOwn(payload, 'activeDurationMs')) candidate.activeDurationMs = payload.activeDurationMs
  candidate.attemptNumber = payload.attemptNumber
  candidate.mode = payload.mode
  candidate.explanationViewedBefore = payload.explanationViewedBefore
  candidate.misconceptionIds = payload.misconceptionIds
  if (historyOwn(payload, 'variantFamilyId')) candidate.variantFamilyId = payload.variantFamilyId
  const attempt = normalizeAttempt(candidate)
  if (attempt === null) return null
  // A stored known event must already be canonical.  Tolerant normalization is
  // for legacy flat migration and appended caller input only; if reading this
  // event would rewrite any value (coerced confidence/topic, deduped indexes,
  // clamped attemptNumber, trimmed ids, ...), quarantine the raw event instead.
  const canonical = toQuizAttemptEvent(attempt)
  if (canonical === null || !historyJsonEqual(validation.event, canonical)) return null
  return attempt
}

/** Flat-attempt projection of a retained event list, in event order. */
function attemptsFromEvents(events) {
  const attempts = []
  if (!Array.isArray(events)) return attempts
  for (const event of events) {
    const attempt = quizAttemptFromEvent(event)
    if (attempt !== null) attempts.push(attempt)
  }
  return attempts
}

function historyEventId(event) {
  const validation = validateLearningEnvelope(event)
  return validation === null ? '' : validation.id
}

/** The newest valid quiz event in retained order, or null. */
function historyLastValidQuizEvent(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (quizAttemptFromEvent(events[index]) !== null) return events[index]
  }
  return null
}

/**
 * Classify generic, base-valid envelope events into retained events plus the
 * flat quiz projection.  Valid quiz v1 events are canonicalized; invalid quiz
 * v1 and unknown/future events are retained raw (quarantine/opaque) and never
 * projected.  Counts are returned for diagnostics.
 */
function historyClassifyEvents(candidates) {
  const events = []
  const attempts = []
  let invalidQuizEvents = 0
  let unrecognizedEvents = 0
  for (const candidate of candidates) {
    const validation = validateLearningEnvelope(candidate)
    if (validation === null) continue
    if (historyIsQuizV1Candidate(validation)) {
      const attempt = quizAttemptFromEvent(candidate)
      const canonical = attempt !== null ? toQuizAttemptEvent(attempt) : null
      if (canonical === null) {
        invalidQuizEvents += 1
        events.push(candidate)
      } else {
        events.push(canonical)
        attempts.push(attempt)
      }
    } else {
      unrecognizedEvents += 1
      events.push(candidate)
    }
  }
  return { events, attempts, invalidQuizEvents, unrecognizedEvents }
}

/** Canonical form of an already base-valid envelope, or its raw form. */
function historyCanonicalEnvelope(validation) {
  if (historyIsQuizV1Candidate(validation)) {
    const attempt = quizAttemptFromEvent(validation.event)
    if (attempt !== null) {
      const canonical = toQuizAttemptEvent(attempt)
      if (canonical !== null) return canonical
    }
  }
  return validation.event
}

/* ---------------------------------------------------------- serialized form */

function emptyHistory() {
  return emptyLearningStore()
}

function historyEmptyParseResult() {
  return {
    status: 'empty',
    attempts: [],
    events: [],
    dropped: 0,
    duplicates: 0,
    invalidQuizEvents: 0,
    unrecognizedEvents: 0,
    legacy: false,
    error: null,
  }
}

function historyParseFailure(status, error, legacy = false) {
  return {
    status,
    attempts: [],
    events: [],
    dropped: 0,
    duplicates: 0,
    invalidQuizEvents: 0,
    unrecognizedEvents: 0,
    legacy: legacy === true,
    error,
  }
}

/**
 * Legacy schema-1 value `{schemaVersion:1, attempts:[flat]}`.  Flat attempts are
 * validated with the existing strict normalizer and converted to quiz events
 * in memory only.  A `schemaVersion: 1` value with a non-array `attempts` is
 * corrupt, not a legacy store to migrate: it keeps `legacy:false`, so a repair
 * write reports backup/recovery rather than migration.
 */
function historyParseLegacyStore(parsed) {
  if (!Array.isArray(parsed.attempts)) return historyParseFailure('corrupt', 'invalid-schema')
  const attempts = []
  const events = []
  const seen = new Set()
  let dropped = 0
  let duplicates = 0
  for (const entry of parsed.attempts) {
    const normalized = normalizeAttempt(entry)
    if (normalized === null) {
      dropped += 1
      continue
    }
    if (seen.has(normalized.id)) {
      duplicates += 1
      continue
    }
    seen.add(normalized.id)
    const event = toQuizAttemptEvent(normalized)
    if (event === null) {
      dropped += 1
      continue
    }
    attempts.push(normalized)
    events.push(event)
  }
  return {
    status: 'ok',
    attempts,
    events,
    dropped,
    duplicates,
    invalidQuizEvents: 0,
    unrecognizedEvents: 0,
    legacy: true,
    error: null,
  }
}

/**
 * Current schema-2 store.  The Learning Core codec validates the store envelope,
 * base envelopes and global id uniqueness; quiz classification then splits the
 * base-valid events into canonical quiz events, quarantined quiz events and
 * opaque unknown/future events.
 */
function historyParseEventStore(parsed) {
  const store = parseLearningStoreValue(parsed)
  if (store.status !== 'ok') {
    const status = store.status === 'unsupported' ? 'unsupported' : 'corrupt'
    return historyParseFailure(status, store.error || (status === 'unsupported' ? 'unsupported-version' : 'invalid-schema'))
  }
  const classified = historyClassifyEvents(Array.isArray(store.events) ? store.events : [])
  return {
    status: 'ok',
    attempts: classified.attempts,
    events: classified.events,
    dropped: store.dropped,
    duplicates: store.duplicates,
    invalidQuizEvents: classified.invalidQuizEvents,
    unrecognizedEvents: classified.unrecognizedEvents,
    legacy: false,
    error: null,
  }
}

/**
 * Parse one raw HISTORY_KEY value.  `status: 'ok'` only describes the
 * top-level store: dropped/duplicates/invalidQuizEvents/unrecognizedEvents
 * describe retained-data diagnostics and must still be checked by callers.
 * Legacy v1 stores are read as quiz events in memory; reads never write.
 */
function parseHistory(raw) {
  if (raw === null || raw === undefined || raw === '') return historyEmptyParseResult()
  if (typeof raw !== 'string') return historyParseFailure('corrupt', 'invalid-json')
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return historyParseFailure('corrupt', 'invalid-json')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return historyParseFailure('corrupt', 'invalid-schema')
  }
  if (!Number.isInteger(parsed.schemaVersion)) return historyParseFailure('corrupt', 'invalid-schema')
  if (parsed.schemaVersion === HISTORY_SCHEMA_VERSION) return historyParseLegacyStore(parsed)
  if (parsed.schemaVersion === HISTORY_STORE_SCHEMA_VERSION) return historyParseEventStore(parsed)
  return historyParseFailure('unsupported', 'unsupported-version')
}

/**
 * Serialize a current schema-2 store.  Items may be flat attempts (converted to
 * canonical quiz events) or already-enveloped events: valid quiz events are
 * decoded and canonicalized, unknown/future and invalid quiz events are kept
 * raw, and base-invalid entries are skipped.  Duplicate ids are not removed
 * here; parsing applies first-wins dedupe.
 */
function serializeHistory(items) {
  const events = []
  if (Array.isArray(items)) {
    for (const item of items) {
      const validation = validateLearningEnvelope(item)
      if (validation !== null) {
        events.push(historyCanonicalEnvelope(validation))
        continue
      }
      const normalized = normalizeAttempt(item)
      if (normalized === null) continue
      const event = toQuizAttemptEvent(normalized)
      if (event !== null) events.push(event)
    }
  }
  return serializeLearningStore(events)
}

/* ------------------------------------------------------------------ storage */

/** Safely resolve window.localStorage; null when absent or blocked. */
function getHistoryStorage() {
  try {
    if (typeof window === 'undefined' || window === null) return null
    const storage = window.localStorage
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return null
    }
    return storage
  } catch {
    return null
  }
}

/**
 * Read + parse the active store.  `raw` is always the exact string read (or
 * null) so callers can back up a corrupt/partial/legacy value before
 * overwriting it.  Reads never write, migrate or create a backup.
 */
function readHistory(storage = getHistoryStorage()) {
  const unavailable = {
    status: 'unavailable',
    attempts: [],
    events: [],
    dropped: 0,
    duplicates: 0,
    invalidQuizEvents: 0,
    unrecognizedEvents: 0,
    legacy: false,
    raw: null,
    error: 'unavailable',
  }
  if (!storage || typeof storage.getItem !== 'function') return unavailable
  let raw
  try {
    raw = storage.getItem(HISTORY_KEY)
  } catch {
    return unavailable
  }
  if (raw === undefined) raw = null
  const parsed = parseHistory(raw)
  return {
    status: parsed.status,
    attempts: parsed.attempts,
    events: parsed.events,
    dropped: parsed.dropped,
    duplicates: parsed.duplicates,
    invalidQuizEvents: parsed.invalidQuizEvents,
    unrecognizedEvents: parsed.unrecognizedEvents,
    legacy: parsed.legacy,
    raw: typeof raw === 'string' ? raw : null,
    error: parsed.error,
  }
}

function historyIsQuotaError(error) {
  try {
    if (error === null || error === undefined) return false
    const name = typeof error.name === 'string' ? error.name : ''
    const message = typeof error.message === 'string' ? error.message : String(error)
    if (error.code === 22 || error.code === 1014) return true
    if (name === 'NS_ERROR_DOM_QUOTA_REACHED') return true
    return /quota/i.test(name) || /quota/i.test(message)
  } catch {
    return false
  }
}

function historyErrorText(error, fallback) {
  try {
    if (error && typeof error === 'object' && typeof error.message === 'string' && error.message !== '') {
      return error.message
    }
    if (typeof error === 'string' && error !== '') return error
  } catch {
    /* fall through */
  }
  return fallback
}

/** UTF-8 byte length without TextEncoder (surrogate pairs counted as 4). */
function utf8ByteLength(value) {
  const text = typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value)
  let bytes = 0
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code < 0x80) {
      bytes += 1
    } else if (code < 0x800) {
      bytes += 2
    } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        index += 1
      } else {
        bytes += 3
      }
    } else {
      bytes += 3
    }
  }
  return bytes
}

/** Copy the exact raw store string to the backup key.  Never throws. */
function historyWriteBackup(storage, raw) {
  if (typeof raw !== 'string' || raw === '') return { ok: true, written: false }
  if (!storage || typeof storage.setItem !== 'function') return { ok: false, written: false }
  try {
    storage.setItem(HISTORY_BACKUP_KEY, raw)
    return { ok: true, written: true }
  } catch {
    return { ok: false, written: false }
  }
}

/**
 * True when an event is a known quiz v1 candidate whose readable payload
 * `deckId` matches exactly.  Unknown/future events never match; quarantined
 * quiz events still do (that is how a deck deletion removes them).
 */
function historyQuizEventMatchesDeck(event, wantedDeck) {
  if (wantedDeck === '') return false
  const validation = validateLearningEnvelope(event)
  if (validation === null || !historyIsQuizV1Candidate(validation)) return false
  const payload = historyObject(validation.event.payload)
  if (payload === null) return false
  const eventDeckId = historyTrimmed(payload.deckId)
  return eventDeckId !== '' && eventDeckId === wantedDeck
}

/**
 * Apply the count and UTF-8 byte caps to a candidate retained-event list.
 * Only valid quiz attempts are prunable, oldest first, and the protected
 * newest quiz event is never removed.  Unknown/future/invalid quiz events are
 * opaque: they count toward the caps but are never pruned.  A list that cannot
 * fit without touching them fails as too-large (no write).
 *
 * @returns {{ok:true, events:Object[], serialized:string, prunedByCount:number, prunedByBytes:number}|{ok:false}}
 */
function historyFitEvents(events, protectedEvent, maxAttempts, maxBytes) {
  const list = events.slice()
  const quizFlags = list.map((event) => quizAttemptFromEvent(event) !== null)
  let prunedByCount = 0
  let prunedByBytes = 0
  const removableIndex = () => {
    for (let index = 0; index < list.length; index += 1) {
      if (list[index] === protectedEvent) continue
      if (quizFlags[index]) return index
    }
    return -1
  }
  while (list.length > maxAttempts) {
    const index = removableIndex()
    if (index < 0) return { ok: false }
    list.splice(index, 1)
    quizFlags.splice(index, 1)
    prunedByCount += 1
  }
  let serialized = serializeLearningStore(list)
  while (utf8ByteLength(serialized) > maxBytes) {
    const index = removableIndex()
    if (index < 0) return { ok: false }
    list.splice(index, 1)
    quizFlags.splice(index, 1)
    prunedByBytes += 1
    serialized = serializeLearningStore(list)
  }
  if (list.length > maxAttempts || utf8ByteLength(serialized) > maxBytes) return { ok: false }
  return { ok: true, events: list, serialized, prunedByCount, prunedByBytes }
}

/**
 * Quota fallback candidate: keep every opaque event plus the newest
 * ceil(quizCount / 2) valid quiz attempts (which includes the protected
 * newest one).  Returns null when there is nothing a retry could prune.
 */
function historyQuotaRetryEvents(events) {
  const quizFlags = events.map((event) => quizAttemptFromEvent(event) !== null)
  let quizCount = 0
  for (const flag of quizFlags) {
    if (flag) quizCount += 1
  }
  if (quizCount <= 1) return null
  const keep = Math.ceil(quizCount / 2)
  const keepFlags = new Array(events.length).fill(false)
  let remaining = keep
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (!quizFlags[index]) {
      keepFlags[index] = true
      continue
    }
    if (remaining > 0) {
      keepFlags[index] = true
      remaining -= 1
    }
  }
  const next = []
  for (let index = 0; index < events.length; index += 1) {
    if (keepFlags[index]) next.push(events[index])
  }
  return { events: next, prunedByQuota: quizCount - keep }
}

/**
 * Append one validated attempt.  A corrupt/partial store is backed up first;
 * a newer schema is never overwritten; a clean legacy schema-1 store is backed
 * up and migrated to schema 2 only when this write actually changes it.  The
 * count/byte caps prune only valid quiz attempts (never opaque events or the
 * protected newest quiz attempt), and quota pressure retries once with all
 * opaque events plus the newest half of the quiz attempts.  Set-item failures
 * leave the previous value untouched.
 */
function appendAttempt(attempt, options = {}) {
  const normalized = normalizeAttempt(attempt)
  if (normalized === null) return { ok: false, code: 'invalid-attempt', error: 'invalid-attempt' }
  const opts = historyObject(options) || {}
  const details = opts.details === true
  const storage = historyOwn(opts, 'storage') ? opts.storage : getHistoryStorage()
  const maxAttempts = Number.isInteger(opts.maxAttempts) && opts.maxAttempts > 0
    ? opts.maxAttempts
    : HISTORY_MAX_ATTEMPTS
  const maxBytes = Number.isInteger(opts.maxBytes) && opts.maxBytes > 0
    ? opts.maxBytes
    : HISTORY_MAX_BYTES

  const current = readHistory(storage)
  if (current.status === 'unavailable') return { ok: false, code: 'unavailable' }
  if (current.status === 'unsupported') return { ok: false, code: 'unsupported-version' }

  const corrupt = current.status === 'corrupt'
  const partial = corrupt || current.dropped > 0 || current.duplicates > 0
  const legacy = current.legacy === true
  const baseEvents = corrupt ? [] : current.events
  const newEvent = toQuizAttemptEvent(normalized)
  if (newEvent === null) return { ok: false, code: 'invalid-attempt', error: 'invalid-attempt' }
  const duplicate = baseEvents.some((event) => historyEventId(event) === normalized.id)

  // A clean duplicate is a no-op: no write, no backup, no migration and no
  // re-pruning.  A duplicate found in a corrupt/partial store still gets the
  // repair write below, so the active key stops carrying unusable entries.
  if (duplicate && !partial) {
    return {
      ok: true, duplicate: true, attempts: current.attempts, pruned: 0, backup: false, recovered: false, quotaRetry: false,
      ...(details ? { prunedBy: { count: 0, bytes: 0, quota: 0 } } : {}),
    }
  }

  let backup = false
  let recovered = false

  // Corrupt/partial repair keeps the existing backup-first semantics, even
  // for a legacy store whose partial entries are about to be dropped.
  if (partial) {
    const backupResult = historyWriteBackup(storage, current.raw)
    if (!backupResult.ok) return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
    backup = backupResult.written
    recovered = true
  }

  const events = duplicate ? baseEvents.slice() : [...baseEvents, newEvent]
  const protectedEvent = duplicate ? historyLastValidQuizEvent(baseEvents) : newEvent
  const fitted = historyFitEvents(events, protectedEvent, maxAttempts, maxBytes)
  if (!fitted.ok) return { ok: false, code: 'too-large' }

  // Clean legacy migration: copy the exact legacy raw value only once this
  // append has passed the caps and a write is actually going to be attempted.
  if (legacy && !partial) {
    const backupResult = historyWriteBackup(storage, current.raw)
    if (!backupResult.ok) return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
    backup = backupResult.written
  }
  const migrated = legacy
  const prunedBeforeWrite = fitted.prunedByCount + fitted.prunedByBytes

  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, code: 'storage', error: 'setItem-unavailable' }
  }

  const successResult = (finalEvents, pruned, quotaRetry, prunedByQuota) => ({
    ok: true,
    attempts: attemptsFromEvents(finalEvents),
    pruned,
    duplicate,
    backup,
    recovered,
    ...(migrated ? { migrated: true } : {}),
    quotaRetry,
    ...(details
      ? { prunedBy: { count: fitted.prunedByCount, bytes: fitted.prunedByBytes, quota: prunedByQuota } }
      : {}),
  })

  try {
    storage.setItem(HISTORY_KEY, fitted.serialized)
  } catch (error) {
    const retry = historyQuotaRetryEvents(fitted.events)
    if (retry !== null) {
      try {
        storage.setItem(HISTORY_KEY, serializeLearningStore(retry.events))
      } catch (retryError) {
        return {
          ok: false,
          code: historyIsQuotaError(retryError) ? 'quota' : 'storage',
          error: historyErrorText(retryError, 'storage'),
        }
      }
      return successResult(retry.events, prunedBeforeWrite + retry.prunedByQuota, true, retry.prunedByQuota)
    }
    return {
      ok: false,
      code: historyIsQuotaError(error) ? 'quota' : 'storage',
      error: historyErrorText(error, 'storage'),
    }
  }
  return successResult(fitted.events, prunedBeforeWrite, false, 0)
}

/**
 * True when either the active or backup key holds any raw string.  The page
 * uses this to keep Clear available for corrupt/partial/backup-only stores
 * even when there are zero valid attempts in memory.
 */
function hasHistoryData(storage = getHistoryStorage()) {
  if (!storage || typeof storage.getItem !== 'function') return false
  try {
    const active = storage.getItem(HISTORY_KEY)
    if (typeof active === 'string' && active !== '') return true
    const backup = storage.getItem(HISTORY_BACKUP_KEY)
    return typeof backup === 'string' && backup !== ''
  } catch {
    return false
  }
}

/**
 * Remove the active and backup history keys (fallback: write '' when no
 * removeItem).  Clearing is allowed for empty/corrupt/partial stores (that is
 * how a user recovers from a bad local value), but never for unavailable
 * storage or a schema version this code does not understand.
 */
function clearLearningHistory(storage = getHistoryStorage()) {
  if (!storage || (typeof storage.removeItem !== 'function' && typeof storage.setItem !== 'function')) {
    return { ok: false, code: 'unavailable' }
  }
  if (typeof storage.getItem === 'function') {
    let current
    try {
      current = readHistory(storage)
    } catch {
      return { ok: false, code: 'unavailable' }
    }
    if (current.status === 'unavailable') return { ok: false, code: 'unavailable' }
    if (current.status === 'unsupported') return { ok: false, code: 'unsupported-version' }
  }
  try {
    if (typeof storage.removeItem === 'function') {
      storage.removeItem(HISTORY_KEY)
      storage.removeItem(HISTORY_BACKUP_KEY)
      return { ok: true }
    }
    storage.setItem(HISTORY_KEY, '')
    storage.setItem(HISTORY_BACKUP_KEY, '')
    return { ok: true }
  } catch {
    return { ok: false, code: 'storage' }
  }
}

/**
 * Remove exactly one deck's quiz attempts from the latest stored value.
 * Called by the page only after the backend deletion succeeded.  Only known
 * `quiz.attempt` v1 events with a readable matching payload `deckId` are
 * removed (valid or quarantined); unknown/future events are never touched.
 * A corrupt/partial store is backed up and rewritten.  A clean legacy store is
 * backed up and migrated to schema 2 only when something is actually removed;
 * a no-op purge leaves a legacy store in place.  A newer schema is never
 * overwritten.
 */
function purgeDeckHistory(deckId, storage = getHistoryStorage()) {
  const current = readHistory(storage)
  if (current.status === 'unavailable') return { ok: false, code: 'unavailable' }
  if (current.status === 'unsupported') return { ok: false, code: 'unsupported-version' }

  const wantedDeck = historyTrimmed(deckId)
  const corrupt = current.status === 'corrupt'
  const partial = corrupt || current.dropped > 0 || current.duplicates > 0
  const legacy = current.legacy === true
  let backup = false
  let recovered = false

  // Corrupt/partial repair keeps the existing backup-first semantics.
  if (partial) {
    const backupResult = historyWriteBackup(storage, current.raw)
    if (!backupResult.ok) return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
    backup = backupResult.written
    recovered = true
  }

  const baseEvents = corrupt ? [] : current.events
  const nextEvents = []
  let removed = 0
  for (const event of baseEvents) {
    if (historyQuizEventMatchesDeck(event, wantedDeck)) {
      removed += 1
      continue
    }
    nextEvents.push(event)
  }

  const mustWrite = partial || removed > 0
  if (!mustWrite) {
    return { ok: true, attempts: current.attempts, removed: 0, backup: false, recovered: false }
  }

  // Clean legacy removal: back up the exact legacy value before migrating.
  if (legacy && !partial) {
    const backupResult = historyWriteBackup(storage, current.raw)
    if (!backupResult.ok) return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
    backup = backupResult.written
  }
  const migrated = legacy

  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, code: 'storage' }
  }
  try {
    storage.setItem(HISTORY_KEY, serializeLearningStore(nextEvents))
  } catch (error) {
    return { ok: false, code: historyIsQuotaError(error) ? 'quota' : 'storage' }
  }
  return {
    ok: true,
    attempts: attemptsFromEvents(nextEvents),
    removed,
    backup,
    recovered,
    ...(migrated ? { migrated: true } : {}),
  }
}

/**
 * Listen for cross-tab history changes.  Safe no-op where the target has no
 * addEventListener (e.g. a test vm or a minimal window shim).
 */
function subscribeHistory(listener, targetWindow = typeof window !== 'undefined' ? window : null) {
  if (typeof listener !== 'function') return () => {}
  if (!targetWindow || typeof targetWindow.addEventListener !== 'function') return () => {}
  const handler = (event) => {
    let key
    try {
      key = event !== null && typeof event === 'object' ? event.key : undefined
    } catch {
      return
    }
    if (key === HISTORY_KEY || key === null) listener(readHistory())
  }
  try {
    targetWindow.addEventListener('storage', handler)
  } catch {
    return () => {}
  }
  return () => {
    try {
      if (typeof targetWindow.removeEventListener === 'function') {
        targetWindow.removeEventListener('storage', handler)
      }
    } catch {
      /* unsubscribe must never throw */
    }
  }
}

/** Number of stored attempts for (deckId, questionId, questionVersion). */
function countQuestionAttempts(attempts, deckId, questionId, questionVersion) {
  if (!Array.isArray(attempts)) return 0
  const wantedDeck = historyTrimmed(deckId)
  const wantedQuestion = historyTrimmed(questionId)
  if (wantedDeck === '' || wantedQuestion === '' || typeof questionVersion !== 'string') return 0
  let count = 0
  for (const entry of attempts) {
    const normalized = normalizeAttempt(entry)
    if (normalized === null) continue
    if (normalized.deckId === wantedDeck
      && normalized.questionId === wantedQuestion
      && normalized.questionVersion === questionVersion) {
      count += 1
    }
  }
  return count
}

// Quiz-specific learning analytics over the flat quiz projection.
//
// Every function here works on the normalized quiz attempt objects produced by
// history.js from its `quiz.attempt` events (see docs/learning-model.md). This
// module is deliberately quiz-specific: it reads grading, confidence, modes
// and misconceptions. The generic LearningEvent envelope, period filtering and
// cross-source learning activity analytics live in learning-core.js; quiz
// analytics must not become the home for non-quiz event logic.
//
// There are no imports, exports, storage or DOM accesses at this level: the
// functions accept normalized attempts directly so they can be unit-tested and
// reused by the UI. The UI-facing interface is the pair of stable view
// selectors at the end of this file (buildQuizDashboardView and
// buildQuizOverview); presentation code should consume those views rather
// than calling the lower-level helpers directly.
//
// Contract notes:
//   * Ratios are raw 0..1 numbers, or null when the denominator is zero.
//   * Nothing mutates its input.
//   * Time-dependent functions accept `now`; only the documented parameter
//     defaults use Date.now().
//   * A quiz event is usable when it has string deckId/questionId, boolean
//     isCorrect and a finite submittedAt. Missing optional fields degrade to
//     safe defaults, so a partially normalized legacy record can never produce
//     NaN. Non-quiz and malformed entries never count as attempts.

function analyticsIsAttempt(value) {
  return value !== null && typeof value === 'object'
    && typeof value.deckId === 'string' && value.deckId !== ''
    && typeof value.questionId === 'string' && value.questionId !== ''
    && typeof value.isCorrect === 'boolean'
    && Number.isFinite(value.submittedAt)
}

function analyticsValidAttempts(attempts) {
  if (!Array.isArray(attempts)) return []
  const valid = []
  for (const attempt of attempts) {
    if (analyticsIsAttempt(attempt)) valid.push(attempt)
  }
  return valid
}

function analyticsStringOf(value) {
  return typeof value === 'string' ? value : ''
}

function analyticsIdOf(attempt) {
  return analyticsStringOf(attempt.id)
}

/** Identity tuple (deckId, questionId, questionVersion), never string concat. */
function analyticsIdentityKey(attempt) {
  return JSON.stringify([
    attempt.deckId,
    attempt.questionId,
    analyticsStringOf(attempt.questionVersion),
  ])
}

/** Compare strings by Unicode code point, not by UTF-16 code unit or locale. */
function analyticsCompareCodePoints(left, right) {
  const a = String(left)
  const b = String(right)
  if (a === b) return 0
  const leftChars = Array.from(a)
  const rightChars = Array.from(b)
  const shared = Math.min(leftChars.length, rightChars.length)
  for (let index = 0; index < shared; index++) {
    const x = leftChars[index].codePointAt(0)
    const y = rightChars[index].codePointAt(0)
    if (x !== y) return x < y ? -1 : 1
  }
  if (leftChars.length === rightChars.length) return 0
  return leftChars.length < rightChars.length ? -1 : 1
}

function analyticsRatio(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : null
}

function analyticsNumberOrZero(value) {
  return Number.isFinite(value) ? value : 0
}

/** Ascending or descending numeric comparison where null/non-finite sorts last. */
function analyticsCompareNullableNumbers(left, right, direction) {
  const leftFinite = Number.isFinite(left)
  const rightFinite = Number.isFinite(right)
  if (!leftFinite && !rightFinite) return 0
  if (!leftFinite) return 1
  if (!rightFinite) return -1
  if (left === right) return 0
  if (direction === 'desc') return right < left ? -1 : 1
  return left < right ? -1 : 1
}

function analyticsIsHighConfidence(attempt) {
  return attempt.confidence === 3 || attempt.confidence === 4
}

function analyticsConfidenceLevel(attempt) {
  const confidence = attempt.confidence
  return Number.isInteger(confidence) && confidence >= 1 && confidence <= 4
    ? confidence
    : 0
}

function analyticsNumberSet(values) {
  const set = new Set()
  if (Array.isArray(values)) {
    for (const value of values) {
      if (Number.isInteger(value)) set.add(value)
    }
  }
  return set
}

function analyticsMissingCount(from, present) {
  let missing = 0
  for (const value of from) {
    if (!present.has(value)) missing++
  }
  return missing
}

function analyticsAttemptOrder(left, leftIndex, right, rightIndex) {
  if (left.submittedAt !== right.submittedAt) {
    return left.submittedAt < right.submittedAt ? -1 : 1
  }
  const byId = analyticsCompareCodePoints(analyticsIdOf(left), analyticsIdOf(right))
  if (byId !== 0) return byId
  return leftIndex - rightIndex
}

/**
 * Rolling-window filter for quiz attempts, delegating the general time logic
 * to Learning Core's filterLearningEventsByPeriod.  The timestamp accessor
 * projects a flat attempt's `submittedAt`; '7d'/'30d' keep events with
 * `now - days*86400000 <= submittedAt <= now`, while 'all' and any unknown
 * period return a shallow copy of every entry. The input is never mutated.
 */
function filterAttemptsByPeriod(attempts, period, now = Date.now()) {
  return filterLearningEventsByPeriod(
    attempts,
    period,
    now,
    (attempt) => (attempt && typeof attempt === 'object' ? attempt.submittedAt : undefined),
  )
}

/**
 * One first attempt per identity tuple, chosen by
 * (submittedAt asc, id code-point asc, original index).  Mode is irrelevant
 * and questionVersion is part of the identity.  The result is ordered by
 * (submittedAt, id).
 */
function firstAttempts(attempts) {
  const list = analyticsValidAttempts(attempts)
  const best = new Map()
  for (let index = 0; index < list.length; index++) {
    const attempt = list[index]
    const key = analyticsIdentityKey(attempt)
    const current = best.get(key)
    if (!current || analyticsAttemptOrder(attempt, index, current.attempt, current.index) < 0) {
      best.set(key, { attempt, index })
    }
  }
  const chosen = Array.from(best.values())
  chosen.sort((a, b) => analyticsAttemptOrder(a.attempt, a.index, b.attempt, b.index))
  return chosen.map((entry) => entry.attempt)
}

function analyticsFirstSourceOptions(list, options) {
  // Default behavior: the supplied list is the whole world.  A period-scoped
  // caller can pass `firstSource` (the full history) so that identity is still
  // decided globally, then keep only first events that are present in `list`.
  const source = options && Array.isArray(options.firstSource)
    ? analyticsValidAttempts(options.firstSource)
    : list
  if (source === list) return firstAttempts(list)
  const refs = new Set(list)
  const ids = new Set()
  for (const attempt of list) {
    const id = analyticsIdOf(attempt)
    if (id !== '') ids.add(id)
  }
  return firstAttempts(source).filter((attempt) => {
    if (refs.has(attempt)) return true
    const id = analyticsIdOf(attempt)
    return id !== '' && ids.has(id)
  })
}

function summarizeAttempts(attempts, options = {}) {
  const list = analyticsValidAttempts(attempts)
  const first = analyticsFirstSourceOptions(list, options)
  const identities = new Set()
  let correctAttempts = 0
  let retryAttempts = 0
  let retryCorrect = 0
  let reviewAttempts = 0
  let reviewCorrect = 0
  let highConfidenceAttempts = 0
  let highConfidenceErrors = 0
  let multiSelectWrongAttempts = 0
  let multiFalsePositives = 0
  let multiFalseNegatives = 0
  let lastPracticedAt = null

  for (const attempt of list) {
    const isCorrect = attempt.isCorrect === true
    if (isCorrect) correctAttempts++
    if (attempt.mode === 'retry') {
      retryAttempts++
      if (isCorrect) retryCorrect++
    }
    if (attempt.mode === 'review') {
      reviewAttempts++
      if (isCorrect) reviewCorrect++
    }
    if (analyticsIsHighConfidence(attempt)) {
      highConfidenceAttempts++
      if (attempt.isCorrect === false) highConfidenceErrors++
    }
    if (attempt.isCorrect === false && Array.isArray(attempt.correctAnswers)
      && attempt.correctAnswers.length >= 2) {
      multiSelectWrongAttempts++
      const selected = analyticsNumberSet(attempt.selected)
      const correct = analyticsNumberSet(attempt.correctAnswers)
      multiFalsePositives += analyticsMissingCount(selected, correct)
      multiFalseNegatives += analyticsMissingCount(correct, selected)
    }
    identities.add(analyticsIdentityKey(attempt))
    if (lastPracticedAt === null || attempt.submittedAt > lastPracticedAt) {
      lastPracticedAt = attempt.submittedAt
    }
  }

  const totalAttempts = list.length
  const firstAttemptCount = first.length
  const firstAttemptCorrect = first.filter((attempt) => attempt.isCorrect === true).length
  return {
    totalAttempts,
    uniqueQuestions: identities.size,
    correctAttempts,
    overallAccuracy: analyticsRatio(correctAttempts, totalAttempts),
    firstAttemptCount,
    firstAttemptCorrect,
    firstAttemptAccuracy: analyticsRatio(firstAttemptCorrect, firstAttemptCount),
    retryAttempts,
    retryCorrect,
    retryAccuracy: analyticsRatio(retryCorrect, retryAttempts),
    reviewAttempts,
    reviewCorrect,
    reviewAccuracy: analyticsRatio(reviewCorrect, reviewAttempts),
    highConfidenceAttempts,
    highConfidenceErrors,
    highConfidenceErrorRate: analyticsRatio(highConfidenceErrors, highConfidenceAttempts),
    multiSelectWrongAttempts,
    multiFalsePositives,
    multiFalseNegatives,
    lastPracticedAt,
  }
}

function summarizeConfidence(attempts) {
  const list = analyticsValidAttempts(attempts)
  const totals = [0, 0, 0, 0]
  const correct = [0, 0, 0, 0]
  let labeledAttempts = 0
  let highConfidenceAttempts = 0
  let highConfidenceErrors = 0

  for (const attempt of list) {
    const level = analyticsConfidenceLevel(attempt)
    if (level > 0) {
      labeledAttempts++
      totals[level - 1]++
      if (attempt.isCorrect === true) correct[level - 1]++
    }
    if (analyticsIsHighConfidence(attempt)) {
      highConfidenceAttempts++
      if (attempt.isCorrect === false) highConfidenceErrors++
    }
  }

  const levels = [1, 2, 3, 4].map((confidence, index) => {
    const totalAttempts = totals[index]
    const correctAttempts = correct[index]
    return {
      confidence,
      totalAttempts,
      correctAttempts,
      wrongAttempts: totalAttempts - correctAttempts,
      accuracy: analyticsRatio(correctAttempts, totalAttempts),
    }
  })

  return {
    totalAttempts: list.length,
    labeledAttempts,
    unlabeledAttempts: list.length - labeledAttempts,
    levels,
    highConfidenceAttempts,
    highConfidenceErrors,
    highConfidenceErrorRate: analyticsRatio(highConfidenceErrors, highConfidenceAttempts),
  }
}

/**
 * Topic rows keyed by (subject, topic).  First-attempt fields are assigned
 * from the first-event set to each first event's own (subject, topic)
 * snapshot, never recomputed per row.  With the default options the first set
 * is chosen from `attempts`; pass `{ firstSource }` to choose it globally and
 * keep only first events present in `attempts` (used for a period view).
 */
function groupAttemptsByTopic(attempts, options = {}) {
  const list = analyticsValidAttempts(attempts)
  const first = analyticsFirstSourceOptions(list, options)
  const groups = new Map()

  const groupFor = (subject, topic) => {
    const key = JSON.stringify([subject, topic])
    let group = groups.get(key)
    if (!group) {
      group = {
        subject,
        topic,
        totalAttempts: 0,
        identityKeys: new Set(),
        correctAttempts: 0,
        firstAttemptCount: 0,
        firstAttemptCorrect: 0,
        highConfidenceErrors: 0,
        lastPracticedAt: null,
        lastWrongAt: null,
      }
      groups.set(key, group)
    }
    return group
  }

  for (const attempt of list) {
    const group = groupFor(analyticsStringOf(attempt.subject), analyticsStringOf(attempt.topic))
    group.totalAttempts++
    group.identityKeys.add(analyticsIdentityKey(attempt))
    if (attempt.isCorrect === true) group.correctAttempts++
    if (analyticsIsHighConfidence(attempt) && attempt.isCorrect === false) {
      group.highConfidenceErrors++
    }
    if (group.lastPracticedAt === null || attempt.submittedAt > group.lastPracticedAt) {
      group.lastPracticedAt = attempt.submittedAt
    }
    if (attempt.isCorrect === false
      && (group.lastWrongAt === null || attempt.submittedAt > group.lastWrongAt)) {
      group.lastWrongAt = attempt.submittedAt
    }
  }

  for (const attempt of first) {
    const key = JSON.stringify([
      analyticsStringOf(attempt.subject),
      analyticsStringOf(attempt.topic),
    ])
    const group = groups.get(key)
    if (!group) continue
    group.firstAttemptCount++
    if (attempt.isCorrect === true) group.firstAttemptCorrect++
  }

  const rows = []
  for (const group of groups.values()) {
    rows.push({
      subject: group.subject,
      topic: group.topic,
      totalAttempts: group.totalAttempts,
      uniqueQuestions: group.identityKeys.size,
      correctAttempts: group.correctAttempts,
      accuracy: analyticsRatio(group.correctAttempts, group.totalAttempts),
      firstAttemptCount: group.firstAttemptCount,
      firstAttemptCorrect: group.firstAttemptCorrect,
      firstAttemptAccuracy: analyticsRatio(group.firstAttemptCorrect, group.firstAttemptCount),
      highConfidenceErrors: group.highConfidenceErrors,
      lastPracticedAt: group.lastPracticedAt,
      lastWrongAt: group.lastWrongAt,
    })
  }
  rows.sort((a, b) => (
    b.totalAttempts - a.totalAttempts
    || analyticsCompareCodePoints(a.subject, b.subject)
    || analyticsCompareCodePoints(a.topic, b.topic)
  ))
  return rows
}

/** Weakness order: accuracy asc (null last), first accuracy asc (null last), attempts desc, subject/topic. */
function sortTopicsByWeakness(rows) {
  const list = Array.isArray(rows) ? rows.slice() : []
  return list.sort((a, b) => (
    analyticsCompareNullableNumbers(a.accuracy, b.accuracy, 'asc')
    || analyticsCompareNullableNumbers(a.firstAttemptAccuracy, b.firstAttemptAccuracy, 'asc')
    || (analyticsNumberOrZero(b.totalAttempts) - analyticsNumberOrZero(a.totalAttempts))
    || analyticsCompareCodePoints(analyticsStringOf(a.subject), analyticsStringOf(b.subject))
    || analyticsCompareCodePoints(analyticsStringOf(a.topic), analyticsStringOf(b.topic))
  ))
}

/** Recent-error order: lastWrongAt desc (null last), attempts desc, subject/topic. */
function sortTopicsByRecentError(rows) {
  const list = Array.isArray(rows) ? rows.slice() : []
  return list.sort((a, b) => (
    analyticsCompareNullableNumbers(a.lastWrongAt, b.lastWrongAt, 'desc')
    || (analyticsNumberOrZero(b.totalAttempts) - analyticsNumberOrZero(a.totalAttempts))
    || analyticsCompareCodePoints(analyticsStringOf(a.subject), analyticsStringOf(b.subject))
    || analyticsCompareCodePoints(analyticsStringOf(a.topic), analyticsStringOf(b.topic))
  ))
}

/** Collect option-level diagnosis metadata from deck.questions[].options[].diagnosis. */
function analyticsAddDiagnosis(lookup, diagnosis) {
  if (Array.isArray(diagnosis)) {
    for (const entry of diagnosis) analyticsAddDiagnosis(lookup, entry)
    return
  }
  if (!diagnosis || typeof diagnosis !== 'object') return
  if (typeof diagnosis.id !== 'string' || diagnosis.id === '') return
  let record = lookup.get(diagnosis.id)
  if (!record) {
    record = { label: null, category: null, knowledgeId: null }
    lookup.set(diagnosis.id, record)
  }
  if (record.label === null && typeof diagnosis.label === 'string' && diagnosis.label !== '') {
    record.label = diagnosis.label
  }
  if (record.category === null && typeof diagnosis.category === 'string') {
    record.category = diagnosis.category
  }
  if (record.knowledgeId === null && typeof diagnosis.knowledgeId === 'string') {
    record.knowledgeId = diagnosis.knowledgeId
  }
}

function analyticsDiagnosisLookup(decks) {
  const lookup = new Map()
  if (!Array.isArray(decks)) return lookup
  for (const deck of decks) {
    if (!deck || typeof deck !== 'object' || !Array.isArray(deck.questions)) continue
    for (const question of deck.questions) {
      if (!question || typeof question !== 'object' || !Array.isArray(question.options)) continue
      for (const option of question.options) {
        if (!option || typeof option !== 'object') continue
        analyticsAddDiagnosis(lookup, option.diagnosis)
      }
    }
  }
  return lookup
}

/**
 * Aggregate misconception ids from WRONG attempts only.  Each id counts once
 * per attempt; distinctQuestions uses (deckId, questionId) without version.
 * Labels/categories come only from the deck diagnosis lookup, never from
 * free-form notes or question text.
 */
function summarizeMisconceptions(attempts, decks = []) {
  const list = analyticsValidAttempts(attempts)
  const diagnoses = analyticsDiagnosisLookup(decks)
  const entries = new Map()

  for (const attempt of list) {
    if (attempt.isCorrect !== false || !Array.isArray(attempt.misconceptionIds)) continue
    const ids = new Set()
    for (const raw of attempt.misconceptionIds) {
      if (typeof raw === 'string' && raw !== '') ids.add(raw)
    }
    for (const id of ids) {
      let entry = entries.get(id)
      if (!entry) {
        const diagnosis = diagnoses.get(id)
        entry = {
          id,
          label: diagnosis && diagnosis.label ? diagnosis.label : id,
          category: diagnosis ? diagnosis.category : null,
          knowledgeId: diagnosis ? diagnosis.knowledgeId : null,
          occurrences: 0,
          questionKeys: new Set(),
          deckIds: new Set(),
          refs: new Map(),
          lastOccurredAt: null,
        }
        entries.set(id, entry)
      }
      entry.occurrences++
      const questionKey = JSON.stringify([attempt.deckId, attempt.questionId])
      entry.questionKeys.add(questionKey)
      entry.deckIds.add(attempt.deckId)
      if (!entry.refs.has(questionKey)) {
        entry.refs.set(questionKey, { deckId: attempt.deckId, questionId: attempt.questionId })
      }
      if (entry.lastOccurredAt === null || attempt.submittedAt > entry.lastOccurredAt) {
        entry.lastOccurredAt = attempt.submittedAt
      }
    }
  }

  const rows = []
  for (const entry of entries.values()) {
    const questionRefs = Array.from(entry.refs.values())
    questionRefs.sort((a, b) => (
      analyticsCompareCodePoints(a.deckId, b.deckId)
      || analyticsCompareCodePoints(a.questionId, b.questionId)
    ))
    rows.push({
      id: entry.id,
      label: entry.label,
      category: entry.category,
      knowledgeId: entry.knowledgeId,
      occurrences: entry.occurrences,
      distinctQuestions: entry.questionKeys.size,
      distinctDecks: entry.deckIds.size,
      lastOccurredAt: entry.lastOccurredAt,
      questionRefs,
    })
  }
  rows.sort((a, b) => (
    b.occurrences - a.occurrences
    || analyticsCompareNullableNumbers(a.lastOccurredAt, b.lastOccurredAt, 'desc')
    || analyticsCompareCodePoints(a.id, b.id)
  ))
  return rows
}

function formatPercent(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  return (value * 100).toFixed(1) + '%'
}

/** UI language helper: the translated analytics title decides zh vs en. */
function detectLanguage(t) {
  try {
    const title = typeof t === 'function' ? t('analytics.title') : ''
    return /^[\u4e00-\u9fff]/.test(String(title)) ? 'zh' : 'en'
  } catch (_error) {
    return 'zh'
  }
}

/** Plain, single-line, length-bounded text for Markdown bullet fields. */
function analyticsPlainText(value, maxLength = 100) {
  const cleaned = (typeof value === 'string' ? value : '')
    .replace(/[\u0000-\u001F\u007F\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const chars = Array.from(cleaned)
  if (chars.length <= maxLength) return cleaned
  return chars.slice(0, Math.max(0, maxLength - 1)).join('') + '…'
}

function analyticsUtcStamp(now) {
  const date = new Date(now)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

const MAX_LEARNING_SUMMARY_CHARS = 4000

/**
 * Build the pure Markdown learning summary shown/copied by the dashboard.
 * `options`: { now = Date.now(), language = 'zh', decks = [] }.  Every number
 * is derived from the attempts; the no-data output contains no metrics.
 */
function buildLearningSummary(attempts, options = {}) {
  const {
    now = Date.now(),
    language = 'zh',
    decks = [],
    period = 'all',
    periodLabel = '',
  } = options || {}
  const allList = analyticsValidAttempts(attempts)
  const list = filterAttemptsByPeriod(allList, period, now)
  const english = typeof language === 'string' && language.toLowerCase().indexOf('en') === 0
  const zh = !english
  const safePeriodLabel = analyticsPlainText(periodLabel).slice(0, 80)

  if (list.length === 0) {
    if (safePeriodLabel !== '') {
      return zh
        ? [
            '# 个人学习摘要',
            '',
            `统计周期：${safePeriodLabel}`,
            '',
            '本地在所选周期内暂无学习记录。换一个时间范围，或完成题目后再生成摘要。',
          ].join('\n')
        : [
            '# Personal learning summary',
            '',
            `Period: ${safePeriodLabel}`,
            '',
            'No local learning records in the selected period. Try another time range or answer some questions first.',
          ].join('\n')
    }
    return zh
      ? [
          '# 个人学习摘要',
          '',
          '本地暂无学习记录。完成题目后，这里会基于真实作答记录生成学习统计和练习建议。',
        ].join('\n')
      : [
          '# Personal learning summary',
          '',
          'No local learning records yet. After you answer some questions, this summary will show real activity and practice suggestions generated from those records.',
        ].join('\n')
  }

  const summary = summarizeAttempts(list, { firstSource: allList })
  const topics = sortTopicsByWeakness(groupAttemptsByTopic(list, { firstSource: allList }))
  const weakTopics = topics
    .filter((row) => row.totalAttempts > row.correctAttempts)
    .slice(0, 5)
  const misconceptions = summarizeMisconceptions(list, decks).slice(0, 5)
  const stamp = analyticsUtcStamp(now)

  const labels = zh
    ? {
        title: '# 个人学习摘要',
        generated: (value) => `生成时间：${value}`,
        period: (value) => `统计周期：${value}`,
        subjects: (value) => `学科：${value}`,
        overview: '## 练习概览',
        totalAttempts: (value) => `- 练习总次数：${value}`,
        uniqueQuestions: (value) => `- 不同题目：${value}`,
        overall: (correct, total, percent) => `- 总正确率：${correct}/${total}（${percent}）`,
        first: (correct, total, percent) => `- 首次作答正确率：${correct}/${total}（${percent}）`,
        retry: (status) => `- 重做正确率：${status}`,
        review: (status) => `- 错题重练正确率：${status}`,
        highConfidence: (errors, total, percent) => `- 高置信度错误：${errors} 次；高置信度错误率：${errors}/${total}（${percent}）`,
        weak: '## 薄弱知识点',
        weakNone: '暂无明确薄弱知识点记录。',
        topic: (subject, topic, total, correct, firstCorrect, firstTotal, firstPercent, percent) => `- ${subject} / ${topic}：作答 ${total} 次，正确 ${correct} 次；首次正确率 ${firstCorrect}/${firstTotal}（${firstPercent}）；总体正确率 ${correct}/${total}（${percent}）`,
        misconceptions: '## 重复出现的错误模式',
        misconceptionsNone: '暂无重复出现的错误模式记录。',
        misconception: (label, occurrences, questions, decks) => `- ${label}：出现 ${occurrences} 次，涉及 ${questions} 道题、${decks} 套题集`,
        next: '## 下一步练习请求',
        request: '请基于上面的薄弱知识点和重复错误，为我出一组新的变式题/迁移题：不要只是替换数字，请改变条件、加入反例或换成新的情境，用来检验我是否真正理解，而不是记住了原题。',
        truncated: '摘要因长度限制已截断。',
        untaggedSubject: '未分类',
        untaggedTopic: '未标注知识点',
        unavailable: '暂无',
        rateText: (correct, total, percent) => `${correct}/${total}（${percent}）`,
      }
    : {
        title: '# Personal learning summary',
        generated: (value) => `Generated at: ${value}`,
        period: (value) => `Period: ${value}`,
        subjects: (value) => `Subjects: ${value}`,
        overview: '## Practice overview',
        totalAttempts: (value) => `- Total attempts: ${value}`,
        uniqueQuestions: (value) => `- Unique questions: ${value}`,
        overall: (correct, total, percent) => `- Overall accuracy: ${correct}/${total} (${percent})`,
        first: (correct, total, percent) => `- First-attempt accuracy: ${correct}/${total} (${percent})`,
        retry: (status) => `- Retry accuracy: ${status}`,
        review: (status) => `- Review accuracy: ${status}`,
        highConfidence: (errors, total, percent) => `- High-confidence errors: ${errors}; high-confidence error rate: ${errors}/${total} (${percent})`,
        weak: '## Weak topics',
        weakNone: 'No clear weak topics recorded.',
        topic: (subject, topic, total, correct, firstCorrect, firstTotal, firstPercent, percent) => `- ${subject} / ${topic}: ${total} ${total === 1 ? 'attempt' : 'attempts'}, ${correct} correct; first-attempt accuracy ${firstCorrect}/${firstTotal} (${firstPercent}); overall accuracy ${correct}/${total} (${percent})`,
        misconceptions: '## Repeated misconceptions',
        misconceptionsNone: 'No repeated misconception patterns recorded.',
        misconception: (label, occurrences, questions, decks) => `- ${label}: ${occurrences} ${occurrences === 1 ? 'occurrence' : 'occurrences'} across ${questions} ${questions === 1 ? 'question' : 'questions'} and ${decks} ${decks === 1 ? 'deck' : 'decks'}`,
        next: '## Next practice request',
        request: 'Please use the weak topics and repeated misconceptions above to create a new variant/transfer question set for me: do not merely substitute numbers; change conditions, add counterexamples, or use a new context to test whether I truly understand rather than remember the original questions.',
        truncated: 'Summary truncated: it exceeded the length limit.',
        untaggedSubject: 'untagged',
        untaggedTopic: 'untagged',
        unavailable: 'n/a',
        rateText: (correct, total, percent) => `${correct}/${total} (${percent})`,
      }

  const subjectLabels = Array.from(new Set(list.map((attempt) => {
    const subject = analyticsPlainText(attempt.subject)
    return subject === '' ? labels.untaggedSubject : subject
  }))).sort(analyticsCompareCodePoints)

  const lines = []
  lines.push(labels.title)
  lines.push('')
  if (stamp !== '') lines.push(labels.generated(stamp))
  if (safePeriodLabel !== '') lines.push(labels.period(safePeriodLabel))
  lines.push(labels.subjects(subjectLabels.join(zh ? '、' : ', ')))
  lines.push('')
  lines.push(labels.overview)
  lines.push(labels.totalAttempts(summary.totalAttempts))
  lines.push(labels.uniqueQuestions(summary.uniqueQuestions))
  lines.push(labels.overall(summary.correctAttempts, summary.totalAttempts,
    formatPercent(summary.overallAccuracy)))
  lines.push(labels.first(summary.firstAttemptCorrect, summary.firstAttemptCount,
    formatPercent(summary.firstAttemptAccuracy)))
  lines.push(labels.retry(summary.retryAttempts > 0
    ? labels.rateText(summary.retryCorrect, summary.retryAttempts,
      formatPercent(summary.retryAccuracy))
    : labels.unavailable))
  lines.push(labels.review(summary.reviewAttempts > 0
    ? labels.rateText(summary.reviewCorrect, summary.reviewAttempts,
      formatPercent(summary.reviewAccuracy))
    : labels.unavailable))
  lines.push(labels.highConfidence(summary.highConfidenceErrors,
    summary.highConfidenceAttempts, formatPercent(summary.highConfidenceErrorRate)))
  lines.push('')
  lines.push(labels.weak)
  if (weakTopics.length === 0) {
    lines.push(labels.weakNone)
  } else {
    for (const row of weakTopics) {
      const subject = analyticsPlainText(row.subject) || labels.untaggedSubject
      const topic = analyticsPlainText(row.topic) || labels.untaggedTopic
      lines.push(labels.topic(subject, topic, row.totalAttempts, row.correctAttempts,
        row.firstAttemptCorrect, row.firstAttemptCount,
        formatPercent(row.firstAttemptAccuracy), formatPercent(row.accuracy)))
    }
  }
  lines.push('')
  lines.push(labels.misconceptions)
  if (misconceptions.length === 0) {
    lines.push(labels.misconceptionsNone)
  } else {
    for (const entry of misconceptions) {
      const label = analyticsPlainText(entry.label) || analyticsPlainText(entry.id) || '—'
      lines.push(labels.misconception(label, entry.occurrences, entry.distinctQuestions,
        entry.distinctDecks))
    }
  }
  lines.push('')
  lines.push(labels.next)
  lines.push(labels.request)

  let text = lines.join('\n')
  if (text.length > MAX_LEARNING_SUMMARY_CHARS) {
    const note = '\n\n' + labels.truncated
    const budget = MAX_LEARNING_SUMMARY_CHARS - note.length
    if (budget <= 0) {
      text = note.trim().slice(0, MAX_LEARNING_SUMMARY_CHARS)
    } else {
      // Every generated line is a standalone block (no tables/inline math),
      // so cutting at the last newline before the budget never splits one.
      const cut = text.lastIndexOf('\n', budget)
      const head = cut >= 0 ? text.slice(0, cut) : text.slice(0, budget)
      text = head.replace(/\s+$/u, '') + note
      if (text.length > MAX_LEARNING_SUMMARY_CHARS) {
        text = text.slice(0, MAX_LEARNING_SUMMARY_CHARS)
      }
    }
  }
  return text
}

/* ------------------------------------------------- UI-facing view selectors */

/**
 * Newest-first quiz history order, moved here from learning-ui.js so the UI
 * consumes prebuilt views. Ties are broken by id descending, matching the
 * previous dashboard ordering (`submittedAt` descending, then `id` descending).
 */
function analyticsCompareHistoryAttempts(left, right) {
  const leftAt = Number.isFinite(left.submittedAt) ? left.submittedAt : 0
  const rightAt = Number.isFinite(right.submittedAt) ? right.submittedAt : 0
  if (leftAt !== rightAt) return rightAt - leftAt
  const leftId = typeof left.id === 'string' ? left.id : ''
  const rightId = typeof right.id === 'string' ? right.id : ''
  if (leftId === rightId) return 0
  return leftId < rightId ? 1 : -1
}

/**
 * Stable UI-facing quiz dashboard selector. Builds every analytics result the
 * dashboard needs from one prebuilt view, so presentation code never reads
 * storage or duplicates ordering rules.
 *
 * options: { now = Date.now(), period = 'all', topicSort = 'weakness', decks = [] }.
 * The flat attempts are validated first; invalid input yields empty arrays.
 * - `filtered` is `attempts` in the selected period.
 * - `summary` and `topics` choose first attempts from the full validated
 *   history (`firstSource: attempts`), never only from the period slice.
 * - `topics` is ordered by weakness unless `topicSort === 'recent'`.
 * - `misconceptions` is computed from the filtered attempts and `decks`.
 * - `historyRows` is `filtered` newest-first (submittedAt desc, id desc).
 * - `isEmpty` reflects the full validated history, not the period slice.
 *
 * Returns `{ attempts, filtered, period, summary, topics, misconceptions,
 * historyRows, isEmpty }`; nothing is mutated.
 */
function buildQuizDashboardView(attempts, options = {}) {
  const {
    now = Date.now(),
    period = 'all',
    topicSort = 'weakness',
    decks = [],
  } = options || {}
  const safeAttempts = analyticsValidAttempts(attempts)
  const filtered = filterAttemptsByPeriod(safeAttempts, period, now)
  const summary = summarizeAttempts(filtered, { firstSource: safeAttempts })
  const topicRows = groupAttemptsByTopic(filtered, { firstSource: safeAttempts })
  const topics = topicSort === 'recent'
    ? sortTopicsByRecentError(topicRows)
    : sortTopicsByWeakness(topicRows)
  const misconceptions = summarizeMisconceptions(filtered, decks)
  const historyRows = filtered.slice().sort(analyticsCompareHistoryAttempts)
  return {
    attempts: safeAttempts,
    filtered,
    period,
    summary,
    topics,
    misconceptions,
    historyRows,
    isEmpty: safeAttempts.length === 0,
  }
}

/**
 * Stable all-time quiz selector for the header and aside: returns
 * `{ attempts, summary, isEmpty }` over the validated attempts, with the
 * default (all-time) first-attempt semantics. Invalid input yields empty
 * arrays and an empty summary. Nothing is mutated.
 */
function buildQuizOverview(attempts) {
  const safeAttempts = analyticsValidAttempts(attempts)
  const summary = summarizeAttempts(safeAttempts)
  return {
    attempts: safeAttempts,
    summary,
    isEmpty: safeAttempts.length === 0,
  }
}
window.__ModuleLoader__.load({
  id: 'dsh-quiz-tutorial',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

/**
 * @module mermaid
 * Lazy, offline Mermaid 11 rendering for deck prose.
 *
 * The host serves one pinned UMD build at `/dsh-quiz/mermaid.min.js`; this
 * module injects it only when a deck actually contains a ```mermaid fence,
 * initializes it with `securityLevel: 'strict'`, and renders to an SVG string.
 * The React component never trusts the returned markup blindly: `isSafeMermaidSvg`
 * rejects scripts, active embeds, event handlers, javascript: URLs and remote
 * CSS imports before the SVG reaches `dangerouslySetInnerHTML`.
 *
 * Provides: mermaidAssetUrl, isDarkTheme, isSafeMermaidSvg, MermaidDiagram.
 * Requires: h, React hooks (factory prologue).
 */

const MERMAID_URL = '/dsh-quiz/mermaid.min.js'
const MERMAID_SCRIPT_ID = 'dsh-quiz-mermaid-runtime'
const MERMAID_RENDER_TIMEOUT_MS = 20000
const MERMAID_UNSAFE_TAG = /<(?:script|iframe|object|embed|link|meta|base|form|input|textarea|select|button|audio|video|source|track|img|image)\b/i
const MERMAID_EVENT_ATTRIBUTE = /\son[a-z]+\s*=/i
const MERMAID_REMOTE_CSS = /(?:@import\s|url\(\s*['"]?https?:)/i
const MERMAID_JAVASCRIPT_URL = /javascript\s*:/i
const MERMAID_REMOTE_ATTRIBUTE = /(?:src|xlink:href|href)\s*=\s*["']\s*(?:https?:)?\/\//i

let mermaidPromise = null
let mermaidInstance = null
let mermaidConfigured = false
let mermaidRenderSequence = 0
let mermaidRenderQueue = Promise.resolve()

/** Same-origin path of the pinned runtime served by the Host half. */
function mermaidAssetUrl() {
  const base = typeof APP_BASE === 'string' ? APP_BASE : ''
  return `${base}${MERMAID_URL}`
}

/**
 * Follow DSH's dark theme first, then the explicit `data-theme` marker, then
 * the OS preference.  `doc` is injectable so the helper stays testable.
 */
function isDarkTheme(doc) {
  try {
    const target = doc ?? (typeof document === 'undefined' ? undefined : document)
    if (target === undefined) return false
    if (target.body && typeof target.body.hasAttribute === 'function'
      && target.body.hasAttribute('data-ds-dark-theme')) return true
    const root = target.documentElement
    const theme = root && typeof root.getAttribute === 'function' ? root.getAttribute('data-theme') : null
    if (theme === 'dark') return true
    if (theme === 'light') return false
    if (typeof matchMedia === 'function') return matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    /* fall through */
  }
  return false
}

/**
 * Mermaid already sanitizes under `securityLevel: 'strict'`; this gate blocks
 * the classes of markup that must never appear even if that setting regresses.
 */
function isSafeMermaidSvg(svg) {
  if (typeof svg !== 'string') return false
  const text = svg.trim()
  if (!/^<svg[\s>]/i.test(text)) return false
  if (MERMAID_UNSAFE_TAG.test(text)) return false
  if (MERMAID_EVENT_ATTRIBUTE.test(text)) return false
  if (MERMAID_REMOTE_CSS.test(text)) return false
  if (MERMAID_REMOTE_ATTRIBUTE.test(text)) return false
  if (MERMAID_JAVASCRIPT_URL.test(text)) return false
  return true
}

/** One lazy initialization per page; failures are retryable. */
function configureMermaid(api) {
  if (mermaidConfigured) return
  api.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: isDarkTheme() ? 'dark' : 'default',
    fontFamily: 'var(--font-sans, sans-serif)',
    flowchart: { htmlLabels: true, useMaxWidth: true },
    maxTextSize: 50000,
    maxEdges: 2000,
  })
  mermaidConfigured = true
}

function loadMermaid() {
  if (mermaidInstance !== null) return Promise.resolve(mermaidInstance)
  if (mermaidPromise !== null) return mermaidPromise

  mermaidPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined' || document.head == null) {
      reject(new Error('Mermaid is only available in the browser.'))
      return
    }

    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('Mermaid runtime timed out.'))
    }, MERMAID_RENDER_TIMEOUT_MS)

    const finish = () => {
      if (settled) return
      const api = window.mermaid
      if (api === undefined || api === null || typeof api.render !== 'function') {
        settled = true
        clearTimeout(timer)
        reject(new Error('Mermaid runtime loaded without a render function.'))
        return
      }
      settled = true
      clearTimeout(timer)
      configureMermaid(api)
      mermaidInstance = api
      resolve(api)
    }

    const fail = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        const failed = document.getElementById(MERMAID_SCRIPT_ID)
        if (failed !== null) failed.remove()
      } catch {
        /* best-effort cleanup */
      }
      reject(new Error('Mermaid runtime could not be loaded.'))
    }

    const ready = window.mermaid
    if (ready !== undefined && ready !== null && typeof ready.render === 'function') {
      finish()
      return
    }

    const existing = document.getElementById(MERMAID_SCRIPT_ID)
    if (existing !== null) {
      existing.addEventListener('load', finish, { once: true })
      existing.addEventListener('error', fail, { once: true })
      return
    }

    const script = document.createElement('script')
    script.id = MERMAID_SCRIPT_ID
    script.src = mermaidAssetUrl()
    script.async = true
    script.addEventListener('load', finish, { once: true })
    script.addEventListener('error', fail, { once: true })
    document.head.appendChild(script)
  })

  mermaidPromise = mermaidPromise.catch((error) => {
    mermaidPromise = null
    throw error
  })
  return mermaidPromise
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Mermaid render timed out.')), ms)
    promise.then((value) => {
      clearTimeout(timer)
      resolve(value)
    }, (error) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}

/** Serialize renders: Mermaid's measuring DOM is not concurrency-safe. */
function renderMermaid(code) {
  const task = mermaidRenderQueue.then(() => renderMermaidNow(code))
  mermaidRenderQueue = task.catch(() => {})
  return task
}

/** Render one fence to a checked SVG string; throws for empty/unsafe output. */
async function renderMermaidNow(code) {
  const source = String(code ?? '').trim()
  if (source === '') throw new Error('Empty Mermaid diagram.')
  const api = await loadMermaid()
  const id = `dsh-quiz-mermaid-${mermaidRenderSequence += 1}`
  let result
  try {
    result = await withTimeout(api.render(id, source), MERMAID_RENDER_TIMEOUT_MS)
  } finally {
    // Mermaid v11 may leave its measuring element behind on failure.
    try {
      const temporary = document.getElementById(`d${id}`)
      if (temporary !== null && temporary.parentNode !== null) temporary.parentNode.removeChild(temporary)
    } catch {
      /* cleanup is best-effort */
    }
  }
  const svg = typeof result === 'string' ? result : result?.svg
  if (!isSafeMermaidSvg(svg)) throw new Error('Mermaid returned markup that failed the safety check.')
  return svg
}

/** Inline diagram block with loading and source-preserving error states. */
function MermaidDiagram({ code, t }) {
  const [state, setState] = useState({ status: 'loading', svg: '', error: '' })
  const label = typeof t === 'function' ? t('mermaid.diagram') : 'Mermaid diagram'

  useEffect(() => {
    let active = true
    setState({ status: 'loading', svg: '', error: '' })
    renderMermaid(code).then((svg) => {
      if (active) setState({ status: 'ready', svg, error: '' })
    }).catch((error) => {
      if (active) {
        setState({
          status: 'error',
          svg: '',
          error: error instanceof Error ? error.message : String(error),
        })
      }
    })
    return () => { active = false }
  }, [code])

  if (state.status === 'ready') {
    return h('div', { className: 'dshq-mermaid', role: 'img', 'aria-label': label },
      h('div', {
        className: 'dshq-mermaid-svg',
        dangerouslySetInnerHTML: { __html: state.svg },
      }))
  }

  if (state.status === 'error') {
    return h('div', {
      className: 'dshq-mermaid is-error',
      role: 'group',
      'aria-label': typeof t === 'function' ? t('mermaid.failed') : 'Mermaid render failed',
    },
    h('div', { className: 'dshq-mermaid-error-title' },
      typeof t === 'function' ? t('mermaid.failed') : 'Mermaid render failed'),
    h('div', { className: 'dshq-mermaid-error-detail' }, state.error),
    h('pre', { className: 'dshq-mermaid-error-code' }, h('code', null, String(code ?? ''))))
  }

  return h('div', { className: 'dshq-mermaid is-loading', role: 'img', 'aria-label': label },
    h('span', { className: 'dshq-mermaid-loading' },
      typeof t === 'function' ? t('mermaid.loading') : 'Rendering diagram…'))
}

/**
 * @module components
 * Presentational pieces of the practice page: icons, matrix rendering, option
 * buttons, the solution/aside cards, step blocks and the notes panel.  Deck
 * prose goes through `MathText` so authored math renders instead of leaking
 * `_{...}` into the UI.
 *
 * Provides: MarkdownText, markdownLabels, MathText, DeckMarkdown, GridIcon, CheckIcon,
 * CrossIcon, RefreshIcon, ChevronIcon, MatrixView, Inputs, OptionButton,
 * optionState, AnswerValue, VerdictCard, StepBlock, Solution, Notes.
 * Requires: h, React hooks (factory prologue); normalizeDeckMarkdown/latexPlainText
 * (math.js); MermaidDiagram (mermaid.js); letterOf (text.js).
 */

    /**
     * DSH's KaTeX-backed Markdown primitive.  The module table provides it on
     * every dsh web build; outside one (unit tests, an older host) the guarded
     * require leaves it null and `MathText` falls back to plain text instead of
     * crashing the panel.
     */
    let MarkdownText = null
    let FenceCodeBlock = null
    let MarkdownDelegateProvider = null
    try {
      const primitives = require('@deepseek-ai/dsh-client-ui-primitives')
      MarkdownText = primitives.MarkdownText ?? null
      FenceCodeBlock = primitives.FenceCodeBlock ?? null
      MarkdownDelegateProvider = primitives.MarkdownDelegateProvider ?? null
    } catch {
      MarkdownText = null
      FenceCodeBlock = null
      MarkdownDelegateProvider = null
    }

    /** Localized chrome `MarkdownText` requires (code-fence copy + footnotes). */
    function markdownLabels(t) {
      return {
        code: {
          copyLabel: t('markdown.copy'),
          copiedLabel: t('markdown.copied'),
          toolbarLabels: {
            codeLabel: t('markdown.code'),
            wrapLabel: t('markdown.wrap'),
            unwrapLabel: t('markdown.unwrap'),
          },
        },
        footnotes: t('markdown.footnotes'),
      }
    }

    /**
     * `MarkdownText` renders fenced code through this delegate.  Mermaid is the
     * one language we own; every other fence goes back to the host's own
     * `FenceCodeBlock`, so syntax highlighting, copy, and streaming behavior
     * stay identical to the rest of DSH.
     */
    function DeckMarkdown({ source, labels, t }) {
      const delegate = useMemo(() => ({
        renderCode({ lang, code, streaming, meta }) {
          if (lang === 'mermaid' && !streaming) {
            return h(MermaidDiagram, { code, t })
          }
          if (FenceCodeBlock !== null) {
            return h(FenceCodeBlock, {
              lang, code, streaming, meta, labels: labels.code,
            })
          }
          return h('pre', { className: 'dshq-code-fallback' },
            h('code', { className: `language-${lang}` }, code))
        },
      }), [labels, t])
      return h(MarkdownDelegateProvider, delegate,
        h(MarkdownText, { text: source, labels, variant: 'compact' }))
    }

    /**
     * Deck prose rendered as KaTeX Markdown.  Legacy decks (bare `_`/`^`,
     * Unicode math) are normalized to `$...$` first; fenced code is opaque to
     * that pass.  Prose only goes through `MarkdownText`; Mermaid SVG is
     * injected separately and only after `isSafeMermaidSvg` passes.
     */
    function MathText({ text, t, inline }) {
      const source = normalizeDeckMarkdown(text)
      const labels = useMemo(() => markdownLabels(t), [t])
      const className = `dshq-md${inline ? ' is-inline' : ''}`
      if (MarkdownText === null) {
        return h('div', { className: `${className} is-fallback` }, source)
      }
      const body = MarkdownDelegateProvider === null
        ? h(MarkdownText, { text: source, labels, variant: 'compact' })
        : h(DeckMarkdown, { source, labels, t })
      return h('div', { className }, body)
    }

    function GridIcon({ size = 20 }) {
      const cells = [[2.5, 2.5], [13.5, 2.5], [2.5, 13.5], [13.5, 13.5]]
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: false,
      }, cells.map(([x, y], index) => h('rect', {
        key: index, x, y, width: 8, height: 8, rx: 2.2,
        fill: 'currentColor', opacity: index === 3 ? 0.45 : 1,
      })))
    }

    function CheckIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M3 8.5 6.4 12 13 4.5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function CrossIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M4 4l8 8M12 4l-8 8', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))
    }

    function RefreshIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5V6H9.5',
          stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        }))
    }

    function ChevronIcon({ direction = 'right', size = 14 }) {
      const path = direction === 'left'
        ? 'M10 3 5 8l5 5'
        : direction === 'down'
          ? 'M3 6l5 5 5-5'
          : direction === 'up'
            ? 'M3 10l5-5 5 5'
            : 'M6 3l5 5-5 5'
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: path, stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    /**
     * A matrix is LaTeX now: KaTeX draws the brackets and aligns the cells.
     * `aria-label` carries the plain value because KaTeX's HTML is visual only.
     */
    function MatrixView({ matrix, label, small, t, display }) {
      const latex = matrixToLatex(matrix)
      const source = display === true ? `$$${latex}$$` : `$${latex}$`
      return h('div', { className: `dshq-matrix-block${small ? ' is-small' : ''}` },
        label
          ? h('div', { className: 'dshq-matrix-label' }, h(MathText, { text: label, t, inline: true }))
          : null,
        h('div', {
          className: 'dshq-matrix-math',
          role: 'img',
          'aria-label': `矩阵 ${matrixToPlain(matrix)}`,
        }, h(MathText, { text: source, t, inline: display !== true })))
    }

    function Inputs({ inputs, t }) {
      return h('div', { className: 'dshq-inputs' }, inputs.map((input, index) => {
        if (Array.isArray(input.matrix)) {
          return h(MatrixView, {
            key: index, matrix: input.matrix, label: input.label, t, display: true,
          })
        }
        return h('div', { key: index, className: 'dshq-scalar' },
          h('div', { className: 'dshq-matrix-label' }, h(MathText, { text: input.label, t, inline: true })),
          h('div', { className: 'dshq-scalar-value' }, h(MathText, {
            text: `$= ${latexCell(input.scalar)}$`, t, inline: true,
          })))
      }))
    }

    function OptionButton({ option, index, state, selected, multi, disabled, onPick, t }) {
      const classes = ['dshq-option']
      if (option.kind === 'text') classes.push('is-text')
      if (selected) classes.push('is-selected')
      if (state === 'picked-correct') classes.push('is-picked-correct')
      else if (state === 'picked-wrong') classes.push('is-picked-wrong')
      else if (state === 'reveal-correct') classes.push('is-reveal-correct')
      else if (state === 'dim') classes.push('is-dim')
      const mark = state === 'picked-correct' || state === 'reveal-correct'
        ? h('span', { className: 'dshq-opt-mark is-good' }, h(CheckIcon))
        : state === 'picked-wrong'
          ? h('span', { className: 'dshq-opt-mark is-bad' }, h(CrossIcon))
          : null
      const description = option.kind === 'matrix'
        ? `矩阵 ${matrixToPlain(option.matrix)}`
        : latexPlainText(option.text)
      return h('button', {
        type: 'button',
        className: classes.join(' '),
        onClick: () => onPick(index),
        disabled,
        'aria-pressed': selected || state === 'picked-correct' || state === 'picked-wrong'
          ? true
          : (multi ? false : undefined),
        'aria-label': `${letterOf(index)}. ${description}`,
      },
      h('span', { className: 'dshq-opt-letter', 'aria-hidden': true }, letterOf(index)),
      h('div', { className: 'dshq-opt-body' }, option.kind === 'matrix'
        ? h(MatrixView, { matrix: option.matrix, small: true, t })
        : h('div', { className: 'dshq-opt-value' }, h(MathText, { text: option.text, t }))),
      mark)
    }

    function AnswerValue({ option, index, good, t }) {
      const letter = letterOf(index)
      const chipClass = `dshq-chip-letter${good ? ' is-good' : ' is-bad'}`
      return h('div', { className: 'dshq-pick-value' },
        h('span', { className: chipClass }, letter),
        option.kind === 'matrix'
          ? h(MatrixView, { matrix: option.matrix, small: true, t })
          : h('div', { className: 'dshq-pick-text' }, h(MathText, { text: option.text, t })))
    }

    function VerdictCard({ question, picked, t, onRetry }) {
      const good = isCorrectAnswer(question, picked)
      const correct = correctIndexes(question)
      const pickedIndexes = toPickIndexes(picked)
      return h('div', { className: 'dshq-card' },
        h('div', { className: `dshq-verdict${good ? ' is-good' : ' is-bad'}`, style: { width: '100%' } },
          good ? h(CheckIcon, { size: 15 }) : h(CrossIcon, { size: 15 }),
          h('span', null, good ? t('quiz.correct') : t('quiz.wrong')),
          h('button', {
            type: 'button', className: 'dshq-button', style: { marginLeft: 'auto' },
            onClick: onRetry,
          }, t('quiz.retry'))),
        h('div', { className: 'dshq-answer-row' },
          h('div', { className: 'dshq-pick' },
            h('div', { className: 'dshq-pick-label' }, t(Array.isArray(question.answers) ? 'quiz.answersLabel' : 'quiz.answerLabel')),
            correct.map((index) => question.options[index]
              ? h(AnswerValue, { key: `answer-${index}`, option: question.options[index], index, good: true, t })
              : null)),
          !good
            ? h('div', { className: 'dshq-pick' },
              h('div', { className: 'dshq-pick-label' }, t('quiz.yourPick')),
              pickedIndexes.map((index) => question.options[index]
                ? h(AnswerValue, { key: `pick-${index}`, option: question.options[index], index, good: correct.includes(index), t })
                : null))
            : null))
    }

    function StepBlock({ step, t }) {
      return h('div', { className: 'dshq-step' },
        h('div', { className: 'dshq-step-title', role: 'heading', 'aria-level': 4 },
          h(MathText, { text: step.title, t })),
        h('div', { className: 'dshq-step-body' }, h(MathText, { text: step.body, t })),
        Array.isArray(step.matrices) && step.matrices.length > 0
          ? h('div', { className: 'dshq-step-matrices' }, step.matrices.map((entry, index) => h(MatrixView, {
            key: index, matrix: entry.matrix, label: entry.label, small: true, t,
          })))
          : null)
    }

    function Solution({ question, picked, t, onRetry }) {
      if (picked === null || picked === undefined) {
        return h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-verdict' }, h(GridIcon, { size: 15 }), h('span', null, t('aside.empty'))),
          question.formula ? h('div', { style: { marginTop: '10px' } },
            h('div', { className: 'dshq-section-title' }, t('aside.formula')),
            h('div', { className: 'dshq-formula' }, h(MathText, { text: question.formula, t }))) : null,
          h('p', { className: 'dshq-hint', style: { margin: '10px 0 0' } }, t(Array.isArray(question.answers) ? 'quiz.pickHintMulti' : 'quiz.pickHint')))
      }
      const correct = correctIndexes(question)
      const pickedIndexes = toPickIndexes(picked)
      const diagnostics = question.options
        .map((option, index) => ({ option, index }))
        .filter((entry) => !correct.includes(entry.index) && entry.option.note)
      return h(React.Fragment, null,
        h(VerdictCard, { question, picked, t, onRetry }),
        question.formula ? h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-section-title' }, t('aside.formula')),
          h('div', { className: 'dshq-formula' }, h(MathText, { text: question.formula, t }))) : null,
        h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-section-title' }, t('aside.steps')),
          question.steps.map((step, index) => h(StepBlock, { key: index, step, t }))),
        question.pitfall ? h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-section-title' }, t('aside.pitfall')),
          h('div', { className: 'dshq-step-body' }, h(MathText, { text: question.pitfall, t }))) : null,
        diagnostics.length > 0 ? h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-section-title' }, t('aside.diagnostics')),
          h('div', { className: 'dshq-diagnostics' }, diagnostics.map((entry) => h('div', {
            key: entry.index,
            className: `dshq-diagnostic${pickedIndexes.includes(entry.index) ? ' is-picked' : ''}`,
          },
          h('span', { className: 'dshq-chip-letter' }, letterOf(entry.index)),
          h('div', { className: 'dshq-diagnostic-note' }, h(MathText, { text: entry.option.note, t })))))) : null)
    }

    function Notes({ notes, t }) {
      if (!notes || notes.length === 0) {
        return h('div', { className: 'dshq-empty' }, h('h2', null, t('aside.notesTitle')), h('p', null, t('aside.notesEmpty')))
      }
      return h(React.Fragment, null, notes.map((note, index) => h('div', { key: index, className: 'dshq-card dshq-note-card' },
        h('div', { className: 'dshq-note-title', role: 'heading', 'aria-level': 3 },
          h(MathText, { text: note.title, t })),
        h('div', { className: 'dshq-note-body' }, h(MathText, { text: note.body, t })))))
    }

/**
 * @module notebook
 * The mistake log: one card per recorded mistake, the notebook body with its
 * filters, and the aside with the review-all action.
 *
 * Provides: NotebookIcon, scoreChip, statBox, MistakeCard, NotebookMain,
 * NotebookAside.
 * Requires: h (factory prologue), MathText (components.js), letterOf/text.js,
 * formatTime/state.js.
 */

    function NotebookIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: false,
      },
      h('path', {
        d: 'M6.5 4.5A1.5 1.5 0 0 1 8 3h9.5v17l-5.5-3.2L6.5 20V4.5Z',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
      }))
    }

    function scoreChip(key, className, icon, label) {
      return h('span', { key, className: `dshq-score-chip${className ? ` ${className}` : ''}` }, icon, label)
    }

    function statBox(key, value, label, kind) {
      return h('div', { key, className: `dshq-stat${kind ? ` is-${kind}` : ''}` },
        h('div', { className: 'dshq-stat-value' }, String(value)),
        h('div', { className: 'dshq-stat-label' }, label))
    }

    function MistakeCard({ row, t, onView, onRedo, onToggle, onRemove }) {
      const { question, deck, rec } = row
      const mastered = rec.masteredAt !== null
      const lastPick = rec.lastPick
      const hasPick = lastPick !== null && lastPick !== undefined
      const answerText = lettersFor(correctIndexes(question))
      return h('article', { className: 'dshq-mistake' },
        h('div', { className: 'dshq-mistake-top' },
          question && question.level
            ? h('div', { className: 'dshq-tag' }, h(MathText, { text: question.level, t, inline: true }))
            : null,
          h('div', { className: 'dshq-mistake-deck' },
            h(MathText, { text: deck ? deck.title : row.deckId, t, inline: true })),
          question && question.topic
            ? h('div', { className: 'dshq-mistake-topic' }, h(MathText, { text: question.topic, t, inline: true }))
            : null,
          h('span', { className: 'dshq-mistake-badge' }, t('mistakes.wrongTimes', { n: rec.wrong || 1 })),
          mastered ? h('span', { className: 'dshq-mistake-done' }, t('mistakes.filter.mastered')) : null),
        question
          ? h('div', { className: 'dshq-mistake-prompt' }, h(MathText, { text: question.prompt, t }))
          : h('p', { className: 'dshq-mistake-prompt' }, t('mistakes.missingDeck')),
        question
          ? h('div', { className: 'dshq-mistake-meta' },
            hasPick
              ? h('span', null, t('mistakes.lastWrong', { pick: lettersFor(lastPick), answer: answerText }))
              : h('span', null, `${t('quiz.answerLabel')} ${answerText}`),
            h('span', null, t('mistakes.lastAt', { time: formatTime(rec.lastAt) })),
            mastered ? h('span', null, t('mistakes.masteredAt', { time: formatTime(rec.masteredAt) })) : null)
          : null,
        h('div', { className: 'dshq-mistake-actions' },
          question
            ? h('button', { type: 'button', className: 'dshq-button', onClick: () => onView(row) }, t('mistakes.viewSolution'))
            : null,
          question
            ? h('button', { type: 'button', className: 'dshq-button is-primary', onClick: () => onRedo(row) }, t('mistakes.redo'))
            : null,
          question
            ? h('button', { type: 'button', className: 'dshq-button', onClick: () => onToggle(row) },
              mastered ? t('mistakes.reopen') : t('mistakes.markMastered'))
            : null,
          h('button', { type: 'button', className: 'dshq-button', onClick: () => onRemove(row) }, t('mistakes.remove'))))
    }

    function NotebookMain({ rows, filter, setFilter, counts, t, onBack, onView, onRedo, onToggle, onRemove }) {
      const filtered = rows.filter((row) => (filter === 'all'
        ? true
        : filter === 'mastered'
          ? row.rec.masteredAt !== null
          : row.rec.masteredAt === null))
      const filters = [
        ['open', t('mistakes.filter.open'), counts.open],
        ['mastered', t('mistakes.filter.mastered'), counts.mastered],
        ['all', t('mistakes.filter.all'), counts.total],
      ]
      return h('div', { className: 'dshq-notebook' },
        h('div', { className: 'dshq-notebook-head' },
          h('div', null,
            h('h2', { className: 'dshq-notebook-title' }, t('mistakes.title')),
            h('p', { className: 'dshq-notebook-sub' }, t('mistakes.sub'))),
          h('button', { type: 'button', className: 'dshq-button', onClick: onBack },
            h(ChevronIcon, { direction: 'left' }), t('mistakes.back'))),
        h('div', { className: 'dshq-filters' }, filters.map(([key, label, count]) => h('button', {
          key,
          type: 'button',
          className: `dshq-filter${filter === key ? ' is-active' : ''}`,
          onClick: () => setFilter(key),
        }, `${label} ${count}`))),
        rows.length === 0
          ? h('div', { className: 'dshq-empty', style: { padding: '36px 16px' } },
            h(NotebookIcon, { size: 26 }),
            h('h2', null, t('mistakes.empty')),
            h('p', null, t('mistakes.emptyHint')))
          : filtered.length === 0
            ? h('div', { className: 'dshq-empty', style: { padding: '36px 16px' } },
              h('p', null, t('mistakes.emptyFiltered')))
            : h('div', { className: 'dshq-mistake-list' },
              filtered.map((row) => h(MistakeCard, { key: row.key, row, t, onView, onRedo, onToggle, onRemove }))))
    }

    function NotebookAside({ counts, t, onReviewAll, onClearMastered }) {
      return h('div', { className: 'dshq-aside-body' },
        h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-section-title' }, t('mistakes.stats')),
          h('div', { className: 'dshq-mistake-stats' },
            statBox('open', counts.open, t('mistakes.open'), 'open'),
            statBox('mastered', counts.mastered, t('mistakes.mastered'), 'done'),
            statBox('total', counts.total, t('mistakes.total'))),
          h('button', {
            type: 'button',
            className: 'dshq-button is-primary',
            style: { width: '100%', justifyContent: 'center' },
            disabled: counts.openResolved === 0,
            onClick: onReviewAll,
          }, h(NotebookIcon, { size: 14 }), t('mistakes.reviewAll', { n: counts.openResolved })),
          h('button', {
            type: 'button',
            className: 'dshq-button',
            style: { width: '100%', justifyContent: 'center', marginTop: '8px' },
            disabled: counts.mastered === 0,
            onClick: onClearMastered,
          }, t('mistakes.clearMastered', { n: counts.mastered }))),
        h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-section-title' }, t('mistakes.explainTitle')),
          h('p', { className: 'dshq-step-body' }, t('mistakes.explainBody'))),
        h('div', { className: 'dshq-kbd-hint' },
          h('span', { className: 'dshq-hint' }, t('mistakes.explainHint'))))
    }

/**
 * @module learning-ui
 * v1.2 learning surfaces: the confidence picker shown inside a question card,
 * the learning dashboard (overview, topic performance, misconception review,
 * learning history, copy/clear actions), the matching aside, and the tiny stats
 * icon used by the rail and header.
 *
 * All storage access lives in history.js and all metric math in analytics.js;
 * these components only render the normalized attempts they are handed.
 *
 * Provides: StatsIcon, ConfidencePicker, LearningDashboard, LearningAside.
 * Requires: h + React hooks (factory prologue); MathText/CheckIcon/CrossIcon/
 * ChevronIcon (components.js); formatTime/lettersFor (state.js); statBox
 * (notebook.js); buildQuizDashboardView/buildQuizOverview/formatPercent/
 * buildLearningSummary/detectLanguage (analytics.js).
 */

    function StatsIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: false,
      },
      h('path', {
        d: 'M3 20h18', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M7 20v-6M12 20V6M17 20v-9',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round',
      }))
    }

    /**
     * Optional pre-answer confidence mark.  Native radios inside a fieldset;
     * the fieldset is disabled once the question is answered so the recorded
     * mark cannot drift after the fact.  Nothing is preselected.
     */
    function ConfidencePicker({ value, onChange, disabled, t }) {
      const levels = [1, 2, 3, 4]
      const selected = Number.isInteger(value) && value >= 1 && value <= 4 ? value : null
      const isDisabled = Boolean(disabled)
      return h('fieldset', {
        className: `dshq-confidence${isDisabled ? ' is-disabled' : ''}`,
        disabled: isDisabled,
      },
      h('legend', { className: 'dshq-confidence-legend' },
        h('span', { className: 'dshq-confidence-label' }, t('confidence.label')),
        h('span', { className: 'dshq-confidence-hint' }, t('confidence.hint'))),
      h('div', { className: 'dshq-confidence-options' }, levels.map((level) => h('label', {
        key: level,
        className: `dshq-confidence-option${selected === level ? ' is-selected' : ''}`,
      },
      h('input', {
        type: 'radio',
        name: 'dshq-confidence',
        value: String(level),
        checked: selected === level,
        onChange: () => {
          if (!isDisabled && typeof onChange === 'function') onChange(level)
        },
      }),
      h('span', { className: 'dshq-confidence-text' }, t(`confidence.${level}`))))),
      isDisabled
        ? h('div', { className: 'dshq-confidence-locked' }, t('confidence.locked'))
        : null)
    }

    /** A non-empty string, or the given fallback. */
    function learningTextOr(value, fallback) {
      return typeof value === 'string' && value.trim() !== '' ? value : fallback
    }

    /** Extract a human-readable message without relying on realm-bound Error. */
    function learningErrorMessage(error) {
      if (error !== null && typeof error === 'object' && typeof error.message === 'string') return error.message
      return typeof error === 'string' ? error : ''
    }

    /** Ratios from analytics are 0..1 or null; a zero denominator means "—". */
    function learningRatioText(value, sampleCount) {
      const zeroSample = Number.isFinite(sampleCount) && sampleCount <= 0
      return formatPercent(zeroSample ? null : value)
    }

    function learningSampleLabel(count, t) {
      return Number.isFinite(count) ? t('analytics.samples', { n: count }) : null
    }

    /** Same shape as notebook.js `statBox`, with an optional sample line. */
    function learningStat(key, value, label, sublabel, kind) {
      return h('div', { key, className: `dshq-stat${kind ? ` is-${kind}` : ''}` },
        h('div', { className: 'dshq-stat-value' }, String(value)),
        h('div', { className: 'dshq-stat-label' }, label),
        sublabel ? h('div', { className: 'dshq-stat-sub' }, sublabel) : null)
    }

    function learningMetric(key, label, value) {
      return h('span', { key, className: 'dshq-learning-metric' },
        h('span', { className: 'dshq-learning-metric-label' }, label),
        h('span', { className: 'dshq-learning-metric-value' }, String(value)))
    }

    function learningDeckById(decks, deckId) {
      if (!Array.isArray(decks) || typeof deckId !== 'string') return null
      return decks.find((deck) => deck !== null && typeof deck === 'object' && deck.id === deckId) ?? null
    }

    /** Resolve an attempt to its current deck title, falling back to its id. */
    function learningDeckTitle(attempt, decks) {
      const deck = learningDeckById(decks, attempt.deckId)
      if (deck !== null && typeof deck.title === 'string' && deck.title.trim() !== '') return deck.title
      return typeof attempt.deckId === 'string' ? attempt.deckId : ''
    }

    /** First questionRef that still resolves in the current decks, or null. */
    function learningOpenableRef(questionRefs, decks) {
      if (!Array.isArray(questionRefs) || !Array.isArray(decks)) return null
      for (const ref of questionRefs) {
        if (ref === null || typeof ref !== 'object') continue
        if (typeof ref.deckId !== 'string' || typeof ref.questionId !== 'string') continue
        const deck = learningDeckById(decks, ref.deckId)
        if (deck === null || !Array.isArray(deck.questions)) continue
        const exists = deck.questions.some((question) => question !== null && typeof question === 'object'
          && question.id === ref.questionId)
        if (exists) return { deckId: ref.deckId, questionId: ref.questionId }
      }
      return null
    }

    function learningConfidenceLabel(attempt, t) {
      const level = attempt.confidence
      if (Number.isInteger(level) && level >= 1 && level <= 4) return t(`confidence.${level}`)
      return t('confidence.none')
    }

    function learningModeLabel(attempt, t) {
      const modes = ['practice', 'retry', 'review', 'transfer']
      const mode = modes.includes(attempt.mode) ? attempt.mode : 'practice'
      return t(`analytics.mode.${mode}`)
    }

    /** analytics.js exposes detectLanguage(t); keep a local fallback. */
    function learningLanguage(t) {
      try {
        if (typeof detectLanguage === 'function') {
          const detected = detectLanguage(t)
          if (detected === 'zh' || detected === 'en') return detected
        }
      } catch {
        /* fall through to the title heuristic */
      }
      return /^[\u4e00-\u9fff]/.test(t('analytics.title')) ? 'zh' : 'en'
    }

    /**
     * Copy via the async clipboard API when it exists.  `navigator` is absent in
     * some test hosts and clipboard access can throw synchronously; both call
     * back with false so the dashboard can show the manual-copy preview.
     */
    function learningWriteClipboard(text, done) {
      let clipboard = null
      try {
        if (typeof navigator !== 'undefined' && navigator && navigator.clipboard
          && typeof navigator.clipboard.writeText === 'function') {
          clipboard = navigator.clipboard
        }
      } catch {
        clipboard = null
      }
      if (clipboard === null) {
        done(false)
        return
      }
      try {
        const pending = clipboard.writeText(text)
        if (pending !== null && typeof pending === 'object' && typeof pending.then === 'function') {
          pending.then(() => done(true), () => done(false))
        } else {
          done(true)
        }
      } catch {
        done(false)
      }
    }

    function learningTopicRow(row, t) {
      const subject = learningTextOr(row.subject, t('analytics.untaggedSubject'))
      const topic = learningTextOr(row.topic, t('analytics.untaggedTopic'))
      const key = `topic:${subject}:${topic}`
      return h('div', { key, className: 'dshq-learning-topic-row' },
        h('div', { className: 'dshq-learning-topic-head' },
          h('div', { className: 'dshq-tag' }, h(MathText, { text: subject, t, inline: true })),
          h('div', { className: 'dshq-learning-topic-name' }, h(MathText, { text: topic, t, inline: true }))),
        h('div', { className: 'dshq-learning-metrics' },
          learningMetric('attempts', t('analytics.topic.attempts'), row.totalAttempts),
          learningMetric('unique', t('analytics.topic.uniqueQuestions'), row.uniqueQuestions),
          learningMetric('first', t('analytics.topic.firstAccuracy'), learningRatioText(row.firstAttemptAccuracy, row.firstAttemptCount)),
          learningMetric('accuracy', t('analytics.topic.accuracy'), learningRatioText(row.accuracy, row.totalAttempts)),
          learningMetric('last', t('analytics.topic.lastPracticed'), formatTime(row.lastPracticedAt) || '—')))
    }

    function learningMisconceptionRow(entry, index, decks, t, onOpenQuestion) {
      const fallbackLabel = learningTextOr(entry.id, t('analytics.untaggedTopic'))
      const label = learningTextOr(entry.label, fallbackLabel)
      const openable = learningOpenableRef(entry.questionRefs, decks)
      const tags = [
        learningTextOr(entry.category, '')
          ? h('div', { key: 'category' }, h(MathText, { text: String(entry.category), t, inline: true }))
          : null,
        learningTextOr(entry.knowledgeId, '')
          ? h('div', { key: 'knowledge' }, h(MathText, { text: String(entry.knowledgeId), t, inline: true }))
          : null,
      ].filter(Boolean)
      const key = typeof entry.id === 'string' && entry.id !== '' ? `misconception:${entry.id}` : `misconception:${index}`
      return h('div', { key, className: 'dshq-learning-misconception' },
        h('div', { className: 'dshq-learning-misconception-body' },
          h('div', { className: 'dshq-learning-misconception-label' }, h(MathText, { text: label, t, inline: true })),
          tags.length > 0 ? h('div', { className: 'dshq-learning-misconception-tags' }, tags) : null,
          h('div', { className: 'dshq-learning-misconception-meta' },
            h('span', null, t('analytics.misconceptions.occurrences', { n: entry.occurrences })),
            h('span', null, t('analytics.misconceptions.questions', { n: entry.distinctQuestions })),
            h('span', null, t('analytics.misconceptions.decks', { n: entry.distinctDecks })),
            h('span', null, t('analytics.misconceptions.last', {
              time: formatTime(entry.lastOccurredAt) || '—',
            })))),
        openable !== null && typeof onOpenQuestion === 'function'
          ? h('button', {
            type: 'button',
            className: 'dshq-button',
            onClick: () => onOpenQuestion(openable.deckId, openable.questionId),
          }, t('analytics.misconceptions.open'))
          : null)
    }

    function learningHistoryRow(attempt, index, decks, t) {
      const good = attempt.isCorrect === true
      const deckTitle = learningDeckTitle(attempt, decks)
      const topic = learningTextOr(attempt.topic, t('analytics.untaggedTopic'))
      const selectedLetters = lettersFor(attempt.selected) || '—'
      const correctLetters = lettersFor(attempt.correctAnswers) || '—'
      const attemptNumber = Number.isInteger(attempt.attemptNumber) && attempt.attemptNumber > 0
        ? attempt.attemptNumber
        : null
      const key = typeof attempt.id === 'string' && attempt.id !== '' ? attempt.id : `history-row:${index}`
      return h('div', { key, className: 'dshq-learning-history-row' },
        h('div', { className: 'dshq-learning-history-top' },
          h('span', { className: 'dshq-learning-history-time' }, formatTime(attempt.submittedAt) || '—'),
          deckTitle
            ? h('div', { className: 'dshq-learning-history-deck' },
              h(MathText, { text: deckTitle, t, inline: true }))
            : null,
          h('div', { className: 'dshq-learning-history-topic' },
            h(MathText, { text: topic, t, inline: true })),
          h('span', { className: `dshq-learning-verdict${good ? ' is-good' : ' is-bad'}` },
            good ? h(CheckIcon, { size: 12 }) : h(CrossIcon, { size: 12 }),
            h('span', null, good ? t('analytics.correct') : t('analytics.wrong')))),
        h('div', { className: 'dshq-learning-history-answers' },
          h('span', null, `${t('analytics.history.selected')}: ${selectedLetters}`),
          h('span', null, `${t('analytics.history.answer')}: ${correctLetters}`)),
        h('div', { className: 'dshq-learning-history-meta' },
          h('span', { className: 'dshq-tag' },
            `${t('analytics.history.confidence')} ${learningConfidenceLabel(attempt, t)}`),
          h('span', { className: 'dshq-tag' },
            `${t('analytics.history.mode')} ${learningModeLabel(attempt, t)}`),
          attemptNumber !== null
            ? h('span', null, t('analytics.history.attempt', { n: attemptNumber }))
            : null))
    }

    /**
     * The learning dashboard.  Attempts are already normalized; this component
     * is pure presentation plus local view state (period, sort, pagination,
     * copy/clear status).  It never touches storage itself.
     */
    function LearningDashboard({ attempts, decks, t, historyError, historyNotice, canClear, onBack, onOpenQuestion, onClearHistory }) {
      const now = Date.now()
      const safeAttempts = Array.isArray(attempts) ? attempts : []
      const safeDecks = Array.isArray(decks) ? decks : []
      const [period, setPeriod] = useState('all')
      const [topicSort, setTopicSort] = useState('weakness')
      const [topicLimit, setTopicLimit] = useState(20)
      const [historyLimit, setHistoryLimit] = useState(30)
      const [copyStatus, setCopyStatus] = useState(null)
      const [summaryMarkdown, setSummaryMarkdown] = useState('')
      const [clearStatus, setClearStatus] = useState(null)

      useEffect(() => {
        setTopicLimit(20)
      }, [period, topicSort])

      useEffect(() => {
        setHistoryLimit(30)
      }, [period])

      // The selector owns period filtering, global first-attempt identity,
      // topic sorting, misconception evidence and newest-first history rows.
      const view = buildQuizDashboardView(safeAttempts, {
        now,
        period,
        topicSort,
        decks: safeDecks,
      })
      const summary = view.summary
      const topics = Array.isArray(view.topics) ? view.topics : []
      const misconceptions = Array.isArray(view.misconceptions) ? view.misconceptions : []
      const historyRows = Array.isArray(view.historyRows) ? view.historyRows : []
      const attemptCount = Array.isArray(view.attempts) ? view.attempts.length : safeAttempts.length
      const periodLabel = t(`analytics.period.${period}`)
      const periodNote = t('analytics.periodNote', { period: periodLabel })
      const isEmpty = view.isEmpty === true
      // A corrupt/partial store can have zero valid attempts yet still hold
      // data (or a backup) that the user must be able to clear.  The page
      // passes `canClear`; the default keeps the component usable alone.
      const hasStoredData = typeof canClear === 'boolean' ? canClear : !isEmpty

      function settleClear(result) {
        if (result !== null && typeof result === 'object' && result.cancelled === true) return
        if (result !== null && typeof result === 'object' && result.ok === true) {
          setClearStatus({ ok: true })
          return
        }
        const message = result !== null && typeof result === 'object'
          ? learningTextOr(result.message, learningTextOr(result.error, ''))
          : ''
        setClearStatus({ ok: false, message })
      }

      function handleCopy() {
        if (isEmpty) return
        const markdown = buildLearningSummary(safeAttempts, {
          now,
          language: learningLanguage(t),
          decks: safeDecks,
          period,
          periodLabel,
        })
        const text = typeof markdown === 'string' ? markdown : ''
        setSummaryMarkdown(text)
        learningWriteClipboard(text, (ok) => setCopyStatus(ok ? 'ok' : 'error'))
      }

      function handleClear() {
        if (!hasStoredData || typeof onClearHistory !== 'function') return
        let result
        try {
          result = onClearHistory()
        } catch (error) {
          setClearStatus({ ok: false, message: learningErrorMessage(error) })
          return
        }
        if (result !== null && typeof result === 'object' && typeof result.then === 'function') {
          result.then(settleClear, (error) => setClearStatus({
            ok: false,
            message: learningErrorMessage(error),
          }))
          return
        }
        settleClear(result)
      }

      const topbar = h('div', { className: 'dshq-notebook-head' },
        h('div', null,
          h('div', { className: 'dshq-kicker' }, t('analytics.kicker')),
          h('h2', { className: 'dshq-notebook-title' }, t('analytics.title')),
          h('p', { className: 'dshq-notebook-sub' }, t('analytics.sub'))),
        typeof onBack === 'function'
          ? h('button', { type: 'button', className: 'dshq-button', onClick: onBack },
            h(ChevronIcon, { direction: 'left' }), t('analytics.back'))
          : null)

      const warningText = historyError !== null && historyError !== undefined && historyError !== ''
        ? (typeof historyError === 'string' ? historyError : String(historyError))
        : ''
      const noticeText = historyNotice !== null && historyNotice !== undefined && historyNotice !== ''
        ? (typeof historyNotice === 'string' ? historyNotice : String(historyNotice))
        : ''
      const warnings = [
        warningText !== ''
          ? h('p', { key: 'history-error', className: 'dshq-learning-warning', role: 'alert' }, warningText)
          : null,
        noticeText !== ''
          ? h('p', { key: 'history-notice', className: 'dshq-learning-notice', role: 'status' }, noticeText)
          : null,
      ].filter(Boolean)

      const periodButtons = h('div', { className: 'dshq-filters dshq-learning-periods' },
        ['7d', '30d', 'all'].map((key) => h('button', {
          key,
          type: 'button',
          className: `dshq-filter${period === key ? ' is-active' : ''}`,
          'aria-pressed': period === key,
          onClick: () => setPeriod(key),
        }, t(`analytics.period.${key}`))))

      const emptyState = h('div', { className: 'dshq-empty' },
        h(StatsIcon, { size: 26 }),
        h('h2', null, t('analytics.empty')),
        h('p', null, t('analytics.emptyHint')),
        typeof onBack === 'function'
          ? h('button', { type: 'button', className: 'dshq-button', onClick: onBack },
            h(ChevronIcon, { direction: 'left' }), t('analytics.back'))
          : null)

      const overview = h('section', { className: 'dshq-learning-section', 'aria-label': t('analytics.overview') },
        h('div', { className: 'dshq-learning-section-head' },
          h('h3', { className: 'dshq-learning-section-title' }, t('analytics.overview')),
          h('span', { className: 'dshq-learning-period' }, periodNote)),
        h('div', { className: 'dshq-learning-stats' },
          learningStat('attempts', summary.totalAttempts, t('analytics.attempts')),
          learningStat('unique', summary.uniqueQuestions, t('analytics.uniqueQuestions')),
          learningStat('overall', learningRatioText(summary.overallAccuracy, summary.totalAttempts),
            t('analytics.overallAccuracy'), learningSampleLabel(summary.totalAttempts, t)),
          learningStat('first', learningRatioText(summary.firstAttemptAccuracy, summary.firstAttemptCount),
            t('analytics.firstAccuracy'), learningSampleLabel(summary.firstAttemptCount, t)),
          learningStat('retry', learningRatioText(summary.retryAccuracy, summary.retryAttempts),
            t('analytics.retryAccuracy'), learningSampleLabel(summary.retryAttempts, t)),
          learningStat('review', learningRatioText(summary.reviewAccuracy, summary.reviewAttempts),
            t('analytics.reviewAccuracy'), learningSampleLabel(summary.reviewAttempts, t)),
          learningStat('hce', summary.highConfidenceErrors, t('analytics.highConfidenceErrors')),
          learningStat('hce-rate', learningRatioText(summary.highConfidenceErrorRate, summary.highConfidenceAttempts),
            t('analytics.highConfidenceRate'), learningSampleLabel(summary.highConfidenceAttempts, t))),
        h('p', { className: 'dshq-learning-section-note' }, t('analytics.firstHint')))

      const topicSection = h('section', { className: 'dshq-learning-section', 'aria-label': t('analytics.topics') },
        h('div', { className: 'dshq-learning-section-head' },
          h('h3', { className: 'dshq-learning-section-title' }, t('analytics.topics')),
          h('div', { className: 'dshq-filters' },
            h('button', {
              type: 'button',
              className: `dshq-filter${topicSort === 'weakness' ? ' is-active' : ''}`,
              'aria-pressed': topicSort === 'weakness',
              onClick: () => setTopicSort('weakness'),
            }, t('analytics.sort.weakness')),
            h('button', {
              type: 'button',
              className: `dshq-filter${topicSort === 'recent' ? ' is-active' : ''}`,
              'aria-pressed': topicSort === 'recent',
              onClick: () => setTopicSort('recent'),
            }, t('analytics.sort.recent')))),
        topics.length === 0
          ? h('p', { className: 'dshq-learning-empty-note' }, t('analytics.topics.empty'))
          : h('div', { className: 'dshq-learning-list' },
            topics.slice(0, topicLimit).map((row) => learningTopicRow(row, t))),
        topics.length > topicLimit
          ? h('div', { className: 'dshq-learning-more' },
            h('button', {
              type: 'button',
              className: 'dshq-button',
              onClick: () => setTopicLimit((previous) => previous + 20),
            }, t('analytics.loadMore')))
          : null)

      const misconceptionSection = h('section', {
        className: 'dshq-learning-section', 'aria-label': t('analytics.misconceptions'),
      },
      h('div', { className: 'dshq-learning-section-head' },
        h('h3', { className: 'dshq-learning-section-title' }, t('analytics.misconceptions'))),
      misconceptions.length === 0
        ? h('div', { className: 'dshq-learning-empty-note' },
          h('div', null, t('analytics.misconceptions.empty')),
          h('div', { className: 'dshq-hint' }, t('analytics.misconceptions.emptyHint')))
        : h('div', { className: 'dshq-learning-list' },
          misconceptions.map((entry, index) => learningMisconceptionRow(entry, index, safeDecks, t, onOpenQuestion))))

      const historySection = h('section', { className: 'dshq-learning-section', 'aria-label': t('analytics.history') },
        h('div', { className: 'dshq-learning-section-head' },
          h('h3', { className: 'dshq-learning-section-title' }, t('analytics.history'))),
        historyRows.length === 0
          ? h('div', { className: 'dshq-learning-empty-note' },
            h('div', null, t('analytics.history.empty')),
            h('div', { className: 'dshq-hint' }, t('analytics.history.emptyHint')))
          : h('div', { className: 'dshq-learning-list' },
            historyRows.slice(0, historyLimit).map((attempt, index) => learningHistoryRow(attempt, index, safeDecks, t))),
        historyRows.length > 30
          ? h('div', { className: 'dshq-learning-more' },
            h('span', null, t('analytics.history.showing', {
              shown: Math.min(historyLimit, historyRows.length),
              total: historyRows.length,
            })),
            historyRows.length > historyLimit
              ? h('button', {
                type: 'button',
                className: 'dshq-button',
                onClick: () => setHistoryLimit((previous) => previous + 30),
              }, t('analytics.loadMore'))
              : null)
          : null)

      const actions = h('div', { className: 'dshq-learning-section' },
        h('div', { className: 'dshq-learning-actions' },
          h('button', {
            type: 'button',
            className: 'dshq-button is-primary',
            disabled: isEmpty,
            onClick: handleCopy,
          }, t('analytics.copy')),
          h('button', {
            type: 'button',
            className: 'dshq-button',
            disabled: !hasStoredData,
            onClick: handleClear,
          }, t('analytics.clearHistory', { n: attemptCount }))),
        copyStatus === 'ok'
          ? h('p', { className: 'dshq-learning-status is-ok', role: 'status' }, t('analytics.copyDone'))
          : null,
        copyStatus === 'error'
          ? h('p', { className: 'dshq-learning-status is-error', role: 'alert' }, t('analytics.copyFailed'))
          : null,
        copyStatus === 'error'
          ? h('pre', { className: 'dshq-summary-preview', tabIndex: 0, readOnly: true }, summaryMarkdown)
          : null,
        clearStatus !== null && clearStatus.ok === true
          ? h('p', { className: 'dshq-learning-status is-ok', role: 'status' }, t('analytics.cleared'))
          : null,
        clearStatus !== null && clearStatus.ok !== true
          ? h('p', { className: 'dshq-learning-status is-error', role: 'alert' },
            clearStatus.message
              ? t('analytics.historyClearFailed', { message: clearStatus.message })
              : t('analytics.clearFailed'))
          : null)

      const footnotes = h('div', { className: 'dshq-learning-footnotes' },
        h('p', { className: 'dshq-learning-footnote' }, t('analytics.historyLimit')))

      return h('div', { className: 'dshq-notebook dshq-learning' },
        topbar,
        warnings,
        periodButtons,
        isEmpty
          ? emptyState
          : h(React.Fragment, null, overview, topicSection, misconceptionSection, historySection),
        actions,
        footnotes)
    }

    /**
     * The aside shown while the learning dashboard is open.  It mirrors the
     * notebook aside's card layout and deliberately has no copy/clear actions.
     */
    function LearningAside({ attempts, t }) {
      const safeAttempts = Array.isArray(attempts) ? attempts : []
      const view = buildQuizOverview(safeAttempts)
      const summary = view.summary
      return h('div', { className: 'dshq-aside-body' },
        h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-section-title' }, t('analytics.asideTitle')),
          h('p', { className: 'dshq-hint', style: { margin: '0 0 8px' } }, t('analytics.asideAllTime')),
          h('div', { className: 'dshq-mistake-stats' },
            statBox('attempts', summary.totalAttempts, t('analytics.attempts')),
            statBox('first', learningRatioText(summary.firstAttemptAccuracy, summary.firstAttemptCount),
              t('analytics.firstAccuracyAll')),
            statBox('hce', summary.highConfidenceErrors, t('analytics.highConfidenceErrors'))),
          h('p', { className: 'dshq-hint', style: { margin: '8px 0 0' } }, t('analytics.asideExplain')),
          h('p', { className: 'dshq-hint', style: { margin: '6px 0 0' } }, t('analytics.privacyNote'))))
    }

/**
 * @module page
 * The full-page practice surface: deck rail, question card, answer aside, the
 * review queue, keyboard handling, and all persisted progress.  This is the
 * only stateful component in the plugin.
 *
 * Provides: QuizPage.
 * Requires: h + React hooks (factory prologue); every other module.
 */

    function QuizPage(props) {
      const { t, onBack } = props
      const [initial] = useState(readStored)
      const [snapshot, setSnapshot] = useState({ status: 'loading', decks: [], errors: [] })
      const [deckId, setDeckId] = useState(() => (typeof initial?.deckId === 'string' ? initial.deckId : null))
      const [qi, setQi] = useState(() => (Number.isInteger(initial?.qi) && initial.qi >= 0 ? initial.qi : 0))
      const [answers, setAnswers] = useState(() => (initial?.answers && typeof initial.answers === 'object' ? initial.answers : {}))
      const [draft, setDraft] = useState({ key: null, picks: [] })
      const [mistakes, setMistakes] = useState(() => normalizeMistakes(initial?.mistakes))
      const [tab, setTab] = useState(() => (initial?.tab === 'notes' ? 'notes' : 'quiz'))
      const [view, setView] = useState(() => (initial?.view === 'mistakes'
        ? 'mistakes'
        : initial?.view === 'analytics' ? 'analytics' : 'practice'))
      const [confidence, setConfidence] = useState(null)
      const [historyRead] = useState(() => readHistory())
      const [history, setHistory] = useState(() => (Array.isArray(historyRead?.attempts) ? historyRead.attempts : []))
      const [historyError, setHistoryError] = useState(() => {
        if (historyRead?.status === 'unavailable') return t('analytics.historyUnavailable')
        if (historyRead?.status === 'corrupt') return t('analytics.historyCorrupt')
        if (historyRead?.status === 'unsupported') return t('analytics.historyNewer')
        return null
      })
      const [historyNotice, setHistoryNotice] = useState(() => {
        const dropped = (historyRead?.dropped ?? 0) + (historyRead?.duplicates ?? 0)
        return dropped > 0 ? t('analytics.historyPartial', { n: dropped }) : null
      })
      const [collapsedFolders, setCollapsedFolders] = useState(() => {
        try {
          return normalizeCollapsedFolders(JSON.parse(window.localStorage.getItem(FOLDER_STORAGE_KEY) ?? '[]'))
        } catch {
          return []
        }
      })
      const [filter, setFilter] = useState('open')
      const [queue, setQueue] = useState(null)
      const [refreshing, setRefreshing] = useState(false)
      const [removing, setRemoving] = useState(null)
      const [actionError, setActionError] = useState(null)
      const [refreshReport, setRefreshReport] = useState(null)
      const [lastRefreshAt, setLastRefreshAt] = useState(null)
      const mainRef = useRef(null)
      const asideRef = useRef(null)
      // Last loaded deck list, so a refresh can report what actually changed
      // without reading state inside an updater.
      const decksRef = useRef([])
      // Submission and history bookkeeping.  The refs guard against a double
      // click/Enter in the same render and let the submit handler work from the
      // latest stored history without waiting for a re-render.
      const historyRef = useRef(history)
      historyRef.current = history
      const submittedRef = useRef(null)
      if (!submittedRef.current) submittedRef.current = new Set()
      const retryKeysRef = useRef(null)
      if (!retryKeysRef.current) retryKeysRef.current = new Set()
      const explanationSeenRef = useRef(null)
      if (!explanationSeenRef.current) explanationSeenRef.current = new Set()
      const questionStartedAtRef = useRef(null)
      if (questionStartedAtRef.current === null) questionStartedAtRef.current = Date.now()

      const load = useCallback(async (signal, options = {}) => {
        const announce = options.announce === true
        setRefreshing(true)
        try {
          const data = await fetchDecks(signal)
          const ordered = [...data.decks].sort((left, right) => String(left.id).localeCompare(String(right.id)))
          const report = refreshSummary(decksRef.current, ordered)
          decksRef.current = ordered
          setSnapshot({ status: 'ready', decks: ordered, errors: Array.isArray(data.errors) ? data.errors : [] })
          setLastRefreshAt(report.at)
          if (announce) setRefreshReport(report)
          if (Array.isArray(data.errors) && data.errors.length === 0) setActionError(null)
        } catch (error) {
          if (error && error.name === 'AbortError') return
          const message = error instanceof Error ? error.message : String(error)
          setSnapshot((previous) => (previous.decks.length > 0
            ? { ...previous, errors: [message] }
            : { status: 'error', decks: [], errors: [message], message }))
          if (announce) setActionError(`${t('refresh.failed')}: ${message}`)
        } finally {
          setRefreshing(false)
        }
      }, [t])

      useEffect(() => {
        const controller = new AbortController()
        load(controller.signal)
        return () => controller.abort()
      }, [load])

      useEffect(() => {
        decksRef.current = snapshot.decks
      }, [snapshot.decks])

      // The success line is transient; the "last refreshed" time stays visible.
      useEffect(() => {
        if (refreshReport === null) return undefined
        const timer = setTimeout(() => setRefreshReport(null), 6000)
        return () => clearTimeout(timer)
      }, [refreshReport])

      const decks = snapshot.decks
      const currentDeck = useMemo(() => {
        if (decks.length === 0) return null
        return decks.find((deck) => deck.id === deckId) ?? decks[0]
      }, [decks, deckId])

      useEffect(() => {
        if (!currentDeck) return
        if (currentDeck.id !== deckId) setDeckId(currentDeck.id)
        if (qi >= currentDeck.questions.length) setQi(0)
      }, [currentDeck, deckId, qi])

      useEffect(() => {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            v: 2, deckId, qi, answers, mistakes, tab, view,
          }))
        } catch {
          /* storage may be unavailable */
        }
      }, [deckId, qi, answers, mistakes, tab, view])

      useEffect(() => {
        try {
          window.localStorage.setItem(FOLDER_STORAGE_KEY, JSON.stringify(collapsedFolders))
        } catch {
          /* storage may be unavailable */
        }
      }, [collapsedFolders])

      // Drop collapse entries for folders that disappeared.  Guard the loading
      // state: the initial empty deck list must not erase saved preferences.
      useEffect(() => {
        if (snapshot.status !== 'ready' || decks.length === 0) return
        const keys = new Set(groupDecks(decks).map((group) => group.key))
        setCollapsedFolders((previous) => {
          const next = previous.filter((key) => keys.has(key))
          return next.length === previous.length ? previous : next
        })
      }, [decks, snapshot.status])

      const folderGroups = useMemo(() => groupDecks(decks).map((group) => {
        let done = 0
        let total = 0
        for (const deck of group.decks) {
          const state = answers[deck.id] ?? {}
          for (const item of deck.questions) {
            total += 1
            if (state[item.id] !== undefined) done += 1
          }
        }
        return { ...group, done, total }
      }), [decks, answers])

      const rows = useMemo(() => mistakeRows(decks, mistakes), [decks, mistakes])
      const counts = useMemo(() => {
        let open = 0
        let mastered = 0
        let openResolved = 0
        for (const row of rows) {
          if (row.rec.masteredAt === null) {
            open += 1
            if (row.question) openResolved += 1
          } else {
            mastered += 1
          }
        }
        return { open, mastered, openResolved, total: rows.length }
      }, [rows])

      const queueItems = queue ? queue.items : []
      const queueItem = queue && queueItems.length > 0
        ? queueItems[Math.min(queue.index, queueItems.length - 1)]
        : null
      const queueResolved = queueItem ? resolveQueueItem(decks, queueItem) : null
      const practiceDeck = queue ? (queueResolved ? queueResolved.deck : null) : currentDeck
      const question = queue
        ? (queueResolved ? queueResolved.question : null)
        : (currentDeck && currentDeck.questions.length > 0
          ? currentDeck.questions[Math.min(qi, currentDeck.questions.length - 1)]
          : null)
      const displayIndex = queue ? queue.index : qi
      const displayTotal = queue ? queueItems.length : (currentDeck ? currentDeck.questions.length : 0)
      const deckAnswers = currentDeck ? (answers[currentDeck.id] ?? {}) : {}
      const activeAnswers = practiceDeck ? (answers[practiceDeck.id] ?? {}) : {}
      const picked = question && activeAnswers[question.id] !== undefined ? activeAnswers[question.id] : null
      const multi = question ? isMultiAnswer(question) : false
      const questionKey = question && practiceDeck ? `${practiceDeck.id}::${question.id}` : null
      const draftPicks = multi && picked === null && draft.key === questionKey ? draft.picks : []

      const deckStats = currentDeck
        ? currentDeck.questions.reduce((stats, item) => {
          const value = deckAnswers[item.id]
          if (value !== undefined) {
            stats.answered += 1
            if (isCorrectAnswer(item, value)) stats.correct += 1
          }
          return stats
        }, { answered: 0, correct: 0 })
        : { answered: 0, correct: 0 }

      const queueStats = queue
        ? queue.items.reduce((stats, item) => {
          const resolved = resolveQueueItem(decks, item)
          if (!resolved) return stats
          const value = answers[resolved.deck.id]?.[item.qid]
          if (value === undefined) return stats
          stats.answered += 1
          if (isCorrectAnswer(resolved.question, value)) stats.correct += 1
          return stats
        }, { answered: 0, correct: 0 })
        : null

      const analyticsSummary = useMemo(() => buildQuizOverview(history).summary, [history])
      const headerMode = view === 'analytics'
        ? 'analytics'
        : view === 'mistakes' ? 'notebook' : queue ? 'review' : 'practice'
      const activeAnswered = headerMode === 'review'
        ? queueStats.answered
        : headerMode === 'notebook'
          ? counts.open + counts.mastered
          : headerMode === 'analytics'
            ? analyticsSummary.totalAttempts
            : deckStats.answered
      const activeCorrect = headerMode === 'review'
        ? queueStats.correct
        : headerMode === 'notebook'
          ? counts.mastered
          : headerMode === 'analytics'
            ? analyticsSummary.correctAttempts
            : deckStats.correct
      const activeWrong = activeAnswered - activeCorrect
      const activeAccuracy = activeAnswered > 0 ? Math.round((activeCorrect / activeAnswered) * 100) : 0
      const answeredCount = headerMode === 'review'
        ? queueStats.answered
        : headerMode === 'notebook'
          ? counts.open + counts.mastered
          : headerMode === 'analytics'
            ? analyticsSummary.totalAttempts
            : deckStats.answered
      const correctCount = headerMode === 'review'
        ? queueStats.correct
        : headerMode === 'notebook'
          ? counts.mastered
          : headerMode === 'analytics'
            ? analyticsSummary.correctAttempts
            : deckStats.correct
      const accuracy = activeAnswered > 0 ? activeAccuracy : 0
      const allDone = displayTotal > 0 && answeredCount >= displayTotal
        && headerMode !== 'notebook' && headerMode !== 'analytics'

      function recordAnswer(deck, item, value) {
        if (!deck || !item || !questionKey) return
        // One submission intent = one attempt.  The ref catches double clicks
        // and repeat Enter presses before React re-renders the disabled state.
        if (submittedRef.current.has(questionKey)) return
        submittedRef.current.add(questionKey)
        const stored = Array.isArray(value)
          ? [...value].sort((left, right) => left - right)
          : value
        const submittedAt = Date.now()
        const mode = queue
          ? 'review'
          : retryKeysRef.current.has(questionKey)
            ? 'retry'
            : (typeof item.variantFamilyId === 'string' && item.variantFamilyId.trim() !== ''
              ? 'transfer'
              : 'practice')
        const attempt = buildLearningAttempt({
          id: createAttemptId(submittedAt),
          deck,
          question: item,
          selected: stored,
          confidence,
          submittedAt,
          startedAt: questionStartedAtRef.current,
          mode,
          explanationViewedBefore: explanationSeenRef.current.has(questionKey),
          attemptNumber: 1 + countQuestionAttempts(historyRef.current, deck.id, item.id, questionVersion(item)),
        })
        const appended = attempt
          ? appendAttempt(attempt, { details: true })
          : { ok: false, code: 'invalid-attempt', error: 'invalid-attempt' }
        if (appended.ok) {
          historyRef.current = appended.attempts
          setHistory(appended.attempts)
          retryKeysRef.current.delete(questionKey)
          const notices = []
          if (appended.migrated) notices.push(t('analytics.historyMigrated'))
          if (appended.recovered || (!appended.migrated && appended.backup)) {
            notices.push(t('analytics.historyBackedUp'))
          }
          const prunedBy = appended.prunedBy
          if (prunedBy) {
            if (prunedBy.count > 0) notices.push(t('analytics.historyPruned', { n: prunedBy.count }))
            if (prunedBy.bytes > 0) notices.push(t('analytics.historyPrunedBytes', { n: prunedBy.bytes }))
          } else if (appended.pruned > 0 && !appended.quotaRetry) {
            notices.push(t('analytics.historyPruned', { n: appended.pruned }))
          }
          if (appended.quotaRetry) {
            // The quota message describes how many attempts survived, not how
            // many were dropped (the old code passed the dropped count).
            notices.push(t('analytics.historyQuota', { n: appended.attempts.length }))
          }
          // Always replace the old notice: a clean append must not keep a
          // stale prune/corruption warning from an earlier submission.
          setHistoryNotice(notices.length > 0 ? notices.join(' ') : null)
          setHistoryError(null)
        } else {
          // The answer and mistake book still work; just tell the truth about
          // the history write instead of pretending it was persisted.
          if (appended.code === 'unavailable') setHistoryError(t('analytics.historyUnavailable'))
          else if (appended.code === 'unsupported-version') setHistoryError(t('analytics.historyNewer'))
          else {
            setHistoryError(t('analytics.historySaveFailed', {
              message: appended.error || appended.code || 'unknown',
            }))
          }
        }
        setAnswers((previous) => {
          const deckState = { ...(previous[deck.id] ?? {}) }
          deckState[item.id] = stored
          return { ...previous, [deck.id]: deckState }
        })
        setMistakes((previous) => {
          const key = mistakeKey(deck.id, item.id)
          const current = previous[key]
          if (!isCorrectAnswer(item, stored)) {
            return {
              ...previous,
              [key]: {
                wrong: (current?.wrong ?? 0) + 1,
                lastAt: submittedAt,
                masteredAt: null,
                lastPick: stored,
              },
            }
          }
          if (current && current.masteredAt === null) {
            return { ...previous, [key]: { ...current, masteredAt: submittedAt } }
          }
          return previous
        })
      }

      function pick(index) {
        if (!question || !practiceDeck || picked !== null) return
        if (multi) {
          setDraft((previous) => {
            const base = previous.key === questionKey ? previous.picks : []
            return { key: questionKey, picks: togglePickIndex(base, index) }
          })
          return
        }
        recordAnswer(practiceDeck, question, index)
      }

      function submitPicks() {
        if (!multi || picked !== null || draftPicks.length < 2) return
        if (!practiceDeck || !question) return
        recordAnswer(practiceDeck, question, draftPicks)
      }

      function retryQuestion() {
        if (!practiceDeck || !question) return
        if (questionKey) {
          submittedRef.current.delete(questionKey)
          retryKeysRef.current.add(questionKey)
        }
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setAnswers((previous) => {
          const deckState = { ...(previous[practiceDeck.id] ?? {}) }
          delete deckState[question.id]
          return { ...previous, [practiceDeck.id]: deckState }
        })
        setTab('quiz')
      }

      function selectDeck(id) {
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setDeckId(id)
        setQi(0)
        setQueue(null)
        setView('practice')
        setTab('quiz')
      }

      function navigateTo(next) {
        if (queue) {
          setQueue((previous) => (previous
            ? { ...previous, index: Math.max(0, Math.min(previous.items.length - 1, next)) }
            : previous))
          return
        }
        if (!currentDeck) return
        setQi(Math.max(0, Math.min(currentDeck.questions.length - 1, next)))
      }

      function resetDeck() {
        if (!currentDeck) return
        for (const item of currentDeck.questions) {
          const key = mistakeKey(currentDeck.id, item.id)
          submittedRef.current.delete(key)
          retryKeysRef.current.delete(key)
        }
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setAnswers((previous) => ({ ...previous, [currentDeck.id]: {} }))
        setQi(0)
        setTab('quiz')
      }

      function startReview() {
        const target = rows.filter((row) => row.question && row.rec.masteredAt === null)
        if (target.length === 0) return
        for (const row of target) {
          const key = mistakeKey(row.deckId, row.qid)
          submittedRef.current.delete(key)
          retryKeysRef.current.delete(key)
        }
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setAnswers((previous) => {
          const next = { ...previous }
          for (const row of target) {
            const deckState = { ...(next[row.deckId] ?? {}) }
            delete deckState[row.qid]
            next[row.deckId] = deckState
          }
          return next
        })
        setQueue({ items: target.map((row) => ({ deckId: row.deckId, qid: row.qid })), index: 0 })
        setView('practice')
        setTab('quiz')
      }

      function exitReview() {
        setDraft({ key: null, picks: [] })
        setQueue(null)
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setView('mistakes')
      }

      function openRow(row, redo) {
        if (!row.deck || !row.question) return
        const key = mistakeKey(row.deckId, row.qid)
        if (redo) {
          submittedRef.current.delete(key)
          retryKeysRef.current.add(key)
        } else {
          retryKeysRef.current.delete(key)
        }
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        if (redo) {
          setAnswers((previous) => {
            const deckState = { ...(previous[row.deckId] ?? {}) }
            delete deckState[row.qid]
            return { ...previous, [row.deckId]: deckState }
          })
        }
        const index = row.deck.questions.findIndex((item) => item.id === row.qid)
        setDeckId(row.deckId)
        setQi(index >= 0 ? index : 0)
        setQueue(null)
        setView('practice')
        setTab('quiz')
      }

      function toggleMastered(row) {
        setMistakes((previous) => {
          const current = previous[row.key]
          if (!current) return previous
          return {
            ...previous,
            [row.key]: { ...current, masteredAt: current.masteredAt === null ? Date.now() : null },
          }
        })
      }

      function removeMistake(row) {
        setMistakes((previous) => {
          if (previous[row.key] === undefined) return previous
          const next = { ...previous }
          delete next[row.key]
          return next
        })
      }

      function clearMastered() {
        if (counts.mastered === 0) return
        try {
          if (typeof window.confirm !== 'function') return
          if (!window.confirm(t('mistakes.clearConfirm', { n: counts.mastered }))) return
        } catch {
          return
        }
        setMistakes((previous) => {
          const next = {}
          for (const [key, record] of Object.entries(previous)) {
            if (record.masteredAt === null) next[key] = record
          }
          return next
        })
      }

      function skipQueue() {
        if (!queue) return
        navigateTo(Math.min(queue.index + 1, queue.items.length - 1))
      }

      function clearHistory() {
        const current = readHistory()
        if (current.status === 'unavailable') {
          setHistoryError(t('analytics.historyUnavailable'))
          return { ok: false, message: t('analytics.historyUnavailable') }
        }
        if (current.status === 'unsupported') {
          setHistoryError(t('analytics.historyNewer'))
          return { ok: false, message: t('analytics.historyNewer') }
        }
        try {
          if (typeof window.confirm !== 'function') return { ok: false, cancelled: true }
          if (!window.confirm(t('analytics.clearConfirm'))) return { ok: false, cancelled: true }
        } catch {
          return { ok: false, cancelled: true }
        }
        const cleared = clearLearningHistory()
        if (!cleared.ok) {
          if (cleared.code === 'unavailable') {
            setHistoryError(t('analytics.historyUnavailable'))
            return { ok: false, message: t('analytics.historyUnavailable') }
          }
          if (cleared.code === 'unsupported-version') {
            setHistoryError(t('analytics.historyNewer'))
            return { ok: false, message: t('analytics.historyNewer') }
          }
          setHistoryError(t('analytics.historyClearFailed', {
            message: cleared.error || cleared.code || 'unknown',
          }))
          return { ok: false }
        }
        historyRef.current = []
        setHistory([])
        setHistoryError(null)
        setHistoryNotice(null)
        return { ok: true }
      }

      function openQuestion(deckId, questionId) {
        const deck = decks.find((candidate) => candidate.id === deckId)
        if (!deck) return
        const index = deck.questions.findIndex((item) => item.id === questionId)
        if (index < 0) return
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setDeckId(deckId)
        setQi(index)
        setQueue(null)
        setView('practice')
        setTab('quiz')
      }

      const refresh = () => { load(undefined, { announce: true }) }

      async function removeDeck(deck) {
        if (!deck || removing !== null) return
        let confirmed = false
        try {
          if (typeof window.confirm === 'function') confirmed = window.confirm(t('deck.removeConfirm', { title: deck.title }))
        } catch {
          confirmed = false
        }
        if (!confirmed) return
        setRemoving(deck.id)
        try {
          const response = await fetch(DELETE_ENDPOINT, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ id: deck.id }),
            credentials: 'same-origin',
          })
          const data = await response.json().catch(() => ({}))
          if (!response.ok || data?.ok !== true) {
            // 405 (or a body-less 404) means an older Host without the route;
            // any other 404 carries the Host's own "deck not found" message.
            if (response.status === 405 || (response.status === 404 && !data?.message)) {
              throw new Error(t('deck.restartRequired'))
            }
            throw new Error(data?.message || data?.error || `HTTP ${response.status}`)
          }
          // The deck's answers, mistakes and learning history belong to that
          // deck.  Backend success above is the gate: a failed or ambiguous
          // delete request must never remove local history.
          for (const key of [...submittedRef.current]) {
            if (key.startsWith(`${deck.id}::`)) submittedRef.current.delete(key)
          }
          for (const key of [...retryKeysRef.current]) {
            if (key.startsWith(`${deck.id}::`)) retryKeysRef.current.delete(key)
          }
          for (const key of [...explanationSeenRef.current]) {
            if (key.startsWith(`${deck.id}::`)) explanationSeenRef.current.delete(key)
          }
          const purged = purgeDeckHistory(deck.id)
          if (purged.ok) {
            historyRef.current = purged.attempts
            setHistory(purged.attempts)
            const notices = []
            if (purged.migrated) notices.push(t('analytics.historyMigrated'))
            if (purged.recovered || (!purged.migrated && purged.backup)) {
              notices.push(t('analytics.historyBackedUp'))
            }
            if (purged.removed > 0) notices.push(t('analytics.historyDeckRemoved', { n: purged.removed }))
            setHistoryNotice(notices.length > 0 ? notices.join(' ') : null)
            setHistoryError(null)
          } else if (purged.code === 'unavailable') {
            setHistoryError(t('analytics.historyUnavailable'))
          } else if (purged.code === 'unsupported-version') {
            setHistoryError(t('analytics.historyNewer'))
          } else {
            setHistoryError(t('analytics.historyPurgeFailed', {
              message: purged.error || purged.code || 'unknown',
            }))
          }
          setAnswers((previous) => withoutDeckAnswers(previous, deck.id))
          setMistakes((previous) => withoutDeckMistakes(previous, deck.id))
          await load()
          setDeckId((previous) => (previous === deck.id ? null : previous))
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          setSnapshot((previous) => ({ ...previous, errors: [`${t('deck.removeFailed')}: ${message}`] }))
          setActionError(`${t('deck.removeFailed')}: ${message}`)
        } finally {
          setRemoving(null)
        }
      }

      useEffect(() => {
        setDraft({ key: questionKey, picks: [] })
      }, [questionKey, picked])

      // A new question always starts with no confidence mark and a fresh timer.
      // Submitting an answer changes `picked`, not `questionKey`, so the
      // selected mark stays visible (locked) after submission.
      useEffect(() => {
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
      }, [questionKey])

      // Leaving practice (analytics, mistake notebook) should not count as
      // active time on the current question when the user comes back.
      useEffect(() => {
        if (view === 'practice') questionStartedAtRef.current = Date.now()
      }, [view])

      // Seeing the solution after an answer is the honest signal for
      // `explanationViewedBefore`; retrying keeps it true.
      useEffect(() => {
        if (questionKey && picked !== null) explanationSeenRef.current.add(questionKey)
      }, [questionKey, picked])

      // Another tab may append or clear history; mirror the latest persisted
      // value instead of keeping this tab's stale snapshot.
      useEffect(() => {
        const unsubscribe = subscribeHistory((result) => {
          if (result.status === 'ok' || result.status === 'empty') {
            historyRef.current = result.attempts
            setHistory(result.attempts)
            const dropped = (result.dropped ?? 0) + (result.duplicates ?? 0)
            setHistoryNotice(dropped > 0 ? t('analytics.historyPartial', { n: dropped }) : null)
            setHistoryError(null)
          } else if (result.status === 'corrupt') {
            historyRef.current = []
            setHistory([])
            setHistoryNotice(null)
            setHistoryError(t('analytics.historyCorrupt'))
          } else if (result.status === 'unsupported') {
            historyRef.current = []
            setHistory([])
            setHistoryNotice(null)
            setHistoryError(t('analytics.historyNewer'))
          } else if (result.status === 'unavailable') {
            historyRef.current = []
            setHistory([])
            setHistoryNotice(null)
            setHistoryError(t('analytics.historyUnavailable'))
          }
        })
        return typeof unsubscribe === 'function' ? unsubscribe : undefined
      }, [t])

      useEffect(() => {
        const main = mainRef.current
        const aside = asideRef.current
        if (main) main.scrollTop = 0
        if (aside) aside.scrollTop = 0
      }, [displayIndex, practiceDeck?.id, tab, view])

      useEffect(() => {
        function onKeyDown(event) {
          if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
          const target = event.target
          const targetTag = target && typeof target.tagName === 'string' ? target.tagName : ''
          const isRadio = targetTag === 'INPUT' && target.type === 'radio'
          // Text fields keep their keys.  A focused confidence radio should not
          // swallow the A–F / 1–6 answer shortcuts, but arrows and Enter still
          // belong to the native radio group.
          if (target && (targetTag === 'TEXTAREA' || targetTag === 'SELECT'
            || (targetTag === 'INPUT' && !isRadio) || target.isContentEditable)) return
          if (view !== 'practice' || !question) return
          const key = event.key
          if (isRadio && (key === 'ArrowLeft' || key === 'ArrowRight')) return
          if (key === 'ArrowLeft') {
            event.preventDefault()
            navigateTo(displayIndex - 1)
            return
          }
          if (key === 'ArrowRight') {
            event.preventDefault()
            navigateTo(displayIndex + 1)
            return
          }
          if (multi && picked === null && key === 'Enter') {
            if (draftPicks.length >= 2) {
              event.preventDefault()
              submitPicks()
            }
            return
          }
          const lower = key.toLowerCase()
          let index = -1
          if (lower.length === 1 && lower >= 'a' && lower <= 'f') index = lower.charCodeAt(0) - 97
          else if (lower.length === 1 && lower >= '1' && lower <= '6') index = Number(lower) - 1
          if (index < 0 || index >= question.options.length) return
          if (picked !== null) return
          event.preventDefault()
          pick(index)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      })

      const headerTitle = headerMode === 'analytics'
        ? t('analytics.title')
        : headerMode === 'notebook'
          ? t('mistakes.title')
          : headerMode === 'review'
            ? t('review.title')
            : currentDeck
              ? currentDeck.title
              : t('app.title')
      const headerKicker = headerMode === 'analytics'
        ? `${t('app.title')} · ${t('analytics.kicker')}`
        : headerMode === 'notebook'
          ? `${t('app.title')} · ${t('app.notebook')}`
          : headerMode === 'review'
            ? `${t('app.title')} · ${t('review.title')}`
            : currentDeck
              ? `${t('app.title')} · ${currentDeck.subject}`
              : t('app.title')
      const headerSub = headerMode === 'analytics'
        ? t('analytics.sub')
        : headerMode === 'notebook'
          ? t('mistakes.sub')
          : headerMode === 'review'
            ? t('review.sub')
            : currentDeck && currentDeck.description
              ? currentDeck.description
              : t('app.subtitle')

      const headerKickerNodes = headerMode === 'practice' && currentDeck
        ? [t('app.title'), ' · ', h(MathText, { key: 'subject', text: currentDeck.subject, t, inline: true })]
        : [headerKicker]

      const header = h('header', { className: 'dshq-topbar' },
        h('div', { className: 'dshq-heading' },
          h('div', { className: 'dshq-logo' }, h(GridIcon, { size: 20 })),
          h('div', { style: { minWidth: 0 } },
            h('div', { className: 'dshq-kicker' }, headerKickerNodes),
            h('div', { className: 'dshq-title', role: 'heading', 'aria-level': 1 },
              h(MathText, { text: headerTitle, t })),
            h('div', { className: 'dshq-sub' }, h(MathText, { text: headerSub, t })))),
        h('div', { className: 'dshq-head-actions' },
          h('button', { type: 'button', className: 'dshq-button', onClick: onBack },
            h(ChevronIcon, { direction: 'left' }), t('app.back')),
          h('div', { className: 'dshq-score' },
            headerMode === 'notebook'
              ? [
                scoreChip('open', 'is-bad', h(CrossIcon, { size: 12 }), `${t('mistakes.open')} ${counts.open}`),
                scoreChip('mastered', 'is-good', h(CheckIcon, { size: 12 }), `${t('mistakes.mastered')} ${counts.mastered}`),
                scoreChip('total', '', null, `${t('mistakes.total')} ${counts.total}`),
              ]
              : headerMode === 'analytics'
                ? [
                  scoreChip('attempts', '', h(StatsIcon, { size: 12 }), `${t('analytics.attemptsAll')} ${analyticsSummary.totalAttempts}`),
                  scoreChip('first', '', null, `${t('analytics.firstAccuracyAll')} ${formatPercent(analyticsSummary.firstAttemptAccuracy)}`),
                  scoreChip('hce', 'is-bad', h(CrossIcon, { size: 12 }), `${t('analytics.highConfidenceErrorsAll')} ${analyticsSummary.highConfidenceErrors}`),
                ]
                : [
                  scoreChip('correct', 'is-good', h(CheckIcon, { size: 12 }), `${activeCorrect}`),
                  scoreChip('wrong', 'is-bad', h(CrossIcon, { size: 12 }), `${activeWrong}`),
                  scoreChip('rate', '', null, `${t('stats.rate')} ${activeAccuracy}%`),
                ],
            lastRefreshAt
              ? h('span', { className: 'dshq-last-refresh' }, t('refresh.lastAt', { time: formatTime(lastRefreshAt) }))
              : null),
          h('button', {
            type: 'button',
            className: 'dshq-button',
            onClick: refresh,
            disabled: refreshing,
            'aria-busy': refreshing ? 'true' : undefined,
          }, h(RefreshIcon), refreshing ? t('app.refreshing') : t('app.refresh'))))

      // The dashboard is local-only, so it is also reachable when the deck list
      // is empty (its components handle the empty state themselves).
      const canClearHistory = history.length > 0
        || historyError !== null
        || historyNotice !== null
        || hasHistoryData()
      const analyticsMain = h('main', { className: 'dshq-main', ref: mainRef },
        h(LearningDashboard, {
          attempts: history,
          decks,
          t,
          historyError,
          historyNotice,
          canClear: canClearHistory,
          onBack: () => setView('practice'),
          onOpenQuestion: openQuestion,
          onClearHistory: clearHistory,
        }))
      const analyticsAside = h('aside', { className: 'dshq-aside', ref: asideRef },
        h('div', { className: 'dshq-aside-head' },
          h('div', { className: 'dshq-section-title', style: { margin: 0 } }, t('app.analytics'))),
        h(LearningAside, { attempts: history, t }))

      if (snapshot.status === 'loading') {
        return h('div', { className: 'dshq-page' }, header,
          h('div', { className: 'dshq-loader' },
            h('span', { className: 'dshq-loader-dot' }),
            h('span', { className: 'dshq-loader-dot' }),
            h('span', { className: 'dshq-loader-dot' }),
            h('span', null, t('app.loading'))))
      }
      if (snapshot.status === 'error') {
        return h('div', { className: 'dshq-page' }, header,
          h('div', { className: 'dshq-empty', style: { flex: 1 } },
            h('h2', null, t('app.error')),
            h('p', null, snapshot.message || ''),
            h('button', { type: 'button', className: 'dshq-button is-primary', onClick: refresh }, h(RefreshIcon), t('app.retry'))))
      }
      if (!currentDeck) {
        if (view === 'analytics') {
          return h('div', { className: 'dshq-page' }, header,
            h('div', { className: 'dshq-layout' }, analyticsMain, analyticsAside))
        }
        return h('div', { className: 'dshq-page' }, header,
          h('div', { className: 'dshq-empty', style: { flex: 1 } },
            h('h2', null, t('app.empty')),
            h('p', null, t('app.emptyHint')),
            h('button', { type: 'button', className: 'dshq-button', onClick: refresh }, h(RefreshIcon), t('app.refresh'))))
      }

      const renderDeckRow = (deck) => {
        const state = answers[deck.id] ?? {}
        const done = deck.questions.reduce((count, item) => (state[item.id] !== undefined ? count + 1 : count), 0)
        return h('div', { key: deck.id, className: 'dshq-deck-row' },
          h('button', {
            type: 'button',
            className: `dshq-deck${view === 'practice' && !queue && deck.id === currentDeck.id ? ' is-active' : ''}`,
            onClick: () => selectDeck(deck.id),
            'aria-current': view === 'practice' && !queue && deck.id === currentDeck.id ? 'page' : undefined,
          },
          h('div', { className: 'dshq-deck-title' }, h(MathText, { text: deck.title, t, inline: true })),
          h('span', { className: 'dshq-deck-meta' }, t('deck.count', { n: deck.questions.length }),
            ' · ', t('deck.done', { done, n: deck.questions.length }))),
          h('button', {
            type: 'button',
            className: 'dshq-deck-remove',
            title: t('deck.remove'),
            'aria-label': `${t('deck.remove')} ${deck.title}`,
            disabled: removing === deck.id,
            onClick: () => removeDeck(deck),
          }, h(CrossIcon, { size: 11 })))
      }

      const rail = h('nav', { className: 'dshq-rail', 'aria-label': t('rail.title') },
        h('button', {
          type: 'button',
          className: `dshq-rail-note${view === 'mistakes' ? ' is-active' : ''}`,
          onClick: () => { setQueue(null); setView('mistakes') },
          'aria-current': view === 'mistakes' ? 'page' : undefined,
        },
        h('span', { className: 'dshq-rail-note-icon' }, h(NotebookIcon, { size: 17 })),
        h('span', { className: 'dshq-rail-note-body' },
          h('span', { className: 'dshq-rail-note-title' }, t('app.notebook')),
          h('span', { className: 'dshq-rail-note-meta' }, t('mistakes.openCount', { n: counts.open }))),
        counts.open > 0 ? h('span', { className: 'dshq-rail-badge' }, counts.open) : null),
        h('button', {
          type: 'button',
          className: `dshq-rail-note${view === 'analytics' ? ' is-active' : ''}`,
          onClick: () => { setQueue(null); setView('analytics') },
          'aria-current': view === 'analytics' ? 'page' : undefined,
        },
        h('span', { className: 'dshq-rail-note-icon' }, h(StatsIcon, { size: 17 })),
        h('span', { className: 'dshq-rail-note-body' },
          h('span', { className: 'dshq-rail-note-title' }, t('app.analytics')),
          h('span', { className: 'dshq-rail-note-meta' }, t('analytics.railMeta', { n: history.length })))),
        h('div', { className: 'dshq-rail-title' }, t('rail.title')),
        folderGroups.map((group, groupIndex) => {
          const collapsed = collapsedFolders.includes(group.key)
          const active = group.decks.some((deck) => view === 'practice' && !queue && deck.id === currentDeck.id)
          const label = group.key === '' ? t('folder.uncategorized') : group.key
          const bodyId = `dshq-folder-body-${groupIndex}`
          return h('div', { key: `folder:${group.key}`, className: `dshq-folder${collapsed ? ' is-collapsed' : ''}` },
            h('button', {
              type: 'button',
              className: `dshq-folder-head${active ? ' is-active' : ''}`,
              onClick: () => setCollapsedFolders((previous) => toggleCollapsedFolder(previous, group.key)),
              'aria-expanded': !collapsed,
              'aria-controls': bodyId,
              title: `${collapsed ? t('folder.expand') : t('folder.collapse')} ${label}`,
            },
            h('span', { className: 'dshq-folder-chevron' },
              h(ChevronIcon, { direction: collapsed ? 'right' : 'down', size: 12 })),
            h('span', { className: 'dshq-folder-name' }, h(MathText, { text: label, t, inline: true })),
            h('span', { className: 'dshq-folder-count' }, `${group.done}/${group.total}`),
            active ? h('span', { className: 'dshq-folder-dot', 'aria-hidden': true }) : null),
            h('div', { id: bodyId, className: 'dshq-folder-body', hidden: collapsed },
              group.decks.map(renderDeckRow)))
        }),
        h('div', { className: 'dshq-rail-hint' }, t('rail.hint')))

      const notebookMain = h('main', { className: 'dshq-main', ref: mainRef },
        h(NotebookMain, {
          rows,
          filter,
          setFilter,
          counts,
          t,
          onBack: () => setView('practice'),
          onView: (row) => openRow(row, false),
          onRedo: (row) => openRow(row, true),
          onToggle: toggleMastered,
          onRemove: removeMistake,
        }))

      const pagerEntries = queue
        ? queueItems.map((item) => {
          const resolved = resolveQueueItem(decks, item)
          return {
            key: mistakeKey(item.deckId, item.qid),
            question: resolved ? resolved.question : null,
            value: resolved ? answers[resolved.deck.id]?.[item.qid] : undefined,
          }
        })
        : currentDeck.questions.map((item) => ({ key: item.id, question: item, value: deckAnswers[item.id] }))

      const practiceMain = h('main', { className: 'dshq-main', ref: mainRef },
        h('div', { className: 'dshq-main-inner' },
          queue
            ? h('div', { className: 'dshq-review-bar' },
              h('span', { className: 'dshq-review-title' },
                h(NotebookIcon, { size: 14 }),
                `${t('review.title')} · ${t('review.progress', { n: displayIndex + 1, m: displayTotal })}`),
              h('span', { className: 'dshq-hint' }, t('review.autoMaster')),
              h('button', { type: 'button', className: 'dshq-button', onClick: exitReview }, t('review.exit')))
            : null,
          h('div', {
            className: 'dshq-progress', role: 'progressbar',
            'aria-valuenow': answeredCount, 'aria-valuemin': 0, 'aria-valuemax': displayTotal,
          },
          h('div', {
            className: 'dshq-progress-fill',
            style: { width: `${displayTotal > 0 ? Math.round((answeredCount / displayTotal) * 100) : 0}%` },
          })),
          question
            ? h('div', { className: 'dshq-question-card' },
              h('div', { className: 'dshq-qhead' },
                h('span', { className: 'dshq-qindex' }, t('quiz.index', { n: displayIndex + 1 })),
                h('span', { className: 'dshq-qof' }, t('quiz.of', { m: displayTotal })),
                question.level
                  ? h('div', { className: 'dshq-tag' }, h(MathText, { text: question.level, t, inline: true }))
                  : null,
                multi
                  ? h('div', { className: 'dshq-tag is-multi' }, t('quiz.multi'))
                  : null,
                question.topic
                  ? h('div', { className: 'dshq-topic' }, h(MathText, { text: question.topic, t, inline: true }))
                  : null,
                queue && practiceDeck
                  ? h('div', { className: 'dshq-mistake-deck' }, h(MathText, { text: practiceDeck.title, t, inline: true }))
                  : null),
              h('div', { className: 'dshq-stem' }, h(MathText, { text: question.prompt, t })),
              Array.isArray(question.inputs) && question.inputs.length > 0
                ? h(Inputs, { inputs: question.inputs, t })
                : null,
              question.conditions
                ? h('div', { className: 'dshq-conditions' },
                  h('span', { className: 'dshq-cond-label' }, t('quiz.conditions')),
                  h('div', { className: 'dshq-cond-value' }, h(MathText, { text: question.conditions, t })))
                : null,
              h(ConfidencePicker, {
                value: confidence,
                onChange: setConfidence,
                disabled: picked !== null,
                t,
              }),
              h('div', { className: 'dshq-options' }, question.options.map((option, index) => h(OptionButton, {
                key: index,
                option,
                index,
                state: optionState(question, picked, index),
                selected: multi && picked === null && draftPicks.includes(index),
                multi,
                disabled: picked !== null,
                onPick: pick,
                t,
              }))),
              multi && picked === null
                ? h('div', { className: 'dshq-submit-row' },
                  h('span', { className: 'dshq-hint' }, t('quiz.multiHint', { n: draftPicks.length })),
                  h('button', {
                    type: 'button',
                    className: 'dshq-button is-primary',
                    disabled: draftPicks.length < 2,
                    onClick: submitPicks,
                  }, t('quiz.submit')))
                : null,
              allDone
                ? h('div', { className: 'dshq-summary' },
                  h('span', null, queue
                    ? t('review.done', { c: correctCount, n: displayTotal })
                    : t('quiz.summary', { c: correctCount, n: displayTotal, p: accuracy })),
                  h('div', { className: 'dshq-summary-actions' },
                    queue ? h('button', { type: 'button', className: 'dshq-button', onClick: exitReview }, t('review.exit')) : null,
                    queue && counts.openResolved > 0
                      ? h('button', { type: 'button', className: 'dshq-button', onClick: startReview }, t('review.again'))
                      : null,
                    !queue ? h('button', { type: 'button', className: 'dshq-button', onClick: resetDeck }, t('quiz.reset')) : null))
                : null)
            : h('div', { className: 'dshq-card' },
              h('p', { className: 'dshq-step-body', style: { margin: 0 } }, t('mistakes.missingDeck')),
              queue ? h('button', { type: 'button', className: 'dshq-button', style: { marginTop: '10px' }, onClick: skipQueue }, t('review.skip')) : null),
          question
            ? h('div', { className: 'dshq-pager' },
              h('button', {
                type: 'button', className: 'dshq-button', onClick: () => navigateTo(displayIndex - 1), disabled: displayIndex <= 0,
              }, h(ChevronIcon, { direction: 'left' }), t('quiz.prev')),
              h('div', { className: 'dshq-dots' }, pagerEntries.map((entry, index) => {
                const dotClass = ['dshq-dot']
                if (index === displayIndex) dotClass.push('is-current')
                if (entry.value !== undefined) dotClass.push(entry.question && isCorrectAnswer(entry.question, entry.value) ? 'is-good' : 'is-bad')
                return h('button', {
                  key: entry.key,
                  type: 'button',
                  className: dotClass.join(' '),
                  onClick: () => navigateTo(index),
                  'aria-label': t('quiz.index', { n: index + 1 }),
                  'aria-current': index === displayIndex ? 'step' : undefined,
                }, index + 1)
              })),
              h('button', {
                type: 'button', className: 'dshq-button', onClick: () => navigateTo(displayIndex + 1), disabled: displayIndex >= displayTotal - 1,
              }, t('quiz.next'), h(ChevronIcon, { direction: 'right' })))
            : null))

      const main = view === 'analytics'
        ? analyticsMain
        : view === 'mistakes' ? notebookMain : practiceMain

      const aside = view === 'analytics'
        ? analyticsAside
        : view === 'mistakes'
          ? h('aside', { className: 'dshq-aside', ref: asideRef },
            h('div', { className: 'dshq-aside-head' },
              h('div', { className: 'dshq-section-title', style: { margin: 0 } }, t('app.notebook'))),
            h(NotebookAside, {
              counts,
              t,
              onReviewAll: startReview,
              onClearMastered: clearMastered,
            }))
          : h('aside', { className: 'dshq-aside', ref: asideRef },
          h('div', { className: 'dshq-aside-head' },
            h('div', { className: 'dshq-tabs', role: 'tablist' },
              h('button', {
                type: 'button', role: 'tab', 'aria-selected': tab === 'quiz',
                className: `dshq-tab${tab === 'quiz' ? ' is-active' : ''}`,
                onClick: () => setTab('quiz'),
              }, t('quiz.asideTab')),
              h('button', {
                type: 'button', role: 'tab', 'aria-selected': tab === 'notes',
                className: `dshq-tab${tab === 'notes' ? ' is-active' : ''}`,
                onClick: () => setTab('notes'),
              }, t('quiz.notesTab')))),
          h('div', { className: 'dshq-aside-body' },
            tab === 'notes'
              ? h(Notes, { notes: practiceDeck ? practiceDeck.notes : [], t })
              : question
                ? h(Solution, { question, picked, t, onRetry: retryQuestion })
                : h('div', { className: 'dshq-card' }, t('mistakes.missingDeck')),
            h('div', { className: 'dshq-kbd-hint' },
              h('span', { className: 'dshq-hint' }, t(multi ? 'quiz.keyboardHintMulti' : 'quiz.keyboardHint')))))

      // Host diagnostics and failed refreshes/deletes are visible, not a
      // hover-only chip: one alert region with a retry action.
      const problemLines = [
        ...(actionError ? [actionError] : []),
        ...snapshot.errors,
      ].filter((line) => typeof line === 'string' && line !== '')
      const alertBanner = problemLines.length > 0
        ? h('div', { className: 'dshq-alert', role: 'alert', 'aria-live': 'assertive' },
          h('div', { className: 'dshq-alert-body' },
            h('strong', { className: 'dshq-alert-title' }, t('refresh.failed')),
            problemLines.slice(0, 3).map((line, index) => h('div', {
              key: `e${index}`, className: 'dshq-alert-line',
            }, line)),
            problemLines.length > 3
              ? h('div', { className: 'dshq-alert-line' }, `…+${problemLines.length - 3}`)
              : null),
          h('button', {
            type: 'button', className: 'dshq-button', onClick: refresh, disabled: refreshing,
          }, t('refresh.retry')))
        : null

      // History storage warnings stay visible outside the dashboard too, but
      // the dashboard already renders the same props, so avoid duplicating them.
      const historyAlert = historyError && view !== 'analytics'
        ? h('div', { className: 'dshq-alert', role: 'alert', 'aria-live': 'assertive' },
          h('div', { className: 'dshq-alert-body' },
            h('strong', { className: 'dshq-alert-title' }, t('app.analytics')),
            h('div', { className: 'dshq-alert-line' }, historyError)))
        : null
      const historyStatus = historyNotice && view !== 'analytics'
        ? h('div', { className: 'dshq-refresh-status', role: 'status', 'aria-live': 'polite' }, historyNotice)
        : null

      // Honest refresh feedback: totals + what changed since the previous load.
      const refreshStatus = refreshReport
        ? h('div', { className: 'dshq-refresh-status', role: 'status', 'aria-live': 'polite' },
          refreshReport.changed === 0
            ? `${t('refresh.noChange')} · ${t('refresh.lastAt', { time: formatTime(refreshReport.at) })}`
            : [
              t('refresh.result', { total: refreshReport.total }),
              refreshReport.added.length > 0 ? t('refresh.added', { n: refreshReport.added.length }) : null,
              refreshReport.updated.length > 0 ? t('refresh.updated', { n: refreshReport.updated.length }) : null,
              refreshReport.removed.length > 0 ? t('refresh.removed', { n: refreshReport.removed.length }) : null,
              t('refresh.lastAt', { time: formatTime(refreshReport.at) }),
            ].filter(Boolean).join(' · '))
        : null

      return h('div', { className: 'dshq-page' }, header, alertBanner, historyAlert, historyStatus, refreshStatus,
        h('div', { className: 'dshq-layout' }, rail, main, aside))
    }

/**
 * @module panel
 * Registers the plugin face: locale dictionaries, styles, the `main` panel and
 * the sidebar icon.  `inject` stays the same shape the module loader expects.
 *
 * Provides: QuizIcon, pluginFace.
 * Requires: zh/en (locale.js), injectStyles (styles.js), QuizPage (page.js),
 * NS/PANEL_ID (base.js).  The builder appends `return pluginFace()`.
 */

    function QuizIcon({ size = 18 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: false,
      },
      [[3, 3], [13.5, 3], [3, 13.5], [13.5, 13.5]].map(([x, y], index) => h('rect', {
        key: index, x, y, width: 7.5, height: 7.5, rx: 2,
        fill: 'currentColor', opacity: index === 3 ? 0.45 : 1,
      })))
    }

    /** The plugin face: what `apply(ctx)` registers with the harness. */
    function pluginFace() {
      return {
        inject: ['slots', 'locale', 'layout'],
        // Test-only surface: `test/client.test.js` materializes the bundle with
        // a recording React stub and asserts every deck-content field reaches
        // MathText (matrix cells, input/step labels, topics, titles).
        __test: {
          MathText, MatrixView, Inputs, OptionButton, StepBlock, matrixToLatex, matrixToPlain,
          ConfidencePicker, LearningDashboard, LearningAside, StatsIcon, QuizPage,
        },
        apply(ctx) {
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-quiz: dictionaries')
          ctx.effect(() => injectStyles(), 'dsh-quiz: styles')
          const t = ctx.locale.bind(NS)

          ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
            locale: NS,
            inject: () => ({
              t,
              onBack: () => {
                try {
                  ctx.layout.selectPanel(null)
                } catch {
                  /* layout may already be on the conversation */
                }
              },
            }),
          }, QuizPage))

          ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 32,
            locale: NS,
            label: () => t('panel.label'),
          }, QuizIcon))
        },
      }
    }

    return pluginFace()
  },
})
