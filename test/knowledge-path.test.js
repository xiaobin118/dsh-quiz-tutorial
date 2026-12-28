import assert from 'node:assert/strict'
import test from 'node:test'
import { loadClient } from './learning-helpers.mjs'

const { callJson } = loadClient()
const plan = (index, start, goal) => callJson('knowledgePath', index, start, goal)

function graph(ids, relations, issues = {}) {
  const nodes = ids.map(id => ({ id, label: id, issues: issues[id] ?? [] }))
  const byId = new Map(nodes.map(node => [node.id, node]))
  const edges = relations.map(([from, to, type = 'prerequisite']) => ({ from, to, type }))
  const links = new Map(ids.map(id => [id, []]))
  for (const edge of edges) {
    links.get(edge.from)?.push(edge)
    links.get(edge.to)?.push(edge)
  }
  return { nodes, byId, edges, links }
}

test('a diamond has one stable shortest chain and includes every prerequisite exactly once', () => {
  const ids = ['goal', 'b', 'a', 'start', 'base']
  const edges = [
    ['start', 'b'], ['start', 'a'], ['a', 'goal'], ['b', 'goal'], ['b', 'goal'], ['base', 'start'],
  ]
  const expected = {
    status: 'ok', path: ['start', 'a', 'goal'], order: ['base', 'start', 'a', 'b', 'goal'], blocked: [],
  }
  assert.deepEqual(plan(graph(ids, edges), 'start', 'goal'), expected)
  assert.deepEqual(plan(graph(ids.reverse(), edges.reverse()), 'start', 'goal'), expected)
})

test('distance wins before stable ID ties, which are broken from the start forward', () => {
  const ids = ['s', 'a', 'b', 'c', 'd', 'e', 'z', 'g']
  const index = graph(ids, [
    ['s', 'a'], ['a', 'b'], ['b', 'c'], ['c', 'g'],
    ['s', 'e'], ['e', 'c'], ['s', 'd'], ['d', 'z'], ['z', 'g'],
  ])
  const { path, order } = plan(index, 's', 'g')
  assert.deepEqual(path, ['s', 'd', 'z', 'g'])
  assert.deepEqual(order.toSorted(), ids.toSorted())
  for (const { from, to } of index.edges) assert.ok(order.indexOf(from) < order.indexOf(to))
})

test('reverse, related and composition links cannot create a path or add prerequisites', () => {
  const index = graph(['base', 'goal', 'other'], [
    ['base', 'goal'], ['other', 'goal', 'related'], ['other', 'goal', 'composition'],
  ])
  const expected = { status: 'ok', path: [], order: ['base', 'goal'], blocked: [] }
  assert.deepEqual(plan(index, null, 'goal'), expected)
  assert.deepEqual(plan(index, 'goal', 'goal'), { ...expected, path: ['goal'] })
  assert.deepEqual(plan(index, 'other', 'goal'), { ...expected, status: 'unreachable' })
  assert.deepEqual(plan(index, 'goal', 'base'), { ...expected, status: 'unreachable', order: ['base'] })
})

test('unknown endpoints never return stale steps', () => {
  const index = graph(['a'], [])
  for (const [start, goal] of [['removed', 'a'], ['a', 'removed'], [null, null]]) {
    assert.deepEqual(plan(index, start, goal), { status: 'unknown', path: [], order: [], blocked: [] })
  }
})

test('an unsafe side branch blocks the plan and names only the problematic ancestors', () => {
  const index = graph(['s', 'g', 'mid', 'a', 'b', 'bad', 'missing', 'self'], [
    ['s', 'g'], ['mid', 'g'], ['a', 'mid'], ['a', 'b'], ['b', 'a'], ['missing', 'mid'],
    ['bad', 'mid'], ['absent', 'mid'], ['self', 'self'], ['self', 'g', 'related'],
  ], { bad: ['conflict'], missing: ['missing'] })
  const before = structuredClone(index)
  const unsafe = { status: 'unsafe', path: [], order: [], blocked: ['a', 'absent', 'b', 'bad', 'missing'] }
  assert.deepEqual(plan(index, 's', 'g'), unsafe)
  assert.deepEqual(plan(index, null, 'self'), { ...unsafe, blocked: ['self'] })
  assert.deepEqual(plan(index, null, 's'), { status: 'ok', path: [], order: ['s'], blocked: [] })
  assert.deepEqual(index, before)
})

test('long chains do not recurse or copy every prefix', () => {
  const ids = Array.from({ length: 12_000 }, (_, i) => 'n' + i)
  const index = graph(ids, ids.slice(1).map((id, i) => [ids[i], id]))
  const result = plan(index, ids[0], ids.at(-1))
  assert.deepEqual(result.path, ids)
  assert.deepEqual(result.order, ids)
})
