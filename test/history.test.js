/**
 * Learning-history regression tests without a browser.
 *
 * Loads the generated `client.js` in a `node:vm` context (the same pattern as
 * `test/client.test.js`) and drives the top-level history helpers that the
 * bundle shares with the factory.  The vm deliberately has no TextEncoder /
 * crypto / navigator, so loading and fallback paths are exercised for real.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

function loadClient() {
  const source = readFileSync(join(ROOT, 'client.js'), 'utf8')
  let config = null
  const context = vm.createContext({
    window: {
      __ModuleLoader__: { load(candidate) { config = candidate } },
      location: { href: 'http://127.0.0.1:3080/' },
      localStorage: { getItem: () => null, setItem() {} },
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

  // Materialize the factory too, mirroring client.test.js.  History helpers are
  // top-level, so a transient failure in an unrelated factory module must not
  // hide their results.
  try {
    const react = {
      createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
      Fragment: 'Fragment',
      useCallback: (fn) => fn,
      useEffect() {},
      useMemo: (fn) => fn(),
      useRef: () => ({}),
      useState: (value) => [value, () => {}],
    }
    const exported = config.factory((name) => {
      if (name === 'react') return react
      if (name === '@deepseek-ai/dsh-client-ui-primitives') return { MarkdownText() {} }
      throw new Error(`unexpected require(${name})`)
    })
    const ctx = {
      effect(fn) { return fn() },
      locale: { register() { return () => {} }, bind() { return (key) => key } },
      slots: {
        inject(name, fn) { fn() },
        register() { return () => {} },
      },
      layout: { selectPanel() {} },
    }
    exported.apply(ctx)
  } catch {
    /* other agents' factory modules are out of scope for this file */
  }

  return {
    config,
    context,
    run: (expression) => vm.runInContext(expression, context),
    runWith(values, expression) {
      const names = Object.keys(values)
      for (const name of names) context[name] = values[name]
      try {
        return vm.runInContext(expression, context)
      } finally {
        for (const name of names) delete context[name]
      }
    },
  }
}

const client = loadClient()
const KEY = client.run('HISTORY_KEY')
const BACKUP_KEY = client.run('HISTORY_BACKUP_KEY')
const STORAGE_KEY = client.run('STORAGE_KEY')

/** JSON bridge across the vm realm boundary (also drops undefined). */
const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))

/* --------------------------------------------------------------- fixtures */

const GOLDEN_QUESTION = {
  id: 'q1',
  topic: ' 卷积 ',
  prompt: 'p',
  conditions: 'c',
  inputs: [
    { label: 'X', matrix: [[1, 2], [3, 4]], extra: 1 },
    { label: 'b', scalar: -1 },
  ],
  options: [
    { kind: 'matrix', matrix: [[2]], note: 'n', diagnosis: { id: 'm1' } },
    { kind: 'matrix', matrix: [[3]], diagnosis: { id: 'm2' } },
    { kind: 'matrix', matrix: [[4]] },
  ],
  answer: 0,
  formula: 'f',
  steps: [{ title: 's', body: 'b' }],
  knowledgeIds: ['k1', 'k1', ' k2 '],
  variantFamilyId: ' fam ',
}
const GOLDEN_VERSION = 'qfv1:05ca1bcd3cf4535e'

const BASE_QUESTION = {
  id: 'conv-1',
  topic: ' 单通道卷积 ',
  level: '进阶·找错',
  prompt: '计算卷积输出 y。',
  conditions: 'P=0，S=1',
  inputs: [
    { label: 'X', matrix: [[1, 2], [3, 4]], note: 'not hashed' },
    { label: 'b', scalar: -1 },
  ],
  options: [
    { kind: 'matrix', matrix: [[2]], note: '漏加偏置', diagnosis: { id: 'conv-miss-bias' } },
    { kind: 'matrix', matrix: [[3]], note: '符号错误', diagnosis: { id: 'conv-sign' } },
    { kind: 'matrix', matrix: [[4]], note: '没有诊断' },
  ],
  answer: 0,
  formula: '$y$',
  pitfall: '偏置只加一次',
  steps: [{ title: '第 1 步', body: '...' }],
  knowledgeIds: ['conv', ' bias ', 'conv'],
  variantFamilyId: ' conv-family ',
}

const MULTI_QUESTION = {
  id: 'multi-1',
  topic: '多选',
  prompt: '选出正确的两项。',
  conditions: '',
  inputs: [],
  options: [
    { kind: 'text', text: 'A 正确', diagnosis: { id: 'multi-a' } },
    { kind: 'text', text: 'B 错误', diagnosis: { id: 'multi-b' } },
    { kind: 'text', text: 'C 正确' },
    { kind: 'text', text: 'D 错误', diagnosis: { id: 'multi-d' } },
  ],
  answers: [2, 0],
  knowledgeIds: [],
}

const BASE_DECK = {
  id: 'deck-conv',
  title: '卷积专项',
  subject: ' 机器学习 ',
  description: 'desc',
  notes: [{ title: 't', body: 'b' }],
  questions: [BASE_QUESTION, MULTI_QUESTION],
}

/* --------------------------------------------------------------- helpers */

function memoryStorage() {
  const data = new Map()
  const calls = []
  const storage = {
    data,
    calls,
    failGet: false,
    failSet: false,
    failRemove: false,
    setPlan: null,
    getItem(key) {
      calls.push({ op: 'get', key })
      if (storage.failGet) throw new Error('get failed')
      return data.has(key) ? data.get(key) : null
    },
    setItem(key, value) {
      calls.push({ op: 'set', key, value })
      if (storage.setPlan) {
        const failure = storage.setPlan(key, value, calls.length)
        if (failure) throw failure
      }
      if (storage.failSet) throw new Error('set failed')
      data.set(key, String(value))
    },
    removeItem(key) {
      calls.push({ op: 'remove', key })
      if (storage.failRemove) throw new Error('remove failed')
      data.delete(key)
    },
  }
  return storage
}

function quotaError(message = 'quota exceeded') {
  const error = new Error(message)
  error.name = 'QuotaExceededError'
  error.code = 22
  return error
}

const setCalls = (storage, key) => storage.calls.filter(
  (call) => call.op === 'set' && (key === undefined || call.key === key),
)
/** Exact raw schema-1 flat store, for dedicated legacy read/migration tests. */
const legacyStoreText = (attempts) => JSON.stringify({ schemaVersion: 1, attempts })
/** Literal schema-2 event store, for opaque/quarantined/partial event stores. */
const eventStoreText = (events) => JSON.stringify({ schemaVersion: 2, events })
/** Current schema-2 store text built by the shipped serializer from attempts. */
const storeText = (items) => client.runWith({ list: items }, 'serializeHistory(list)')
/** Canonical quiz.attempt event for one flat attempt (host-realm plain data). */
const quizEvent = (value) => plain(client.runWith({ value }, 'toQuizAttemptEvent(value)'))

function buildInput(overrides = {}) {
  return {
    id: 'attempt-1',
    deck: BASE_DECK,
    question: BASE_QUESTION,
    selected: 0,
    confidence: 2,
    submittedAt: 1_700_000_000_000,
    startedAt: 1_699_999_998_000,
    mode: 'practice',
    explanationViewedBefore: false,
    attemptNumber: 1,
    ...overrides,
  }
}

/** Build an attempt inside the vm and return host-realm plain data. */
function buildAttempt(overrides = {}) {
  const input = buildInput(overrides)
  const text = client.runWith({ input }, 'JSON.stringify(buildLearningAttempt(input))')
  return text === undefined ? undefined : JSON.parse(text)
}

function attempt(overrides = {}) {
  const built = buildAttempt(overrides)
  assert.notEqual(built, null, 'fixture attempt must build')
  return built
}

const versionOf = (question) => client.runWith({ question }, 'questionVersion(question)')
const normalized = (raw) => plain(client.runWith({ raw }, 'normalizeAttempt(raw)'))
const parse = (raw) => plain(client.runWith({ raw }, 'parseHistory(raw)'));
const read = (mem) => plain(client.runWith({ mem }, 'readHistory(mem)'))

function append(mem, value, options = {}) {
  return plain(client.runWith(
    { mem, value, options },
    'appendAttempt(value, Object.assign({ storage: mem }, options))',
  ))
}

function clear(mem) {
  return plain(client.runWith({ mem }, 'clearLearningHistory(mem)'))
}

function purge(mem, deckId) {
  return plain(client.runWith({ mem, deckId }, 'purgeDeckHistory(deckId, mem)'))
}

function count(list, deckId, questionId, version) {
  return client.runWith(
    { list, deckId, questionId, version },
    'countQuestionAttempts(list, deckId, questionId, version)',
  )
}

function preload(mem, attempts) {
  mem.data.set(KEY, storeText(attempts))
  return mem
}

function fakeEventTarget() {
  const handlers = []
  return {
    handlers,
    addEventListener(type, fn) {
      handlers.push({ type, fn })
    },
    removeEventListener(type, fn) {
      const index = handlers.findIndex((entry) => entry.type === type && entry.fn === fn)
      if (index >= 0) handlers.splice(index, 1)
    },
    fire(event) {
      for (const entry of [...handlers]) entry.fn(event)
    },
  }
}

/* ------------------------------------------------------- constants + hash */

test('history constants are frozen and match the schema contract', () => {
  assert.equal(client.run('HISTORY_SCHEMA_VERSION'), 1)
  assert.equal(client.run('HISTORY_STORE_SCHEMA_VERSION'), 2)
  assert.equal(client.run('LEARNING_STORE_SCHEMA_VERSION'), 2)
  assert.equal(client.run('LEARNING_EVENT_SCHEMA_VERSION'), 1)
  assert.equal(client.run('QUIZ_EVENT_SOURCE'), 'quiz')
  assert.equal(client.run('QUIZ_EVENT_TYPE'), 'quiz.attempt')
  assert.deepEqual(plain(client.run('CONFIDENCE_LEVELS')), [1, 2, 3, 4])
  assert.equal(client.run('Object.isFrozen(CONFIDENCE_LEVELS)'), true)
  assert.deepEqual(plain(client.run('LEARNING_MODES')), ['practice', 'retry', 'review', 'transfer'])
  assert.equal(client.run('Object.isFrozen(LEARNING_MODES)'), true)
  assert.equal(KEY, 'dsh-quiz:history:v1')
  assert.equal(BACKUP_KEY, 'dsh-quiz:history:v1:backup')
  assert.equal(client.run('HISTORY_MAX_ATTEMPTS'), 2000)
  assert.equal(client.run('HISTORY_MAX_BYTES'), 512 * 1024)
})

test('canonicalQuestionForVersion has the frozen shape and questionVersion locks a golden hash', () => {
  const version = versionOf(GOLDEN_QUESTION)
  assert.equal(version, GOLDEN_VERSION)
  assert.match(version, /^qfv1:[0-9a-f]{16}$/)
  assert.equal(versionOf(GOLDEN_QUESTION), version)

  const canonical = plain(client.runWith({ q: GOLDEN_QUESTION }, 'canonicalQuestionForVersion(q)'))
  assert.deepEqual(canonical, {
    prompt: 'p',
    conditions: 'c',
    inputs: [
      { label: 'X', matrix: [[1, 2], [3, 4]] },
      { label: 'b', scalar: -1 },
    ],
    options: [
      { kind: 'matrix', matrix: [[2]] },
      { kind: 'matrix', matrix: [[3]] },
      { kind: 'matrix', matrix: [[4]] },
    ],
    kind: 'single',
    answers: [0],
  })
  assert.deepEqual(Object.keys(canonical), ['prompt', 'conditions', 'inputs', 'options', 'kind', 'answers'])
  for (const option of canonical.options) {
    assert.deepEqual(Object.keys(option), ['kind', 'matrix'])
  }
  for (const excluded of ['id', 'topic', 'level', 'formula', 'steps', 'pitfall', 'knowledgeIds', 'variantFamilyId']) {
    assert.equal(excluded in canonical, false, `${excluded} must not be canonical`)
  }

  const bare = plain(client.runWith({ q: { prompt: 'x' } }, 'canonicalQuestionForVersion(q)'))
  assert.deepEqual(bare, { prompt: 'x', conditions: '', inputs: [], options: [], kind: 'single', answers: [] })

  for (const invalid of [null, undefined, [], 'x', 42, true]) {
    assert.equal(client.runWith({ q: invalid }, 'canonicalQuestionForVersion(q)'), null)
    assert.equal(versionOf(invalid), null)
  }
})

test('questionVersion tracks answer semantics and ignores editorial fields', () => {
  const changed = [
    { prompt: 'different' },
    { conditions: 'different' },
    { inputs: [{ label: 'X', matrix: [[9, 2], [3, 4]] }, { label: 'b', scalar: -1 }] },
    { inputs: [{ label: 'b', scalar: -1 }, { label: 'X', matrix: [[1, 2], [3, 4]] }] },
    { inputs: [{ label: 'X2', matrix: [[1, 2], [3, 4]], extra: 1 }, { label: 'b', scalar: -1 }] },
    { inputs: [{ label: 'X', matrix: [[1, 2], [3, 4]], extra: 1 }, { label: 'b', scalar: 7 }] },
    { inputs: [{ label: 'X', matrix: [[1, 2], [3, 4]] }] },
    { options: [GOLDEN_QUESTION.options[1], GOLDEN_QUESTION.options[0], GOLDEN_QUESTION.options[2]] },
    {
      options: [
        { kind: 'matrix', matrix: [[9]], note: 'n', diagnosis: { id: 'm1' } },
        { kind: 'matrix', matrix: [[3]], diagnosis: { id: 'm2' } },
        { kind: 'matrix', matrix: [[4]] },
      ],
    },
    {
      options: [
        { kind: 'text', text: '2', note: 'n', diagnosis: { id: 'm1' } },
        { kind: 'matrix', matrix: [[3]], diagnosis: { id: 'm2' } },
        { kind: 'matrix', matrix: [[4]] },
      ],
    },
    { options: GOLDEN_QUESTION.options.slice(0, 2) },
    { answer: 1 },
    { answers: [0] },
  ]
  for (const patch of changed) {
    const version = versionOf({ ...GOLDEN_QUESTION, ...patch })
    assert.notEqual(version, GOLDEN_VERSION, `expected a different version for ${JSON.stringify(patch)}`)
  }

  const textQuestion = {
    prompt: 'x', options: [{ kind: 'text', text: 'alpha' }, { kind: 'text', text: 'beta' }], answer: 1,
  }
  assert.notEqual(
    versionOf(textQuestion),
    versionOf({ ...textQuestion, options: [{ kind: 'text', text: 'alpha' }, { kind: 'text', text: 'gamma' }] }),
  )
  assert.notEqual(
    versionOf(textQuestion),
    versionOf({ ...textQuestion, options: [{ kind: 'matrix', matrix: [[1]] }, { kind: 'text', text: 'beta' }] }),
  )
  assert.notEqual(versionOf(GOLDEN_QUESTION), versionOf({ ...GOLDEN_QUESTION, conditions: 'other' }))
  assert.notEqual(versionOf(textQuestion), versionOf({ ...textQuestion, answer: 0 }))

  // conditions absent vs '' are the same; duplicate/unsorted correct indexes are the same
  const noConditions = { ...GOLDEN_QUESTION }
  delete noConditions.conditions
  assert.equal(versionOf(noConditions), versionOf({ ...GOLDEN_QUESTION, conditions: '' }))
  const noPrompt = { ...GOLDEN_QUESTION }
  delete noPrompt.prompt
  assert.equal(versionOf(noPrompt), versionOf({ ...GOLDEN_QUESTION, prompt: '' }))
  assert.equal(
    versionOf(MULTI_QUESTION),
    versionOf({ ...MULTI_QUESTION, answers: [0, 2, 2] }),
  )
  assert.notEqual(versionOf(MULTI_QUESTION), versionOf({ ...MULTI_QUESTION, answers: [0, 1] }))
  assert.notEqual(
    versionOf({ ...MULTI_QUESTION, answer: 0, answers: undefined }),
    versionOf({ ...MULTI_QUESTION, answer: 0 }),
  )

  // editorial fields and deck metadata never change the fingerprint
  const editorial = JSON.parse(JSON.stringify(GOLDEN_QUESTION))
  editorial.id = 'another-id'
  editorial.topic = '另一个知识点'
  editorial.level = '入门'
  editorial.formula = 'another formula'
  editorial.steps = [{ title: 'x', body: 'y' }]
  editorial.pitfall = 'another pitfall'
  editorial.knowledgeIds = ['z']
  editorial.variantFamilyId = 'other-family'
  editorial.title = 'deck title'
  editorial.subject = 'subject'
  editorial.description = 'description'
  editorial.notes = [{ title: 'n', body: 'b' }]
  editorial.options[0].note = 'changed note'
  editorial.options[0].diagnosis = { id: 'changed-diagnosis', label: 'changed' }
  editorial.options[1].diagnosis = { id: 'changed-diagnosis-2' }
  editorial.options[2].note = 'added note'
  editorial.inputs[0].note = 'changed input note'
  editorial.inputs[1].extra = { anything: true }
  assert.equal(versionOf(editorial), GOLDEN_VERSION)
})

/* ---------------------------------------------------------------- ids */

test('createAttemptId is unique, bounded and prefers crypto.randomUUID', () => {
  const ids = plain(client.runWith(
    { crypto: undefined },
    'Array.from({ length: 64 }, () => createAttemptId(1700000000000, () => 0.42))',
  ))
  assert.equal(ids.length, 64)
  assert.equal(new Set(ids).size, 64)
  for (const id of ids) {
    assert.equal(typeof id, 'string')
    assert.ok(id.length >= 1 && id.length <= 128)
    assert.match(id, /^att-/)
  }
  const fallback = client.runWith({ crypto: undefined }, 'createAttemptId(1700000000000, () => 0.42)')
  assert.match(fallback, /^att-/)

  assert.equal(
    client.runWith({ crypto: { randomUUID: () => 'uuid-fixed' } }, 'createAttemptId(1, () => 0.5)'),
    'uuid-fixed',
  )
  for (const randomUUID of [
    () => { throw new Error('unavailable') },
    () => '',
    () => 'x'.repeat(200),
    () => 42,
  ]) {
    const id = client.runWith({ crypto: { randomUUID } }, 'createAttemptId(5, () => 0.25)')
    assert.equal(typeof id, 'string')
    assert.ok(id.length >= 1 && id.length <= 128)
    assert.match(id, /^att-/)
  }

  const weird = plain(client.runWith(
    { crypto: undefined },
    'Array.from({ length: 8 }, (_, index) => createAttemptId(index === 0 ? NaN : 1, () => { throw new Error("r") }))',
  ))
  assert.equal(new Set(weird).size, 8)
  for (const id of weird) assert.equal(typeof id, 'string')
})

/* ------------------------------------------------------- misconception data */

test('misconceptionEvidence computes set differences from selected wrong options only', () => {
  const evidence = (question, selected) => plain(
    client.runWith({ question, selected }, 'misconceptionEvidence(question, selected)'),
  )

  assert.deepEqual(evidence(BASE_QUESTION, 1), {
    falsePositiveIndexes: [1],
    falseNegativeIndexes: [0],
    misconceptionIds: ['conv-sign'],
  })
  assert.deepEqual(evidence(BASE_QUESTION, 0), {
    falsePositiveIndexes: [],
    falseNegativeIndexes: [],
    misconceptionIds: [],
  })
  assert.deepEqual(evidence(MULTI_QUESTION, [0, 1]), {
    falsePositiveIndexes: [1],
    falseNegativeIndexes: [2],
    misconceptionIds: ['multi-b'],
  })
  assert.deepEqual(evidence(MULTI_QUESTION, [2, 1, 1, 0]), {
    falsePositiveIndexes: [1],
    falseNegativeIndexes: [],
    misconceptionIds: ['multi-b'],
  })
  assert.deepEqual(evidence(MULTI_QUESTION, [1, 0, 0]), {
    falsePositiveIndexes: [1],
    falseNegativeIndexes: [2],
    misconceptionIds: ['multi-b'],
  })
  assert.deepEqual(evidence(MULTI_QUESTION, [0, 2]), {
    falsePositiveIndexes: [],
    falseNegativeIndexes: [],
    misconceptionIds: [],
  })
  assert.deepEqual(evidence(MULTI_QUESTION, 2), {
    falsePositiveIndexes: [],
    falseNegativeIndexes: [0],
    misconceptionIds: [],
  })

  // note text is never mined for ids; a wrong option without diagnosis yields none
  const noDiagnosis = {
    ...BASE_QUESTION,
    options: [
      { kind: 'matrix', matrix: [[2]], note: 'correct option' },
      { kind: 'matrix', matrix: [[3]], note: 'diagnosis id would be "note-id"' },
      { kind: 'matrix', matrix: [[4]], diagnosis: { note: 'text without id' } },
    ],
  }
  assert.deepEqual(evidence(noDiagnosis, 1), {
    falsePositiveIndexes: [1],
    falseNegativeIndexes: [0],
    misconceptionIds: [],
  })

  // duplicate ids collapse in first-seen (false-positive index) order; empty ids drop
  const dupes = {
    id: 'dup',
    prompt: 'p',
    options: [
      { kind: 'text', text: 'a' },
      { kind: 'text', text: 'b', diagnosis: { id: 'dup' } },
      { kind: 'text', text: 'c', diagnosis: { id: 'first' } },
      { kind: 'text', text: 'd', diagnosis: { id: 'dup' } },
      { kind: 'text', text: 'e', diagnosis: { id: '   ' } },
      { kind: 'text', text: 'f', diagnosis: { id: '' } },
      { kind: 'text', text: 'g', diagnosis: { id: 7 } },
      { kind: 'text', text: 'h', diagnosis: {} },
    ],
    answer: 0,
  }
  assert.deepEqual(evidence(dupes, [1, 2, 3, 4, 5, 6, 7]), {
    falsePositiveIndexes: [1, 2, 3, 4, 5, 6, 7],
    falseNegativeIndexes: [0],
    misconceptionIds: ['dup', 'first'],
  })

  // junk selections normalize rather than throw
  assert.deepEqual(evidence(BASE_QUESTION, 'junk'), {
    falsePositiveIndexes: [],
    falseNegativeIndexes: [0],
    misconceptionIds: [],
  })
  assert.deepEqual(evidence(BASE_QUESTION, [0, 'x', 1.5, -1]), {
    falsePositiveIndexes: [],
    falseNegativeIndexes: [],
    misconceptionIds: [],
  })
  assert.deepEqual(evidence(null, [0]), {
    falsePositiveIndexes: [0],
    falseNegativeIndexes: [],
    misconceptionIds: [],
  })
})

/* ------------------------------------------------------- buildLearningAttempt */

test('buildLearningAttempt emits the frozen field order and values', () => {
  const built = buildAttempt({
    id: 'a1',
    deck: { id: ' deck-1 ', subject: ' 数学 ' },
    question: GOLDEN_QUESTION,
    selected: 1,
    confidence: 2,
    submittedAt: 100.9,
    startedAt: 50.2,
    attemptNumber: 2,
    mode: 'retry',
    explanationViewedBefore: true,
  })
  const expected = {
    schemaVersion: 1,
    id: 'a1',
    deckId: 'deck-1',
    questionId: 'q1',
    questionVersion: GOLDEN_VERSION,
    subject: '数学',
    topic: '卷积',
    knowledgeIds: ['k1', 'k2'],
    selected: [1],
    correctAnswers: [0],
    isCorrect: false,
    confidence: 2,
    submittedAt: 100,
    startedAt: 50,
    activeDurationMs: 50,
    attemptNumber: 2,
    mode: 'retry',
    explanationViewedBefore: true,
    misconceptionIds: ['m2'],
    variantFamilyId: 'fam',
  }
  assert.deepEqual(built, expected)
  assert.deepEqual(Object.keys(built), Object.keys(expected))

  // multi-select: exact set equality, only wrong selected options contribute ids
  const multi = attempt({
    id: 'm1', deck: { id: 'deck-multi', subject: '' }, question: MULTI_QUESTION,
    selected: [0, 1], submittedAt: 500, startedAt: undefined,
  })
  assert.deepEqual(multi.selected, [0, 1])
  assert.deepEqual(multi.correctAnswers, [0, 2])
  assert.equal(multi.isCorrect, false)
  assert.deepEqual(multi.misconceptionIds, ['multi-b'])
  assert.deepEqual(Object.keys(multi).filter((key) => key === 'startedAt' || key === 'activeDurationMs'), [])

  const multiCorrect = attempt({
    id: 'm2', deck: { id: 'deck-multi', subject: '' }, question: MULTI_QUESTION,
    selected: [2, 0, 2], submittedAt: 500, startedAt: undefined,
  })
  assert.deepEqual(multiCorrect.selected, [0, 2])
  assert.equal(multiCorrect.isCorrect, true)
  assert.deepEqual(multiCorrect.misconceptionIds, [])

  const partial = attempt({
    id: 'm3', deck: { id: 'deck-multi', subject: '' }, question: MULTI_QUESTION,
    selected: [2], submittedAt: 500, startedAt: undefined,
  })
  assert.equal(partial.isCorrect, false, 'multi-select has no partial credit')
  assert.deepEqual(partial.misconceptionIds, [])

  // single-choice number selection, duplicates and wrong answer
  const single = attempt({ id: 's1', selected: 0, submittedAt: 10, startedAt: undefined })
  assert.deepEqual(single.selected, [0])
  assert.equal(single.isCorrect, true)
  assert.deepEqual(single.misconceptionIds, [])
  const wrong = attempt({ id: 's2', selected: [2, 2], submittedAt: 10, startedAt: undefined })
  assert.deepEqual(wrong.selected, [2])
  assert.equal(wrong.isCorrect, false)
  assert.deepEqual(wrong.misconceptionIds, [], 'option 2 has no diagnosis')

  // variantFamilyId prefers an explicit input, then question.variantFamilyId
  assert.equal(attempt({ id: 'v1', submittedAt: 10, startedAt: undefined }).variantFamilyId, 'conv-family')
  assert.equal(
    attempt({ id: 'v2', submittedAt: 10, startedAt: undefined, variantFamilyId: ' override ' }).variantFamilyId,
    'override',
  )
  assert.equal(
    attempt({
      id: 'v3', submittedAt: 10, startedAt: undefined, variantFamilyId: '   ',
    }).variantFamilyId,
    'conv-family',
  )
  const noFamily = { ...BASE_QUESTION }
  delete noFamily.variantFamilyId
  assert.equal('variantFamilyId' in attempt({ id: 'v4', question: noFamily, submittedAt: 10, startedAt: undefined }), false)
})

test('buildLearningAttempt validates identity, selection, timestamps and defaults', () => {
  assert.equal(client.run('buildLearningAttempt()'), null)
  assert.equal(buildAttempt({ deck: null }), null)
  assert.equal(buildAttempt({ question: null }), null)

  for (const bad of [null, undefined, [], 'x', 5]) {
    assert.equal(
      client.runWith({ deck: bad }, 'buildLearningAttempt({ deck, question: {}, selected: 0 })'),
      null,
    )
    assert.equal(
      client.runWith({ question: bad }, 'buildLearningAttempt({ deck: { id: "d" }, question, selected: 0 })'),
      null,
    )
  }
  const badIds = [undefined, null, '', '   ', 7, 'x'.repeat(129)]
  for (const badId of badIds) {
    assert.equal(buildAttempt({ deck: { id: badId, subject: '' }, submittedAt: 10, startedAt: undefined }), null)
    assert.equal(
      buildAttempt({ question: { ...BASE_QUESTION, id: badId }, submittedAt: 10, startedAt: undefined }),
      null,
    )
  }
  assert.equal(buildAttempt({ id: 'x'.repeat(129) }), null)
  assert.equal(attempt({ id: 'x'.repeat(128) }).id.length, 128)
  const generated = attempt({ id: undefined, submittedAt: 10, startedAt: undefined })
  assert.equal(typeof generated.id, 'string')
  assert.ok(generated.id.length >= 1 && generated.id.length <= 128)
  const blankId = attempt({ id: '   ', submittedAt: 10, startedAt: undefined })
  assert.equal(typeof blankId.id, 'string')
  assert.ok(blankId.id.length >= 1 && blankId.id.length <= 128)
  assert.equal(
    attempt({ id: 'q1', deck: { id: ' d ', subject: '' }, question: { ...BASE_QUESTION, id: ' q ' }, submittedAt: 10, startedAt: undefined }).questionId,
    'q',
  )

  // questions without a usable answer cannot produce a normalized attempt
  const noAnswer = { ...BASE_QUESTION }
  delete noAnswer.answer
  assert.equal(buildAttempt({ question: noAnswer }), null)
  assert.equal(buildAttempt({ question: { ...MULTI_QUESTION, answers: [] } }), null)
  assert.equal(buildAttempt({ question: { ...MULTI_QUESTION, answers: ['0', -1] } }), null)

  // selected must be a nonnegative integer or a nonempty array of nonnegative integers
  for (const selected of [undefined, null, '', '0', [], [-1], [1.5], ['0'], [0, -1], [0, '1'], true, {}]) {
    assert.equal(buildAttempt({ selected }), null, `selected ${JSON.stringify(selected)} must be rejected`)
  }
  assert.deepEqual(attempt({ selected: 0 }).selected, [0])
  assert.deepEqual(attempt({ selected: [0, 0] }).selected, [0])

  // timestamps
  for (const submittedAt of [null, NaN, Infinity, -Infinity, '100', {}]) {
    assert.equal(buildAttempt({ submittedAt }), null)
  }
  const nowAttempt = attempt({ submittedAt: undefined, startedAt: undefined })
  assert.equal(Number.isInteger(nowAttempt.submittedAt), true)
  assert.ok(Math.abs(nowAttempt.submittedAt - Date.now()) < 60_000)
  assert.equal('startedAt' in nowAttempt, false)
  assert.equal('activeDurationMs' in nowAttempt, false)

  const timed = attempt({ id: 't1', submittedAt: 1000, startedAt: 400 })
  assert.equal(timed.startedAt, 400)
  assert.equal(timed.activeDurationMs, 600)
  const sameMoment = attempt({ id: 't2', submittedAt: 1000, startedAt: 1000 })
  assert.equal(sameMoment.activeDurationMs, 0)
  const lateStart = attempt({ id: 't3', submittedAt: 1000, startedAt: 1500 })
  assert.equal(lateStart.startedAt, 1500)
  assert.equal('activeDurationMs' in lateStart, false)
  for (const startedAt of ['x', NaN, Infinity, null]) {
    const built = attempt({ id: 't4', submittedAt: 1000, startedAt })
    assert.equal('startedAt' in built, false)
    assert.equal('activeDurationMs' in built, false)
  }

  // confidence: only integers 1..4, otherwise null (never a default level)
  for (const confidence of [0, 5, '3', undefined, null, 2.5, true]) {
    assert.equal(buildAttempt({ confidence }).confidence, null)
  }
  for (const confidence of [1, 2, 3, 4]) {
    assert.equal(buildAttempt({ confidence }).confidence, confidence)
  }

  // mode: valid values kept, anything else falls back to practice
  for (const mode of ['practice', 'retry', 'review', 'transfer']) {
    assert.equal(buildAttempt({ mode }).mode, mode)
  }
  for (const mode of ['', 'other', null, 1, undefined]) {
    assert.equal(buildAttempt({ mode }).mode, 'practice')
  }

  // attemptNumber and explanationViewedBefore defaults
  for (const invalid of [0, -1, 1.5, '2', null, undefined]) {
    assert.equal(buildAttempt({ attemptNumber: invalid }).attemptNumber, 1)
  }
  assert.equal(buildAttempt({ attemptNumber: 7 }).attemptNumber, 7)
  assert.equal(buildAttempt({ explanationViewedBefore: true }).explanationViewedBefore, true)
  assert.equal(buildAttempt({ explanationViewedBefore: false }).explanationViewedBefore, false)
  assert.equal(buildAttempt({ explanationViewedBefore: 'true' }).explanationViewedBefore, false)
  assert.equal(buildAttempt({ explanationViewedBefore: undefined }).explanationViewedBefore, false)

  // knowledge list: unique, trimmed, nonempty strings only
  const knowledge = attempt({
    knowledgeIds: undefined, submittedAt: 10, startedAt: undefined,
    question: { ...BASE_QUESTION, knowledgeIds: ['a', 'a', ' b ', '', 4, null] },
  })
  assert.deepEqual(knowledge.knowledgeIds, ['a', 'b'])
  const noKnowledge = attempt({
    submittedAt: 10, startedAt: undefined,
    question: { ...BASE_QUESTION, knowledgeIds: 'not-an-array' },
  })
  assert.deepEqual(noKnowledge.knowledgeIds, [])
  assert.deepEqual(
    attempt({ submittedAt: 10, startedAt: undefined, deck: { id: 'd' }, question: { ...BASE_QUESTION, topic: undefined } }).topic,
    '',
  )

  // pure: input question/selection objects are not mutated
  const frozenQuestion = JSON.parse(JSON.stringify(GOLDEN_QUESTION))
  const before = JSON.stringify(frozenQuestion)
  const mutation = client.runWith(
    { question: frozenQuestion },
    `(() => {
      const built = buildLearningAttempt({
        id: 'mut', deck: { id: 'd', subject: 's' }, question,
        selected: [1], submittedAt: 100, startedAt: 50,
      })
      return JSON.stringify({ same: JSON.stringify(question) === ${JSON.stringify(before)}, ok: built !== null })
    })()`,
  )
  assert.deepEqual(JSON.parse(mutation), { same: true, ok: true })
})

/* ----------------------------------------------------------- normalizeAttempt */

test('normalizeAttempt is a strict, idempotent whitelist rebuild', () => {
  const current = attempt({ id: 'norm-1' })
  assert.deepEqual(normalized(current), current)
  assert.deepEqual(Object.keys(normalized(current)), Object.keys(current))

  const multi = attempt({ id: 'norm-2', question: MULTI_QUESTION, deck: { id: 'deck-multi', subject: '' }, selected: [2, 0] })
  const unsorted = {
    ...multi,
    selected: [2, 0, 2],
    correctAnswers: [2, 0],
    isCorrect: true,
    notAField: 'dropped',
    correct: false,
    questionIndex: 3,
    deckTitle: 'dropped title',
  }
  assert.deepEqual(normalized(unsorted), multi)

  const duplicates = {
    ...current,
    selected: [0, 0, 0],
    extra: { nested: true },
  }
  assert.deepEqual(normalized(duplicates), current)

  // prototype-pollution-ish own keys are ignored and the prototype is untouched
  const polluted = { ...current, extra: 'x' }
  Object.defineProperty(polluted, '__proto__', { value: { id: 'evil' }, enumerable: true, configurable: true })
  polluted.constructor = { polluted: true }
  const cleaned = normalized(polluted)
  assert.deepEqual(cleaned, current)
  assert.equal(client.runWith({ raw: polluted }, 'normalizeAttempt(raw).polluted'), undefined)
  assert.equal(client.run('({}).polluted'), undefined)
  assert.equal(client.run('Object.prototype.polluted'), undefined)

  // idempotence over messy but valid raw data
  const messy = {
    ...current,
    id: '  norm-3  ',
    deckId: ' deck-conv ',
    subject: '  subj  ',
    topic: '  topic  ',
    selected: [0],
    correctAnswers: [0],
    confidence: 0,
    mode: 'review',
    attemptNumber: undefined,
    explanationViewedBefore: 'yes',
    knowledgeIds: ['k', 'k', ' ', 3],
    misconceptionIds: ['m', 'm', ''],
    extra: 'drop',
  }
  const once = normalized(messy)
  const twice = normalized(once)
  assert.deepEqual(once, twice)
  assert.equal(once.id, 'norm-3')
  assert.equal(once.deckId, 'deck-conv')
  assert.equal(once.subject, 'subj')
  assert.equal(once.topic, 'topic')
  assert.equal(once.confidence, null)
  assert.equal(once.attemptNumber, 1)
  assert.equal(once.explanationViewedBefore, false)
  assert.deepEqual(once.knowledgeIds, ['k'])
  assert.deepEqual(once.misconceptionIds, ['m'])
  assert.equal('extra' in once, false)
})

test('normalizeAttempt rejects malformed and inconsistent records', () => {
  const base = attempt({ id: 'reject-1' })
  const withPatch = (patch) => ({ ...base, ...patch })

  for (const raw of [null, undefined, [], 'x', 5, true]) {
    assert.equal(normalized(raw), null)
  }
  for (const schemaVersion of [0, 2, '1', 1.5, null, undefined, true]) {
    assert.equal(normalized(withPatch({ schemaVersion })), null)
  }

  // isCorrect must match the exact set equality of the normalized index sets
  assert.equal(normalized(withPatch({ isCorrect: false })), null)
  assert.equal(normalized(withPatch({ correctAnswers: [0, 2], isCorrect: true })), null)
  assert.equal(normalized(withPatch({ selected: [0, 2], correctAnswers: [0, 2], isCorrect: true })).isCorrect, true)
  assert.equal(normalized(withPatch({ isCorrect: undefined })), null)

  for (const badList of [[], [-1], [1.5], ['0'], '0', [0, '1'], null, undefined, {}]) {
    assert.equal(normalized(withPatch({ selected: badList })), null, `selected ${JSON.stringify(badList)}`)
    assert.equal(normalized(withPatch({ correctAnswers: badList })), null, `correct ${JSON.stringify(badList)}`)
  }
  const sorted = normalized(withPatch({ selected: [2, 0, 2], correctAnswers: [0, 2], isCorrect: true }))
  assert.deepEqual(sorted.selected, [0, 2])
  assert.deepEqual(sorted.correctAnswers, [0, 2])

  // identity strings
  for (const field of ['id', 'deckId', 'questionId']) {
    for (const bad of ['', '   ', 'x'.repeat(129), null, 5]) {
      assert.equal(normalized(withPatch({ [field]: bad })), null, `${field} ${JSON.stringify(bad)}`)
    }
    assert.equal(normalized(withPatch({ [field]: '  padded  ' }))[field], 'padded')
    assert.equal(normalized(withPatch({ [field]: 'x'.repeat(128) }))[field].length, 128)
  }

  for (const badVersion of [
    '', 'qfv1:', 'qfv1:05ca1bcd3cf4535', 'qfv1:05ca1bcd3cf4535e0',
    'qfv2:05ca1bcd3cf4535e', 'QFV1:05ca1bcd3cf4535e', ' qfv1:05ca1bcd3cf4535e',
    null, 123, undefined,
  ]) {
    assert.equal(normalized(withPatch({ questionVersion: badVersion })), null, `version ${JSON.stringify(badVersion)}`)
  }

  for (const badTime of [undefined, null, '100', NaN, Infinity, -Infinity]) {
    assert.equal(normalized(withPatch({ submittedAt: badTime })), null, `submittedAt ${JSON.stringify(badTime)}`)
  }

  // an unknown or missing mode rejects the whole record
  for (const mode of ['', 'other', null, 1, undefined]) {
    assert.equal(normalized(withPatch({ mode })), null)
  }
  for (const mode of ['practice', 'retry', 'review', 'transfer']) {
    assert.equal(normalized(withPatch({ mode })).mode, mode)
  }
})

test('normalizeAttempt handles confidence, optional timing and variant fields', () => {
  const base = attempt({ id: 'opt-1' })
  const withPatch = (patch) => ({ ...base, ...patch })

  for (const confidence of [0, 5, '3', 2.5, true, null, undefined]) {
    assert.equal(normalized(withPatch({ confidence })).confidence, null)
  }
  for (const confidence of [1, 2, 3, 4]) {
    assert.equal(normalized(withPatch({ confidence })).confidence, confidence)
  }
  assert.equal(normalized(withPatch({ confidence: null })).confidence, null)

  for (const invalid of [0, -1, 1.5, '2', null, undefined]) {
    assert.equal(normalized(withPatch({ attemptNumber: invalid })).attemptNumber, 1)
  }
  assert.equal(normalized(withPatch({ attemptNumber: 5 })).attemptNumber, 5)
  assert.equal(normalized(withPatch({ explanationViewedBefore: true })).explanationViewedBefore, true)
  assert.equal(normalized(withPatch({ explanationViewedBefore: false })).explanationViewedBefore, false)
  assert.equal(normalized(withPatch({ explanationViewedBefore: 'true' })).explanationViewedBefore, false)
  assert.equal(normalized(withPatch({ explanationViewedBefore: undefined })).explanationViewedBefore, false)

  // missing optional strings/lists
  const missing = { ...base }
  delete missing.subject
  delete missing.topic
  delete missing.knowledgeIds
  delete missing.misconceptionIds
  const restored = normalized(missing)
  assert.equal(restored.subject, '')
  assert.equal(restored.topic, '')
  assert.deepEqual(restored.knowledgeIds, [])
  assert.deepEqual(restored.misconceptionIds, [])
  assert.equal(normalized(withPatch({ subject: '  S  ', topic: '  T  ' })).subject, 'S')
  assert.equal(normalized(withPatch({ subject: '  S  ', topic: '  T  ' })).topic, 'T')
  assert.deepEqual(normalized(withPatch({ knowledgeIds: ['a', 'a', ' ', 2, null], misconceptionIds: ['m', 'm', ''] })).knowledgeIds, ['a'])
  assert.deepEqual(normalized(withPatch({ knowledgeIds: ['a', 'a', ' ', 2, null], misconceptionIds: ['m', 'm', ''] })).misconceptionIds, ['m'])
  assert.deepEqual(normalized(withPatch({ knowledgeIds: 'nope', misconceptionIds: {} })).knowledgeIds, [])
  assert.deepEqual(normalized(withPatch({ knowledgeIds: 'nope', misconceptionIds: {} })).misconceptionIds, [])

  // variantFamilyId is optional, trimmed and dropped when empty
  assert.equal('variantFamilyId' in normalized(withPatch({ variantFamilyId: undefined })), false)
  assert.equal('variantFamilyId' in normalized(withPatch({ variantFamilyId: '   ' })), false)
  assert.equal('variantFamilyId' in normalized(withPatch({ variantFamilyId: 7 })), false)
  assert.equal(normalized(withPatch({ variantFamilyId: ' fam ' })).variantFamilyId, 'fam')

  // timing: startedAt + submittedAt recompute activeDurationMs; missing active is filled
  const noTiming = { ...base }
  delete noTiming.startedAt
  delete noTiming.activeDurationMs
  const computed = normalized({ ...noTiming, submittedAt: 1000, startedAt: 400 })
  assert.equal(computed.startedAt, 400)
  assert.equal(computed.activeDurationMs, 600)
  const consistent = normalized({ ...noTiming, submittedAt: 1000, startedAt: 400, activeDurationMs: 600 })
  assert.equal(consistent.activeDurationMs, 600)
  const inconsistent = normalized({ ...noTiming, submittedAt: 1000, startedAt: 400, activeDurationMs: 55 })
  assert.equal(inconsistent.activeDurationMs, 600, 'activeDurationMs is derived from the timestamps')
  const onlyActive = normalized({ ...noTiming, submittedAt: 1000, activeDurationMs: 55 })
  assert.equal('startedAt' in onlyActive, false)
  assert.equal(onlyActive.activeDurationMs, 55)
  const lateStart = normalized({ ...noTiming, submittedAt: 1000, startedAt: 2000, activeDurationMs: 55 })
  assert.equal('startedAt' in lateStart, false, 'startedAt after submittedAt is inconsistent')
  assert.equal(lateStart.activeDurationMs, 55)
  const badStart = normalized({ ...noTiming, submittedAt: 1000, startedAt: -5, activeDurationMs: 55 })
  assert.equal('startedAt' in badStart, false)
  assert.equal(badStart.activeDurationMs, 55)
  const badActive = normalized({ ...noTiming, submittedAt: 1000, startedAt: 'x', activeDurationMs: -1 })
  assert.equal('startedAt' in badActive, false)
  assert.equal('activeDurationMs' in badActive, false)
  const badActive2 = normalized({ ...noTiming, submittedAt: 1000, activeDurationMs: Infinity })
  assert.equal('activeDurationMs' in badActive2, false)

  // fractional stored timestamps settle to whole milliseconds on the first pass
  const fractional = normalized({ ...noTiming, submittedAt: 1000.9, startedAt: 400.9, activeDurationMs: 12.5 })
  assert.equal(fractional.submittedAt, 1000)
  assert.equal(fractional.startedAt, 400)
  assert.equal(fractional.activeDurationMs, 600)
  assert.deepEqual(normalized(fractional), fractional)
})

/* --------------------------------------------------------- serialized store */

test('emptyHistory and parseHistory classify empty/ok/corrupt/unsupported stores', () => {
  const empty = plain(client.run('emptyHistory()'))
  assert.deepEqual(empty, { schemaVersion: 2, events: [] })
  assert.deepEqual(Object.keys(empty), ['schemaVersion', 'events'])
  assert.equal(client.run('(() => { const a = emptyHistory(); a.events.push(1); return emptyHistory().events.length })()'), 0)

  const a1 = attempt({ id: 'parse-1' })
  const a2 = attempt({ id: 'parse-2', submittedAt: 1_700_000_001_000 })
  const e1 = quizEvent(a1)
  const e2 = quizEvent(a2)

  const emptyResult = {
    status: 'empty', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, error: null,
  }
  assert.deepEqual(parse(null), emptyResult)
  assert.deepEqual(parse(''), emptyResult)
  assert.deepEqual(Object.keys(parse(null)), [
    'status', 'attempts', 'events', 'dropped', 'duplicates', 'invalidQuizEvents', 'unrecognizedEvents', 'legacy', 'error',
  ])

  const corrupt = (error) => ({
    status: 'corrupt', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, error,
  })
  assert.deepEqual(parse('{'), corrupt('invalid-json'))
  assert.deepEqual(parse('not json'), corrupt('invalid-json'))
  assert.deepEqual(parse(42), corrupt('invalid-json'))
  for (const raw of [
    '[]', '5', '"x"', 'null', 'true',
    JSON.stringify({ schemaVersion: 1 }),
    JSON.stringify({ schemaVersion: 1, attempts: {} }),
    JSON.stringify({ schemaVersion: 1, attempts: null }),
    JSON.stringify({ schemaVersion: '1', attempts: [] }),
    JSON.stringify({ schemaVersion: 1.5, attempts: [] }),
    JSON.stringify({ attempts: [] }),
    JSON.stringify({ schemaVersion: 2 }),
    JSON.stringify({ schemaVersion: 2, events: {} }),
    JSON.stringify({ schemaVersion: 2, events: null }),
  ]) {
    assert.deepEqual(parse(raw), corrupt('invalid-schema'), raw)
  }
  for (const schemaVersion of [0, -1, 3, 99]) {
    assert.deepEqual(
      parse(JSON.stringify({ schemaVersion, attempts: [a1] })),
      {
        status: 'unsupported', attempts: [], events: [], dropped: 0, duplicates: 0,
        invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, error: 'unsupported-version',
      },
      String(schemaVersion),
    )
  }

  // A valid legacy v1 store is read as quiz events in memory and marked legacy.
  assert.deepEqual(parse(JSON.stringify({ schemaVersion: 1, attempts: [] })), {
    status: 'ok', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: true, error: null,
  })

  const mixed = JSON.stringify({ schemaVersion: 1, attempts: [a1, { id: 'junk' }, a1, a2] })
  assert.deepEqual(parse(mixed), {
    status: 'ok', attempts: [a1, a2], events: [e1, e2], dropped: 1, duplicates: 1,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: true, error: null,
  })

  // invalid entries never claim an id; a later valid entry with that id is kept
  const reclaim = JSON.stringify({
    schemaVersion: 1,
    attempts: [{ ...a1, mode: 'unknown', selected: [0] }, a2],
  })
  assert.deepEqual(parse(reclaim), {
    status: 'ok', attempts: [a2], events: [e2], dropped: 1, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: true, error: null,
  })

  // stored index arrays are normalized during parsing
  const rawUnsorted = JSON.stringify({
    schemaVersion: 1,
    attempts: [{ ...a1, selected: [2, 0, 2], correctAnswers: [2, 0], isCorrect: true }],
  })
  const parsedUnsorted = parse(rawUnsorted)
  assert.equal(parsedUnsorted.status, 'ok')
  assert.equal(parsedUnsorted.dropped, 0)
  assert.equal(parsedUnsorted.legacy, true)
  assert.deepEqual(parsedUnsorted.attempts[0].selected, [0, 2])
  assert.deepEqual(parsedUnsorted.attempts[0].correctAnswers, [0, 2])

  // The current v2 store has legacy:false and keeps opaque events untouched.
  assert.deepEqual(parse(eventStoreText([e1, e2])), {
    status: 'ok', attempts: [a1, a2], events: [e1, e2], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, error: null,
  })
  const quarantined = { ...e1, id: 'quarantined-1', payload: { ...e1.payload, isCorrect: 'yes' } }
  const future = { id: 'future-1', schemaVersion: 2, source: 'quiz', type: 'quiz.attempt', payload: { anything: true } }
  const foreign = { ...e2, id: 'foreign-1', source: 'notes', type: 'note.read', payload: { text: 'hi' } }
  const currentMixed = parse(eventStoreText([e1, quarantined, future, foreign, { junk: true }, e2, e2]))
  assert.equal(currentMixed.status, 'ok')
  assert.deepEqual(currentMixed.attempts, [a1, a2])
  assert.deepEqual(currentMixed.events, [e1, quarantined, future, foreign, e2])
  assert.equal(currentMixed.dropped, 1)
  assert.equal(currentMixed.duplicates, 1)
  assert.equal(currentMixed.invalidQuizEvents, 1)
  assert.equal(currentMixed.unrecognizedEvents, 2)
  assert.equal(currentMixed.legacy, false)
})

test('serializeHistory round-trips normalized attempts only', () => {
  const a1 = attempt({ id: 'ser-1' })
  const e1 = quizEvent(a1)
  const serialized = client.runWith({ list: [a1] }, 'serializeHistory(list)')
  assert.equal(serialized, eventStoreText([e1]))
  assert.ok(serialized.startsWith('{"schemaVersion":2,"events":['))
  const parsedSerialized = JSON.parse(serialized)
  assert.equal(parsedSerialized.attempts, undefined)
  assert.equal(client.runWith({ list: parsedSerialized.events }, 'serializeHistory(list)'), serialized)

  assert.equal(client.run('serializeHistory([])'), eventStoreText([]))
  assert.equal(client.run('serializeHistory(null)'), eventStoreText([]))
  assert.equal(client.run('serializeHistory("nope")'), eventStoreText([]))

  const dirty = { ...a1, extra: 'x', correct: false }
  assert.equal(client.runWith({ list: [dirty] }, 'serializeHistory(list)'), serialized)
  assert.equal(client.runWith({ list: [a1, { junk: true }, null, 'x'] }, 'serializeHistory(list)'), serialized)

  // Generic/future envelopes pass through untouched; no quiz fields are invented.
  const opaque = { id: 'opaque-1', schemaVersion: 2, source: 'review', type: 'review.done', payload: { kept: true } }
  const opaqueSerialized = JSON.parse(client.runWith({ list: [opaque] }, 'serializeHistory(list)'))
  assert.deepEqual(opaqueSerialized.events, [opaque])
  assert.equal(opaqueSerialized.schemaVersion, 2)
})

test('readHistory returns raw, counts and unavailable states', () => {
  const a1 = attempt({ id: 'read-1' })
  const e1 = quizEvent(a1)
  const raw = storeText([a1])
  const mem = memoryStorage()
  mem.data.set(KEY, raw)
  const got = read(mem)
  assert.deepEqual(Object.keys(got), [
    'status', 'attempts', 'events', 'dropped', 'duplicates',
    'invalidQuizEvents', 'unrecognizedEvents', 'legacy', 'raw', 'error',
  ])
  assert.deepEqual(got, {
    status: 'ok', attempts: [a1], events: [e1], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, raw, error: null,
  })
})

test('readHistory returns empty/partial/unsupported results and never throws', () => {
  const emptyResult = {
    status: 'empty', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, raw: null, error: null,
  }
  assert.deepEqual(read(memoryStorage()), emptyResult)

  const a1 = attempt({ id: 'read-2' })
  const e1 = quizEvent(a1)

  // Current v2 partial store: bad base envelopes are dropped, ids deduped, and
  // quarantined quiz / foreign events are retained with diagnostics.
  const quarantined = { ...e1, id: 'read-bad-quiz', payload: { ...e1.payload, isCorrect: 'yes' } }
  const foreign = {
    id: 'read-foreign', schemaVersion: 1, source: 'notes', type: 'note.read',
    timestamp: 1, subject: 'S', knowledgeIds: [], payload: {},
  }
  const currentRaw = eventStoreText([e1, quarantined, foreign, { bad: true }, e1])
  const currentMem = memoryStorage()
  currentMem.data.set(KEY, currentRaw)
  assert.deepEqual(read(currentMem), {
    status: 'ok', attempts: [a1], events: [e1, quarantined, foreign], dropped: 1, duplicates: 1,
    invalidQuizEvents: 1, unrecognizedEvents: 1, legacy: false, raw: currentRaw, error: null,
  })

  // Legacy v1 partial store reads the same way, but reports legacy:true.
  const legacyRaw = legacyStoreText([a1, { bad: true }, a1])
  const legacyMem = memoryStorage()
  legacyMem.data.set(KEY, legacyRaw)
  assert.deepEqual(read(legacyMem), {
    status: 'ok', attempts: [a1], events: [e1], dropped: 1, duplicates: 1,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: true, raw: legacyRaw, error: null,
  })

  // A clean legacy read never writes or creates a backup.
  const cleanLegacy = memoryStorage()
  const cleanLegacyRaw = legacyStoreText([a1])
  cleanLegacy.data.set(KEY, cleanLegacyRaw)
  const callsBefore = cleanLegacy.calls.length
  const cleanRead = read(cleanLegacy)
  assert.equal(cleanRead.legacy, true)
  assert.deepEqual(cleanRead.attempts, [a1])
  assert.equal(cleanLegacy.data.get(KEY), cleanLegacyRaw)
  assert.equal(cleanLegacy.data.has(BACKUP_KEY), false)
  assert.equal(cleanLegacy.calls.slice(callsBefore).some((call) => call.op === 'set'), false)

  const newer = JSON.stringify({ schemaVersion: 3, attempts: [a1] })
  const newerMem = memoryStorage()
  newerMem.data.set(KEY, newer)
  assert.deepEqual(read(newerMem), {
    status: 'unsupported', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, raw: newer, error: 'unsupported-version',
  })

  const broken = memoryStorage()
  broken.data.set(KEY, '{oops')
  assert.deepEqual(read(broken), {
    status: 'corrupt', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, raw: '{oops', error: 'invalid-json',
  })

  const getFails = memoryStorage()
  getFails.failGet = true
  assert.deepEqual(read(getFails), {
    status: 'unavailable', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, raw: null, error: 'unavailable',
  })
  assert.deepEqual(read(null), {
    status: 'unavailable', attempts: [], events: [], dropped: 0, duplicates: 0,
    invalidQuizEvents: 0, unrecognizedEvents: 0, legacy: false, raw: null, error: 'unavailable',
  })
  assert.equal(read({}).status, 'unavailable')
  assert.equal(read({ getItem() { return null } }).status, 'empty')
})

/* ------------------------------------------------------------- storage access */

test('getHistoryStorage resolves and guards window.localStorage', () => {
  assert.equal(client.run('getHistoryStorage() === window.localStorage'), true)
  const outcomes = JSON.parse(client.run(`(() => {
    const keep = window.localStorage
    const out = []
    try {
      window.localStorage = null
      out.push(getHistoryStorage() === null)
      window.localStorage = {}
      out.push(getHistoryStorage() === null)
      window.localStorage = { getItem() { return null } }
      out.push(getHistoryStorage() === null)
      window.localStorage = { getItem() { return null }, setItem() {} }
      out.push(getHistoryStorage() === window.localStorage)
      const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('denied') } })
      out.push(getHistoryStorage() === null)
      if (descriptor) Object.defineProperty(window, 'localStorage', descriptor)
      else window.localStorage = keep
    } finally {
      window.localStorage = keep
    }
    return JSON.stringify(out)
  })()`))
  assert.deepEqual(outcomes, [true, true, true, true, true])
})

test('history logic loads and works without TextEncoder, crypto or a window', () => {
  const bare = vm.createContext({ console })
  const sources = ['base.js', 'state.js', 'learning-core.js', 'history.js']
    .map((file) => readFileSync(join(ROOT, 'client', 'src', file), 'utf8'))
    .join('\n')
  vm.runInContext(sources, bare, { filename: 'bare-history.js' })
  assert.equal(vm.runInContext('typeof TextEncoder', bare), 'undefined')
  assert.equal(vm.runInContext('typeof crypto', bare), 'undefined')
  assert.equal(vm.runInContext('getHistoryStorage() === null', bare), true)
  assert.equal(
    vm.runInContext(`questionVersion(${JSON.stringify(GOLDEN_QUESTION)})`, bare),
    GOLDEN_VERSION,
  )
  const bareId = vm.runInContext('createAttemptId(1, () => 0.5)', bare)
  assert.equal(typeof bareId, 'string')
  assert.ok(bareId.length >= 1 && bareId.length <= 128)
  assert.equal(vm.runInContext("utf8ByteLength('中😀')", bare), 7)
  assert.equal(vm.runInContext('appendAttempt({}, { storage: null }).code', bare), 'invalid-attempt')
})

test('appendAttempt uses window.localStorage by default', () => {
  const mem = memoryStorage()
  const a1 = attempt({ id: 'default-storage-1' })
  const keep = client.context.window.localStorage
  client.context.window.localStorage = mem
  try {
    const result = plain(client.runWith({ a1 }, 'appendAttempt(a1)'))
    assert.equal(result.ok, true)
    assert.deepEqual(result.attempts, [a1])
    const stored = JSON.parse(mem.data.get(KEY))
    assert.equal(stored.schemaVersion, 2)
    assert.deepEqual(stored.events, [quizEvent(a1)])
    const readBack = plain(client.run('readHistory()'))
    assert.equal(readBack.status, 'ok')
    assert.deepEqual(readBack.attempts, [a1])
  } finally {
    client.context.window.localStorage = keep
  }
})

/* ---------------------------------------------------------------- appendAttempt */

test('appendAttempt appends, reports success flags and prunes by count', () => {
  const mem = memoryStorage()
  const a1 = attempt({ id: 'append-1', submittedAt: 1000, startedAt: undefined })
  const first = append(mem, a1)
  assert.deepEqual(first, {
    ok: true, attempts: [a1], pruned: 0, duplicate: false, backup: false, recovered: false, quotaRetry: false,
  })
  assert.deepEqual(Object.keys(first), ['ok', 'attempts', 'pruned', 'duplicate', 'backup', 'recovered', 'quotaRetry'])
  assert.equal(mem.data.get(KEY), storeText([a1]))
  assert.deepEqual(JSON.parse(mem.data.get(KEY)).events, [quizEvent(a1)])
  assert.equal(mem.data.has(BACKUP_KEY), false)

  const a2 = attempt({ id: 'append-2', submittedAt: 2000, startedAt: undefined })
  const second = append(mem, a2)
  assert.equal(second.ok, true)
  assert.deepEqual(second.attempts, [a1, a2])
  assert.equal(second.pruned, 0)
  assert.equal(second.duplicate, false)
  assert.deepEqual(JSON.parse(mem.data.get(KEY)).events, [quizEvent(a1), quizEvent(a2)])

  const a3 = attempt({ id: 'append-3', submittedAt: 3000, startedAt: undefined })
  const a4 = attempt({ id: 'append-4', submittedAt: 4000, startedAt: undefined })
  const mem2 = preload(memoryStorage(), [a1, a2, a3])
  const trimmed = append(mem2, a4, { maxAttempts: 2 })
  assert.deepEqual(trimmed, {
    ok: true, attempts: [a3, a4], pruned: 2, duplicate: false, backup: false, recovered: false, quotaRetry: false,
  })
  assert.deepEqual(JSON.parse(mem2.data.get(KEY)).events, [quizEvent(a3), quizEvent(a4)])

  const mem3 = preload(memoryStorage(), [a1, a2, a3])
  const one = append(mem3, a4, { maxAttempts: 1 })
  assert.deepEqual(one.attempts, [a4])
  assert.equal(one.pruned, 3)

  const mem4 = preload(memoryStorage(), [a3, a4])
  const untouched = append(mem4, a4) // duplicate id, but first check the no-prune path
  assert.equal(untouched.duplicate, true)

  // Clean legacy v1 migration: the exact v1 raw is backed up, then v2 is written.
  const legacyMem = memoryStorage()
  const legacyRaw = legacyStoreText([a1, a2])
  legacyMem.data.set(KEY, legacyRaw)
  const migrated = append(legacyMem, a3)
  assert.deepEqual(migrated, {
    ok: true, attempts: [a1, a2, a3], pruned: 0, duplicate: false,
    backup: true, recovered: false, migrated: true, quotaRetry: false,
  })
  assert.equal(legacyMem.data.get(BACKUP_KEY), legacyRaw, 'the backup is the exact legacy raw value')
  assert.deepEqual(JSON.parse(legacyMem.data.get(KEY)).events, [quizEvent(a1), quizEvent(a2), quizEvent(a3)])
  assert.deepEqual(setCalls(legacyMem).map((call) => call.key), [BACKUP_KEY, KEY])

  // Cap fit happens before migration: a too-large legacy append writes nothing.
  const tightLegacy = memoryStorage()
  tightLegacy.data.set(KEY, legacyRaw)
  const single = storeText([a4])
  const tooTight = Buffer.byteLength(single, 'utf8') - 1
  assert.deepEqual(append(tightLegacy, a4, { maxBytes: tooTight }), { ok: false, code: 'too-large' })
  assert.equal(tightLegacy.data.get(KEY), legacyRaw)
  assert.equal(tightLegacy.data.has(BACKUP_KEY), false)
  assert.equal(setCalls(tightLegacy).length, 0)

  // A duplicate on a legacy store is a no-op: no migration, backup or rewrite.
  const legacyDuplicate = memoryStorage()
  legacyDuplicate.data.set(KEY, legacyStoreText([a1]))
  const duplicateResult = append(legacyDuplicate, a1)
  assert.equal(duplicateResult.ok, true)
  assert.equal(duplicateResult.duplicate, true)
  assert.equal('migrated' in duplicateResult, false)
  assert.equal(duplicateResult.backup, false)
  assert.deepEqual(duplicateResult.attempts, [a1])
  assert.equal(legacyDuplicate.data.get(KEY), legacyStoreText([a1]))
  assert.equal(legacyDuplicate.data.has(BACKUP_KEY), false)
})

test('appendAttempt rejects invalid attempts, unavailable storage and newer schemas', () => {
  const a1 = attempt({ id: 'invalid-1' })
  const mem = memoryStorage()
  const invalid = { ...a1, mode: 'not-a-mode' }
  assert.deepEqual(
    plain(client.runWith({ mem, invalid }, 'appendAttempt(invalid, { storage: mem })')),
    { ok: false, code: 'invalid-attempt', error: 'invalid-attempt' },
  )
  assert.equal(mem.calls.length, 0, 'invalid attempts never touch storage')

  assert.deepEqual(append(null, a1), { ok: false, code: 'unavailable' })
  const getFails = memoryStorage()
  getFails.failGet = true
  assert.deepEqual(append(getFails, a1), { ok: false, code: 'unavailable' })

  for (const schemaVersion of [3, 99, 0]) {
    const newer = memoryStorage()
    const raw = JSON.stringify({ schemaVersion, attempts: [] })
    newer.data.set(KEY, raw)
    assert.deepEqual(append(newer, a1), { ok: false, code: 'unsupported-version' })
    assert.equal(newer.data.get(KEY), raw)
    assert.equal(newer.data.has(BACKUP_KEY), false)
    assert.equal(setCalls(newer).length, 0)
  }
})

test('appendAttempt backs up corrupt and partial stores before repairing', () => {
  const a1 = attempt({ id: 'repair-1', submittedAt: 1000, startedAt: undefined })
  const e1 = quizEvent(a1)

  // Corrupt current/invalid JSON: back up raw, then recover from an empty base.
  const corruptMem = memoryStorage()
  corruptMem.data.set(KEY, '{not json')
  const corruptResult = append(corruptMem, a1)
  assert.deepEqual(corruptResult, {
    ok: true, attempts: [a1], pruned: 0, duplicate: false, backup: true, recovered: true, quotaRetry: false,
  })
  assert.equal(corruptMem.data.get(BACKUP_KEY), '{not json')
  assert.deepEqual(JSON.parse(corruptMem.data.get(KEY)).events, [e1])
  const corruptSets = setCalls(corruptMem).map((call) => call.key)
  assert.deepEqual(corruptSets, [BACKUP_KEY, KEY], 'backup is written before the active key')
  assert.equal('migrated' in corruptResult, false)

  // A v1 store whose attempts is not an array is corrupt, not a clean legacy store.
  const badLegacyShape = memoryStorage()
  badLegacyShape.data.set(KEY, JSON.stringify({ schemaVersion: 1, attempts: {} }))
  const badLegacyResult = append(badLegacyShape, a1)
  assert.deepEqual(badLegacyResult, {
    ok: true, attempts: [a1], pruned: 0, duplicate: false, backup: true, recovered: true, quotaRetry: false,
  })
  assert.equal('migrated' in badLegacyResult, false)
  assert.equal(badLegacyShape.data.get(BACKUP_KEY), JSON.stringify({ schemaVersion: 1, attempts: {} }))
  assert.deepEqual(JSON.parse(badLegacyShape.data.get(KEY)).events, [e1])

  const a2 = attempt({ id: 'repair-2', submittedAt: 2000, startedAt: undefined })
  const a3 = attempt({ id: 'repair-3', submittedAt: 3000, startedAt: undefined })
  const e2 = quizEvent(a2)
  const e3 = quizEvent(a3)

  // Legacy v1 partial: drop the invalid/duplicate entries, migrate and report both.
  const rawPartial = legacyStoreText([a1, a1, { bogus: true }, a2])
  const partialMem = memoryStorage()
  partialMem.data.set(KEY, rawPartial)
  const partialResult = append(partialMem, a3)
  assert.deepEqual(partialResult, {
    ok: true, attempts: [a1, a2, a3], pruned: 0, duplicate: false,
    backup: true, recovered: true, migrated: true, quotaRetry: false,
  })
  assert.equal(partialMem.data.get(BACKUP_KEY), rawPartial)
  assert.deepEqual(JSON.parse(partialMem.data.get(KEY)).events, [e1, e2, e3])
  assert.deepEqual(setCalls(partialMem).map((call) => call.key), [BACKUP_KEY, KEY])

  // Current v2 partial: the same repair, but no migration flag.
  const rawPartialV2 = eventStoreText([e1, e1, { bogus: true }, e2])
  const partialV2Mem = memoryStorage()
  partialV2Mem.data.set(KEY, rawPartialV2)
  const partialV2 = append(partialV2Mem, a3)
  assert.deepEqual(partialV2, {
    ok: true, attempts: [a1, a2, a3], pruned: 0, duplicate: false, backup: true, recovered: true, quotaRetry: false,
  })
  assert.equal('migrated' in partialV2, false)
  assert.equal(partialV2Mem.data.get(BACKUP_KEY), rawPartialV2)
  assert.deepEqual(JSON.parse(partialV2Mem.data.get(KEY)).events, [e1, e2, e3])
  assert.deepEqual(setCalls(partialV2Mem).map((call) => call.key), [BACKUP_KEY, KEY])

  // a valid store with no dropped/duplicate entries is never backed up
  const cleanMem = preload(memoryStorage(), [a1])
  const cleanResult = append(cleanMem, a2)
  assert.equal(cleanResult.backup, false)
  assert.equal(cleanResult.recovered, false)
  assert.equal(cleanResult.migrated, undefined)
  assert.equal(cleanMem.data.has(BACKUP_KEY), false)
  assert.deepEqual(setCalls(cleanMem).map((call) => call.key), [KEY])

  // a corrupt top-level store with nothing to back up (empty raw) still recovers
  const emptyRawMem = memoryStorage()
  emptyRawMem.data.set(KEY, '')
  const emptyRawResult = append(emptyRawMem, a1)
  assert.equal(emptyRawResult.ok, true)
  assert.deepEqual(emptyRawResult.attempts, [a1])
})

test('appendAttempt refuses to repair when the backup cannot be written', () => {
  const a1 = attempt({ id: 'backup-fail-1', submittedAt: 1000, startedAt: undefined })
  const a2 = attempt({ id: 'backup-fail-2', submittedAt: 2000, startedAt: undefined })

  const corruptMem = memoryStorage()
  corruptMem.data.set(KEY, '{not json')
  corruptMem.setPlan = (key) => (key === BACKUP_KEY ? new Error('backup denied') : null)
  assert.deepEqual(append(corruptMem, a1), { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' })
  assert.equal(corruptMem.data.get(KEY), '{not json')
  assert.equal(corruptMem.data.has(BACKUP_KEY), false)
  assert.deepEqual(setCalls(corruptMem).map((call) => call.key), [BACKUP_KEY])

  const partialRaw = JSON.stringify({ schemaVersion: 1, attempts: [a1, { bogus: true }] })
  const partialMem = memoryStorage()
  partialMem.data.set(KEY, partialRaw)
  partialMem.failSet = true
  assert.deepEqual(append(partialMem, a2), { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' })
  assert.equal(partialMem.data.get(KEY), partialRaw)
  assert.equal(partialMem.data.has(BACKUP_KEY), false)

  // Current v2 partial stores take the same backup-first path.
  const partialV2Raw = eventStoreText([quizEvent(a1), { bogus: true }])
  const partialV2Mem = memoryStorage()
  partialV2Mem.data.set(KEY, partialV2Raw)
  partialV2Mem.failSet = true
  assert.deepEqual(append(partialV2Mem, a2), { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' })
  assert.equal(partialV2Mem.data.get(KEY), partialV2Raw)
  assert.equal(partialV2Mem.data.has(BACKUP_KEY), false)

  // no setItem at all => the backup cannot be guaranteed either
  const readOnly = { getItem: () => '{not json' }
  assert.deepEqual(
    plain(client.runWith({ storage: readOnly, a1 }, 'appendAttempt(a1, { storage })')),
    { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' },
  )
})

test('appendAttempt skips duplicate ids without writing', () => {
  const mem = memoryStorage()
  const a1 = attempt({ id: 'dup-1', submittedAt: 1000, startedAt: undefined })
  assert.equal(append(mem, a1).ok, true)
  const rawBefore = mem.data.get(KEY)
  const callsBefore = mem.calls.length

  const duplicateWithNewAnswer = attempt({ id: 'dup-1', submittedAt: 2000, selected: 1, startedAt: undefined })
  const result = append(mem, duplicateWithNewAnswer)
  assert.deepEqual(result, {
    ok: true, duplicate: true, attempts: [a1], pruned: 0, backup: false, recovered: false, quotaRetry: false,
  })
  assert.equal(mem.data.get(KEY), rawBefore)
  const newCalls = mem.calls.slice(callsBefore)
  assert.equal(newCalls.some((call) => call.op === 'set'), false, 'duplicate append must not write')
  assert.ok(newCalls.every((call) => call.op === 'get'))

  // maxAttempts does not prune when the id is already present
  const boundedMem = preload(memoryStorage(), [a1])
  const bounded = append(boundedMem, duplicateWithNewAnswer, { maxAttempts: 1 })
  assert.equal(bounded.duplicate, true)
  assert.deepEqual(bounded.attempts, [a1])
  assert.equal(bounded.pruned, 0)
})

test('appendAttempt prunes by UTF-8 byte budget and rejects too-large attempts', () => {
  const bigDeck = { id: 'deck-big', title: 'Big', subject: 'x'.repeat(600), description: '' }
  const buildBig = (id, submittedAt) => attempt({
    id, deck: bigDeck, submittedAt, startedAt: undefined, confidence: null,
  })
  const a1 = buildBig('byte-1', 5000)
  const a2 = buildBig('byte-2', 5000)
  const a3 = buildBig('byte-3', 5000)
  const a4 = buildBig('byte-4', 5000)

  const target = client.runWith({ list: [a3, a4] }, 'serializeHistory(list)')
  const baseRaw = client.runWith({ list: [a1, a2, a3] }, 'serializeHistory(list)')
  const targetBytes = Buffer.byteLength(target, 'utf8')
  const three = client.runWith({ list: [a2, a3, a4] }, 'serializeHistory(list)')
  assert.ok(Buffer.byteLength(three, 'utf8') > targetBytes, 'fixture must need byte pruning')

  const mem = memoryStorage()
  mem.data.set(KEY, baseRaw)
  const result = append(mem, a4, { maxBytes: targetBytes })
  assert.deepEqual(result, {
    ok: true, attempts: [a3, a4], pruned: 2, duplicate: false, backup: false, recovered: false, quotaRetry: false,
  })
  assert.equal(mem.data.get(KEY), target)
  assert.equal(Buffer.byteLength(mem.data.get(KEY), 'utf8'), targetBytes)

  const single = client.runWith({ list: [a1] }, 'serializeHistory(list)')
  const tooTight = Buffer.byteLength(single, 'utf8') - 1
  const tightMem = memoryStorage()
  assert.deepEqual(append(tightMem, a1, { maxBytes: tooTight }), { ok: false, code: 'too-large' })
  assert.equal(tightMem.data.has(KEY), false)
  assert.equal(setCalls(tightMem).length, 0)

  const exact = Buffer.byteLength(single, 'utf8')
  const exactMem = memoryStorage()
  const exactResult = append(exactMem, a1, { maxBytes: exact })
  assert.equal(exactResult.ok, true)
  assert.deepEqual(exactResult.attempts, [a1])

  // count pruning happens before byte pruning and both raise `pruned`
  const combinedMem = preload(memoryStorage(), [a1, a2, a3])
  const combined = append(combinedMem, a4, { maxAttempts: 3, maxBytes: targetBytes })
  assert.deepEqual(combined.attempts, [a3, a4])
  assert.equal(combined.pruned, 2, 'one count-pruned plus one byte-pruned')
})

test('appendAttempt retries once with the newest half on quota and preserves old data on failure', () => {
  const a1 = attempt({ id: 'quota-1', submittedAt: 1000, startedAt: undefined })
  const a2 = attempt({ id: 'quota-2', submittedAt: 2000, startedAt: undefined })
  const a3 = attempt({ id: 'quota-3', submittedAt: 3000, startedAt: undefined })
  const a4 = attempt({ id: 'quota-4', submittedAt: 4000, startedAt: undefined })

  const mem = preload(memoryStorage(), [a1, a2, a3])
  let activeWrites = 0
  mem.setPlan = (key) => {
    if (key !== KEY) return null
    activeWrites += 1
    return activeWrites === 1 ? quotaError('temporary') : null
  }
  const retried = append(mem, a4)
  assert.deepEqual(retried, {
    ok: true, attempts: [a3, a4], pruned: 2, duplicate: false, backup: false, recovered: false, quotaRetry: true,
  })
  assert.equal(activeWrites, 2)
  assert.deepEqual(JSON.parse(mem.data.get(KEY)).events, [quizEvent(a3), quizEvent(a4)])

  // the retry also triggers after a non-quota setItem failure
  const flakyMem = preload(memoryStorage(), [a1, a2, a3])
  let flakyWrites = 0
  flakyMem.setPlan = (key) => {
    if (key !== KEY) return null
    flakyWrites += 1
    return flakyWrites === 1 ? new Error('flaky') : null
  }
  const flaky = append(flakyMem, a4)
  assert.equal(flaky.ok, true)
  assert.equal(flaky.quotaRetry, true)
  assert.deepEqual(flaky.attempts, [a3, a4])

  const fullMem = preload(memoryStorage(), [a1, a2, a3])
  const rawBefore = fullMem.data.get(KEY)
  fullMem.setPlan = (key) => (key === KEY ? quotaError('still full') : null)
  assert.deepEqual(append(fullMem, a4), { ok: false, code: 'quota', error: 'still full' })
  assert.equal(fullMem.data.get(KEY), rawBefore, 'failed writes leave the old value untouched')
  assert.equal(setCalls(fullMem).length, 2, 'one initial attempt plus one retry')

  const genericFullMem = preload(memoryStorage(), [a1, a2, a3])
  const genericBefore = genericFullMem.data.get(KEY)
  genericFullMem.setPlan = (key) => (key === KEY ? new Error('disk full') : null)
  assert.deepEqual(append(genericFullMem, a4), { ok: false, code: 'storage', error: 'disk full' })
  assert.equal(genericFullMem.data.get(KEY), genericBefore)

  // a single attempt cannot be halved: fail without retrying
  const oneMem = memoryStorage()
  let oneWrites = 0
  oneMem.setPlan = (key) => {
    if (key !== KEY) return null
    oneWrites += 1
    return quotaError('tiny')
  }
  assert.deepEqual(append(oneMem, a1), { ok: false, code: 'quota', error: 'tiny' })
  assert.equal(oneWrites, 1)
  assert.equal(oneMem.data.has(KEY), false)
})

test('appendAttempt classifies quota versus generic storage failures', () => {
  const a1 = attempt({ id: 'classify-1', submittedAt: 1000, startedAt: undefined })
  const cases = [
    [quotaError(), 'quota'],
    [Object.assign(new Error('x'), { name: 'QuotaExceededError' }), 'quota'],
    [Object.assign(new Error('x'), { code: 22 }), 'quota'],
    [Object.assign(new Error('x'), { code: 1014 }), 'quota'],
    [new Error('QUOTA exceeded'), 'quota'],
    [Object.assign(new Error('x'), { name: 'NS_ERROR_DOM_QUOTA_REACHED' }), 'quota'],
    [new Error('disk is full'), 'storage'],
  ]
  for (const [failure, code] of cases) {
    const mem = memoryStorage()
    mem.setPlan = (key) => (key === KEY ? failure : null)
    const result = append(mem, a1)
    assert.equal(result.ok, false)
    assert.equal(result.code, code, `${failure.name || 'Error'}: ${failure.message}`)
    assert.equal(typeof result.error, 'string')
    assert.equal(mem.data.has(KEY), false)
  }
})

/* ------------------------------------------------------------------ clear/purge */

test('clearLearningHistory removes both keys and handles fallbacks and failures', () => {
  const mem = memoryStorage()
  mem.data.set(KEY, 'active')
  mem.data.set(BACKUP_KEY, 'backup')
  assert.deepEqual(clear(mem), { ok: true })
  assert.equal(mem.data.has(KEY), false)
  assert.equal(mem.data.has(BACKUP_KEY), false)
  assert.deepEqual(mem.calls.filter((call) => call.op === 'remove').map((call) => call.key), [KEY, BACKUP_KEY])

  const removeFails = memoryStorage()
  removeFails.data.set(KEY, 'active')
  removeFails.data.set(BACKUP_KEY, 'backup')
  removeFails.failRemove = true
  assert.deepEqual(clear(removeFails), { ok: false, code: 'storage' })
  assert.equal(removeFails.data.get(KEY), 'active')
  assert.equal(removeFails.data.get(BACKUP_KEY), 'backup')

  const noRemove = memoryStorage()
  delete noRemove.removeItem
  noRemove.data.set(KEY, 'active')
  noRemove.data.set(BACKUP_KEY, 'backup')
  assert.deepEqual(clear(noRemove), { ok: true })
  assert.equal(noRemove.data.get(KEY), '')
  assert.equal(noRemove.data.get(BACKUP_KEY), '')
  assert.equal(read(noRemove).status, 'empty')

  assert.deepEqual(clear(null), { ok: false, code: 'unavailable' })
  assert.deepEqual(clear({}), { ok: false, code: 'unavailable' })

  const setFails = memoryStorage()
  delete setFails.removeItem
  setFails.failSet = true
  assert.deepEqual(clear(setFails), { ok: false, code: 'storage' })
})

test('purgeDeckHistory removes only exact deck ids and writes only when changed', () => {
  const deck = (id) => ({ id, subject: 'S', title: '' })
  const p1 = attempt({ id: 'purge-a1', deck: deck('deck-a'), question: BASE_QUESTION, submittedAt: 1000, startedAt: undefined })
  const p2 = attempt({
    id: 'purge-a2', deck: deck('deck-a'), question: { ...BASE_QUESTION, id: 'q1::sub' },
    submittedAt: 2000, startedAt: undefined,
  })
  const p3 = attempt({ id: 'purge-a3', deck: deck('deck-a-extra'), question: BASE_QUESTION, submittedAt: 3000, startedAt: undefined })
  const p4 = attempt({ id: 'purge-a4', deck: deck('deck-b'), question: BASE_QUESTION, submittedAt: 4000, startedAt: undefined })
  const p5 = attempt({ id: 'purge-a5', deck: deck('deck-a'), question: { ...BASE_QUESTION, id: 'q2' }, submittedAt: 5000, startedAt: undefined })

  const mem = preload(memoryStorage(), [p1, p2, p3, p4, p5])
  const result = purge(mem, 'deck-a')
  assert.deepEqual(result, { ok: true, attempts: [p3, p4], removed: 3, backup: false, recovered: false })
  assert.deepEqual(JSON.parse(mem.data.get(KEY)).events, [quizEvent(p3), quizEvent(p4)])
  assert.equal(mem.data.has(BACKUP_KEY), false)

  const again = purge(mem, 'deck-a-extra')
  assert.deepEqual(again, { ok: true, attempts: [p4], removed: 1, backup: false, recovered: false })
  assert.deepEqual(JSON.parse(mem.data.get(KEY)).events, [quizEvent(p4)])

  const cleanMem = preload(memoryStorage(), [p3, p4])
  const rawBefore = cleanMem.data.get(KEY)
  const callsBefore = cleanMem.calls.length
  const noMatch = purge(cleanMem, 'deck-a')
  assert.deepEqual(noMatch, { ok: true, attempts: [p3, p4], removed: 0, backup: false, recovered: false })
  assert.equal(cleanMem.data.get(KEY), rawBefore)
  assert.equal(cleanMem.calls.slice(callsBefore).some((call) => call.op === 'set'), false)

  const empty = purge(memoryStorage(), 'deck-a')
  assert.deepEqual(empty, { ok: true, attempts: [], removed: 0, backup: false, recovered: false })

  // Clean legacy removal migrates: exact raw backup first, then a v2 store.
  const legacyMem = memoryStorage()
  const legacyRaw = legacyStoreText([p1, p4])
  legacyMem.data.set(KEY, legacyRaw)
  const migrated = purge(legacyMem, 'deck-a')
  assert.deepEqual(migrated, {
    ok: true, attempts: [p4], removed: 1, backup: true, recovered: false, migrated: true,
  })
  assert.equal(legacyMem.data.get(BACKUP_KEY), legacyRaw)
  assert.deepEqual(JSON.parse(legacyMem.data.get(KEY)).events, [quizEvent(p4)])
  assert.deepEqual(setCalls(legacyMem).map((call) => call.key), [BACKUP_KEY, KEY])

  // A clean legacy store with no match is left untouched: no migration or backup.
  const legacyNoMatch = memoryStorage()
  const legacyNoMatchRaw = legacyStoreText([p4])
  legacyNoMatch.data.set(KEY, legacyNoMatchRaw)
  const legacyCallsBefore = legacyNoMatch.calls.length
  const legacyNoMatchResult = purge(legacyNoMatch, 'deck-a')
  assert.deepEqual(legacyNoMatchResult, { ok: true, attempts: [p4], removed: 0, backup: false, recovered: false })
  assert.equal('migrated' in legacyNoMatchResult, false)
  assert.equal(legacyNoMatch.data.get(KEY), legacyNoMatchRaw)
  assert.equal(legacyNoMatch.data.has(BACKUP_KEY), false)
  assert.equal(legacyNoMatch.calls.slice(legacyCallsBefore).some((call) => call.op === 'set'), false)
})

test('purgeDeckHistory backs up corrupt/partial stores and never overwrites newer schemas', () => {
  const deck = (id) => ({ id, subject: 'S', title: '' })
  const p1 = attempt({ id: 'purge-b1', deck: deck('deck-a'), question: BASE_QUESTION, submittedAt: 1000, startedAt: undefined })
  const p4 = attempt({ id: 'purge-b4', deck: deck('deck-b'), question: BASE_QUESTION, submittedAt: 4000, startedAt: undefined })

  const e1 = quizEvent(p1)
  const e4 = quizEvent(p4)

  // corrupt store: back up raw, then write an empty store
  const corruptMem = memoryStorage()
  corruptMem.data.set(KEY, '{broken')
  const corrupt = purge(corruptMem, 'deck-a')
  assert.deepEqual(corrupt, { ok: true, attempts: [], removed: 0, backup: true, recovered: true })
  assert.equal(corruptMem.data.get(BACKUP_KEY), '{broken')
  assert.equal(corruptMem.data.get(KEY), eventStoreText([]))
  assert.equal('migrated' in corrupt, false)

  // A v1 store with non-array attempts is corrupt (not legacy): repaired, not migrated.
  const badLegacyRaw = JSON.stringify({ schemaVersion: 1, attempts: {} })
  const badLegacyMem = memoryStorage()
  badLegacyMem.data.set(KEY, badLegacyRaw)
  const badLegacy = purge(badLegacyMem, 'deck-a')
  assert.deepEqual(badLegacy, { ok: true, attempts: [], removed: 0, backup: true, recovered: true })
  assert.equal('migrated' in badLegacy, false)
  assert.equal(badLegacyMem.data.get(BACKUP_KEY), badLegacyRaw)
  assert.equal(badLegacyMem.data.get(KEY), eventStoreText([]))

  // Legacy v1 partial: back up raw, drop invalid/duplicate entries and the deck, migrate.
  const rawPartial = legacyStoreText([p1, p1, { bogus: true }, p4])
  const partialMem = memoryStorage()
  partialMem.data.set(KEY, rawPartial)
  const partial = purge(partialMem, 'deck-a')
  assert.deepEqual(partial, {
    ok: true, attempts: [p4], removed: 1, backup: true, recovered: true, migrated: true,
  })
  assert.equal(partialMem.data.get(BACKUP_KEY), rawPartial)
  assert.deepEqual(JSON.parse(partialMem.data.get(KEY)).events, [e4])
  assert.deepEqual(setCalls(partialMem).map((call) => call.key), [BACKUP_KEY, KEY])

  // Current v2 partial: same repair path without a migration flag.
  const rawPartialV2 = eventStoreText([e1, e1, { bogus: true }, e4])
  const partialV2Mem = memoryStorage()
  partialV2Mem.data.set(KEY, rawPartialV2)
  const partialV2 = purge(partialV2Mem, 'deck-a')
  assert.deepEqual(partialV2, { ok: true, attempts: [p4], removed: 1, backup: true, recovered: true })
  assert.equal('migrated' in partialV2, false)
  assert.equal(partialV2Mem.data.get(BACKUP_KEY), rawPartialV2)
  assert.deepEqual(JSON.parse(partialV2Mem.data.get(KEY)).events, [e4])
  assert.deepEqual(setCalls(partialV2Mem).map((call) => call.key), [BACKUP_KEY, KEY])

  // partial repairs rewrite even when no target deck matches
  const z1 = { ...p1, id: 'purge-z1', deckId: 'deck-z' }
  const rawNoMatch = legacyStoreText([z1, z1, { bogus: true }, p4])
  const noMatchMem = memoryStorage()
  noMatchMem.data.set(KEY, rawNoMatch)
  const repaired = purge(noMatchMem, 'deck-a')
  assert.deepEqual(repaired, {
    ok: true, attempts: [z1, p4], removed: 0, backup: true, recovered: true, migrated: true,
  })
  assert.equal(noMatchMem.data.get(BACKUP_KEY), rawNoMatch)
  assert.deepEqual(JSON.parse(noMatchMem.data.get(KEY)).events, [quizEvent(z1), e4])

  // backup failure leaves the active value alone
  const backupFailMem = memoryStorage()
  backupFailMem.data.set(KEY, '{broken')
  backupFailMem.setPlan = (key) => (key === BACKUP_KEY ? new Error('no backup') : null)
  assert.deepEqual(purge(backupFailMem, 'deck-a'), { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' })
  assert.equal(backupFailMem.data.get(KEY), '{broken')
  assert.equal(backupFailMem.data.has(BACKUP_KEY), false)

  const partialBackupFail = memoryStorage()
  partialBackupFail.data.set(KEY, rawPartial)
  partialBackupFail.setPlan = (key) => (key === BACKUP_KEY ? new Error('no backup') : null)
  assert.deepEqual(purge(partialBackupFail, 'deck-a'), { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' })
  assert.equal(partialBackupFail.data.get(KEY), rawPartial)

  const partialV2BackupFail = memoryStorage()
  partialV2BackupFail.data.set(KEY, rawPartialV2)
  partialV2BackupFail.setPlan = (key) => (key === BACKUP_KEY ? new Error('no backup') : null)
  assert.deepEqual(purge(partialV2BackupFail, 'deck-a'), { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' })
  assert.equal(partialV2BackupFail.data.get(KEY), rawPartialV2)

  const readOnly = { getItem: () => '{broken' }
  assert.deepEqual(
    plain(client.runWith({ storage: readOnly }, 'purgeDeckHistory("deck-a", storage)')),
    { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' },
  )

  // newer schema is never overwritten and never backed up
  const newerMem = memoryStorage()
  const newerRaw = JSON.stringify({ schemaVersion: 3, attempts: [p1] })
  newerMem.data.set(KEY, newerRaw)
  assert.deepEqual(purge(newerMem, 'deck-a'), { ok: false, code: 'unsupported-version' })
  assert.equal(newerMem.data.get(KEY), newerRaw)
  assert.equal(newerMem.data.has(BACKUP_KEY), false)
  assert.equal(setCalls(newerMem).length, 0)
})

test('purgeDeckHistory reports unavailable/quota/storage failures without touching stored data', () => {
  const p1 = attempt({ id: 'purge-f1', deck: { id: 'deck-a', subject: 'S' }, question: BASE_QUESTION, startedAt: undefined })

  assert.deepEqual(purge(null, 'deck-a'), { ok: false, code: 'unavailable' })
  const getFails = memoryStorage()
  getFails.failGet = true
  assert.deepEqual(purge(getFails, 'deck-a'), { ok: false, code: 'unavailable' })

  const quotaMem = preload(memoryStorage(), [p1])
  const quotaRaw = quotaMem.data.get(KEY)
  quotaMem.setPlan = (key) => (key === KEY ? quotaError('full') : null)
  assert.deepEqual(purge(quotaMem, 'deck-a'), { ok: false, code: 'quota' })
  assert.equal(quotaMem.data.get(KEY), quotaRaw)
  assert.equal(setCalls(quotaMem).length, 1, 'purge does not retry')

  const storageMem = preload(memoryStorage(), [p1])
  const storageRaw = storageMem.data.get(KEY)
  storageMem.setPlan = (key) => (key === KEY ? new Error('disk full') : null)
  assert.deepEqual(purge(storageMem, 'deck-a'), { ok: false, code: 'storage' })
  assert.equal(storageMem.data.get(KEY), storageRaw)

  const noSet = preload(memoryStorage(), [p1])
  delete noSet.setItem
  assert.deepEqual(purge(noSet, 'deck-a'), { ok: false, code: 'storage' })
  assert.equal(noSet.data.get(KEY), storeText([p1]))

  // corrupt store, backup succeeds, active write fails: report the write failure
  const backupOkWriteFails = memoryStorage()
  backupOkWriteFails.data.set(KEY, '{broken')
  backupOkWriteFails.setPlan = (key) => (key === KEY ? quotaError('full') : null)
  assert.deepEqual(purge(backupOkWriteFails, 'deck-a'), { ok: false, code: 'quota' })
  assert.equal(backupOkWriteFails.data.get(BACKUP_KEY), '{broken')
  assert.equal(backupOkWriteFails.data.get(KEY), '{broken')

  // clean legacy purge: backup succeeds but the active write fails, so the
  // legacy value stays in place for the next attempt instead of half-migrating.
  const legacyWriteFails = memoryStorage()
  const legacyRaw = legacyStoreText([p1])
  legacyWriteFails.data.set(KEY, legacyRaw)
  legacyWriteFails.setPlan = (key) => (key === KEY ? quotaError('full') : null)
  assert.deepEqual(purge(legacyWriteFails, 'deck-a'), { ok: false, code: 'quota' })
  assert.equal(legacyWriteFails.data.get(BACKUP_KEY), legacyRaw)
  assert.equal(legacyWriteFails.data.get(KEY), legacyRaw)
  assert.deepEqual(setCalls(legacyWriteFails).map((call) => call.key), [BACKUP_KEY, KEY])
})

/* ------------------------------------------------------------------ subscribe */

test('subscribeHistory listens for active/clear storage events and unsubscribes', () => {
  const mem = memoryStorage()
  const a1 = attempt({ id: 'sub-1' })
  mem.data.set(KEY, storeText([a1]))
  const keep = client.context.window.localStorage
  client.context.window.localStorage = mem
  try {
    const target = fakeEventTarget()
    const events = []
    const listener = (result) => events.push(plain(result))
    const unsubscribe = client.runWith({ listener, target }, 'subscribeHistory(listener, target)')
    assert.equal(typeof unsubscribe, 'function')
    assert.equal(target.handlers.length, 1)
    assert.equal(target.handlers[0].type, 'storage')

    target.fire({ key: BACKUP_KEY })
    target.fire({ key: 'another-key' })
    target.fire({ key: undefined })
    assert.equal(events.length, 0, 'backup and unrelated keys are ignored')

    target.fire({ key: KEY })
    assert.equal(events.length, 1)
    assert.equal(events[0].status, 'ok')
    assert.deepEqual(events[0].attempts, [a1])
    assert.equal(events[0].raw, mem.data.get(KEY))

    target.fire({ key: null })
    assert.equal(events.length, 2, 'key === null means the store was cleared')
    assert.equal(events[1].attempts[0].id, 'sub-1')

    unsubscribe()
    assert.equal(target.handlers.length, 0)
    target.fire({ key: KEY })
    assert.equal(events.length, 2)
  } finally {
    client.context.window.localStorage = keep
  }

  const targetWithoutAdd = {}
  const noop = client.runWith({ target: targetWithoutAdd, listener() {} }, 'subscribeHistory(listener, target)')
  assert.equal(typeof noop, 'function')
  assert.equal(noop(), undefined)

  const throwingTarget = { addEventListener() { throw new Error('no events') } }
  const safeNoop = client.runWith({ target: throwingTarget, listener() {} }, 'subscribeHistory(listener, target)')
  assert.equal(typeof safeNoop, 'function')

  assert.equal(client.runWith({ target: fakeEventTarget() }, 'typeof subscribeHistory(null, target)'), 'function')
  // default window in the test vm has no addEventListener: no throw, no subscription
  assert.equal(client.run('typeof subscribeHistory(function () {})'), 'function')
})

/* ---------------------------------------------------------------- counting */

test('countQuestionAttempts matches the identity triple and ignores invalid entries', () => {
  const baseVersion = versionOf(BASE_QUESTION)
  const otherQuestion = { ...BASE_QUESTION, prompt: 'changed prompt' }
  const otherVersion = versionOf(otherQuestion)
  const a1 = attempt({ id: 'count-1', selected: 0 })
  const a2 = attempt({ id: 'count-2', selected: 1 })
  const older = attempt({ id: 'count-3', question: otherQuestion, selected: 0 })
  const otherDeck = attempt({ id: 'count-4', deck: { id: 'deck-other', subject: '' }, selected: 0 })
  const otherId = attempt({ id: 'count-5', question: { ...BASE_QUESTION, id: 'conv-2' }, selected: 0 })
  const list = [a1, a2, { id: 'junk' }, older, otherDeck, otherId]

  assert.equal(count(list, 'deck-conv', 'conv-1', baseVersion), 2)
  assert.equal(count(list, 'deck-conv', 'conv-1', otherVersion), 1)
  assert.equal(count(list, 'deck-conv', 'conv-1', 'qfv1:0000000000000000'), 0)
  assert.equal(count(list, 'deck-other', 'conv-1', baseVersion), 1)
  assert.equal(count(list, 'deck-conv', 'conv-2', baseVersion), 1)
  assert.equal(count(list, 'deck-conv', 'conv-1', null), 0)
  assert.equal(count(list, 'deck-conv', 'conv-1', undefined), 0)
  assert.equal(count(null, 'deck-conv', 'conv-1', baseVersion), 0)
  assert.equal(count([a1, a1], 'deck-conv', 'conv-1', baseVersion), 2)

  const tricky = attempt({
    id: 'count-6', deck: { id: 'd::x', subject: '' },
    question: { ...BASE_QUESTION, id: 'q::sub' }, selected: 0,
  })
  const trickyList = [tricky, a1]
  assert.equal(count(trickyList, 'd::x', 'q::sub', baseVersion), 1)
  assert.equal(count(trickyList, 'd', 'q::sub', baseVersion), 0)
  assert.equal(count(trickyList, 'd::x', 'q', baseVersion), 0)
  assert.equal(count(trickyList, 'deck-conv', 'conv-1', baseVersion), 1)
})

/* --------------------------------------------------------------- legacy state */

test('history never reads or writes legacy progress state', () => {
  const mem = memoryStorage()
  const legacy = JSON.stringify({
    deckId: 'deck-conv', qi: 2, answers: { 'deck-conv': { 'conv-1': 0 } }, mistakes: {}, tab: 'quiz', view: 'practice',
  })
  mem.data.set(STORAGE_KEY, legacy)
  const a1 = attempt({ id: 'legacy-1', submittedAt: 1000, startedAt: undefined })

  assert.equal(read(mem).status, 'empty')
  assert.equal(mem.data.get(STORAGE_KEY), legacy)

  const appended = append(mem, a1)
  assert.equal(appended.ok, true)
  assert.equal(mem.data.get(STORAGE_KEY), legacy)
  assert.equal(mem.data.has(BACKUP_KEY), false)
  assert.deepEqual(JSON.parse(mem.data.get(KEY)).events, [quizEvent(a1)])

  assert.deepEqual(clear(mem), { ok: true })
  assert.equal(mem.data.has(KEY), false)
  assert.equal(mem.data.has(BACKUP_KEY), false)
  assert.equal(mem.data.get(STORAGE_KEY), legacy)

  // a store whose only history-ish data lives under STORAGE_KEY is still empty
  const legacyOnly = memoryStorage()
  legacyOnly.data.set(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, attempts: [a1] }))
  assert.equal(read(legacyOnly).status, 'empty')
})

/* -------------------------------------------------------------------- utf8 */

test('utf8ByteLength matches Buffer.byteLength for ASCII, 2/3/4-byte text', () => {
  const samples = [
    '', 'abc', 'é', '中', '😀', '中😀a', '\u0000', '\u007f', '\u0080', '\u07ff', '\u0800', '\uffff',
    'a\nb', '\ud800', '\udc00', '\ud800\udc00',
  ]
  for (const sample of samples) {
    assert.equal(
      client.runWith({ sample }, 'utf8ByteLength(sample)'),
      Buffer.byteLength(sample, 'utf8'),
      JSON.stringify(sample),
    )
  }
  assert.equal(client.run('utf8ByteLength(undefined)'), 0)
  assert.equal(client.run('utf8ByteLength(null)'), 0)
})

test('appendAttempt details report count, byte and quota pruning reasons without changing the default shape', () => {
  const bigDeck = { id: 'deck-big-details', title: 'Big', subject: 'x'.repeat(600), description: '' }
  const buildBig = (id, submittedAt) => attempt({
    id, deck: bigDeck, submittedAt, startedAt: undefined, confidence: null,
  })
  const a1 = buildBig('details-1', 5000)
  const a2 = buildBig('details-2', 5000)
  const a3 = buildBig('details-3', 5000)
  const a4 = buildBig('details-4', 5000)
  const target = client.runWith({ list: [a3, a4] }, 'serializeHistory(list)')
  const targetBytes = Buffer.byteLength(target, 'utf8')
  const baseRaw = client.runWith({ list: [a1, a2, a3] }, 'serializeHistory(list)')

  const mem = preload(memoryStorage(), [a1, a2, a3])
  const detailed = append(mem, a4, { maxAttempts: 3, maxBytes: targetBytes, details: true })
  assert.equal(detailed.ok, true)
  assert.equal(detailed.pruned, 2)
  assert.deepEqual(detailed.prunedBy, { count: 1, bytes: 1, quota: 0 })
  assert.deepEqual(detailed.attempts, [a3, a4])
  assert.equal(JSON.parse(mem.data.get(KEY)).events.length, 2)

  const quotaMem = preload(memoryStorage(), [a2, a3, a4])
  let writes = 0
  quotaMem.setPlan = (key) => {
    if (key !== KEY) return null
    writes += 1
    return writes === 1 ? quotaError('temporary') : null
  }
  const quota = append(quotaMem, a1, { details: true })
  assert.equal(quota.ok, true)
  assert.equal(quota.quotaRetry, true)
  assert.deepEqual(quota.prunedBy, { count: 0, bytes: 0, quota: 2 })
  assert.equal(quota.pruned, 2)
  assert.equal(quota.attempts.length, 2)
})

test('a duplicate append repairs a partial store after backing it up', () => {
  const valid = attempt({ id: 'dup-partial-1', submittedAt: 1000, startedAt: undefined })
  const eValid = quizEvent(valid)

  // Legacy v1 partial: repair + migration.
  const rawPartial = legacyStoreText([valid, { id: 'broken-entry', mode: 'nope' }])
  const mem = memoryStorage()
  mem.data.set(KEY, rawPartial)

  const result = append(mem, valid)
  assert.equal(result.ok, true)
  assert.equal(result.duplicate, true)
  assert.equal(result.backup, true)
  assert.equal(result.recovered, true)
  assert.equal(result.migrated, true)
  assert.deepEqual(result.attempts, [valid])
  assert.equal(mem.data.get(BACKUP_KEY), rawPartial, 'the raw partial value is preserved verbatim')
  const repaired = JSON.parse(mem.data.get(KEY))
  assert.equal(repaired.schemaVersion, 2)
  assert.deepEqual(repaired.events, [eValid])
  assert.equal(plain(client.runWith({ mem }, 'readHistory(mem)')).dropped, 0)
  assert.deepEqual(setCalls(mem).map((call) => call.key), [BACKUP_KEY, KEY])

  // Current v2 partial: the same repair without a migration flag.
  const rawPartialV2 = eventStoreText([eValid, { id: 'broken-event' }])
  const memV2 = memoryStorage()
  memV2.data.set(KEY, rawPartialV2)
  const resultV2 = append(memV2, valid)
  assert.equal(resultV2.ok, true)
  assert.equal(resultV2.duplicate, true)
  assert.equal(resultV2.backup, true)
  assert.equal(resultV2.recovered, true)
  assert.equal('migrated' in resultV2, false)
  assert.deepEqual(resultV2.attempts, [valid])
  assert.equal(memV2.data.get(BACKUP_KEY), rawPartialV2)
  assert.deepEqual(JSON.parse(memV2.data.get(KEY)).events, [eValid])
  assert.equal(plain(client.runWith({ memV2 }, 'readHistory(memV2)')).dropped, 0)
  assert.deepEqual(setCalls(memV2).map((call) => call.key), [BACKUP_KEY, KEY])
})

test('clearLearningHistory refuses other schemas and clears corrupt or backup-only stores', () => {
  const newer = memoryStorage()
  const rawNewer = JSON.stringify({ schemaVersion: 3, attempts: [] })
  newer.data.set(KEY, rawNewer)
  assert.deepEqual(clear(newer), { ok: false, code: 'unsupported-version' })
  assert.equal(newer.data.get(KEY), rawNewer)

  // Supported current v2 and legacy v1 stores (clean or corrupt) are clearable.
  const current = memoryStorage()
  current.data.set(KEY, storeText([attempt({ id: 'clear-current-1' })]))
  current.data.set(BACKUP_KEY, 'old backup')
  assert.deepEqual(clear(current), { ok: true })
  assert.equal(current.data.has(KEY), false)
  assert.equal(current.data.has(BACKUP_KEY), false)

  const legacyStore = memoryStorage()
  legacyStore.data.set(KEY, legacyStoreText([attempt({ id: 'clear-legacy-1' })]))
  assert.deepEqual(clear(legacyStore), { ok: true })
  assert.equal(legacyStore.data.has(KEY), false)
  assert.equal(legacyStore.data.has(BACKUP_KEY), false)

  const corrupt = memoryStorage()
  corrupt.data.set(KEY, '{not valid json')
  corrupt.data.set(BACKUP_KEY, 'old backup')
  assert.deepEqual(clear(corrupt), { ok: true })
  assert.equal(corrupt.data.has(KEY), false)
  assert.equal(corrupt.data.has(BACKUP_KEY), false)

  const backupOnly = memoryStorage()
  backupOnly.data.set(BACKUP_KEY, '{"schemaVersion":1,"attempts":[]}')
  assert.equal(plain(client.runWith({ mem: backupOnly }, 'hasHistoryData(mem)')), true)
  assert.deepEqual(clear(backupOnly), { ok: true })
  assert.equal(backupOnly.data.has(BACKUP_KEY), false)

  const empty = memoryStorage()
  assert.equal(plain(client.runWith({ mem: empty }, 'hasHistoryData(mem)')), false)
  assert.equal(plain(client.runWith({ mem: corrupt }, 'hasHistoryData(mem)')), false)
  const getFails = memoryStorage()
  getFails.failGet = true
  assert.equal(plain(client.runWith({ mem: getFails }, 'hasHistoryData(mem)')), false)
})
