import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

// No browser, storage, host or evaluation APIs are needed by this lab.
function lab(language = 'en') {
  const source = ['tlb-engine', 'tlb-locale', 'tlb-page'].map(name =>
    readFileSync(new URL('../client/src/' + name + '.js', import.meta.url), 'utf8')).join('\n')
  const cells = []
  let cursor
  function useState(initial) {
    const i = cursor++
    if (!(i in cells)) cells[i] = initial
    return [cells[i], value => { cells[i] = value }]
  }
  const { TlbPage, tlbEn, tlbZh } = vm.runInNewContext(source + '\n;({ TlbPage, tlbEn, tlbZh })', {
    h: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }), useState,
  })
  assert.deepEqual(Object.keys(tlbEn).sort(), Object.keys(tlbZh).sort())
  const messages = language === 'en' ? tlbEn : tlbZh
  function t(key, params = {}) {
    assert.ok(messages[key], key)
    return messages[key].replace(/\{(\w+)\}/g, (_, id) => {
      assert.ok(id in params, id)
      return params[id]
    })
  }
  const task = { goal: 'Address translation', source: 'Fixture', question: 'Explain.', hints: ['one', 'two'] }
  function render() {
    cursor = 0
    return TlbPage({ task, t })
  }
  function flatten(node) {
    return node?.type ? [node, ...node.children.flatMap(flatten)] : []
  }
  const get = id => flatten(render()).find(n => n.props.name === id || n.props['data-tlb'] === id)?.props
  const change = (name, value) => {
    assert.ok(!get(name).disabled, name)
    get(name).onChange({ target: { value } })
  }
  const click = id => {
    assert.ok(!get(id).disabled, id)
    get(id).onClick()
  }
  const text = () => JSON.stringify(render())
  return { get, change, click, text }
}

test('TLB requires a feasible prediction, replays a fault without changing the cache and locks predictions', () => {
  const { get, click, change, text } = lab()
  for (const input of ['', '1.0', '-1', '7', '2e0']) {
    change('prediction', input)
    assert.ok(get('next').disabled && get('run').disabled)
  }
  change('prediction', '1')
  assert.ok(!get('explanation'))
  for (let i = 0; i < 3; i++) click('next')
  assert.equal(get('trace')['data-action'], 'hit')
  const before = text()
  click('next')
  assert.equal(get('trace')['data-action'], 'fault')
  click('back')
  assert.equal(text(), before)
  for (let i = 0; i < 3; i++) click('back')
  assert.ok(get('back').disabled && get('prediction').disabled)
  click('run')
  assert.equal(get('comparison')['data-result'], 'correct')
  click('reset')
  assert.ok(!get('explanation'))
  assert.ok(get('run').disabled)
})

test('invalid or changed inputs interrupt runs and clear predictions, even for a shorter sequence', () => {
  const { get, change, click } = lab()
  change('prediction', '0')
  click('run')
  assert.equal(get('comparison')['data-result'], 'incorrect')
  change('explanation', 'Private')
  change('addresses', '256')
  assert.ok(get('addresses')['aria-invalid'])
  assert.ok(!get('trace') && !get('explanation') && get('run').disabled)
  change('addresses', '16')
  change('prediction', '0')
  click('next')
  assert.equal(get('trace')['data-physical'], 0)
  change('capacity', '1')
  assert.equal(get('prediction').value, '')
  assert.ok(get('run').disabled)
})

for (const language of ['zh', 'en']) {
  test(language + ' explanation precedes a fresh check, with no copy or persistence', () => {
    const { get, change, click, text } = lab(language)
    change('prediction', '1')
    click('run')
    change('explanation', '   ')
    assert.ok(get('challenge').disabled && !get('verify'))
    change('explanation', '<script>private</script>')
    click('challenge')
    assert.ok(get('verify').disabled)
    assert.doesNotMatch(text(), /181|dangerouslySetInnerHTML/)
    change('action', 'hit')
    change('physical', '256')
    assert.ok(get('verify').disabled)
    change('physical', '181')
    click('verify')
    assert.equal(get('feedback')['data-result'], 'correct')
    assert.ok(get('verify').disabled)
    click('back')
    click('run')
    assert.equal(get('feedback')['data-result'], 'correct')
    click('reset')
    assert.doesNotMatch(text(), /private|181/)
  })
}

test('the new question avoids exposed addresses and distinguishes a wrong lookup from a correct address', () => {
  const { get, change, click } = lab()
  change('addresses', '69')
  change('prediction', '0')
  click('run')
  change('explanation', 'Explain the offset')
  click('challenge')
  assert.notEqual(get('variant')['data-address'], 69)
  change('action', 'fault')
  click('verify')
  assert.equal(get('feedback')['data-result'], 'incorrect')
})

test('a nonresident verification page takes no physical address', () => {
  const { get, change, click } = lab()
  change('addresses', '69 86 103 120 137')
  change('prediction', '0')
  click('run')
  change('explanation', 'A page may be absent.')
  click('challenge')
  assert.equal(get('variant')['data-address'], 154)
  change('action', 'fault')
  assert.ok(!get('physical'))
  click('verify')
  assert.equal(get('feedback')['data-result'], 'correct')
})
