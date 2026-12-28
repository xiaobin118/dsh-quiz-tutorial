import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClient, deepFreeze, DAY, NOW, makeAttempt, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const { callJson: call, memory } = loadClient()
const course = { id: 'os', deckIds: ['deck-a'] }
const decks = [sampleDeck({ questions: [sampleQuestion({ knowledgeIds: ['mutex'] })] })]
const attempt = (id, submittedAt = NOW, extra = {}) =>
  makeAttempt({ id, questionId: id, submittedAt, knowledgeIds: ['mutex'], ...extra })
const wrong = { isCorrect: false, selected: [1] }
const modern = { eventSchemaVersion: 2, misconceptionSnapshots: [] }
const history = (...attempts) => call('parseHistory', JSON.stringify({
  schemaVersion: 2, events: attempts.map(a => call('toQuizAttemptEvent', a)),
}))
const defaults = { course, decks, history: history(), tutorial: call('readTutorialStore'), now: NOW }
const replay = (input = {}) => call('buildLearningMemory', deepFreeze({ ...defaults, ...input }))
const reviewed = (decision, extra = {}) => ({
  type: 'review', decision, ...(decision === 'reject' ? {} : { rubric: {
    knowledgeIds: ['mutex'], claim: 'sensitive claim', observed: 'private', missing: '',
    misconception: 'private', explanation: 'private', inconclusive: false, ...extra,
  } }),
})

function timeline(actions, start = {}, time = NOW - DAY) {
  let entry = call('startTutorial', {
    courseId: 'os', sessionId: 't-1', topicKnowledgeIds: ['mutex'], materialRefs: [],
    goal: 'Explain mutexes', ...start,
  }, time)
  assert.ok(entry.ok)
  const events = [entry.event]
  for (const action of actions) {
    entry = call('advanceTutorial', entry.session, {
      revision: entry.session.revision, ...(typeof action === 'string' ? { type: action } : action),
    }, ++time)
    assert.ok(entry.ok)
    events.push(entry.event)
  }
  return { ok: true, sessions: [entry.session], events }
}

test('memory requires a selected course and uses both its current assignments and deck ownership', () => {
  const other = timeline(['respond', reviewed('confirm')], { courseId: 'other', goal: 'private' })
  const input = {
    course: { id: 'os', deckIds: ['deck-a', 'conflict', 'missing'] }, tutorial: other,
    decks: [...decks, { id: 'conflict', courseId: 'other' }, { id: 'unassigned', courseId: 'os' }],
    history: history(...['conflict', 'missing', 'unassigned'].map(deckId => attempt(deckId, NOW, { deckId }))),
  }
  const summary = replay(input)
  assert.equal(summary.goal, null)
  assert.deepEqual(summary.recent, [])
  assert.equal(summary.rows.length, 1)
  assert.equal(summary.rows[0].status, 'none')
  assert.equal(summary.coverage.tutorial.count, 0)
  assert.equal(summary.coverage.quiz.count, 0)
  assert.deepEqual(replay({ ...input, course: null }).rows, [])
  assert.deepEqual(replay({ ...input, decks: [] }).rows, [])
})

test('memory reuses exact-set Quiz BKT, first exposures, family and schedule rules across both schemas', () => {
  const attempts = [
    attempt('old', NOW - DAY, { knowledgeIds: [] }),
    attempt('again', NOW, { questionId: 'old' }), attempt('retry', NOW, { mode: 'retry' }),
    attempt('review', NOW, { mode: 'review' }), attempt('seen', NOW, { explanationViewedBefore: true }),
    attempt('a', NOW - DAY, { ...modern, selected: [0, 2], correctAnswers: [0, 2], variantFamilyId: 'f' }),
    attempt('b', NOW, { ...modern, variantFamilyId: 'f', variant: { type: 'parameter' } }),
    attempt('future', NOW + 1, wrong),
  ]
  const before = { ...memory.stats }
  const input = history(...attempts, attempts[5])
  const result = replay({ history: input })
  assert.deepEqual(result, replay({ history: history(...attempts.reverse()) }))
  assert.deepEqual(result.coverage.quiz, { available: true, count: 7, from: NOW - DAY, to: NOW })
  assert.equal(result.coverage.bounded, true)
  const [row] = result.rows
  const quiz = call('deriveQuizEvidence', input.attempts, NOW)
  assert.equal(row.masteryEstimate, call('buildStudentModel', quiz.evidence)[0].masteryEstimate)
  assert.equal(row.independentEvidenceCount, 1)
  assert.equal(row.due, true)
  assert.equal(row.nextReviewAt, NOW)
  assert.equal(row.status, 'supported')
  assert.equal(result.recent.find(item => item.eventId === 'seen').exposed, true)
  assert.equal(result.recent.find(item => item.eventId === 'a').referenceVersion, attempts[0].questionVersion)
  assert.deepEqual(memory.stats, before)
})

test('retention requires a fresh independent check after at least 24 elapsed hours without intervening practice', () => {
  const measure = (elapsed, extra = {}, middle = []) => replay({ history: history(
    attempt('start', NOW - elapsed), ...middle, attempt('end', NOW, extra),
  ) }).rows[0].retention
  const none = { success: 0, failure: 0 }
  assert.deepEqual(measure(DAY - 1), none)
  assert.deepEqual(measure(DAY), { success: 1, failure: 0 })
  assert.deepEqual(measure(DAY + 1, wrong), { success: 0, failure: 1 })
  assert.deepEqual(measure(DAY, { questionId: 'start' }), none)
  assert.deepEqual(measure(DAY, { explanationViewedBefore: true }), none)
  assert.deepEqual(measure(DAY * 2, {}, [attempt('mid', NOW - 1, { mode: 'review' })]), none)
  assert.deepEqual(replay({ history: history(attempt('a', NOW - DAY * 2), attempt('b')),
    tutorial: timeline(['explain']) }).rows[0].retention, none)
  assert.deepEqual(replay({ history: history(attempt('a', NOW - DAY * 2), attempt('b')),
    tutorial: timeline(['respond', reviewed('reject')]) }).rows[0].retention, none)
})

test('confirmed and corrected rubrics are uncertain hypotheses, never independent Quiz observations', () => {
  for (const decision of ['confirm', 'correct']) {
    const tutorial = timeline(['hint', 'selfExplain', 'respond', reviewed(decision)])
    const summary = replay({ tutorial })
    const [row] = summary.rows
    assert.equal(row.status, 'candidate')
    assert.equal(row.candidate, true)
    assert.equal(row.tutorialCount, 1)
    assert.equal(row.masteryEstimate, null)
    assert.equal(row.independentEvidenceCount, 0)
    assert.equal(row.due, false)
    assert.equal(row.dimensions.explanation, 1)
    assert.equal(summary.goal, 'Explain mutexes')
    assert.deepEqual(summary.coverage.tutorial, { available: true, count: 5, from: NOW - DAY, to: NOW - DAY + 4 })
    assert.equal(summary.recent.length, 1)
    const [review] = summary.recent
    assert.equal(review.source, 'tutorial')
    assert.equal(review.independent, false)
    assert.equal(review.exposed, true)
    assert.equal(review.confirmation, decision)
    assert.equal(review.taskType, 'selfExplain')
    assert.ok(review.uncertainty)
    assert.equal(review.hasMisconception, true)
    assert.equal(review.hasMissing, false)
    assert.equal(review.outcome, 'candidate')
    assert.doesNotMatch(JSON.stringify(summary), /private|sensitive|selected|correctAnswers|prompt|topic|pitfall/)
  }
})

test('ambiguous deck identity fails closed and graph declarations alone are not proof of learning', () => {
  const duplicate = [...decks, { ...decks[0], courseId: 'other' }]
  assert.deepEqual(replay({ decks: duplicate, history: history(attempt('a')) }).recent, [])
  const graphOnly = sampleDeck({ knowledgeGraph: [{ id: 'mutex' }], questions: [{ knowledgeIds: 'bogus' }] })
  const summary = replay({ decks: [graphOnly] })
  assert.equal(summary.rows.length, 1)
  assert.equal(summary.rows[0].knowledgeId, 'mutex')
  assert.equal(summary.rows[0].status, 'none')
})

test('source identity survives event ID collisions and recent limits never truncate model replay', () => {
  const tutorial = timeline(['respond', reviewed('confirm')])
  const id = tutorial.events.at(-1).id
  const item = attempt(id)
  const both = replay({ tutorial, history: history(item, item) })
  assert.deepEqual(both.recent.map(r => [r.source, r.eventId]), [['quiz', id], ['tutorial', id]])
  const attempts = Array.from({ length: 20 }, (_, i) => attempt('q-' + i, NOW - i))
  const result = replay({ history: history(...attempts) })
  assert.equal(result.recent.length, 12)
  assert.equal(result.recent.at(-1).eventId, 'q-11')
  assert.equal(result.rows[0].independentEvidenceCount, 20)
  assert.equal(result.coverage.quiz.from, NOW - 19)
})

test('a prerequisite review stays on its own skill, and finishing or cancelling closes the goal', () => {
  for (const action of ['finish', 'cancel']) {
    const tutorial = timeline([{ type: 'prerequisite', knowledgeId: 'atomicity' },
      'respond', reviewed('confirm', { knowledgeIds: ['atomicity'], missing: 'private', misconception: '' }), action])
    const summary = replay({ tutorial })
    assert.equal(summary.goal, null)
    assert.equal(summary.rows.find(r => r.knowledgeId === 'mutex').status, 'none')
    assert.equal(summary.rows.find(r => r.knowledgeId === 'atomicity').status, 'candidate')
    assert.equal(summary.recent[0].hasMissing, true)
    assert.equal(summary.recent[0].hasMisconception, false)
  }
})

test('unreviewed, rejected, ambiguous and inconclusive assessments cannot assign a gap', () => {
  const passive = replay({ tutorial: timeline(['hint', 'respond']) })
  assert.equal(passive.rows[0].status, 'none')
  assert.deepEqual(passive.recent, [])
  const rejected = replay({ tutorial: timeline(['respond', reviewed('reject')]) })
  assert.equal(rejected.rows[0].tutorialCount, 0)
  assert.equal(rejected.recent[0].outcome, 'rejected')
  assert.equal(rejected.rows[0].status, 'none')
  const uncertain = replay({ tutorial: timeline(['respond', reviewed('confirm', { inconclusive: true })]) })
  assert.equal(uncertain.rows[0].status, 'unknown')
  assert.equal(uncertain.recent[0].outcome, 'inconclusive')
  const knowledgeIds = ['mutex', 'locks']
  const mixed = replay({ tutorial: timeline(['respond', reviewed('confirm', { knowledgeIds })],
    { topicKnowledgeIds: knowledgeIds }) })
  assert.ok(mixed.rows.every(r => r.status === 'unknown' && !r.candidate && !r.independentEvidenceCount))
  const clean = replay({ tutorial: timeline(['respond', reviewed('correct', { misconception: '' })]) })
  assert.equal(clean.recent[0].outcome, 'reviewed')
  assert.equal(clean.rows[0].status, 'unknown')
})

test('skill-level counterevidence requires later independent success and replay after deletion removes inferences', () => {
  const tutorial = timeline(['respond', reviewed('confirm')])
  const tested = attempt('test')
  const failed = attempt('miss', NOW - 1, wrong)
  const summarize = (...items) => replay({ tutorial, history: history(...items) }).rows[0]
  assert.equal(summarize(failed).status, 'weak')
  assert.equal(summarize(failed, tested).status, 'unstable')
  assert.equal(summarize({ ...tested, mode: 'retry' }).status, 'candidate')
  assert.equal(summarize({ ...tested, submittedAt: NOW - DAY }).status, 'unstable')
  assert.equal(summarize(tested).status, 'countered')
  assert.equal(summarize(tested).counterEvidence, true)
  assert.equal(replay({ history: history(tested) }).rows[0].status, 'supported')
  assert.equal(summarize().status, 'candidate')
  assert.equal(replay().rows[0].status, 'none')
})

test('five task dimensions use snapshot metadata, never promoting legacy transfer mode or multi-skill scores', () => {
  const summary = replay({ history: history(
    attempt('ordinary', NOW, { mode: 'transfer' }), attempt('multi', NOW, { knowledgeIds: ['mutex', 'locks'] }),
    attempt('new', NOW, { ...modern, variant: { type: 'transfer' } }),
    attempt('use', NOW, { ...modern, variant: { type: 'structural' } }),
  ), tutorial: timeline(['selfExplain', 'respond', reviewed('confirm')]) })
  assert.deepEqual(summary.rows.find(r => r.knowledgeId === 'mutex').dimensions,
    { recall: 1, explanation: 1, application: 1, integration: 1, transfer: 1 })
  const locks = summary.rows.find(r => r.knowledgeId === 'locks')
  assert.equal(locks.status, 'unknown')
  assert.equal(locks.masteryEstimate, null)
})

test('opaque future envelopes, malformed projections, unavailable reads and tampered timelines fail closed', () => {
  const future = { source: 'tutorial', type: 'tutorial.assessment_reviewed', schemaVersion: 7,
    id: 'future', payload: { sessionId: 't-1', private: true } }
  const tutorial = timeline(['respond', reviewed('confirm')])
  const blocked = replay({ history: { status: 'unsupported', attempts: [attempt('fake')] },
    tutorial: { ...tutorial, ok: false } })
  assert.equal(blocked.coverage.quiz.available, false)
  assert.equal(blocked.coverage.tutorial.available, false)
  assert.equal(blocked.goal, null)
  assert.deepEqual(blocked.recent, [])
  const corrupt = structuredClone(tutorial)
  corrupt.events.at(-1).payload.review.hasMisconception = false
  assert.deepEqual(replay({ tutorial: corrupt }).recent, [])
  const historyInput = { status: 'ok', attempts: [attempt('fake', NOW, { isCorrect: false })], events: [future] }
  assert.deepEqual(replay({ history: historyInput, tutorial: { ...tutorial, events: [future, ...tutorial.events] } }),
    replay({ tutorial }))
  assert.equal(replay({ tutorial, now: NOW - DAY - 1 }).goal, null)
  assert.equal(replay({ tutorial, now: NOW - DAY + 1 }).recent.length, 0)
})
