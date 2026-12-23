import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadClient, memoryStorage, HISTORY_KEY, HISTORY_BACKUP_KEY, ROOT } from './learning-helpers.mjs'

const client = loadClient()

// Deliberately hand-written, not produced by production serialization: the raw
// text is what migration must back up byte-for-byte before replacing it.
const LEGACY_RAW = `{
  "schemaVersion": 1,
  "attempts": [
    {
      "schemaVersion": 1,
      "id": "legacy-1",
      "deckId": "deck-a",
      "questionId": "q1",
      "questionVersion": "qfv1:0123456789abcdef",
      "subject": "机器学习",
      "topic": "梯度下降",
      "knowledgeIds": [],
      "selected": [0],
      "correctAnswers": [0],
      "isCorrect": true,
      "confidence": null,
      "submittedAt": 1000000,
      "attemptNumber": 1,
      "mode": "practice",
      "explanationViewedBefore": false,
      "misconceptionIds": []
    }
  ]
}
`

const legacyAttempt = (overrides = {}) => ({
  schemaVersion: 1,
  id: 'legacy-1',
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
  ...overrides,
})

const legacyStore = (attempts) => JSON.stringify({ schemaVersion: 1, attempts }, null, 2)

const newAttempt = (overrides = {}) => ({
  schemaVersion: 1,
  id: 'migrated-new',
  deckId: 'deck-a',
  questionId: 'q2',
  questionVersion: 'qfv1:0123456789abcdef',
  subject: '机器学习',
  topic: '学习率',
  knowledgeIds: [],
  selected: [0],
  correctAnswers: [0],
  isCorrect: true,
  confidence: null,
  submittedAt: 2_000_000,
  attemptNumber: 1,
  mode: 'practice',
  explanationViewedBefore: false,
  misconceptionIds: [],
  ...overrides,
})

function seed(raw) {
  const memory = memoryStorage()
  memory.seed(HISTORY_KEY, raw)
  return memory
}

function spy(memory) {
  const order = []
  const storage = {
    getItem(key) {
      return memory.storage.getItem(key)
    },
    setItem(key, value) {
      order.push(key)
      memory.storage.setItem(key, value)
    },
    removeItem(key) {
      order.push(key)
      memory.storage.removeItem(key)
    },
  }
  return { storage, order }
}

const active = (memory) => JSON.parse(memory.peek(HISTORY_KEY))
const read = (memory) => client.callJson('readHistory', memory.storage)

test('a literal legacy v1 store is read in memory with legacy:true and never writes, backs up or migrates', () => {
  const memory = seed(LEGACY_RAW)
  const attemptsBefore = memory.stats.writes
  const removalsBefore = memory.stats.removes
  const result = read(memory)
  assert.equal(result.status, 'ok')
  assert.equal(result.legacy, true)
  assert.equal(result.error, null)
  assert.equal(result.dropped, 0)
  assert.equal(result.duplicates, 0)
  assert.equal(result.invalidQuizEvents, 0)
  assert.equal(result.unrecognizedEvents, 0)
  assert.deepEqual(result.attempts, [legacyAttempt()])
  assert.deepEqual(result.events, [{
    id: 'legacy-1',
    schemaVersion: 1,
    source: 'quiz',
    type: 'quiz.attempt',
    timestamp: 1_000_000,
    subject: '机器学习',
    knowledgeIds: [],
    payload: {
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
    },
  }])
  assert.equal(memory.peek(HISTORY_KEY), LEGACY_RAW)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
  assert.equal(memory.stats.writes, attemptsBefore)
  assert.equal(memory.stats.removes, removalsBefore)
})

test('first append migrates a clean legacy store after backing up the exact raw value', () => {
  const memory = seed(LEGACY_RAW)
  const tracker = spy(memory)
  const result = client.callJson('appendAttempt', newAttempt(), { storage: tracker.storage })
  assert.equal(result.ok, true)
  assert.equal(result.duplicate, false)
  assert.equal(result.backup, true)
  assert.equal(result.recovered, false)
  assert.equal(result.migrated, true)
  assert.equal(result.quotaRetry, false)
  assert.equal(result.pruned, 0)
  assert.deepEqual(result.attempts.map((attempt) => attempt.id), ['legacy-1', 'migrated-new'])
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), LEGACY_RAW, 'the raw legacy string is copied verbatim')
  assert.deepEqual(tracker.order, [HISTORY_BACKUP_KEY, HISTORY_KEY], 'backup is written before the active migration')
  const stored = active(memory)
  assert.equal(stored.schemaVersion, 2)
  assert.deepEqual(stored.events.map((event) => event.id), ['legacy-1', 'migrated-new'])
  assert.equal(stored.events[0].source, 'quiz')
  assert.equal(stored.events[0].type, 'quiz.attempt')
  assert.equal(stored.events[0].schemaVersion, 1)
  assert.equal(stored.events[1].source, 'quiz')
  assert.equal(stored.events[1].schemaVersion, 1)

  const reread = read(memory)
  assert.equal(reread.legacy, false)
  assert.deepEqual(reread.attempts.map((attempt) => attempt.id), ['legacy-1', 'migrated-new'])

  // The migrated store no longer migrates or overwrites the migration backup.
  tracker.order.length = 0
  const second = client.callJson('appendAttempt', newAttempt({ id: 'migrated-later', submittedAt: 2_100_000 }), { storage: tracker.storage })
  assert.equal(second.ok, true)
  assert.equal(second.backup, false)
  assert.equal(second.recovered, false)
  assert.equal('migrated' in second, false)
  assert.deepEqual(tracker.order, [HISTORY_KEY])
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), LEGACY_RAW)
})

test('duplicating an id in a clean legacy store is a no-op: no migration, backup or write', () => {
  const memory = seed(LEGACY_RAW)
  const tracker = spy(memory)
  const result = client.callJson('appendAttempt', newAttempt({ id: 'legacy-1' }), { storage: tracker.storage })
  assert.equal(result.ok, true)
  assert.equal(result.duplicate, true)
  assert.equal(result.backup, false)
  assert.equal(result.recovered, false)
  assert.equal('migrated' in result, false)
  assert.equal(memory.peek(HISTORY_KEY), LEGACY_RAW)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
  assert.deepEqual(tracker.order, [])
})

test('first deck purge migrates a clean legacy store after backup and only removes matching quiz attempts', () => {
  const raw = legacyStore([
    legacyAttempt(),
    legacyAttempt({ id: 'legacy-b1', deckId: 'deck-b', questionId: 'qb1' }),
    legacyAttempt({ id: 'legacy-b2', deckId: 'deck-b', questionId: 'qb2' }),
  ])
  const memory = seed(raw)
  const tracker = spy(memory)
  const result = client.callJson('purgeDeckHistory', 'deck-a', tracker.storage)
  assert.equal(result.ok, true)
  assert.equal(result.removed, 1)
  assert.equal(result.backup, true)
  assert.equal(result.recovered, false)
  assert.equal(result.migrated, true)
  assert.deepEqual(result.attempts.map((attempt) => attempt.id), ['legacy-b1', 'legacy-b2'])
  assert.deepEqual(tracker.order, [HISTORY_BACKUP_KEY, HISTORY_KEY])
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), raw)
  assert.deepEqual(active(memory).events.map((event) => event.id), ['legacy-b1', 'legacy-b2'])
})

test('a no-op deck purge leaves a clean legacy store unreadable-to-migration and untouched', () => {
  const memory = seed(LEGACY_RAW)
  const tracker = spy(memory)
  const result = client.callJson('purgeDeckHistory', 'deck-other', tracker.storage)
  assert.equal(result.ok, true)
  assert.equal(result.removed, 0)
  assert.equal(result.backup, false)
  assert.equal(result.recovered, false)
  assert.equal('migrated' in result, false)
  assert.equal(memory.peek(HISTORY_KEY), LEGACY_RAW)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
  assert.deepEqual(tracker.order, [])
})

test('a cap-refused append leaves a legacy store and creates no backup', () => {
  const memory = seed(LEGACY_RAW)
  const result = client.callJson('appendAttempt', newAttempt(), {
    storage: memory.storage,
    maxBytes: 1,
  })
  assert.deepEqual(result, { ok: false, code: 'too-large' })
  assert.equal(memory.peek(HISTORY_KEY), LEGACY_RAW)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
  assert.equal(memory.stats.writes, 0)
})

test('backup failure aborts append and purge without touching legacy data', () => {
  for (const operation of ['append', 'purge']) {
    const memory = seed(LEGACY_RAW)
    memory.failures.failWrite = (key) => (key === HISTORY_BACKUP_KEY ? new Error('backup denied') : null)
    const result = operation === 'append'
      ? client.callJson('appendAttempt', newAttempt(), { storage: memory.storage })
      : client.callJson('purgeDeckHistory', 'deck-a', memory.storage)
    assert.deepEqual(result, { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }, operation)
    assert.equal(memory.peek(HISTORY_KEY), LEGACY_RAW, operation)
    assert.equal(memory.peek(HISTORY_BACKUP_KEY), null, operation)
  }
})

test('a partially valid legacy store sets migrated, backup and recovered and drops invalid/duplicate records after backup', () => {
  const raw = legacyStore([
    legacyAttempt(),
    legacyAttempt(),
    { id: 'broken-legacy-entry' },
    legacyAttempt({ id: 'legacy-b', deckId: 'deck-b', questionId: 'qb' }),
  ])
  const memory = seed(raw)
  const before = read(memory)
  assert.equal(before.legacy, true)
  assert.equal(before.dropped, 1)
  assert.equal(before.duplicates, 1)
  const result = client.callJson('appendAttempt', newAttempt(), { storage: memory.storage })
  assert.equal(result.ok, true)
  assert.equal(result.migrated, true)
  assert.equal(result.backup, true)
  assert.equal(result.recovered, true)
  assert.deepEqual(result.attempts.map((attempt) => attempt.id), ['legacy-1', 'legacy-b', 'migrated-new'])
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), raw)
  const after = read(memory)
  assert.equal(after.legacy, false)
  assert.equal(after.dropped, 0)
  assert.equal(after.duplicates, 0)
  assert.deepEqual(after.attempts.map((attempt) => attempt.id), ['legacy-1', 'legacy-b', 'migrated-new'])
})

test('a v1 store with a non-array attempts field is corrupt with legacy:false, never a migration', () => {
  const raw = JSON.stringify({ schemaVersion: 1, attempts: { nope: true } })
  const memory = seed(raw)
  const parsed = read(memory)
  assert.equal(parsed.status, 'corrupt')
  assert.equal(parsed.legacy, false)
  assert.equal(parsed.error, 'invalid-schema')
  assert.deepEqual(parsed.attempts, [])
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)

  const result = client.callJson('appendAttempt', newAttempt(), { storage: memory.storage })
  assert.equal(result.ok, true)
  assert.equal(result.backup, true)
  assert.equal(result.recovered, true)
  assert.equal('migrated' in result, false, 'repair is not migration')
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), raw)
  assert.equal(active(memory).schemaVersion, 2)
  assert.deepEqual(active(memory).events.map((event) => event.id), ['migrated-new'])
})

test('unsupported store versions 3 and 99 are untouched by read, append, purge and clear', () => {
  for (const version of [3, 99]) {
    const raw = JSON.stringify({ schemaVersion: version, events: [], futureField: true })
    const memory = seed(raw)
    const parsed = read(memory)
    assert.equal(parsed.status, 'unsupported')
    assert.equal(parsed.error, 'unsupported-version')
    assert.equal(parsed.raw, raw)
    assert.equal(parsed.legacy, false)

    assert.deepEqual(
      client.callJson('appendAttempt', newAttempt(), { storage: memory.storage }),
      { ok: false, code: 'unsupported-version' },
    )
    assert.deepEqual(
      client.callJson('purgeDeckHistory', 'deck-a', memory.storage),
      { ok: false, code: 'unsupported-version' },
    )
    assert.deepEqual(
      client.callJson('clearLearningHistory', memory.storage),
      { ok: false, code: 'unsupported-version' },
    )
    assert.equal(memory.peek(HISTORY_KEY), raw)
    assert.equal(memory.peek(HISTORY_BACKUP_KEY), null)
    assert.equal(memory.stats.writes, 0)
    assert.equal(memory.stats.removes, 0)
  }
})

test('current schema-2 read and write preserve opaque events without migration or backup', () => {
  const unknown = {
    id: 'opaque-current',
    schemaVersion: 1,
    source: 'experiment',
    type: 'experiment.run',
    timestamp: 900_000,
    subject: '机器学习',
    knowledgeIds: ['ml.kmeans'],
    payload: { isCorrect: true, note: 'keep me' },
  }
  const raw = JSON.stringify({
    schemaVersion: 2,
    events: [
      unknown,
      {
        id: 'current-1',
        schemaVersion: 1,
        source: 'quiz',
        type: 'quiz.attempt',
        timestamp: 1_000_000,
        subject: '机器学习',
        knowledgeIds: [],
        payload: {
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
        },
      },
    ],
  })
  const memory = memoryStorage()
  memory.seed(HISTORY_KEY, raw)
  memory.seed(HISTORY_BACKUP_KEY, 'older-backup')
  const before = read(memory)
  assert.equal(before.status, 'ok')
  assert.equal(before.legacy, false)
  assert.deepEqual(before.attempts.map((attempt) => attempt.id), ['current-1'])
  assert.deepEqual(before.events[0], unknown)

  const result = client.callJson('appendAttempt', newAttempt(), { storage: memory.storage })
  assert.equal(result.ok, true)
  assert.equal(result.backup, false)
  assert.equal(result.recovered, false)
  assert.equal('migrated' in result, false)
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), 'older-backup')
  const stored = active(memory)
  assert.equal(stored.schemaVersion, 2)
  assert.deepEqual(stored.events.map((event) => event.id), ['opaque-current', 'current-1', 'migrated-new'])
  assert.deepEqual(stored.events[0], unknown)
  assert.deepEqual(read(memory).attempts.map((attempt) => attempt.id), ['current-1', 'migrated-new'])
})

test('locale and page provide clean and partial migration notice paths', () => {
  const locale = readFileSync(join(ROOT, 'client/src/locale.js'), 'utf8')
  assert.match(locale, /'analytics\.historyMigrated':/)
  assert.match(locale, /'analytics\.historyBackedUp':/)
  const page = readFileSync(join(ROOT, 'client/src/page.js'), 'utf8')
  // A clean migration sets migrated+backup and recovered:false, so only the
  // migration notice is emitted. A partial legacy migration also sets
  // recovered:true, so both notices are emitted.
  const clean = { migrated: true, backup: true, recovered: false }
  const partial = { migrated: true, backup: true, recovered: true }
  assert.equal(clean.recovered || (!clean.migrated && clean.backup), false)
  assert.equal(partial.recovered || (!partial.migrated && partial.backup), true)
  assert.match(
    page,
    /if \(appended\.migrated\) notices\.push\(t\('analytics\.historyMigrated'\)\)\s+if \(appended\.recovered \|\| \(!appended\.migrated && appended\.backup\)\) \{\s+notices\.push\(t\('analytics\.historyBackedUp'\)\)/,
  )
})
