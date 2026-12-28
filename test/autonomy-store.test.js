import assert from 'node:assert/strict'
import test from 'node:test'
import { HISTORY_KEY, NOW, loadClient, makeAttempt, memoryStorage } from './learning-helpers.mjs'

const key = 'dsh-teacher:autonomy:v1'
const input = { enabled: true, style: 'direct', scene: 'math', challenge: 'standard', minutes: 45, showProgress: false }
const first = { courseId: 'os', ...input, revision: 1, updatedAt: NOW }
const encode = profiles => JSON.stringify({ schemaVersion: 1, profiles })

function fixture(initial = {}) {
  const memory = memoryStorage({ initial })
  const client = loadClient({ memory })
  const options = { storage: memory.storage, locks: null }
  const all = () => client.callJson('readAutonomyProfiles')
  const read = (course = 'os') => client.callJson('readAutonomy', course)
  const save = async (previous, fields, course = 'os', now = NOW) =>
    structuredClone(await client.call('commitAutonomy', course, previous, fields, now, options))
  return { client, memory, options, all, read, save }
}

test('preferences are optional, editable, independently disabled and removable by course', async () => {
  const old = { [HISTORY_KEY]: 'quiz', 'dsh-teacher:memory:v1': 'old declaration', 'dsh-teacher:tutorial:v1': 'old tutorial' }
  const { memory, all, read, save } = fixture(old)
  memory.failures.failRead = name => name !== key
  assert.deepEqual(all(), { ok: true, profiles: [] })
  assert.deepEqual(read(), { ok: true, profile: null })
  assert.equal(memory.stats.writes, 0)
  assert.deepEqual(await save(null, input), { ok: true, profile: first, degraded: true })
  assert.deepEqual(read('cs336'), { ok: true, profile: null })
  const other = (await save(null, { ...input, scene: 'llm', minutes: 480 }, 'cs336')).profile
  const edit = { ...input, enabled: false, style: 'socratic', scene: 'game', challenge: 'gentle', minutes: 5, showProgress: true }
  const paused = (await save(first, edit, 'os', NOW + 1)).profile
  assert.deepEqual(paused, { courseId: 'os', ...edit, updatedAt: NOW + 1, revision: 2 })
  assert.deepEqual(all().profiles, [paused, other])
  const active = (await save(paused, { ...edit, enabled: true }, 'os', NOW + 2)).profile
  assert.equal(active.enabled, true)
  assert.equal(active.scene, 'game')
  assert.equal((await save(active, null, 'os', NOW + 3)).profile, null)
  assert.equal(read().profile, null)
  assert.deepEqual(read('cs336').profile, other)
  assert.equal((await save(other, null, 'cs336')).ok, true)
  assert.deepEqual(memory.dump(), old)
})

test('accept only enumerated choices and exact fields, with no profile inference or extra data', async () => {
  const { memory, read, save } = fixture()
  for (const course of ['../os', 'nul', 'x'.repeat(65), '']) {
    assert.equal(read(course).error, 'invalid')
    assert.equal((await save(null, input, course)).error, 'invalid')
  }
  for (const patch of [
    { enabled: 1 }, { showProgress: 'true' }, { scene: ['os'] }, { scene: 'private' }, { challenge: 'expert' },
    { style: 'auto' }, { minutes: 4 }, { minutes: 481 }, { minutes: 15.5 }, { minutes: '20' }, { minutes: NaN },
    { interests: 'private' }, { score: 0 }, { revision: 1 }, { courseId: 'os' }, { toJSON: () => ({}) },
  ]) assert.equal((await save(null, { ...input, ...patch })).error, 'invalid')
  for (const draft of [null, {}, [], undefined]) assert.equal((await save(null, draft)).error, 'invalid')
  assert.equal((await save(null, input, 'os', -1)).error, 'invalid')
  assert.equal((await save(first, input, 'os', NOW - 1)).error, 'invalid')
  assert.equal((await save(first, null, 'cs336')).error, 'invalid')
  assert.equal((await save({ ...first, revision: 0 }, null)).error, 'invalid')
  assert.equal(memory.stats.writes + memory.stats.removes, 0)
  for (const scene of ['plain', 'os', 'game', 'llm', 'math']) {
    assert.equal((await save(null, { ...input, scene, challenge: 'stretch' }, scene)).ok, true)
  }
})

test('future, oversized or invalid records never authorize partial reads, repair or deletion', async () => {
  const { memory, read, all, save } = fixture()
  for (const [error, values] of [
    ['unsupported', ['{"schemaVersion":2}']],
    ['capacity', ['字'.repeat(11000), encode(Array.from({ length: 65 }, (_, i) => ({ ...first, courseId: 'c' + i })))]],
    ['corrupt', ['{', 'null', encode({}), encode([first, first]), encode([first, { ...first, courseId: 'x', extra: 1 }]),
      encode([first, { ...first, courseId: 'x', scene: 'unknown' }]), encode([{ ...first, revision: 0 }])]],
  ]) for (const raw of values) {
    memory.seed(key, raw)
    assert.deepEqual(all(), { ok: false, error })
    assert.deepEqual(read(), { ok: false, error })
    assert.equal((await save(first, null)).error, error)
    assert.equal((await save(null, input, 'new')).error, error)
    assert.equal(memory.peek(key), raw)
  }
  assert.equal(memory.stats.writes + memory.stats.removes, 0)
})

test('locked writes freeze submitted values and reject stale edits, deletes and replacement profiles', async () => {
  const { memory, options, read, save } = fixture()
  let queue = Promise.resolve()
  const names = []
  options.locks = { request(name, callback) { names.push(name); return queue = queue.then(callback) } }
  const draft = { ...input }
  const create = save(null, draft)
  draft.enabled = false
  assert.equal(memory.stats.reads, 0)
  assert.deepEqual(await create, { ok: true, profile: first })
  const pending = [save(first, input), save(first, null), save(first, { ...input, scene: 'os' })]
  const results = await Promise.all(pending)
  assert.deepEqual(results.map(result => result.error || 'ok'), ['ok', 'conflict', 'conflict'])
  assert.deepEqual(names, Array(4).fill(key))
  assert.equal((await save(results[0].profile, null)).ok, true)
  assert.equal((await save(null, input, 'os', NOW + 1)).ok, true)
  assert.equal((await save(first, null, 'os', NOW + 2)).error, 'conflict')
  const before = read().profile
  options.locks.request = async () => { throw new Error('denied') }
  assert.equal((await save(before, null)).error, 'unavailable')
  assert.deepEqual(read().profile, before)
})

test('without locks, recheck the whole store before overwriting concurrent updates', async () => {
  const { memory, save } = fixture()
  memory.failures.failRead = () => {
    if (memory.stats.reads === 2) memory.seed(key, encode([first]))
    return false
  }
  assert.equal((await save(null, input, 'other')).error, 'conflict')
  assert.equal(memory.stats.writes, 0)
  assert.equal(memory.peek(key), encode([first]))
})

test('capacity, quota and storage failures do not evict unrelated settings or leave backups', async () => {
  const rows = Array.from({ length: 64 }, (_, i) => ({ ...first, courseId: 'c' + i }))
  const { memory, read, save } = fixture({ [key]: encode(rows) })
  assert.equal((await save(null, input)).error, 'capacity')
  assert.equal(memory.peek(key), encode(rows))
  assert.equal((await save(rows[0], null, 'c0')).ok, true)
  assert.equal((await save(null, input)).ok, true)
  memory.seed(key, encode([first]))
  memory.failures.quota = true
  assert.equal((await save(first, input)).error, 'quota')
  memory.failures.read = true
  assert.equal(read().error, 'unavailable')
  assert.equal((await save(first, null)).error, 'unavailable')
  memory.failures.read = false
  memory.failures.remove = true
  assert.equal((await save(first, null)).error, 'unavailable')
  assert.deepEqual(memory.dump(), { [key]: encode([first]) })
})

test('Quiz must not prune retained answers to compete with local preference storage', async () => {
  const { client, memory, options, save } = fixture()
  const append = id => client.callJson('appendAttempt', makeAttempt({ id }), options)
  for (let i = 0; i < 8; i++) assert.equal(append('A' + i).ok, true)
  assert.equal((await save(null, input)).ok, true)
  const before = memory.dump()
  memory.quotaBytesLimit.value = Object.entries(before).reduce((sum, [k, v]) => sum + Buffer.byteLength(k + v), 0) + 30
  assert.equal(append('A9').code, 'quota')
  assert.deepEqual(memory.dump(), before)
})

test('default browser locks protect writes and full profile validation rejects extra request fields', async () => {
  const memory = memoryStorage()
  const names = []
  const locks = { request(name, run) { names.push(name); return run() } }
  const client = loadClient({ memory, globals: { navigator: { locks } } })
  assert.equal(client.call('validAutonomyProfile', first), true)
  assert.equal(client.call('validAutonomyProfile', input), false)
  assert.equal(client.call('validAutonomyProfile', { ...first, freeText: 'private' }), false)
  assert.equal((await client.call('commitAutonomy', 'os', null, input, NOW)).ok, true)
  assert.deepEqual(client.callJson('readAutonomy', 'os'), { ok: true, profile: first })
  assert.equal((await client.call('commitAutonomy', 'os', first, null, NOW)).ok, true)
  assert.deepEqual(names, [key, key])
  assert.deepEqual(memory.dump(), {})
})
