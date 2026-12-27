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

// Replay retained observations once for both long-term views. A dashboard
// period must never erase a previous exposure or restart a review interval.
function buildQuizStudyContext(attempts, now, diagnosisPolicy) {
  return quizStudyFromReplay(replayQuizStudy(attempts, now), diagnosisPolicy)
}

// One local replay per snapshot. Keep this separate from diagnosis so the
// read-only learning record can share the model and schedule.
function replayQuizStudy(attempts, now) {
  const replay = deriveQuizEvidence(attempts, now)
  const models = new Map(buildStudentModel(replay.evidence).map(row => [row.knowledgeId, row]))
  return { ...replay, models, schedule: buildReviewSchedule(replay.evidence, now) }
}

function quizStudyFromReplay({ counts, retained, exposures, firstFutureAt, future, models, schedule }, diagnosisPolicy) {
  const unresolvedIds = new Set()
  const rows = schedule.map(({ policyVersion, ...review }) => ({
    ...models.get(review.knowledgeId),
    ...review,
    schedulePolicyVersion: policyVersion,
  }))
  // Rank only the IDs already attributed to this skill. Use the full history
  // here so the three-target request limit favors unresolved misconceptions.
  // Older questions may carry misconception IDs without a knowledge tag.
  // They can guide verification, but must never create a BKT estimate.
  if (retained.some(item => !item.isCorrect && item.misconceptionIds.length)) {
    const aggregates = aggregateMisconceptions(deriveMisconceptionEvidence(retained), diagnosisPolicy)
    const { targets } = buildMisconceptionReviewPlan(aggregates, diagnosisPolicy)
    for (const target of targets) {
      if (target.state !== 'improving') unresolvedIds.add(target.id)
    }
    const rank = new Map(targets.map((target, index) => [target.id, index]))
    for (const row of rows) {
      row.misconceptionReferences = row.misconceptionReferences.slice().sort((a, b) =>
        (rank.get(a) ?? rank.size) - (rank.get(b) ?? rank.size))
    }
  }
  let refreshAt = firstFutureAt
  for (const row of rows) {
    if (row.status !== 'upcoming' && row.status !== 'due') continue
    const boundary = row.nextReviewAt + (row.status === 'due' ? REVIEW_DAY_MS : 0)
    refreshAt = Math.min(refreshAt ?? Infinity, boundary)
  }
  return { student: { rows, counts: { ...counts, future }, refreshAt }, unresolvedIds, exposures }
}

function buildStudentReviewView(attempts, now) {
  return buildQuizStudyContext(attempts, now).student
}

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
 * options: { now = Date.now(), period = 'all', topicSort = 'weakness', decks = [],
 * diagnosisPolicy, answers, excludedKeys, recommendationSubject = null }.
 * - Recommendation eligibility uses all valid exposures, regardless of
 *   the selected period. A subject filter only narrows the candidate pool.
 * The flat attempts are validated first; invalid input yields empty arrays.
 * - `filtered` is `attempts` in the selected period.
 * - `summary` and `topics` choose first attempts from the full validated
 *   history (`firstSource: attempts`), never only from the period slice.
 * - `topics` is ordered by weakness unless `topicSort === 'recent'`.
 * - `misconceptions` is the legacy filter-time summary from the filtered
 *   attempts and `decks`; it is kept for compatibility.
 * - `diagnosis` is the v1.3 evidence-based view from the filtered attempts and
 *   `decks` ({ evidence, aggregates, plan, isEmpty }, see diagnosis.js). It uses
 *   only local canonical attempts and never writes storage.
 * - `historyRows` is `filtered` newest-first (submittedAt desc, id desc).
 * - `isEmpty` reflects the full validated history, not the period slice.
 *
 * Returns `{ attempts, filtered, period, summary, topics, misconceptions,
 * diagnosis, student, recommendations, knowledgeQuestions, knowledgeGraph, historyRows, isEmpty }`; nothing is mutated.
 */
function buildQuizDashboardView(attempts, options = {}) {
  const {
    now = Date.now(),
    period = 'all',
    topicSort = 'weakness',
    decks = [],
    answers,
    excludedKeys,
    recommendationSubject = null,
    diagnosisPolicy,
  } = options || {}
  const safeAttempts = analyticsValidAttempts(attempts)
  const filtered = filterAttemptsByPeriod(safeAttempts, period, now)
  const summary = summarizeAttempts(filtered, { firstSource: safeAttempts })
  const topicRows = groupAttemptsByTopic(filtered, { firstSource: safeAttempts })
  const topics = topicSort === 'recent'
    ? sortTopicsByRecentError(topicRows)
    : sortTopicsByWeakness(topicRows)
  const misconceptions = summarizeMisconceptions(filtered, decks)
  const diagnosis = buildMisconceptionDiagnosisView(filtered, decks, {
    ...(diagnosisPolicy !== undefined ? { policy: diagnosisPolicy } : {}),
  })
  const historyRows = filtered.slice().sort(analyticsCompareHistoryAttempts)
  const { student, unresolvedIds, exposures } = buildQuizStudyContext(attempts, now, diagnosisPolicy)
  const selection = { decks, attempts: exposures, answers, excludedKeys, student, unresolvedIds }
  // A subject filter belongs to the recommendation card. Prerequisites may
  // cross subjects, so the map needs a separate full-catalogue candidate set.
  const hasGraph = Array.isArray(decks) && decks.some(deck =>
    Array.isArray(deck?.knowledgeGraph) && deck.knowledgeGraph.length > 0)
  const knowledgeQuestions = hasGraph ? rankIndependentQuestions(selection) : []
  const knowledgeGraph = hasGraph
    ? buildKnowledgeGraph(decks, student, knowledgeQuestions)
    : { rows: [], issueCount: 0 }
  const recommendations = hasGraph && recommendationSubject === null
    ? knowledgeQuestions.slice(0, 3)
    : selectAdaptiveQuestions({ ...selection, subject: recommendationSubject })
  return {
    attempts: safeAttempts,
    filtered,
    period,
    summary,
    topics,
    misconceptions,
    diagnosis,
    student,
    recommendations,
    knowledgeQuestions,
    knowledgeGraph,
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
