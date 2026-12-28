// A manual handoff. Never invoke the Host, a model or a deck-writing tool here.
function PeerPage({ t, courseId }) {
      const tr = (key, params) => t('peer.' + key, params)
      const [session, setSession] = useState(null)
      const [demo, setDemo] = useState(false)
      const [input, setInput] = useState('')
      const [notice, setNotice] = useState(null)
      const [answer, setAnswer] = useState(null)
      const [expired, setExpired] = useState(false)
      const operation = useRef(0)
      const copying = useRef(false)
      const active = ['draft', 'review', 'decision'].includes(session?.phase)
      const deadline = session?.expiresAt
      useEffect(() => {
        if (!active || typeof window.setTimeout !== 'function') return
        const timer = window.setTimeout(() => setExpired(true), Math.max(0, deadline - Date.now()))
        return () => window.clearTimeout(timer)
      }, [active, deadline])

      function display(next, example = demo) {
        operation.current++
        copying.current = false
        setNotice(null)
        setSession(next)
        setDemo(example)
        setInput('')
        setAnswer(null)
        setExpired(false)
      }
      function start(example) {
        display(peerStart(courseId, createAttemptId(), Date.now()), example)
      }
      function restore() {
        const next = peerRestore(input, courseId, Date.now())
        if (!next || !['draft', 'review', 'decision'].includes(next.phase)) return setNotice('restoreError')
        display(next, false)
      }
      function advance(type) {
        const action = { type }
        if (type === 'submit') {
          action.type = session.phase
          const text = demo ? peerExample(session) : input
          action.payload = parsePeerPayload(text, session.id, session.round, session.phase)
        }
        const now = Date.now()
        const next = peerAdvance(session, action, type === 'cancel' ? Math.max(now, session.trace.at(-1).at) : now)
        if (!next) {
          if (Date.now() >= deadline) setExpired(true)
          return setNotice('invalid')
        }
        display(next)
      }
      async function copy() {
        if (copying.current || demo || notice === 'copied') return
        const text = peerRequest(session)
        if (!text || Date.now() >= deadline) return setExpired(true)
        const stamp = ++operation.current
        copying.current = true
        try {
          await navigator.clipboard.writeText(text)
          if (stamp === operation.current) setNotice('copied')
        } catch {
          if (stamp === operation.current) setNotice('manual')
        } finally {
          if (stamp === operation.current) copying.current = false
        }
      }
      const button = (id, click = () => advance(id), disabled = false, primary = false) =>
        h('button', { type: 'button', 'data-peer': id, onClick: click, disabled,
          className: primary ? 'dsht-primary' : '' }, tr(id))
      const actions = (...items) => h('div', { className: 'dsht-actions' }, ...items)
      const card = (...items) => h('section', { className: 'dsht-surface dsht-stack' }, ...items)
      const area = (name, value, readOnly = false) => h('label', { className: 'dsht-field' }, tr(name),
        h('textarea', { name, rows: name === 'request' ? 7 : 4, value, readOnly,
          spellCheck: false, autoComplete: 'off', maxLength: name === 'recovery' ? PEER_CHECKPOINT_LIMIT : 2048,
          ...(readOnly ? { onFocus: e => e.target.select() } : {
            onChange: e => { setInput(e.target.value); if (notice !== 'copied') setNotice(null) },
          }) }))
      const message = expired ? h('p', { role: 'alert' }, tr('expired')) :
        notice && h('p', { role: notice === 'copied' ? 'status' : 'alert' }, tr(notice))
      function question(draft) {
        return h('p', { className: 'peer-question' }, tr('question', draft))
      }
      function audit({ draft, review, issues }) {
        return h('div', { className: 'dsht-stack' },
          question(draft), h('small', null, draft.options.join('   /   ')),
          h('div', { className: 'peer-results' },
            h('div', null, h('small', null, tr('suggested')), h('strong', null, draft.answer), h('p', null, draft.reason)),
            h('div', null, h('small', null, tr('independent'), ' · ', tr(review.quality === 'pass' ? 'pass' : 'fail')),
              h('strong', null, review.answer), h('p', null, review.reason))),
          h('p', { className: 'peer-math' }, tr('computed'), ' · ',
            draft.pfn, ' × 16 + ', draft.address % 16, ' = ', peerExpected(draft)),
          issues.length ? h('ul', { className: 'peer-issues' }, issues.map(issue =>
            h('li', { key: issue }, tr('issue.' + issue)))) : h('p', null, tr('consistent')))
      }
      function practice(draft) {
        return card(h('small', null, tr('practice')), question(draft),
          actions(...draft.options.map(value => h('button', { type: 'button', key: value,
            'data-option': value, disabled: answer !== null, onClick: () => setAnswer(value) }, value))),
          answer !== null ? h('div', { role: 'status', className: 'dsht-stack' },
            h('strong', null, tr(answer === peerExpected(draft) ? 'correct' : 'wrong')), audit(session)) : null)
      }
      function step() {
        const { phase, draft, round, issues } = session
        if (phase === 'accepted') return practice(draft)
        if (phase === 'rejected') return card(audit(session))
        if (!active || expired) return null
        if (phase === 'decision') return card(audit(session), message,
          actions(button('accept', undefined, !!issues.length, true),
            round === 1 ? button('revise') : null, button('reject')))
        return card(h('p', null, tr(demo ? 'local' : phase === 'review' ? 'blind' : 'generate')),
          demo ? null : area('request', peerRequest(session), true),
          demo ? null : actions(button('copy', copy, notice === 'copied')),
          area('response', demo ? peerExample(session) : input, demo), message,
          actions(button('submit', undefined, !demo && !input.trim(), true)))
      }
      const intro = h('header', { className: 'dsht-stack' }, h('p', null, tr('intro')), h('small', null, tr('limits')))
      const root = (...items) => h('section', { className: 'dsht-peer dsht-stack dsht-controls' }, intro, ...items)
      if (!session) return root(card(actions(button('begin', () => start(false), false, true), button('demo', () => start(true)))),
        h('details', { className: 'dsht-surface' }, h('summary', null, tr('restore')),
          area('recovery', input), message, button('restore', restore, !input.trim())))
      const { phase, previous, trace, round } = session
      return root(
        h('div', { className: 'dsht-heading' }, h('h2', null, tr(phase)),
          h('small', null, tr(demo ? 'demo' : 'begin'), ' · ', tr('round'), ' ', round, ' / 2')),
        active ? h('small', null, tr('timeout'), ' · ', new Date(deadline).toLocaleString()) : null,
        expired ? message : null, step(),
        previous && phase !== 'cancelled' ? h('details', { className: 'dsht-surface' },
          h('summary', null, tr('previous')), audit(previous)) : null,
        h('section', { className: 'dsht-surface dsht-stack' },
          h('h3', null, tr('trace')),
          h('ol', { className: 'peer-trace' }, trace.map(({ type, at }, i) =>
            h('li', { key: i }, h('small', null, new Date(at).toLocaleTimeString()), ' · ', tr(type)))),
          active && !demo && !expired ? h('details', { key: trace.length },
            h('summary', null, tr('backup')), h('small', null, tr('backupNote')),
            area('recovery', JSON.stringify(session), true)) : null,
          actions(active ? button('cancel') : button('clear', () => display(null, false)),
            demo ? null : h('small', null, tr('cancelNote')))))
    }
