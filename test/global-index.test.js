import assert from 'node:assert/strict'
import test from 'node:test'
import { deepFreeze, loadClient } from './learning-helpers.mjs'

const { call, memory } = loadClient()
const project = (...args) => call('buildGlobalIndex', ...args.map(arg => deepFreeze(arg)))
const plain = value => JSON.parse(JSON.stringify(value))
const course = (id, ...deckIds) => ({ id, deckIds: deckIds.length ? deckIds : [id] })
const topic = (id, ...prerequisites) => ({ id, prerequisites })
const deck = (id, ...knowledgeGraph) => ({ id, knowledgeGraph })
const tags = (id, ...knowledgeIds) => ({ id, questions: [{ knowledgeIds, prompt: 'private' }] })
const shared = (fromCourse, toCourse, id) => ({ type: 'shared', fromCourse, toCourse, from: id, to: id })
const requires = (fromCourse, toCourse, from, to) => ({ type: 'prerequisite', fromCourse, toCourse, from, to })

test('ML, CSAPP and OS connect by exact IDs and authored prerequisites only', () => {
  const courses = [course('os'), course('ml'), course('csapp')]
  const decks = [
    deck('ml', { id: 'ml.cache', label: 'Cache' }, topic('ml.batch', 'cpu.locality')),
    deck('csapp', { id: 'cpu.cache', label: 'Cache' }, topic('cpu.locality'), topic('cpu.address')),
    deck('os', topic('os.page', 'cpu.address'), topic('cpu.cache')),
    deck('unassigned', { id: 'cpu.cache', label: 'Unrelated' }, topic('outside')),
  ]
  const before = { ...memory.stats }
  const result = project(courses, decks)
  assert.equal(result.index.byId.has('outside'), false)
  assert.deepEqual([...result.courseTopics.get('os')], ['cpu.cache', 'os.page'])
  assert.deepEqual([...result.owners.get('cpu.address')], ['csapp'])
  assert.deepEqual([...result.owners.get('cpu.cache')], ['csapp', 'os'])
  assert.deepEqual(plain(result.bridges), [
    shared('csapp', 'os', 'cpu.cache'),
    requires('csapp', 'os', 'cpu.address', 'os.page'),
    requires('csapp', 'ml', 'cpu.locality', 'ml.batch'),
  ])
  assert.equal(result.truncated, false)
  assert.deepEqual(plain(call('knowledgePath', result.index, 'cpu.address', 'os.page').path),
    ['cpu.address', 'os.page'])
  assert.deepEqual(project([...courses].reverse(), [...decks].reverse()), result)
  assert.deepEqual(memory.stats, before)
})

test('selection can remove a foundation without importing its owner or hiding missing diagnostics', () => {
  const courses = [course('os'), course('csapp')]
  const decks = [deck('os', topic('page', 'address')), deck('csapp', topic('address'))]
  for (const selected of [['os', 'os', 'gone'], new Set(['os'])]) {
    const result = project(courses, decks, selected)
    assert.deepEqual([...result.courseTopics.keys()], ['os'])
    assert.equal(result.owners.has('address'), false)
    assert.deepEqual([...result.index.byId.get('address').issues], ['missing'])
    assert.equal(call('knowledgePath', result.index, null, 'page').status, 'unsafe')
    assert.equal(result.bridges.length, 0)
  }
  for (const args of [[courses, decks, []], [courses, decks, new Set()], [courses, decks, ['gone']],
    [courses, decks, { [Symbol.iterator]: true }], [null, null]]) {
    const result = project(...args)
    assert.equal(result.index.nodes.length + result.bridges.length + result.owners.size + result.courseTopics.size, 0)
  }
})

test('overlapping scopes share topics without turning internal prerequisites into course links', () => {
  const courses = [course('a', 'both', 'both'), course('b', 'both'), course('c')]
  const decks = [deck('both', topic('base'), topic('goal', 'base')), tags('c', 'goal')]
  const result = project(courses, decks)
  assert.equal(result.index.edges.length, 1)
  assert.deepEqual(plain(result.bridges), [
    shared('a', 'b', 'base'), shared('a', 'b', 'goal'), shared('a', 'c', 'goal'), shared('b', 'c', 'goal'),
  ])
  const separate = project([course('a'), course('b'), course('c')],
    [tags('a', 'base'), deck('b', topic('goal', 'base')), tags('c', 'goal')])
  assert.deepEqual(plain(separate.bridges), [shared('b', 'c', 'goal'), requires('a', 'b', 'base', 'goal')])
})

test('legacy tags supply ownership but no inferred links or question content', () => {
  const result = project([course('a'), course('b')],
    [tags('a', 'z', 'a', 'bad id', null, 'a'), tags('b', 'a', 'other')])
  assert.deepEqual([...result.owners.keys()], ['a', 'other', 'z'])
  assert.deepEqual([...result.courseTopics.get('a')], ['a', 'z'])
  assert.deepEqual(plain(result.bridges), [shared('a', 'b', 'a')])
  assert.equal(result.index.edges.length, 0)
  assert.doesNotMatch(JSON.stringify(result), /private/)
})

test('invalid, ambiguous, moved and retired course material cannot supply topics', () => {
  const courses = [null, course('bad id', 'x'), course('duplicate', 'x'), course('duplicate', 'y'),
    course('empty', 'gone'), course('live', 'moved', 'ambiguous', 'valid')]
  const decks = [tags('x', 'private'), tags('y', 'private'), { ...tags('moved', 'private'), courseId: 'other' },
    tags('ambiguous', 'private'), tags('ambiguous', 'other'), tags('valid', 'public')]
  const result = project(courses, decks)
  assert.deepEqual([...result.courseTopics.keys()], ['empty', 'live'])
  assert.equal(result.courseTopics.get('empty').size, 0)
  assert.deepEqual([...result.owners.keys()], ['public'])
})

test('cycles, conflicts and missing foundations block downstream bridges but retain independent paths', () => {
  const result = project([course('a'), course('b'), course('c')], [
    deck('a', topic('x', 'y'), { id: 'z', label: 'first' }, topic('safe')),
    deck('b', topic('y', 'x'), { id: 'z', label: 'second' }, topic('broken', 'missing'),
      topic('mixed', 'x', 'safe'), topic('healthy', 'safe')),
    deck('c', topic('down', 'broken'), topic('conflicted', 'z'), { id: 'mixed' }, { id: 'y' }),
  ])
  const { index } = result
  for (const [id, issue] of [['x', 'cycle'], ['y', 'cycle'], ['z', 'conflict'], ['missing', 'missing']]) {
    assert.deepEqual([...index.byId.get(id).issues], [issue])
  }
  for (const goal of ['down', 'conflicted', 'mixed']) {
    assert.equal(call('knowledgePath', index, null, goal).status, 'unsafe')
  }
  assert.deepEqual(plain(result.bridges), [requires('a', 'b', 'safe', 'healthy')])
})

test('large shared scopes bound bridge expansion without truncating the graph or ownership', () => {
  const courses = Array.from({ length: 2000 }, (_, n) => course('c' + n, 'one'))
  const result = project(courses, [tags('one', 'shared')])
  assert.equal(result.owners.get('shared').length, courses.length)
  assert.equal(result.courseTopics.size, courses.length)
  assert.equal(result.bridges.length, 1000)
  assert.equal(result.truncated, true)
})

test('exactly one thousand prerequisites fit, and conflicting declarations only block their own branch', () => {
  const roots = Array.from({ length: 1000 }, (_, i) => 'base.' + i)
  const result = project([course('a'), course('b'), course('c')], [
    tags('a', ...roots), deck('b', topic('goal', ...roots), topic('ambiguous', roots[0])),
    deck('c', topic('ambiguous', roots[1])),
  ])
  assert.equal(result.bridges.length, roots.length)
  assert.equal(result.truncated, false)
  assert.deepEqual([...result.index.byId.get('ambiguous').issues], ['conflict'])
  assert.ok(result.bridges.every(link => link.to === 'goal' && link.fromCourse === 'a' && link.toCourse === 'b'))
})

test('a third course tagging both endpoints cannot erase another author’s cross-course dependency', () => {
  const result = project([course('a'), course('b'), course('c')],
    [deck('a', topic('base')), deck('b', topic('goal', 'base')), tags('c', 'base', 'goal')])
  assert.ok(result.bridges.some(edge => edge.type === 'prerequisite' && edge.fromCourse === 'a' && edge.toCourse === 'b'))
  assert.ok(!result.bridges.some(edge => edge.type === 'prerequisite' && edge.toCourse === 'c'))
})
