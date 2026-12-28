import test from 'node:test'
import assert from 'node:assert/strict'
import { HISTORY_KEY, NOW, loadClient, makeAttempt, memoryStorage, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const key = 'dsh-teacher:policy:v1'
const encode = logs => JSON.stringify({ schemaVersion: 1, logs })
const clear = { type: 'clear' }
const result = (id, value) => ({ type: 'result', id, result: value })

function choose(courseId = 'os') {
  const suggested = {
    action: 'ask', knowledgeId: 'os.mutex', objectiveId: 'a', reason: 'uncertain',
    evidenceType: 'diagnostic', minutes: 2, available: true, exclusions: [], refs: ['quiz:1'],
    target: { text: 'Private material' }, objective: { title: 'Private goal' },
  }
  const choice = { ...suggested, action: 'quiz', knowledgeId: 'os.lock', objectiveId: 'b',
    reason: 'practice', evidenceType: 'independent', minutes: 5, refs: [] }
  const blocked = { ...suggested, objectiveId: 'c', action: 'experiment', available: false,
    reason: 'experiment', evidenceType: 'activity', minutes: 15, exclusions: ['permission', 'budget'] }
  return { type: 'choose', choice, decision: {
    policyVersion: 1, mode: 'diagnosis', courseId, goalId: null,
    candidates: [suggested, choice, blocked], selected: suggested,
  } }
}

function fixture() {
  const memory = memoryStorage({ initial: { [HISTORY_KEY]: 'quiz' } })
  const client = loadClient({ memory })
  const options = { storage: memory.storage, locks: null }
  const read = (courseId = 'os') => client.callJson('readPolicyLog', courseId, memory.storage)
  const save = async (previous, action, now = NOW, courseId = 'os') =>
    structuredClone(await client.call('writePolicyLog', courseId, previous, action, now, options))
  return { client, memory, options, read, save }
}

test('the policy output can be recorded directly with its real evidence reference', async () => {
  const { client, read, save } = fixture()
  const plan = { ...client.callJson('emptyCurriculum', 'os'), revision: 1, objectives: [
    { id: 'a', knowledgeId: 'os.mutex', activity: 'tutorial', state: 'pending', materialId: null, title: 'Private' },
  ] }
  const question = sampleQuestion({ knowledgeIds: ['os.mutex'] })
  const event = makeAttempt({ id: 'answer-1', knowledgeIds: ['os.mutex'], submittedAt: NOW })
  const history = client.call('parseHistory', client.call('serializeHistory', [event]))
  const decision = client.call('decideTeaching', {
    course: { id: 'os', deckIds: ['deck-a'] }, decks: [sampleDeck({ questions: [question] })],
    plan, history, now: NOW, progress: null,
  })
  const log = await save(read(), { type: 'choose', decision, choice: decision.selected })
  assert.equal(log.ok, true)
  assert.deepEqual(log.entries[0].candidates[0].refs, ['answer-1'])
  assert.deepEqual(read(), log)
})

test('only an explicit choice stores the visible candidates, evidence IDs and override, without private text', async () => {
  const { memory, read, save } = fixture()
  const initial = read()
  assert.equal(initial.revision, 0)
  assert.deepEqual(initial.entries, [])
  assert.equal(memory.stats.writes, 0)
  const action = choose()
  const saved = await save(initial, action)
  assert.equal(saved.revision, 1)
  const [entry] = saved.entries
  assert.equal(entry.at, NOW)
  assert.equal(entry.policyVersion, 1)
  assert.equal(entry.mode, 'diagnosis')
  assert.equal(entry.goalId, null)
  assert.equal(entry.selected, 0)
  assert.equal(entry.choice, 1)
  assert.equal(entry.result, null)
  assert.equal(entry.resultAt, null)
  assert.deepEqual(entry.candidates, action.decision.candidates.map(({ target, objective, ...row }) => row))
  assert.doesNotMatch(memory.peek(key), /Private|title|target|score/)
  assert.deepEqual(read(), saved)
  assert.equal(memory.peek(HISTORY_KEY), 'quiz')
})

test('only explicit feedback changes the result, which can be retracted without deleting the choice', async () => {
  const { read, save } = fixture()
  const first = await save(read(), choose())
  const [entry] = first.entries
  const feedback = await save(first, result(entry.id, 'completed'), NOW + 1)
  assert.deepEqual(feedback.entries, [{ ...entry, result: 'completed', resultAt: NOW + 1 }])
  assert.equal((await save(feedback, result(entry.id, 'skipped'), NOW + 2)).error, 'invalid')
  const retracted = await save(feedback, result(entry.id, null), NOW + 2)
  assert.equal(retracted.revision, 3)
  assert.deepEqual(retracted.entries, [entry])
  assert.deepEqual(read(), retracted)
  assert.equal((await save(retracted, result(entry.id, null), NOW + 3)).error, 'invalid')
  assert.equal((await save(retracted, result(entry.id, 'blocked'), NOW - 1)).error, 'invalid')
})

test('cross-course writes, unavailable choices, unverifiable references and extra fields are rejected', async () => {
  const { memory, read, save } = fixture()
  const action = choose()
  const { candidates } = action.decision
  const changes = [
    choose('other'), { ...action, choice: candidates[2] }, { ...action, choice: { ...action.choice } },
    { ...action, decision: { ...action.decision, selected: candidates[2] } },
    { ...action, decision: { ...action.decision, selected: null } },
    { ...action, decision: { ...action.decision, selected: candidates[1] } },
    { ...action, decision: { ...action.decision, policyVersion: 2 } },
    { ...action, decision: { ...action.decision, goalId: 'a' } },
    { ...action, decision: { ...action.decision, goalId: 'missing' } },
    { ...action, decision: { ...action.decision, candidates: [...candidates, candidates[0]] } },
    { ...action, private: 'text' }, result('unknown', 'completed'), clear,
  ]
  for (const update of changes) assert.equal((await save(read(), update)).error, 'invalid')
  for (const fields of [
    { refs: ['raw answer'] }, { refs: ['a', 'b', 'c', 'd', 'e'] }, { refs: ['a', 'a'] },
    { reason: 'raw' }, { action: 'fake' }, { objectiveId: '../other' }, { minutes: -1 },
    { knowledgeId: '' }, { available: true }, { exclusions: ['private'] }, { score: 1 },
    { minutes: 2 }, { evidenceType: 'independent' },
  ]) {
    const invalid = choose()
    Object.assign(invalid.decision.candidates[2], fields)
    assert.equal((await save(read(), invalid)).error, 'invalid')
  }
  assert.equal(read('../os').error, 'invalid')
  assert.equal((await save(read(), choose(), NaN)).error, 'invalid')
  assert.equal(memory.stats.writes + memory.stats.removes, 0)
})

test('clearing one course removes its data, preserving the other course and Quiz history', async () => {
  const { memory, read, save } = fixture()
  const first = await save(read(), choose())
  const other = await save(read('ml'), choose('ml'), NOW, 'ml')
  assert.equal((await save(first, clear, NOW, 'ml')).ok, false)
  assert.equal((await save(first, clear)).revision, 0)
  assert.deepEqual(read('ml'), other)
  assert.equal(memory.peek(key).includes('"os"'), false)
  assert.equal((await save(other, clear, NOW, 'ml')).ok, true)
  assert.deepEqual(memory.dump(), { [HISTORY_KEY]: 'quiz' })
})

test('future versions and malformed rows in any course block edits and deletion without repair', async () => {
  const { memory, read, save } = fixture()
  const first = await save(read(), choose())
  const [row] = JSON.parse(memory.peek(key)).logs
  const [entry] = row.entries
  const other = { ...row, courseId: 'ml' }
  for (const [error, raws] of [
    ['unsupported', ['{"schemaVersion":2}', encode([row, { ...other, entries: [{ ...entry, policyVersion: 2 }] }])]],
    ['corrupt', ['{', 'null', encode([row, row]), encode([row, null]), encode([row, { ...other, text: 'raw' }]),
      encode([{ ...row, entries: [{ ...entry, answer: 'raw' }] }]),
      encode([{ ...row, entries: [{ ...entry, choice: 2 }] }]),
      encode([{ ...row, entries: [{ ...entry, selected: null }] }]),
      encode([{ ...row, entries: [{ ...entry, result: 'completed' }] }])]],
    ['capacity', ['字'.repeat(90000), encode(Array.from({ length: 33 }, (_, i) => ({ ...row, courseId: 'c' + i })))]],
  ]) {
    for (const raw of raws) {
      memory.seed(key, raw)
      assert.equal(read().error, error)
      assert.equal((await save(first, choose())).error, error)
      assert.equal((await save(first, clear)).error, error)
      assert.equal(memory.peek(key), raw)
    }
  }
})

test('a shared lock serializes courses, rejects stale snapshots and captures nested inputs before waiting', async () => {
  const { memory, options, read, save } = fixture()
  let chain = Promise.resolve()
  const names = []
  options.locks = { request(name, write) { names.push(name); return chain = chain.then(write) } }
  const initial = read()
  const action = choose()
  const pending = save(initial, action)
  const stale = save(initial, choose())
  const other = save(read('ml'), choose('ml'), NOW, 'ml')
  action.choice.refs.push('not-approved')
  const first = await pending
  assert.deepEqual(first.entries[0].candidates[1].refs, [])
  assert.equal((await stale).error, 'conflict')
  assert.deepEqual(read('ml'), await other)
  const next = save(first, choose(), NOW + 1)
  first.entries[0].candidates[0].refs.push('mutated')
  assert.deepEqual((await next).entries[0].candidates[0].refs, ['quiz:1'])
  assert.deepEqual(names, Array(4).fill(key))
  options.locks.request = async () => { throw new Error('denied') }
  assert.equal((await save(read(), clear)).error, 'unavailable')
  assert.equal(memory.stats.writes, 3)
})

test('a recreated course with the same revision rejects the old snapshot', async () => {
  const { read, save } = fixture()
  const first = await save(read(), choose())
  await save(first, clear)
  const next = await save(read(), choose(), NOW + 1)
  assert.equal((await save(first, clear)).error, 'conflict')
  assert.deepEqual(read(), next)
})

test('a caller-defined serializer cannot inject private data into a saved snapshot', async () => {
  const { memory, read, save } = fixture()
  const action = choose()
  const injected = { toJSON: () => ({ answer: 'Private' }) }
  Object.setPrototypeOf(action.choice.refs, Object.assign(Object.create(Array.prototype), injected))
  const first = await save(read(), action)
  Object.setPrototypeOf(first.entries[0], injected)
  const next = await save(first, result(first.entries[0].id, 'blocked'))
  assert.equal(next.ok, true)
  assert.deepEqual(read(), next)
  assert.doesNotMatch(memory.peek(key), /Private|answer/)
})

test('the unlocked fallback detects a competing write to another course before committing', async () => {
  const { memory, read, save } = fixture()
  const initial = read()
  const concurrent = encode([])
  memory.failures.failRead = () => {
    if (memory.stats.reads === 3) memory.seed(key, concurrent)
    return false
  }
  assert.equal((await save(initial, choose())).error, 'conflict')
  assert.equal(memory.stats.writes, 0)
  assert.equal(memory.peek(key), concurrent)
})

test('entry and course limits reject overflow without silently evicting existing choices', async () => {
  const { memory, read, save } = fixture()
  let log = read()
  for (let i = 0; i < 32; i++) log = await save(log, choose(), NOW + i)
  assert.equal(log.entries.length, 32)
  assert.equal((await save(log, choose(), NOW + 32)).error, 'capacity')
  assert.deepEqual(read(), log)
  const feedback = await save(log, result(log.entries[0].id, 'skipped'), NOW + 32)
  assert.equal(feedback.entries[0].result, 'skipped')
  await save(feedback, clear)
  for (let i = 0; i < 32; i++) {
    const id = 'c' + i
    assert.equal((await save(read(id), choose(id), NOW, id)).ok, true)
  }
  const before = memory.peek(key)
  assert.equal((await save(read(), choose())).error, 'capacity')
  assert.equal(memory.peek(key), before)
})

test('the total byte budget prevents a large valid plan from displacing another course', async () => {
  const { memory, read, save } = fixture()
  const large = choose()
  const { candidates } = large.decision
  for (let i = 0; i < 24; i++) {
    candidates[i] = { ...candidates[0], objectiveId: 'a' + i, refs: ['a', 'b', 'c', 'd'].map(s => s.repeat(128)) }
  }
  large.choice = candidates[1]
  large.decision.selected = candidates[0]
  let log = read()
  for (let i = 0; i < 15; i++) log = await save(log, large, NOW + i)
  assert.equal(log.entries.length, 15)
  const before = memory.peek(key)
  assert.ok(Buffer.byteLength(before) < 256 * 1024)
  large.decision.courseId = 'ml'
  assert.equal((await save(read('ml'), large, NOW, 'ml')).error, 'capacity')
  assert.equal(memory.peek(key), before)
})

test('quota, failed reads and failed deletion leave the original store intact', async () => {
  const { memory, read, save } = fixture()
  const first = await save(read(), choose())
  const before = memory.dump()
  memory.failures.quota = true
  assert.equal((await save(first, choose())).error, 'quota')
  memory.failures.read = true
  assert.equal(read().error, 'unavailable')
  assert.equal((await save(first, clear)).error, 'unavailable')
  memory.failures.read = false
  memory.failures.remove = true
  assert.equal((await save(first, clear)).error, 'unavailable')
  assert.deepEqual(memory.dump(), before)
})
