import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY, NOW, deepFreeze, loadClient, makeAttempt, sampleDeck } from './learning-helpers.mjs'

const { call, callJson, memory } = loadClient()
const quiz = (timestamp, outcome = 'success', dimension = 'recall') =>
  ({ source: 'quiz', timestamp, outcome, dimension, independent: true })
const tutorial = (timestamp, outcome = 'practice') => ({ source: 'tutorial', timestamp, outcome, independent: false })
const check = (observations, now = NOW) => callJson('learningCheck', deepFreeze(observations), now)

test('activity, exposed work and future results supply no independent success', () => {
  const before = { ...memory.stats }
  const observations = [
    tutorial(NOW - DAY, 'candidate'), tutorial(NOW - 2, 'reviewed'),
    { ...quiz(NOW - 1), independent: false }, { ...quiz(NOW), exposed: true },
    quiz(NOW + 1, 'success', 'transfer'),
  ]
  for (const input of [undefined, [], observations]) {
    assert.deepEqual(check(input), { step: 'recall', independent: 0, delayed: 0, transfer: 0 })
  }
  assert.deepEqual(memory.stats, before)
})

test('a recommendation to verify at 24 hours does not itself award a delayed success', () => {
  const start = quiz(NOW - DAY)
  assert.equal(check([start], NOW - 1).step, 'transfer')
  assert.deepEqual(check([start]), { step: 'delayed', independent: 1, delayed: 0, transfer: 0 })
  assert.equal(check([start, quiz(NOW - 1, 'success', 'transfer')]).step, 'wait')
  assert.deepEqual(check([start, quiz(NOW)]), { step: 'transfer', independent: 2, delayed: 1, transfer: 0 })
  assert.deepEqual(check([start, quiz(NOW, 'success', 'transfer')]),
    { step: 'extend', independent: 2, delayed: 1, transfer: 1 })
})

test('intervening practice interrupts the delay and a rejected rubric gives no evidence', () => {
  const first = quiz(NOW - 2 * DAY)
  const last = quiz(NOW, 'success', 'transfer')
  for (const middle of [tutorial(NOW - DAY), tutorial(NOW - DAY, 'candidate'),
    { ...quiz(NOW - DAY), independent: false }]) {
    assert.equal(check([first, middle]).step, 'recall')
    assert.deepEqual(check([first, middle, last]), { step: 'wait', independent: 2, delayed: 0, transfer: 1 })
  }
  assert.equal(check([first, tutorial(NOW - DAY, 'rejected'), last]).delayed, 1)
})

test('a new independent failure calls for repair, and later practice cannot hide it', () => {
  const past = [quiz(NOW - 3 * DAY), quiz(NOW - 2 * DAY, 'success', 'transfer'),
    quiz(NOW - DAY, 'failure', 'transfer'), tutorial(NOW - 1)]
  assert.deepEqual(check(past), { step: 'repair', independent: 2, delayed: 1, transfer: 1 })
  assert.deepEqual(callJson('learningCheckEvidence', past).retention, { success: 1, failure: 1 })
  const newStart = [...past, quiz(NOW)]
  assert.deepEqual(check(newStart), { step: 'transfer', independent: 3, delayed: 1, transfer: 1 })
  assert.equal(check(newStart, NOW + DAY).step, 'delayed')
  assert.equal(check([...newStart, quiz(NOW + DAY, 'success', 'transfer')], NOW + DAY).step, 'extend')
})

test('course replay counts only independently solved transfer variants and agrees with the learning record', () => {
  const attempt = (id, daysAgo, extra = {}) => makeAttempt({
    id, questionId: id, submittedAt: NOW - daysAgo * DAY, knowledgeIds: ['mutex'], ...extra,
  })
  const modern = { eventSchemaVersion: 2, misconceptionSnapshots: [], variant: { type: 'transfer' } }
  const attempts = [
    attempt('legacy', 6, { mode: 'transfer' }), attempt('multi', 5, { ...modern, knowledgeIds: ['mutex', 'locks'] }),
    attempt('retry', 4, { ...modern, mode: 'retry' }), attempt('seen', 3, { ...modern, explanationViewedBefore: true }),
    attempt('plain', 2), attempt('new', 1, modern), attempt('other', 0, { deckId: 'other', isCorrect: false, selected: [1] }),
  ]
  const history = call('parseHistory', call('serializeHistory', attempts))
  const { memory: record, groups } = call('projectLearningMemory', {
    course: { id: 'os', deckIds: ['deck-a'] }, decks: [sampleDeck()], history, now: NOW,
  })
  const result = check(groups.get('mutex'))
  const row = record.rows.find(item => item.knowledgeId === 'mutex')
  assert.deepEqual(result, { step: 'extend', independent: 3, delayed: 1, transfer: 1 })
  assert.equal(result.independent, row.successfulEvidenceCount)
  assert.equal(result.delayed, row.retention.success)
  assert.equal(check(groups.get('locks')).independent, 0)
})
