import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = ['coding-locale', 'coding-page'].map(name =>
  readFileSync(new URL('../client/src/' + name + '.js', import.meta.url), 'utf8')).join('\n')

// No storage, Host, shell, network, or dynamic code execution in this harness.
function mount(language = 'en', writeText) {
  const cells = []
  let cursor = 0
  const useState = initial => {
    const slot = cursor++
    if (!(slot in cells)) cells[slot] = initial
    return [cells[slot], next => { cells[slot] = next }]
  }
  const { CodingPage, codingEn, codingZh } = vm.runInNewContext(source + '\n;({CodingPage,codingEn,codingZh})', {
    h: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }),
    useState, useRef: value => useState({ current: value })[0],
    navigator: { clipboard: { writeText } },
  }, { contextCodeGeneration: { strings: false, wasm: false } })
  const labels = language === 'en' ? codingEn : codingZh
  const t = key => {
    assert.ok(Object.hasOwn(labels, key), 'missing ' + key)
    return labels[key]
  }
  const task = { goal: 'Private task', source: 'Private source', question: 'Private question' }
  const render = () => { cursor = 0; return CodingPage({ task, t }) }
  function visit(node) {
    if (!node?.children) return []
    assert.equal('dangerouslySetInnerHTML' in node.props, false)
    return [node, ...node.children.flatMap(visit)]
  }
  const all = type => visit(render()).filter(node => node.type === type)
  const control = id => visit(render()).find(node => node.props['data-coding'] === id)
  const change = (type, value) => all(type)[0].props.onChange({ target: { value } })
  const submit = () => all('form')[0].props.onSubmit({ preventDefault() {} })
  return { all, control, change, submit, t, text: () => JSON.stringify(render()) }
}

test('explicit copy writes only fixed starter, boundary examples and command', async () => {
  for (const lang of ['en', 'zh']) {
    const copied = []
    const { text, control, change } = mount(lang, async code => copied.push(code))
    change('textarea', 'Private answer')
    for (const part of ['Private task', 'Private source', 'Private question']) assert.ok(text().includes(part))
    assert.equal(copied.length, 0)
    for (const id of ['starter', 'tests', 'command']) await control(id).props.onClick()
    const [starter, tests, command] = copied
    assert.match(starter, /export function translate\(address, table\)/)
    assert.match(starter, /TODO/)
    assert.match(tests, /from '\.\/translate\.mjs'/)
    assert.equal(command, 'node --test translate.test.mjs')
    assert.doesNotMatch(copied.join(' '), /Private|node:(fs|net|child_process)|fetch\(/)
    // Check the examples as plain data. Never evaluate a submitted implementation.
    const table = JSON.parse(tests.match(/const table = (\[.*\])/)[1])
    assert.equal(table.length, 16)
    const pairs = JSON.parse(tests.match(/const examples = (\[.*\])/)[1])
    assert.deepEqual(pairs.map(([address]) => address), [0, 15, 16, 31, 32, 255])
    assert.ok(pairs.some(([, expected]) => expected === null))
    assert.ok(pairs.some(([, expected]) => expected === 0))
    for (const [address, expected] of pairs) {
      const frame = table[address >> 4]
      assert.equal(expected, frame === null ? null : (frame << 4) | (address & 15))
    }
  }
})

test('a denied clipboard keeps code selectable and stale writes cannot replace later feedback', async () => {
  let reject
  const { control, t, text } = mount('en', code => code.includes('TODO')
    ? new Promise((_, fail) => { reject = fail }) : Promise.resolve())
  const first = control('starter').props.onClick()
  await control('command').props.onClick()
  reject(new Error('Private denial'))
  await first
  assert.ok(text().includes(t('coding.copied')))
  assert.doesNotMatch(text(), /Private denial/)
  const blocked = mount('zh')
  await blocked.control('starter').props.onClick()
  assert.ok(blocked.text().includes(blocked.t('coding.manual')))
  assert.match(blocked.text(), /TODO/)
})

test('hints are progressive and self-reports require a bounded explanation, reset on edit or leave', () => {
  for (const lang of ['zh', 'en']) {
    const { control, change, submit, text, t, all } = mount(lang)
    for (let i = 1; i <= 3; i++) {
      assert.ok(!text().includes(t('coding.hint' + i)))
      control('hint').props.onClick()
      assert.ok(text().includes(t('coding.hint' + i)))
    }
    assert.ok(control('hint').props.disabled)
    const answer = '<img src=x onerror=alert(1)>'
    change('textarea', answer)
    for (const value of ['', 'graded']) {
      change('select', value)
      submit()
      assert.ok(!control('report'))
    }
    change('select', 'pass')
    for (const explanation of ['  ', 'x'.repeat(361)]) {
      change('textarea', explanation)
      submit()
      assert.ok(!control('report'))
    }
    change('textarea', answer)
    for (const value of ['pass', 'fail', 'blocked']) {
      change('select', value)
      assert.ok(!control('report'))
      submit()
      const report = JSON.stringify(control('report'))
      assert.ok(report.includes(t('coding.self')))
      assert.ok(report.includes(t('coding.' + value)))
      assert.ok(report.includes(answer))
      assert.equal(all('img').length, 0)
    }
    assert.ok(!mount(lang).text().includes(answer))
    control('reset').props.onClick()
    assert.ok(!control('report'))
    assert.ok(!text().includes(answer))
    assert.ok(!text().includes(t('coding.hint1')))
  }
})
