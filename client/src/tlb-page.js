    // Only component state holds the learner's answers. Rewind changes the
    // cursor, never the original prediction or a submitted verification.
    const TLB_PAGE_TABLE = [6, 0, 9, null, 11, 2, 8, 7, 14, null, 5, 1, 4, 3, 13, 12]

    function TlbPage({ t, task }) {
      const tr = (id, params) => t('tlb.' + id, params)
      const [addresses, setAddresses] = useState('3 21 12 50 37 18')
      const [capacity, setCapacity] = useState(2)
      const [prediction, setPrediction] = useState('')
      const [started, setStarted] = useState(false)
      const [step, setStep] = useState(0)
      const [explanation, setExplanation] = useState('')
      const [challenge, setChallenge] = useState(false)
      const [action, setAction] = useState('')
      const [physical, setPhysical] = useState('')
      const [checked, setChecked] = useState(false)

      const input = parseTlbAddresses(addresses)
      const trace = input && tlbTrace(input, capacity, TLB_PAGE_TABLE)
      const complete = trace && step === trace.length
      const current = trace?.[step - 1]
      const integer = (value, max) => /^\d{1,3}$/.test(value) && Number(value) <= max
      const validPrediction = trace && integer(prediction, trace.length)
      const locked = !validPrediction || complete
      const button = (id, onClick, disabled = false, primary = false) =>
        h('button', { type: 'button', 'data-tlb': id, onClick, disabled,
          className: primary ? 'dsht-primary' : '' }, tr(id))
      const label = (id, field) => h('label', { className: 'tlb-field' }, tr(id), field)
      const heading = (number, title) => h('h3', null, h('span', null, number), tr(title))
      const actions = (...children) => h('div', { className: 'dsht-actions' }, ...children)
      const equation = row => row.physical === null ? tr('faultDetail')
        : row.pfn + ' × 16 + ' + row.offset + ' = ' + row.physical

      function reset() {
        setPrediction('')
        setStarted(false)
        setStep(0)
        setExplanation('')
        setChallenge(false)
        setAction('')
        setPhysical('')
        setChecked(false)
      }
      function advance(to) {
        setStarted(true)
        setStep(to)
      }
      function setup() {
        return h('section', { className: 'tlb-panel' }, heading('01', 'setup'),
          h('div', { className: 'tlb-inputs' },
            label('addresses', h('input', { name: 'addresses', value: addresses, maxLength: 128,
              'aria-invalid': !trace, onChange: event => { reset(); setAddresses(event.target.value) } })),
            label('capacity', h('select', { name: 'capacity', value: capacity,
              onChange: event => { reset(); setCapacity(Number(event.target.value)) } },
            [1, 2, 3, 4].map(n => h('option', { key: n, value: n }, n)))),
            label('prediction', h('input', { name: 'prediction', inputMode: 'numeric', maxLength: 3,
              value: prediction, disabled: started || !trace, placeholder: trace ? '0–' + trace.length : '',
              'aria-invalid': !!prediction && !validPrediction, onChange: e => setPrediction(e.target.value) }))),
          !trace ? h('p', { role: 'alert' }, tr('invalid')) :
            prediction && !validPrediction ? h('p', { role: 'alert' }, tr('range', { max: trace.length })) : null,
          actions(button('back', () => setStep(step - 1), !step),
            button('next', () => advance(step + 1), locked, true),
            button('run', () => advance(trace.length), locked),
            button('reset', reset)),
          h('small', null, tr('edit')))
      }
      function mapSlot(vpn, pfn, active, key) {
        return h('span', { key, className: active ? 'tlb-slot is-current' : 'tlb-slot' },
          vpn == null ? tr('empty') : vpn + ' → ' + (pfn ?? '–'))
      }
      function mapView() {
        const cache = current?.tlb || []
        return h('aside', { className: 'tlb-panel' },
          h('h3', null, 'TLB'), h('small', null, tr('order')),
          h('div', { className: 'tlb-slots' }, Array.from({ length: capacity }, (_, i) => {
            const row = cache[i]
            return mapSlot(row?.vpn, row?.pfn, !!row && row.vpn === current.vpn, i)
          })),
          h('h3', null, tr('table')), h('small', null, tr('legend')),
          h('div', { className: 'tlb-slots' }, TLB_PAGE_TABLE.map((pfn, vpn) =>
            mapSlot(vpn, pfn, current?.action !== 'hit' && current?.vpn === vpn, vpn))),
          task.hints.map((hint, i) => h('details', { key: i },
            h('summary', null, tr('hint', { n: i + 1 })), h('p', null, hint))))
      }
      function traceView() {
        const cell = (name, value) => h('div', null, h('small', null, name), h('strong', null, value ?? '–'))
        return h('section', { className: 'tlb-panel', 'data-tlb': 'trace',
          'data-action': current?.action, 'data-physical': current?.physical },
          h('div', { className: 'dsht-heading' }, heading('02', 'trace'), h('small', null, step, ' / ', trace.length)),
          h('div', { className: 'tlb-stream' }, input.map((address, i) =>
            h('span', { key: i, 'aria-current': i === step - 1 ? 'step' : undefined }, address))),
          h('div', { className: 'tlb-live', role: 'status' },
            h('div', { className: 'tlb-bits' }, cell('VA', current?.address), cell('VPN', current?.vpn),
              cell(tr('offset'), current?.offset), cell('PFN', current?.pfn), cell('PA', current?.physical)),
            current ? h('div', { className: 'tlb-event' },
              h('strong', null, tr(current.action)),
              h('p', null, tr(current.action + 'Detail'),
                current.evicted === null ? null : ' ' + tr('evicted', { vpn: current.evicted })),
              current.physical === null ? null : h('code', null, tr('physical'), ' · ', equation(current)))
              : h('p', null, tr('ready'))))
      }
      function reflection() {
        const hits = trace.filter(row => row.action === 'hit').length
        const faults = trace.filter(row => row.action === 'fault').length
        const matched = Number(prediction) === hits
        return h('section', { className: 'tlb-panel' }, heading('03', 'explain'),
          h('div', { role: 'status', 'data-tlb': 'comparison', 'data-result': matched ? 'correct' : 'incorrect' },
            h('strong', null, tr(matched ? 'match' : 'mismatch')),
            h('p', null, tr('comparison', { predicted: prediction, hits, faults, misses: trace.length - hits }))),
          h('label', { className: 'tlb-field' }, task.question,
            h('textarea', { name: 'explanation', value: explanation, rows: 3, maxLength: 800,
              readOnly: challenge, onChange: e => setExplanation(e.target.value) })),
          challenge ? null : actions(button('challenge', () => setChallenge(true), !explanation.trim(), true)))
      }
      function variant() {
        // A stride coprime to 256 visits every address. At most 24 can
        // have appeared in the original trace, so a fresh address exists.
        let address = 69
        while (input.includes(address)) address = (address + 17) % 256
        const expected = tlbTrace([16, 64, address], 2, TLB_PAGE_TABLE)[2]
        const needsAddress = action === 'hit' || action === 'miss'
        const valid = action === 'fault' || (needsAddress && integer(physical, 255))
        const correct = expected.action === action && (!needsAddress || Number(physical) === expected.physical)
        return h('section', { className: 'tlb-panel', 'data-tlb': 'variant', 'data-address': address },
          heading('04', 'check'),
          h('p', null, tr('variant', { address })),
          actions(label('action', h('select', { name: 'action', value: action, disabled: checked,
            onChange: e => { setPhysical(''); setAction(e.target.value) } },
          ['', 'hit', 'miss', 'fault'].map(key => h('option', { key, value: key }, tr(key || 'select'))))),
          needsAddress ? label('physical', h('input', { name: 'physical', value: physical,
            inputMode: 'numeric', maxLength: 3, disabled: checked, placeholder: '0–255',
            'aria-invalid': !!physical && !valid, onChange: e => setPhysical(e.target.value) })) : null),
          needsAddress && physical && !valid ? h('p', { role: 'alert' }, tr('range', { max: 255 })) : null,
          actions(button('verify', () => setChecked(true), checked || !valid, true)),
          checked ? h('div', { role: 'status', 'data-tlb': 'feedback', 'data-result': correct ? 'correct' : 'incorrect' },
            h('strong', null, tr(correct ? 'correct' : 'incorrect')),
            h('p', null, tr('model'), ' · ', tr(expected.action), ' · ', equation(expected))) : null)
      }
      return h('section', { className: 'dsht-controls dsht-tlb' },
        h('header', null, h('h2', null, task.goal), h('p', null, tr('rules')), h('small', null, tr('privacy'))),
        setup(),
        h('div', { className: 'tlb-work' }, trace ? traceView() : null, mapView(),
          complete ? reflection() : null, complete && challenge ? variant() : null),
        h('small', null, task.source))
    }
