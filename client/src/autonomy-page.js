    // Keep unsaved controls and pending writes scoped to one course.
    function AutonomyPanel({ t, course }) {
      return h(AutonomyEditor, { key: course.id, courseId: course.id, t })
    }

    function AutonomyEditor({ t, courseId }) {
      const tr = key => t('autonomy.' + key)
      const [data, setData] = useState(() => readAutonomy(courseId))
      const [draft, setDraft] = useState(() => fields(data.profile))
      const [notice, setNotice] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)
      const pending = useRef(false)
      const alive = useRef(false)
      const stale = useRef(false)
      const minutes = Number(draft.minutes)
      const valid = Number.isInteger(minutes) && minutes >= 5 && minutes <= 480

      function fields(profile) {
        return {
          enabled: profile?.enabled ?? true, style: profile?.style ?? 'socratic',
          challenge: profile?.challenge ?? 'standard', scene: profile?.scene ?? 'plain',
          minutes: String(profile?.minutes ?? 30), showProgress: profile?.showProgress ?? true,
        }
      }
      function refresh(result, message = null) {
        setData(result)
        setDraft(fields(result.profile))
        setNotice(message)
        setError(null)
      }
      useEffect(() => {
        alive.current = true
        function changed(event) {
          if (event.key !== null && event.key !== AUTONOMY_STORAGE_KEY) return
          stale.current = true
          refresh({ ok: false, error: 'conflict' })
        }
        window.addEventListener?.('storage', changed)
        return () => {
          alive.current = false
          window.removeEventListener?.('storage', changed)
        }
      }, [])

      function change(key, value) {
        setDraft(previous => ({ ...previous, [key]: value }))
        setNotice(null)
        setError(null)
      }
      async function commit(next) {
        if (pending.current || !data.ok || (next && !valid)) return
        stale.current = false
        pending.current = true
        setBusy(true)
        setNotice(null)
        setError(null)
        try {
          const result = await commitAutonomy(courseId, data.profile, next, Date.now())
          if (!alive.current || stale.current) return
          if (result.ok) refresh(result, next ? next.enabled ? 'saved' : 'disabled' : 'deleted')
          else if (result.error === 'conflict') refresh(result)
          else setError(result.error)
        } catch {
          if (alive.current && !stale.current) setError('unavailable')
        } finally {
          pending.current = false
          if (alive.current) setBusy(false)
        }
      }
      function submit(event) {
        event.preventDefault()
        return commit({ ...draft, minutes })
      }
      function remove() {
        if (data.profile && window.confirm(tr('confirm'))) return commit(null)
      }
      const select = (name, options) => h('label', null, tr(name),
        h('select', { name, value: draft[name], disabled: busy, onChange: e => change(name, e.target.value) },
          options.map(value => h('option', { key: value, value }, tr(value)))))
      const toggle = name => h('label', { className: 'mem-toggle' },
        h('input', { name, type: 'checkbox', checked: draft[name], disabled: busy,
          onChange: e => change(name, e.target.checked) }), tr(name))
      const state = !data.profile ? 'none' : data.profile.enabled ? 'active' : 'paused'
      const problem = error || data.error
      return h('section', { className: 'mem-card dsht-autonomy', 'aria-busy': busy },
        h('div', { className: 'dsht-heading' }, h('h2', null, tr('title')),
          data.ok ? h('span', { 'data-autonomy-state': state }, tr(state)) : null),
        !data.ok ? h('button', { type: 'button', 'data-autonomy': 'reload', disabled: busy,
          onClick: () => refresh(readAutonomy(courseId)) }, tr('reload')) : null,
        data.ok ? h('form', { onSubmit: submit, autoComplete: 'off' },
          h('div', { className: 'autonomy-grid' },
            select('style', ['socratic', 'direct']),
            select('challenge', ['gentle', 'standard', 'stretch']),
            select('scene', ['plain', 'os', 'game', 'llm', 'math'])),
          h('label', null, tr('minutes'),
            h('input', { name: 'minutes', type: 'number', required: true, min: 5, max: 480, step: 1,
              value: draft.minutes, disabled: busy, 'aria-invalid': !valid,
              onChange: e => change('minutes', e.target.value) })),
          !valid ? h('small', { role: 'alert' }, tr('invalid')) : h('small', null, tr('budgetHint')),
          toggle('showProgress'),
          h('div', { className: 'autonomy-enable' }, toggle('enabled'), h('small', null, tr('offHint'))),
          h('small', null, tr('privacy')),
          h('div', { className: 'dsht-actions' },
            h('button', { type: 'submit', 'data-autonomy': 'save', className: 'dsht-primary',
              disabled: busy || !valid }, tr('save')),
            data.profile ? h('button', { type: 'button', 'data-autonomy': 'delete', disabled: busy,
              onClick: remove }, tr('delete')) : null)) : null,
        problem ? h('p', { role: 'alert' }, problem === 'invalid' ? tr('invalid') : t('memory.' + problem)) : null,
        notice ? h('p', { role: 'status' }, tr(notice), data.degraded ? ' ' + t('memory.degraded') : '') : null)
    }
