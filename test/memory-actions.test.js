import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClient, HISTORY_KEY, HISTORY_BACKUP_KEY, memoryStorage, makeAttempt, NOW } from './learning-helpers.mjs'

const course = { id: 'os', deckIds: ['deck-a'] }
const future = { schemaVersion: 3, type: 'quiz.attempt', source: 'quiz', id: 'future',
  subject: 'os', timestamp: NOW, knowledgeIds: [], payload: { deckId: 'deck-a', keep: true } }
function setup() {
  const memory = memoryStorage()
  const { callJson: call } = loadClient({ memory })
  const event = (id, deckId) => call('toQuizAttemptEvent', makeAttempt({ id, deckId }))
  const events = [event('m', 'deck-a'), event('n', 'deck-b'), future]
  const original = call('serializeLearningStore', events)
  memory.seed(HISTORY_KEY, original)
  const remove = () => call('removeMemoryQuizEvents', course, original, memory.storage)
  return { memory, events, original, remove, call }
}

test('explicit course deletion only removes known records in the reviewed scope', () => {
  const { memory, events, remove, call } = setup()
  memory.seed(HISTORY_BACKUP_KEY, 'existing backup')
  assert.deepEqual(remove(), { ok: true, removed: 1 })
  assert.deepEqual(call('readHistory', memory.storage).events, events.slice(1))
  assert.equal(memory.peek(HISTORY_BACKUP_KEY), 'existing backup')
  assert.equal(remove().error, 'conflict')
})

test('stale, damaged, full or future stores preserve the exact value', () => {
  const { memory, remove, original, call } = setup()
  memory.failures.quota = true
  assert.equal(remove().error, 'quota')
  assert.equal(memory.peek(HISTORY_KEY), original)
  memory.failures.quota = false
  for (const raw of ['{}', '{bad', '{"schemaVersion":99,"events":[]}', '{"attempts":[]}']) {
    memory.seed(HISTORY_KEY, raw)
    assert.equal(remove().error, 'conflict')
    assert.equal(call('removeMemoryQuizEvents', course, raw, memory.storage).ok, false)
    assert.equal(memory.peek(HISTORY_KEY), raw)
  }
})

test('summary export excludes private details and raw provenance unless explicitly allowed', () => {
  const { call } = setup()
  const profile = { courseId: 'os', goal: 'PRIVATE GOAL', interests: 'PRIVATE INTEREST', secret: 'NEVER' }
  const summary = { goal: 'PRIVATE TUTORIAL', recent: [{ eventId: 'NEVER' }],
    coverage: { quiz: { count: 1 }, tutorial: { count: 2 } },
    rows: [{ knowledgeId: 'mutex', status: 'weak', due: true, independentEvidenceCount: 1, answer: 'NEVER' }] }
  const download = prefs => call('memorySummaryExport', course.id, summary, prefs, NOW)
  assert.doesNotMatch(JSON.stringify(download(null)), /PRIVATE|NEVER/)
  assert.equal(download(profile).preferences.interests, profile.interests)
  assert.doesNotMatch(JSON.stringify(download(profile)), /NEVER|PRIVATE TUTORIAL/)
  assert.equal(download({ ...profile, courseId: 'other' }).preferences, undefined)
  assert.equal(download(null).skills[0].knowledgeId, 'mutex')
})

test('an excessively nested future payload fails closed across reading, writing and clearing', () => {
  const { memory, call } = setup()
  const raw = JSON.stringify({ schemaVersion: 2, events: [{ ...future, payload: 'DEEP' }] })
    .replace('"DEEP"', '['.repeat(12000) + ']'.repeat(12000))
  memory.seed(HISTORY_KEY, raw)
  assert.equal(call('readHistory', memory.storage).status, 'unavailable')
  assert.equal(call('appendAttempt', makeAttempt(), { storage: memory.storage }).ok, false)
  assert.equal(call('clearLearningHistory', memory.storage).ok, false)
  assert.equal(memory.peek(HISTORY_KEY), raw)
})

test('unrecognized store metadata prevents a lossy course purge', () => {
  const { memory, original, call } = setup()
  const raw = JSON.stringify({ ...JSON.parse(original), extraMetadata: { preserve: true } })
  memory.seed(HISTORY_KEY, raw)
  assert.equal(call('removeMemoryQuizEvents', course, raw, memory.storage).error, 'unsupported')
  assert.equal(memory.peek(HISTORY_KEY), raw)
})
