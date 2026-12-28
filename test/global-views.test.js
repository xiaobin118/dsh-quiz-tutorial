import assert from 'node:assert/strict'
import test from 'node:test'
import { HISTORY_KEY, loadClient, memoryStorage } from './learning-helpers.mjs'

const key = 'dsh-teacher:global-views:v1'
const first = { name: '系统方向', courseIds: ['os', 'cs-101'] }
const second = { name: 'AI', courseIds: ['cs-101', 'ml_1'] }
const empty = { ok: true, views: [] }
const encode = views => JSON.stringify({ schemaVersion: 1, views })
const save = view => ({ type: 'save', ...view })
const remove = { type: 'delete', name: first.name }

function fixture(initial = {}, locks = null) {
  const memory = memoryStorage({ initial })
  const client = loadClient({ memory, globals: { navigator: { locks } } })
  const read = () => client.callJson('readGlobalViews')
  const commit = async (...args) => structuredClone(await client.call('commitGlobalViews', ...args))
  return { memory, read, commit }
}

test('views retain only a label and distinct course IDs, and deleting one preserves courses and history', async () => {
  const other = { [HISTORY_KEY]: 'attempts', 'dsh-teacher:memory:v1': 'private', 'courses': 'os,cs-101,ml_1' }
  const { memory, read, commit } = fixture(other)
  memory.failures.failRead = name => name !== key
  assert.deepEqual(read(), empty)
  assert.equal(memory.stats.writes, 0)
  const one = await commit(empty, save({ name: '  系统方向 ', courseIds: ['os', 'cs-101', 'os'] }))
  assert.deepEqual(one, { ok: true, views: [first] })
  assert.equal((await commit(one, save({ ...second, name: ' 系统方向' }))).error, 'duplicate')
  const both = await commit(one, save(second))
  assert.deepEqual(both, { ok: true, views: [first, second] })
  assert.deepEqual(memory.dump(), { ...other, [key]: encode([first, second]) })
  assert.deepEqual(await commit(read(), remove), { ok: true, views: [second] })
  assert.deepEqual(await commit(read(), { type: 'delete', name: second.name }), empty)
  assert.deepEqual(memory.dump(), other)
})

test('reject malformed actions, private fields, invalid IDs and failed snapshots without writing', async () => {
  const { memory, commit } = fixture()
  for (const name of [null, ' ', 'a\nb', 'x'.repeat(49), '密码=example']) {
    assert.equal((await commit(empty, save({ ...first, name }))).error, 'invalid')
  }
  for (const courseIds of [null, [], 'os', ['os', 0], ['../os'], ['nul'], ['x'.repeat(65)], Array(1)]) {
    assert.equal((await commit(empty, save({ ...first, courseIds }))).error, 'invalid')
  }
  for (const action of [null, remove, { type: 'clear' }, { ...remove, courseIds: ['os'] },
    { ...save(first), resume: 'private' }, { ...save(first), evidence: ['attempts'] }]) {
    assert.equal((await commit(empty, action)).error, 'invalid')
  }
  for (const snapshot of [null, { ok: false, views: [] }, { ok: true, views: [null] }]) {
    assert.equal((await commit(snapshot, save(first))).error, 'invalid')
  }
  assert.equal(memory.stats.writes + memory.stats.removes, 0)
})

test('future, malformed and oversized data survives reads, saves and deletions unchanged', async () => {
  const { memory, read, commit } = fixture()
  for (const raw of ['{', 'null', '{"schemaVersion":2,"views":[]}', encode([first, first]),
    encode([{ ...first, evidence: {} }]), encode([{ ...first, courseIds: ['os', 'os'] }]),
    encode([{ ...first, courseIds: ['aux'] }]), 'x'.repeat(300000)]) {
    memory.seed(key, raw)
    assert.equal(read().ok, false)
    assert.equal((await commit(empty, save(second))).ok, false)
    assert.equal((await commit({ ok: true, views: [first] }, remove)).ok, false)
    assert.equal(memory.peek(key), raw)
  }
  assert.equal(memory.stats.writes + memory.stats.removes, 0)
})

test('Web Locks serialize writes against frozen snapshots and never retry a denied lock unlocked', async () => {
  let queue = Promise.resolve()
  const names = []
  const locks = { request(name, callback) { names.push(name); return queue = queue.then(callback) } }
  const { memory, read, commit } = fixture({ [key]: encode([first]) }, locks)
  const before = read()
  const draft = structuredClone(save(second))
  const pending = [commit(before, draft), commit(before, remove)]
  draft.courseIds.pop()
  before.views[0].courseIds.reverse()
  assert.equal(memory.stats.reads, 1)
  const [saved, stale] = await Promise.all(pending)
  assert.deepEqual(saved.views, [first, second])
  assert.equal(stale.error, 'conflict')
  assert.deepEqual(names, [key, key])
  locks.request = async () => { throw new Error('denied') }
  assert.equal((await commit(saved, remove)).error, 'unavailable')
  assert.deepEqual(read(), saved)
})

test('without locks an intervening write prevents removal of the last view', async () => {
  const { memory, read, commit } = fixture({ [key]: encode([first]) })
  const snapshot = read()
  memory.failures.failRead = () => {
    if (memory.stats.reads === 3) memory.seed(key, encode([first, second]))
    return false
  }
  assert.equal((await commit(snapshot, remove, { storage: memory.storage, locks: null })).error, 'conflict')
  assert.equal(memory.stats.removes, 0)
  assert.deepEqual(read().views, [first, second])
})

test('capacity and storage failures do not evict any view or unrelated data', async () => {
  const rows = Array.from({ length: 32 }, (_, i) => ({ ...first, name: String(i) }))
  const { memory, read, commit } = fixture({ [key]: encode(rows), [HISTORY_KEY]: 'attempts' })
  assert.equal((await commit(read(), save(first))).error, 'capacity')
  assert.equal(memory.peek(key), encode(rows))
  memory.seed(key, encode([first]))
  const before = read()
  memory.failures.quota = true
  assert.equal((await commit(before, save(second))).error, 'capacity')
  memory.failures.read = true
  assert.equal(read().error, 'unavailable')
  assert.equal((await commit(before, remove)).error, 'unavailable')
  memory.failures.read = false
  memory.failures.remove = true
  assert.equal((await commit(before, remove)).error, 'unavailable')
  assert.deepEqual(memory.dump(), { [key]: encode([first]), [HISTORY_KEY]: 'attempts' })
})
