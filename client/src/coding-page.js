    // Only these fixed snippets can reach the clipboard. The learner runs
    // them in their own environment and submits a self-report, never code.
    const codingFiles = {
      starter: [
        'export function translate(address, table) {',
        '  // TODO: find the page and offset',
        '  // TODO: check for a page fault',
        '  // TODO: return the physical address',
        "  throw new Error('TODO')",
        '}',
      ].join('\n'),
      tests: [
        "import test from 'node:test'",
        "import assert from 'node:assert/strict'",
        "import { translate } from './translate.mjs'",
        '',
        'const table = [4,0,null,9,3,8,12,5,6,7,10,11,13,14,1,15]',
        'const examples = [[0,64],[15,79],[16,0],[31,15],[32,null],[255,255]]',
        'Object.freeze(table)',
        'for (const [address, expected] of examples) {',
        "  test('VA ' + address, () => {",
        '    assert.equal(translate(address, table), expected)',
        '  })',
        '}',
      ].join('\n'),
      command: 'node --test translate.test.mjs',
    }

    function CodingPage({ t, task }) {
      const tr = key => t('coding.' + key)
      const results = ['pass', 'fail', 'blocked']
      const [outcome, setOutcome] = useState('')
      const [explanation, setExplanation] = useState('')
      const [submitted, setSubmitted] = useState(false)
      const [level, setLevel] = useState(0)
      const [feedback, setFeedback] = useState(null)
      const copyId = useRef(0)
      const valid = results.includes(outcome) && explanation.trim().length > 0 && explanation.length <= 360

      async function copy(id) {
        const request = ++copyId.current
        setFeedback(null)
        try {
          await navigator.clipboard.writeText(codingFiles[id])
          if (request === copyId.current) setFeedback({ id, key: 'copied' })
        } catch {
          if (request === copyId.current) setFeedback({ id, key: 'manual' })
        }
      }
      function reset() {
        copyId.current++
        setFeedback(null)
        setOutcome('')
        setExplanation('')
        setLevel(0)
        setSubmitted(false)
      }
      function snippet(id, title) {
        return h('section', { className: 'dsht-stack dsht-surface' },
          h('div', { className: 'dsht-heading' },
            h('h3', null, title),
            h('button', { type: 'button', 'data-coding': id, 'aria-label': tr('copy') + ' ' + title,
              onClick: () => copy(id) }, tr('copy'))),
          h('pre', { tabIndex: 0 }, h('code', null, codingFiles[id])),
          feedback?.id === id ? h('small', { role: 'status' }, tr(feedback.key)) : null)
      }
      return h('section', { className: 'dsht-controls dsht-stack dsht-coding' },
        h('header', null, h('div', { className: 'dsht-kicker' }, tr('title'), ' · Node.js'),
          h('h2', null, task.goal),
          h('p', null, tr('contract')),
          h('p', { className: 'dsht-help' }, task.source)),
        h('p', null, tr('setup')),
        h('div', { className: 'dsht-policies' },
          h('div', { className: 'dsht-stack' }, snippet('starter', 'translate.mjs'), snippet('command', tr('command'))),
          snippet('tests', 'translate.test.mjs')),
        h('section', { className: 'dsht-stack dsht-surface' },
          h('div', { className: 'dsht-heading' },
            h('h3', null, tr('help'), ' · ', level, '/3'),
            h('button', { type: 'button', 'data-coding': 'hint', disabled: level >= 3,
              onClick: () => setLevel(level + 1) }, tr('hint'))),
          level ? h('ol', { 'aria-live': 'polite' },
            [1, 2, 3].slice(0, level).map(n => h('li', { key: n }, tr('hint' + n)))) : null),
        h('form', { className: 'dsht-stack dsht-surface', autoComplete: 'off',
          onSubmit: event => { event.preventDefault(); if (valid) setSubmitted(true) } },
          h('label', { className: 'dsht-field' }, tr('result'),
            h('select', { name: 'outcome', value: outcome, required: true,
              onChange: e => { setSubmitted(false); setOutcome(e.target.value) } },
              h('option', { value: '' }, tr('choose')),
              results.map(value => h('option', { key: value, value }, tr(value))))),
          h('label', { className: 'dsht-field' }, task.question,
            h('textarea', { name: 'explanation', value: explanation, maxLength: 360, required: true, rows: 3,
              onChange: e => { setSubmitted(false); setExplanation(e.target.value) } })),
          h('small', { className: 'dsht-help' }, tr('local'), ' ', tr('privacy')),
          h('div', { className: 'dsht-actions' },
            h('button', { type: 'submit', className: 'dsht-primary', disabled: !valid || submitted }, tr('submit')),
            h('button', { type: 'button', 'data-coding': 'reset', onClick: reset }, tr('reset'))),
          submitted ? h('div', { role: 'status', 'data-coding': 'report' },
            h('strong', null, tr('self'), ' · ', tr(outcome)),
            h('p', null, explanation.trim()),
            h('p', { className: 'dsht-help' }, tr('next.' + outcome))) : null))
    }
