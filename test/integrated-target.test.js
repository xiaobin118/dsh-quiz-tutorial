import assert from 'node:assert/strict'
import test from 'node:test'
import { HISTORY_KEY, LEGACY_STATE_KEY, deepFreeze, loadClient, makeAttempt, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const course = deepFreeze({ id: 'os', materials: [], deckIds: ['deck-a'] })
const question = deepFreeze(sampleQuestion({ knowledgeIds: ['mutex'] }))
const deck = deepFreeze(sampleDeck({ questions: [question] }))
const store = (...events) => JSON.stringify({ schemaVersion: 2, events })
const fallback = { action: 'explore', knowledgeId: null, dueCount: 0, target: null }

test('home suggestions bind to the exact version for course and all-deck launches', () => {
  const { callJson: call } = loadClient()
  const version = call('questionVersion', question)
  for (const scope of [course, null]) {
    const plan = call('teacherPlan', [deck], scope)
    assert.deepEqual(plan.target, { deckId: deck.id, questionId: question.id, version })
    assert.ok(call('teacherTargetCurrent', [deck], plan.target))
    for (const questions of [[], [question, question], [{ ...question, prompt: 'reused id' }]]) {
      const changed = { ...deck, questions }
      assert.equal(call('teacherTargetCurrent', [changed], plan.target), false)
      assert.equal(call('quizCourseSnapshot', { courses: [course], decks: [changed] }, course, plan.target), null)
    }
    assert.equal(call('teacherTargetCurrent', [deck, deck], plan.target), false)
    assert.equal(call('teacherTargetCurrent', [deck], { ...plan.target, version: '' }), false)
  }
})

test('course changes or ambiguous IDs invalidate suggestions and leave manual browsing available', () => {
  const { callJson: call } = loadClient()
  const target = call('teacherPlan', [deck], course).target
  const moved = { ...deck, courseId: 'other' }
  for (const decks of [[moved], [{ ...deck, id: 'other' }], [deck, deck],
    [{ ...deck, questions: [question, question] }]]) {
    assert.deepEqual(call('teacherPlan', decks, course), fallback)
    assert.equal(call('quizCourseSnapshot', { courses: [course], decks }, course, target), null)
  }
  const reassigned = { courses: [{ ...course, deckIds: [] }], decks: [deck] }
  assert.equal(call('quizCourseSnapshot', reassigned, course, target), null)
  assert.deepEqual(call('quizCourseSnapshot', reassigned, course).decks, [])
})

test('unavailable, malformed, future or incomplete Quiz history never becomes a fresh start', () => {
  const { callJson: call, memory } = loadClient()
  const known = call('toQuizAttemptEvent', makeAttempt({ questionId: 'other' }))
  for (const raw of ['{', '{"schemaVersion":99}', store({}), store(known, known),
    store({ ...known, payload: {} }), store({ ...known, schemaVersion: 99 })]) {
    memory.seed(HISTORY_KEY, raw)
    assert.deepEqual(call('teacherPlan', [deck], course), fallback)
    assert.deepEqual(call('teacherPlan', [deck], null), fallback)
    assert.equal(call('teacherPlan', [deck], { ...course, materials: [{ id: 'chapter' }] }).action, 'read')
    assert.equal(memory.peek(HISTORY_KEY), raw)
  }
  memory.failures.read = true
  assert.deepEqual(call('teacherPlan', [deck], course), fallback)
  assert.equal(memory.stats.writes, 0)
})

test('valid legacy history and opaque non-Quiz events are not migrated by the dashboard', () => {
  const { callJson: call, memory } = loadClient()
  const prior = makeAttempt({ questionId: 'other' })
  const future = { ...call('toQuizAttemptEvent', prior), source: 'lab', type: 'lab.trace', schemaVersion: 99 }
  for (const raw of [JSON.stringify({ schemaVersion: 1, attempts: [prior] }), store(future)]) {
    memory.seed(HISTORY_KEY, raw)
    assert.equal(call('teacherPlan', [deck], course).target.questionId, 'q1')
    assert.equal(memory.peek(HISTORY_KEY), raw)
  }
  for (const raw of ['{"v":99}', '{"answers":{"deck-a":[]}}', '{"mistakes":"bad"}']) {
    memory.seed(LEGACY_STATE_KEY, raw)
    assert.deepEqual(call('teacherPlan', [deck], course), fallback)
    assert.equal(memory.peek(LEGACY_STATE_KEY), raw)
  }
  assert.equal(memory.stats.writes, 0)
})

test('course, curriculum and tutorial all refuse to label an unknown Quiz exposure as a fresh variant', () => {
  const { callJson: call } = loadClient()
  const decks = [{ ...deck, questions: [{ ...question, variant: { type: 'transfer' } }] }]
  const seen = call('toQuizAttemptEvent', makeAttempt({ questionId: question.id, knowledgeIds: ['mutex'] }))
  const plan = { ...call('emptyCurriculum', 'os'), revision: 1, objectives: [{
    id: 'goal', knowledgeId: 'mutex', title: 'Mutex', activity: 'quiz', materialId: null, state: 'pending',
  }] }
  const unknown = { ...seen, schemaVersion: 99 }
  const now = Date.now()
  for (const [events, progress, available] of [
    [[unknown], null, false], [[seen, seen], null, false], [[], { v: 99 }, false],
    [[{ ...unknown, source: 'lab', type: 'lab.trace' }], null, true],
  ]) {
    const history = call('parseHistory', store(...events))
    const input = { decks, course, history, plan, progress, now }
    assert.equal(!!call('tutorialContext', decks, course, 'mutex', history, progress, now).target, available)
    assert.equal(!!call('decideTeaching', input).selected, available)
    assert.equal(call('buildDailyCurriculum', input).daily.length, Number(available))
  }
})

test('malformed legacy state stops recommendations without replacing the old bytes', () => {
  const { callJson: call, memory } = loadClient()
  for (const raw of ['{', '[]', 'null', 'false', '']) {
    memory.seed(LEGACY_STATE_KEY, raw)
    assert.deepEqual(call('teacherPlan', [deck], course), fallback, JSON.stringify(raw))
    assert.equal(call('readStored'), null)
    assert.equal(memory.peek(LEGACY_STATE_KEY), raw)
  }
  assert.equal(memory.stats.writes, 0)
})
