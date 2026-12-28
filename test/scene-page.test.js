import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

// No localStorage, clipboard, Host, timer, navigation or network APIs.
function practice(language = 'en') {
  const code = ['scene-locale', 'scene-page'].map(file =>
    readFileSync(new URL('../client/src/' + file + '.js', import.meta.url), 'utf8')).join('\n')
  const slots = []
  let cursor = 0
  const { ScenePractice, supportsScene, sceneZh, sceneEn } = vm.runInNewContext(
    code + '\n;({ScenePractice, supportsScene, sceneZh, sceneEn})', {
      h(type, props, ...children) { return { type, props: props || {}, children: children.flat() } },
      useState(initial) {
        const i = cursor++
        if (!(i in slots)) slots[i] = initial
        return [slots[i], value => { slots[i] = value }]
      },
    })
  assert.deepEqual(Object.keys(sceneZh).sort(), Object.keys(sceneEn).sort())
  function t(key) {
    const text = (language === 'en' ? sceneEn : sceneZh)[key]
    assert.ok(text, key)
    return text
  }
  function render(skill, scene) {
    cursor = 0
    return ScenePractice({ t, skill, scene })
  }
  function nodes(root) {
    return root?.type ? [root, ...root.children.flatMap(nodes)] : []
  }
  function mount(skill, scene) {
    const get = key => nodes(render(skill, scene)).find(n =>
      n.props['data-scene'] === key || n.props.name === 'scene-' + key)
    const click = key => {
      assert.ok(!get(key).props.disabled)
      get(key).props.onClick()
    }
    const choose = (key, value) => get(key).props.onChange({ target: { value } })
    return { get, click, choose }
  }
  return { render, supportsScene, mount }
}

test('practice requires an exact supported topic and a declared scene', () => {
  const { render, supportsScene } = practice()
  for (const key of [null, 'constructor', 'toString', 'os.not-mutex', 'gqa.other', ['mutex'], '']) {
    assert.equal(supportsScene(key), false)
    assert.equal(render(key, 'os'), null)
  }
  for (const scene of ['plain', null, '', 'game.v2', 'constructor', ['math']]) {
    assert.equal(render('os.mutex', scene), null)
  }
  for (const key of ['os.mutex', 'mutex', 'attention.gqa', 'gqa']) {
    assert.ok(supportsScene(key))
    assert.equal(render(key, 'math').type, 'details')
  }
})

for (const language of ['zh', 'en']) {
  for (const [skill, correct] of [['os.mutex', '1'], ['attention.gqa', '4']]) {
    test(language + ' ' + skill + ' changes only the setting and retains one answer across versions', () => {
      const contexts = new Set()
      for (const scene of ['os', 'game', 'llm', 'math']) {
        const { get, click, choose } = practice(language).mount(skill, scene)
        const question = () => get('question').children
        const options = () => get('answer').children
        const before = [question(), options()]
        assert.equal(get('check').props.disabled, true)
        assert.equal(get('result'), undefined)
        assert.ok(options().some(option => option.props.value === correct && option.children[0] === correct))
        choose('answer', correct)
        click('context')
        const context = get('setting').children.join('')
        contexts.add(context)
        assert.deepEqual([question(), options()], before)
        assert.equal(get('answer').props.value, correct)
        click('check')
        assert.equal(get('result').props['data-result'], 'correct')
        click('standard')
        assert.notEqual(get('setting').children.join(''), context)
        assert.equal(get('result').props['data-result'], 'correct')
        assert.equal(get('check').props.disabled, true)
        assert.equal(get('answer').props.disabled, true)
      }
      assert.equal(contexts.size, 4)
    })
  }
}

test('a wrong answer and optional self-reports can all be cleared', () => {
  const { get, click, choose } = practice().mount('mutex', 'game')
  choose('answer', '0')
  click('check')
  assert.equal(get('result').props['data-result'], 'incorrect')
  choose('preference', 'context')
  choose('continue', 'no')
  assert.equal(get('preference').props.value, 'context')
  assert.equal(get('continue').props.value, 'no')
  assert.equal(get('result').props['data-result'], 'incorrect')
  click('reset')
  for (const id of ['answer', 'preference', 'continue']) assert.equal(get(id).props.value, '')
  assert.equal(get('result'), undefined)
  assert.equal(get('check').props.disabled, true)
})
