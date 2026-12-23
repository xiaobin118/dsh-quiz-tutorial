/**
 * v1.2.0 learning-history integration tests.
 *
 * Everything here runs against the generated `client.js` bundle through the
 * vm loader in `learning-helpers.mjs` (the same shipped artifact DSH serves),
 * with injected memory storage and an explicit `now`; no wall-clock or browser
 * dependency.  Host-side diagnosis checks use `index.js` `__internal` and the
 * same stub req/res helpers as `test/routes.test.js`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { __internal } from '../index.js'
import {
  DAY,
  FOLDER_KEY,
  HISTORY_BACKUP_KEY,
  HISTORY_KEY,
  LEGACY_STATE_KEY,
  NOW,
  ROOT,
  collectElements,
  deepFreeze,
  hasRawHtmlProp,
  loadClient,
  makeAttempt,
  memoryStorage,
  sampleDeck,
  sampleQuestion,
  textContent,
} from './learning-helpers.mjs'
import { makeReq, makeRes, stubContext, tempDirs } from './helpers.mjs'

const pure = loadClient()
const ui = pure.exported.__test

function fresh() {
  const memory = memoryStorage()
  return { client: loadClient({ memory }), memory }
}

function buildAttempt(client, overrides = {}) {
  const {
    question = sampleQuestion(),
    deck = sampleDeck({ questions: [question] }),
    ...rest
  } = overrides
  return client.callJson('buildLearningAttempt', {
    id: 'a1',
    deck,
    question,
    selected: [0],
    confidence: null,
    submittedAt: NOW,
    mode: 'practice',
    ...rest,
  })
}

function makeT(client, language = 'zh') {
  const dictionary = client.run(language)
  const calls = []
  const t = (key, params = {}) => {
    calls.push(key)
    const template = dictionary[key]
    if (typeof template !== 'string') return key
    return template.replace(/\{(\w+)\}/g, (match, name) => (
      params && Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
    ))
  }
  return { t, calls, dictionary }
}

/** The clear-history button label before its `{n}` count placeholder. */
function clearHistoryLabel(t) {
  return t('analytics.clearHistory').split('{n}')[0]
}

function sourceOf(relative) {
  return readFileSync(join(ROOT, relative), 'utf8')
}

/** Extract one function declaration (matching braces) from a client source file. */
function functionBody(source, name) {
  const start = source.indexOf(`function ${name}(`)
  assert.notEqual(start, -1, `function ${name} not found`)
  const open = source.indexOf('{', start)
  let depth = 0
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, index + 1)
    }
  }
  throw new Error(`unbalanced braces in ${name}`)
}

const historyFunctionNames = [
  'questionVersion',
  'canonicalQuestionForVersion',
  'createAttemptId',
  'misconceptionEvidence',
  'buildLearningAttempt',
  'normalizeAttempt',
  'emptyHistory',
  'parseHistory',
  'serializeHistory',
  'readHistory',
  'appendAttempt',
  'clearLearningHistory',
  'purgeDeckHistory',
  'subscribeHistory',
  'countQuestionAttempts',
]

const analyticsFunctionNames = [
  'filterAttemptsByPeriod',
  'firstAttempts',
  'summarizeAttempts',
  'summarizeConfidence',
  'groupAttemptsByTopic',
  'sortTopicsByWeakness',
  'sortTopicsByRecentError',
  'summarizeMisconceptions',
  'formatPercent',
  'buildLearningSummary',
]

/* --------------------------------------------------------------- surface */

test('the shipped bundle exposes the frozen learning surface and constants', () => {
  assert.equal(pure.run('HISTORY_KEY'), 'dsh-quiz:history:v1')
  assert.equal(pure.run('HISTORY_BACKUP_KEY'), 'dsh-quiz:history:v1:backup')
  assert.equal(pure.run('HISTORY_MAX_ATTEMPTS'), 2000)
  assert.equal(pure.run('HISTORY_MAX_BYTES'), 524288)
  assert.equal(pure.run('MAX_LEARNING_SUMMARY_CHARS'), 4000)

  for (const name of [...historyFunctionNames, ...analyticsFunctionNames]) {
    assert.equal(typeof pure.run(name), 'function', `${name} must be exposed by the bundle`)
  }
  for (const name of ['ConfidencePicker', 'LearningDashboard', 'LearningAside', 'StatsIcon', 'MathText', 'MatrixView', 'Inputs', 'OptionButton', 'StepBlock']) {
    assert.equal(typeof ui[name], 'function', `__test.${name} must be exposed`)
  }

  assert.deepEqual([...pure.exported.inject], ['slots', 'locale', 'layout'])
  assert.deepEqual(pure.registrations, [
    ['locale', 'dsh-quiz', ['zh', 'en']],
    ['slot', 'main', 'quiz', 'function'],
    ['slot', 'sidebar.panellist', 'quiz', 'function'],
  ])
})

/* --------------------------------------------------- attempt semantics */

test('questionVersion tracks answer semantics and ignores explanation-only edits', () => {
  const base = sampleQuestion()
  const version = (question) => pure.call('questionVersion', question)
  const canonical = (question) => pure.callJson('canonicalQuestionForVersion', question)

  const original = version(base)
  assert.equal(typeof original, 'string')
  assert.ok(original.length > 0, 'the fingerprint is a non-empty string')
  assert.equal(version(base), original, 'the fingerprint is deterministic')

  for (const patch of [
    { steps: [{ title: '新步骤', body: '改了解析过程。' }] },
    { formula: '另一个公式 $x$' },
    { pitfall: '换个提醒' },
  ]) {
    const edited = sampleQuestion(patch)
    assert.equal(version(edited), original, `explanation-only edit changed the version: ${JSON.stringify(patch)}`)
    assert.deepEqual(canonical(edited), canonical(base))
  }
  const noteEdited = sampleQuestion()
  noteEdited.options[1] = { ...noteEdited.options[1], note: '新增的自由文本错因' }
  assert.equal(version(noteEdited), original, 'option.note is editorial, not answer semantics')

  const diagnosisEdited = sampleQuestion()
  diagnosisEdited.options[1] = { ...diagnosisEdited.options[1], diagnosis: { id: 'changed-id', label: 'changed' } }
  assert.equal(version(diagnosisEdited), original, 'diagnosis metadata does not change the question fingerprint')

  for (const patch of [
    { prompt: '学习率过大时，训练一定怎样？' },
    { answer: 1 },
    { conditions: 'P=0' },
  ]) {
    assert.notEqual(version(sampleQuestion(patch)), original, `semantic edit kept the version: ${JSON.stringify(patch)}`)
  }
  const optionEdited = sampleQuestion()
  optionEdited.options[0] = { kind: 'text', text: '震荡甚至发散（改）' }
  assert.notEqual(version(optionEdited), original)

  assert.equal(version(null), null)
  assert.equal(pure.call('canonicalQuestionForVersion', null), null)
  assert.equal(pure.call('canonicalQuestionForVersion', []), null)
  const reordered = {
    answer: base.answer,
    options: base.options,
    prompt: base.prompt,
    id: base.id,
  }
  assert.deepEqual(canonical(reordered), canonical(base), 'canonical form ignores object key order')
})

test('createAttemptId stays unique even with identical time and random inputs', () => {
  const ids = new Set()
  for (let index = 0; index < 25; index += 1) {
    const id = pure.call('createAttemptId', NOW, () => 0.5)
    assert.equal(typeof id, 'string')
    assert.ok(id.length > 0 && id.length <= 128)
    ids.add(id)
  }
  assert.equal(ids.size, 25)
})

test('buildLearningAttempt records exact sets, confidence, mode, timing and misconceptions', () => {
  const question = sampleQuestion()
  const deck = sampleDeck({ id: 'deck-a', questions: [question] })
  const wrong = pure.callJson('buildLearningAttempt', {
    id: 'a1',
    deck,
    question,
    selected: [1],
    confidence: 2,
    submittedAt: NOW,
    startedAt: NOW - 500,
    mode: 'retry',
    explanationViewedBefore: true,
    attemptNumber: 3,
  })
  assert.equal(wrong.schemaVersion, 1)
  assert.equal(wrong.id, 'a1')
  assert.equal(wrong.deckId, 'deck-a')
  assert.equal(wrong.questionId, 'q1')
  assert.equal(wrong.questionVersion, pure.call('questionVersion', question))
  assert.equal(wrong.subject, '机器学习')
  assert.equal(wrong.topic, '梯度下降')
  assert.deepEqual(wrong.selected, [1])
  assert.deepEqual(wrong.correctAnswers, [0])
  assert.equal(wrong.isCorrect, false)
  assert.equal(wrong.confidence, 2)
  assert.equal(wrong.submittedAt, NOW)
  assert.equal(wrong.startedAt, NOW - 500)
  assert.equal(wrong.activeDurationMs, 500)
  assert.equal(wrong.mode, 'retry')
  assert.equal(wrong.explanationViewedBefore, true)
  assert.equal(wrong.attemptNumber, 3)
  assert.deepEqual(wrong.misconceptionIds, ['always-converges'])
  assert.ok(Array.isArray(wrong.knowledgeIds))

  // A multi-select question is an exact set: order and duplicates do not matter.
  const multiQuestion = sampleQuestion({
    id: 'q2',
    options: [
      { kind: 'text', text: 'A', diagnosis: { id: 'ma' } },
      { kind: 'text', text: 'B', diagnosis: { id: 'mb' } },
      { kind: 'text', text: 'C', diagnosis: { id: 'mc' } },
      { kind: 'text', text: 'D', diagnosis: { id: 'md' } },
    ],
    answers: [2, 0],
  })
  delete multiQuestion.answer
  const multi = pure.callJson('buildLearningAttempt', {
    id: 'm1',
    deck: sampleDeck({ id: 'deck-b', questions: [multiQuestion] }),
    question: multiQuestion,
    selected: [2, 0, 0],
    confidence: 9,
    submittedAt: NOW,
  })
  assert.equal(multi.isCorrect, true)
  assert.deepEqual(multi.selected, [0, 2])
  assert.deepEqual(multi.correctAnswers, [0, 2])
  assert.equal(multi.confidence, null, 'out-of-range confidence is stored as null')

  // A single selected index from the radio UI is accepted as a list of one.
  const single = buildAttempt(pure, { id: 's1', selected: 1, question })
  assert.deepEqual(single.selected, [1])
  assert.equal(single.isCorrect, false)

  assert.equal(pure.call('buildLearningAttempt', {
    id: 'empty', deck, question, selected: [], submittedAt: NOW,
  }), null)

  const taggedQuestion = sampleQuestion({
    id: 'q3',
    variantFamilyId: 'vf-family',
    knowledgeIds: ['gd.learning-rate', 'gd.learning-rate', '  '],
  })
  const tagged = buildAttempt(pure, { id: 't1', question: taggedQuestion, mode: 'transfer' })
  assert.equal(tagged.variantFamilyId, 'vf-family')
  assert.equal(tagged.mode, 'transfer')
  assert.deepEqual(tagged.knowledgeIds, ['gd.learning-rate'])
})

test('misconceptionEvidence reports false positives/negatives and only wrong-option diagnoses', () => {
  const question = sampleQuestion()
  assert.deepEqual(pure.callJson('misconceptionEvidence', question, [1]), {
    falsePositiveIndexes: [1],
    falseNegativeIndexes: [0],
    misconceptionIds: ['always-converges'],
  })
  assert.deepEqual(pure.callJson('misconceptionEvidence', question, [0]), {
    falsePositiveIndexes: [],
    falseNegativeIndexes: [],
    misconceptionIds: [],
  })

  const multiQuestion = sampleQuestion({
    options: [
      { kind: 'text', text: 'A', diagnosis: { id: 'ma' } },
      { kind: 'text', text: 'B', diagnosis: { id: 'mb' } },
      { kind: 'text', text: 'C', diagnosis: { id: 'mc' } },
      { kind: 'text', text: 'D', diagnosis: { id: 'md' } },
    ],
    answers: [2, 0],
  })
  delete multiQuestion.answer
  const evidence = pure.callJson('misconceptionEvidence', multiQuestion, [1, 2, 3])
  assert.deepEqual(evidence.falsePositiveIndexes, [1, 3])
  assert.deepEqual(evidence.falseNegativeIndexes, [0])
  assert.deepEqual(evidence.misconceptionIds, ['mb', 'md'])
})

test('normalizeAttempt round-trips valid records, strips extras and rejects junk', () => {
  const built = buildAttempt(pure, { id: 'n1', selected: [1], confidence: 2 })
  assert.deepEqual(pure.callJson('normalizeAttempt', built), built)
  assert.equal(pure.call('normalizeAttempt', null), null)
  assert.equal(pure.call('normalizeAttempt', {}), null)
  assert.equal(pure.call('normalizeAttempt', { ...built, schemaVersion: 2 }), null)
  assert.equal(pure.call('normalizeAttempt', { ...built, mode: 'bogus' }), null)
  assert.equal(pure.call('normalizeAttempt', { ...built, isCorrect: true }), null, 'a mismatched isCorrect is rejected, not trusted')
  assert.equal(pure.call('normalizeAttempt', { ...built, questionVersion: '' }), null)
  const withoutVersion = { ...built }
  delete withoutVersion.questionVersion
  assert.equal(pure.call('normalizeAttempt', withoutVersion), null)

  const messy = pure.callJson('normalizeAttempt', {
    ...built,
    selected: [1, 1],
    correctAnswers: [0],
    confidence: 5,
    mode: 'retry',
    extra: 'drop-me',
    topic: '  新考点  ',
    attemptNumber: -2,
    startedAt: built.submittedAt - 10,
  })
  assert.equal(messy.confidence, null)
  assert.equal(messy.mode, 'retry')
  assert.equal(messy.topic, '新考点')
  assert.equal(messy.attemptNumber, 1)
  assert.equal('extra' in messy, false)
  assert.equal(messy.activeDurationMs, 10)

  const frozen = deepFreeze(JSON.parse(JSON.stringify(built)))
  assert.deepEqual(pure.callJson('normalizeAttempt', frozen), built, 'normalization must not mutate its input')
})

/* ------------------------------------------------------ history semantics */

test('parseHistory classifies empty/corrupt/unsupported stores and counts dropped/duplicate records', () => {
  const valid = buildAttempt(pure, { id: 'a1' })
  const parsed = (raw) => pure.callJson('parseHistory', raw)

  assert.deepEqual(parsed(null), {
    status: 'empty', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, error: null,
  })
  assert.equal(parsed('').status, 'empty')
  const corrupt = parsed('{not json')
  assert.equal(corrupt.status, 'corrupt')
  assert.equal(corrupt.attempts.length, 0)
  assert.equal(corrupt.events.length, 0)

  // schemaVersion 3 is unsupported; schemaVersion 2 with no events is corrupt.
  const unsupported = parsed(JSON.stringify({ schemaVersion: 3, attempts: [valid] }))
  assert.equal(unsupported.status, 'unsupported')
  assert.equal(unsupported.attempts.length, 0)
  assert.equal(unsupported.legacy, false)
  const badCurrent = parsed(JSON.stringify({ schemaVersion: 2, attempts: [valid] }))
  assert.equal(badCurrent.status, 'corrupt')

  // Legacy v1: events are projected in memory, marked legacy, invalid/duplicate dropped.
  const mixedRaw = JSON.stringify({
    schemaVersion: 1,
    attempts: [valid, { id: 'broken' }, { ...valid }],
  })
  const mixed = parsed(mixedRaw)
  assert.equal(mixed.status, 'ok')
  assert.equal(mixed.attempts.length, 1)
  assert.equal(mixed.attempts[0].id, 'a1')
  assert.equal(mixed.events.length, 1)
  assert.equal(mixed.events[0].source, 'quiz')
  assert.equal(mixed.events[0].type, 'quiz.attempt')
  assert.equal(mixed.dropped, 1)
  assert.equal(mixed.duplicates, 1)
  assert.equal(mixed.legacy, true)

  assert.deepEqual(parsed(JSON.stringify({ schemaVersion: 1, attempts: [] })).attempts, [])
  assert.equal(parsed(JSON.stringify({ schemaVersion: '1', attempts: [] })).status, 'corrupt')

  // Current v2: canonical quiz event plus quarantined quiz and unknown events.
  const event = JSON.parse(pure.call('serializeHistory', [valid])).events[0]
  const quarantined = { ...event, id: 'quarantined', payload: { ...event.payload, isCorrect: 'yes' } }
  const unknown = { ...event, id: 'unknown', source: 'notes', type: 'note.read' }
  const currentMixed = parsed(JSON.stringify({
    schemaVersion: 2,
    events: [event, quarantined, unknown, { broken: true }, event],
  }))
  assert.equal(currentMixed.status, 'ok')
  assert.equal(currentMixed.attempts.length, 1)
  assert.equal(currentMixed.events.length, 3)
  assert.equal(currentMixed.dropped, 1)
  assert.equal(currentMixed.duplicates, 1)
  assert.equal(currentMixed.invalidQuizEvents, 1)
  assert.equal(currentMixed.unrecognizedEvents, 1)
  assert.equal(currentMixed.legacy, false)

  const round = parsed(pure.call('serializeHistory', [valid]))
  assert.equal(round.status, 'ok')
  assert.equal(round.legacy, false)
  assert.deepEqual(round.attempts, [valid])
  assert.equal(round.events.length, 1)
  const serializedBad = JSON.parse(pure.call('serializeHistory', [valid, { broken: true }]))
  assert.equal(serializedBad.schemaVersion, 2)
  assert.equal(serializedBad.events.length, 1)

  assert.deepEqual(pure.callJson('emptyHistory'), { schemaVersion: 2, events: [] })
})

test('append-only history round-trips and duplicate ids stay idempotent', () => {
  const { client, memory } = fresh()
  const a1 = buildAttempt(client, { id: 'a1', submittedAt: NOW + 1 })
  const a2 = buildAttempt(client, { id: 'a2', submittedAt: NOW + 2 })

  let result = client.callJson('appendAttempt', a1, { storage: memory.storage })
  assert.equal(result.ok, true)
  assert.equal(result.duplicate, false)
  assert.equal(result.pruned, 0)
  assert.equal(result.backup, false)
  assert.equal(result.recovered, false)
  assert.equal(result.quotaRetry, false)
  assert.deepEqual(result.attempts.map((entry) => entry.id), ['a1'])

  result = client.callJson('appendAttempt', a2, { storage: memory.storage })
  assert.equal(result.ok, true)
  assert.deepEqual(result.attempts.map((entry) => entry.id), ['a1', 'a2'])
  const raw = memory.peek(HISTORY_KEY)
  assert.ok(raw.includes('a1') && raw.includes('a2'))

  const read = client.callJson('readHistory', memory.storage)
  assert.equal(read.status, 'ok')
  assert.deepEqual(read.attempts.map((entry) => entry.id), ['a1', 'a2'])
  assert.equal(read.raw, raw)
  assert.equal(read.dropped, 0)
  assert.equal(read.duplicates, 0)

  // A same-id store never rewrites or overwrites the first record.
  const duplicateInput = buildAttempt(client, { id: 'a1', submittedAt: NOW + 999, mode: 'retry' })
  const duplicate = client.callJson('appendAttempt', duplicateInput, { storage: memory.storage })
  assert.equal(duplicate.ok, true)
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.attempts.length, 2)
  assert.equal(memory.peek(HISTORY_KEY), raw)

  const invalid = client.callJson('appendAttempt', { id: 'not-an-attempt' }, { storage: memory.storage })
  assert.equal(invalid.ok, false)
  assert.equal(invalid.code, 'invalid-attempt')
  assert.equal(memory.peek(HISTORY_KEY), raw)
})

test('readHistory/appendAttempt default to the injected window.localStorage', () => {
  const { client, memory } = fresh()
  assert.equal(client.callJson('readHistory').status, 'empty')
  const result = client.callJson('appendAttempt', buildAttempt(client, { id: 'default-storage' }))
  assert.equal(result.ok, true)
  const stored = JSON.parse(memory.peek(HISTORY_KEY))
  assert.equal(stored.schemaVersion, 2)
  assert.equal(stored.events.length, 1)
  assert.equal(stored.events[0].id, 'default-storage')
  assert.equal(stored.events[0].source, 'quiz')
  assert.equal(stored.events[0].type, 'quiz.attempt')
})

test('countQuestionAttempts matches deck+question+version and ignores invalid entries', () => {
  const { client } = fresh()
  const a1 = buildAttempt(client, { id: 'c1' })
  const a2 = buildAttempt(client, { id: 'c2', submittedAt: NOW + 1 })
  const otherVersion = { ...a1, id: 'c3', questionVersion: 'qfv1:ffffffffffffffff' }
  const invalid = { id: 'bad' }
  const count = (attempts, deckId, questionId, version) => client.call(
    'countQuestionAttempts', attempts, deckId, questionId, version,
  )
  assert.equal(count([a1, a2, otherVersion, invalid], 'deck-a', 'q1', a1.questionVersion), 2)
  assert.equal(count([a1, otherVersion], 'deck-a', 'q1', otherVersion.questionVersion), 1)
  assert.equal(count([a1], 'deck-b', 'q1', a1.questionVersion), 0)
  assert.equal(count([a1], 'deck-a', 'q2', a1.questionVersion), 0)
  assert.equal(count(null, 'deck-a', 'q1', a1.questionVersion), 0)
})

test('history count and UTF-8 byte caps keep the newest attempts', () => {
  const { client, memory } = fresh()
  let last = null
  for (let index = 1; index <= 5; index += 1) {
    last = client.callJson('appendAttempt', buildAttempt(client, {
      id: `a${index}`,
      submittedAt: NOW + index,
    }), { storage: memory.storage, maxAttempts: 3 })
    assert.equal(last.ok, true)
    assert.equal(last.pruned, index < 4 ? 0 : 1)
  }
  assert.deepEqual(last.attempts.map((entry) => entry.id), ['a3', 'a4', 'a5'])
  assert.deepEqual(
    client.callJson('readHistory', memory.storage).attempts.map((entry) => entry.id),
    ['a3', 'a4', 'a5'],
  )

  // UTF-8 byte cap: a Chinese-heavy topic makes chars and bytes diverge.
  const byteMemory = memoryStorage()
  const byteClient = loadClient({ memory: byteMemory })
  const padding = '中'.repeat(400)
  const padded = (id, offset) => buildAttempt(byteClient, {
    id,
    submittedAt: NOW + offset,
    question: sampleQuestion({ topic: padding }),
  })
  const b1 = padded('b1', 1)
  const b2 = padded('b2', 2)
  const b3 = padded('b3', 3)
  const threeRaw = byteClient.call('serializeHistory', [b1, b2, b3])
  const twoRaw = byteClient.call('serializeHistory', [b2, b3])
  const maxBytes = Math.floor((Buffer.byteLength(twoRaw, 'utf8') + Buffer.byteLength(threeRaw, 'utf8')) / 2)
  assert.ok(maxBytes > Buffer.byteLength(twoRaw, 'utf8'))
  assert.ok(maxBytes < Buffer.byteLength(threeRaw, 'utf8'))
  assert.ok(threeRaw.length < maxBytes, 'a char-count implementation would wrongly keep all three')

  const one = byteClient.callJson('appendAttempt', b1, { storage: byteMemory.storage, maxBytes })
  assert.equal(one.ok, true)
  const two = byteClient.callJson('appendAttempt', b2, { storage: byteMemory.storage, maxBytes })
  assert.equal(two.ok, true)
  assert.equal(two.pruned, 0)
  const three = byteClient.callJson('appendAttempt', b3, { storage: byteMemory.storage, maxBytes })
  assert.equal(three.ok, true)
  assert.equal(three.pruned, 1)
  assert.deepEqual(three.attempts.map((entry) => entry.id), ['b2', 'b3'])
  assert.deepEqual(
    byteClient.callJson('readHistory', byteMemory.storage).attempts.map((entry) => entry.id),
    ['b2', 'b3'],
  )
})

test('an unsupported newer schema is never overwritten', () => {
  const { client, memory } = fresh()
  const future = buildAttempt(client, { id: 'future' })
  const raw = JSON.stringify({ schemaVersion: 3, events: [], futureField: true })
  memory.seed(HISTORY_KEY, raw)

  const read = client.callJson('readHistory', memory.storage)
  assert.equal(read.status, 'unsupported')
  assert.equal(read.attempts.length, 0)
  assert.equal(read.raw, raw)

  const appended = client.callJson('appendAttempt', buildAttempt(client, { id: 'new' }), { storage: memory.storage })
  assert.equal(appended.ok, false)
  assert.equal(appended.code, 'unsupported-version')
  assert.equal(memory.peek(HISTORY_KEY), raw)

  const purged = client.callJson('purgeDeckHistory', 'deck-a', memory.storage)
  assert.equal(purged.ok, false)
  assert.equal(purged.code, 'unsupported-version')
  assert.equal(memory.peek(HISTORY_KEY), raw)

  const cleared = client.callJson('clearLearningHistory', memory.storage)
  assert.equal(cleared.ok, false)
  assert.equal(cleared.code, 'unsupported-version')
  assert.equal(memory.peek(HISTORY_KEY), raw)
})

test('a corrupt store is backed up before the next append recovers it', () => {
  const { client, memory } = fresh()
  const old = buildAttempt(client, { id: 'old' })
  const corruptRaw = '{"schemaVersion":1,"attempts":[{"id":"broken"'
  memory.seed(HISTORY_KEY, corruptRaw)
  memory.seed(HISTORY_BACKUP_KEY, client.call('serializeHistory', [old]))

  const read = client.callJson('readHistory', memory.storage)
  assert.equal(read.status, 'corrupt')
  assert.equal(read.attempts.length, 0)
  assert.equal(read.raw, corruptRaw)

  const result = client.callJson('appendAttempt', buildAttempt(client, { id: 'new', submittedAt: NOW + 10 }), {
    storage: memory.storage,
  })
  assert.equal(result.ok, true)
  assert.equal(result.backup, true)
  assert.equal(result.recovered, true)
  assert.deepEqual(result.attempts.map((entry) => entry.id), ['new'])
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), corruptRaw, 'the corrupt raw value is retained in the backup key')

  const after = client.callJson('readHistory', memory.storage)
  assert.equal(after.status, 'ok')
  assert.deepEqual(after.attempts.map((entry) => entry.id), ['new'])
})

test('a failed backup leaves the corrupt store untouched and reports it', () => {
  const { client, memory } = fresh()
  const corruptRaw = '{definitely-not-json'
  memory.seed(HISTORY_KEY, corruptRaw)
  memory.failures.failWrite = (key) => key === HISTORY_BACKUP_KEY

  const result = client.callJson('appendAttempt', buildAttempt(client, { id: 'new' }), { storage: memory.storage })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'corrupt')
  assert.match(result.error, /backup/)
  assert.equal(memory.peek(HISTORY_KEY), corruptRaw)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
})

test('quota pressure retries with the newest half and reports the trim', () => {
  const { client, memory } = fresh()
  for (let index = 1; index <= 4; index += 1) {
    const result = client.callJson('appendAttempt', buildAttempt(client, {
      id: `q${index}`,
      submittedAt: NOW + index,
    }), { storage: memory.storage })
    assert.equal(result.ok, true)
  }
  let refused = false
  memory.failures.failWrite = (key, value) => {
    if (key !== HISTORY_KEY) return false
    try {
      const parsed = JSON.parse(value)
      if (parsed.schemaVersion === 2 && Array.isArray(parsed.events) && parsed.events.length > 3) {
        refused = true
        return true
      }
    } catch {
      /* fall through */
    }
    return false
  }

  const result = client.callJson('appendAttempt', buildAttempt(client, {
    id: 'q5',
    submittedAt: NOW + 5,
  }), { storage: memory.storage })
  assert.equal(refused, true, 'the first write must actually hit the quota failure')
  assert.equal(result.ok, true)
  assert.equal(result.quotaRetry, true)
  assert.equal(result.pruned, 2)
  assert.deepEqual(result.attempts.map((entry) => entry.id), ['q3', 'q4', 'q5'])
  assert.deepEqual(
    client.callJson('readHistory', memory.storage).attempts.map((entry) => entry.id),
    ['q3', 'q4', 'q5'],
  )

  // A single-record store cannot shrink; the quota failure is reported.
  const second = fresh()
  second.memory.failures.quota = true
  const solo = second.client.callJson('appendAttempt', buildAttempt(second.client, { id: 'solo' }), {
    storage: second.memory.storage,
  })
  assert.equal(solo.ok, false)
  assert.equal(solo.code, 'quota')
  assert.equal(second.memory.peek(HISTORY_KEY), null)
})

test('unavailable or failing storage is reported without throwing', () => {
  const { client, memory } = fresh()
  memory.failures.read = true
  const read = client.callJson('readHistory', memory.storage)
  assert.equal(read.status, 'unavailable')
  assert.deepEqual(read.attempts, [])
  assert.equal(read.raw, null)
  assert.ok(read.error)
  const append = client.callJson('appendAttempt', buildAttempt(client, { id: 'x' }), { storage: memory.storage })
  assert.equal(append.ok, false)
  assert.equal(append.code, 'unavailable')

  const clear = client.callJson('clearLearningHistory', null)
  assert.equal(clear.ok, false)
  assert.equal(clear.code, 'unavailable')

  const second = fresh()
  const first = second.client.callJson('appendAttempt', buildAttempt(second.client, { id: 'keep' }), {
    storage: second.memory.storage,
  })
  assert.equal(first.ok, true)
  const raw = second.memory.peek(HISTORY_KEY)
  second.memory.failures.write = true
  const failed = second.client.callJson('appendAttempt', buildAttempt(second.client, { id: 'new' }), {
    storage: second.memory.storage,
  })
  assert.equal(failed.ok, false)
  assert.equal(failed.code, 'storage')
  assert.equal(second.memory.peek(HISTORY_KEY), raw, 'a failed write leaves the previous history readable')
  second.memory.failures.remove = true
  const clearFailed = second.client.callJson('clearLearningHistory', second.memory.storage)
  assert.equal(clearFailed.ok, false)
  assert.equal(clearFailed.code, 'storage')
})

test('purgeDeckHistory removes exactly one deck id, including qids with :: and prefix-similar decks', () => {
  const { client, memory } = fresh()
  const attempt = (id, deckId, questionId, offset) => buildAttempt(client, {
    id,
    deck: sampleDeck({ id: deckId }),
    question: sampleQuestion({ id: questionId }),
    submittedAt: NOW + offset,
  })
  const attempts = [
    attempt('p1', 'deck', 'q::inner', 1),
    attempt('p2', 'deck-2', 'q1', 2),
    attempt('p3', 'deck-2nd', 'q2', 3),
    attempt('p4', 'deck', 'q3', 4),
  ]
  for (const entry of attempts) {
    assert.equal(client.callJson('appendAttempt', entry, { storage: memory.storage }).ok, true)
  }

  let purged = client.callJson('purgeDeckHistory', 'deck', memory.storage)
  assert.equal(purged.ok, true)
  assert.equal(purged.removed, 2)
  assert.deepEqual(purged.attempts.map((entry) => entry.id), ['p2', 'p3'])
  assert.deepEqual(
    client.callJson('readHistory', memory.storage).attempts.map((entry) => entry.id),
    ['p2', 'p3'],
  )

  purged = client.callJson('purgeDeckHistory', 'deck-2', memory.storage)
  assert.equal(purged.ok, true)
  assert.equal(purged.removed, 1)
  assert.deepEqual(purged.attempts.map((entry) => entry.id), ['p3'])
})

test('clearLearningHistory removes only history keys and leaves legacy state byte-for-byte', () => {
  const { client, memory } = fresh()
  const stateRaw = JSON.stringify({
    v: 2,
    deckId: 'deck-a',
    qi: 1,
    answers: { 'deck-a': { q1: 1 } },
    mistakes: { 'deck-a::q1': { wrong: 2, lastAt: 5, masteredAt: null, lastPick: 1 } },
    tab: 'quiz',
    view: 'practice',
  })
  const folderRaw = JSON.stringify(['机器学习'])
  memory.seed(LEGACY_STATE_KEY, stateRaw)
  memory.seed(FOLDER_KEY, folderRaw)
  memory.seed('unrelated-key', 'keep-me')
  client.callJson('appendAttempt', buildAttempt(client, { id: 'a1' }), { storage: memory.storage })
  client.callJson('appendAttempt', buildAttempt(client, { id: 'a2', submittedAt: NOW + 1 }), { storage: memory.storage })
  memory.seed(HISTORY_BACKUP_KEY, 'old-backup')

  const result = client.callJson('clearLearningHistory', memory.storage)
  assert.equal(result.ok, true)
  assert.equal(memory.peek(HISTORY_KEY), null)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
  assert.equal(memory.peek(LEGACY_STATE_KEY), stateRaw)
  assert.equal(memory.peek(FOLDER_KEY), folderRaw)
  assert.equal(memory.peek('unrelated-key'), 'keep-me')

  const read = client.callJson('readHistory', memory.storage)
  assert.equal(read.status, 'empty')
  assert.deepEqual(read.attempts, [])

  // The store remains usable and still leaves the legacy keys alone.
  assert.equal(client.callJson('appendAttempt', buildAttempt(client, { id: 'a3' }), { storage: memory.storage }).ok, true)
  assert.equal(memory.peek(LEGACY_STATE_KEY), stateRaw)
})

test('legacy answers and mistakes are never fabricated into attempts', () => {
  const { client, memory } = fresh()
  const legacy = JSON.stringify({
    v: 2,
    deckId: 'deck-a',
    qi: 0,
    answers: { 'deck-a': { q1: 0, q2: 1 } },
    mistakes: { 'deck-a::q2': { wrong: 3, lastAt: NOW, masteredAt: null, lastPick: 1 } },
    tab: 'quiz',
    view: 'practice',
  })
  memory.seed(LEGACY_STATE_KEY, legacy)
  memory.seed(FOLDER_KEY, '[]')

  const read = client.callJson('readHistory', memory.storage)
  assert.equal(read.status, 'empty')
  assert.deepEqual(read.attempts, [])
  assert.equal(memory.peek(HISTORY_KEY), null, 'reading must not create a history store from legacy state')

  const appended = client.callJson('appendAttempt', buildAttempt(client, { id: 'first' }), { storage: memory.storage })
  assert.equal(appended.ok, true)
  assert.deepEqual(appended.attempts.map((entry) => entry.id), ['first'])
  assert.equal(memory.peek(LEGACY_STATE_KEY), legacy)
})

test('subscribeHistory reports cross-tab history changes and unsubscribes', () => {
  const { client, memory } = fresh()
  client.callJson('appendAttempt', buildAttempt(client, { id: 'a1' }), { storage: memory.storage })
  const calls = []
  const listeners = new Map()
  const target = {
    addEventListener(type, listener) {
      listeners.set(type, listener)
    },
    removeEventListener(type, listener) {
      if (listeners.get(type) === listener) listeners.delete(type)
    },
  }
  const unsubscribe = client.call('subscribeHistory', (result) => calls.push(result), target)
  assert.equal(typeof unsubscribe, 'function')
  assert.equal(listeners.has('storage'), true)

  const handler = listeners.get('storage')
  handler({ key: HISTORY_KEY })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].status, 'ok')
  assert.deepEqual(Array.from(calls[0].attempts, (entry) => entry.id), ['a1'])

  handler({ key: LEGACY_STATE_KEY })
  assert.equal(calls.length, 1, 'unrelated storage keys are ignored')
  handler({ key: null })
  assert.equal(calls.length, 2, 'a cleared storage event reports the current (empty) history')

  unsubscribe()
  assert.equal(listeners.has('storage'), false)
})

/* ------------------------------------------------------------- analytics */

test('summarizeAttempts derives overall, first, retry, review, confidence and multi-select metrics', () => {
  const attempts = [
    makeAttempt({ id: 'a1', questionId: 'q1', submittedAt: 100, isCorrect: true, selected: [0], correctAnswers: [0], mode: 'practice', confidence: 4 }),
    makeAttempt({ id: 'a2', questionId: 'q1', submittedAt: 200, isCorrect: false, selected: [1], correctAnswers: [0], mode: 'retry', confidence: 3 }),
    makeAttempt({ id: 'a3', questionId: 'q2', submittedAt: 300, isCorrect: false, selected: [1], correctAnswers: [0], mode: 'practice', confidence: 1, topic: '过拟合' }),
    makeAttempt({ id: 'a4', questionId: 'q2', submittedAt: 400, isCorrect: true, selected: [0], correctAnswers: [0], mode: 'review', confidence: null, topic: '过拟合' }),
    makeAttempt({ id: 'a5', questionId: 'q3', submittedAt: 500, isCorrect: false, selected: [0, 1], correctAnswers: [0, 2], mode: 'practice', confidence: null }),
  ]
  const summary = pure.callJson('summarizeAttempts', attempts)
  assert.equal(summary.totalAttempts, 5)
  assert.equal(summary.uniqueQuestions, 3)
  assert.equal(summary.correctAttempts, 2)
  assert.equal(summary.overallAccuracy, 2 / 5)
  assert.equal(summary.firstAttemptCount, 3)
  assert.equal(summary.firstAttemptCorrect, 1)
  assert.equal(summary.firstAttemptAccuracy, 1 / 3)
  assert.equal(summary.retryAttempts, 1)
  assert.equal(summary.retryCorrect, 0)
  assert.equal(summary.retryAccuracy, 0)
  assert.equal(summary.reviewAttempts, 1)
  assert.equal(summary.reviewCorrect, 1)
  assert.equal(summary.reviewAccuracy, 1)
  assert.equal(summary.highConfidenceAttempts, 2, 'confidence 3 and 4 are high confidence')
  assert.equal(summary.highConfidenceErrors, 1)
  assert.equal(summary.highConfidenceErrorRate, 0.5)
  assert.equal(summary.multiSelectWrongAttempts, 1)
  assert.equal(summary.multiFalsePositives, 1)
  assert.equal(summary.multiFalseNegatives, 1)
  assert.equal(summary.lastPracticedAt, 500)
})

test('summaries use null for empty denominators and ignore unlabeled confidence', () => {
  const empty = pure.callJson('summarizeAttempts', [])
  for (const field of ['overallAccuracy', 'firstAttemptAccuracy', 'retryAccuracy', 'reviewAccuracy', 'highConfidenceErrorRate']) {
    assert.equal(empty[field], null, `${field} must be null with a zero denominator`)
  }
  assert.equal(empty.totalAttempts, 0)
  assert.equal(empty.firstAttemptCount, 0)
  assert.equal(empty.lastPracticedAt, null)

  const practiceOnly = pure.callJson('summarizeAttempts', [
    makeAttempt({ id: 'p1', mode: 'practice', confidence: null }),
  ])
  assert.equal(practiceOnly.retryAccuracy, null)
  assert.equal(practiceOnly.reviewAccuracy, null)
  assert.equal(practiceOnly.highConfidenceErrorRate, null, 'no high-confidence attempts means no rate')

  const low = pure.callJson('summarizeAttempts', [
    makeAttempt({ id: 'low1', mode: 'practice', confidence: 2, isCorrect: false, selected: [1] }),
  ])
  assert.equal(low.highConfidenceAttempts, 0)
  assert.equal(low.highConfidenceErrors, 0)
  assert.equal(low.highConfidenceErrorRate, null)
})

test('firstAttempts keys on identity+version and breaks timestamp ties deterministically', () => {
  const list = [
    makeAttempt({ id: 'b', deckId: 'd', questionId: 'q1', questionVersion: 'v1', submittedAt: 100, isCorrect: false, selected: [1], mode: 'practice' }),
    makeAttempt({ id: 'a', deckId: 'd', questionId: 'q1', questionVersion: 'v1', submittedAt: 100, isCorrect: true, selected: [0], mode: 'practice' }),
    makeAttempt({ id: 'c', deckId: 'd', questionId: 'q1', questionVersion: 'v1', submittedAt: 50, isCorrect: false, selected: [1], mode: 'review' }),
    makeAttempt({ id: 'd2', deckId: 'd', questionId: 'q1', questionVersion: 'v2', submittedAt: 10, isCorrect: true, selected: [0] }),
    makeAttempt({ id: 'e', deckId: 'd', questionId: 'q2', questionVersion: 'v1', submittedAt: 10, isCorrect: true, selected: [0] }),
  ]
  const first = pure.callJson('firstAttempts', list)
  assert.equal(first.length, 3)
  assert.deepEqual(first.map((entry) => entry.id).sort(), ['c', 'd2', 'e'])
  const q1v1 = first.find((entry) => entry.questionId === 'q1' && entry.questionVersion === 'v1')
  assert.equal(q1v1.id, 'c', 'the earliest event wins regardless of its mode')
  assert.equal(first.find((entry) => entry.questionVersion === 'v2').id, 'd2', 'a new question version starts a new first attempt')

  const tie = [
    makeAttempt({ id: 'z', deckId: 'd', questionId: 'qt', questionVersion: 'v1', submittedAt: 100 }),
    makeAttempt({ id: 'y', deckId: 'd', questionId: 'qt', questionVersion: 'v1', submittedAt: 100 }),
  ]
  const forward = pure.callJson('firstAttempts', tie)
  const reversed = pure.callJson('firstAttempts', [...tie].reverse())
  assert.equal(forward.length, 1)
  assert.equal(reversed.length, 1)
  assert.equal(forward[0].id, reversed[0].id, 'tie-breaking must be independent of input order')
  assert.ok(['y', 'z'].includes(forward[0].id))
})

test('filterAttemptsByPeriod uses an inclusive rolling [now - N days, now] window', () => {
  const stamps = [
    NOW - 7 * DAY,
    NOW - 7 * DAY - 1,
    NOW,
    NOW + 1,
    NOW - 30 * DAY,
    NOW - 30 * DAY - 1,
  ]
  const attempts = stamps.map((submittedAt, index) => makeAttempt({ id: `t${index}`, submittedAt }))
  const ids = (value) => value.map((entry) => entry.id).sort()
  assert.deepEqual(ids(pure.callJson('filterAttemptsByPeriod', attempts, '7d', NOW)), ['t0', 't2'])
  assert.deepEqual(
    ids(pure.callJson('filterAttemptsByPeriod', attempts, '30d', NOW)),
    ['t0', 't1', 't2', 't4'],
  )
  assert.deepEqual(
    ids(pure.callJson('filterAttemptsByPeriod', attempts, 'all', NOW)),
    ['t0', 't1', 't2', 't3', 't4', 't5'],
  )
  assert.deepEqual(ids(attempts), ['t0', 't1', 't2', 't3', 't4', 't5'], 'the input is not mutated')
})

test('summarizeConfidence reports labeled/unlabeled attempts and all four levels', () => {
  const attempts = [
    makeAttempt({ id: 'c1', confidence: 1, isCorrect: false, selected: [1] }),
    makeAttempt({ id: 'c2', confidence: 1, isCorrect: true, selected: [0] }),
    makeAttempt({ id: 'c3', confidence: 3, isCorrect: false, selected: [1] }),
    makeAttempt({ id: 'c4', confidence: 3, isCorrect: true, selected: [0] }),
    makeAttempt({ id: 'c5', confidence: 4, isCorrect: false, selected: [1] }),
    makeAttempt({ id: 'c6', confidence: null, isCorrect: true, selected: [0] }),
  ]
  const summary = pure.callJson('summarizeConfidence', attempts)
  assert.equal(summary.totalAttempts, 6)
  assert.equal(summary.labeledAttempts, 5)
  assert.equal(summary.unlabeledAttempts, 1)
  assert.deepEqual(summary.levels.map((level) => level.confidence), [1, 2, 3, 4])
  assert.deepEqual(summary.levels.map((level) => level.totalAttempts), [2, 0, 2, 1])
  assert.deepEqual(summary.levels.map((level) => level.correctAttempts), [1, 0, 1, 0])
  assert.deepEqual(summary.levels.map((level) => level.wrongAttempts), [1, 0, 1, 1])
  assert.deepEqual(summary.levels.map((level) => level.accuracy), [0.5, null, 0.5, 0])
  assert.equal(summary.highConfidenceAttempts, 3)
  assert.equal(summary.highConfidenceErrors, 2)
  assert.equal(summary.highConfidenceErrorRate, 2 / 3)
})

test('groupAttemptsByTopic separates subject/topic rows and uses globally chosen first attempts', () => {
  const attempts = [
    makeAttempt({ id: 'g1', subject: '机器学习', topic: '梯度下降', questionId: 'q1', submittedAt: 100, isCorrect: true, selected: [0], mode: 'practice' }),
    makeAttempt({ id: 'g2', subject: '机器学习', topic: '梯度下降', questionId: 'q1', submittedAt: 200, isCorrect: false, selected: [1], mode: 'retry', confidence: 3 }),
    makeAttempt({ id: 'g3', subject: '深度学习', topic: '梯度下降', questionId: 'q2', submittedAt: 150, isCorrect: false, selected: [1], mode: 'practice' }),
    makeAttempt({ id: 'g4', subject: '机器学习', topic: '卷积', questionId: 'q3', submittedAt: 180, isCorrect: true, selected: [0], mode: 'practice' }),
  ]
  const rows = pure.callJson('groupAttemptsByTopic', attempts)
  assert.equal(rows.length, 3, 'the same topic under two subjects stays as two rows')
  const row = (subject, topic) => rows.find((entry) => entry.subject === subject && entry.topic === topic)

  const mlGd = row('机器学习', '梯度下降')
  assert.ok(mlGd)
  assert.equal(mlGd.totalAttempts, 2)
  assert.equal(mlGd.uniqueQuestions, 1)
  assert.equal(mlGd.correctAttempts, 1)
  assert.equal(mlGd.accuracy, 0.5)
  assert.equal(mlGd.firstAttemptCount, 1)
  assert.equal(mlGd.firstAttemptCorrect, 1)
  assert.equal(mlGd.firstAttemptAccuracy, 1)
  assert.equal(mlGd.highConfidenceErrors, 1)
  assert.equal(mlGd.lastPracticedAt, 200)
  assert.equal(mlGd.lastWrongAt, 200)

  const dlGd = row('深度学习', '梯度下降')
  assert.equal(dlGd.totalAttempts, 1)
  assert.equal(dlGd.correctAttempts, 0)
  assert.equal(dlGd.accuracy, 0)
  assert.equal(dlGd.firstAttemptCount, 1)
  assert.equal(dlGd.firstAttemptCorrect, 0)
  assert.equal(dlGd.firstAttemptAccuracy, 0)
  assert.equal(dlGd.highConfidenceErrors, 0)
  assert.equal(dlGd.lastPracticedAt, 150)
  assert.equal(dlGd.lastWrongAt, 150)

  const mlConv = row('机器学习', '卷积')
  assert.equal(mlConv.totalAttempts, 1)
  assert.equal(mlConv.accuracy, 1)
  assert.equal(mlConv.firstAttemptAccuracy, 1)
  assert.equal(mlConv.highConfidenceErrors, 0)
  assert.equal(mlConv.lastWrongAt, null)
})

test('topic sorts order by weakness and recent error without mutating inputs', () => {
  const rows = deepFreeze([
    { subject: 'S', topic: 'strong', totalAttempts: 4, accuracy: 0.9, firstAttemptAccuracy: 0.8, lastWrongAt: 50 },
    { subject: 'S', topic: 'weak', totalAttempts: 2, accuracy: 0.25, firstAttemptAccuracy: 0.2, lastWrongAt: 10 },
    { subject: 'S', topic: 'mid', totalAttempts: 3, accuracy: 0.5, firstAttemptAccuracy: 0.5, lastWrongAt: null },
    { subject: 'S', topic: 'no-data', totalAttempts: 0, accuracy: null, firstAttemptAccuracy: null, lastWrongAt: null },
  ])
  const weak = pure.callJson('sortTopicsByWeakness', rows)
  assert.deepEqual(weak.map((entry) => entry.topic), ['weak', 'mid', 'strong', 'no-data'])
  const recent = pure.callJson('sortTopicsByRecentError', rows)
  assert.deepEqual(recent.map((entry) => entry.topic), ['strong', 'weak', 'mid', 'no-data'])
  assert.deepEqual(rows.map((entry) => entry.topic), ['strong', 'weak', 'mid', 'no-data'])
})

test('summarizeMisconceptions aggregates wrong attempts and resolves deck diagnosis metadata', () => {
  const decks = [
    {
      id: 'd1',
      questions: [{
        id: 'q1',
        options: [{ diagnosis: { id: 'm1', label: '误区一', category: 'concept', knowledgeId: 'k1' } }],
      }],
    },
    { id: 'd2', questions: [] },
  ]
  const attempts = [
    makeAttempt({ id: 'm1a', deckId: 'd1', questionId: 'q1', isCorrect: false, selected: [1], misconceptionIds: ['m1', 'm2'], submittedAt: 100 }),
    makeAttempt({ id: 'm1b', deckId: 'd1', questionId: 'q1', isCorrect: false, selected: [1], misconceptionIds: ['m1', 'm1'], submittedAt: 200 }),
    makeAttempt({ id: 'm1c', deckId: 'd2', questionId: 'q2', isCorrect: false, selected: [1], misconceptionIds: ['m1'], submittedAt: 300 }),
    makeAttempt({ id: 'm1d', deckId: 'd1', questionId: 'q1', isCorrect: true, selected: [0], misconceptionIds: ['m1'], submittedAt: 400 }),
  ]
  const rows = pure.callJson('summarizeMisconceptions', attempts, decks)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].id, 'm1', 'more occurrences sort first')
  const m1 = rows.find((entry) => entry.id === 'm1')
  const m2 = rows.find((entry) => entry.id === 'm2')
  assert.equal(m1.label, '误区一')
  assert.equal(m1.category, 'concept')
  assert.equal(m1.knowledgeId, 'k1')
  assert.equal(m1.occurrences, 3, 'correct attempts and duplicate ids in one attempt do not inflate counts')
  assert.equal(m1.distinctQuestions, 2)
  assert.equal(m1.distinctDecks, 2)
  assert.equal(m1.lastOccurredAt, 300)
  assert.deepEqual(m1.questionRefs, [
    { deckId: 'd1', questionId: 'q1' },
    { deckId: 'd2', questionId: 'q2' },
  ])
  assert.equal(m2.label, 'm2', 'an unresolved id falls back to itself')
  assert.equal(m2.category, null)
  assert.equal(m2.knowledgeId, null)
  assert.equal(m2.occurrences, 1)
  assert.equal(m2.distinctQuestions, 1)
  assert.equal(m2.distinctDecks, 1)
  assert.equal(m2.lastOccurredAt, 100)
  assert.deepEqual(m2.questionRefs, [{ deckId: 'd1', questionId: 'q1' }])
})

test('formatPercent renders finite ratios and a dash for missing data', () => {
  assert.match(pure.call('formatPercent', 0.5), /50(\.0)?%/)
  assert.match(pure.call('formatPercent', 1), /100(\.0)?%/)
  assert.match(pure.call('formatPercent', 0), /0(\.0)?%/)
  assert.equal(pure.call('formatPercent', null).includes('%'), false)
  assert.equal(pure.call('formatPercent', Number.NaN).includes('%'), false)
})

test('buildLearningSummary is honest when empty, localized, and capped at 4000 chars', () => {
  const emptyZh = pure.call('buildLearningSummary', [], { now: NOW, language: 'zh' })
  const emptyEn = pure.call('buildLearningSummary', [], { now: NOW, language: 'en' })
  assert.equal(typeof emptyZh, 'string')
  assert.ok(emptyZh.length > 0)
  assert.equal(emptyZh.includes('%'), false, 'an empty summary must not fabricate a percentage')
  assert.equal(emptyEn.includes('%'), false)
  assert.match(emptyZh, /学习摘要|暂无学习记录/)
  assert.match(emptyEn, /learning summary/i)
  assert.notEqual(emptyZh, emptyEn)

  const question = sampleQuestion()
  const deck = sampleDeck({ questions: [question] })
  const attempts = [
    makeAttempt({
      id: 's1',
      questionId: 'q1',
      questionVersion: pure.call('questionVersion', question),
      isCorrect: false,
      selected: [1],
      correctAnswers: [0],
      submittedAt: NOW - 1000,
      mode: 'practice',
      confidence: 3,
      misconceptionIds: ['always-converges'],
      topic: '梯度下降',
    }),
    makeAttempt({
      id: 's2',
      questionId: 'q2',
      questionVersion: 'qfv1:1111111111111111',
      isCorrect: true,
      selected: [0],
      correctAnswers: [0],
      submittedAt: NOW - 500,
      mode: 'practice',
      confidence: 4,
      topic: '卷积',
    }),
  ]
  const zh = pure.call('buildLearningSummary', attempts, { now: NOW, language: 'zh', decks: [deck] })
  assert.match(zh, /个人学习摘要/)
  assert.ok(zh.includes('梯度下降'))
  assert.ok(zh.includes('误以为必然收敛'))
  assert.ok(zh.includes('%'))
  const en = pure.call('buildLearningSummary', attempts, { now: NOW, language: 'en', decks: [deck] })
  assert.match(en, /Personal learning summary/i)
  assert.ok(en.includes('%'))
  assert.notEqual(zh, en)
  assert.ok(zh.length <= 4000)

  const long = []
  for (let index = 0; index < 40; index += 1) {
    long.push(makeAttempt({
      id: `l${index}`,
      deckId: `d${index}`,
      questionId: 'q1',
      questionVersion: 'qfv1:0000000000000000',
      subject: `${'学科'.repeat(40)}${index}`,
      topic: '考点',
      submittedAt: NOW - index,
      isCorrect: index % 2 === 0,
      selected: index % 2 === 0 ? [0] : [1],
      correctAnswers: [0],
      mode: 'practice',
      confidence: 3,
    }))
  }
  const capped = pure.call('buildLearningSummary', long, { now: NOW, language: 'zh' })
  assert.ok(capped.length <= 4000, `summary length ${capped.length} exceeds 4000`)
  assert.match(capped, /截断|truncated/i)
})

/* -------------------------------------------------------------- UI */

test('ConfidencePicker renders four native radios, no preselection, and a disabled fieldset when locked', () => {
  const t = (key) => key
  const calls = []
  const recordingT = (key) => {
    calls.push(key)
    return key
  }
  const tree = ui.ConfidencePicker({ value: null, onChange() {}, disabled: false, t: recordingT })
  const fieldsets = collectElements(tree, (node) => node.type === 'fieldset')
  assert.equal(fieldsets.length, 1)
  assert.equal(fieldsets[0].props.disabled, false)
  const radios = collectElements(tree, (node) => node.type === 'input' && node.props.type === 'radio')
  assert.equal(radios.length, 4, 'four native radio inputs')
  assert.deepEqual(radios.map((radio) => radio.props.value), ['1', '2', '3', '4'])
  assert.ok(radios.every((radio) => radio.props.checked === false), 'nothing is preselected when value is null')
  const text = textContent(tree)
  for (const key of ['confidence.label', 'confidence.hint', 'confidence.1', 'confidence.2', 'confidence.3', 'confidence.4']) {
    assert.ok(text.includes(key), `the picker should show ${key}`)
    assert.ok(calls.includes(key), `the picker should request the ${key} locale key`)
  }

  const picked = []
  const selectedTree = ui.ConfidencePicker({
    value: 3, onChange: (value) => picked.push(value), disabled: false, t,
  })
  const selectedRadios = collectElements(selectedTree, (node) => node.type === 'input' && node.props.type === 'radio')
  assert.equal(selectedRadios.find((radio) => radio.props.value === '3').props.checked, true)
  assert.equal(selectedRadios.filter((radio) => radio.props.checked === true).length, 1)
  selectedRadios.find((radio) => radio.props.value === '2').props.onChange()
  assert.deepEqual(picked, [2], 'choosing a radio reports its level')

  const lockedTree = ui.ConfidencePicker({ value: 3, onChange() {}, disabled: true, t })
  const lockedFieldset = collectElements(lockedTree, (node) => node.type === 'fieldset')[0]
  assert.equal(lockedFieldset.props.disabled, true)
  assert.ok(textContent(lockedTree).includes('confidence.locked'))
})

test('LearningDashboard shows an honest empty state with disabled copy/clear and period buttons', () => {
  const { t } = makeT(pure, 'zh')
  const tree = ui.LearningDashboard({
    attempts: [],
    decks: [],
    t,
    historyError: null,
    historyNotice: null,
    onBack() {},
    onOpenQuestion() {},
    onClearHistory() {},
  })
  const text = textContent(tree)
  assert.ok(text.includes(t('analytics.empty')), 'the empty state shows the empty message')
  assert.ok(text.includes(t('analytics.emptyHint')))
  for (const key of ['analytics.period.7d', 'analytics.period.30d', 'analytics.period.all']) {
    assert.ok(text.includes(t(key)), `the period control should include ${t(key)}`)
  }
  assert.equal(text.includes(t('analytics.overview')), false, 'the empty state should not show the populated overview')

  const buttons = collectElements(tree, (node) => node.type === 'button')
  const copy = buttons.find((button) => textContent(button).includes(t('analytics.copy')))
  const clear = buttons.find((button) => textContent(button).includes(clearHistoryLabel(t)))
  assert.ok(copy, 'the copy action exists')
  assert.ok(clear, 'the clear action exists')
  assert.equal(copy.props.disabled, true)
  assert.equal(clear.props.disabled, true)
  assert.equal(hasRawHtmlProp(tree), false)
})

test('LearningDashboard populates every section, keeps deck text as text, and surfaces history failures', () => {
  const { t } = makeT(pure, 'zh')
  const attempts = [
    makeAttempt({
      id: 'dash-a1',
      questionId: 'q1',
      submittedAt: NOW - 2000,
      isCorrect: false,
      selected: [1],
      correctAnswers: [0],
      confidence: 3,
      misconceptionIds: ['always-converges'],
      topic: '含 <b> 标记的考点',
    }),
    makeAttempt({
      id: 'dash-a2',
      questionId: 'q2',
      submittedAt: NOW - 1000,
      isCorrect: true,
      selected: [0],
      correctAnswers: [0],
      confidence: 4,
    }),
  ]
  const deckTitle = '含 <img src=x onerror=alert(1)> 的题集'
  const deck = sampleDeck({ id: 'deck-a', title: deckTitle, questions: [sampleQuestion()] })
  const tree = ui.LearningDashboard({
    attempts,
    decks: [deck],
    t,
    historyError: '历史存储不可用，本次作答未能保存',
    historyNotice: '学习记录已清理 1 条',
    onBack() {},
    onOpenQuestion() {},
    onClearHistory() {},
  })
  const text = textContent(tree)
  for (const key of [
    'analytics.period.7d',
    'analytics.period.30d',
    'analytics.period.all',
    'analytics.overview',
    'analytics.topics',
    'analytics.misconceptions',
    'analytics.history',
  ]) {
    assert.ok(text.includes(t(key)), `populated dashboard should show ${t(key)}`)
  }
  assert.ok(text.includes('%'), 'the overview shows real percentages')

  // History failures are visible but do not hide the sections.
  assert.ok(text.includes('历史存储不可用，本次作答未能保存'))
  assert.ok(text.includes('学习记录已清理 1 条'))
  const alerts = collectElements(tree, (node) => node.props?.role === 'alert')
  assert.ok(alerts.some((node) => textContent(node).includes('历史存储不可用')))
  const statuses = collectElements(tree, (node) => node.props?.role === 'status')
  assert.ok(statuses.some((node) => textContent(node).includes('学习记录已清理 1 条')))

  const buttons = collectElements(tree, (node) => node.type === 'button')
  const copy = buttons.find((button) => textContent(button).includes(t('analytics.copy')))
  const clear = buttons.find((button) => textContent(button).includes(clearHistoryLabel(t)))
  assert.equal(copy.props.disabled, false)
  assert.equal(clear.props.disabled, false)

  // The deck title and topic travel as MathText props, never as raw HTML.
  assert.equal(hasRawHtmlProp(tree), false)
  assert.equal(tree.children.some((child) => child && (child.type === 'script' || child.type === 'img')), false)
  const mathTexts = collectElements(tree, (node) => node.type === ui.MathText).map((node) => String(node.props?.text ?? ''))
  assert.ok(mathTexts.includes(deckTitle), 'the deck title is handed to MathText as text')
  assert.ok(mathTexts.includes('含 <b> 标记的考点'), 'the topic is handed to MathText as text')
  assert.ok(mathTexts.includes('误以为必然收敛'), 'the misconception label comes from deck diagnosis')

  const historyText = textContent(tree)
  assert.ok(historyText.includes(t('confidence.3')), 'the history row shows the recorded confidence level')
  assert.ok(historyText.includes(t('analytics.history.selected')))
})

test('LearningAside summarizes attempts with no copy/clear actions', () => {
  const { t } = makeT(pure, 'zh')
  const empty = ui.LearningAside({ attempts: [], t })
  assert.ok(textContent(empty).includes(t('analytics.asideTitle')))
  assert.ok(textContent(empty).includes(t('analytics.privacyNote')))
  assert.equal(collectElements(empty, (node) => node.type === 'button').length, 0)

  const populated = ui.LearningAside({
    attempts: [
      makeAttempt({ id: 'aside-1', isCorrect: false, selected: [1], confidence: null, submittedAt: NOW }),
      makeAttempt({ id: 'aside-2', questionId: 'q2', submittedAt: NOW + 1, confidence: null }),
    ],
    t,
  })
  const text = textContent(populated)
  assert.ok(text.includes(t('analytics.asideTitle')))
  assert.ok(text.includes(t('analytics.asideExplain')))
  assert.ok(text.includes(t('analytics.attempts')))
  assert.ok(text.includes('%'), 'the aside shows live accuracy')
  assert.equal(collectElements(populated, (node) => node.type === 'button').length, 0)
})

/* ------------------------------------------------ page/storage integration */

test('page mutations never delete history on retry/reset/review; deck deletion purges only after success', () => {
  const page = sourceOf('client/src/page.js')

  for (const name of ['retryQuestion', 'resetDeck', 'startReview', 'openRow']) {
    const body = functionBody(page, name)
    assert.match(body, /setAnswers/, `${name} clears the current answers`)
    assert.equal(/clearLearningHistory|purgeDeckHistory/.test(body), false, `${name} must never clear learning history`)
    assert.equal(/appendAttempt/.test(body), false, `${name} must not append an attempt`)
    assert.match(body, /setConfidence\(null\)/, `${name} resets the confidence mark`)
  }

  const remove = functionBody(page, 'removeDeck')
  const gateAt = remove.indexOf('if (!response.ok || data?.ok !== true)')
  const purgeAt = remove.indexOf('purgeDeckHistory(')
  const catchAt = remove.indexOf('} catch (error) {')
  assert.ok(gateAt >= 0 && purgeAt > gateAt && purgeAt < catchAt, 'purge must run after backend success and never in the failure path')
  assert.equal((remove.match(/purgeDeckHistory\(/g) ?? []).length, 1)
  assert.equal(/clearLearningHistory/.test(remove), false, 'deleting one deck must not clear all history')

  const clear = functionBody(page, 'clearHistory')
  assert.match(clear, /window\.confirm/)
  assert.match(clear, /analytics\.clearConfirm/)
  assert.match(clear, /clearLearningHistory\(/)
  assert.equal(/purgeDeckHistory|STORAGE_KEY|FOLDER_STORAGE_KEY|setAnswers|setMistakes|setDecks|DELETE_ENDPOINT/.test(clear), false)
})

test('recordAnswer creates one attempt per submission and keeps answer/mistake saving independent of history', () => {
  const record = functionBody(sourceOf('client/src/page.js'), 'recordAnswer')
  assert.ok(record.includes('submittedRef.current.has(questionKey)'), 'double submissions are guarded')
  assert.equal((record.match(/appendAttempt\(/g) ?? []).length, 1, 'one answer submission appends at most one attempt')
  assert.match(record, /buildLearningAttempt\(\{/)
  assert.match(record, /createAttemptId\(submittedAt\)/)
  assert.match(record, /questionVersion\(item\)/)
  assert.match(record, /countQuestionAttempts\(/)
  for (const mode of ["'practice'", "'retry'", "'review'", "'transfer'"]) {
    assert.ok(record.includes(mode), `recordAnswer should derive the ${mode} mode`)
  }
  // The history outcome is handled first, then answers/mistakes are written:
  // a failed history write can never swallow the user's answer.
  const appendAt = record.indexOf('appendAttempt(')
  const answersAt = record.indexOf('setAnswers(')
  const mistakesAt = record.indexOf('setMistakes(')
  assert.ok(appendAt > 0 && answersAt > appendAt && mistakesAt > answersAt)
  assert.equal(/if \(!appended\.ok\)[\s\S]{0,200}?return/.test(record), false)
  assert.match(record, /setHistoryError\(/)
  assert.match(record, /setHistoryNotice\(/)
  assert.match(record, /historyRef\.current = appended\.attempts/)
})

test('copy builds the summary locally and writes only to the clipboard on demand', () => {
  const learningUi = sourceOf('client/src/learning-ui.js')
  const writer = functionBody(learningUi, 'learningWriteClipboard')
  assert.match(writer, /navigator\.clipboard/)
  assert.equal(
    /navigator\.clipboard/.test(learningUi.replace(writer, '')),
    false,
    'render code must not touch the clipboard',
  )
  const handleCopy = functionBody(learningUi, 'handleCopy')
  assert.match(handleCopy, /buildLearningSummary\(/)
  assert.match(handleCopy, /learningWriteClipboard\(/)
  assert.match(handleCopy, /setSummaryMarkdown\(/)
  assert.equal(/fetch\(|XMLHttpRequest|localStorage/.test(handleCopy), false, 'copy is user-triggered and does not persist or upload')
})

test('the page wires the confidence picker before options and the local analytics view with visible errors', () => {
  const page = sourceOf('client/src/page.js')
  const pickerAt = page.indexOf('h(ConfidencePicker, {')
  const optionsAt = page.indexOf("className: 'dshq-options'")
  assert.ok(pickerAt >= 0 && optionsAt > pickerAt, 'the confidence picker appears before the options')
  assert.match(page, /value: confidence/)
  assert.match(page, /onChange: setConfidence/)
  assert.match(page, /disabled: picked !== null/)
  assert.ok((page.match(/setConfidence\(null\)/g) ?? []).length >= 5, 'confidence resets on question switches and retry/reset/review')

  for (const needle of [
    "setView('analytics')",
    "t('app.analytics')",
    'h(LearningDashboard, {',
    'attempts: history,',
    'historyError,',
    'historyNotice,',
    'onClearHistory: clearHistory',
    'subscribeHistory(',
  ]) {
    assert.ok(page.includes(needle), `page.js should contain ${needle}`)
  }
  assert.match(page, /h\(LearningAside,\s*\{\s*attempts:\s*history,\s*t,?\s*\}\)/, 'the analytics aside receives attempts and t')
  const historySource = sourceOf('client/src/history.js')
  assert.match(historySource, /HISTORY_KEY/)
  assert.match(historySource, /historyError|readHistory/)
  const styles = sourceOf('client/src/styles.js')
  assert.ok(styles.includes('.dshq-confidence'))
})

/* ----------------------------------------------------- host diagnosis */

function diagnosisDeck() {
  const raw = sampleDeck({ id: 'diag-deck', questions: [sampleQuestion({ id: 'q1' })] })
  raw.questions[0].options[1] = {
    kind: 'text',
    text: '必然收敛',
    note: '漏了学习率条件',
    diagnosis: {
      id: 'always-converges',
      knowledgeId: 'gd.convergence',
      label: '误以为必然收敛',
      category: 'concept',
      extra: 'ignored-by-contract',
    },
  }
  return raw
}

const { normalizeDeck, createDeckTools, createDeckRoutes, loadDecks } = __internal

test('host diagnosis validation accepts valid metadata, preserves note, strips extras and enforces bounds', () => {
  const accepted = normalizeDeck(diagnosisDeck())
  assert.deepEqual(accepted.errors, [])
  const option = accepted.deck.questions[0].options[1]
  assert.deepEqual(option.diagnosis, {
    id: 'always-converges',
    knowledgeId: 'gd.convergence',
    label: '误以为必然收敛',
    category: 'concept',
  })
  assert.equal(option.note, '漏了学习率条件')
  assert.equal('extra' in option.diagnosis, false)

  const maxId = `a${'b'.repeat(79)}`
  const boundary = diagnosisDeck()
  boundary.questions[0].options[1].diagnosis = {
    id: maxId,
    knowledgeId: maxId,
    label: 'x'.repeat(200),
    category: 'transfer',
  }
  const boundaryResult = normalizeDeck(boundary)
  assert.deepEqual(boundaryResult.errors, [])
  assert.equal(boundaryResult.deck.questions[0].options[1].diagnosis.id, maxId)
  assert.equal(boundaryResult.deck.questions[0].options[1].diagnosis.label.length, 200)

  const base = { id: 'cond-boundary', knowledgeId: 'gd.cond', label: '边界', category: 'condition' }
  const cases = [
    ['non-object', 'condition'],
    ['blank id', { ...base, id: '   ' }],
    ['bad id characters', { ...base, id: 'Bad ID' }],
    ['id leading dot', { ...base, id: '.hidden' }],
    ['id too long', { ...base, id: 'a'.repeat(81) }],
    ['bad knowledgeId', { ...base, knowledgeId: 'Bad/Id' }],
    ['blank label', { ...base, label: '   ' }],
    ['label too long', { ...base, label: 'x'.repeat(201) }],
    ['unknown category', { ...base, category: 'other' }],
  ]
  for (const [label, diagnosis] of cases) {
    const raw = diagnosisDeck()
    raw.questions[0].options[1].diagnosis = diagnosis
    const result = normalizeDeck(raw)
    assert.ok(result.errors.length > 0, `diagnosis case "${label}" must be rejected`)
    assert.equal(result.deck, undefined, `diagnosis case "${label}" must not produce a normalized deck`)
  }
})

test('diagnosis does not change option identity/duplicate detection', () => {
  const raw = sampleDeck({ id: 'dup-deck' })
  raw.questions[0].options = [
    { kind: 'text', text: '相同选项' },
    { kind: 'text', text: '相同选项', diagnosis: { id: 'same-misconception', label: '同名误区', category: 'concept' } },
  ]
  raw.questions[0].answer = 0
  const duplicate = normalizeDeck(raw)
  assert.ok(duplicate.errors.some((line) => line.includes('重复')), 'two identical options stay duplicates even when one has a diagnosis')
  assert.equal(duplicate.deck, undefined)

  const shared = sampleDeck({ id: 'shared-diag' })
  shared.questions[0].options = [
    { kind: 'text', text: '选项一', diagnosis: { id: 'shared', label: '共享误区', category: 'concept' } },
    { kind: 'text', text: '选项二', diagnosis: { id: 'shared', label: '共享误区', category: 'concept' } },
    { kind: 'text', text: '选项三' },
  ]
  shared.questions[0].answer = 0
  assert.deepEqual(normalizeDeck(shared).errors, [], 'different options may share a stable diagnosis id')
})

test('a deck with diagnosis round-trips through save and the list route; invalid diagnosis is rejected before writing', async () => {
  const dirs = tempDirs()
  try {
    const stub = stubContext()
    const tools = createDeckTools({ userDir: dirs.userDir })
    const saved = await tools.saveDeckTool.execute({ deck: JSON.stringify(diagnosisDeck()) })
    assert.equal(saved.ok, true, saved.message)
    assert.equal(saved.id, 'diag-deck')

    const routes = createDeckRoutes({
      connection: stub.fence,
      store: { userDir: dirs.userDir },
    })
    const res = makeRes()
    await routes.getDecks(makeReq({ headers: { host: '127.0.0.1:3080' } }), res)
    assert.equal(res.status, 200)
    const listed = res.json()
    assert.equal(listed.decks.length, 1)
    const deck = listed.decks.find((entry) => entry.id === 'diag-deck')
    assert.ok(deck, 'the saved deck is returned by the list route')
    const option = deck.questions[0].options[1]
    assert.deepEqual(option.diagnosis, {
      id: 'always-converges',
      knowledgeId: 'gd.convergence',
      label: '误以为必然收敛',
      category: 'concept',
    })
    assert.equal(option.note, '漏了学习率条件')
    assert.deepEqual(loadDecks({ userDir: dirs.userDir }).decks.map((entry) => entry.id), ['diag-deck'])

    const invalid = diagnosisDeck()
    invalid.questions[0].options[1].diagnosis = { id: 'Bad ID' }
    const rejected = await tools.saveDeckTool.execute({ deck: JSON.stringify(invalid) })
    assert.equal(rejected.ok, false)
    assert.equal(rejected.code, 'invalid-deck')
    assert.ok(Array.isArray(rejected.errors) && rejected.errors.length > 0)
    assert.deepEqual(loadDecks({ userDir: dirs.userDir }).decks.map((entry) => entry.id), ['diag-deck'], 'the rejected save must not write or overwrite a deck')
  } finally {
    dirs.cleanup()
  }
})

test('the page keeps answer shortcuts alive from a focused confidence radio and the shipped bundle contains the handling', () => {
  const page = sourceOf('client/src/page.js')
  assert.match(page, /targetTag === 'INPUT' && target\.type === 'radio'/)
  assert.match(page, /targetTag === 'INPUT' && !isRadio/)
  assert.match(page, /if \(isRadio && \(key === 'ArrowLeft' \|\| key === 'ArrowRight'\)\) return/)
  const bundle = sourceOf('client.js')
  assert.ok(bundle.includes("targetTag === 'INPUT' && target.type === 'radio'"), 'generated client.js must include the radio-aware shortcut guard')
  assert.ok(bundle.includes('if (isRadio && (key === \'ArrowLeft\' || key === \'ArrowRight\')) return'))
})

test('the dashboard period view uses global first identities and the summary follows the selected period', () => {
  const ui = sourceOf('client/src/learning-ui.js')
  const analytics = sourceOf('client/src/analytics.js')
  assert.match(ui, /buildQuizDashboardView\(safeAttempts, \{[\s\S]*?now,/)
  assert.match(ui, /buildQuizDashboardView\(safeAttempts, \{[\s\S]*?period,/)
  assert.match(ui, /buildQuizOverview\(safeAttempts\)/)
  assert.match(analytics, /summarizeAttempts\(filtered, \{ firstSource: safeAttempts \}\)/)
  assert.match(analytics, /groupAttemptsByTopic\(filtered, \{ firstSource: safeAttempts \}\)/)
  assert.match(ui, /buildLearningSummary\(safeAttempts, \{[\s\S]*?period,\s*periodLabel,/)
  assert.match(ui, /const hasStoredData = typeof canClear === 'boolean' \? canClear : !isEmpty/)
  const page = sourceOf('client/src/page.js')
  assert.match(page, /canClear: canClearHistory/)
  assert.match(page, /hasHistoryData\(\)/)
  assert.match(page, /historyPrunedBytes/)
  assert.match(page, /setHistoryNotice\(notices\.length > 0 \? notices\.join\(' '\) : null\)/)
  assert.match(page, /analytics\.attemptsAll/, 'header attempt chip must be marked all-time')
  assert.match(page, /analytics\.firstAccuracyAll/, 'header first-attempt chip must be marked all-time')
  assert.match(page, /analytics\.highConfidenceErrorsAll/, 'header HCE chip must be marked all-time')
  assert.match(ui, /analytics\.asideAllTime/, 'aside must state that its figures use all local history')
})

test('LearningDashboard keeps clear available for a stored-but-corrupt history and disables copy when no valid attempts remain', () => {
  const { t } = makeT(pure, 'zh')
  const tree = ui.LearningDashboard({
    attempts: [],
    decks: [],
    t,
    historyError: t('analytics.historyCorrupt'),
    historyNotice: null,
    canClear: true,
    onBack() {},
    onOpenQuestion() {},
    onClearHistory() {},
  })
  const buttons = collectElements(tree, (node) => node.type === 'button')
  const copy = buttons.find((button) => textContent(button).includes(t('analytics.copy')))
  const clear = buttons.find((button) => textContent(button).includes(clearHistoryLabel(t)))
  assert.ok(copy && clear)
  assert.equal(copy.props.disabled, true)
  assert.equal(clear.props.disabled, false, 'corrupt but stored history must remain clearable')
  assert.ok(textContent(tree).includes(t('analytics.historyCorrupt')))
})
