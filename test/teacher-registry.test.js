import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { apply, __internal } from '../index.js'
import { registry, validateRegistry } from '../modules/registry.js'
import { storagePath } from '../shared/host/storage.js'
import { sampleDeck, loadClient } from './learning-helpers.mjs'
import { tempDirs } from './helpers.mjs'

test('registry validates before reserving names and isolates conflicts', () => {
  const [quiz, notes] = registry
  const bad = [{ ...notes, routePrefix: '/dsh-teacher' },
    { ...notes, routePrefix: '/dsh-teacher/courses/x' },
   { ...notes, routePrefix: '/dsh-teacher/courses' },
    { ...notes, storage: { namespace: 'notes', dir: 'dsh-teacher/courses' } }, null, { tools: [] }, { ...notes, tools: [null] }, { ...notes, skills: ['a', 'a'] },
    { ...notes, files: ['../escape.js'] }, { ...notes, storage: { namespace: 'bad', dir: '../escape' } },
    ...['panel', 'id', 'routePrefix', 'tools', 'skills', 'files', 'storage'].map(field =>
      ({ ...notes, [field]: quiz[field], ...(field === 'id' ? { labelKey: quiz.labelKey } : {}) }))]
  const errors = []
  const result = validateRegistry([quiz, ...bad, ...registry.slice(1)], msg => errors.push(msg))
  assert.deepEqual(result.map(x => x.id), ['quiz', 'notes', 'lab', 'tutorial', 'memory', 'curriculum', 'policy', 'graph'])
  assert.equal(errors.length, bad.length)
  assert.ok(errors.some(e => e.includes('notes conflicts with quiz on route:')))
  assert.ok(result.every(x => Object.isFrozen(x) && Object.isFrozen(x.tools)))
  const client = loadClient()
  const modules = client.runJson('TEACHER_MODULES')
  assert.deepEqual(modules, result.map(({ id, labelKey, requiresCourse }) => ({ id, labelKey, requiresCourse })))
  for (const item of result) {
    for (const locale of ['zh', 'en']) assert.ok(client.run(locale)[item.labelKey])
  }
})

test('storage rejects unsafe names and an intervening symlink without creating directories', t => {
  const dirs = tempDirs()
  t.after(dirs.cleanup)
  const root = join(dirs.userDir, 'base')
  mkdirSync(root, { recursive: true })
  for (const name of ['', '../sibling', 'x/../../y', '/absolute', 'd:/outside', 'a\\b']) {
    assert.throws(() => storagePath(root, name))
  }
  assert.equal(storagePath(root, 'quiz/decks'), join(root, 'quiz', 'decks'))
  symlinkSync(dirs.userDir, join(root, 'quiz'), process.platform === 'win32' ? 'junction' : 'dir')
  assert.throws(() => storagePath(root, 'quiz/decks'))
})

test('every registered contribution has a matching effect disposer', () => {
  const active = new Set()
  const cleanup = []
  const register = def => { active.add(def); return () => active.delete(def) }
  const services = { tools: { register }, skills: { register }, webServer: { register },
    connection: {}, effect: fn => cleanup.push(fn()) }
  const dirs = tempDirs()
  try {
    apply({ inject(_names, callback) { callback(services) } }, { dataRoot: dirs.userDir })
    assert.equal(active.size, 11)
    assert.equal(cleanup.length, active.size)
    for (const dispose of cleanup.reverse()) dispose()
    assert.equal(active.size, 0)
  } finally { dirs.cleanup() }
})

test('course and note references survive normalization and reject path-bearing or invalid spans', () => {
  const citation = { materialId: 'lecture', startLine: 1, endLine: 200, sha256: 'a'.repeat(64) }
  const normalize = (ref, courseId = 'ml') => __internal.normalizeDeck(sampleDeck({
    courseId, notes: [{ title: 'Intro', body: 'What is SGD?', citation: ref }],
  }))
  const result = normalize(citation)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.deck.notes[0].citation, citation)
  assert.equal(result.deck.courseId, 'ml')
  for (const changes of [{ path: 'private' }, { startLine: 0 }, { endLine: 201 },
    { endLine: 1.5 }, { materialId: 'file.txt' }, { sha256: 'short' }]) {
    assert.match(normalize({ ...citation, ...changes }).errors.join(), /citation/)
  }
  assert.match(normalize(citation, '../x').errors.join(), /courseId/)
  assert.equal(normalize(undefined).deck.notes[0].citation, undefined)
})
