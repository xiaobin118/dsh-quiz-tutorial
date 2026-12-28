import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY, NOW, deepFreeze, loadClient, makeAttempt, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const { callJson: call, memory: storage } = loadClient()
const course = { id: 'os', deckIds: ['deck-a'], materials: [{ id: 'book' }] }
const objective = (knowledgeId, activity = 'tutorial', state = 'pending', materialId = null) =>
  ({ id: 'o-' + knowledgeId, title: knowledgeId, knowledgeId, materialId, activity, state })
const question = (id, extra = {}) => sampleQuestion({ id, knowledgeIds: [id], variant: { type: 'transfer' }, ...extra })
const deck = sampleDeck({
  knowledgeGraph: [{ id: 'mutex', prerequisites: ['atomic'] }, { id: 'atomic', prerequisites: ['read'] }],
  questions: ['mutex', 'atomic', 'read', 'fifo', 'lru', 'weak', 'due', 'other'].map(id => question(id)),
})
const attempt = (knowledgeId, id, extra = {}) => makeAttempt({
  id, questionId: id, submittedAt: NOW, knowledgeIds: [knowledgeId], ...extra,
})
const history = (...attempts) => call('parseHistory', call('serializeHistory', attempts))
const wrong = { selected: [1], isCorrect: false }
const due = attempt('due', 'd', { submittedAt: NOW - DAY })
const fail = attempt('weak', 'w', wrong)
const select = (objectives, overrides = {}, options = {}) => {
  const plan = { ...call('emptyCurriculum', course.id), revision: 1, minutes: 60, objectives, ...options }
  const input = { course, decks: [deck], history: history(), progress: null, now: NOW, plan, ...overrides }
  const memory = input.memory ?? call('buildLearningMemory', input)
  return call('buildDailyCurriculum', deepFreeze({ ...input, memory }))
}

test('daily ordering is stable and budgeted, preserving the original rows and manual override targets', () => {
  const objectives = ['lru', 'fifo', 'weak', 'due', 'mutex'].map(id => objective(id))
  const before = { ...storage.stats }
  const input = { history: history(due, fail) }
  const result = select(objectives, input)
  assert.deepEqual(result, select(objectives, input))
  assert.deepEqual(result.items.map(row => row.objective), objectives)
  assert.deepEqual(result.daily.map(row => row.nextKnowledgeId), ['read', 'due', 'weak', 'lru', 'fifo'])
  assert.deepEqual(result.daily.map(row => row.reason), ['prerequisite', 'due', 'weak', 'new', 'new'])
  assert.equal(result.daily[0].objective.knowledgeId, 'mutex')
  assert.equal(result.daily[0].target.questionId, 'read')
  assert.equal(result.items.at(-1).target.questionId, 'mutex')
  assert.equal(result.daily[1].activity, 'review')
  assert.equal(result.totalMinutes, result.daily.reduce((n, row) => n + row.minutes, 0))
  const limit = result.daily[0].minutes + 5
  const short = select(objectives, input, { minutes: limit })
  assert.deepEqual(short.daily, result.daily.slice(0, 2))
  assert.equal(short.totalMinutes, limit)
  assert.deepEqual(select(objectives, input, { minutes: 1 }).daily, [])
  assert.deepEqual(storage.stats, before)
})

test('only explicit prerequisites contribute tasks, never unrelated weaknesses or proposed relations', () => {
  const input = { history: history(due, fail) }
  assert.deepEqual(select([], input).daily, [])
  for (const type of ['prerequisite', 'related', 'composition']) {
    const relations = [{ from: 'due', to: 'fifo', type }]
    const { daily } = select([objective('fifo')], input, { relations })
    assert.deepEqual(daily.map(row => row.nextKnowledgeId), ['fifo'])
    assert.equal(daily[0].reason, 'new')
  }
  const relations = [{ from: 'stale', to: 'fifo', type: 'related' }]
  assert.ok(select([objective('fifo')], input, { relations }).items[0].issues.includes('relation'))
})

test('a shared foundation without Quiz items comes before its dependent tutorial, even across a shortcut', () => {
  const knowledgeGraph = [{ id: 'mutex', prerequisites: ['a', 'b'] }, { id: 'a' }, { id: 'b', prerequisites: ['a'] }]
  const decks = [{ ...deck, knowledgeGraph }]
  const { daily: [lesson] } = select([objective('mutex')], { decks })
  assert.equal(lesson.nextKnowledgeId, 'a')
  assert.equal(lesson.activity, 'tutorial')
  assert.ok(lesson.issues.includes('practice'))
})

test('different explicit activities for a topic keep their order but a shared Quiz target is never counted twice', () => {
  const goals = ['notes', 'tutorial', 'quiz', 'review'].map(activity => ({
    ...objective('fifo', activity), id: activity,
  }))
  const { daily } = select(goals)
  assert.deepEqual(daily.map(row => row.activity), ['notes', 'tutorial', 'quiz'])
  assert.deepEqual(select(goals, {}, { minutes: 10 }).daily.map(row => row.activity), ['notes', 'quiz'])
})

test('mastery checks use current assigned evidence, never completion, a numerical threshold or a repeated item', () => {
  const objectives = [objective('mutex'), objective('read', 'quiz', 'verify')]
  const first = attempt('read', 'first')
  const retry = attempt('read', 'retry', { questionId: first.questionId })
  const evidence = history(first, retry)
  const initial = select(objectives, { history: evidence })
  assert.equal(initial.items[0].nextKnowledgeId, 'read')
  assert.equal(initial.daily.length, 1, 'shared prerequisite is offered once')
  assert.equal(initial.items[1].completion, 'independent')
  assert.equal(initial.items[1].canTestOut, true)
  const next = select(objectives, { history: history(first, attempt('read', 'second')) })
  assert.equal(next.items[0].nextKnowledgeId, 'atomic')
  const ready = select([objective('mutex')], { history: history(first, attempt('read', 'second'),
    attempt('atomic', 'cas'), attempt('atomic', 'swap')) })
  assert.equal(ready.daily[0].nextKnowledgeId, 'mutex')
  assert.equal(ready.daily[0].activity, 'tutorial')
  const known = select([objective('read')], { history: history(first) }).items[0]
  assert.equal(known.reason, 'familiar')
  assert.equal(known.objective.state, 'pending')
  assert.equal(known.target.version, call('questionVersion', deck.questions[2]))
})

test('a completed activity can return for due review only, without reopening or crediting the activity', () => {
  const objectives = [objective('due', 'tutorial', 'done'), objective('fifo', 'notes', 'done'),
    objective('weak', 'quiz', 'skipped'), objective('lru', 'lab', 'paused')]
  const input = { history: history(due, fail) }
  assert.deepEqual(select(objectives, { ...input, now: NOW - 1 }).daily, [])
  const { daily } = select(objectives, input)
  assert.equal(daily.length, 1)
  assert.equal(daily[0].activity, 'review')
  assert.equal(daily[0].objective.state, 'done')
  const checked = select([objective('mutex'), objective('read', 'tutorial', 'done')])
  assert.deepEqual(checked.daily.map(row => [row.objective.id, row.nextKnowledgeId, row.activity]),
    [['o-mutex', 'read', 'quiz']])
  for (const state of ['paused', 'skipped']) {
    const plan = select([objective('mutex'), objective('read', 'tutorial', state)])
    assert.ok(plan.daily.every(row => row.nextKnowledgeId !== 'read'))
  }
})

test('OS replay follows prerequisite, lesson, fresh verification, next goal and elapsed review', () => {
  const decks = [{ ...deck, questions: [...deck.questions, question('mutex-2', { knowledgeIds: ['mutex'] })] }]
  const goal = objective('mutex')
  assert.equal(select([goal], { decks }).daily[0].nextKnowledgeId, 'read')
  const basics = ['read', 'atomic'].flatMap(id => [attempt(id, id + '-1'), attempt(id, id + '-2')])
  const input = { decks, history: history(...basics) }
  assert.equal(select([goal], input).daily[0].activity, 'tutorial')
  let entry = call('startTutorial', { courseId: 'os', sessionId: 'lesson', goal: 'Explain mutexes',
    topicKnowledgeIds: ['mutex'], materialRefs: [] }, NOW)
  const events = [entry.event]
  for (const type of ['explain', 'verify', 'summarize', 'finish']) {
    entry = call('advanceTutorial', entry.session, { type, revision: entry.session.revision }, NOW)
    assert.ok(entry.ok)
    events.push(entry.event)
  }
  const tutorial = { ok: true, sessions: [entry.session], events }
  const verify = select([{ ...goal, state: 'verify' }], { ...input, tutorial }).daily[0]
  assert.equal(verify.canTestOut, false, 'a completed Tutorial supplies no independent success')
  assert.equal(verify.target.questionId, 'mutex')
  const after = { ...input, tutorial, history: history(...basics, attempt('mutex', verify.target.questionId)) }
  const goals = [{ ...goal, state: 'done' }, objective('fifo', 'lab')]
  assert.equal(select(goals, after).daily[0].activity, 'lab')
  const review = select(goals, { ...after, now: NOW + DAY }).daily[0]
  assert.equal(review.activity, 'review')
  assert.equal(review.target.questionId, 'mutex-2')
  assert.equal(review.objective.state, 'done')
})

test('stale graph, cycle, conflict and unknown skill are visible, isolated, and reevaluated on catalogue change', () => {
  const objectives = [objective('mutex'), objective('fifo'), objective('gone')]
  for (const [issue, nodes] of [
    ['cycle', [{ id: 'read', prerequisites: ['atomic'] }]],
    ['missing', [{ id: 'read', prerequisites: ['gone'] }]],
    ['conflict', [{ id: 'read', label: 'A' }, { id: 'read', label: 'B' }]],
  ]) {
    const changed = { ...deck, knowledgeGraph: [...deck.knowledgeGraph, ...nodes] }
    const { items, daily } = select(objectives, { decks: [changed] })
    assert.ok(items[0].issues.includes(issue))
    assert.ok(items[0].available, 'the original tutorial is still a manual choice')
    assert.ok(items[2].issues.includes('unknown'))
    assert.deepEqual(daily.map(row => row.nextKnowledgeId), ['fifo'])
  }
  const legacy = select(objectives, { decks: [{ ...deck, knowledgeGraph: [] }] })
  assert.equal(legacy.items[0].nextKnowledgeId, 'mutex')
  assert.equal(legacy.items[0].available, true)
})

test('current material IDs, exercise availability and completion conditions are distinct', () => {
  const objectives = [objective('fifo', 'notes', 'started', 'book'), objective('lru', 'lab'),
    objective('weak', 'notes', 'pending', 'gone'), objective('due', 'tutorial', 'verify')]
  const result = select(objectives)
  assert.deepEqual(result.items.map(row => row.completion), ['notes', 'lab', 'notes', 'independent'])
  assert.ok(result.items[2].issues.includes('material'))
  assert.equal(result.items[2].available, false)
  assert.equal(result.items[3].activity, 'quiz')
  assert.equal(result.items[3].reason, 'verify')
  assert.equal(select([objective('fifo', 'notes')], { course: { ...course, materials: [] } }).items[0].available, false)
})

test('Quiz requires a fresh independent variant and intact history, including for test-out and review', () => {
  for (const input of [
    { progress: { answers: { 'deck-a': { fifo: 0 } } } },
    { progress: { mistakes: { 'deck-a::fifo': {} } } },
    { decks: [sampleDeck({ questions: [question('fifo', { variant: null })] })] },
    { history: history(attempt('fifo', 'fifo', { submittedAt: NOW + 1 })) },
    { history: { status: 'unavailable', attempts: [], events: [] } },
  ]) {
    const { items: [row], daily } = select([objective('fifo', 'quiz')], input)
    assert.equal(row.available, false)
    assert.equal(row.target, null)
    assert.equal(row.canTestOut, false)
    assert.ok(row.issues.includes('practice'))
    assert.deepEqual(daily, [])
  }
  const unavailable = { history: { status: 'corrupt', attempts: [], events: [] } }
  assert.ok(select([objective('fifo')], unavailable).items[0].issues.includes('history'))
  const fallback = select([objective('mutex')], { progress: { answers: { 'deck-a': { read: 1 } } } })
  assert.equal(fallback.daily[0].activity, 'tutorial')
  assert.ok(fallback.daily[0].issues.includes('practice'))
})

test('foreign, removed or ambiguous assignments and stale memory never authorize evidence or a target', () => {
  const objectives = [objective('due', 'quiz')]
  const other = { ...deck, id: 'else', courseId: 'other' }
  const memory = call('buildLearningMemory', { course, decks: [deck], history: history(due), now: NOW })
  const input = { history: history({ ...due, deckId: 'else' }), memory }
  const result = select(objectives, { ...input, decks: [deck, other] })
  assert.equal(result.items[0].reason, 'new')
  assert.equal(result.items[0].target.deckId, 'deck-a')
  const mixed = { history: history(attempt('due', 'bad', { ...wrong, submittedAt: NOW - 1 }), attempt('due', 'ok')) }
  assert.deepEqual(select(objectives, { ...mixed, memory }), select(objectives, mixed))
  for (const decks of [[other], [deck, deck], [{ ...deck, courseId: 'other' }]]) {
    const { items, daily } = select(objectives, { ...input, decks })
    assert.deepEqual(daily, [])
    assert.equal(items[0].target, null)
  }
  for (const options of [{ courseId: 'other' }, { schemaVersion: 2 }]) {
    assert.deepEqual(select(objectives, input, options), { items: [], daily: [], totalMinutes: 0 })
  }
})

test('due reviews preserve the manual lesson and fall back if no new question exists', () => {
  const goal = objective('fifo')
  const input = { history: history(attempt('fifo', 'fifo', { submittedAt: NOW - DAY })) }
  const single = select([goal], input)
  assert.equal(single.items[0].activity, 'tutorial')
  assert.equal(single.items[0].available, true)
  assert.equal(single.daily[0].activity, 'tutorial')
  const decks = [{ ...deck, questions: [...deck.questions, question('new', { knowledgeIds: ['fifo'] })] }]
  const withReview = select([goal], { ...input, decks })
  assert.equal(withReview.items[0].activity, 'tutorial')
  assert.equal(withReview.daily[0].activity, 'review')
  assert.equal(withReview.daily[0].target.questionId, 'new')
  assert.deepEqual(select([{ ...goal, state: 'done' }], input).daily, [])
})

test('an unsupported lab never suppresses a prerequisite or due review', () => {
  const gap = select([objective('mutex', 'lab')])
  assert.equal(gap.items[0].available, false)
  assert.equal(gap.daily[0].nextKnowledgeId, 'read')
  const review = select([objective('due', 'lab')], { history: history(due) })
  assert.equal(review.items[0].available, false)
  assert.equal(review.daily[0].activity, 'review')
  assert.ok(!review.daily[0].issues.includes('topic'))
})
