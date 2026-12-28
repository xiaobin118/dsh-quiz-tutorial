import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { loadClient } from './learning-helpers.mjs'

const source = readFileSync(new URL('../client/src/roadmap-catalog.js', import.meta.url), 'utf8')
const catalog = vm.runInNewContext(source + '\nROADMAP_CATALOG')
const { call, callJson } = loadClient()
const topics = course => course.sections.flatMap(section => section.nodes)

function checkTitle(pair) {
  assert.equal(pair.length, 2)
  assert.match(pair[0], /\p{Script=Han}/u)
  assert.match(pair[1], /[A-Za-z]/)
  assert.ok(pair.every(text => text.trim() === text))
}

test('the read-only bilingual catalogue nests unique, stable knowledge IDs under course sections', () => {
  assert.deepEqual(Array.from(catalog, course => course.id), ['os', 'csapp', 'calculus', 'complex', 'ml', 'dl', 'rl'])
  const keys = new Set()
  for (const course of catalog) {
    checkTitle(course.title)
    assert.ok(course.sections.length >= (course.id === 'os' ? 8 : 3))
    for (const section of course.sections) {
      checkTitle(section.title)
      assert.ok(section.nodes.length >= (course.id === 'os' ? 3 : 2))
      for (const node of section.nodes) {
        checkTitle(node.label)
        assert.ok(node.id.startsWith(course.id + '.'))
        assert.match(node.id, /^[a-z0-9][a-z0-9._-]{0,79}$/)
        assert.ok(!keys.has(node.id), node.id)
        keys.add(node.id)
        assert.equal(node.prerequisites.length, new Set(node.prerequisites).size)
      }
    }
  }
  for (const key of ['os.tlb', 'os.translate', 'os.fifo', 'os.lru', 'os.mutex']) assert.ok(keys.has(key))
  assert.throws(() => catalog[0].sections[0].nodes[0].prerequisites.push('other'))
})

for (const locale of [0, 1]) {
  test('all prerequisites resolve without cycles or conflicts in locale ' + locale, () => {
    const decks = catalog.map(course => ({ id: course.id, knowledgeGraph: topics(course).map(node => ({
      id: node.id, label: node.label[locale], prerequisites: node.prerequisites,
    })) }))
    const { index, bridges, truncated } = call('buildGlobalIndex',
      catalog.map(({ id }) => ({ id, deckIds: [id] })), decks)
    assert.equal(index.nodes.length, catalog.flatMap(topics).length)
    assert.equal(truncated, false)
    for (const node of index.nodes) assert.equal(node.issues.length, 0, node.id)
    for (const pair of ['csapp/os', 'calculus/complex', 'ml/dl', 'ml/rl', 'dl/rl']) {
      assert.ok(bridges.some(edge => edge.fromCourse + '/' + edge.toCourse === pair), pair)
    }
    const path = (from, to) => callJson('knowledgePath', index, from, to)
    assert.deepEqual(path('csapp.address', 'os.tlb').path,
      ['csapp.address', 'os.pages', 'os.page-table', 'os.translate', 'os.tlb'])
    for (const [from, to] of [
      ['calculus.derivative', 'complex.derivative'], ['ml.gradient', 'dl.backprop'],
      ['ml.differentiable', 'rl.policy-gradient'], ['dl.backprop', 'rl.dqn'],
    ]) assert.equal(path(from, to).status, 'ok', from + ' → ' + to)
    for (const goal of ['rl.value-iteration', 'rl.policy-gradient']) {
      assert.ok(path(null, goal).order.every(id => !id.startsWith('dl.')))
    }
    assert.ok(path(null, 'rl.value-iteration').order.every(id => id.startsWith('rl.')))
  })
}
