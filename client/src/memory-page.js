// Read on entry, refresh and source changes. Keystrokes do not replay
    // the evidence history. No inferred value is persisted by this page.
    function MemoryPage({ course, decks, t }) {
      const tr = (name, args) => t('memory.' + name, args)
      const [snapshot, setSnapshot] = useState(null)
      const [draft, setDraft] = useState({ goal: '', interests: '' })
      const [include, setInclude] = useState(false)
      const [message, setMessage] = useState(null)
      const [busy, setBusy] = useState(false)
      const [limit, setLimit] = useState(20)
      const pending = useRef(false)
      const alive = useRef(false)

      function read() {
        const history = readHistory()
        const tutorial = readTutorialStore()
        const preferences = readMemoryProfile(course.id)
        const now = Date.now()
        const view = buildLearningMemory({ course, decks, history, tutorial, now })
        const assigned = new Set(course.deckIds)
        const canRemoveQuiz = history.events.some(event => {
          const record = quizAttemptFromEvent(event) || qualityFeedbackFromEvent(event)
          return record && assigned.has(record.deckId)
        })
        const incomplete = history.invalidQuizEvents || history.dropped || history.duplicates
        return { view, now, preferences, raw: history.raw, canRemoveQuiz, incomplete,
          session: tutorial.ok && tutorial.sessions.find(s => s.courseId === course.id) }
      }
      function refresh(notice = null) {
        const data = read()
        const profile = data.preferences.profile
        setDraft({ goal: profile?.goal || '', interests: profile?.interests || '' })
        setInclude(false)
        setSnapshot(data)
        setMessage(notice)
      }
      useEffect(() => {
        alive.current = true
        refresh()
        const changed = e => {
          if (e.key === null || [HISTORY_KEY, TUTORIAL_STORAGE_KEY, MEMORY_PROFILE_STORAGE_KEY].includes(e.key)) {
            setDraft({ goal: '', interests: '' })
            setSnapshot(null)
            setInclude(false)
            setMessage('changed')
          }
        }
        window.addEventListener?.('storage', changed)
        return () => {
          alive.current = false
          window.removeEventListener?.('storage', changed)
        }
      }, [course.id])
      async function run(work) {
        if (pending.current) return
        pending.current = true
        setBusy(true)
        setMessage(null)
        try {
          const result = await work()
          if (!alive.current || !result) return
          if (result.ok) refresh(result.degraded ? 'degraded' : 'saved')
          else setMessage(result.error || 'unavailable')
        } catch {
          setMessage('unavailable')
        } finally {
          pending.current = false
          if (alive.current) setBusy(false)
        }
      }
      function submit(event) {
        event.preventDefault()
        run(() => saveMemoryProfile(course.id, snapshot.preferences.profile, draft, Date.now()))
      }
      function removeProfile() {
        if (window.confirm(tr('retractConfirm'))) {
          run(() => saveMemoryProfile(course.id, snapshot.preferences.profile, null, Date.now()))
        }
      }
      function removeTutorial() {
        if (window.confirm(t('tutorial.erase'))) run(() => deleteTutorialSession(snapshot.session))
      }
      async function currentScope() {
        const live = await teacherRequest('overview')
        const fresh = quizCourseSnapshot(live, course)
        const ids = new Set(fresh?.decks.map(d => d.id))
        const assigned = live.courses.find(c => c.id === course.id)
        return alive.current && fresh && ids.size === course.deckIds.length
          && assigned.deckIds.length === ids.size && course.deckIds.every(id => ids.has(id))
      }
      function removeQuiz() {
        if (!window.confirm(tr('removeQuizConfirm'))) return
        run(() => quizHistoryWrite(async () => {
          // Another tab may hold the lock while the Host changes assignment.
          // Check the catalogue only after entering the write queue.
          if (!await currentScope()) return { ok: false, error: 'changedScope' }
          return removeMemoryQuizEvents(course, snapshot.raw)
        }))
      }
      function download() {
        run(async () => {
          if (!await currentScope()) return { ok: false, error: 'changedScope' }
          const data = read()
          if (!historyJsonEqual(data.view, snapshot.view)
            || (include && !historyJsonEqual(data.preferences, snapshot.preferences))) {
            return { ok: false, error: 'conflict' }
          }
          const value = memorySummaryExport(course.id, data.view, include ? data.preferences.profile : null, data.now)
          const file = document.createElement('a')
          file.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
          file.download = 'learning-summary-' + course.id + '.json'
          file.click()
          setTimeout(() => URL.revokeObjectURL(file.href), 1000)
          setInclude(false)
        })
      }
      const button = (key, onClick, primary = false) => h('button', { type: 'button', onClick, disabled: busy,
        'data-memory': key, className: primary ? 'dsht-primary' : '' }, tr(key))
      const date = timestamp => Number.isFinite(timestamp)
        ? new Date(timestamp).toLocaleDateString(t('tutorial.language') === 'en' ? 'en-GB' : 'zh-CN') : '—'
      const title = h('header', { className: 'dsht-heading' },
        h('div', null, h('small', null, course.title), h('h1', null, t('teacher.memory'))),
        button('reload', () => refresh()))
      const notice = message ? h('p', { role: message === 'saved' ? 'status' : 'alert' }, tr(message)) : null
      if (!snapshot) return h('main', { className: 'dsht-controls dsht-memory' }, title, notice)
      const { view, preferences, session } = snapshot
      const { coverage, rows, recent } = view
      const partial = !coverage.quiz.available || !coverage.tutorial.available || snapshot.incomplete
      const card = (key, ...children) => h('section', { className: 'mem-card' }, h('h2', null, tr(key)), ...children)
      const actions = (...children) => h('div', { className: 'dsht-actions' }, ...children)
      const field = key => h('label', null, tr(key), h('input', { name: key, value: draft[key], maxLength: 240,
        onChange: e => setDraft({ ...draft, [key]: e.target.value }), disabled: busy }))
      const count = (key, match) => h('div', null, h('strong', null, rows.filter(match).length), tr(key))
      const range = key => {
        const item = coverage[key]
        return h('div', { className: 'mem-row' }, h('strong', null, tr(key)),
          h('span', null, item.available ? tr(item.count === 1 ? 'single' : 'records', { n: item.count }) : tr('unavailable')),
          item.count ? h('small', null, date(item.from), ' – ', date(item.to)) : null)
      }
      function skill(row) {
        const { knowledgeId, retention } = row
        return h('details', { key: knowledgeId, className: 'mem-skill' },
          h('summary', null, h('strong', null, knowledgeId), h('span', null, tr(row.status)),
            row.due ? h('b', null, tr('due')) : null),
          h('p', null, tr('independent'), ' · ', row.successfulEvidenceCount, ' / ', row.independentEvidenceCount,
            ' · ', tr('retention'), ' ', retention.success, ' / ', retention.success + retention.failure),
          h('p', null, Object.entries(row.dimensions).map(([name, n]) => tr(name) + ' ' + n).join(' · ')),
          row.nextReviewAt != null ? h('small', null, tr('dueAt'), ' · ', date(row.nextReviewAt)) : null)
      }
      return h('main', { className: 'dsht-controls dsht-memory', 'aria-busy': busy },
        title, notice, partial ? h('p', { role: 'alert' }, tr('partial')) : null,
        h('div', { className: 'mem-metrics' },
          count('weaknesses', row => ['weak', 'unstable'].includes(row.status)),
          count('hypotheses', row => row.candidate && !row.counterEvidence),
          count('due', row => row.due)),
        h('div', { className: 'mem-columns' },
          h('div', { className: 'mem-stack' },
            card('skills', h('small', null, tr('scope')),
              rows.length ? rows.slice(0, limit).map(skill) : h('p', null, tr('empty')),
              rows.length > limit ? button('more', () => setLimit(limit + 20)) : null,
              h('small', null, tr('retentionRule'))),
            card('timeline', recent.length ? recent.map((item, i) =>
              h('div', { className: 'mem-row', key: i },
                h('strong', null, item.knowledgeId), h('span', null, tr(item.outcome)),
                h('small', null, date(item.timestamp), ' · ', tr(item.source), ' · ',
                  tr(item.independent ? 'independent' : 'assisted'), item.exposed ? ' · ' + tr('exposed') : ''),
                h('details', null, h('summary', null, tr('origin')),
                  h('p', null, tr('event'), ' · ', h('code', null, item.eventId)),
                  h('p', null, tr('ref'), ' · ', item.referenceVersion),
                  h('p', null, tr('assessment'), ' · ', item.method, ' · ', item.taskType),
                  h('p', null, tr('ambiguity'), ' · ', item.uncertainty),
                  item.confirmation ? h('p', null, tr('review'), ' · ', t('tutorial.' + item.confirmation)) : null)))
              : h('p', null, tr('empty')))),
          h('aside', { className: 'mem-stack' },
            h(AutonomyPanel, { t, course, key: course.id }),
            card('identity', view.goal ? h('p', null, tr('tutorialGoal'), ' · ', view.goal) : null,
              preferences.ok ? h('form', { onSubmit: submit },
                field('goal'), field('interests'), h('small', null, tr('privacy')),
                actions(h('button', { type: 'submit', className: 'dsht-primary', disabled: busy }, tr('save')),
                  preferences.profile ? button('retract', removeProfile) : null))
                : h('p', { role: 'alert' }, tr(preferences.error))),
            card('coverage', range('quiz'), range('tutorial'), h('small', null, tr('intro')),
              preferences.profile ? h('label', { className: 'mem-toggle' }, h('input', { type: 'checkbox',
                disabled: busy, checked: include, onChange: e => setInclude(e.target.checked) }), tr('include')) : null,
              button('export', download)),
            card('controls', h('small', null, tr('deleteInfo')),
              session ? button('removeTutorial', removeTutorial) : null,
              snapshot.canRemoveQuiz ? button('removeQuiz', removeQuiz) : null))))
    }
