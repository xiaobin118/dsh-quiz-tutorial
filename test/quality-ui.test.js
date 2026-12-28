/** Exercise the shipped page and its nested feedback and review components. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HISTORY_KEY, LEGACY_STATE_KEY, collectElements, deepFreeze, hasRawHtmlProp, loadClient,
  memoryStorage, sampleDeck, textContent,
} from './learning-helpers.mjs'

const components = (tree, name) => collectElements(tree, node => node.type?.name === name)
const buttons = tree => collectElements(tree, node => node.type === 'button')
const button = (tree, label) => buttons(tree).find(node => textContent(node) === label)

function mount(language, answered = true, globals = {}, withEffects = false) {
  const memory = memoryStorage()
  const deck = sampleDeck()
  memory.seed(LEGACY_STATE_KEY, JSON.stringify({
    v: 2, view: 'practice', deckId: deck.id, qi: 0,
    answers: answered ? { [deck.id]: { q1: 0 } } : {},
  }))
  const client = loadClient({ memory, globals: {
    AbortController, addEventListener() {}, removeEventListener() {}, ...globals,
  }, fetch: () => new Promise(() => {}) })
  const labels = client.run(language)
  const t = (key, args = {}) => {
    assert.equal(typeof labels[key], 'string', 'missing ' + language + ' label ' + key)
    return labels[key].replace(/\{(\w+)\}/g, (_, name) => String(args[name]))
  }

  // Keep state per mounted component and supply the post-fetch snapshot.
  const stores = new Map()
  let slots, cursor
  const effects = []
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Fragment: 'Fragment',
    useEffect(effect, deps) {
      if (!withEffects) return
      const i = cursor++
      const previous = slots[i]
      if (deps && previous && deps.every((value, k) => Object.is(value, previous[k]))) return
      slots[i] = deps
      effects.push(effect)
    },
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useRef: value => react.useState(() => ({ current: value }))[0],
    useState(initial) {
      const state = slots
      const i = cursor++
      if (!(i in state)) {
        const value = typeof initial === 'function' ? initial() : initial
        state[i] = value?.status === 'loading' && Array.isArray(value.decks)
          ? { status: 'ready', decks: [deck], errors: [] } : value
      }
      return [state[i], next => {
        state[i] = typeof next === 'function' ? next(state[i]) : next
      }]
    },
  }
  const ui = client.config.factory(name => {
    if (name === 'react') return react
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return { MarkdownText() {} }
    throw new Error(name)
  }).__test
  function render(component, props) {
    if (!stores.has(component)) stores.set(component, [])
    slots = stores.get(component)
    cursor = 0
    const tree = component(props)
    for (const effect of effects.splice(0)) effect()
    return tree
  }
  const page = () => render(ui.QuizPage, { t, onBack() {} })
  const nested = node => render(node.type, node.props)
  const feedback = () => nested(components(page(), 'ItemFeedback')[0])
  const dashboard = quality => render(ui.LearningDashboard, { t, quality, decks: [deck], attempts: [] })
  const panel = quality => nested(components(dashboard(quality), 'ItemQualityPanel')[0])
  return { memory, client, t, page, feedback, dashboard, panel, nested }
}

test('feedback follows submission, updates and resets without writing a new attempt', () => {
  for (const language of ['zh', 'en']) {
    assert.equal(components(mount(language, false).page(), 'ItemFeedback').length, 0)
    const { memory, client, t, page, feedback } = mount(language)
    assert.equal(button(feedback(), t('quality.reset')).props.disabled, true)
    assert.equal(memory.stats.writes, 0)
    for (const rating of ['unclear', 'incorrect', 'ambiguous', 'clear', 'reset']) {
      const action = button(feedback(), t('quality.' + rating))
      assert.equal(action.props.type, 'button')
      action.props.onClick()
      assert.ok(textContent(page()).includes(t('quality.saved')))
      const selected = buttons(feedback()).filter(node => node.props['aria-pressed'])
      assert.deepEqual(selected.map(textContent), rating === 'reset' ? [] : [t('quality.' + rating)])
      const history = client.callJson('readHistory', memory.storage)
      assert.equal(history.attempts.length, 0)
      assert.equal(history.events.at(-1).payload.rating, rating)
      assert.equal(components(page(), 'ConfidencePicker')[0].props.disabled, true)
    }
    assert.equal(button(feedback(), t('quality.reset')).props.disabled, true)
  }
})

test('failed writes keep the prior rating and show an alert in the practice page', () => {
  const { memory, t, page, feedback } = mount('en')
  button(feedback(), t('quality.clear')).props.onClick()
  const saved = memory.peek(HISTORY_KEY)
  memory.failures.write = true
  button(feedback(), t('quality.ambiguous')).props.onClick()
  assert.equal(memory.peek(HISTORY_KEY), saved)
  assert.equal(button(feedback(), t('quality.clear')).props['aria-pressed'], true)
  assert.ok(!textContent(page()).includes(t('quality.saved')))
  const alerts = collectElements(page(), node => node.props?.role === 'alert')
  assert.ok(alerts.some(node => textContent(node).includes(t('quality.failed'))))
})

test('a rating survives navigation to the dashboard even if no attempts remain', () => {
  const { memory, t, page, feedback, nested } = mount('zh')
  button(feedback(), t('quality.incorrect')).props.onClick()
  const saved = memory.peek(HISTORY_KEY)
  button(page(), t('recommend.title')).props.onClick()
  const element = components(page(), 'LearningDashboard')[0]
  const [rating] = JSON.parse(saved).events
  assert.ok(element.props.excludedKeys.has(JSON.stringify([rating.payload.deckId, rating.payload.questionId])))
  const dashboard = nested(element)
  const panel = nested(components(dashboard, 'ItemQualityPanel')[0])
  assert.ok(textContent(panel).includes(t('quality.incorrect')))
  assert.ok(textContent(panel).includes(t('quality.counts', { rated: 1, flagged: 1 })))
  assert.equal(button(dashboard, t('analytics.clearHistory', { n: 0 })).props.disabled, false)
  assert.equal(memory.peek(HISTORY_KEY), saved)
})

test('quality panel opens on demand, pages through observed items and never names an option', () => {
  for (const language of ['zh', 'en']) {
    const { memory, t, panel, dashboard } = mount(language)
    const rows = Array.from({ length: 7 }, (_, i) => ({
      deckId: 'os', deckTitle: '<img src=x> OS', questionId: 'secret-id-' + i,
      number: i + 1, rating: i === 0 ? 'unclear' : null,
      attemptCount: i === 6 ? 0 : 3, independentCount: 1, correctCount: 0,
      distractors: [{ index: 91, count: 2 }],
      flags: i === 0 ? ['unclear', 'repeated-distractor'] : [],
    }))
    const quality = deepFreeze({ rows, flaggedCount: 1, ratedCount: 1 })
    assert.equal(components(dashboard(undefined), 'ItemQualityPanel').length, 0)
    const first = panel(quality)
    assert.equal(first.type, 'details')
    assert.ok(!first.props.open)
    assert.equal(collectElements(first, node => node.type === 'li').length, 5)
    assert.ok(textContent(first).includes(t('quality.limits')))
    assert.ok(textContent(first).includes(t('quality.repeated', { n: 2 })))
    assert.ok(textContent(first).includes(t('quality.counts', { rated: 1, flagged: 1 })))
    assert.equal(hasRawHtmlProp(first), false)
    assert.doesNotMatch(JSON.stringify(first), /secret-id-|91/)
    button(first, t('review.more')).props.onClick()
    const last = panel(quality)
    assert.equal(collectElements(last, node => node.type === 'li').length, 1)
    assert.ok(textContent(last).includes(t('quality.question', { n: 6 })))
    assert.equal(button(last, t('review.more')).props.disabled, true)
    assert.ok(textContent(panel({ rows: [], ratedCount: 0, flaggedCount: 0 })).includes(t('quality.empty')))
    assert.equal(memory.stats.writes, 0)
  }
})

test('a queued first submission cannot consume the next retry', async () => {
  const pending = []
  const locks = { request: (_, work) => new Promise(resolve => pending.push(() => resolve(work()))) }
  const { client, page, memory } = mount('en', false, { navigator: { locks } })
  const pick = () => components(page(), 'OptionButton')[0].props.onPick(0)
  pick()
  components(page(), 'Solution')[0].props.onRetry()
  pending.shift()()
  await new Promise(resolve => setImmediate(resolve))
  pick()
  pending.shift()()
  await new Promise(resolve => setImmediate(resolve))
  const { attempts } = client.callJson('readHistory', memory.storage)
  assert.deepEqual(attempts.map(a => [a.attemptNumber, a.mode]), [[1, 'practice'], [2, 'retry']])
})

const alerts = tree => collectElements(tree, node => node.props?.role === 'alert').map(textContent).join(' ')

test('Quiz never repairs malformed or future progress by opening it or answering', () => {
  const deck = sampleDeck()
  deck.questions[0].knowledgeIds = ['mutex']
  deck.questions[0].variant = { type: 'transfer' }
  for (const raw of ['[]', '{', '', 'null', '{"v":99}', '{"v":"future"}', '{"answers":[]}',
    '{"answers":{"deck-a":[]}}', '{"mistakes":"a"}', '{"mistakes":null}', '{"answers":null}']) {
    const { memory, client, page } = mount('zh', false, {}, true)
    memory.seed(LEGACY_STATE_KEY, raw)
    page()
    assert.equal(memory.peek(LEGACY_STATE_KEY), raw)
    assert.equal(client.callJson('teacherPlan', [deck], null).target, null)
    assert.ok(alerts(page()))
    components(page(), 'OptionButton')[1].props.onPick(1)
    page()
    assert.equal(memory.peek(LEGACY_STATE_KEY), raw)
    assert.equal(client.callJson('readHistory', memory.storage).attempts.length, 1)
  }
})

test('failed progress is visible even after history succeeds and retry rebases unsaved edits', () => {
  for (const language of ['en', 'zh']) {
    const { memory, client, page, t } = mount(language, false, {}, true)
    const option = components(page(), 'OptionButton')[1]
    const before = memory.peek(LEGACY_STATE_KEY)
    option.props.onPick(1)
    memory.failures.quota = true
    page()
    assert.equal(client.callJson('readHistory', memory.storage).attempts.length, 1)
    assert.equal(memory.peek(LEGACY_STATE_KEY), before)
    assert.ok(alerts(page()).includes(t('quiz.progressFailed')))
    memory.failures.quota = false
    memory.seed(LEGACY_STATE_KEY, JSON.stringify({ v: 1, answers: { other: { q2: [0, 2] } }, custom: 1 }))
    button(page(), t('quiz.retrySave')).props.onClick()
    page()
    assert.equal(alerts(page()), '')
    const saved = JSON.parse(memory.peek(LEGACY_STATE_KEY))
    assert.deepEqual(saved.answers, { other: { q2: [0, 2] }, 'deck-a': { q1: 1 } })
    assert.equal(saved.custom, 1)
    assert.equal(saved.mistakes['deck-a::q1'].wrong, 1)
    assert.equal(client.callJson('readHistory', memory.storage).attempts.length, 1)
  }
})

test('denied lock never falls back to an uncontrolled progress write and retry checks latest bytes', async () => {
  let denied = true
  const locks = { request: async (_, write) => {
    if (denied) throw new Error('disabled')
    memory.seed(LEGACY_STATE_KEY, '{"v":2,"answers":[]}')
    return write()
  } }
  const { memory, t, page } = mount('en', false, { navigator: { locks } }, true)
  const before = memory.peek(LEGACY_STATE_KEY)
  page()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(memory.peek(LEGACY_STATE_KEY), before)
  assert.ok(alerts(page()).includes(t('quiz.progressFailed')))
  denied = false
  button(page(), t('quiz.retrySave')).props.onClick()
  page()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(memory.peek(LEGACY_STATE_KEY), '{"v":2,"answers":[]}')
  assert.ok(alerts(page()).includes(t('quiz.progressProtected')))
})

test('unsupported progress cannot prefill an answer or block temporary practice', () => {
  const { memory, page, client, t } = mount('zh', false, {}, true)
  const raw = JSON.stringify({ v: 99, answers: { 'deck-a': { q1: 0 } } })
  memory.seed(LEGACY_STATE_KEY, raw)
  assert.equal(components(page(), 'Solution')[0].props.picked, null)
  assert.ok(alerts(page()).includes(t('quiz.progressProtected')))
  components(page(), 'OptionButton')[1].props.onPick(1)
  assert.equal(components(page(), 'Solution')[0].props.picked, 1)
  assert.equal(client.callJson('readHistory', memory.storage).attempts.length, 1)
  assert.equal(memory.peek(LEGACY_STATE_KEY), raw)
})

test('malformed answer leaves stop both Teacher projections and Quiz restoration', () => {
  for (const q1 of [{ pick: [0] }, null, '1', -1, 0.5, [], [1, 1], [-1, 2], [0.5], [0, '1']]) {
    const { memory, client, page, t } = mount('en', false, {}, true)
    const progress = { v: 2, answers: { 'deck-a': { q1 } }, view: 'mistakes' }
    const raw = JSON.stringify(progress)
    memory.seed(LEGACY_STATE_KEY, raw)
    assert.equal(client.callJson('validQuizProgress', progress, [sampleDeck()]), false, raw)
    assert.equal(components(page(), 'Solution')[0].props.picked, null)
    assert.ok(alerts(page()).includes(t('quiz.progressProtected')))
    assert.equal(memory.peek(LEGACY_STATE_KEY), raw)
  }
})

test('legacy single and multiple answers survive restoration in their original shape', () => {
  for (const [v, q1] of [[undefined, 0], [1, [0]], [2, [2, 0]]]) {
    const { memory, page } = mount('en', false, {}, true)
    const answers = { 'deck-a': { q1 } }
    memory.seed(LEGACY_STATE_KEY, JSON.stringify({ v, answers }))
    assert.deepEqual(structuredClone(components(page(), 'Solution')[0].props.picked), q1)
    assert.equal(alerts(page()), '')
    assert.deepEqual(JSON.parse(memory.peek(LEGACY_STATE_KEY)).answers, answers)
  }
})
