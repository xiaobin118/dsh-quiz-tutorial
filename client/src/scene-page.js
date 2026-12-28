function supportsScene(skill) {
  return ['os.mutex', 'mutex', 'attention.gqa', 'gqa'].includes(skill)
}

// The policy panel keys this temporary exercise by course and objective.
// Both settings use the same question, answer and check.
function ScenePractice({ t, skill, scene }) {
  const [context, setContext] = useState(false)
  const [answer, setAnswer] = useState('')
  const [checked, setChecked] = useState(false)
  const [preference, setPreference] = useState('')
  const [more, setMore] = useState('')
  if (!supportsScene(skill) || !['os', 'game', 'llm', 'math'].includes(scene)) return null

  const tr = key => t('scene.' + key)
  const topic = skill === 'mutex' || skill === 'os.mutex' ? 'mutex.' : 'gqa.'
  const outcome = answer === (topic === 'mutex.' ? '1' : '4') ? 'correct' : 'incorrect'
  function reset() {
    setContext(false)
    setAnswer('')
    setChecked(false)
    setPreference('')
    setMore('')
  }
  function toggle(key, active) {
    return h('button', { type: 'button', 'data-scene': key, 'aria-pressed': active,
      onClick: () => setContext(key === 'context') }, tr(key))
  }
  function field(key, current, update, choices) {
    const quiz = key === 'answer'
    return h('label', null, tr(key),
      h('select', { name: 'scene-' + key, value: current, disabled: quiz && checked,
        onChange: e => update(e.target.value) },
      h('option', { value: '' }, tr(quiz ? 'choose' : 'skip')),
      choices.map(value => h('option', { key: value, value }, quiz ? value : tr(value)))))
  }
  return h('details', { className: 'dsht-scene' },
    h('summary', null, tr('title'), ' · ', skill),
    h('div', { className: 'scene-content' },
      h('small', null, tr('privacy')),
      h('div', { className: 'dsht-actions' }, toggle('standard', !context), toggle('context', context)),
      h('div', { className: 'scene-prompt' },
        h('p', { 'data-scene': 'setting', 'aria-live': 'polite' }, tr(topic + (context ? scene : 'standard'))),
        h('p', { 'data-scene': 'question' }, tr(topic + 'question'))),
      h('div', { className: 'scene-answer' },
        field('answer', answer, setAnswer, topic === 'mutex.' ? ['0', '1', '2'] : ['2', '16', '4']),
        h('button', { type: 'button', 'data-scene': 'check', disabled: !answer || checked,
          onClick: () => setChecked(true) }, tr('check'))),
      checked ? h('p', { role: 'status', 'data-scene': 'result', 'data-result': outcome },
        h('strong', null, tr(outcome)), ' · ', tr(topic + 'why')) : null,
      h('div', { className: 'scene-report' },
        field('preference', preference, setPreference, ['standard', 'context', 'equal']),
        field('continue', more, setMore, ['yes', 'no'])),
      h('small', null, tr('note')),
      h('button', { type: 'button', 'data-scene': 'reset', onClick: reset }, tr('reset'))))
}
