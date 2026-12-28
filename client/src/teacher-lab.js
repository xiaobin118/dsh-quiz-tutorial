    // Fixed-size page frames. FIFO timestamps are arrival times. LRU
    // timestamps are updated on hits as well as on every insertion.
    function parsePageSequence(text) {
      const parts = text.trim().split(/[\s,，]+/)
      if (parts.length > 32 || parts.some(part => !/^\d{1,2}$/.test(part))) return null
      return parts.map(Number)
    }

    function pageTrace(sequence, capacity, policy) {
      const frames = Array(capacity).fill(null)
      const times = Array(capacity).fill(-1)
      let faults = 0
      const initial = { frames: frames.slice(), faults, victim: null, slot: -1, action: 'wait' }
      const trace = [initial]
      for (const [time, page] of sequence.entries()) {
        let slot = frames.indexOf(page)
        let evicted = null
        let action = 'hit'
        if (slot === -1) {
          faults++
          slot = times.indexOf(Math.min(...times))
          evicted = frames[slot]
          action = evicted === null ? 'fill' : 'replace'
          frames[slot] = page
          times[slot] = time
        } else if (policy === 'LRU') {
          times[slot] = time
        }
        const victim = frames[times.indexOf(Math.min(...times))]
        trace.push({ frames: frames.slice(), slot, faults, evicted, action, victim })
      }
      return trace
    }

    function PageReplacementLab({ t }) {
      const [text, setText] = useState('1 2 3 1 4 1 2 5 1 2 3 4 5')
      const [capacity, setCapacity] = useState(3)
      const [prediction, setPrediction] = useState('')
      const [step, setStep] = useState(0)
      const sequence = parsePageSequence(text)
      const pages = sequence || []
      const fifo = pageTrace(pages, capacity, 'FIFO')[step]
      const lru = pageTrace(pages, capacity, 'LRU')[step]
      const complete = pages.length > 0 && step === pages.length
      const outcome = fifo.faults === lru.faults ? 'tie' : fifo.faults < lru.faults ? 'FIFO' : 'LRU'
      function reset() {
        setStep(0)
        setPrediction('')
      }
      function panel(policy, snapshot) {
        return h('section', { className: 'dsht-stack dsht-surface' },
          h('div', { className: 'dsht-work-controls' }, h('h3', null, policy),
            h('strong', null, t('lab.misses', { count: snapshot.faults }))),
          h('div', { className: 'dsht-pages dsht-frames' }, snapshot.frames.map((page, index) =>
            h('span', { key: index, className: index === snapshot.slot ? 'is-current' : '' },
              page === null ? '–' : String(page)))),
          h('div', { role: 'status' }, t('lab.' + snapshot.action, { page: snapshot.evicted }),
            snapshot.victim !== null ? h('div', { className: 'dsht-help' }, t('lab.victim', { page: snapshot.victim })) : null),
          h('p', { className: 'dsht-help' }, t('lab.' + policy.toLowerCase())))
      }
      const disabled = !sequence || !prediction || complete
      return h('section', { className: 'dsht-stack' },
        h('p', null, t('lab.goal')),
        h('section', { className: 'dsht-stack dsht-surface' },
          h('div', { className: 'dsht-work-controls' },
            h('label', { className: 'dsht-field' }, t('lab.frames'),
              h('select', {
                value: capacity, onChange: event => { reset(); setCapacity(Number(event.target.value)) },
              }, [1, 2, 3, 4, 5, 6].map(n => h('option', { key: n, value: n }, n)))),
            h('label', { className: 'dsht-field is-wide' }, t('lab.sequence'),
              h('input', {
                type: 'text', maxLength: 160, value: text, 'aria-invalid': !sequence,
                onChange: event => { reset(); setText(event.target.value) },
              }))),
          !sequence ? h('p', { role: 'alert', className: 'dsht-warn' }, t('lab.invalid')) : null,
          h('fieldset', { className: 'dsht-prediction', disabled: step > 0 || !sequence },
            h('legend', null, t('lab.predict')),
            ['FIFO', 'LRU', 'tie'].map(value => h('label', { key: value }, h('input', {
              type: 'radio', name: 'dsht-page-prediction', value, checked: prediction === value,
              onChange: () => setPrediction(value),
            }), ' ', value === 'tie' ? t('lab.tie') : value))),
          h('div', { className: 'dsht-work-controls' },
            h('button', { type: 'button', className: 'dshq-button is-primary', disabled,
              onClick: () => setStep(Math.min(pages.length, step + 1)) }, t('lab.next')),
            h('button', { type: 'button', className: 'dshq-button', disabled,
              onClick: () => setStep(pages.length) }, t('lab.finish')),
            h('button', { type: 'button', className: 'dshq-button', onClick: reset }, t('lab.reset')))),
        sequence ? h(React.Fragment, null,
          h('div', { role: 'status' }, t('lab.progress', { step, total: pages.length }),
            step > 0 ? ' · ' + t('lab.page', { page: pages[step - 1] }) : null),
          h('div', { className: 'dsht-pages' }, pages.map((page, index) =>
            h('span', { key: index, 'aria-current': index === step - 1 ? 'step' : undefined,
              className: index === step - 1 ? 'is-current' : index < step ? 'is-past' : '' }, page))),
          h('div', { className: 'dsht-policies' }, panel('FIFO', fifo), panel('LRU', lru)),
          complete ? h('section', { className: 'dsht-surface dsht-lab-result', role: 'status' },
            h('strong', null, t(prediction === outcome ? 'lab.correct' : 'lab.rethink')),
            h('p', null, t('lab.result', { fifo: fifo.faults, lru: lru.faults }))) : null) : null,
        h('p', { className: 'dsht-help' }, t('lab.practice')))
    }
