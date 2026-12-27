function PolicyPage({ t, course, decks, onLaunch, onPlan, initialGoal = '' }) {
      const tr = key => t('policy.' + key)
      function snapshot() {
        const stored = readCurriculum(course.id)
        const { profile } = readAutonomy(course.id)
        const preference = profile?.enabled ? profile : null
        return { stored, preference, history: readHistory(), tutorial: readTutorialStore(), progress: readTeacherProgress(),
          log: readPolicyLog(course.id), now: Date.now() }
      }
      const [data, setData] = useState(snapshot)
      const [override, setMode] = useState(null)
      const [allowed, setAllowed] = useState(TEACHING_ACTIONS)
      const [budget, setBudget] = useState(null)
      const [goal, setGoal] = useState(initialGoal)
      const [record, setRecord] = useState(false)
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState(null)
      const alive = useRef(false)
      const pending = useRef(false)
      const { stored, log, preference } = data
      const { mode: defaultMode, minutes: defaultMinutes } = teachingDefaults(stored.plan, preference)
      const mode = override ?? defaultMode
      useEffect(() => {
        alive.current = true
        function invalidate(event) {
          if (event.key === null || [HISTORY_KEY, STORAGE_KEY, POLICY_STORAGE_KEY,
            CURRICULUM_STORAGE_KEY, TUTORIAL_STORAGE_KEY, AUTONOMY_STORAGE_KEY].includes(event.key)) {
            setMessage('stale')
            if (event.key === null || event.key === AUTONOMY_STORAGE_KEY) {
              setData(previous => ({ ...previous, preference: null }))
            }
          }
        }
        window.addEventListener?.('storage', invalidate)
        return () => {
          alive.current = false
          window.removeEventListener?.('storage', invalidate)
        }
      }, [course.id])

      function refresh() {
        const fresh = snapshot()
        setData(fresh)
        if (!fresh.log.ok) setRecord(false)
        if (!fresh.stored.plan?.objectives.some(o => o.id === goal)) setGoal('')
        setMessage(null)
      }
      function calculate({ stored, now, history, tutorial, progress }) {
        if (!stored.ok) return null
        const minutes = budget === null ? defaultMinutes : Number(budget)
        return decideTeaching({ course, decks, plan: stored.plan, now, history, tutorial,
          progress, mode, goalId: goal || null, allowed, minutes })
      }
      const decision = useMemo(() => calculate(data), [data, mode, goal, allowed, budget])
      async function run(action) {
        if (pending.current) return
        pending.current = true
        setBusy(true)
        setMessage(null)
        try {
          await action()
        } catch {
          if (alive.current) setMessage('unavailable')
        } finally {
          pending.current = false
          if (alive.current) setBusy(false)
        }
      }
      async function commit(action) {
        const result = await writePolicyLog(course.id, log, action, Date.now())
        if (!alive.current) return false
        if (!result.ok) {
          setMessage(result.error)
          return false
        }
        setData(previous => ({ ...previous, log: result }))
        return true
      }
      function choose(choice) {
        run(async () => {
          const latest = await teacherRequest('overview')
          if (!alive.current) return
          if (!teachingScopeCurrent(latest, course, decks)) return setMessage('catalogue')
          function valid() {
            const fresh = snapshot()
            return historyJsonEqual(fresh.preference, preference)
              && historyJsonEqual(fresh.stored.plan, stored.plan) && historyJsonEqual(calculate(fresh), decision)
          }
          if (!valid()) return setMessage('stale')
          if (record && !await commit({ type: 'choose', decision, choice })) return
          if (!alive.current) return
          if (record && !valid()) return setMessage('stale')
          launchTeachingChoice(choice, onLaunch, onPlan)
        })
      }

      const button = (key, click, primary = false, disabled = false) =>
        h('button', { type: 'button', 'data-policy': key, onClick: click, disabled: busy || disabled,
          className: primary ? 'dsht-primary' : '' }, tr(key))
      const label = (key, control) => h('label', null, tr(key), control)
      const option = (value, text) => h('option', { key: value, value }, text)
      const checkbox = (text, value, checked, change, disabled = false) =>
        h('label', { key: value, className: 'policy-check' },
          h('input', { type: 'checkbox', value, checked, disabled: disabled || busy,
            onChange: event => change(event.target.checked) }), text)
      const describe = row => tr('action.' + row.action) + ' · ' + row.knowledgeId
      const error = key => ['catalogue', 'stale', 'capacity', 'invalid'].includes(key) ? tr(key) : t('memory.' + key)
      function settings(plan) {
        return h('section', { className: 'plan-card' }, h('h2', null, tr('settings')),
          preference ? h('small', null, tr('defaults'), ' · ', t('autonomy.' + preference.style),
            ' · ', preference.minutes, ' min') : null,
          label('goal', h('select', { name: 'goal', value: goal, disabled: busy, onChange: e => setGoal(e.target.value) },
            option('', tr('all')), plan.objectives.map(o => option(o.id, o.title)))),
          label('mode', h('select', { name: 'mode', value: mode, disabled: busy, onChange: e => setMode(e.target.value) },
            TEACHING_MODES.map(id => option(id, tr(id))))),
          label('minutes', h('input', { type: 'number', min: 0, max: 480, name: 'minutes', disabled: busy,
            value: budget ?? defaultMinutes, onChange: e => setBudget(e.target.value) })),
          h('fieldset', null, h('legend', null, tr('permissions')),
            TEACHING_ACTIONS.filter(id => id !== 'pause').map(id => checkbox(tr('action.' + id), id, allowed.includes(id),
              checked => setAllowed(checked ? [...allowed, id] : allowed.filter(x => x !== id))))),
          checkbox(tr('record'), 'record', record, setRecord, !log.ok),
          h('small', null, tr('recordHint')))
      }
      function basis(row) {
        return h('div', { className: 'policy-basis' },
          h('p', null, tr('reason.' + row.reason)),
          h('small', null, tr('evidence'), ' · ', tr('evidence.' + row.evidenceType)),
          h('small', null, tr('refs'), ' · ', row.refs.join(', ') || tr('none')),
          row.available ? null : h('small', { className: 'plan-issues' },
            row.exclusions.map(key => tr('exclude.' + key)).join(' · ')))
      }
      function activity(row) {
        const selected = row === decision.selected
        return h('article', { key: row.objectiveId, className: selected ? 'plan-form policy-lead' : 'plan-task',
          'data-action': row.action, 'data-skill': row.knowledgeId },
          h('div', { className: 'plan-line' }, h('strong', null, describe(row)),
            h('span', { className: 'plan-time' }, row.minutes, ' min')),
          h('small', null, row.objective?.title),
          basis(row),
          row.available && preference && preference.scene !== 'plain' && message !== 'stale'
            && ['ask', 'explain'].includes(row.action) && row.reason !== 'material' && supportsScene(row.knowledgeId)
            ? h(ScenePractice, { key: JSON.stringify([course.id, row.objectiveId, row.knowledgeId, preference.scene]),
              t, skill: row.knowledgeId, scene: preference.scene }) : null,
          row.available ? button(selected ? 'open' : 'choose', () => choose(row), selected, ['catalogue', 'stale'].includes(message)) : null)
      }
      function entryView(entry) {
        const { candidates, choice, selected, id, result } = entry
        const report = value => run(() => commit({ type: 'result', id, result: value }))
        return h('article', { key: id, className: 'plan-task' },
          h('small', null, new Date(entry.at).toLocaleString(), ' · v', entry.policyVersion, ' · ', tr(entry.mode)),
          h('p', null, tr('recommended'), ' · ', selected === null ? tr('none') : describe(candidates[selected])),
          h('strong', null, tr('selected'), ' · ', describe(candidates[choice])),
          h('details', null, h('summary', null, tr('details')),
            candidates.map((row, index) => h('div', { key: index, className: 'plan-task' },
              describe(row), ' · ', row.minutes, ' min', basis(row)))),
          h('div', { className: 'dsht-actions' },
            h('small', null, tr('result'), ' · ', tr(result || 'pending')),
            result ? button('retract', () => report(null)) :
              ['completed', 'skipped', 'blocked'].map(key => h('button', { key, disabled: busy,
                type: 'button', 'data-policy': key, onClick: () => report(key) }, tr(key)))))
      }
      const ready = stored.ok && stored.plan.objectives.length > 0
      return h('main', { className: 'dsht-controls dsht-curriculum dsht-policy', 'aria-busy': busy },
        h('header', { className: 'dsht-heading' },
          h('div', null, h('small', null, course.title), h('h1', null, t('teacher.policy'))),
          h('div', { className: 'dsht-actions' }, button('plan', onPlan), button('refresh', refresh))),
        message ? h('p', { role: 'alert' }, error(message)) : null,
        !stored.ok ? h('p', { role: 'alert' }, error(stored.error)) : null,
        !log.ok ? h('p', { role: 'alert' }, error(log.error)) : null,
        ready ? h('div', { className: 'plan-layout' },
          h('section', { className: 'plan-card' }, h('h2', null, tr('recommended')),
            decision.selected ? activity(decision.selected) : h('p', { role: 'status' }, tr('noChoice')),
            decision.candidates.length > 1 && decision.selected ? h('h2', null, tr('options')) : null,
            decision.candidates.filter(row => row !== decision.selected).map(activity)),
          settings(stored.plan))
          : stored.ok ? h('p', null, tr('noPlan')) : null,
        log.ok && log.entries.length ? h('section', { className: 'plan-card policy-log' },
          h('div', { className: 'dsht-heading' }, h('h2', null, tr('log')),
            button('clear', () => { if (window.confirm(tr('confirm'))) run(() => commit({ type: 'clear' })) })),
          log.entries.slice().reverse().map(entryView)) : null)
    }
