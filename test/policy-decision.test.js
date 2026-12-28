import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY, NOW, deepFreeze, loadClient, makeAttempt, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const { callJson: call, memory: storage } = loadClient()
const course = { id: 'os', deckIds: ['deck-a'], materials: [{ id: 'book' }] }
const objective = (knowledgeId, activity = 'tutorial', state = 'pending', materialId = null) =>
  ({ id: 'o-' + knowledgeId, title: knowledgeId, knowledgeId, activity, state, materialId })
const question = id => sampleQuestion({ id, knowledgeIds: [id], variant: { type: 'transfer' } })
const deck = sampleDeck({
  knowledgeGraph: [{ id: 'mutex', prerequisites: ['atomic'] }, { id: 'atomic' }],
  questions: ['mutex', 'atomic', 'fifo', 'familiar', 'due', 'weak', 'uncertain', 'new'].map(question),
})
const attempt = (knowledgeId, id, extra = {}) => makeAttempt({
  id, questionId: id, submittedAt: NOW, knowledgeIds: [knowledgeId], ...extra,
})
const history = (...attempts) => call('parseHistory', call('serializeHistory', attempts))
const wrong = { selected: [1], isCorrect: false }
const evidence = history(
  attempt('familiar', 'ok'), attempt('due', 'd', { submittedAt: NOW - DAY }),
  attempt('weak', 'w1', wrong), attempt('weak', 'w2', wrong), attempt('uncertain', 'u', wrong))
const decide = (objectives, options = {}) => {
  const plan = { ...call('emptyCurriculum', course.id), revision: 1, objectives }
  return call('decideTeaching', deepFreeze({ course, decks: [deck], plan, now: NOW,
    history: history(), progress: null, ...options }))
}

test('fixed evidence produces reproducible policy choices without storage or input mutation', () => {
  const objectives = ['familiar', 'new', 'weak', 'uncertain', 'due', 'mutex'].map(id => objective(id))
  const before = { ...storage.stats }
  for (const [mode, expected] of Object.entries({
    balanced: 'atomic', weakness: 'weak', diagnosis: 'uncertain', due: 'due', manual: 'familiar',
  })) {
    const result = decide(objectives, { mode, history: evidence })
    assert.deepEqual(result, decide(objectives, { mode, history: evidence }))
    assert.equal(result.policyVersion, 1)
    assert.equal(result.mode, mode)
    assert.equal(result.courseId, course.id)
    assert.equal(result.goalId, null)
    assert.equal(result.selected.knowledgeId, expected)
    assert.deepEqual(result.selected, result.candidates.find(item => item.available))
    assert.equal(result.candidates.length, objectives.length)
    const rows = new Map(result.candidates.map(item => [item.knowledgeId, item]))
    assert.equal(rows.get('weak').action, 'explain')
    assert.deepEqual(rows.get('weak').refs, ['w2', 'w1'])
    assert.equal(rows.get('uncertain').action, 'ask')
    assert.equal(rows.get('new').action, 'ask')
    assert.equal(rows.get('due').action, 'review')
    assert.equal(rows.get('atomic').objectiveId, 'o-mutex')
    assert.equal(rows.get('atomic').target.questionId, 'atomic')
    assert.equal(rows.get('atomic').target.version, call('questionVersion', deck.questions[1]))
  }
  assert.deepEqual(storage.stats, before)
})

test('strict goal, permission and cost gates retain reasons for blocked suggestions', () => {
  const objectives = [objective('weak'), objective('new'), objective('due')]
  const options = { history: evidence, minutes: 2, allowed: ['ask'] }
  const { candidates, selected } = decide(objectives, options)
  assert.equal(selected.knowledgeId, 'new')
  assert.deepEqual(candidates.find(item => item.knowledgeId === 'due').exclusions, ['permission', 'budget'])
  const restricted = decide(objectives, { ...options, goalId: 'o-weak' })
  assert.equal(restricted.selected, null)
  assert.deepEqual(restricted.candidates.map(item => item.objectiveId), ['o-weak'])
  assert.equal(decide(objectives, { goalId: 'o-deleted' }).selected, null)
  assert.equal(decide(objectives, { allowed: [] }).selected, null)
  assert.equal(decide(objectives, { minutes: 0 }).selected, null)
  for (const invalid of [{ allowed: null }, { allowed: ['wrong'] }, { minutes: NaN }, { mode: 'random' },
    { now: undefined }, { course: { ...course, id: 'other' } }]) {
    assert.equal(decide(objectives, invalid).selected, null)
  }
})

test('a completed objective can return only for an available due review, never as a repeat lesson', () => {
  const goals = [objective('due', 'tutorial', 'done'), objective('weak', 'quiz', 'paused'),
    objective('new', 'tutorial', 'skipped')]
  const { selected } = decide(goals, { history: evidence })
  assert.equal(selected.action, 'review')
  assert.equal(selected.objective.state, 'done')
  assert.equal(decide(goals, { history: evidence, now: NOW - 1 }).selected, null)
  const progress = { answers: { 'deck-a': { due: 0 } } }
  assert.equal(decide(goals, { history: evidence, progress }).selected, null)
  assert.equal(decide(goals, { history: evidence, goalId: 'o-weak' }).selected, null)
  assert.equal(decide(goals, { history: evidence, goalId: 'o-new' }).selected, null)
})

test('fresh independent checks honor history, progress, assignment and graph integrity', () => {
  const goal = objective('mutex', 'tutorial', 'verify')
  const ready = history(attempt('atomic', 'one'), attempt('atomic', 'two'))
  assert.equal(decide([goal], { history: ready }).selected.action, 'quiz')
  for (const options of [
    { progress: { answers: { 'deck-a': { mutex: 0 } } } },
    { progress: { mistakes: { 'deck-a::mutex': {} } } },
    { history: history(...ready.attempts, attempt('mutex', 'mutex', { submittedAt: NOW + 1 })) },
    { history: { status: 'corrupt', attempts: [], events: [] } },
    { decks: [deck, deck] }, { decks: [{ ...deck, courseId: 'other' }] },
    { decks: [{ ...deck, knowledgeGraph: [{ id: 'mutex', prerequisites: ['mutex'] }] }] },
  ]) {
    assert.equal(decide([goal], { history: ready, ...options }).selected, null)
  }
  const blocked = decide([objective('mutex'), objective('atomic', 'quiz', 'skipped')])
  assert.equal(blocked.selected, null)
  assert.ok(blocked.candidates[0].exclusions.includes('skipped'))
  for (const state of ['paused', 'skipped']) {
    const result = decide([objective('mutex', 'tutorial', state)])
    assert.equal(result.selected, null)
    assert.ok(result.candidates[0].exclusions.includes(state))
  }
  const decks = [{ ...deck, questions: deck.questions.filter(q => q.id !== 'atomic') }]
  assert.equal(decide([objective('mutex')], { decks }).selected.action, 'ask')
})

test('missing materials and unrelated lab topics cannot authorize a launch', () => {
  assert.equal(decide([objective('new', 'notes', 'pending', 'missing')]).selected, null)
  assert.equal(decide([objective('new', 'notes', 'pending', 'book')]).selected.reason, 'material')
  assert.equal(decide([objective('new', 'lab')]).selected, null)
  assert.equal(decide([objective('fifo', 'lab')]).selected.action, 'experiment')
  assert.equal(decide([objective('fifo', 'lab')], { minutes: 14 }).selected, null)
})

test('only validated course-local retained evidence supplies bounded references', () => {
  const attempts = Array.from({ length: 9 }, (_, i) => attempt('weak', 'w' + i, wrong))
  const foreign = attempt('new', 'foreign', { ...wrong, deckId: 'other' })
  const future = attempt('new', 'future', { ...wrong, submittedAt: NOW + 1 })
  const { selected, candidates } = decide([objective('new'), objective('weak')], {
    history: history(...attempts, foreign, future),
  })
  assert.deepEqual(selected.refs, ['w8', 'w7', 'w6', 'w5'])
  assert.deepEqual(candidates.find(item => item.knowledgeId === 'new').refs, [])
  const mixed = history(...attempts, attempt('weak', 'good', { submittedAt: NOW + 1 }))
  assert.equal(decide([objective('weak')], { history: mixed, now: NOW + 1 }).selected.action, 'ask')
  const retry = history(attempt('weak', 'retry', { ...wrong, attemptNumber: 2 }))
  assert.equal(decide([objective('weak')], { history: retry }).selected.action, 'ask')
})

test('valid tutorial transitions distinguish assessment, candidate misconception and a closed lesson', () => {
  const goals = [objective('new')]
  let entry = call('startTutorial', { sessionId: 'lesson', courseId: course.id,
    goal: 'new', topicKnowledgeIds: ['new'], materialRefs: [] }, NOW)
  const events = [entry.event]
  const advance = (type, fields) => {
    entry = call('advanceTutorial', entry.session, { type, revision: entry.session.revision, ...fields }, NOW)
    assert.equal(entry.ok, true)
    events.push(entry.event)
  }
  const replay = (overrides = {}) => decide(goals, {
    tutorial: { ok: true, sessions: [entry.session], events: [...events], ...overrides },
  }).selected
  assert.equal(replay().action, 'ask')
  advance('respond')
  assert.equal(replay().action, 'assess')
  advance('review', { decision: 'confirm', rubric: {
    claim: 'claim', observed: '', missing: '', misconception: 'possible error', explanation: 'reason',
    knowledgeIds: ['new'], inconclusive: false,
  } })
  assert.equal(replay().action, 'counterexample')
  assert.deepEqual(replay().refs, [entry.event.id])
  assert.equal(replay({ events: events.slice(1) }), null)
  advance('pause')
  assert.equal(replay(), null)
  advance('resume')
  advance('finish')
  assert.equal(replay(), null)
  assert.equal(replay({ sessions: [], events: [] }).action, 'ask')
})

test('a paused tutorial never blocks other work and a summary has a real exit', () => {
  const goals = [objective('new'), objective('fifo', 'quiz')]
  let step = call('startTutorial', { sessionId: 'lesson', courseId: course.id,
    goal: 'new', topicKnowledgeIds: ['new'], materialRefs: [] }, NOW)
  const events = [step.event]
  const run = type => {
    step = call('advanceTutorial', step.session, { type, revision: step.session.revision }, NOW)
    assert.ok(step.ok)
    events.push(step.event)
    return decide(goals, { tutorial: { ok: true, sessions: [step.session], events: [...events] } })
  }
  assert.equal(run('pause').selected.knowledgeId, 'fifo')
  run('resume')
  assert.equal(run('summarize').selected.action, 'finish')
  assert.equal(run('finish').selected.knowledgeId, 'fifo')
})

test('unrelated newer evidence cannot hide the source of a persistent gap', () => {
  const other = Array.from({ length: 14 }, (_, i) => attempt('fifo', 'z' + i))
  const { selected } = decide([objective('weak')], { history: history(...evidence.attempts, ...other) })
  assert.equal(selected.reason, 'weak')
  assert.deepEqual(selected.refs, ['w2', 'w1'])
})
