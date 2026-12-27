import assert from 'node:assert/strict'
import test from 'node:test'
import { loadClient, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

// Drive the shipped handler through the real page effects, without a DOM library.
async function practice() {
  const deck = sampleDeck({ questions: [
    sampleQuestion({ answer: undefined, answers: [0, 1, 2] }), sampleQuestion({ id: 'q2' }),
  ] })
  const handlers = new Map()
  const client = loadClient({
    fetch: async () => ({ ok: true, json: async () => ({ decks: [deck] }) }),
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
  const props = { t: key => key, onBack() {} }
  function render() {
    cursor = 0
    ui.QuizPage(props)
    for (const run of effects.splice(0)) run()
  }
  render()
  await new Promise(resolve => setImmediate(resolve))
  render()
  function key(key, target = body, isComposing = false) {
    let prevented = false
    handlers.get('keydown')({ key, target, isComposing, preventDefault() { prevented = true } })
    render()
    return prevented
  }
  return { page, main, key, attempts: () => client.callJson('readHistory').attempts }
}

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
