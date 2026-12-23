/**
 * Analytics regression tests.
 *
 * `client.js` is the shipped classic-script bundle.  It is loaded into a
 * `node:vm` context (same approach as test/client.test.js) and the shared
 * top-level analytics helpers are exercised directly.  The factory is not
 * invoked, so these tests do not depend on any UI module.
 *
 * All timestamps are explicit; nothing here reads the wall clock.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const DAY = 86400000

function loadAnalytics() {
  const source = readFileSync(join(ROOT, 'client.js'), 'utf8')
  const context = vm.createContext({
    window: {
      __ModuleLoader__: { load() {} },
      location: { href: 'http://127.0.0.1:3080/' },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    },
    document: {
      currentScript: null,
      createElement() {
        return { dataset: {}, textContent: '', remove() {} }
      },
      head: { appendChild() {} },
    },
    console,
    URL,
  })
  vm.runInContext(source, context, { filename: 'client.js' })
  return (expression) => vm.runInContext(expression, context)
}

const run = loadAnalytics()
const runJson = (expression) => JSON.parse(JSON.stringify(run(expression)))
const json = (value) => JSON.stringify(value)

function makeAttempt(overrides = {}) {
  return {
    schemaVersion: 1,
    id: 'a0',
    deckId: 'd1',
    questionId: 'q1',
    questionVersion: 'qfv1:default',
    subject: '数学',
    topic: '代数',
    knowledgeIds: ['k1'],
    selected: [0],
    correctAnswers: [0],
    isCorrect: true,
    confidence: null,
    submittedAt: 1000,
    startedAt: 900,
    activeDurationMs: 100,
    attemptNumber: 1,
    mode: 'practice',
    explanationViewedBefore: false,
    misconceptionIds: [],
    variantFamilyId: 'vf1',
    ...overrides,
  }
}

/** Six attempts covering overall/first/retry/review/confidence/multi-select. */
function fixtureAttempts() {
  return [
    // First (and correct) attempt for identity (d1, q1, qfv1:1), high confidence.
    makeAttempt({
      id: 'a1', deckId: 'd1', questionId: 'q1', questionVersion: 'qfv1:1',
      subject: '数学', topic: '代数', selected: [0], correctAnswers: [0],
      isCorrect: true, confidence: 4, submittedAt: 1000, mode: 'practice',
    }),
    // Retry of the same identity, high-confidence error.
    makeAttempt({
      id: 'b1', deckId: 'd1', questionId: 'q1', questionVersion: 'qfv1:1',
      subject: '数学', topic: '代数', selected: [1], correctAnswers: [0],
      isCorrect: false, confidence: 3, submittedAt: 2000, mode: 'retry',
      misconceptionIds: ['m1'],
    }),
    // Wrong multi-select, unlabeled confidence, two misconceptions.
    makeAttempt({
      id: 'c1', deckId: 'd1', questionId: 'q2', questionVersion: 'qfv1:1',
      subject: '数学', topic: '概率', selected: [0, 2], correctAnswers: [0, 1],
      isCorrect: false, confidence: null, submittedAt: 3000, mode: 'practice',
      misconceptionIds: ['m1', 'm2'],
    }),
    // Correct multi-select in review mode, low confidence.
    makeAttempt({
      id: 'd1', deckId: 'd1', questionId: 'q3', questionVersion: 'qfv1:1',
      subject: '数学', topic: '代数', selected: [0, 1, 2], correctAnswers: [0, 1, 2],
      isCorrect: true, confidence: 2, submittedAt: 4000, mode: 'review',
    }),
    // Transfer-mode high-confidence error on another deck; two missing answers.
    makeAttempt({
      id: 'e1', deckId: 'd2', questionId: 'q1', questionVersion: 'qfv1:2',
      subject: '物理', topic: '代数', selected: [1, 3], correctAnswers: [0, 1, 2],
      isCorrect: false, confidence: 4, submittedAt: 5000, mode: 'transfer',
      misconceptionIds: ['m2'],
    }),
    // Retry error, confidence 1; selected [0] misses two correct options.
    makeAttempt({
      id: 'f1', deckId: 'd2', questionId: 'q2', questionVersion: 'qfv1:1',
      subject: '物理', topic: '概率', selected: [0], correctAnswers: [0, 1, 2],
      isCorrect: false, confidence: 1, submittedAt: 6000, mode: 'retry',
    }),
  ]
}

function fixtureDecks() {
  return [
    {
      id: 'd1',
      questions: [
        {
          id: 'q1',
          options: [
            { diagnosis: { id: 'm1', label: '符号错误', category: 'concept', knowledgeId: 'k1' } },
          ],
        },
      ],
    },
  ]
}

test('analytics module exposes the frozen public helpers', () => {
  assert.equal(run('typeof filterAttemptsByPeriod'), 'function')
  assert.equal(run('typeof firstAttempts'), 'function')
  assert.equal(run('typeof summarizeAttempts'), 'function')
  assert.equal(run('typeof summarizeConfidence'), 'function')
  assert.equal(run('typeof groupAttemptsByTopic'), 'function')
  assert.equal(run('typeof sortTopicsByWeakness'), 'function')
  assert.equal(run('typeof sortTopicsByRecentError'), 'function')
  assert.equal(run('typeof summarizeMisconceptions'), 'function')
  assert.equal(run('typeof formatPercent'), 'function')
  assert.equal(run('typeof buildLearningSummary'), 'function')
  assert.equal(run('MAX_LEARNING_SUMMARY_CHARS'), 4000)
  assert.equal(run("detectLanguage(function () { return '学习统计' })"), 'zh')
  assert.equal(run("detectLanguage(function () { return 'Learning stats' })"), 'en')
})

test('filterAttemptsByPeriod uses inclusive rolling windows and never mutates', () => {
  const now = 1_800_000_000_000
  const attempts = [
    makeAttempt({ id: 'in7', submittedAt: now - 7 * DAY }),
    makeAttempt({ id: 'out7', submittedAt: now - 7 * DAY - 1 }),
    makeAttempt({ id: 'now', submittedAt: now }),
    makeAttempt({ id: 'future', submittedAt: now + 1 }),
    makeAttempt({ id: 'in30-20d', submittedAt: now - 20 * DAY }),
    makeAttempt({ id: 'in30-edge', submittedAt: now - 30 * DAY }),
    makeAttempt({ id: 'out30', submittedAt: now - 30 * DAY - 1 }),
  ]
  const ids = (expression) => runJson(expression).map((attempt) => attempt.id)
  const snapshot = json(attempts)
  const list = json(attempts)

  assert.deepEqual(
    ids(`filterAttemptsByPeriod(${list}, '7d', ${now})`),
    ['in7', 'now'],
  )
  assert.deepEqual(
    ids(`filterAttemptsByPeriod(${list}, '30d', ${now})`),
    ['in7', 'out7', 'now', 'in30-20d', 'in30-edge'],
  )
  assert.deepEqual(
    ids(`filterAttemptsByPeriod(${list}, 'all', ${now})`),
    attempts.map((attempt) => attempt.id),
  )
  assert.deepEqual(
    ids(`filterAttemptsByPeriod(${list}, '90d', ${now})`),
    attempts.map((attempt) => attempt.id),
    'unknown periods behave as all',
  )
  assert.equal(json(attempts), snapshot, 'input attempts are not mutated')

  assert.equal(
    run(`(() => { const input = ${list}; return filterAttemptsByPeriod(input, 'all') !== input; })()`),
    true,
    "the 'all' branch returns a copy",
  )
  assert.equal(run(`filterAttemptsByPeriod([], '7d', ${now}).length`), 0)
  assert.equal(run(`filterAttemptsByPeriod([], 'all', ${now}).length`), 0)
  assert.equal(run("filterAttemptsByPeriod('not-an-array', 'all').length"), 0)
  assert.equal(
    run("filterAttemptsByPeriod([{ submittedAt: NaN }, { submittedAt: Infinity }, { submittedAt: 1 }], '7d', 1000).length"),
    1,
    'non-finite timestamps are outside a rolling window',
  )
  assert.equal(
    run("filterAttemptsByPeriod([{ submittedAt: NaN }, null, 7], 'all').length"),
    3,
    "'all' copies every entry, including unusable ones",
  )
})

test('firstAttempts chooses by time then id, keeps versions separate and ignores mode', () => {
  const emoji = String.fromCodePoint(0x1f600)
  const privateUse = String.fromCodePoint(0xe000)
  const attempts = [
    makeAttempt({
      id: 'z-late', deckId: 'd1', questionId: 'q1', questionVersion: 'qfv1:1',
      submittedAt: 200, mode: 'practice', isCorrect: false,
    }),
    makeAttempt({
      id: 'a-early', deckId: 'd1', questionId: 'q1', questionVersion: 'qfv1:1',
      submittedAt: 100, mode: 'retry', isCorrect: true,
    }),
    makeAttempt({
      id: 'b-early', deckId: 'd1', questionId: 'q1', questionVersion: 'qfv1:1',
      submittedAt: 100, mode: 'practice', isCorrect: false,
    }),
    makeAttempt({
      id: 'v2', deckId: 'd1', questionId: 'q1', questionVersion: 'qfv1:2',
      submittedAt: 50, mode: 'review', isCorrect: false,
    }),
    makeAttempt({
      id: 'Z', deckId: 'd2', questionId: 'q1', questionVersion: 'qfv1:1',
      submittedAt: 300, mode: 'practice',
    }),
    makeAttempt({
      id: 'a', deckId: 'd2', questionId: 'q2', questionVersion: 'qfv1:1',
      submittedAt: 300, mode: 'transfer',
    }),
    makeAttempt({
      id: 'dup-1', deckId: 'd3', questionId: 'q1', questionVersion: 'qfv1:1',
      submittedAt: 400, mode: 'practice', isCorrect: false,
    }),
    makeAttempt({
      id: 'dup-1', deckId: 'd3', questionId: 'q1', questionVersion: 'qfv1:1',
      submittedAt: 400, mode: 'retry', isCorrect: true,
    }),
    makeAttempt({
      id: privateUse, deckId: 'd4', questionId: 'q1', questionVersion: 'qfv1:1',
      submittedAt: 500, mode: 'practice',
    }),
    makeAttempt({
      id: emoji, deckId: 'd4', questionId: 'q2', questionVersion: 'qfv1:1',
      submittedAt: 500, mode: 'practice',
    }),
  ]
  const snapshot = json(attempts)
  const chosen = runJson(`firstAttempts(${json(attempts)})`)
  assert.deepEqual(
    chosen.map((attempt) => attempt.id),
    ['v2', 'a-early', 'Z', 'a', 'dup-1', privateUse, emoji],
  )
  // The tie on (time, id) resolves to the earlier input index.
  assert.equal(chosen.filter((attempt) => attempt.id === 'dup-1')[0].isCorrect, false)
  // The earliest event wins even though it was answered in retry mode.
  assert.equal(chosen.find((attempt) => attempt.id === 'a-early').mode, 'retry')
  // A different questionVersion is a different identity.
  assert.equal(chosen.filter((attempt) => attempt.deckId === 'd1' && attempt.questionId === 'q1').length, 2)
  assert.equal(json(attempts), snapshot, 'input attempts are not mutated')

  // Code-point order, not UTF-16 code-unit order: U+E000 sorts before U+1F600.
  assert.equal(
    run(`(() => {
      const list = firstAttempts(${json(attempts)});
      return list.indexOf(list.find((a) => a.id === ${json(privateUse)}))
        < list.indexOf(list.find((a) => a.id === ${json(emoji)}));
    })()`),
    true,
  )

  const validOnly = runJson(`firstAttempts([
    null,
    { deckId: 'd', questionId: 'q', questionVersion: 'v', submittedAt: 1, id: 'ok', isCorrect: true },
    { deckId: 'd', questionId: 'q2', questionVersion: 'v', submittedAt: Infinity, id: 'bad', isCorrect: true },
    { questionId: 'q3', questionVersion: 'v', submittedAt: 1, id: 'nodeck', isCorrect: true }
  ])`)
  assert.deepEqual(validOnly.map((attempt) => attempt.id), ['ok'])
})

test('empty input yields null ratios everywhere and no NaN', () => {
  const emptySummary = runJson('summarizeAttempts([])')
  assert.deepEqual(emptySummary, {
    totalAttempts: 0,
    uniqueQuestions: 0,
    correctAttempts: 0,
    overallAccuracy: null,
    firstAttemptCount: 0,
    firstAttemptCorrect: 0,
    firstAttemptAccuracy: null,
    retryAttempts: 0,
    retryCorrect: 0,
    retryAccuracy: null,
    reviewAttempts: 0,
    reviewCorrect: 0,
    reviewAccuracy: null,
    highConfidenceAttempts: 0,
    highConfidenceErrors: 0,
    highConfidenceErrorRate: null,
    multiSelectWrongAttempts: 0,
    multiFalsePositives: 0,
    multiFalseNegatives: 0,
    lastPracticedAt: null,
  })

  const emptyConfidence = runJson('summarizeConfidence([])')
  assert.deepEqual(emptyConfidence, {
    totalAttempts: 0,
    labeledAttempts: 0,
    unlabeledAttempts: 0,
    levels: [1, 2, 3, 4].map((confidence) => ({
      confidence,
      totalAttempts: 0,
      correctAttempts: 0,
      wrongAttempts: 0,
      accuracy: null,
    })),
    highConfidenceAttempts: 0,
    highConfidenceErrors: 0,
    highConfidenceErrorRate: null,
  })
  assert.deepEqual(runJson('groupAttemptsByTopic([])'), [])
  assert.deepEqual(runJson('summarizeMisconceptions([])'), [])
  assert.deepEqual(runJson('summarizeMisconceptions([], null)'), [])
  assert.equal(runJson('summarizeAttempts([])').overallAccuracy, null)
  assert.equal(JSON.stringify(emptySummary).includes('NaN'), false)

  // Garbage entries are ignored rather than turned into zero-valued attempts.
  assert.deepEqual(
    runJson("summarizeAttempts([null, { deckId: 'd' }, { deckId: 'd', questionId: 'q', submittedAt: Infinity }])"),
    emptySummary,
  )
})

test('summarizeAttempts computes overall, first, retry, review, confidence and multi-select values', () => {
  const attempts = fixtureAttempts()
  const snapshot = json(attempts)
  const summary = runJson(`summarizeAttempts(${json(attempts)})`)
  assert.deepEqual(summary, {
    totalAttempts: 6,
    uniqueQuestions: 5,
    correctAttempts: 2,
    overallAccuracy: 1 / 3,
    firstAttemptCount: 5,
    firstAttemptCorrect: 2,
    firstAttemptAccuracy: 0.4,
    retryAttempts: 2,
    retryCorrect: 0,
    retryAccuracy: 0,
    reviewAttempts: 1,
    reviewCorrect: 1,
    reviewAccuracy: 1,
    highConfidenceAttempts: 3,
    highConfidenceErrors: 2,
    highConfidenceErrorRate: 2 / 3,
    multiSelectWrongAttempts: 3,
    multiFalsePositives: 2,
    multiFalseNegatives: 5,
    lastPracticedAt: 6000,
  })
  assert.equal(json(attempts), snapshot, 'input attempts are not mutated')
})

test('summarizeConfidence reports each level, unlabeled attempts and the high-confidence rate', () => {
  const attempts = fixtureAttempts()
  const confidence = runJson(`summarizeConfidence(${json(attempts)})`)
  assert.deepEqual(confidence, {
    totalAttempts: 6,
    labeledAttempts: 5,
    unlabeledAttempts: 1,
    levels: [
      { confidence: 1, totalAttempts: 1, correctAttempts: 0, wrongAttempts: 1, accuracy: 0 },
      { confidence: 2, totalAttempts: 1, correctAttempts: 1, wrongAttempts: 0, accuracy: 1 },
      { confidence: 3, totalAttempts: 1, correctAttempts: 0, wrongAttempts: 1, accuracy: 0 },
      { confidence: 4, totalAttempts: 2, correctAttempts: 1, wrongAttempts: 1, accuracy: 0.5 },
    ],
    highConfidenceAttempts: 3,
    highConfidenceErrors: 2,
    highConfidenceErrorRate: 2 / 3,
  })

  // Missing or out-of-range confidence labels are unlabeled and never throw.
  const odd = runJson(`summarizeConfidence([
    { deckId: 'd', questionId: 'q1', submittedAt: 1, isCorrect: true, confidence: 5 },
    { deckId: 'd', questionId: 'q2', submittedAt: 2, isCorrect: false },
    { deckId: 'd', questionId: 'q3', submittedAt: 3, isCorrect: true, confidence: 3 }
  ])`)
  assert.equal(odd.totalAttempts, 3)
  assert.equal(odd.labeledAttempts, 1)
  assert.equal(odd.unlabeledAttempts, 2)
  assert.equal(odd.levels[2].totalAttempts, 1)
  assert.equal(odd.levels[2].accuracy, 1)
  assert.equal(odd.highConfidenceAttempts, 1)
  assert.equal(odd.highConfidenceErrors, 0)
  assert.equal(odd.highConfidenceErrorRate, 0)
})

test('groupAttemptsByTopic separates subjects and assigns global first attempts to their own snapshot', () => {
  const attempts = fixtureAttempts()
  const rows = runJson(`groupAttemptsByTopic(${json(attempts)})`)
  assert.deepEqual(rows, [
    {
      subject: '数学', topic: '代数', totalAttempts: 3, uniqueQuestions: 2,
      correctAttempts: 2, accuracy: 2 / 3, firstAttemptCount: 2,
      firstAttemptCorrect: 2, firstAttemptAccuracy: 1, highConfidenceErrors: 1,
      lastPracticedAt: 4000, lastWrongAt: 2000,
    },
    {
      subject: '数学', topic: '概率', totalAttempts: 1, uniqueQuestions: 1,
      correctAttempts: 0, accuracy: 0, firstAttemptCount: 1,
      firstAttemptCorrect: 0, firstAttemptAccuracy: 0, highConfidenceErrors: 0,
      lastPracticedAt: 3000, lastWrongAt: 3000,
    },
    {
      subject: '物理', topic: '代数', totalAttempts: 1, uniqueQuestions: 1,
      correctAttempts: 0, accuracy: 0, firstAttemptCount: 1,
      firstAttemptCorrect: 0, firstAttemptAccuracy: 0, highConfidenceErrors: 1,
      lastPracticedAt: 5000, lastWrongAt: 5000,
    },
    {
      subject: '物理', topic: '概率', totalAttempts: 1, uniqueQuestions: 1,
      correctAttempts: 0, accuracy: 0, firstAttemptCount: 1,
      firstAttemptCorrect: 0, firstAttemptAccuracy: 0, highConfidenceErrors: 0,
      lastPracticedAt: 6000, lastWrongAt: 6000,
    },
  ])

  // The global first event for an identity is charged to its own snapshot even
  // when a later attempt for the same identity renames the topic.
  const reassigned = [
    makeAttempt({
      id: 'g1', deckId: 'd9', questionId: 'q9', questionVersion: 'v9',
      subject: 'S1', topic: 'T1', submittedAt: 10, isCorrect: false, mode: 'practice',
    }),
    makeAttempt({
      id: 'g2', deckId: 'd9', questionId: 'q9', questionVersion: 'v9',
      subject: 'S2', topic: 'T2', submittedAt: 20, isCorrect: true, mode: 'retry',
    }),
  ]
  assert.deepEqual(runJson(`groupAttemptsByTopic(${json(reassigned)})`), [
    {
      subject: 'S1', topic: 'T1', totalAttempts: 1, uniqueQuestions: 1,
      correctAttempts: 0, accuracy: 0, firstAttemptCount: 1,
      firstAttemptCorrect: 0, firstAttemptAccuracy: 0, highConfidenceErrors: 0,
      lastPracticedAt: 10, lastWrongAt: 10,
    },
    {
      subject: 'S2', topic: 'T2', totalAttempts: 1, uniqueQuestions: 1,
      correctAttempts: 1, accuracy: 1, firstAttemptCount: 0,
      firstAttemptCorrect: 0, firstAttemptAccuracy: null, highConfidenceErrors: 0,
      lastPracticedAt: 20, lastWrongAt: null,
    },
  ])

  // Empty subject/topic strings stay grouped as their own untagged row.
  const untagged = runJson(`groupAttemptsByTopic(${json([
    makeAttempt({ id: 'u1', subject: '', topic: '', isCorrect: false, submittedAt: 77 }),
  ])})`)
  assert.equal(untagged.length, 1)
  assert.equal(untagged[0].subject, '')
  assert.equal(untagged[0].topic, '')
  assert.equal(untagged[0].lastWrongAt, 77)
})

test('sortTopicsByWeakness orders accuracy asc with null last, then first accuracy, attempts and names', () => {
  const rows = [
    { subject: 'B', topic: 'x', totalAttempts: 2, accuracy: 0.5, firstAttemptAccuracy: 0.5, lastWrongAt: 100 },
    { subject: 'A', topic: 'z', totalAttempts: 5, accuracy: 0.5, firstAttemptAccuracy: 0.4, lastWrongAt: 100 },
    { subject: 'A', topic: 'a', totalAttempts: 5, accuracy: 0.5, firstAttemptAccuracy: 0.4, lastWrongAt: 300 },
    { subject: 'C', topic: 'n', totalAttempts: 10, accuracy: null, firstAttemptAccuracy: null, lastWrongAt: null },
    { subject: 'A', topic: 'b', totalAttempts: 10, accuracy: 0.2, firstAttemptAccuracy: null, lastWrongAt: 50 },
    { subject: 'A', topic: 'c', totalAttempts: 10, accuracy: 0.2, firstAttemptAccuracy: 0.8, lastWrongAt: 20 },
  ]
  const snapshot = json(rows)
  const sorted = runJson(`sortTopicsByWeakness(${json(rows)})`)
  assert.deepEqual(
    sorted.map((row) => `${row.subject}/${row.topic}`),
    ['A/c', 'A/b', 'A/a', 'A/z', 'B/x', 'C/n'],
  )
  assert.equal(json(rows), snapshot, 'input rows are not mutated or reordered')
  assert.equal(
    run(`(() => { const input = ${json(rows)}; return sortTopicsByWeakness(input) !== input; })()`),
    true,
  )
})

test('sortTopicsByRecentError orders lastWrongAt desc with null last, then attempts and names', () => {
  const rows = [
    { subject: 'B', topic: 'x', totalAttempts: 2, accuracy: 0.5, firstAttemptAccuracy: 0.5, lastWrongAt: 100 },
    { subject: 'A', topic: 'z', totalAttempts: 5, accuracy: 0.5, firstAttemptAccuracy: 0.4, lastWrongAt: 100 },
    { subject: 'A', topic: 'a', totalAttempts: 5, accuracy: 0.5, firstAttemptAccuracy: 0.4, lastWrongAt: 300 },
    { subject: 'C', topic: 'n', totalAttempts: 10, accuracy: null, firstAttemptAccuracy: null, lastWrongAt: null },
    { subject: 'A', topic: 'b', totalAttempts: 10, accuracy: 0.2, firstAttemptAccuracy: null, lastWrongAt: 50 },
    { subject: 'A', topic: 'c', totalAttempts: 10, accuracy: 0.2, firstAttemptAccuracy: 0.8, lastWrongAt: 20 },
  ]
  const snapshot = json(rows)
  const sorted = runJson(`sortTopicsByRecentError(${json(rows)})`)
  assert.deepEqual(
    sorted.map((row) => `${row.subject}/${row.topic}`),
    ['A/a', 'A/z', 'B/x', 'A/b', 'A/c', 'C/n'],
  )
  assert.equal(json(rows), snapshot, 'input rows are not mutated or reordered')
  assert.equal(
    run(`(() => { const input = ${json(rows)}; return sortTopicsByRecentError(input) !== input; })()`),
    true,
  )
})

test('summarizeMisconceptions aggregates wrong attempts, distinct questions/decks and diagnosis labels', () => {
  const decks = [
    {
      id: 'd1',
      questions: [
        {
          id: 'q1',
          options: [
            { diagnosis: { id: 'm1', label: '符号错误', category: 'concept', knowledgeId: 'k1' } },
            { diagnosis: { id: 'm3', label: '忽略条件', category: 'logic', knowledgeId: 'k3' } },
          ],
        },
        {
          id: 'q2',
          options: [{ diagnosis: { id: 'm4', label: '只看结论', category: 'concept', knowledgeId: 'k4' } }],
        },
      ],
    },
    {
      id: 'd2',
      questions: [
        {
          id: 'q1',
          options: [{ diagnosis: { id: 'm1', label: '重复标签应忽略', category: 'other', knowledgeId: 'k9' } }],
        },
      ],
    },
    null,
    {
      questions: [
        null,
        {
          options: [
            null,
            { diagnosis: null },
            { diagnosis: { id: 5, label: 'bad' } },
            { diagnosis: { label: 'no id' } },
          ],
        },
      ],
    },
    {
      questions: [
        {
          options: [
            {
              diagnosis: [
                { id: 'm5', label: '多选漏选', category: 'multi', knowledgeId: 'k5' },
                null,
                { id: 'm6', label: '未被作答', category: 'x', knowledgeId: 'k6' },
              ],
            },
          ],
        },
      ],
    },
  ]
  const attempts = [
    makeAttempt({
      id: 'm1a', deckId: 'd1', questionId: 'q1', questionVersion: 'v1',
      submittedAt: 1000, isCorrect: false, misconceptionIds: ['m1'],
    }),
    makeAttempt({
      id: 'm1b', deckId: 'd1', questionId: 'q1', questionVersion: 'v2',
      submittedAt: 2000, isCorrect: false, misconceptionIds: ['m1', 'm1'],
    }),
    makeAttempt({
      id: 'm1c', deckId: 'd2', questionId: 'q1', questionVersion: 'v1',
      submittedAt: 3000, isCorrect: false, misconceptionIds: ['m1'],
    }),
    makeAttempt({
      id: 'm2a', deckId: 'd1', questionId: 'q2', questionVersion: 'v1',
      submittedAt: 4000, isCorrect: false, misconceptionIds: ['m2'],
    }),
    makeAttempt({
      id: 'm5a', deckId: 'd1', questionId: 'q1', questionVersion: 'v1',
      submittedAt: 5000, isCorrect: false, misconceptionIds: ['m5', 'm5'],
    }),
    makeAttempt({
      id: 'm7a', deckId: 'd2', questionId: 'q2', questionVersion: 'v1',
      submittedAt: 5000, isCorrect: false, misconceptionIds: ['m7'],
    }),
    // Correct attempts never count, even if they carry an id.
    makeAttempt({
      id: 'm3correct', deckId: 'd1', questionId: 'q3', questionVersion: 'v1',
      submittedAt: 9000, isCorrect: true, misconceptionIds: ['m3'],
    }),
    makeAttempt({
      id: 'm1correct', deckId: 'd1', questionId: 'q4', questionVersion: 'v1',
      submittedAt: 9500, isCorrect: true, misconceptionIds: ['m1'],
    }),
    // Free-form note text is not a misconception id.
    makeAttempt({
      id: 'echo', deckId: 'd1', questionId: 'q2', questionVersion: 'v1',
      submittedAt: 6000, isCorrect: false, misconceptionIds: [], note: 'm4',
    }),
  ]
  const attemptsSnapshot = json(attempts)
  const decksSnapshot = json(decks)
  const entries = runJson(`summarizeMisconceptions(${json(attempts)}, ${json(decks)})`)
  assert.deepEqual(entries, [
    {
      id: 'm1', label: '符号错误', category: 'concept', knowledgeId: 'k1',
      occurrences: 3, distinctQuestions: 2, distinctDecks: 2, lastOccurredAt: 3000,
      questionRefs: [
        { deckId: 'd1', questionId: 'q1' },
        { deckId: 'd2', questionId: 'q1' },
      ],
    },
    {
      id: 'm5', label: '多选漏选', category: 'multi', knowledgeId: 'k5',
      occurrences: 1, distinctQuestions: 1, distinctDecks: 1, lastOccurredAt: 5000,
      questionRefs: [{ deckId: 'd1', questionId: 'q1' }],
    },
    {
      id: 'm7', label: 'm7', category: null, knowledgeId: null,
      occurrences: 1, distinctQuestions: 1, distinctDecks: 1, lastOccurredAt: 5000,
      questionRefs: [{ deckId: 'd2', questionId: 'q2' }],
    },
    {
      id: 'm2', label: 'm2', category: null, knowledgeId: null,
      occurrences: 1, distinctQuestions: 1, distinctDecks: 1, lastOccurredAt: 4000,
      questionRefs: [{ deckId: 'd1', questionId: 'q2' }],
    },
  ])
  // m3/m4/m6 are either never on a wrong attempt or only in diagnosis metadata.
  assert.deepEqual(entries.map((entry) => entry.id), ['m1', 'm5', 'm7', 'm2'])
  assert.equal(json(attempts), attemptsSnapshot, 'input attempts are not mutated')
  assert.equal(json(decks), decksSnapshot, 'input decks are not mutated')

  // Without decks the id is the label fallback.
  const withoutDecks = runJson(`summarizeMisconceptions(${json(attempts)})`)
  assert.equal(withoutDecks[0].id, 'm1')
  assert.equal(withoutDecks[0].label, 'm1')
  assert.equal(withoutDecks[0].category, null)
  assert.equal(withoutDecks[0].knowledgeId, null)
})

test('multi-select false positives/negatives use exact set differences on wrong attempts', () => {
  const cases = [
    { id: 'c1', selected: [0, 2], correctAnswers: [0, 1] },
    { id: 'c2', selected: [0, 2], correctAnswers: [0, 1, 2] },
    { id: 'c3', selected: [0, 2], correctAnswers: [1, 3] },
    // correctAnswers has length 1, so this is a single-choice wrong attempt.
    { id: 'c4', selected: [0, 2], correctAnswers: [0] },
  ]
  const attempts = cases.map((item, index) => makeAttempt({
    id: item.id,
    questionId: item.id,
    selected: item.selected,
    correctAnswers: item.correctAnswers,
    isCorrect: false,
    submittedAt: 1000 + index,
  }))
  attempts.push(makeAttempt({
    id: 'c5', questionId: 'c5', selected: [0, 2], correctAnswers: [0, 2],
    isCorrect: true, submittedAt: 2000,
  }))

  const summary = runJson(`summarizeAttempts(${json(attempts)})`)
  assert.equal(summary.totalAttempts, 5)
  assert.equal(summary.correctAttempts, 1)
  assert.equal(summary.overallAccuracy, 0.2)
  assert.equal(summary.multiSelectWrongAttempts, 3)
  // c1: FP {2}=1, FN {1}=1; c2: FP 0, FN {1}=1; c3: FP {0,2}=2, FN {1,3}=2.
  assert.equal(summary.multiFalsePositives, 3)
  assert.equal(summary.multiFalseNegatives, 4)

  // One case at a time proves each contribution.
  const one = (selected, correctAnswers) => runJson(`summarizeAttempts(${json([
    makeAttempt({ id: 'x', questionId: 'x', selected, correctAnswers, isCorrect: false }),
  ])})`)
  const first = one([0, 2], [0, 1])
  assert.equal(first.multiFalsePositives, 1)
  assert.equal(first.multiFalseNegatives, 1)
  const second = one([0, 2], [0, 1, 2])
  assert.equal(second.multiFalsePositives, 0)
  assert.equal(second.multiFalseNegatives, 1)
  const third = one([0, 2], [1, 3])
  assert.equal(third.multiFalsePositives, 2)
  assert.equal(third.multiFalseNegatives, 2)
  const singleChoice = one([0, 2], [0])
  assert.equal(singleChoice.multiSelectWrongAttempts, 0)
  assert.equal(singleChoice.multiFalsePositives, 0)
  assert.equal(singleChoice.multiFalseNegatives, 0)
})

test('formatPercent freezes the one-decimal format and the dash for missing values', () => {
  assert.equal(run('formatPercent(null)'), '—')
  assert.equal(run('formatPercent(undefined)'), '—')
  assert.equal(run('formatPercent()'), '—')
  assert.equal(run('formatPercent(NaN)'), '—')
  assert.equal(run('formatPercent(Infinity)'), '—')
  assert.equal(run('formatPercent(-Infinity)'), '—')
  assert.equal(run('formatPercent(0)'), '0.0%')
  assert.equal(run('formatPercent(0.5)'), '50.0%')
  assert.equal(run('formatPercent(1)'), '100.0%')
  assert.equal(run('formatPercent(1 / 3)'), '33.3%')
  assert.equal(run('formatPercent(0.1234)'), '12.3%')
  assert.equal(run('formatPercent(-0.25)'), '-25.0%')
  assert.equal(run('formatPercent(0.9999)'), '100.0%')
})

test('buildLearningSummary returns honest no-data sections in both languages', () => {
  const zh = run("buildLearningSummary([], { now: 1700000000000, language: 'zh' })")
  assert.match(zh, /^# 个人学习摘要\n/)
  assert.ok(zh.includes('本地暂无学习记录'))
  assert.equal(/\d/.test(zh), false, 'the no-data summary contains no numeric metrics')
  assert.equal(zh.includes('|'), false, 'the no-data summary contains no table')
  assert.equal(zh.includes('## 练习概览'), false)

  const en = run("buildLearningSummary([], { now: 1700000000000, language: 'en' })")
  assert.match(en, /^# Personal learning summary\n/)
  assert.ok(en.includes('No local learning records yet'))
  assert.equal(/\d/.test(en), false)
  assert.equal(en.includes('|'), false)
  assert.equal(en.includes('## Practice overview'), false)

  // Unusable rows alone still count as no data.
  assert.equal(
    run(`buildLearningSummary([null, {}, { deckId: 'd', questionId: 'q', submittedAt: Infinity }], { now: 1, language: 'zh' })`),
    zh,
  )
})

test('buildLearningSummary zh includes real metrics, weak topics, misconceptions and the practice request', () => {
  const attempts = fixtureAttempts()
  const decks = fixtureDecks()
  const attemptsSnapshot = json(attempts)
  const decksSnapshot = json(decks)
  const now = Date.UTC(2026, 0, 2, 3, 4, 5)
  const text = run(`buildLearningSummary(${json(attempts)}, { now: ${now}, language: 'zh', decks: ${json(decks)} })`)

  assert.equal(text.startsWith('# 个人学习摘要\n'), true)
  assert.ok(text.includes('生成时间：2026-01-02 03:04 UTC'))
  assert.ok(text.includes('学科：数学、物理'))
  assert.ok(text.includes('## 练习概览'))
  assert.ok(text.includes('- 练习总次数：6'))
  assert.ok(text.includes('- 不同题目：5'))
  assert.ok(text.includes('- 总正确率：2/6（33.3%）'))
  assert.ok(text.includes('- 首次作答正确率：2/5（40.0%）'))
  assert.ok(text.includes('- 重做正确率：0/2（0.0%）'))
  assert.ok(text.includes('- 错题重练正确率：1/1（100.0%）'))
  assert.ok(text.includes('- 高置信度错误：2 次；高置信度错误率：2/3（66.7%）'))
  assert.ok(text.includes('## 薄弱知识点'))
  assert.ok(text.includes('## 重复出现的错误模式'))
  assert.ok(text.includes('## 下一步练习请求'))
  assert.ok(text.includes('变式题/迁移题'))
  assert.ok(text.includes('不要只是替换数字'))
  assert.ok(text.includes('反例'))
  for (const bad of ['NaN', 'undefined', 'null', '|']) {
    assert.equal(text.includes(bad), false, `the summary must not contain ${bad}`)
  }

  const weak = text.slice(
    text.indexOf('## 薄弱知识点') + '## 薄弱知识点'.length,
    text.indexOf('## 重复出现的错误模式'),
  ).trim().split('\n').filter((line) => line.startsWith('- '))
  assert.deepEqual(weak, [
    '- 数学 / 概率：作答 1 次，正确 0 次；首次正确率 0/1（0.0%）；总体正确率 0/1（0.0%）',
    '- 物理 / 代数：作答 1 次，正确 0 次；首次正确率 0/1（0.0%）；总体正确率 0/1（0.0%）',
    '- 物理 / 概率：作答 1 次，正确 0 次；首次正确率 0/1（0.0%）；总体正确率 0/1（0.0%）',
    '- 数学 / 代数：作答 3 次，正确 2 次；首次正确率 2/2（100.0%）；总体正确率 2/3（66.7%）',
  ])
  const misconceptions = text.slice(
    text.indexOf('## 重复出现的错误模式') + '## 重复出现的错误模式'.length,
    text.indexOf('## 下一步练习请求'),
  ).trim().split('\n').filter((line) => line.startsWith('- '))
  assert.deepEqual(misconceptions, [
    '- m2：出现 2 次，涉及 2 道题、2 套题集',
    '- 符号错误：出现 2 次，涉及 2 道题、1 套题集',
  ])

  assert.equal(text.length <= 4000, true)
  assert.equal(json(attempts), attemptsSnapshot, 'input attempts are not mutated')
  assert.equal(json(decks), decksSnapshot, 'input decks are not mutated')
  assert.equal(
    text,
    run(`buildLearningSummary(${json(attempts)}, { now: ${now}, language: 'zh', decks: ${json(decks)} })`),
    'the summary is deterministic for fixed now and input',
  )
})

test('buildLearningSummary en uses the same numbers and English framing', () => {
  const attempts = fixtureAttempts()
  const decks = fixtureDecks()
  const now = Date.UTC(2026, 0, 2, 3, 4, 5)
  const text = run(`buildLearningSummary(${json(attempts)}, { now: ${now}, language: 'en', decks: ${json(decks)} })`)

  assert.equal(text.startsWith('# Personal learning summary\n'), true)
  assert.ok(text.includes('Generated at: 2026-01-02 03:04 UTC'))
  assert.ok(text.includes('Subjects: 数学, 物理'))
  assert.ok(text.includes('## Practice overview'))
  assert.ok(text.includes('- Total attempts: 6'))
  assert.ok(text.includes('- Unique questions: 5'))
  assert.ok(text.includes('- Overall accuracy: 2/6 (33.3%)'))
  assert.ok(text.includes('- First-attempt accuracy: 2/5 (40.0%)'))
  assert.ok(text.includes('- Retry accuracy: 0/2 (0.0%)'))
  assert.ok(text.includes('- Review accuracy: 1/1 (100.0%)'))
  assert.ok(text.includes('- High-confidence errors: 2; high-confidence error rate: 2/3 (66.7%)'))
  assert.ok(text.includes('## Weak topics'))
  assert.ok(text.includes('## Repeated misconceptions'))
  assert.ok(text.includes('## Next practice request'))
  assert.ok(text.includes('variant/transfer question set'))
  assert.ok(text.includes('merely substitute numbers'))
  assert.ok(text.includes('counterexamples'))
  assert.equal(text.includes('## 练习概览'), false)

  const weak = text.slice(
    text.indexOf('## Weak topics') + '## Weak topics'.length,
    text.indexOf('## Repeated misconceptions'),
  ).trim().split('\n').filter((line) => line.startsWith('- '))
  assert.deepEqual(weak, [
    '- 数学 / 概率: 1 attempt, 0 correct; first-attempt accuracy 0/1 (0.0%); overall accuracy 0/1 (0.0%)',
    '- 物理 / 代数: 1 attempt, 0 correct; first-attempt accuracy 0/1 (0.0%); overall accuracy 0/1 (0.0%)',
    '- 物理 / 概率: 1 attempt, 0 correct; first-attempt accuracy 0/1 (0.0%); overall accuracy 0/1 (0.0%)',
    '- 数学 / 代数: 3 attempts, 2 correct; first-attempt accuracy 2/2 (100.0%); overall accuracy 2/3 (66.7%)',
  ])
  const misconceptions = text.slice(
    text.indexOf('## Repeated misconceptions') + '## Repeated misconceptions'.length,
    text.indexOf('## Next practice request'),
  ).trim().split('\n').filter((line) => line.startsWith('- '))
  assert.deepEqual(misconceptions, [
    '- m2: 2 occurrences across 2 questions and 2 decks',
    '- 符号错误: 2 occurrences across 2 questions and 1 deck',
  ])
})

test('buildLearningSummary reports missing retry/review denominators, untagged fields and neutral empty sections', () => {
  const attempts = [
    makeAttempt({
      id: 'only', questionId: 'q-only', subject: '', topic: '',
      submittedAt: 1234, isCorrect: false, confidence: null, mode: 'practice',
    }),
  ]
  const zh = run(`buildLearningSummary(${json(attempts)}, { now: ${Date.UTC(2026, 0, 2, 3, 4, 5)}, language: 'zh' })`)
  assert.ok(zh.includes('学科：未分类'))
  assert.ok(zh.includes('- 重做正确率：暂无'))
  assert.ok(zh.includes('- 错题重练正确率：暂无'))
  assert.ok(zh.includes('- 高置信度错误：0 次；高置信度错误率：0/0（—）'))
  assert.ok(zh.includes('暂无重复出现的错误模式记录。'))
  assert.ok(zh.includes('- 未分类 / 未标注知识点：作答 1 次，正确 0 次；首次正确率 0/1（0.0%）；总体正确率 0/1（0.0%）'))

  const en = run(`buildLearningSummary(${json(attempts)}, { now: ${Date.UTC(2026, 0, 2, 3, 4, 5)}, language: 'en' })`)
  assert.ok(en.includes('Subjects: untagged'))
  assert.ok(en.includes('- Retry accuracy: n/a'))
  assert.ok(en.includes('- Review accuracy: n/a'))
  assert.ok(en.includes('- High-confidence errors: 0; high-confidence error rate: 0/0 (—)'))
  assert.ok(en.includes('No repeated misconception patterns recorded.'))
  assert.ok(en.includes('- untagged / untagged: 1 attempt, 0 correct; first-attempt accuracy 0/1 (0.0%); overall accuracy 0/1 (0.0%)'))

  // All-correct attempts produce a neutral weak-topic line, never a mastery claim.
  const allCorrect = [
    makeAttempt({ id: 'perfect', questionId: 'q-perfect', submittedAt: 4321, isCorrect: true }),
  ]
  const zhPerfect = run(`buildLearningSummary(${json(allCorrect)}, { now: ${Date.UTC(2026, 0, 2, 3, 4, 5)}, language: 'zh' })`)
  assert.ok(zhPerfect.includes('暂无明确薄弱知识点记录。'))
  assert.equal(/掌握|mastered|mastery/i.test(zhPerfect), false)
  const enPerfect = run(`buildLearningSummary(${json(allCorrect)}, { now: ${Date.UTC(2026, 0, 2, 3, 4, 5)}, language: 'en' })`)
  assert.ok(enPerfect.includes('No clear weak topics recorded.'))
  assert.equal(/掌握|mastered|mastery/i.test(enPerfect), false)
})

test('buildLearningSummary caps weak topics and misconceptions at five', () => {
  const attempts = []
  for (let index = 1; index <= 6; index++) {
    attempts.push(makeAttempt({
      id: `many-${index}`,
      deckId: 'd-many',
      questionId: `q-${index}`,
      subject: '数学',
      topic: `T${index}`,
      submittedAt: 1000 + index,
      isCorrect: false,
      mode: 'practice',
      misconceptionIds: [`m${index}`],
    }))
  }
  const text = run(`buildLearningSummary(${json(attempts)}, { now: ${Date.UTC(2026, 0, 2, 3, 4, 5)}, language: 'en' })`)
  const section = (start, end) => text.slice(
    text.indexOf(start) + start.length,
    text.indexOf(end),
  ).trim().split('\n').filter((line) => line.startsWith('- '))
  const weak = section('## Weak topics', '## Repeated misconceptions')
  assert.equal(weak.length, 5)
  assert.equal(weak.some((line) => line.includes('T6')), false)
  const misconceptions = section('## Repeated misconceptions', '## Next practice request')
  assert.equal(misconceptions.length, 5)
  assert.equal(misconceptions.some((line) => line.startsWith('- m1:')), false)
  assert.equal(misconceptions[0].startsWith('- m6:'), true)
})

test('buildLearningSummary truncates at a line boundary with a language-specific note', () => {
  const attempts = []
  for (let index = 0; index < 80; index++) {
    const subject = `${String(index).padStart(3, '0')}-${'s'.repeat(95)}`
    attempts.push(makeAttempt({
      id: `long-${index}`,
      deckId: `deck-${index}`,
      questionId: `q-${index}`,
      subject,
      topic: 'T',
      submittedAt: 2000 + index,
      isCorrect: true,
      mode: 'practice',
    }))
  }
  const now = Date.UTC(2026, 0, 2, 3, 4, 5)
  const zh = run(`buildLearningSummary(${json(attempts)}, { now: ${now}, language: 'zh' })`)
  assert.equal(zh.length <= 4000, true)
  assert.ok(zh.startsWith('# 个人学习摘要\n'))
  assert.ok(zh.endsWith('摘要因长度限制已截断。'))
  assert.equal(zh.includes('NaN'), false)

  const en = run(`buildLearningSummary(${json(attempts)}, { now: ${now}, language: 'en' })`)
  assert.equal(en.length <= 4000, true)
  assert.ok(en.endsWith('Summary truncated: it exceeded the length limit.'))

  // The note is appended only after a complete line (a blank line precedes it),
  // so no generated bullet or heading is cut in half.
  const zhNote = '摘要因长度限制已截断。'
  const enNote = 'Summary truncated: it exceeded the length limit.'
  assert.equal(zh.slice(0, zh.length - zhNote.length).endsWith('\n\n'), true)
  assert.equal(en.slice(0, en.length - enNote.length).endsWith('\n\n'), true)
})

test('a 5000-attempt fixture stays deterministic and internally consistent', () => {
  const base = 1_700_000_000_000
  const attempts = []
  const counts = {
    correct: 0, retry: 0, retryCorrect: 0, review: 0, reviewCorrect: 0,
    high: 0, highErrors: 0, level: [0, 0, 0, 0], levelCorrect: [0, 0, 0, 0],
  }
  for (let index = 0; index < 5000; index++) {
    const isCorrect = index % 4 !== 0
    const mode = ['practice', 'retry', 'review', 'transfer'][index % 4]
    const confidence = index % 5 === 0 ? 4 : index % 5 === 1 ? 3 : null
    if (isCorrect) counts.correct++
    if (mode === 'retry') {
      counts.retry++
      if (isCorrect) counts.retryCorrect++
    }
    if (mode === 'review') {
      counts.review++
      if (isCorrect) counts.reviewCorrect++
    }
    if (confidence !== null) {
      counts.high++
      if (!isCorrect) counts.highErrors++
      counts.level[confidence - 1]++
      if (isCorrect) counts.levelCorrect[confidence - 1]++
    }
    attempts.push(makeAttempt({
      id: `L${index}`,
      deckId: `deck-${index % 7}`,
      questionId: `q-${index}`,
      questionVersion: 'v1',
      subject: ['数学', '物理', '化学'][index % 3],
      topic: `T${index % 20}`,
      selected: isCorrect ? [0] : [1],
      correctAnswers: [0],
      isCorrect,
      confidence,
      submittedAt: base + index,
      attemptNumber: (index % 3) + 1,
      mode,
      misconceptionIds: !isCorrect && index % 10 === 0 ? ['m1'] : [],
    }))
  }

  const now = base + 5000
  const result = runJson(`(() => {
    const attempts = ${json(attempts)};
    return {
      summary: summarizeAttempts(attempts),
      confidence: summarizeConfidence(attempts),
      topics: groupAttemptsByTopic(attempts),
      firstCount: firstAttempts(attempts).length,
      markdown: buildLearningSummary(attempts, { now: ${now}, language: 'zh' }),
      markdownAgain: buildLearningSummary(attempts, { now: ${now}, language: 'zh' }),
    };
  })()`)

  const { summary, confidence, topics } = result
  assert.equal(summary.totalAttempts, 5000)
  assert.equal(summary.uniqueQuestions, 5000)
  assert.equal(summary.correctAttempts, counts.correct)
  assert.equal(summary.overallAccuracy, counts.correct / 5000)
  assert.equal(summary.firstAttemptCount, 5000)
  assert.equal(summary.firstAttemptCorrect, counts.correct)
  assert.equal(summary.retryAttempts, counts.retry)
  assert.equal(summary.retryCorrect, counts.retryCorrect)
  assert.equal(summary.reviewAttempts, counts.review)
  assert.equal(summary.reviewCorrect, counts.reviewCorrect)
  assert.equal(summary.highConfidenceAttempts, counts.high)
  assert.equal(summary.highConfidenceErrors, counts.highErrors)
  assert.equal(summary.multiSelectWrongAttempts, 0)
  assert.equal(summary.multiFalsePositives, 0)
  assert.equal(summary.multiFalseNegatives, 0)
  assert.equal(summary.lastPracticedAt, base + 4999)
  assert.equal(result.firstCount, 5000)

  assert.equal(confidence.totalAttempts, 5000)
  assert.equal(confidence.labeledAttempts, counts.high)
  assert.equal(confidence.unlabeledAttempts, 5000 - counts.high)
  assert.equal(confidence.highConfidenceAttempts, counts.high)
  assert.equal(confidence.highConfidenceErrors, counts.highErrors)
  assert.equal(confidence.highConfidenceErrorRate, counts.highErrors / counts.high)
  for (const level of confidence.levels) {
    assert.equal(level.totalAttempts, counts.level[level.confidence - 1])
    assert.equal(level.correctAttempts, counts.levelCorrect[level.confidence - 1])
    assert.equal(level.wrongAttempts, level.totalAttempts - level.correctAttempts)
    assert.equal(level.accuracy, level.totalAttempts > 0 ? level.correctAttempts / level.totalAttempts : null)
  }
  assert.equal(topics.reduce((sum, row) => sum + row.totalAttempts, 0), 5000)
  assert.equal(topics.every((row) => row.subject === '数学' || row.subject === '物理' || row.subject === '化学'), true)
  assert.equal(topics.reduce((sum, row) => sum + row.uniqueQuestions, 0), 5000)
  assert.equal(result.markdown, result.markdownAgain)
  assert.equal(result.markdown.length <= 4000, true)
  assert.equal(result.markdown.includes('NaN'), false)
  assert.equal(JSON.stringify(result).includes('NaN'), false)
})

test('a period view keeps first-attempt identity global and counts only first events inside the period', () => {
  const now = 100 * DAY
  const oldCorrect = makeAttempt({
    id: 'period-old', questionId: 'q-period', submittedAt: now - 10 * DAY, isCorrect: true,
    selected: [0], correctAnswers: [0], confidence: 4,
  })
  const recentWrong = makeAttempt({
    id: 'period-recent', questionId: 'q-period', submittedAt: now - DAY, isCorrect: false,
    selected: [1], correctAnswers: [0], confidence: 3, misconceptionIds: ['m-period'],
  })
  const recentFirst = makeAttempt({
    id: 'period-new', questionId: 'q-new', submittedAt: now - DAY, isCorrect: true,
    selected: [0], correctAnswers: [0],
  })
  const full = [oldCorrect, recentWrong, recentFirst]
  const period = runJson(`filterAttemptsByPeriod(${json(full)}, '7d', ${now})`)
  assert.equal(period.length, 2)

  const summary = runJson(`summarizeAttempts(${json(period)}, { firstSource: ${json(full)} })`)
  assert.equal(summary.totalAttempts, 2)
  assert.equal(summary.correctAttempts, 1)
  assert.equal(summary.firstAttemptCount, 1, 'q-period first attempt is outside the window')
  assert.equal(summary.firstAttemptCorrect, 1)
  assert.equal(summary.firstAttemptAccuracy, 1)

  // Without the global source, the recent wrong retry would be misidentified
  // as the first attempt (the bug this option prevents).
  const localOnly = runJson(`summarizeAttempts(${json(period)})`)
  assert.equal(localOnly.firstAttemptCount, 2)
  assert.equal(localOnly.firstAttemptCorrect, 1)

  const rows = runJson(`groupAttemptsByTopic(${json(period)}, { firstSource: ${json(full)} })`)
  const row = rows.find((entry) => entry.topic === '代数')
  assert.ok(row)
  assert.equal(row.firstAttemptCount, 1)
  assert.equal(row.firstAttemptCorrect, 1)
})

test('the copied learning summary honors period and periodLabel while keeping global first attempts', () => {
  const now = 100 * DAY
  const full = [
    makeAttempt({
      id: 'sum-old', questionId: 'q-sum', submittedAt: now - 10 * DAY,
      isCorrect: true, selected: [0], correctAnswers: [0],
    }),
    makeAttempt({
      id: 'sum-recent', questionId: 'q-sum', submittedAt: now - DAY,
      isCorrect: false, selected: [1], correctAnswers: [0],
    }),
  ]
  const seven = run(`buildLearningSummary(${json(full)}, {
    now: ${now}, language: 'zh', period: '7d', periodLabel: '近 7 天',
  })`)
  assert.ok(seven.includes('统计周期：近 7 天'))
  assert.ok(seven.includes('- 练习总次数：1'))
  assert.ok(seven.includes('- 总正确率：0/1（0.0%）'))
  assert.ok(seven.includes('- 首次作答正确率：0/0（—）'))
  assert.equal(seven.includes('统计周期：全部'), false)

  const all = run(`buildLearningSummary(${json(full)}, {
    now: ${now}, language: 'zh', period: 'all', periodLabel: '全部',
  })`)
  assert.ok(all.includes('统计周期：全部'))
  assert.ok(all.includes('- 练习总次数：2'))
  assert.ok(all.includes('- 首次作答正确率：1/1（100.0%）'))

  const emptyPeriod = run(`buildLearningSummary(${json(full)}, {
    now: ${now}, language: 'en', period: '30d', periodLabel: 'Last 30 days',
  })`)
  // Both events are older than 30 days only in a separate fixture; here they
  // are inside 30 days, so check the empty-period path with only the old one.
  assert.ok(emptyPeriod.includes('Period: Last 30 days'))
  const outside = run(`buildLearningSummary(${json([full[0]])}, {
    now: ${now}, language: 'en', period: '7d', periodLabel: 'Last 7 days',
  })`)
  assert.ok(outside.includes('No local learning records in the selected period'))
  assert.ok(outside.includes('Period: Last 7 days'))
})
