import assert from 'node:assert/strict'
import test from 'node:test'
import { loadClient, makeAttempt } from './learning-helpers.mjs'

test('each retained attempt is validated and normalized once per parse, without sharing mutable output', () => {
  const { run, call, context } = loadClient()
  const first = call('toQuizAttemptEvent', makeAttempt({ knowledgeIds: ['mutex'] }))
  const second = call('toQuizAttemptEvent', makeAttempt({ id: 'second', eventSchemaVersion: 2, misconceptionSnapshots: [] }))
  assert.equal(second.schemaVersion, 2)
  const opaque = { ...first, id: 'later', schemaVersion: 3 }
  const invalid = { ...first, id: 'bad', payload: { ...first.payload, topic: ' untrimmed ' } }
  const raw = JSON.stringify({ schemaVersion: 2, events: [first, first, second, opaque, invalid, {}] })
  context.counts = { validateLearningEnvelope: 0, normalizeAttempt: 0 }
  run(`for (const name of Object.keys(counts)) {
    const original = globalThis[name]
    globalThis[name] = (...args) => { counts[name]++; return original(...args) }
  }`)
  const parsed = call('parseHistory', raw)
  assert.deepEqual(Array.from(parsed.attempts, row => row.id), [first.id, second.id])
  assert.deepEqual([parsed.duplicates, parsed.dropped, parsed.invalidQuizEvents, parsed.unrecognizedEvents], [1, 1, 1, 1])
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.events)), [first, second, opaque, invalid].map(x => JSON.parse(JSON.stringify(x))))
  assert.deepEqual(context.counts, { validateLearningEnvelope: 6, normalizeAttempt: 3 })
  parsed.attempts[0].selected[0] = 9
  parsed.events[0].knowledgeIds.push('unrelated')
  assert.equal(parsed.events[0].payload.selected[0], 0)
  assert.deepEqual(Array.from(parsed.attempts[0].knowledgeIds), ['mutex'])
  assert.equal(call('parseHistory', raw).attempts[0].selected[0], 0)
  assert.equal(call('quizAttemptFromEvent', invalid), null)
})
