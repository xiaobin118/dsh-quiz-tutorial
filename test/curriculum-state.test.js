import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClient, NOW } from './learning-helpers.mjs'

const { callJson: call, call: raw } = loadClient()
const empty = () => call('emptyCurriculum', 'os')
const valid = plan => call('validCurriculum', plan)
const update = (plan, action, now = NOW) =>
  call('changeCurriculum', plan, { revision: plan.revision, ...action }, now)
const first = { id: 'task-1', title: 'Explain mutual exclusion', knowledgeId: 'os.mutex',
  materialId: null, activity: 'tutorial', state: 'pending' }
const second = { ...first, id: 'task-2', activity: 'quiz', materialId: 'os-notes' }
const relation = { from: 'os.atomic', to: 'os.mutex', type: 'related' }
const invalid = { ok: false, error: 'invalid' }

function apply(plan, action) {
  const before = structuredClone(plan)
  const result = update(plan, action)
  assert.deepEqual(plan, before)
  assert.equal(result.ok, true, JSON.stringify(action))
  assert.equal(valid(result.plan), true)
  assert.equal(result.plan.revision, plan.revision + 1)
  assert.equal(result.plan.updatedAt, NOW)
  return result.plan
}

test('initial curriculum is course scoped with no implicit evidence or undo', () => {
  assert.deepEqual(empty(), { schemaVersion: 1, courseId: 'os', revision: 0, updatedAt: 0,
    minutes: 30, objectives: [], relations: [], undo: null })
  assert.equal(valid(empty()), true)
  for (const courseId of ['../os', 'aux', '', 7, null]) {
    assert.equal(valid(call('emptyCurriculum', courseId)), false)
  }
  assert.deepEqual(update(empty(), { type: 'undo' }), invalid)
})

test('closed schema validates current and previous snapshots, dense lists and identifiers', () => {
  const plan = apply(empty(), { type: 'add', objective: first })
  for (const patch of [{ schemaVersion: 2 }, { courseId: 'bad/path' }, { revision: 0 },
    { revision: 1.5 }, { updatedAt: -1 }, { updatedAt: 9e15 }, { mastery: 1 }, { undo: undefined },
    { undo: { ...plan.undo, undo: null } }, { undo: { ...plan.undo, courseId: 'other' } }]) {
    assert.equal(valid({ ...plan, ...patch }), false)
  }
  for (const patch of [{ minutes: 4 }, { minutes: 481 }, { minutes: 9.5 }, { minutes: '30' },
    { objectives: [first, first] }, { objectives: Array(1) }, { relations: [relation, relation] },
    { relations: [null] }, { relations: [{ ...relation, approved: true }] },
    { relations: [{ ...relation, type: 'requires' }] }, { relations: [{ ...relation, to: relation.from }] },
    { relations: [{ ...relation, from: 'bad id' }] }]) {
    assert.equal(valid({ ...plan, ...patch }), false)
    assert.equal(valid({ ...plan, undo: { ...plan.undo, ...patch } }), false)
  }
  for (const patch of [{ id: 'A' }, { knowledgeId: 'bad/id' }, { materialId: '../file' },
    { activity: 'chat' }, { state: 'mastered' }, { title: ' ' }, { title: 'text\nline' },
    { title: 'password=abc' }, { title: 'a'.repeat(161) }, { title: null }, { answer: true }]) {
    const objective = { ...first, ...patch }
    assert.equal(valid({ ...plan, objectives: [objective] }), false)
    assert.deepEqual(update(empty(), { type: 'add', objective }), invalid)
  }
})

test('progress belongs to a task, survives reorder and title edits, and resets on retargeting', () => {
  let plan = apply(empty(), { type: 'add', objective: first })
  plan = apply(plan, { type: 'add', objective: second })
  for (const state of ['started', 'paused', 'skipped', 'pending', 'verify', 'done']) {
    plan = apply(plan, { type: 'state', id: first.id, state })
  }
  plan = apply(plan, { type: 'move', id: second.id, delta: -1 })
  assert.deepEqual(plan.objectives, [second, { ...first, state: 'done' }])
  plan = apply(plan, { type: 'state', id: second.id, state: 'verify' })
  const edited = { ...plan.objectives[1], title: '互'.repeat(160) }
  plan = apply(plan, { type: 'edit', objective: edited })
  assert.deepEqual(plan.objectives[1], edited)
  for (const patch of [{ knowledgeId: 'os.lock' }, { activity: 'lab' }]) {
    const changed = apply(plan, { type: 'edit', objective: { ...edited, ...patch } })
    assert.deepEqual(changed.objectives, [{ ...second, state: 'verify' }, { ...edited, ...patch, state: 'pending' }])
  }
  plan = apply(plan, { type: 'remove', id: first.id })
  assert.deepEqual(plan.objectives, [{ ...second, state: 'verify' }])
})

test('relations are typed knowledge links and never synthesize prerequisites or progress', () => {
  let plan = apply(empty(), { type: 'relation', relation })
  assert.deepEqual(plan.relations, [relation])
  const reverse = { ...relation, from: relation.to, to: relation.from }
  for (const duplicate of [relation, reverse]) {
    assert.deepEqual(update(plan, { type: 'relation', relation: duplicate }), invalid)
  }
  for (const type of ['composition', 'prerequisite']) {
    plan = apply(plan, { type: 'relation', relation: { ...relation, type } })
  }
  plan = apply(plan, { type: 'unlink', relation })
  assert.deepEqual(plan.relations.map(row => row.type), ['composition', 'prerequisite'])
  assert.deepEqual(plan.objectives, [])
  assert.deepEqual(update(plan, { type: 'unlink', relation }), invalid)
})

test('undo is one step, restores exact contents, consumes a revision and rejects replay', () => {
  let plan = apply(empty(), { type: 'minutes', minutes: 5 })
  plan = apply(plan, { type: 'add', objective: first })
  plan = apply(plan, { type: 'relation', relation })
  const action = { type: 'remove', id: first.id, revision: plan.revision }
  const changed = apply(plan, action)
  assert.deepEqual(changed.undo, { minutes: 5, objectives: [first], relations: [relation] })
  const restored = apply(changed, { type: 'undo' })
  assert.deepEqual(restored, { ...plan, revision: plan.revision + 2, undo: null })
  assert.deepEqual(update(restored, { type: 'undo' }), invalid)
  assert.deepEqual(update(restored, action), { ok: false, error: 'conflict' })
  assert.equal(apply(restored, { type: 'minutes', minutes: 480 }).minutes, 480)
})

test('new rows and undo snapshots do not alias the input plan, actions or each other', () => {
  const objective = { ...first }
  const plan = raw('changeCurriculum', empty(), { type: 'add', objective, revision: 0 }, NOW).plan
  objective.title = 'Changed after submission'
  assert.equal(plan.objectives[0].title, first.title)
  const changed = raw('changeCurriculum', plan, { type: 'state', id: first.id, revision: 1, state: 'done' }, NOW).plan
  plan.objectives[0].title = 'Changed input'
  changed.objectives[0].state = 'verify'
  assert.equal(changed.objectives[0].title, first.title)
  assert.equal(changed.undo.objectives[0].title, first.title)
  assert.equal(changed.undo.objectives[0].state, 'pending')
})

test('invalid inputs, no-ops and stale submissions never consume undo or advance time', () => {
  const plan = apply(empty(), { type: 'add', objective: first })
  const original = structuredClone(plan)
  const action = { type: 'state', id: first.id, state: 'started' }
  assert.deepEqual(call('changeCurriculum', plan, action, NOW), invalid)
  assert.deepEqual(call('changeCurriculum', null, null, NOW), invalid)
  for (const now of [NOW - 1, NaN, null]) assert.deepEqual(update(plan, action, now), invalid)
  for (const bad of [{ ...action, revision: '1' }, { ...action, courseId: 'other' },
    { ...action, state: 'pending' }, { ...action, state: 'unknown' }, { type: 'toString' },
    { type: 'add', objective: { ...second, state: 'done' } },
    { type: 'edit', objective: { ...first, state: 'done' } },
    { type: 'undo', id: first.id }, { type: 'minutes', minutes: 30 }, { type: 'minutes', minutes: 1 },
    { type: 'add', objective: first }, { type: 'edit', objective: first }, { type: 'edit', objective: second },
    { type: 'remove', id: second.id }, { type: 'move', id: first.id, delta: 1 },
    { type: 'move', id: first.id, delta: 2 }, { type: 'relation', relation: { ...relation, path: '/f' } }]) {
    assert.deepEqual(update(plan, bad), invalid)
  }
  assert.deepEqual(update(plan, { ...action, revision: 0 }), { ok: false, error: 'conflict' })
  assert.deepEqual(update({ ...plan, revision: Number.MAX_SAFE_INTEGER }, action), { ok: false, error: 'capacity' })
  assert.deepEqual(plan, original)
})

test('full lists reject overflow without evicting earlier work or blocking edits', () => {
  const objectives = Array.from({ length: 24 }, (_, i) => ({ ...first, id: 'o' + i }))
  const relations = Array.from({ length: 48 }, (_, i) => ({ ...relation, from: 'k' + i }))
  const plan = { ...empty(), revision: 72, objectives, relations }
  assert.equal(valid(plan), true)
  for (const action of [{ type: 'add', objective: first }, { type: 'relation', relation }]) {
    assert.deepEqual(update(plan, action), { ok: false, error: 'capacity' })
  }
  assert.equal(valid({ ...plan, objectives: [...objectives, first] }), false)
  assert.equal(valid({ ...plan, relations: [...relations, relation] }), false)
  assert.equal(apply(plan, { type: 'move', id: 'o0', delta: 1 }).objectives[1].id, 'o0')
})

test('replacing a material requires a new activity, undo restores the previous completion', () => {
  const note = { ...first, activity: 'notes', materialId: 'a' }
  const initial = apply(empty(), { type: 'add', objective: note })
  const done = apply(initial, { type: 'state', id: note.id, state: 'done' })
  const altered = apply(done, { type: 'edit', objective: { ...done.objectives[0], materialId: 'b' } })
  assert.equal(altered.objectives[0].state, 'pending')
  assert.deepEqual(apply(altered, { type: 'undo' }).objectives, done.objectives)
})
