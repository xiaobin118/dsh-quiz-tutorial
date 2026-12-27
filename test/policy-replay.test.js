import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY, NOW, deepFreeze, loadClient, makeAttempt, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

function fixture(call) {
  const course = { id: 'os', deckIds: ['deck-a'], materials: [] }
  const deck = sampleDeck({
    knowledgeGraph: [{ id: 'mutex', prerequisites: ['atomic'] }, { id: 'atomic' }],
    questions: ['mutex', 'atomic'].map(id => sampleQuestion({ id, knowledgeIds: [id], variant: { type: 'transfer' } })),
  })
  const objective = { id: 'z', title: 'Mutex', knowledgeId: 'mutex', activity: 'quiz', materialId: null, state: 'pending' }
  const plan = { ...call('emptyCurriculum', course.id), revision: 1, objectives: [objective] }
  const history = call('parseHistory', call('serializeHistory', [
    makeAttempt({ id: 'prior', knowledgeIds: ['mutex'], submittedAt: NOW - DAY }),
    makeAttempt({ id: 'other', deckId: 'other', questionId: 'atomic', knowledgeIds: ['atomic'], submittedAt: NOW }),
  ]))
  return deepFreeze({ course, decks: [deck, sampleDeck({ id: 'other' })], history, now: NOW, plan })
}

test('one recommendation replays each Quiz model once, including prerequisite targeting', () => {
  const { callJson: call, run, runJson } = loadClient()
  const input = fixture(call)
  run(`
    const calls = {}
    for (const name of ['deriveQuizEvidence', 'buildStudentModel', 'buildReviewSchedule', 'rankIndependentQuestions']) {
      const original = globalThis[name]
      calls[name] = 0
      globalThis[name] = (...args) => { calls[name]++; return original(...args) }
    }
  `)
  for (let n = 1; n <= 2; n++) {
    const result = call('projectTeaching', input)
    assert.equal(result.decision.selected.target.questionId, 'atomic')
    assert.equal(result.memory.coverage.quiz.count, 1)
    assert.deepEqual(runJson('calls'), {
      deriveQuizEvidence: n, buildStudentModel: n, buildReviewSchedule: n, rankIndependentQuestions: n,
    })
  }
})

test('the same projection respects separate memory, exposure and curriculum rules on every snapshot', () => {
  const { callJson: call } = loadClient()
  const input = fixture(call)
  const { history } = input
  const future = makeAttempt({ id: 'future', questionId: 'atomic', knowledgeIds: ['atomic'], submittedAt: NOW + DAY })
  for (const changes of [
    {}, { history: { ...history, status: undefined } }, { history: { ...history, status: 'corrupt' } },
    { history: { ...history, invalidQuizEvents: 1 } }, { progress: { v: 99 } },
    { history: call('parseHistory', call('serializeHistory', [...history.attempts, future])) },
    { history: call('parseHistory', null) },
  ]) {
    const snapshot = deepFreeze({ ...input, ...changes })
    const { memory, items, decision } = call('projectTeaching', snapshot)
    assert.deepEqual(memory, call('buildLearningMemory', snapshot))
    assert.deepEqual(items, call('buildDailyCurriculum', { ...snapshot, memory }).items)
    assert.equal(decision.selected?.target?.questionId ?? null,
      items[0].issues.includes('history')
        || snapshot.history.attempts.some(row => row.id === future.id) ? null : 'atomic')
  }
})

test('an empty plan still shows the memory summary without ranking unused questions', () => {
  const { callJson: call, run } = loadClient()
  const input = fixture(call)
  run("rankIndependentQuestions = () => { throw new Error('unexpected ranking') }")
  const result = call('projectTeaching', { ...input, plan: call('emptyCurriculum', input.course.id) })
  assert.equal(result.decision.selected, null)
  assert.deepEqual(result.items, [])
  assert.deepEqual(result.memory, call('buildLearningMemory', input))
})

test('diagnostic ordering leaves the shared model unchanged', () => {
  const { call } = loadClient()
  const attempts = ['one', 'two'].map(id => makeAttempt({ id, questionId: id, submittedAt: NOW,
    knowledgeIds: ['mutex'], isCorrect: false, selected: [1], misconceptionIds: [id] }))
  const replay = call('replayQuizStudy', attempts, NOW)
  deepFreeze([...replay.models.values()])
  const study = call('quizStudyFromReplay', replay)
  assert.equal(study.student.rows[0].failedEvidenceCount, 2)
})
