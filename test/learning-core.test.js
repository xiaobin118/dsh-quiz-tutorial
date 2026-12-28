import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { loadClient, memoryStorage, NOW, HISTORY_KEY, HISTORY_BACKUP_KEY, ROOT } from './learning-helpers.mjs'

const client = loadClient()
const read = (relative) => readFileSync(join(ROOT, relative), 'utf8')

/** Remove comments so source-boundary checks inspect executable code only. */
const codeOnly = (source) => source
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1')

const envelope = (overrides = {}) => ({
  id: 'evt-1',
  schemaVersion: 1,
  source: 'reading',
  type: 'reading.finished',
  timestamp: Date.UTC(2026, 0, 15, 12, 0, 0),
  subject: '操作系统',
  knowledgeIds: ['os.concurrency.mutex'],
  payload: { isCorrect: true, minutes: 12 },
  ...overrides,
})

/* --------------------------------------------------------------- envelope */

test('generic envelopes accept known fields and opaque future versions', () => {
  const valid = envelope({ extra: 'kept' })
  assert.deepEqual(client.callJson('validateLearningEnvelope', valid), {
    kind: 'v1',
    event: {
      id: 'evt-1',
      schemaVersion: 1,
      source: 'reading',
      type: 'reading.finished',
      timestamp: Date.UTC(2026, 0, 15, 12, 0, 0),
      subject: '操作系统',
      knowledgeIds: ['os.concurrency.mutex'],
      payload: { isCorrect: true, minutes: 12 },
      extra: 'kept',
    },
    id: 'evt-1',
    source: 'reading',
    type: 'reading.finished',
    schemaVersion: 1,
  })

  // A future version only needs id/version/source/type/payload. Extra fields
  // survive and the core never insists on v1-only envelope fields.
  const future = { id: 'f1', schemaVersion: 2, source: 'experiment', type: 'experiment.run', payload: { a: 1 }, later: { b: 2 } }
  const checked = client.callJson('validateLearningEnvelope', future)
  assert.equal(checked.kind, 'future')
  assert.deepEqual(checked.event, future)
  assert.equal('timestamp' in checked.event, false)
})

test('generic envelope validation rejects missing ids, bad versions and malformed base fields', () => {
  const bad = [
    null,
    [],
    'event',
    { ...envelope(), id: '' },
    { ...envelope(), id: 'x'.repeat(129) },
    { ...envelope(), id: '   ' },
    { ...envelope(), schemaVersion: 0 },
    { ...envelope(), schemaVersion: 1.5 },
    { ...envelope(), schemaVersion: '1' },
    { ...envelope(), schemaVersion: null },
    { ...envelope(), source: '' },
    { ...envelope(), source: 'bad\u0001source' },
    { ...envelope(), type: '' },
    { ...envelope(), type: 'bad\ntype' },
    { ...envelope(), timestamp: NaN },
    { ...envelope(), timestamp: '1000' },
    { ...envelope(), subject: 1 },
    { ...envelope(), knowledgeIds: 'os' },
    { ...envelope(), knowledgeIds: ['', 'ok'] },
    { ...envelope(), knowledgeIds: [3] },
    { ...envelope(), payload: undefined },
    { ...envelope(), payload: () => true },
  ]
  for (const candidate of bad) {
    assert.equal(client.call('validateLearningEnvelope', candidate), null, JSON.stringify(candidate))
  }
  const { payload: _payload, ...withoutPayload } = envelope()
  assert.equal(client.call('validateLearningEnvelope', withoutPayload), null)
  // Deleting all payload content is not the same as omitting payload.
  assert.notEqual(client.call('validateLearningEnvelope', envelope({ payload: null })), null)
})

test('knowledge-id normalization is stable, unique and never invents an id', () => {
  assert.deepEqual(
    client.callJson('normalizeLearningKnowledgeIds', [' ml.kmeans ', 'os.mutex', 'ml.kmeans', '', 7, null, 'os.mutex']),
    ['ml.kmeans', 'os.mutex'],
  )
  assert.deepEqual(client.callJson('normalizeLearningKnowledgeIds', []), [])
  assert.deepEqual(client.callJson('normalizeLearningKnowledgeIds', 'ml.kmeans'), [])
  assert.deepEqual(client.callJson('normalizeLearningKnowledgeIds', undefined), [])
})

/* ------------------------------------------------------------- store codec */

test('schema-2 store parsing preserves opaque events, first-wins duplicate ids and drops base-invalid entries', () => {
  const first = envelope({ id: 'shared', source: 'reading', type: 'reading.started', payload: { note: 'first' } })
  const duplicateQuiz = envelope({ id: 'shared', source: 'quiz', type: 'quiz.attempt', payload: { isCorrect: true } })
  const future = { id: 'future', schemaVersion: 2, source: 'experiment', type: 'experiment.run', payload: { kept: true } }
  const malformed = { id: 'malformed', schemaVersion: 1, source: 'reading', type: 'reading.finished', payload: {} }
  const parsed = client.callJson('parseLearningStoreValue', {
    schemaVersion: 2,
    events: [first, duplicateQuiz, future, malformed],
  })
  assert.equal(parsed.status, 'ok')
  assert.equal(parsed.error, null)
  assert.deepEqual(parsed.events.map((entry) => entry.id), ['shared', 'future'])
  assert.equal(parsed.events[0].source, 'reading')
  assert.deepEqual(parsed.events[1], future)
  assert.equal(parsed.dropped, 1)
  assert.equal(parsed.duplicates, 1)
})

test('schema-2 store parsing classifies corrupt and unsupported values without writing', () => {
  const parsed = (raw) => client.callJson('parseLearningStore', raw)
  assert.equal(parsed(null).status, 'empty')
  assert.equal(parsed('').status, 'empty')
  assert.equal(parsed('{').status, 'corrupt')
  assert.equal(parsed('[]').status, 'corrupt')
  assert.equal(parsed(JSON.stringify({ schemaVersion: 2, events: {} })).status, 'corrupt')
  for (const schemaVersion of [0, 1, 3, 99]) {
    assert.equal(parsed(JSON.stringify({ schemaVersion, events: [] })).status, 'unsupported')
  }
  assert.equal(client.callJson('parseLearningStoreValue', { schemaVersion: 2, events: [] }).status, 'ok')
  assert.equal(parsed(JSON.stringify({ schemaVersion: '2', events: [] })).status, 'unsupported')
})

test('store serialization retains unknown/future data and does not deduplicate on the write side', () => {
  const first = envelope({ id: 'same' })
  const second = { id: 'same', schemaVersion: 2, source: 'experiment', type: 'experiment.run', payload: { x: 1 } }
  const malformed = { id: 'bad' }
  const raw = client.call('serializeLearningStore', [first, second, malformed])
  const value = JSON.parse(raw)
  assert.equal(value.schemaVersion, 2)
  assert.deepEqual(value.events, [first, second])
  assert.equal(value.events[1].x, undefined)
  assert.deepEqual(value.events[1].payload, { x: 1 })
})

/* ----------------------------------------------------- general analytics */

test('general activity counts non-quiz events without isCorrect and exposes dates, sources and knowledge', () => {
  const events = [
    envelope({ id: 'r1', source: 'reading', type: 'reading.finished', timestamp: NOW, knowledgeIds: ['ml.kmeans', 'ml.kmeans', ' ml.kmeans '], payload: {} }),
    envelope({ id: 'e1', source: 'experiment', type: 'experiment.run', timestamp: NOW + 1, knowledgeIds: [], payload: { outcome: 'ok' } }),
    { id: 'u1', schemaVersion: 7, source: 'review', type: 'review.scheduled', timestamp: NOW + 2, payload: { due: true } },
    envelope({ id: 'r2', source: 'reading', type: 'reading.started', timestamp: Date.UTC(2026, 0, 14, 23, 59, 59), knowledgeIds: ['os.mutex'], payload: { isCorrect: false } }),
    null,
    { source: 'reading', timestamp: NaN },
  ]
  const summary = client.callJson('summarizeLearningActivity', events)
  assert.equal(summary.eventCount, 4)
  assert.deepEqual(summary.activeDates, [
    { date: '2026-01-14', eventCount: 1 },
    { date: '2026-01-15', eventCount: 3 },
  ])
  assert.deepEqual(summary.sources, [
    { source: 'reading', eventCount: 2 },
    { source: 'experiment', eventCount: 1 },
    { source: 'review', eventCount: 1 },
  ])
  assert.deepEqual(summary.knowledgeExposure, [
    { knowledgeId: 'ml.kmeans', eventCount: 1 },
    { knowledgeId: 'os.mutex', eventCount: 1 },
  ])
  assert.equal(summary.untaggedEventCount, 2)
  assert.deepEqual(client.callJson('summarizeLearningActivity', null), {
    eventCount: 0, activeDates: [], sources: [], knowledgeExposure: [], untaggedEventCount: 0,
  })
})

test('general period filtering uses the inclusive window and never mutates or requires grading', () => {
  const events = [
    envelope({ id: 'edge', timestamp: NOW - 7 * 86400000, payload: {} }),
    envelope({ id: 'too-old', timestamp: NOW - 7 * 86400000 - 1, payload: {} }),
    envelope({ id: 'inside', timestamp: NOW, payload: {} }),
    { id: 'bad', timestamp: 'now' },
  ]
  const frozen = JSON.stringify(events)
  assert.deepEqual(client.callJson('filterLearningEventsByPeriod', events, '7d', NOW).map((e) => e.id), ['edge', 'inside'])
  assert.deepEqual(client.callJson('filterLearningEventsByPeriod', events, '30d', NOW).map((e) => e.id), ['edge', 'too-old', 'inside'])
  assert.deepEqual(client.callJson('filterLearningEventsByPeriod', events, 'all', NOW).map((e) => e.id), ['edge', 'too-old', 'inside', 'bad'])
  assert.equal(JSON.stringify(events), frozen)
})

/* -------------------------------------------- boundaries, build and docs */

test('Learning Core contains no quiz/deck/grading identifiers or storage access', () => {
  const code = codeOnly(read('client/src/learning-core.js'))
  assert.doesNotMatch(code, /\b(quiz|deck|deckId|questionId|selected|correctAnswers|isCorrect|confidence|misconception|grading)\b/i)
  assert.doesNotMatch(code, /\b(localStorage|sessionStorage|indexedDB|readHistory|HISTORY_KEY|window|document)\b/)
  assert.doesNotMatch(code, /\brequire\s*\(|^\s*(import|export)\s/m)
})

test('analytics and learning UI never access storage', () => {
  for (const relative of ['client/src/analytics.js', 'client/src/learning-ui.js']) {
    const code = codeOnly(read(relative))
    assert.doesNotMatch(
      code,
      /\b(localStorage|sessionStorage|indexedDB|readHistory|clearLearningHistory|purgeDeckHistory|subscribeHistory|HISTORY_KEY|HISTORY_BACKUP_KEY)\b/,
      relative,
    )
  }
})

test('generated client freshness and module order keep Learning Core first', () => {
  const build = read('tools/build_client.mjs')
  const shared = /const SHARED = \[([^\]]+)\]/.exec(build)
  assert.ok(shared, 'build script must declare SHARED')
  const names = Array.from(shared[1].matchAll(/'([^']+\.js)'/g), (match) => match[1])
  const core = names.indexOf('learning-core.js')
  assert.ok(core >= 0, 'learning-core.js must be in the shared build')
  assert.ok(core < names.indexOf('history.js'), 'learning-core.js must precede history.js')
  assert.ok(core < names.indexOf('analytics.js'), 'learning-core.js must precede analytics.js')

  const check = spawnSync(process.execPath, ['tools/build_client.mjs', '--check'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  assert.equal(check.status, 0, `client.js is stale:\n${check.stdout}\n${check.stderr}`)
})

test('architecture documents implemented/planned boundaries, persistence, unknown policy and migration', () => {
  const architecture = read('docs/architecture.md')
  assert.match(architecture, /## Status at a glance/)
  assert.match(architecture, /Implemented now/)
  assert.match(architecture, /Planned, not implemented/)
  assert.match(architecture, /LearningEvent/)
  assert.match(architecture, /schemaVersion:\s*1[^\n]*EVENT schema version/)
  assert.match(architecture, /Discriminated by \(source, type, schemaVersion\)/i)
  assert.match(architecture, /## Module map and dependency direction/)
  assert.match(architecture, /learning-core\.js[\s\S]*?No quiz fields/i)
  assert.match(architecture, /Quiz page \/ quiz analytics \/ quiz history adapter[\s\S]*Learning Core/)
  assert.match(architecture, /## Knowledge identity/)
  assert.match(architecture, /No id is synthesized/i)
  assert.match(architecture, /topic-only|only has a topic string/i)
  assert.match(architecture, /## Persistence boundaries/)
  assert.match(architecture, /schemaVersion": 2[^\n]*events/)
  assert.match(architecture, /schema version 1 flat-attempt store is read as legacy/i)
  assert.match(architecture, /Unknown events are not auto-pruned/i)
  assert.match(architecture, /fails as `too-large`/i)
  assert.match(architecture, /Clearing\s+history is the only operation that explicitly deletes unknown events/i)
  assert.match(architecture, /## Migration path and module boundaries/)
  assert.match(architecture, /v2\.0\.0 \(historical milestone, included in v3\.5\.0\)/)
  assert.match(architecture, /### Course graph \(v3\.1–v3\.5\)/)
  assert.match(architecture, /The graph owns no persistent store or evidence event/)
  assert.match(architecture, /v1\.4\.0 \(historical milestone, included in v3\.5\.0\)/)
  assert.match(architecture, /modules\/registry\.js/)
  assert.match(architecture, /knowledge-graph\.js/)
  assert.match(architecture, /item-quality\.js/)
  assert.match(architecture, /adaptive-selection\.js/)
  assert.match(architecture, /v1\.3\.0 \(historical release baseline\)/)
  assert.match(architecture, /v1\.3\.0/)
  assert.match(architecture, /v2\.0\.0/)
})

test('learning-model storage documentation matches the schema-2 event store', () => {
  const model = read('docs/learning-model.md')
  assert.match(model, /current store envelope is/i)
  assert.match(model, /"schemaVersion":\s*2[\s\S]*"events"/)
  assert.match(model, /independently of the event\s+`?schemaVersion`?:\s*1/i)
  assert.match(model, /legacy[^\n]*`?\{?\s*schemaVersion:\s*1,\s*attempts:/i)
  assert.match(model, /A read alone never migrates or creates a backup/i)
  assert.match(model, /`invalidQuizEvents`[\s\S]*`unrecognizedEvents`/)
  assert.match(model, /Unknown\/future and quarantined events are never auto-pruned/i)
  assert.match(model, /`too-large`/i)
  assert.match(model, /clearLearningHistory\(\)[\s\S]*any retained unknown events/i)
  assert.match(model, /store schema other than `1`\/`2`/i)
})
