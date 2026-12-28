import test from 'node:test'
import assert from 'node:assert/strict'
import { HISTORY_KEY, NOW, loadClient, makeAttempt, memoryStorage } from './learning-helpers.mjs'

const client = loadClient()
const key = 'dsh-teacher:memory:v1'
const fields = { goal: '理解互斥锁', interests: '系统编程' }
const first = { courseId: 'os', ...fields, revision: 1, updatedAt: NOW }

function fixture() {
  const memory = memoryStorage()
  const options = { storage: memory.storage, locks: null }
  const read = (id = 'os') => client.callJson('readMemoryProfile', id, memory.storage)
  const save = async (previous, input, id = 'os', now = NOW) =>
    structuredClone(await client.call('saveMemoryProfile', id, previous, input, now, options))
  return { memory, options, read, save }
}

test('course declarations are opt-in, editable and individually retractable without retained copies', async () => {
  const { memory, read, save } = fixture()
  const other = { [HISTORY_KEY]: 'Quiz', 'dsh-teacher:tutorial:v1': 'Tutorial' }
  for (const [name, value] of Object.entries(other)) memory.seed(name, value)
  memory.failures.failRead = name => name !== key
  assert.deepEqual(read(), { ok: true, profile: null })
  assert.equal(memory.stats.writes, 0)
  assert.deepEqual(await save(null, { ...fields, goal: ' 理解互斥锁 ' }), { ok: true, profile: first, degraded: true })
  assert.deepEqual(JSON.parse(memory.peek(key)), { schemaVersion: 1, profiles: [first] })
  assert.deepEqual(read('cs336'), { ok: true, profile: null })
  const second = (await save(null, { goal: '', interests: 'NLP' }, 'cs336')).profile
  const edit = await save(first, { goal: '理解原子性', interests: '' }, 'os', NOW + 1)
  assert.deepEqual(edit.profile, { courseId: 'os', goal: '理解原子性', interests: '', revision: 2, updatedAt: NOW + 1 })
  assert.deepEqual(read(), { ok: true, profile: edit.profile })
  assert.doesNotMatch(memory.peek(key), /系统编程|互斥锁/)
  assert.equal((await save(edit.profile, null, 'os', NOW + 2)).profile, null)
  assert.deepEqual(read('cs336'), { ok: true, profile: second })
  assert.equal((await save(second, null, 'cs336')).ok, true)
  assert.deepEqual(memory.dump(), other)
})

test('only bounded explicit declarations for a valid course can enter storage', async () => {
  const { memory, read, save } = fixture()
  for (const id of ['CON', 'nul', '../course', 'a'.repeat(65), '']) {
    assert.equal(read(id).error, 'invalid')
    assert.equal((await save(null, fields, id)).error, 'invalid')
  }
  for (const input of [
    null, {}, { goal: ' ', interests: '' }, { ...fields, rawAnswer: 'private' }, { ...fields, inferred: true },
    { ...fields, apiKey: 'private' }, { ...fields, interests: ['games'] }, { ...fields, goal: 'x'.repeat(241) },
    { ...fields, interests: '字'.repeat(241) }, { ...fields, interests: 'one\ntwo' },
    { ...fields, goal: 'API_KEY=secret' }, { ...fields, interests: 'Bearer private-token' },
    { ...fields, goal: 'sk-proj-abcdefghijklmno' }, { ...fields, interests: 'password: abc' },
  ]) assert.deepEqual(await save(null, input), { ok: false, error: 'invalid' })
  for (const now of [-1, 1.5, Infinity, NaN]) assert.equal((await save(null, fields, 'os', now)).error, 'invalid')
  assert.equal(memory.stats.writes, 0)
  assert.equal((await save(null, fields)).ok, true)
  assert.equal((await save(first, fields, 'os', NOW - 1)).error, 'invalid')
  assert.equal((await save(first, null, 'other')).error, 'invalid')
  assert.equal((await save({ ...first, revision: 0 }, null)).error, 'invalid')
  assert.equal((await save({ ...first, goal: 'other' }, null)).error, 'conflict')
  assert.deepEqual(read().profile, first)
})

test('future, malformed or ambiguous stores are neither exported through read nor repaired by save/delete', async () => {
  const { memory, read, save } = fixture()
  const base = { schemaVersion: 1, profiles: [first] }
  for (const value of [
    '{', '', 'null', { ...base, schemaVersion: 2 }, { ...base, reason: 'unknown' }, { ...base, profiles: {} },
    { ...base, profiles: [first, first] }, ...[
      { courseId: '../other' }, { raw: 'private' }, { updatedAt: -1 }, { revision: 1.1 },
      { interests: 'api_key=secret' }, { goal: ' ' },
    ].map(patch => ({ ...base, profiles: [first, { ...first, courseId: 'other', ...patch }] })),
  ]) {
    const raw = typeof value === 'string' ? value : JSON.stringify(value)
    memory.seed(key, raw)
    const error = value.schemaVersion > 1 ? 'unsupported' : 'corrupt'
    assert.deepEqual(read(), { ok: false, error })
    assert.equal((await save(null, fields, 'other')).error, error)
    assert.equal((await save(first, null)).error, error)
    assert.deepEqual(memory.dump(), { [key]: raw })
  }
  assert.equal(memory.stats.writes + memory.stats.removes, 0)
})

test('Web Locks serialize revisions and stale deletes, with no unlocked retry on rejection', async () => {
  const { memory, options, read, save } = fixture()
  let chain = Promise.resolve()
  const names = []
  options.locks = { request(name, cb) { names.push(name); return chain = chain.then(cb) } }
  const draft = { ...fields }
  const create = save(null, draft)
  draft.goal = 'unconfirmed change'
  assert.equal(memory.stats.reads, 0)
  assert.deepEqual(await create, { ok: true, profile: first })
  const writes = await Promise.all([save(first, fields), save(first, null), save(first, fields), save(null, fields)])
  assert.deepEqual(writes.map(x => x.error || 'ok'), ['ok', 'conflict', 'conflict', 'conflict'])
  assert.deepEqual(names, Array(5).fill(key))
  options.locks.request = async () => { throw new Error('denied') }
  assert.equal((await save(writes[0].profile, null)).error, 'unavailable')
  assert.deepEqual(read().profile, { ...first, revision: 2 })
})

test('without Web Locks a second read detects a competing write', async () => {
  const { memory, save } = fixture()
  const competing = JSON.stringify({ schemaVersion: 1, profiles: [first] })
  memory.failures.failRead = () => {
    if (memory.stats.reads === 2) memory.seed(key, competing)
    return false
  }
  assert.equal((await save(null, fields)).error, 'conflict')
  assert.equal(memory.stats.writes, 0)
  assert.equal(memory.peek(key), competing)
})

test('default browser storage and Web Locks protect a newly created profile from a stale tab', async () => {
  const memory = memoryStorage()
  const names = []
  const locks = { request(name, cb) { names.push(name); return cb() } }
  const browser = loadClient({ memory, globals: { navigator: { locks } } })
  const write = (prev, input, now) => browser.call('saveMemoryProfile', 'os', prev, input, now)
  assert.equal((await write(null, fields, NOW)).ok, true)
  assert.equal((await write(first, null, NOW + 1)).ok, true)
  const recreated = await write(null, fields, NOW + 2)
  assert.equal((await write(first, null, NOW + 3)).error, 'conflict')
  assert.deepEqual(names, Array(4).fill(key))
  assert.deepEqual(browser.callJson('readMemoryProfile', 'os').profile, structuredClone(recreated.profile))
})

test('course and UTF-8 limits reject overflow without eviction and leave room for withdrawal', async () => {
  const { memory, read, save } = fixture()
  const large = { goal: '字'.repeat(240), interests: '字'.repeat(240) }
  const rows = Array.from({ length: 64 }, (_, i) => ({ ...first, courseId: 'course-' + i }))
  for (const profiles of [rows, rows.slice(0, 42).map(row => ({ ...row, ...large }))]) {
    const raw = JSON.stringify({ schemaVersion: 1, profiles })
    memory.seed(key, raw)
    assert.equal(read().ok, true)
    assert.equal((await save(null, large)).error, 'capacity')
    assert.equal(memory.peek(key), raw)
    assert.equal((await save(profiles[0], null, 'course-0')).ok, true)
    assert.equal((await save(null, large)).ok, true)
  }
  memory.seed(key, '字'.repeat(22000))
  assert.equal(read().error, 'capacity')
})

test('storage and quota errors do not destroy an existing declaration or trigger retries', async () => {
  const { memory, read, save } = fixture()
  assert.equal((await save(null, fields)).ok, true)
  const before = memory.dump()
  memory.failures.read = true
  assert.equal(read().error, 'unavailable')
  assert.equal((await save(first, null)).error, 'unavailable')
  memory.failures.read = false
  memory.failures.remove = true
  assert.equal((await save(first, null)).error, 'unavailable')
  memory.failures.quota = true
  assert.equal((await save(first, fields)).error, 'quota')
  assert.equal(memory.stats.writes, 2)
  assert.deepEqual(memory.dump(), before)
})

test('Quiz origin quota retry cannot evict history to accommodate saved preferences', async () => {
  const { memory, options, save } = fixture()
  const append = id => client.callJson('appendAttempt', makeAttempt({ id }), options)
  for (let i = 0; i < 8; i++) assert.equal(append('A' + i).ok, true)
  assert.equal((await save(null, fields)).ok, true)
  const before = memory.dump()
  memory.quotaBytesLimit.value = Object.entries(before).reduce((n, [k, v]) => n + Buffer.byteLength(k + v), 0) + 30
  assert.equal(append('A9').code, 'quota')
  assert.deepEqual(memory.dump(), before)
})
