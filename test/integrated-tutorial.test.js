import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  collectElements, hasRawHtmlProp, HISTORY_KEY, loadClient, NOW, sampleDeck, sampleQuestion, textContent,
} from './learning-helpers.mjs'

const settle = () => new Promise(resolve => setImmediate(resolve))
const privateText = '<img src=x> PRIVATE PASSAGE'
const sha = 'a'.repeat(64)

async function mount(language, save = false) {
  const course = { id: 'os', title: 'Systems', deckIds: ['deck-a'], materials: [{ id: 'book' }] }
  const decks = [sampleDeck({ questions: [sampleQuestion({ knowledgeIds: ['os.tlb'], variant: { type: 'transfer' } })] })]
  const response = { ok: true, startLine: 1, endLine: 1, totalLines: 3, sha256: sha, stale: false, text: privateText }
  const slots = []
  let cursor = 0
  const effects = []
  const latest = { ok: true, courses: [course], decks }
  const calls = []
  const copies = []
  function useState(initial) {
    const i = cursor++
    if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
    return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }]
  }
  const client = loadClient({
    fetch: async (url, options) => {
      calls.push({ url, body: options.body })
      return { ok: true, json: async () => url.endsWith('citation') ? response : latest }
    },
    globals: {
      FormData: Map, navigator: { clipboard: { writeText: text => copies.push(text) } },
      h: (type, props, ...children) => ({ type, props: props || {}, children }),
      useState, useRef: value => useState(() => ({ current: value }))[0], useMemo: fn => fn(),
      useEffect(fn) { if (!slots[cursor++]) { slots[cursor - 1] = true; effects.push(fn) } },
      LabPage() {}, QuizPage() {}, TeacherIcon() {}, ChevronIcon() {},
    },
  })
  const Page = client.run(readFileSync(new URL('../client/src/tutorial-page.js', import.meta.url), 'utf8') + '\nTutorialPage')
  const labels = client.run(language)
  const t = (key, args = {}) => {
    assert.equal(typeof labels[key], 'string', key)
    return labels[key].replace(/\{(\w+)\}/g, (_, name) => args[name])
  }
  function render() {
    cursor = 0
    const tree = Page({ t, course, decks, objective: { materialId: 'book' } })
    for (const fn of effects.splice(0)) fn()
    return tree
  }
  const get = predicate => collectElements(render(), predicate)[0]?.props
  const click = async id => {
    const button = get(n => n.props['data-action'] === id)
    assert.ok(button && !button.disabled, id)
    button.onClick()
    await settle()
  }
  render()
  await settle()
  get(n => n.type === 'form').onSubmit({ preventDefault() {}, currentTarget: [
    ['topic', 'os.tlb'], ['goal', 'Translate'], ['startLine', '1'], ['endLine', '1'], ...(save ? [['save', 'on']] : []),
  ] })
  await settle()
  return { click, get, render, calls, copies, response, latest, memory: client.memory, t }
}

test('TLB lessons distinguish a cold miss, a resident frame and a page fault in both languages', () => {
  const { callJson } = loadClient()
  for (const id of ['os.tlb', 'vm.tlb', 'tlb']) {
    const s = callJson('startTutorial', {
      sessionId: 'tut-test', courseId: 'os', goal: 'Explain', topicKnowledgeIds: [id], materialRefs: [],
    }, NOW).session
    assert.equal(callJson('tutorialLessonTopic', s), 'tlb')
    for (const english of [false, true]) {
      const text = type => callJson('tutorialLesson',
        callJson('advanceTutorial', s, { type, revision: 1 }, NOW).session, english)
      assert.match(text('explain'), /TLB/)
      assert.match(text('counterexample'), english ? /fault/i : /缺页/)
      assert.match(text('example'), /16/)
      assert.notEqual(text('verify'), text('ask'))
    }
  }
})

test('the learner opens a verified excerpt explicitly and it cannot enter the request, log or stale view', async () => {
  for (const language of ['zh', 'en']) {
    const { click, get, render, calls, copies, response, memory, t } = await mount(language, true)
    await click('explain')
    assert.ok(!textContent(render()).includes(privateText))
    await click('readSource')
    assert.ok(textContent(render()).includes(privateText))
    assert.equal(hasRawHtmlProp(render()), false)
    await click('send')
    await click('copy')
    assert.equal(copies.length, 1)
    assert.doesNotMatch(JSON.stringify({ calls, copies, stored: memory.dump() }), /PRIVATE PASSAGE/)
    await click('readSource')
    response.sha256 = 'b'.repeat(64)
    await click('copy')
    assert.equal(copies.length, 1)
    assert.ok(!textContent(render()).includes(privateText))
    assert.ok(textContent(render()).includes(t('tutorial.source')))
    assert.equal(get(n => n.props['data-action'] === 'copy'), undefined)
    assert.equal(memory.peek(HISTORY_KEY), null)
  }
})

test('an embedded lab preserves a temporary lesson and never grants Quiz credit', async () => {
  const { click, get, render, memory, t } = await mount('en')
  await click('explain')
  const before = get(n => n.props['data-revision'])
  await click('lab')
  assert.equal(get(n => n.type?.name === 'LabPage').objective.knowledgeId, 'os.tlb')
  await click('backToLesson')
  assert.equal(get(n => n.props['data-revision'])['data-session-id'], before['data-session-id'])
  assert.ok(textContent(render()).includes(t('tutorial.afterLab')))
  await click('verify')
  await click('quiz')
  assert.equal(get(n => n.type?.name === 'QuizPage').verificationTopic, 'os.tlb')
  assert.deepEqual(memory.dump(), {})
})

test('a stale source on lab return is surfaced before independent verification', async () => {
  const { click, get, render, response, t } = await mount('zh')
  await click('explain')
  await click('readSource')
  await click('lab')
  response.stale = true
  await click('backToLesson')
  assert.ok(textContent(render()).includes(t('tutorial.source')))
  assert.ok(!textContent(render()).includes(privateText))
  await click('verify')
  assert.equal(get(n => n.props['data-action'] === 'quiz'), undefined)
})

test('a deck reassigned during the lab is absent from verification on return', async () => {
  const { click, get, latest } = await mount('en')
  await click('lab')
  latest.courses = [{ ...latest.courses[0], deckIds: [] }]
  await click('backToLesson')
  await click('verify')
  assert.equal(get(n => n.props['data-action'] === 'quiz'), undefined)
})

test('invalid source content cannot remain visible after a new read', async () => {
  const { click, render, response, t } = await mount('en')
  for (const text of [null, 'bad\nextra', '字'.repeat(25000)]) {
    response.text = privateText
    await click('readSource')
    assert.ok(textContent(render()).includes(privateText))
    response.text = text
    await click('readSource')
    assert.ok(!textContent(render()).includes(privateText))
    assert.ok(textContent(render()).includes(t('tutorial.source')))
  }
})
