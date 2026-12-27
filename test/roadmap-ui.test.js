import assert from 'node:assert/strict'
import test from 'node:test'
import { collectElements, loadClient, textContent } from './learning-helpers.mjs'

const elements = (tree, type) => collectElements(tree, node => node.type === type)
const topics = tree => elements(tree, 'button').filter(node => node.props['data-topic'])
const chapter = (id, title, count = 1) => ({
  id, title, courseId: 'os',
  questions: Array.from({ length: count }, (_, i) => ({ topic: 'Topic ' + i, knowledgeIds: [id + '.' + i] })),
})

function mount(decks, { sample = false, highlight, ids = decks.map(d => d.id) } = {}) {
  const client = loadClient()
  const course = { id: 'os', title: 'Operating systems', deckIds: ids }
  const labels = client.run('en')
  const t = key => labels[key]
  const state = []
  let cursor
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useMemo: fn => fn(),
    useEffect() {},
    useState(initial) {
      const i = cursor++
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next }]
    },
  }
  const { CourseRoadmap } = client.config.factory(name => name === 'react' ? react : {}).__test
  function render() {
    cursor = 0
    return CourseRoadmap({ t, course, courses: [course], decks, sample, highlight })
  }
  function find(value) {
    elements(render(), 'input')[0].props.onChange({ target: { value } })
    return render()
  }
  return { render, find, t, memory: client.memory }
}

test('natural chapter numbering applies only to personal decks, preserving the authored example order', () => {
  const decks = [1, 10, 2].map(n => chapter('d' + n, 'Chapter ' + n))
  const titles = view => elements(view.render(), 'h3').map(textContent)
  assert.deepEqual(titles(mount(decks)), ['01Chapter 1', '02Chapter 2', '03Chapter 10'])
  const examples = mount(decks, { sample: true })
  assert.deepEqual(titles(examples), ['01Chapter 1', '02Chapter 10', '03Chapter 2'])
  assert.equal(examples.memory.stats.reads, 0)
})

test('topic search retains the question name and resolves only unambiguous course-local declarations', () => {
  const questions = [{ topic: 'Virtual memory', knowledgeIds: ['os.tlb', 'os.page'] }, { topic: 'Legacy' }]
  const definitions = (id, label) => ({ ...chapter(id, 'Definitions'), knowledgeGraph: [{ id: 'os.tlb', label }] })
  const decks = [
    { ...chapter('vm', 'Addresses'), questions },
    definitions('defs', 'Translation Lookaside Buffer'),
    { ...definitions('moved', 'Foreign name'), courseId: 'other' },
    definitions('outside', 'Unassigned name'),
    definitions('dup', 'Ambiguous'), definitions('dup', 'Ambiguous'),
  ]
  const ids = ['vm', 'defs', 'moved', 'dup']
  const { find } = mount(decks, { ids })
  const section = elements(find('lookaside'), 'section')[0]
  assert.match(textContent(section), /Addresses/)
  assert.match(textContent(section), /Virtual memory/)
  assert.match(textContent(section), /Translation Lookaside Buffer/)
  assert.deepEqual(topics(section).map(node => node.props['data-topic']), ['os.tlb'])
  assert.equal(topics(find('virtual')).length, 2)
  assert.equal(topics(find('legacy')).length, 0)
  for (const query of ['Foreign name', 'Unassigned name', 'Ambiguous']) assert.equal(topics(find(query)).length, 0)
  const conflict = mount([...decks, definitions('second', 'Different name')], { ids: [...ids, 'second'] })
  assert.doesNotMatch(textContent(conflict.find('virtual')), /Lookaside|Different name/)
})

test('a returning topic opens its page and disclosure while keeping manual navigation usable', () => {
  const decks = Array.from({ length: 13 }, (_, i) => chapter('d' + i, 'Chapter ' + (i + 1), 9))
  const { render, t, find } = mount(decks, { highlight: 'd12.8' })
  const last = render()
  assert.deepEqual(elements(last, 'h3').map(textContent), ['13Chapter 13'])
  const details = elements(last, 'details')[0]
  assert.equal(details.props.open, true)
  const [point] = topics(details)
  assert.equal(point.props['data-topic'], 'd12.8')
  assert.equal(point.props['aria-current'], 'step')
  elements(last, 'button').find(b => textContent(b) === t('graph.prev')).props.onClick()
  assert.equal(elements(render(), 'h3').length, 12)
  assert.equal(topics(find('d0.3'))[0].props['data-topic'], 'd0.3')
})
