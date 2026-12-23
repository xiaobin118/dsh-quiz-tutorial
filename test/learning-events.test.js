import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadClient, memoryStorage, NOW, HISTORY_KEY, HISTORY_BACKUP_KEY, ROOT } from './learning-helpers.mjs'

const client = loadClient()
const readSource = (relative) => readFileSync(join(ROOT, relative), 'utf8')
const read = (memory) => client.callJson('readHistory', memory.storage)
const store = (events) => JSON.stringify({ schemaVersion: 2, events })
const rawEvents = (memory) => JSON.parse(memory.peek(HISTORY_KEY)).events

const payload = (overrides = {}) => ({
  deckId: 'deck-a',
  questionId: 'q1',
  questionVersion: 'qfv1:0123456789abcdef',
  topic: '梯度下降',
  selected: [0],
  correctAnswers: [0],
  isCorrect: true,
  confidence: null,
  mode: 'practice',
  attemptNumber: 1,
  explanationViewedBefore: false,
  misconceptionIds: [],
  ...overrides,
})

function quizEvent(overrides = {}, payloadOverrides = {}) {
  return {
    id: 'att-1',
    schemaVersion: 1,
    source: 'quiz',
    type: 'quiz.attempt',
    timestamp: 1_000_000,
    subject: '机器学习',
    knowledgeIds: [],
    payload: payload(payloadOverrides),
    ...overrides,
  }
}

function flatAttempt(overrides = {}) {
  return {
    schemaVersion: 1,
    id: 'att-new',
    deckId: 'deck-a',
    questionId: 'q1',
    questionVersion: 'qfv1:0123456789abcdef',
    subject: '机器学习',
    topic: '梯度下降',
    knowledgeIds: [],
    selected: [0],
    correctAnswers: [0],
    isCorrect: true,
    confidence: null,
    submittedAt: 1_500_000,
    attemptNumber: 1,
    mode: 'practice',
    explanationViewedBefore: false,
    misconceptionIds: [],
    ...overrides,
  }
}

function opaque(id, overrides = {}) {
  return {
    id,
    schemaVersion: 1,
    source: 'reading',
    type: 'reading.finished',
    timestamp: 1_100_000,
    subject: '机器学习',
    knowledgeIds: ['ml.kmeans'],
    payload: { isCorrect: true, deckId: 'deck-a', secret: 'not-a-quiz-row' },
    ...overrides,
  }
}

function futureEvent(id, overrides = {}) {
  return {
    id,
    schemaVersion: 2,
    source: 'quiz',
    type: 'quiz.attempt',
    payload: payload({ deckId: 'deck-a' }),
    futureField: { keep: true },
    ...overrides,
  }
}

function seeded(events, raw = store(events)) {
  const memory = memoryStorage()
  memory.seed(HISTORY_KEY, raw)
  return memory
}

function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object') return textOf(node.children)
  return ''
}

test('only the exact quiz source/type/version envelope is projected; other sources, types and future versions stay opaque', () => {
  const valid = quizEvent({ id: 'q-valid', knowledgeIds: [] })
  const otherSource = quizEvent({ id: 'foreign-source', source: 'teacher' })
  const otherType = quizEvent({ id: 'foreign-type', type: 'quiz.preview' })
  const future = futureEvent('future-quiz')
  const futureWithoutV1Fields = { id: 'future-min', schemaVersion: 9, source: 'quiz', type: 'quiz.attempt', payload: { isCorrect: true } }
  const memory = seeded([valid, otherSource, otherType, future, futureWithoutV1Fields])
  const result = read(memory)

  assert.equal(result.status, 'ok')
  assert.deepEqual(result.attempts.map((attempt) => attempt.id), ['q-valid'], 'only the exact known event is an attempt')
  assert.deepEqual(result.attempts[0], {
    schemaVersion: 1,
    id: 'q-valid',
    deckId: 'deck-a',
    questionId: 'q1',
    questionVersion: 'qfv1:0123456789abcdef',
    subject: '机器学习',
    topic: '梯度下降',
    knowledgeIds: [],
    selected: [0],
    correctAnswers: [0],
    isCorrect: true,
    confidence: null,
    submittedAt: 1_000_000,
    attemptNumber: 1,
    mode: 'practice',
    explanationViewedBefore: false,
    misconceptionIds: [],
  })
  assert.equal(result.unrecognizedEvents, 4)
  assert.equal(result.invalidQuizEvents, 0)
  assert.equal(result.legacy, false)
  assert.deepEqual(result.events.map((event) => event.id), ['q-valid', 'foreign-source', 'foreign-type', 'future-quiz', 'future-min'])
  assert.deepEqual(result.events.slice(1), [otherSource, otherType, future, futureWithoutV1Fields])
})

test('known quiz events with missing/non-boolean isCorrect or non-strict fields are quarantined, not dropped', () => {
  const missing = quizEvent({ id: 'missing-is-correct' })
  delete missing.payload.isCorrect
  const nonBoolean = quizEvent({ id: 'string-is-correct' }, { isCorrect: 'true' })
  const inconsistent = quizEvent({ id: 'inconsistent' }, { isCorrect: false })
  const extraPayload = quizEvent({ id: 'extra-payload' }, { extra: 'not allowed' })
  const missingTopic = quizEvent({ id: 'missing-topic' })
  delete missingTopic.payload.topic
  const extraEnvelope = quizEvent({ id: 'extra-envelope', note: 'not allowed' })
  const original = [missing, nonBoolean, inconsistent, extraPayload, missingTopic, extraEnvelope]
  const memory = seeded(original)
  const result = read(memory)
  assert.deepEqual(result.attempts, [])
  assert.equal(result.invalidQuizEvents, original.length)
  assert.equal(result.unrecognizedEvents, 0)
  assert.equal(result.dropped, 0)
  assert.equal(result.events.length, original.length)
  assert.deepEqual(result.events, original)
})

test('base-malformed entries are dropped while duplicate ids are first-wins across all event types', () => {
  const baseMalformed = { id: 'too-bare', schemaVersion: 1, source: 'reading', type: 'reading.finished', payload: {} }
  // Unknown first, quiz second: the quiz event loses the id and is never projected.
  const unknownFirst = opaque('shared-id', { type: 'reading.old' })
  const quizSecond = quizEvent({ id: 'shared-id' })
  const first = read(seeded([unknownFirst, quizSecond, baseMalformed]))
  assert.deepEqual(first.attempts, [])
  assert.equal(first.duplicates, 1)
  assert.equal(first.dropped, 1)
  assert.equal(first.unrecognizedEvents, 1)
  assert.equal(first.events.length, 1)
  assert.deepEqual(first.events[0], unknownFirst)

  // Quiz first, unknown second: the valid quiz remains, the unknown duplicate is lost.
  const quizFirst = quizEvent({ id: 'shared-id-2' })
  const unknownSecond = opaque('shared-id-2')
  const second = read(seeded([quizFirst, unknownSecond, baseMalformed]))
  assert.deepEqual(second.attempts.map((attempt) => attempt.id), ['shared-id-2'])
  assert.equal(second.duplicates, 1)
  assert.equal(second.dropped, 1)
  assert.equal(second.unrecognizedEvents, 0)
  assert.deepEqual(second.events, [quizFirst])
})

test('topic-only attempts are valid, stable knowledge ids stay separate from labels, and event ids stay stable', () => {
  const topicOnly = quizEvent({ id: 'topic-only', knowledgeIds: [] })
  const withIds = quizEvent({ id: 'with-ids', knowledgeIds: ['ml.kmeans', 'os.mutex'], subject: '操作系统' })
  const memory = seeded([topicOnly, withIds])
  const result = read(memory)
  assert.deepEqual(result.attempts.map((attempt) => attempt.id), ['topic-only', 'with-ids'])
  assert.deepEqual(result.attempts[0].knowledgeIds, [])
  assert.deepEqual(result.attempts[1].knowledgeIds, ['ml.kmeans', 'os.mutex'])
  assert.equal(result.attempts[0].topic, '梯度下降')
  assert.deepEqual(result.events.map((event) => event.id), ['topic-only', 'with-ids'])

  const appended = client.callJson('appendAttempt', flatAttempt({ id: 'added', knowledgeIds: ['x', ' x ', 'y'] }), { storage: memory.storage })
  assert.equal(appended.ok, true)
  const after = read(memory)
  assert.ok(after.attempts.some((attempt) => attempt.id === 'topic-only' && attempt.knowledgeIds.length === 0))
  assert.deepEqual(after.attempts.find((attempt) => attempt.id === 'added').knowledgeIds, ['x', 'y'])
  assert.ok(after.events.some((event) => event.id === 'with-ids'))
})

test('non-canonical known quiz payloads are quarantined raw rather than silently rewritten', () => {
  const cases = [
    quizEvent({ id: 'bad-confidence' }, { confidence: 5 }),
    quizEvent({ id: 'bad-confidence-type' }, { confidence: '3' }),
    quizEvent({ id: 'bad-topic' }, { topic: 123 }),
    quizEvent({ id: 'bad-attempt-number' }, { attemptNumber: 0 }),
    quizEvent({ id: 'bad-explanation' }, { explanationViewedBefore: 'yes' }),
    quizEvent({ id: 'bad-selected' }, { selected: [0, 0] }),
    quizEvent({ id: 'bad-correct-order' }, { correctAnswers: [1, 0], isCorrect: false }),
    quizEvent({ id: 'bad-aligned' }, { correctAnswers: [1, 0], isCorrect: true }),
    quizEvent({ id: 'bad-knowledge-ids', knowledgeIds: [' ml.kmeans ', 'ml.kmeans'] }),
    quizEvent({ id: 'padded-id', subject: ' 机器学习 ' }),
    quizEvent({ id: 'bad-optional-startedAt' }, { startedAt: 1_000_001 }),
    quizEvent({ id: 'started-without-duration' }, { startedAt: 900_000 }),
    quizEvent({ id: 'fractional-timestamp' }, { timestamp: 1_000_000.5 }),
    quizEvent({ id: 'empty-variant' }, { variantFamilyId: '' }),
    quizEvent({ id: 'bad-misconceptions' }, { misconceptionIds: ['ok', 4] }),
  ]
  const timedControl = quizEvent({ id: 'timed-control' }, { startedAt: 900_000, activeDurationMs: 100_000 })
  const original = [quizEvent({ id: 'canonical-control' }), timedControl, ...cases]
  const memory = seeded(original)
  const result = read(memory)
  assert.deepEqual(result.attempts.map((attempt) => attempt.id), ['canonical-control', 'timed-control'])
  assert.equal(result.invalidQuizEvents, cases.length)
  assert.equal(result.dropped, 0)
  assert.equal(result.unrecognizedEvents, 0)
  assert.equal(result.events.length, original.length)
  assert.deepEqual(result.events, original, 'quarantined raw events are not rewritten')

  // Tolerant normalization still applies to appended caller input and to the
  // legacy flat store; only stored known events are strict.
  const appended = client.callJson('appendAttempt', flatAttempt({ id: 'append-tolerant', confidence: 5, topic: 123 }), { storage: memory.storage })
  assert.equal(appended.ok, true)
  const after = read(memory)
  const added = after.attempts.find((attempt) => attempt.id === 'append-tolerant')
  assert.equal(added.confidence, null)
  assert.equal(added.topic, '')
  assert.equal(after.invalidQuizEvents, cases.length, 'new canonical event is valid; existing malformed events stay quarantined')
})

test('append repairs a partially valid store, backs up raw bytes, and preserves unknown, future and quarantined events', () => {
  const valid = quizEvent({ id: 'valid-old' })
  const unknown = opaque('unknown-1')
  const future = futureEvent('future-1')
  const quarantined = quizEvent({ id: 'quarantine-1' })
  delete quarantined.payload.isCorrect
  const malformed = { id: 'base-bad', schemaVersion: 1, source: 'reading', type: 'reading.finished', payload: {} }
  const raw = store([valid, unknown, future, quarantined, malformed])
  const memory = seeded(null, raw)

  const result = client.callJson('appendAttempt', flatAttempt({ id: 'new-1' }), { storage: memory.storage })
  assert.equal(result.ok, true)
  assert.equal(result.backup, true)
  assert.equal(result.recovered, true)
  assert.equal(result.pruned, 0)
  assert.equal('migrated' in result, false)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), raw, 'backup gets the exact pre-repair bytes')
  const active = rawEvents(memory)
  assert.deepEqual(active.map((event) => event.id), ['valid-old', 'unknown-1', 'future-1', 'quarantine-1', 'new-1'])
  assert.deepEqual(active[1], unknown)
  assert.deepEqual(active[2], future)
  assert.deepEqual(active[3], quarantined)
  assert.equal(active.some((event) => event.id === 'base-bad'), false)
  const after = read(memory)
  assert.deepEqual(after.attempts.map((attempt) => attempt.id), ['valid-old', 'new-1'])
  assert.equal(after.invalidQuizEvents, 1)
  assert.equal(after.unrecognizedEvents, 2)
  assert.equal(after.dropped, 0)
})

test('count caps include all events but pruning removes only the oldest valid quiz attempts', () => {
  const u1 = opaque('opaque-1')
  const u2 = opaque('opaque-2', { payload: { isCorrect: false, deckId: 'deck-a' } })
  const q1 = quizEvent({ id: 'q-old-1' })
  const q2 = quizEvent({ id: 'q-old-2' })
  const q3 = quizEvent({ id: 'q-old-3' })
  const memory = seeded([u1, u2, q1, q2, q3])
  const result = client.callJson('appendAttempt', flatAttempt({ id: 'q-new' }), {
    storage: memory.storage,
    maxAttempts: 3,
  })
  assert.equal(result.ok, true)
  assert.equal(result.pruned, 3)
  assert.equal(result.backup, false)
  assert.deepEqual(rawEvents(memory).map((event) => event.id), ['opaque-1', 'opaque-2', 'q-new'])
  assert.deepEqual(rawEvents(memory).slice(0, 2), [u1, u2])
  assert.deepEqual(read(memory).attempts.map((attempt) => attempt.id), ['q-new'])
})

test('byte caps count opaque events and prune only valid quiz attempts', () => {
  const opaqueEvent = opaque('opaque-bytes')
  const oldQuiz = quizEvent({ id: 'q-bytes-old' })
  const newAttempt = flatAttempt({ id: 'q-bytes-new' })
  const newEvent = client.callJson('toQuizAttemptEvent', newAttempt)
  const target = Buffer.byteLength(client.call('serializeLearningStore', [opaqueEvent, newEvent]))
  const memory = seeded([opaqueEvent, oldQuiz])
  const result = client.callJson('appendAttempt', newAttempt, {
    storage: memory.storage,
    maxBytes: target,
  })
  assert.equal(result.ok, true)
  assert.equal(result.pruned, 1)
  assert.deepEqual(rawEvents(memory).map((event) => event.id), ['opaque-bytes', 'q-bytes-new'])
  assert.deepEqual(rawEvents(memory)[0], opaqueEvent)
})

test('an opaque-only event list that cannot fit fails too-large without a write or backup', () => {
  const unknown = opaque('opaque-too-large')
  const raw = store([unknown])
  const memory = seeded(null, raw)
  const before = memory.stats.writes
  const result = client.callJson('appendAttempt', flatAttempt({ id: 'new-too-large' }), {
    storage: memory.storage,
    maxBytes: 1,
  })
  assert.deepEqual(result, { ok: false, code: 'too-large' })
  assert.equal(memory.peek(HISTORY_KEY), raw)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
  assert.equal(memory.stats.writes, before)
  assert.deepEqual(rawEvents(memory), [unknown])
})

test('quota fallback keeps every opaque event plus the newest ceil(n/2) quiz attempts', () => {
  const u1 = opaque('opaque-quota-1')
  const u2 = opaque('opaque-quota-2')
  const q1 = quizEvent({ id: 'q-quota-1' })
  const q2 = quizEvent({ id: 'q-quota-2' })
  const q3 = quizEvent({ id: 'q-quota-3' })
  const memory = seeded([u1, u2, q1, q2, q3])
  let activeWrites = 0
  memory.failures.failWrite = (key) => {
    if (key !== HISTORY_KEY) return null
    activeWrites += 1
    if (activeWrites === 1) {
      const error = new Error('quota exceeded')
      error.name = 'QuotaExceededError'
      return error
    }
    return null
  }
  const result = client.callJson('appendAttempt', flatAttempt({ id: 'q-quota-new' }), { storage: memory.storage })
  assert.equal(result.ok, true)
  assert.equal(result.quotaRetry, true)
  assert.equal(result.pruned, 2)
  assert.equal(result.backup, false)
  assert.deepEqual(rawEvents(memory).map((event) => event.id), [
    'opaque-quota-1', 'opaque-quota-2', 'q-quota-3', 'q-quota-new',
  ])
  assert.deepEqual(rawEvents(memory).slice(0, 2), [u1, u2])
  assert.deepEqual(result.attempts.map((attempt) => attempt.id), ['q-quota-3', 'q-quota-new'])
})

test('deck purge removes only readable matching quiz payloads and preserves unknown, future and unrelated attempts', () => {
  const target = quizEvent({ id: 'deck-a-1' })
  const keepDeckB = quizEvent({ id: 'deck-b-1' }, { deckId: 'deck-b' })
  const unknown = opaque('unknown-deck-a', { payload: { deckId: 'deck-a', isCorrect: true } })
  const future = futureEvent('future-deck-a', { payload: payload({ deckId: 'deck-a' }) })
  const quarantined = quizEvent({ id: 'quarantine-deck-a' })
  quarantined.payload = { deckId: 'deck-a', questionId: 'q1', selected: [0], correctAnswers: [0] }
  const malformed = { id: 'malformed', schemaVersion: 1, source: 'reading', payload: {} }
  const raw = store([target, keepDeckB, unknown, future, quarantined, malformed])
  const memory = seeded(null, raw)
  const result = client.callJson('purgeDeckHistory', 'deck-a', memory.storage)
  assert.equal(result.ok, true)
  assert.equal(result.removed, 2, 'valid and quarantined readable quiz payloads for deck-a are removed')
  assert.equal(result.backup, true)
  assert.equal(result.recovered, true)
  assert.equal('migrated' in result, false)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), raw)
  const active = rawEvents(memory)
  assert.deepEqual(active.map((event) => event.id), ['deck-b-1', 'unknown-deck-a', 'future-deck-a'])
  assert.deepEqual(active.slice(1), [unknown, future])
  assert.deepEqual(read(memory).attempts.map((attempt) => attempt.id), ['deck-b-1'])
})

test('unknown-only valid stores have no attempts and legacy corruption stays out of quiz rows', () => {
  const memory = seeded([opaque('only-opaque'), futureEvent('only-future')])
  const result = read(memory)
  assert.deepEqual(result.attempts, [])
  assert.equal(result.events.length, 2)
  assert.equal(result.unrecognizedEvents, 2)
  assert.equal(result.dropped, 0)
  // A failed write must not replace or delete opaque events.
  const raw = memory.peek(HISTORY_KEY)
  memory.failures.write = true
  const failed = client.callJson('appendAttempt', flatAttempt({ id: 'blocked' }), { storage: memory.storage })
  assert.equal(failed.ok, false)
  assert.equal(memory.peek(HISTORY_KEY), raw)
  assert.deepEqual(rawEvents(memory).map((event) => event.id), ['only-opaque', 'only-future'])
})

test('explicit clear is the only operation that deletes opaque events and their backup', () => {
  const unknown = opaque('opaque-clear')
  const future = futureEvent('future-clear')
  const raw = store([unknown, future])
  const memory = seeded(null, raw)
  memory.seed(HISTORY_BACKUP_KEY, 'older-backup')
  const result = client.callJson('clearLearningHistory', memory.storage)
  assert.deepEqual(result, { ok: true })
  assert.equal(memory.peek(HISTORY_KEY), null)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
  assert.equal(memory.stats.removes, 2)
})

test('quiz analytics and view selectors ignore raw events and malformed attempts', () => {
  const valid = flatAttempt({ id: 'flat-valid', submittedAt: NOW - 1000 })
  const missingFlag = flatAttempt({ id: 'flat-no-flag', submittedAt: NOW - 500 })
  delete missingFlag.isCorrect
  const stringFlag = flatAttempt({ id: 'flat-string-flag', isCorrect: 'false' })
  const rawUnknown = opaque('raw-unknown')
  const rawQuiz = quizEvent({ id: 'raw-quiz' })
  const malformedKnown = quizEvent({ id: 'raw-bad-known' })
  delete malformedKnown.payload.isCorrect
  const input = [valid, missingFlag, stringFlag, rawUnknown, rawQuiz, malformedKnown]
  const view = client.callJson('buildQuizDashboardView', input, { now: NOW })
  assert.deepEqual(view.attempts.map((attempt) => attempt.id), ['flat-valid'])
  assert.equal(view.summary.totalAttempts, 1)
  assert.equal(view.summary.overallAccuracy, 1)
  assert.equal(view.historyRows.length, 1)
  assert.equal(view.isEmpty, false)
  const overview = client.callJson('buildQuizOverview', input)
  assert.deepEqual(overview.attempts.map((attempt) => attempt.id), ['flat-valid'])
  const empty = client.callJson('buildQuizDashboardView', input.filter((entry) => entry !== valid), { now: NOW })
  assert.equal(empty.isEmpty, true)
  assert.equal(empty.summary.overallAccuracy, null)
  assert.equal(Number.isNaN(empty.summary.overallAccuracy), false)
})

test('dashboard and aside copy stays intact and opaque payloads never render as history rows', () => {
  const valid = quizEvent({ id: 'visible-quiz' })
  const unknown = opaque('hidden-unknown', {
    payload: { deckId: 'deck-a', secret: '<img src=x onerror=alert(1)>', isCorrect: true },
  })
  const future = futureEvent('hidden-future')
  const memory = seeded([valid, unknown, future])
  const attempts = read(memory).attempts
  assert.deepEqual(attempts.map((attempt) => attempt.id), ['visible-quiz'])
  const api = client.exported.__test
  const t = (key) => key
  const dashboard = api.LearningDashboard({
    attempts,
    decks: [],
    t,
    historyError: null,
    historyNotice: null,
    canClear: true,
    onBack() {},
    onOpenQuestion() {},
    onClearHistory() {},
  })
  const dashboardText = textOf(dashboard)
  for (const key of ['analytics.title', 'analytics.overview', 'analytics.topics', 'analytics.history', 'analytics.copy', 'analytics.clearHistory']) {
    assert.ok(dashboardText.includes(key), `dashboard should keep ${key}`)
  }
  assert.equal(dashboardText.includes('hidden-unknown'), false)
  assert.equal(dashboardText.includes('hidden-future'), false)
  assert.equal(dashboardText.includes('<img src=x'), false)

  const emptyTree = api.LearningDashboard({
    attempts: [],
    decks: [],
    t,
    historyError: null,
    historyNotice: null,
    onBack() {},
    onOpenQuestion() {},
    onClearHistory() {},
  })
  assert.ok(textOf(emptyTree).includes('analytics.empty'))

  const aside = api.LearningAside({ attempts, t })
  const asideText = textOf(aside)
  assert.ok(asideText.includes('analytics.asideTitle'))
  assert.ok(asideText.includes('analytics.asideExplain'))
  assert.equal(asideText.includes('hidden-unknown'), false)
})

test('page header routes and migration notice wiring remain in place', () => {
  const page = readSource('client/src/page.js')
  for (const marker of [
    "t('analytics.title')",
    "t('mistakes.title')",
    "t('review.title')",
    "t('app.title')",
    "headerKicker",
    "analytics.kicker",
    "appended.migrated",
    "analytics.historyMigrated",
    "(appended.recovered || (!appended.migrated && appended.backup))",
    "analytics.historyBackedUp",
  ]) {
    assert.ok(page.includes(marker), `page.js should retain ${marker}`)
  }
})
