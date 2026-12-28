import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = ['memory-locale', 'autonomy-locale', 'autonomy-page'].map(name =>
  readFileSync(new URL('../client/src/' + name + '.js', import.meta.url), 'utf8')).join('\n')

const selected = { enabled: true, scene: 'game', challenge: 'gentle', style: 'direct', minutes: 15, showProgress: false }
const snapshot = { courseId: 'os', ...selected, revision: 1, updatedAt: 10 }

function mount(language, profile = null) {
  const state = { data: { ok: true, profile }, accepted: false, writes: [], listeners: {}, effects: [] }
  const cells = []
  let cursor = 0
  function useState(initial) {
    const slot = cursor++
    if (!(slot in cells)) cells[slot] = typeof initial === 'function' ? initial() : initial
    return [cells[slot], next => { cells[slot] = typeof next === 'function' ? next(cells[slot]) : next }]
  }
  const api = vm.runInNewContext(source + '\n;({AutonomyPanel, autonomyEn, autonomyZh, memoryEn, memoryZh})', {
    h: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() }),
    useState, useRef: value => useState({ current: value })[0],
    useEffect(fn) {
      if (!cells[cursor++]) {
        cells[cursor - 1] = true
        state.effects.push(fn())
      }
    },
    window: {
      confirm: () => state.accepted,
      addEventListener(name, fn) { state.listeners[name] = fn },
      removeEventListener(name) { delete state.listeners[name] },
    },
    AUTONOMY_STORAGE_KEY: 'autonomy',
    readAutonomy(id) { assert.equal(id, 'os'); return state.data },
    async commitAutonomy(id, previous, fields, now) {
      state.writes.push(structuredClone({ id, previous, fields }))
      if (state.wait) await state.wait
      if (state.error) return { ok: false, error: state.error }
      state.data = { ok: true, profile: fields && {
        ...fields, courseId: id, revision: (previous?.revision ?? 0) + 1, updatedAt: now,
      } }
      return state.data
    },
  }, { contextCodeGeneration: { strings: false, wasm: false } })
  const labels = language === 'en' ? { ...api.memoryEn, ...api.autonomyEn } : { ...api.memoryZh, ...api.autonomyZh }
  function t(key) {
    assert.ok(Object.hasOwn(labels, key), 'missing ' + key)
    return labels[key]
  }
  const panel = api.AutonomyPanel({ t, course: { id: 'os' } })
  assert.equal(panel.props.key, 'os')
  function visit(element) {
    if (!element?.children) return []
    return [element, ...element.children.flatMap(visit)]
  }
  function get(name) {
    cursor = 0
    return visit(panel.type(panel.props)).find(node =>
      [node.props.name, node.props['data-autonomy'], node.props.role, node.type].includes(name))
  }
  const change = (name, value) => get(name).props.onChange({ target: { value, checked: value } })
  const submit = () => get('form').props.onSubmit({ preventDefault() {} })
  const click = name => get(name).props.onClick()
  return { get, change, submit, click, state, t }
}

for (const lang of ['en', 'zh']) {
  test(lang + ' preferences require an explicit save, support disabling and confirmed deletion', async () => {
    const { state, change, submit, click, get } = mount(lang)
    for (const [key, value] of Object.entries(selected)) change(key, key === 'minutes' ? String(value) : value)
    assert.equal(state.writes.length, 0)
    assert.equal(get('delete'), undefined)
    await submit()
    assert.deepEqual(state.writes[0], { id: 'os', previous: null, fields: selected })
    change('enabled', false)
    await submit()
    assert.deepEqual(state.writes[1].fields, { ...selected, enabled: false })
    assert.equal(get('showProgress').props.checked, false)
    assert.equal(get('scene').props.value, 'game')
    await click('delete')
    assert.equal(state.writes.length, 2)
    state.accepted = true
    await click('delete')
    assert.equal(state.writes[2].fields, null)
    assert.equal(state.data.profile, null)
    assert.equal(get('scene').props.value, 'plain')
  })
}

test('out of range budgets and overlapping saves cannot create extra writes', async () => {
  const { change, submit, state, get } = mount('en', snapshot)
  for (const value of ['', '4', '481', '4.99']) {
    change('minutes', value)
    assert.ok(get('save').props.disabled)
    await submit()
  }
  assert.equal(state.writes.length, 0)
  change('minutes', '5')
  let release
  state.wait = new Promise(resolve => { release = resolve })
  const first = submit()
  await submit()
  assert.equal(state.writes.length, 1)
  assert.equal(get('delete').props.disabled, true)
  release()
  await first
  change('minutes', '480')
  await submit()
  assert.equal(state.data.profile.minutes, 480)
})

test('conflicting or unknown data cannot be overwritten, failed saves keep edits', async () => {
  const { change, submit, state, get, click, t } = mount('zh', snapshot)
  change('scene', 'math')
  state.error = 'quota'
  await submit()
  assert.equal(get('scene').props.value, 'math')
  assert.ok(get('alert').children.includes(t('memory.quota')))
  state.listeners.storage({ key: 'unrelated' })
  assert.equal(get('scene').props.value, 'math')
  state.listeners.storage({ key: 'autonomy' })
  assert.equal(get('form'), undefined)
  state.data = { ok: false, error: 'unsupported' }
  click('reload')
  assert.equal(get('delete'), undefined)
  assert.ok(get('alert').children.includes(t('memory.unsupported')))
  state.data = { ok: true, profile: null }
  click('reload')
  assert.equal(get('scene').props.value, 'plain')
  assert.equal(state.writes.length, 1)
  state.effects[0]()
  assert.equal(state.listeners.storage, undefined)
})

test('a cross-tab conflict during a queued save cannot restore stale controls on completion', async () => {
  const { get, change, state, submit, click } = mount('en', snapshot)
  let release
  state.wait = new Promise(resolve => { release = resolve })
  change('style', 'socratic')
  const queued = submit()
  state.listeners.storage({ key: null })
  assert.equal(get('reload').props.disabled, true)
  assert.equal(get('form'), undefined)
  release()
  await queued
  assert.equal(get('form'), undefined)
  assert.equal(get('reload').props.disabled, false)
  state.data = { ok: true, profile: snapshot }
  click('reload')
  assert.equal(get('style').props.value, 'direct')
})
