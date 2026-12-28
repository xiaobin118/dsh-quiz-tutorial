import assert from 'node:assert/strict'
import test from 'node:test'
import {
  collectElements, DAY, deepFreeze, hasRawHtmlProp, loadClient, makeAttempt,
  NOW, sampleDeck, sampleQuestion, textContent,
} from './learning-helpers.mjs'

const elements = (tree, type) => collectElements(tree, node => node.type === type)
const rows = tree => elements(tree, 'li')
const labels = tree => rows(tree).map(row => textContent(elements(row, 'button')[0]))
const answer = (id, topic, correct = true) => makeAttempt({
  id, questionId: id, submittedAt: NOW - DAY, knowledgeIds: [topic],
  isCorrect: correct, selected: [correct ? 0 : 1],
})

function mount(language, topics, attempts = []) {
  const client = loadClient()
  const dictionary = client.run(language)
  const t = (key, values = {}) => {
    assert.equal(typeof dictionary[key], 'string', language + ' ' + key)
    return dictionary[key].replace(/\{(\w+)\}/g, (_, name) => String(values[name]))
  }
  const decks = deepFreeze([sampleDeck({ knowledgeGraph: topics, questions: [
    sampleQuestion({ id: 'private-question', knowledgeIds: ['a'], variant: { type: 'transfer' } }),
  ] })])
  const index = client.call('buildRelationIndex', client.call('buildKnowledgeGraph', decks).rows)
  const study = client.call('courseGraphStudy', { id: 'os', deckIds: ['deck-a'] },
    decks, deepFreeze({ attempts, events: [] }), null, NOW).byId
  const slots = []
  let cursor = 0
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useMemo: fn => fn(),
    useState(initial) {
      const i = cursor++
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value }]
    },
  }
  const { GraphReview } = client.config.factory(name => name === 'react' ? react : { MarkdownText() {} }).__test
  assert.equal(typeof GraphReview, 'function', 'review panel is available in the client')
  const chosen = []
  function render(props = {}) {
    cursor = 0
    return GraphReview({ t, index, study, point: 'a', onChoose: id => chosen.push(id), showProgress: true, ...props })
  }
  function filter(value) {
    elements(render(), 'select')[0].props.onChange({ target: { value } })
    return render()
  }
  return { render, filter, chosen, study, t, memory: client.memory }
}

test('due topics show independent evidence and fresh question availability, and only navigate on click', () => {
  for (const language of ['zh', 'en']) {
    const { render, chosen, memory } = mount(language, [{ id: 'b' }, { id: 'a', label: '<b>A</b>' }, { id: 'c' }],
      [answer('first', 'a', false), answer('second', 'a'), answer('third', 'b')])
    const before = { ...memory.stats }
    const tree = render()
    assert.equal(tree.type, 'details')
    assert.ok(!tree.props.open)
    assert.deepEqual(labels(tree), ['<b>A</b> · a', 'b'])
    assert.equal(hasRawHtmlProp(tree), false)
    assert.doesNotMatch(JSON.stringify(tree), /private-question|qfv1:/)
    const [a, b] = rows(tree)
    assert.match(textContent(a), language === 'zh' ? /独立作答 2 次.*答对 1 次.*有新题/ : /Independent attempts 2.*Correct 1.*New question available/)
    assert.match(textContent(b), language === 'zh' ? /暂无新题/ : /No new question/)
    assert.equal(elements(a, 'button')[0].props['aria-current'], 'true')
    assert.deepEqual(chosen, [])
    elements(b, 'button')[0].props.onClick()
    assert.deepEqual(chosen, ['b'])
    assert.deepEqual(memory.stats, before)
  }
})

test('past errors can also be due and repeat attempts never move a topic out of the no-evidence group', () => {
  for (const language of ['zh', 'en']) {
    const { filter, render, chosen, t } = mount(language, ['a', 'b', 'c', 'd'].map(id => ({ id })), [
      answer('first', 'a', false), answer('second', 'a'), answer('third', 'b', false),
      { ...answer('fourth', 'c', false), attemptNumber: 2 }, answer('fifth', 'd'),
    ])
    assert.deepEqual(labels(render()), ['a', 'd'])
    assert.deepEqual(elements(render(), 'option').map(textContent), [
      t('graphReview.due') + ' (2)', t('graphReview.errors') + ' (2)', t('graphReview.unseen') + ' (1)',
    ])
    const errors = filter('errors')
    assert.deepEqual(labels(errors), ['a', 'b'])
    assert.doesNotMatch(textContent(errors), /未掌握|not mastered/i)
    assert.deepEqual(labels(filter('unseen')), ['c'])
    assert.deepEqual(labels(filter('due')), ['a', 'd'])
    assert.deepEqual(chosen, [])
  }
})

test('hidden progress removes review details without reading study rows', () => {
  const { render } = mount('zh', [{ id: 'a' }])
  const study = { size: 1, get() { assert.fail('read hidden progress') } }
  assert.equal(render({ showProgress: false, study }), null)
})

test('unreadable evidence never appears as zero attempts, while valid empty categories stay selectable', () => {
  for (const language of ['zh', 'en']) {
    const { render, t } = mount(language, [{ id: 'a' }])
    for (const study of [null, new Map()]) {
      const unavailable = render({ study })
      assert.ok(textContent(unavailable).includes(t('graphReview.unavailable')))
      assert.equal(elements(unavailable, 'select').length, 0)
      assert.deepEqual(rows(unavailable), [])
    }
    assert.equal(elements(render(), 'select').length, 1)
    assert.ok(textContent(render()).includes(t('graphReview.empty')))
  }
})

test('a partial projection skips missing, cyclic or conflicting points and incomplete evidence rows', () => {
  const { render, filter, study, t } = mount('zh', [
    { id: 'a' }, { id: 'b', prerequisites: ['b', 'missing'] },
    { id: 'c', label: 'One' }, { id: 'c', label: 'Two' }, { id: 'd' }, { id: 'e' },
  ])
  study.delete('d')
  study.set('e', { independent: 0, success: 1, due: false, target: null })
  study.set('missing', { independent: 0, success: 0, due: false, target: null })
  assert.ok(textContent(render()).includes(t('graphReview.skipped', { n: 5 })))
  assert.deepEqual(labels(filter('unseen')), ['a'])
})

test('page navigation stays within a group, clamps after a refresh and resets on changing categories', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  const attempts = ids.flatMap(id => [answer('first-' + id, id, false), answer('next-' + id, id)])
  const { render, filter, t, chosen, study } = mount('en', ids.map(id => ({ id })), attempts)
  const nav = (tree, key) => elements(tree, 'button').find(node => textContent(node) === t(key))
  assert.deepEqual(labels(render()), ['a', 'b', 'c', 'd', 'e'])
  assert.ok(nav(render(), 'review.prev').props.disabled)
  nav(render(), 'review.more').props.onClick()
  const last = render()
  assert.deepEqual(labels(last), ['f'])
  assert.ok(nav(last, 'review.more').props.disabled)
  assert.ok(textContent(last).includes(t('review.page', { n: 2, total: 2 })))
  elements(rows(last)[0], 'button')[0].props.onClick()
  assert.deepEqual(chosen, ['f'])
  assert.deepEqual(labels(render({ study: new Map([['f', study.get('f')]]) })), ['f'])
  assert.deepEqual(labels(filter('errors')), ['a', 'b', 'c', 'd', 'e'])
  nav(render(), 'review.more').props.onClick()
  nav(render(), 'review.prev').props.onClick()
  assert.deepEqual(labels(render()), ['a', 'b', 'c', 'd', 'e'])
})
