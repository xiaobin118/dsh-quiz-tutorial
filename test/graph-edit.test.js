import assert from 'node:assert/strict'
import test from 'node:test'
import { collectElements, loadClient, textContent } from './learning-helpers.mjs'

const tick = () => new Promise(resolve => setImmediate(resolve))
const key = 'dsh-teacher:curriculum:v1'

function mount({ language = 'en', locks, respond = data => data, extra = [] } = {}) {
  const course = { id: 'os', deckIds: ['one'] }
  const decks = [{ id: 'one', questions: [], knowledgeGraph: [
    { id: 'a' }, { id: 'b', prerequisites: ['a'] }, { id: 'c', prerequisites: ['missing'] },
    ...extra,
  ] }]
  const client = loadClient({ globals: { navigator: { locks } }, fetch: async () => {
    const data = await respond({ ok: true, courses: [course], decks })
    return { ok: data.ok, json: async () => data }
  } })
  const labels = client.run(language)
  const t = name => {
    assert.ok(labels[name], name)
    return labels[name]
  }
  let cursor, refreshed = 0
  const slots = []
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(value) {
      const i = cursor++
      if (!(i in slots)) slots[i] = value
      return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }]
    },
    useRef: current => react.useState({ current })[0],
    useLayoutEffect(fn, deps) {
      const i = cursor++
      if (deps && slots[i]?.deps?.every((value, j) => value === deps[j])) return
      slots[i]?.cleanup?.()
      slots[i] = { deps, cleanup: fn() }
    },
  }
  const ui = client.config.factory(name => name === 'react' ? react : { MarkdownText() {} })
  assert.equal(typeof ui.__test.GraphEdit, 'function')
  const read = () => client.callJson('readCurriculum', course.id).plan
  const props = { t, course, decks, point: 'b', onRefresh() { refreshed++ } }
  function render(changes) {
    Object.assign(props, changes)
    const stored = client.call('readCurriculum', props.course.id)
    const rows = client.call('buildKnowledgeGraph', props.decks).rows
    const index = client.call('buildRelationIndex', rows, stored.plan?.relations)
    cursor = 0
    return ui.__test.GraphEdit({ ...props, index, stored })
  }
  const find = (type, name) => collectElements(render(), n =>
    n.type === type && (type === 'button' ? textContent(n) === t('curriculum.' + name) : n.props.name === name))[0]
  const button = name => find('button', name)
  const choose = (name, value) => find('select', name).props.onChange({ target: { value } })
  const search = value => find('input', 'targetSearch').props.onChange({ target: { value } })
  const targets = () => collectElements(find('select', 'to'), n => n.type === 'option')
    .map(n => n.props.value).filter(Boolean)
  return { render, choose, button, read, search, targets, memory: client.memory, refreshed: () => refreshed,
    unmount: () => slots.forEach(slot => slot?.cleanup?.()) }
}

const large = [...Array.from({ length: 300 }, (_, i) => ({ id: 'topic' + i, label: 'Includes xyz' })),
  { id: 'xyz', label: 'Rare topic' }]

test('large graph limits options and finds exact IDs even beyond 75 matching labels', async () => {
  const m = mount({ extra: large })
  assert.equal(m.targets().length, 75)
  m.search(' RARE ')
  assert.deepEqual(m.targets(), ['xyz'])
  m.search(' XYZ ')
  assert.ok(m.targets().includes('xyz'))
  assert.ok(m.targets().length <= 76)
  m.choose('to', 'xyz')
  await m.button('link').props.onClick()
  assert.deepEqual(m.read().relations, [{ from: 'b', to: 'xyz', type: 'related' }])
})

test('a new search clears the selection and cancels pending authorization for the old target', async () => {
  let release
  const m = mount({ language: 'zh', extra: large,
    respond: data => new Promise(resolve => { release = () => resolve(data) }) })
  m.choose('to', 'a')
  const pending = m.button('link').props.onClick()
  m.search('no matching topic')
  assert.deepEqual(m.targets(), [])
  assert.ok(m.button('link').props.disabled)
  m.search('')
  assert.ok(m.button('link').props.disabled)
  release()
  await pending
  assert.equal(m.memory.stats.writes, 0)
  assert.equal(m.refreshed(), 0)
})

test('manual graph links keep direction, can be removed from either end and undo exactly once', async () => {
  const m = mount()
  const panel = m.render()
  assert.equal(panel.type, 'details')
  assert.ok(!panel.props.open)
  assert.deepEqual(collectElements(panel, n => n.type === 'option').map(n => n.props.value).filter(Boolean).sort(),
    ['a', 'c', 'composition', 'related'])
  assert.ok(m.button('link').props.disabled)
  m.choose('to', 'a')
  m.choose('kind', 'composition')
  await m.button('link').props.onClick()
  const expected = [{ from: 'b', to: 'a', type: 'composition' }]
  assert.deepEqual(m.read().relations, expected)
  m.render({ point: 'a' })
  assert.ok(m.button('link').props.disabled)
  await m.button('delete').props.onClick()
  assert.deepEqual(m.read().relations, [])
  await m.button('undo').props.onClick()
  assert.deepEqual(m.read().relations, expected)
  assert.ok(!m.button('undo') || m.button('undo').props.disabled)
  assert.equal(m.refreshed(), 3)
})

test('related links are symmetric, and a later plan with the same revision cannot be undone here', async () => {
  const m = mount({ language: 'zh' })
  m.choose('to', 'a')
  await m.button('link').props.onClick()
  assert.deepEqual(m.read().relations, [{ from: 'b', to: 'a', type: 'related' }])
  const plan = m.read()
  assert.ok(!m.button('undo').props.disabled)
  m.memory.seed(key, JSON.stringify({ schemaVersion: 1, plans: [{ ...plan, minutes: 60 }] }))
  assert.ok(!m.button('undo') || m.button('undo').props.disabled)
  m.render({ point: 'a' })
  m.choose('to', 'b')
  assert.ok(m.button('link').props.disabled)
})

test('course removal, changed deck, denied access and denied lock preserve the plan', async () => {
  for (const options of [
    { respond: data => ({ ...data, courses: [] }) },
    { respond: data => ({ ...data, decks: [] }) },
    { respond: () => ({ ok: false }) },
    { locks: { request() { throw new Error('denied') } } },
  ]) {
    const m = mount(options)
    m.choose('to', 'a')
    await m.button('link').props.onClick()
    assert.equal(m.memory.stats.writes, 0)
    assert.equal(m.refreshed(), 0)
    assert.equal(collectElements(m.render(), n => n.props.role === 'alert').length, 1)
  }
})

test('stored prerequisites and unrelated annotations cannot be deleted from the current topic', async () => {
  const m = mount()
  const plan = { ...m.read(), revision: 2, relations: [
    { type: 'prerequisite', from: 'a', to: 'b' },
    { type: 'related', from: 'a', to: 'c' },
    { type: 'related', from: 'missing', to: 'b' },
  ] }
  m.memory.seed(key, JSON.stringify({ schemaVersion: 1, plans: [plan] }))
  assert.equal(m.button('delete'), undefined)
  m.choose('to', 'c')
  m.choose('kind', 'prerequisite')
  assert.ok(m.button('link').props.disabled)
  await m.button('link').props.onClick()
  assert.deepEqual(m.read(), plan)
  assert.equal(m.memory.stats.writes, 0)
})

for (const notify of [false, true]) test('concurrent changes report a conflict with storage notification = ' + notify, async () => {
  let release
  const m = mount({ respond: data => new Promise(resolve => { release = () => resolve(data) }) })
  m.choose('to', 'c')
  const pending = m.button('link').props.onClick()
  const plan = { ...m.read(), revision: 1, minutes: 90 }
  m.memory.seed(key, JSON.stringify({ schemaVersion: 1, plans: [plan] }))
  if (notify) m.render()
  release()
  await pending
  assert.deepEqual(m.read(), plan)
  assert.equal(m.memory.stats.writes, 0)
  assert.equal(m.refreshed(), 0)
  assert.equal(collectElements(m.render(), n => n.props.role === 'alert').length, 1)
})

test('a pending edit is cancelled on point or course change, target removal or unmount, even inside the lock queue', async () => {
  for (const change of [
    m => m.render({ point: 'c' }),
    m => m.render({ course: { id: 'other', deckIds: [] } }),
    m => m.render({ decks: [] }),
    m => m.unmount(),
  ]) {
    let release
    const m = mount({ locks: { request: (_, write) => new Promise(resolve => { release = () => resolve(write()) }) } })
    m.choose('to', 'a')
    const pending = m.button('link').props.onClick()
    await tick()
    change(m)
    release()
    await pending
    assert.equal(m.memory.stats.writes, 0)
    assert.equal(m.refreshed(), 0)
  }
})
