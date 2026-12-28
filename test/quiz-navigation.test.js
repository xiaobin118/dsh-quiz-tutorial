import assert from 'node:assert/strict'
import test from 'node:test'
import { collectElements, LEGACY_STATE_KEY, loadClient, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

// Drive the shipped handler through the real page effects, without a DOM library.
async function practice({ deck, course, progress, getProps } = {}) {
  deck ??= sampleDeck({ questions: [
    sampleQuestion({ answer: undefined, answers: [0, 1, 2] }), sampleQuestion({ id: 'q2' }),
  ] })
  const handlers = new Map()
  const client = loadClient({
    fetch: async () => ({ ok: true, json: async () => ({ ok: true, decks: [deck], courses: [course] }) }),
    globals: { AbortController,
      addEventListener: (name, fn) => handlers.set(name, fn),
      removeEventListener: name => handlers.delete(name) },
  })
  const page = { contains: el => !el.external, scrollTop: 0, getBoundingClientRect: () => ({ top: 50 }) }
  const main = { scrollTop: 0, getBoundingClientRect: () => ({ top: 250 - page.scrollTop }) }
  const body = client.context.document.body = { tagName: 'BODY', external: true }
  const state = [], effects = []
  let cursor
  const react = {
    createElement(type, props, ...children) {
      if (props?.ref) props.ref.current = type === 'main' ? main : type === 'aside' ? {} : page
      return { type, props, children }
    },
    Fragment: 'Fragment',
    useState(initial) {
      const i = cursor++
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next }]
    },
    useRef: value => react.useState(() => ({ current: value }))[0],
    useCallback: fn => fn,
    useMemo: fn => fn(),
    useEffect(fn, deps) {
      const i = cursor++
      if (state[i] && deps?.every((v, j) => Object.is(v, state[i].deps[j]))) return
      effects.push(() => {
        state[i]?.cleanup?.()
        state[i] = { deps, cleanup: fn() }
      })
    },
  }
  const ui = client.config.factory(name => name === 'react' ? react : { MarkdownText() {} }).__test
  if (progress) client.memory.seed(LEGACY_STATE_KEY, JSON.stringify(progress))
  const props = { t: key => key, onBack() {}, course, ...getProps?.(client) }
  function render() {
    cursor = 0
    const tree = ui.QuizPage(props)
    for (const run of effects.splice(0)) run()
    return tree
  }
  const loading = render()
  await new Promise(resolve => setImmediate(resolve))
  const first = render()
  function key(key, target = body, isComposing = false) {
    let prevented = false
    handlers.get('keydown')({ key, target, isComposing, preventDefault() { prevented = true } })
    render()
    return prevented
  }
  return { page, main, key, first, loading, render, memory: client.memory,
    attempts: () => client.callJson('readHistory').attempts }
}

test('the first ready Quiz render opens the graph target without showing saved content', async () => {
  const course = { id: 'os', deckIds: ['deck-a'] }
  const deck = sampleDeck({ questions: [
    sampleQuestion({ id: 'old', prompt: 'Old question', knowledgeIds: ['bits'] }),
    sampleQuestion({ id: 'new', prompt: 'New target', knowledgeIds: ['paging'], variant: { type: 'transfer' } }),
  ] })
  for (const view of ['practice', 'analytics', 'mistakes']) {
    const progress = { v: 2, deckId: deck.id, qi: 0, view, tab: 'notes', answers: { [deck.id]: { old: 0 } } }
    const { loading, first, render, attempts } = await practice({ deck, course, progress,
      getProps(client) {
        const study = client.call('courseGraphStudy', course, [deck], client.call('readHistory'), progress, Date.now())
        const initialTarget = study.byId.get('paging').target
        assert.equal(initialTarget.questionId, 'new')
        return { initialTarget, verificationTopic: 'paging' }
      },
    })
    const text = tree => collectElements(tree, n => n.type?.name === 'MathText').map(n => n.props.text)
    for (const tree of [first, render()]) {
      assert.deepEqual(text(tree).filter(s => s === 'Old question' || s === 'New target'), ['New target'], view)
    }
    assert.ok(!text(loading).includes('analytics.title'))
    assert.ok(!text(loading).includes('mistakes.title'))
    assert.deepEqual(attempts(), [])
  }
})

test('a stale target preserves saved navigation and an ordinary launch still restores it', async () => {
  const course = { id: 'os', deckIds: ['deck-a'] }
  const deck = sampleDeck()
  const progress = { v: 2, deckId: deck.id, qi: 0, view: 'analytics', tab: 'notes', answers: {} }
  const stale = await practice({ deck, course, progress, getProps: () => ({
    initialTarget: { deckId: deck.id, questionId: deck.questions[0].id, version: 'outdated' },
  }) })
  assert.ok(collectElements(stale.first, n => n.type === 'p' && n.children.includes('tutorial.stale')).length)
  assert.equal(stale.memory.peek(LEGACY_STATE_KEY), JSON.stringify(progress))
  const ordinary = await practice({ deck, course, progress })
  assert.equal(collectElements(ordinary.first, n => n.type?.name === 'LearningDashboard').length, 1)
})

test('host keys, composing input and native activation never submit the multi-select draft', async () => {
  const { key, attempts } = await practice()
  const radio = { tagName: 'INPUT', type: 'radio' }
  assert.equal(key('1', radio), true)
  assert.equal(key('b'), true)
  for (const target of [radio, { tagName: 'BUTTON' }, { tagName: 'A' }, { tagName: 'SUMMARY' }]) {
    assert.equal(key('Enter', target), false)
  }
  assert.equal(key('ArrowRight', radio), false)
  assert.equal(key('Enter', undefined, true), false)
  assert.equal(key('c', { tagName: 'BUTTON', external: true }), false)
  assert.equal(key('ArrowRight', { tagName: 'DIV', external: true }), false)
  assert.deepEqual(attempts(), [])
  assert.equal(key('C'), true)
  assert.equal(key('Enter'), true)
  assert.equal(attempts().length, 1)
  assert.equal(attempts()[0].isCorrect, true)
})

test('question navigation reveals a scrolled-off question in the plugin without scrolling the host', async () => {
  const { page, main, key } = await practice()
  page.scrollTop = 540
  main.scrollTop = 300
  assert.equal(key('ArrowRight'), true)
  assert.equal(main.scrollTop, 0)
  assert.equal(main.getBoundingClientRect().top, page.getBoundingClientRect().top)
})
