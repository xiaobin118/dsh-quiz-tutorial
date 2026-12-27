import assert from 'node:assert/strict'
import test from 'node:test'
import { deepFreeze, loadClient } from './learning-helpers.mjs'

const { call, callJson, memory } = loadClient()
const index = (...args) => call('buildRelationIndex', ...args.map(arg => deepFreeze(arg)))
const graph = (...decks) => callJson('buildKnowledgeGraph', decks).rows
const edge = (from, to, type = 'prerequisite') => ({ from, to, type })
const plain = value => JSON.parse(JSON.stringify(value))

test('an indexed course keeps edge directions, stable order and a single copy of confirmed links', () => {
  const rows = graph({ knowledgeGraph: [
    { id: 'os.atomic', label: 'Atomic operations' },
    { id: 'os.mutex', prerequisites: ['os.atomic'] },
  ] }, { knowledgeGraph: [{ id: 'os.deadlock', prerequisites: ['os.mutex'] }] })
  const relations = [
    edge('os.atomic', 'os.mutex'), edge('os.mutex', 'os.atomic', 'composition'),
    edge('os.mutex', 'os.deadlock', 'related'), edge('os.deadlock', 'os.mutex', 'related'),
  ]
  const before = { ...memory.stats }
  const result = index(rows, relations)
  assert.deepEqual(plain(result.edges), [
    edge('os.atomic', 'os.mutex'), edge('os.mutex', 'os.deadlock'),
    edge('os.mutex', 'os.atomic', 'composition'), edge('os.deadlock', 'os.mutex', 'related'),
  ])
  assert.deepEqual(index([...rows].reverse(), [...relations].reverse()), result)
  assert.equal(result.defaultId, 'os.mutex')
  assert.equal(result.staleCount, 0)
  assert.equal(result.nodes[0], result.byId.get('os.atomic'))
  assert.equal(result.nodes[0].label, 'Atomic operations')
  for (const link of result.edges) {
    assert.ok(result.links.get(link.from).includes(link))
    assert.ok(result.links.get(link.to).includes(link))
  }
  assert.deepEqual(memory.stats, before)
})

test('cycles, missing sources and conflicts stay visible without accepting stale annotations', () => {
  const rows = graph({ knowledgeGraph: [
    { id: 'a', prerequisites: ['b', 'missing'] }, { id: 'b', prerequisites: ['a'] },
    { id: 'c', label: 'first' }, { id: 'ok' },
  ] }, { knowledgeGraph: [{ id: 'c', label: 'second' }] })
  const result = index(rows, [
    edge('ok', 'a'), edge('missing', 'b', 'composition'),
    edge('c', 'elsewhere', 'related'), edge('elsewhere', 'c', 'related'),
  ])
  assert.equal(result.staleCount, 3)
  assert.deepEqual(plain(result.edges), [edge('a', 'b'), edge('b', 'a'), edge('missing', 'a')])
  for (const [id, issue] of [['missing', 'missing'], ['a', 'cycle'], ['b', 'cycle'], ['c', 'conflict']]) {
    assert.ok(result.byId.get(id).issues.includes(issue))
  }
  assert.equal(result.defaultId, 'ok')
  assert.equal(result.links.get('ok').length, 0)
  assert.equal(result.byId.has('elsewhere'), false)
  assert.equal(index(rows.filter(row => row.id !== 'ok')).defaultId, 'a')
})

test('legacy tags supply isolated points and explicit annotations, never inferred dependencies or Quiz content', () => {
  const decks = [{ questions: [
    { knowledgeIds: ['b', 'a', 'bad id'], prompt: 'private prompt', id: 'secret' },
    { knowledgeIds: ['b', 'c'], topic: 'private topic' }, { knowledgeIds: [null, 1] },
  ] }]
  assert.equal(index([], [], decks).edges.length, 0)
  const result = index([], [null, edge('a', 'a', 'related'), edge('a', 'b', 'guessed'),
    edge('b', 'c', 'composition'), edge('a', 'b')], decks)
  assert.deepEqual(plain(result.nodes), ['a', 'b', 'c'].map(id => ({ id, label: '', issues: [] })))
  assert.deepEqual(plain(result.edges), [edge('b', 'c', 'composition')])
  assert.equal(result.staleCount, 1)
  assert.equal(result.defaultId, 'b')
  assert.equal(index([]).defaultId, null)
  assert.equal(index(null, null, null).nodes.length, 0)
})

test('a long chain needs no recursion and stores each dependency once per endpoint', () => {
  const rows = Array.from({ length: 12000 }, (_, i) =>
    ({ id: 'p' + i, prerequisites: i ? ['p' + (i - 1)] : [], issues: [] }))
  const result = index(rows)
  assert.equal(result.edges.length, rows.length - 1)
  assert.equal(result.links.size, rows.length)
  assert.equal(result.links.get('p0').length, 1)
  assert.equal(result.links.get('p5000').length, 2)
  assert.equal(result.defaultId, 'p1')
})
