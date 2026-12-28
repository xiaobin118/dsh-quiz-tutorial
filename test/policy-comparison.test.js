import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY, NOW, deepFreeze, loadClient, makeAttempt, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const { callJson: call, memory } = loadClient()
const course = { id: 'os', deckIds: ['deck-a'], materials: [] }
const modes = ['balanced', 'weakness', 'diagnosis', 'due', 'manual']
const topics = ['practice', 'weak', 'due', 'uncertain', 'new', 'goal']
const deck = sampleDeck({
  knowledgeGraph: [{ id: 'goal', prerequisites: ['base'] }, { id: 'base' }],
  questions: [...topics, 'base'].map(id => sampleQuestion({
    id: 'fresh-' + id, knowledgeIds: [id], variant: { type: 'transfer' },
  })),
})

// The attempts refer to earlier items. Each topic still has a fresh variant.
function attempt(id, knowledgeId, submittedAt, correct) {
  return makeAttempt({
    id, questionId: 'old-' + id, knowledgeIds: [knowledgeId], submittedAt,
    selected: [correct ? 0 : 1], isCorrect: correct,
  })
}

const attempts = [
  attempt('w1', 'weak', NOW - 2, false),
  attempt('w2', 'weak', NOW - 1, false),
  attempt('u1', 'uncertain', NOW - 1, false),
  attempt('d1', 'due', NOW - DAY, true),
]
const history = rows => call('parseHistory', call('serializeHistory', rows))
const objective = (id, state = 'pending') => ({
  id: 'o-' + id, title: id, knowledgeId: id, materialId: null, state,
  activity: id === 'practice' ? 'quiz' : 'tutorial',
})

function scenario(order, overrides = {}) {
  const plan = {
    ...call('emptyCurriculum', course.id), revision: 1, minutes: 60,
    objectives: order.map(id => objective(id)),
  }
  return deepFreeze({
    course, decks: [deck], plan, history: history(attempts), progress: null,
    tutorial: { ok: true, sessions: [], events: [] }, now: NOW, ...overrides,
  })
}

// Expected winners in mode order. These are fixed independently of the policy
// output so a shared ranking regression cannot pass by replaying itself.
const cases = [
  ['all signals', scenario(topics), ['goal', 'weak', 'uncertain', 'due', 'practice']],
  ['no prerequisite', scenario(topics.slice(0, -1)), ['due', 'weak', 'uncertain', 'due', 'practice']],
  ['no deadline', scenario(['new', 'weak', 'uncertain']), ['weak', 'weak', 'uncertain', 'weak', 'new']],
  ['no recent single failure', scenario(['new', 'due', 'weak']), ['due', 'weak', 'new', 'due', 'new']],
  ['questions only', scenario(topics, { allowed: ['ask'] }),
    ['uncertain', 'uncertain', 'uncertain', 'uncertain', 'uncertain']],
  ['five minutes', scenario(topics.slice(0, -1), { minutes: 5 }), ['due', 'due', 'uncertain', 'due', 'practice']],
  ['explicit goal', scenario(topics, { goalId: 'o-new' }), ['new', 'new', 'new', 'new', 'new']],
  ['no permission', scenario(topics, { allowed: [] }), [null, null, null, null, null]],
]

const actions = {
  goal: ['quiz', 5], practice: ['quiz', 5], weak: ['explain', 10],
  due: ['review', 5], uncertain: ['ask', 2], new: ['ask', 2],
}

test('fixed policy comparison reports first actions, estimated minutes and disagreements with manual order', t => {
  const before = { ...memory.stats }
  const manual = cases.map(([, input]) => call('decideTeaching', { ...input, mode: 'manual' }).selected)
  for (const [index, mode] of modes.entries()) {
    const outcomes = []
    let minutes = 0
    let differences = 0
    for (const [caseIndex, [label, input, expected]] of cases.entries()) {
      const result = call('decideTeaching', { ...input, mode })
      const { candidates, selected } = result
      assert.deepEqual(result, call('decideTeaching', { ...input, mode }), label)
      assert.equal(result.policyVersion, 1)
      assert.equal(result.mode, mode)
      assert.equal(result.courseId, course.id)
      assert.deepEqual(selected, candidates.find(row => row.available) ?? null, label)
      const winner = expected[index]
      assert.equal(selected?.objectiveId ?? null, winner === null ? null : 'o-' + winner, label)
      for (const row of candidates) {
        assert.equal(row.available, row.exclusions.length === 0, label)
        assert.ok(row.reason && row.evidenceType, label)
        assert.ok(row.refs.length <= 4 && row.refs.every(id => attempts.some(item => item.id === id)), label)
        if (input.allowed && !input.allowed.includes(row.action)) assert.ok(row.exclusions.includes('permission'))
        if (row.minutes > (input.minutes ?? input.plan.minutes)) assert.ok(row.exclusions.includes('budget'))
      }
      if (selected) {
        assert.deepEqual([selected.action, selected.minutes], actions[winner], label)
        assert.equal(selected.knowledgeId, winner === 'goal' ? 'base' : winner, label)
        assert.ok(selected.minutes <= (input.minutes ?? input.plan.minutes), label)
        if (input.allowed) assert.ok(input.allowed.includes(selected.action), label)
        if (input.goalId) assert.equal(selected.objectiveId, input.goalId, label)
        minutes += selected.minutes
      }
      outcomes.push(selected ? winner + '/' + selected.action : 'none')
      if (selected?.objectiveId !== manual[caseIndex]?.objectiveId) differences++
    }
    t.diagnostic(`${mode}: ${outcomes.join(' ')} | minutes=${minutes} | different from manual=${differences}`)
  }
  assert.deepEqual(memory.stats, before)
})

test('equal-priority new goals retain the plan order in all five modes', () => {
  const input = scenario(['new', 'uncertain'], { history: history([]) })
  for (const mode of modes) {
    for (const objectives of [input.plan.objectives, [...input.plan.objectives].reverse()]) {
      const plan = { ...input.plan, objectives }
      const { selected } = call('decideTeaching', { ...input, mode, plan })
      assert.equal(selected.objectiveId, objectives[0].id)
      assert.equal(selected.action, 'ask')
      assert.deepEqual(selected.refs, [])
    }
  }
})

test('a single failure prompts diagnosis, whereas a second independent failure supports teaching', () => {
  const input = scenario(['weak'])
  const first = attempts[0]
  const retry = { ...first, id: 'retry', submittedAt: NOW - 1, attemptNumber: 2 }
  const single = call('decideTeaching', { ...input, history: history([first, retry]) }).selected
  assert.equal(single.reason, 'uncertain')
  assert.equal(single.action, 'ask')
  const repeated = call('decideTeaching', input).selected
  assert.equal(repeated.reason, 'weak')
  assert.equal(repeated.action, 'explain')
  assert.deepEqual(new Set(repeated.refs), new Set(['w1', 'w2']))
})

test('a review becomes eligible at the deadline and uses a fresh question', () => {
  const input = scenario(['due'])
  const before = call('decideTeaching', { ...input, now: NOW - 1 }).selected
  assert.notEqual(before?.action, 'review')
  const due = call('decideTeaching', input).selected
  assert.equal(due.action, 'review')
  assert.equal(due.target.questionId, 'fresh-due')
  assert.deepEqual(due.refs, ['d1'])
  const exposed = attempt('seen', 'due', NOW, true)
  const updated = call('decideTeaching', {
    ...input, history: history([...attempts, { ...exposed, questionId: 'fresh-due', mode: 'review' }]),
  })
  assert.notEqual(updated.selected?.action, 'review')
})

test('completed, skipped and paused goals stay out of the next choice after plan changes', () => {
  const input = scenario(['practice', 'new', 'weak', 'uncertain'])
  for (const mode of modes) {
    let plan = input.plan
    for (const state of ['done', 'skipped', 'paused', 'done']) {
      const { selected } = call('decideTeaching', { ...input, mode, plan })
      assert.ok(selected)
      assert.equal(selected.objective.state, 'pending')
      plan = { ...plan, revision: plan.revision + 1, objectives: plan.objectives.map(row =>
        row.id === selected.objectiveId ? { ...row, state } : row) }
    }
    assert.equal(call('decideTeaching', { ...input, mode, plan }).selected, null)
  }
})

test('missing inputs, stale objectives and unavailable actions cannot silently switch a chosen goal', () => {
  const input = scenario(['weak', 'new'])
  for (const changes of [{ plan: null }, { course: null }, { goalId: 'o-absent' }]) {
    const result = call('decideTeaching', { ...input, ...changes })
    assert.deepEqual(result.candidates, [])
    assert.equal(result.selected, null)
  }
  for (const limits of [{ minutes: 0 }, { allowed: ['ask'] }]) {
    const result = call('decideTeaching', { ...input, goalId: 'o-weak', ...limits })
    assert.equal(result.selected, null)
  }
  const missing = call('decideTeaching', { ...input, history: null })
  assert.equal(missing.selected.action, 'clarify')
  assert.ok(missing.candidates.every(row => !['weak', 'due'].includes(row.reason)))
  assert.ok(missing.candidates.every(row => !row.refs.length))
})
