import test from 'node:test'
import assert from 'node:assert/strict'
import { HISTORY_KEY, NOW, loadClient, makeAttempt, memoryStorage } from './learning-helpers.mjs'

const client = loadClient()
const key = 'dsh-teacher:curriculum:v1'
const empty = (courseId = 'os') => client.callJson('emptyCurriculum', courseId)
const budget = (revision, minutes = 45) => ({ type: 'minutes', revision, minutes })
const encode = plans => JSON.stringify({ schemaVersion: 1, plans })
const add = () => ({
  type: 'add', revision: 0,
  objective: { id: 'a', title: 'Mutex', knowledgeId: 'os.mutex', materialId: null, activity: 'tutorial', state: 'pending' },
})

function fixture() {
  const memory = memoryStorage()
  const options = { storage: memory.storage, locks: null }
  const read = (courseId = 'os') => client.callJson('readCurriculum', courseId, memory.storage)
  const save = async (previous, action, now = NOW) =>
    structuredClone(await client.call('commitCurriculum', previous, action, now, options))
  return { memory, options, read, save }
}

test('a course plan and its undo snapshot survive reload and clear together without touching other data', async () => {
  const { memory, read, save } = fixture()
  const other = { [HISTORY_KEY]: 'quiz', 'dsh-teacher:tutorial:v1': 'tutorial', 'dsh-teacher:memory:v1': 'profile' }
  for (const [name, value] of Object.entries(other)) memory.seed(name, value)
  memory.failures.failRead = name => name !== key
  assert.deepEqual(read(), { ok: true, plan: empty() })
  assert.equal(memory.stats.writes, 0)
  const first = await save(empty(), add())
  assert.equal(first.degraded, true)
  assert.equal(memory.peek(key), encode([first.plan]))
  const second = (await save(empty('cs336'), budget(0))).plan
  assert.deepEqual(read('cs336'), { ok: true, plan: second })
  const edited = (await save(first.plan, budget(1))).plan
  const reloaded = loadClient({ memory }).callJson('readCurriculum', 'os')
  assert.deepEqual(reloaded, { ok: true, plan: edited })
  const undo = (await save(reloaded.plan, { type: 'undo', revision: 2 })).plan
  assert.deepEqual(undo, { ...first.plan, revision: 3, undo: null })
  const again = (await save(undo, budget(3))).plan
  assert.deepEqual(await save(again, null), { ok: true, plan: empty(), degraded: true })
  assert.equal(memory.peek(key), encode([second]))
  assert.equal((await save(second, null)).ok, true)
  assert.deepEqual(memory.dump(), other)
  assert.equal(memory.stats.writes, 6)
  assert.equal(memory.stats.removes, 1)
})

test('invalid inputs and stale action revisions cannot create, change or delete a plan', async () => {
  const { memory, read, save } = fixture()
  for (const id of ['../os', 'nul', '', 'a'.repeat(65)]) assert.equal(read(id).error, 'invalid')
  for (const [prev, action, now] of [
    [null, budget(0)], [empty(), null], [empty(), undefined], [empty(), { type: 'minutes', minutes: 45 }],
    [empty(), { ...budget(0), courseId: 'other' }], [empty(), budget(0), -1], [empty(), budget(0), Infinity],
    [{ ...empty(), courseId: '../os' }, budget(0)], [{ ...empty(), revision: -1 }, null],
  ]) assert.deepEqual(await save(prev, action, now), { ok: false, error: 'invalid' })
  assert.equal((await save(empty(), budget(1))).error, 'conflict')
  assert.equal(memory.stats.writes + memory.stats.removes, 0)
  const { plan } = await save(empty(), budget(0))
  assert.equal((await save(plan, null, NaN)).error, 'invalid')
  assert.equal((await save({ ...plan, minutes: 60 }, null)).error, 'conflict')
  assert.deepEqual(read(), { ok: true, plan })
})

test('future and malformed stores including another course block reads, writes and deletion', async () => {
  const { memory, read, save } = fixture()
  const { plan } = await save(empty(), budget(0))
  const other = { ...plan, courseId: 'other' }
  for (const [error, entries] of [
    ['unsupported', ['{"schemaVersion":2}', encode([plan, { ...other, schemaVersion: 2 }])]],
    ['corrupt', ['{', '', 'null', '{"schemaVersion":1,"plans":{},"other":1}', encode([null]), encode([empty()]),
      encode([plan, plan]), encode([plan, { ...other, privateAnswer: 'raw' }]), encode([plan, { ...other, undo: {} }])]],
    ['capacity', ['字'.repeat(90000), encode(Array.from({ length: 33 }, (_, i) => ({ ...plan, courseId: 'c' + i })))]],
  ]) {
    for (const raw of entries) {
      memory.seed(key, raw)
      assert.deepEqual(read(), { ok: false, error })
      assert.equal((await save(plan, budget(1, 60))).error, error)
      assert.equal((await save(plan, null)).error, error)
      assert.equal(memory.peek(key), raw)
    }
  }
  assert.equal(memory.stats.writes + memory.stats.removes, 1)
})

test('a caller-supplied serializer cannot redirect a deletion to a different course', async () => {
  const { read, save } = fixture()
  const { plan } = await save(empty(), budget(0))
  const second = (await save(empty('cs336'), budget(0))).plan
  const previous = Object.assign(Object.create({ toJSON: () => second }), plan)
  assert.equal((await save(previous, null)).ok, true)
  assert.deepEqual(read().plan, empty())
  assert.deepEqual(read('cs336').plan, second)
})

test('Web Locks serialize full snapshots, including stale edits, withdrawals and pending nested inputs', async () => {
  const { memory, options, read, save } = fixture()
  let chain = Promise.resolve()
  const names = []
  options.locks = { request(name, cb) { names.push(name); return chain = chain.then(cb) } }
  const action = add()
  const pending = save(empty(), action)
  action.objective.title = 'not approved'
  assert.equal(memory.stats.reads, 0)
  const first = await pending
  assert.equal(first.degraded, undefined)
  assert.equal(first.plan.objectives[0].title, 'Mutex')
  const next = save(first.plan, budget(1))
  const stale = save(first.plan, null)
  const another = save(empty('cs336'), budget(0))
  first.plan.objectives[0].title = 'changed locally'
  assert.equal((await next).plan.objectives[0].title, 'Mutex')
  assert.equal((await stale).error, 'conflict')
  assert.equal((await another).ok, true)
  assert.deepEqual(read().plan, (await next).plan)
  assert.deepEqual(names, Array(4).fill(key))
  options.locks.request = async () => { throw new Error('denied') }
  assert.equal((await save(read().plan, null)).error, 'unavailable')
  assert.equal(memory.stats.writes + memory.stats.removes, 3)
})

test('browser defaults protect a recreated course against a stale tab with the same revision', async () => {
  const memory = memoryStorage()
  const names = []
  const locks = { request(name, cb) { names.push(name); return cb() } }
  const browser = loadClient({ memory, globals: { navigator: { locks } } })
  const commit = (plan, action, now) => browser.call('commitCurriculum', plan, action, now)
  const first = (await commit(empty(), budget(0), NOW)).plan
  assert.equal((await commit(first, null, NOW + 1)).ok, true)
  const next = await commit(empty(), budget(0), NOW + 2)
  assert.equal((await commit(first, null, NOW + 3)).error, 'conflict')
  assert.deepEqual(browser.callJson('readCurriculum', 'os').plan, structuredClone(next.plan))
  assert.deepEqual(names, Array(4).fill(key))
})

test('without Web Locks a second read catches a competing write to a different course', async () => {
  const { memory, save } = fixture()
  const concurrent = encode([client.callJson('changeCurriculum', empty('other'), budget(0), NOW).plan])
  memory.failures.failRead = () => {
    if (memory.stats.reads === 2) memory.seed(key, concurrent)
    return false
  }
  assert.equal((await save(empty(), add())).error, 'conflict')
  assert.equal(memory.stats.writes, 0)
  assert.equal(memory.peek(key), concurrent)
})

test('32 courses and 256 KiB UTF-8 are independent limits, with no eviction on overflow', async () => {
  const { memory, read, save } = fixture()
  const { plan } = await save(empty(), add())
  const rows = Array.from({ length: 32 }, (_, i) => ({ ...plan, courseId: 'course-' + i }))
  memory.seed(key, encode(rows))
  assert.equal(read().ok, true)
  assert.equal((await save(empty(), budget(0))).error, 'capacity')
  assert.equal(memory.peek(key), encode(rows))
  assert.equal((await save(rows[0], null)).ok, true)
  assert.equal((await save(empty(), budget(0))).ok, true)

  const objectives = Array.from({ length: 16 }, (_, i) =>
    ({ ...add().objective, id: 'a' + i, knowledgeId: 'os.a' + i, title: '字'.repeat(160) }))
  const large = { ...plan, revision: 18, objectives, undo: null }
  const update = budget(large.revision)
  const edited = client.callJson('changeCurriculum', large, update, NOW).plan
  const plans = [large]
  const limit = 256 * 1024
  while (Buffer.byteLength(encode([...plans, large])) <= limit) {
    plans.push({ ...large, courseId: 'course-' + plans.length })
  }
  // Editing adds an undo snapshot whose UTF-8 bytes push the store over the limit.
  const oversized = encode([edited, ...plans.slice(1)])
  assert.ok(plans.length < 32)
  assert.ok(oversized.length < limit && Buffer.byteLength(oversized) > limit)
  memory.seed(key, encode(plans))
  assert.deepEqual(read().plan, large)
  assert.equal((await save(large, update)).error, 'capacity')
  assert.equal(memory.peek(key), encode(plans))
  assert.equal((await save(plans[1], null)).ok, true)
  assert.deepEqual((await save(large, update)).plan, edited)
})

test('quota and storage failures leave the original value in place without retries', async () => {
  const { memory, read, save } = fixture()
  const { plan } = await save(empty(), add())
  const before = memory.dump()
  memory.failures.read = true
  assert.equal(read().error, 'unavailable')
  assert.equal((await save(plan, null)).error, 'unavailable')
  memory.failures.read = false
  memory.failures.remove = true
  assert.equal((await save(plan, null)).error, 'unavailable')
  memory.failures.quota = true
  assert.equal((await save(plan, budget(1))).error, 'quota')
  assert.equal(memory.stats.writes, 2)
  assert.deepEqual(memory.dump(), before)
})

test('Quiz quota recovery never evicts attempts to accommodate curriculum data', async () => {
  const { memory, options, save } = fixture()
  const append = id => client.callJson('appendAttempt', makeAttempt({ id }), options)
  for (let i = 0; i < 8; i++) assert.equal(append('A' + i).ok, true)
  assert.equal((await save(empty(), add())).ok, true)
  const before = memory.dump()
  memory.quotaBytesLimit.value = Object.entries(before).reduce((n, [k, v]) => n + Buffer.byteLength(k + v), 0) + 30
  assert.equal(append('A9').code, 'quota')
  assert.deepEqual(memory.dump(), before)
})
