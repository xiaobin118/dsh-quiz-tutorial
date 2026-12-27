/** Teacher shell. Quiz owns its progress, navigation and history as before. */

    const TEACHER_ACTIVE_KEY = 'dsh-teacher:activeCourse'

    function TeacherIcon({ name }) {
      const paths = {
        teacher: 'M2 8l10-5 10 5-10 5L2 8z M6 10v6q6 5 12 0v-6M22 8v8',
        quiz: 'M5 3h14v18H5z M8 8l1.5 1.5L12 7m2 1h2M8 15l1.5 1.5L12 14m2 1h2',
        graph: 'M9 4h6v5H9z M12 9v4M5 16v-3h14v3M2 16h6v5H2zM16 16h6v5h-6z',
        policy: 'M12 2L22 12 12 22 2 12zM8 12l3 3 5-6',
        curriculum: 'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 15l2 2 5-5',
        memory: 'M5 4h14v16H5zM3 8h4M3 12h4M3 16h4M10 9h6M10 13h6',
        tutorial: 'M3 4h18v13H9l-5 4v-4H3z M7 9h10M7 13h6',
        notes: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
        lab: 'M8 3h8M10 3v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
        add: 'M12 5v14M5 12h14',
      }
      return h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: false }, h('path', { d: paths[name] || paths.teacher }))
    }

    function TeacherCourseForm({ t, busy, onCreate, onCancel }) {
      const [error, setError] = useState(false)
      function submit(event) {
        event.preventDefault()
        const fields = event.currentTarget.elements
        const value = name => fields.namedItem(name).value.trim()
        const id = value('id')
        const title = value('title')
        const description = value('description')
        const subjectAliases = [...new Set(value('subjectAliases').split(/[,，\n]/).map(s => s.trim()).filter(Boolean))]
        if (!title || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)
          || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id)
          || subjectAliases.length > 50 || subjectAliases.some(s => s.length > 120)) {
          setError(true)
          return
        }
        setError(false)
        onCreate({ id, title, ...(description ? { description } : {}), ...(subjectAliases.length ? { subjectAliases } : {}) })
      }
      function field(name, required, maxLength) {
        return h('label', { key: name }, t('teacher.field.' + name),
          h(name === 'description' ? 'textarea' : 'input', {
            name, required, maxLength, disabled: busy, autoFocus: name === 'title',
            placeholder: t('teacher.example.' + name),
          }))
      }
      return h('form', { className: 'dsht-form', onSubmit: submit },
        h('div', { className: 'dsht-fields' }, field('title', true, 120), field('id', true, 64)),
        field('subjectAliases', false), field('description', false, 600),
        h('p', null, t('teacher.aliasHelp')),
        error ? h('p', { role: 'alert' }, t('teacher.invalid')) : null,
        h('div', { className: 'dsht-actions' },
          h('button', { type: 'submit', className: 'dsht-primary', disabled: busy },
            t(busy ? 'teacher.saving' : 'teacher.create')),
          h('button', { type: 'button', disabled: busy, onClick: onCancel }, t('teacher.cancel'))))
    }

    function TeacherPage({ t, onBack }) {
      const [data, setData] = useState(null)
      const [activeId, setActiveId] = useState(() => {
        try { return window.localStorage.getItem(TEACHER_ACTIVE_KEY) } catch { return null }
      })
      const [focus, setFocus] = useState('')
      const [module, setModule] = useState(null)
      const [creating, setCreating] = useState(false)
      const [busy, setBusy] = useState(false)
      const [failure, setFailure] = useState(null)
      const sequence = useRef(0)
      const saving = useRef(false)

      function selectCourse(id) {
        setFocus('')
        setActiveId(id)
        setCreating(false)
        setFailure(null)
        try {
          if (id) window.localStorage.setItem(TEACHER_ACTIVE_KEY, id)
          else window.localStorage.removeItem(TEACHER_ACTIVE_KEY)
        } catch { /* A disabled preference store must not prevent navigation. */ }
      }

      async function load(input) {
        if (saving.current) return
        const token = ++sequence.current
        let action = input ? 'create' : 'overview'
        saving.current = Boolean(input)
        setBusy(true)
        setFailure(null)
        try {
          if (input) {
            await teacherRequest('create', input)
            if (token !== sequence.current) return
            selectCourse(input.id)
            action = 'overview'
          }
          const result = await teacherRequest('overview')
          if (token === sequence.current) setData(result)
        } catch (error) {
          if (token === sequence.current) setFailure({
            action, detail: typeof error?.message === 'string' ? error.message : '',
          })
        } finally {
          if (token === sequence.current) {
            saving.current = false
            setBusy(false)
          }
        }
      }

      const [preferenceRevision, invalidatePreferences] = useState(0)
      const [evidenceRevision, invalidateEvidence] = useState(0)
      useEffect(() => {
        load()
        function changed(event) {
          if (event.key === null || event.key === STORAGE_KEY || event.key === HISTORY_KEY) invalidateEvidence(n => n + 1)
          if (event.key === null || event.key === AUTONOMY_STORAGE_KEY) invalidatePreferences(n => n + 1)
        }
        window.addEventListener?.('storage', changed)
        return () => {
          sequence.current++
          window.removeEventListener?.('storage', changed)
        }
      }, [])
      const hidden = useMemo(() => {
        if (module) return null
        const settings = readAutonomyProfiles()
        return new Set(settings.ok ? settings.profiles
          .filter(row => row.enabled && !row.showProgress).map(row => row.courseId) : [])
      }, [module, preferenceRevision])

      const course = module?.course || data?.courses.find(item => item.id === activeId) || null
      const catalogue = useMemo(() => {
        const progress = readTeacherProgress()
        const entries = new Map()
        for (const deck of data?.decks || []) {
          const total = deck.questions.length
          const readable = progress === null || validQuizProgress(progress, [deck])
          const done = readable ? deck.questions.reduce((n, q) =>
            n + Number(storedQuizAnswer(progress?.answers, deck.id, q.id) !== undefined), 0) : null
          entries.set(deck.id, { deck, total, done })
        }
        return entries
      }, [data, module, evidenceRevision])
      const scope = useMemo(() => course
        ? course.deckIds.map(id => catalogue.get(id)?.deck).filter(Boolean)
        : data?.decks || [], [course, catalogue, data])
      const plan = useMemo(() => data && !module ? teacherPlan(scope, course) : null, [data, module, scope, course, evidenceRevision])
      const available = TEACHER_MODULES.filter(item => !item.requiresCourse || course)

      function open(id, target = null, all = false, initialGoal = '') {
        setModule({ id, initialGoal, target, globalOrigin: module?.globalOrigin, course: all ? null : course, decks: all ? data?.decks || [] : scope })
      }
      function launch(id, objective, target = null, action = null, graphView = null) {
        setModule({ id, course, decks: scope, objective, target, fromPlan: module?.id, initialGoal: module?.initialGoal, action, graphView, globalOrigin: module?.globalOrigin })
      }
      function leave() {
        if (module?.fromPlan === 'graph') return setModule({
          id: 'graph', globalOrigin: module.globalOrigin, course: module.course, decks: module.decks, initialGoal: module.initialGoal, graphView: module.graphView,
        })
        if (module?.fromPlan) return open(module.fromPlan, null, false, module.initialGoal)
        if (module?.globalOrigin) return setModule({ id: 'global', resume: module.globalOrigin })
        setModule(null)
        load()
      }
      function button(label, click, icon, className, extra) {
        return h('button', { type: 'button', className, onClick: click, ...extra }, icon, label)
      }
      const back = h(ChevronIcon, { direction: 'left' })
      const allQuiz = button(t('teacher.allQuiz'), () => open('quiz', null, true), h(TeacherIcon, { name: 'quiz' }))
      if (module?.id === 'global') return h(GlobalGraphPage, {
        t, courses: data.courses, decks: data.decks, onBack: leave, resume: module.resume, initialCourse: activeId,
        onOpen: (id, point, globalOrigin) => {
          const owner = data.courses.find(item => item.id === id)
          if (owner) setModule({ id: 'graph', course: owner, decks: memoryCourseDecks(owner, data.decks),
            graphView: { point }, globalOrigin })
        },
      })
      if (module) {
        const Panel = teacherPanel(module.id)
        const panel = h(Panel, {
          t, course: module.course, decks: module.decks, onBack: leave,
          ...(module.initialGoal ? { initialGoal: module.initialGoal } : {}),
          ...(module.target ? { initialTarget: module.target } : {}),
          ...(['curriculum', 'policy'].includes(module.id) ? { onLaunch: launch, onPlan: () => open('curriculum') } : {}),
          ...(module.id === 'graph' ? { onLaunch: launch, resume: module.graphView } : {}),
          ...(module.id === 'tutorial' && module.fromPlan === 'graph' ? { graphEntry: true, key: 'graph-tutorial' } : {}),
          ...(module.action ? { suggestedAction: module.action } : {}),
          ...(module.objective ? { objective: module.objective, verificationTopic: module.objective.knowledgeId } : {}),
        })
        if (module.id === 'quiz') return panel
        return h('div', { className: 'dsht-shell' },
          h('nav', { className: 'dsht-bar dsht-controls', 'aria-label': t('teacher.modules') },
            button(module.fromPlan ? t('teacher.' + module.fromPlan)
              : module.globalOrigin ? t('teacher.global') : module.course?.title || t('teacher.return'), leave, back, 'dsht-link'),
            h('div', { className: 'dsht-actions' }, available.map(item =>
              button(t(item.labelKey), () => open(item.id), null, '', {
                key: item.id, 'aria-current': item.id === module.id ? 'page' : undefined,
              })))),
          h('div', { className: 'dsht-module' }, panel))
      }

      function progress(ids) {
        let total = 0
        let done = 0
        for (const id of ids) {
          const entry = catalogue.get(id)
          if (entry?.done === null) return h('span', { className: 'dsht-secondary' }, t('teacher.progressUnavailable'))
          if (entry) { total += entry.total; done += entry.done }
        }
        return h('span', { className: 'dsht-progress' },
          h('span', null, t('teacher.progress', { done, total })),
          h('progress', { value: done, max: total || 1, 'aria-label': t('teacher.progress', { done, total }) }))
      }
      function courseCard(item) {
        return h('button', { key: item.id, type: 'button', className: 'dsht-card', onClick: () => selectCourse(item.id) },
          h('span', { className: 'dsht-card-top' },
            h('span', { className: 'dsht-icon' }, h(TeacherIcon, { name: 'notes' })), h(ChevronIcon)),
          h('strong', null, item.title),
          h('span', { className: 'dsht-secondary' }, t('teacher.contents', {
            decks: item.deckIds.length, materials: item.materials.length,
          })),
          hidden.has(item.id) ? null : progress(item.deckIds))
      }
      function deckList(ids, label) {
        return h('details', { className: 'dsht-list' },
          h('summary', null, h(ChevronIcon), label, ' · ', ids.length),
          ids.length ? h('ul', null, ids.map(id => {
            const item = catalogue.get(id)
            return h('li', { key: id },
              h('span', null, item?.deck.title || id),
              item ? h('span', null, item.deck.subject || t('folder.uncategorized'),
                hidden.has(course?.id) || item.done === null ? null : ' · ' + item.done + ' / ' + item.total) : null)
          })) : h('p', null, t('teacher.emptyDecks')))
      }

      function suggestion() {
        const action = plan.action
        const read = action === 'read' && available.some(item => item.id === 'notes')
        const label = read ? 'teacher.notes' : plan.target ? 'teacher.begin' : 'teacher.quiz'
        const click = () => read ? open('notes') : open('quiz', plan.target)
        return h('section', { className: course ? 'dsht-plan dsht-quick' : 'dsht-plan' },
          h('div', { className: 'dsht-kicker' }, t(course ? 'journey.quick' : 'teacher.suggest')),
          h('h2', null, t('teacher.action.' + action)),
          h('div', { className: 'dsht-plan-meta' },
            plan.knowledgeId ? h('span', null, plan.knowledgeId) : null,
            plan.dueCount > 0 ? h('span', null, t('teacher.due', { n: plan.dueCount })) : null),
          h('div', { className: 'dsht-actions' },
            button(t(label), click, h(TeacherIcon, { name: read ? 'notes' : 'quiz' }), 'dsht-primary'),
            !course ? available.filter(item => item.id !== 'quiz').map(item =>
              button(t(item.labelKey), () => open(item.id), h(TeacherIcon, { name: item.id }), '', { key: item.id })) : null),
          h('svg', { className: 'dsht-books', viewBox: '0 0 234 184', fill: 'none', 'aria-hidden': true },
            h('ellipse', { cx: 114, cy: 151, rx: 103, ry: 22, fill: 'currentColor', opacity: 0.09 }),
            h('path', { d: 'M19 31q12 0 12-13 0 13 12 13-12 0-12 13 0-13-12-13ZM205 25h10m-5-5v10M7 126h10m-5-5v10',
              stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', opacity: 0.65 }),
            [0, 1, 2].map(i => h('g', { key: i, transform: 'translate(' + [23, 4, 18][i] + ' ' + (69 - 28 * i) + ')' },
              h('path', { d: 'M14 46L107 10L192 38V59L99 96L15 68Q5 55 14 46Z', fill: 'var(--dsw-alias-bg-layer-1)', stroke: 'currentColor', strokeWidth: 2, strokeLinejoin: 'round' }),
              h('path', { d: 'M14 46L107 10L192 38L99 76Z', fill: 'currentColor', opacity: [0.55, 0.24, 0.96][i] }),
              h('path', { d: 'M99 76L14 46Q5 55 15 68L99 96Z', fill: 'currentColor', opacity: [0.73, 0.44, 0.85][i] }),
              h('path', { d: 'M104 81L187 48M104 88L187 55', stroke: 'currentColor', opacity: 0.4 }),
              i === 1 ? h('path', { d: 'M144 69l16-6v27l-8-3-8 10Z', fill: 'var(--dsw-alias-label-primary)' }) : null,
              i === 2 ? h('path', { d: 'M72 37L109 23M82 41L123 26', stroke: 'var(--dsw-alias-bg-layer-1)', strokeWidth: 3 }) : null))))
      }

      return h('div', { className: 'dsht-shell dsht-controls' },
        h('header', { className: 'dsht-bar' },
          h('div', { className: 'dsht-brand' }, h(TeacherIcon, { name: 'teacher' }), t('teacher.title')),
          h('div', { className: 'dsht-actions' },
            data ? button(t('teacher.global'), () => setModule({ id: 'global' }),
              h(TeacherIcon, { name: 'graph' }), '', { disabled: busy }) : null, allQuiz,
            button(t('teacher.refresh'), () => load(), h(RefreshIcon), '', { disabled: busy }),
            button(t('app.back'), onBack, back, 'dsht-link'))),
        h('main', { className: 'dsht-scroll', key: course?.id || '' },
          h('div', { className: 'dsht-content' },
            course ? button(t('teacher.courses'), () => selectCourse(null), back, 'dsht-link') : null,
            h('div', { className: 'dsht-heading' },
              h('div', null,
                h('h1', null, course?.title || t('teacher.courses')),
                course?.description ? h('p', null, course.description) : null),
              course ? (hidden.has(course.id) ? null : progress(course.deckIds)) :
                button(t('teacher.create'), () => setCreating(!creating), h(TeacherIcon, { name: 'add' }), '', {
                  'aria-expanded': creating, disabled: busy || !data,
                })),
            creating ? h(TeacherCourseForm, { t, busy, onCreate: load, onCancel: () => setCreating(false) }) : null,
            failure ? h('div', { className: 'dsht-alert', role: 'alert' },
              t(failure.action === 'create' ? 'teacher.createFailed' : 'teacher.failed'), ' ', failure.detail,
              failure.action === 'overview' ? button(t('refresh.retry'), () => load()) : null) : null,
            busy ? h('p', { role: 'status' }, t('teacher.loading')) : null,
            data?.errors?.length ? h('details', { className: 'dsht-alert' },
              h('summary', null, t('teacher.errors', { n: data.errors.length })),
              data.errors.map((message, index) => h('p', { key: index }, message))) : null,
            course ? h(CourseJourney, { key: course.id, t, course, decks: scope, focus, setFocus,
              onLaunch: launch, onOpen: id => open(id, null, false, id === 'policy' ? focus : '') }) : null,
            plan && (!course || !focus) ? suggestion() : null,
            data && course ? h(React.Fragment, null,
              h('div', { className: 'dsht-heading dsht-tools-heading' },
                h('h2', null, t('teacher.modules')),
                h('div', { className: 'dsht-actions' },
                  button(t('teacher.roadmap'), () => setModule({ id: 'global', resume: { roadmap: true } }),
                    h(TeacherIcon, { name: 'graph' }), 'dsht-link'),
                  button(t('teacher.graph'), () => open('graph', null, false, focus), h(TeacherIcon, { name: 'graph' }), 'dsht-link'),
                  button(t('teacher.policy'), () => open('policy'), h(TeacherIcon, { name: 'policy' }), 'dsht-link'),
                  button(t('teacher.curriculum'), () => open('curriculum'), h(TeacherIcon, { name: 'curriculum' }), 'dsht-link'),
                  button(t('teacher.memory'), () => open('memory'), h(TeacherIcon, { name: 'memory' }), 'dsht-link'))),
              h('div', { className: 'dsht-grid dsht-tools' },
                available.filter(item => !['memory', 'curriculum', 'policy', 'graph'].includes(item.id)).map(item => h('button', {
                  type: 'button', key: item.id, className: 'dsht-card', onClick: () => open(item.id),
                }, h('span', { className: 'dsht-card-top' },
                  h('span', { className: 'dsht-icon', 'data-module': item.id }, h(TeacherIcon, { name: item.id })), h(ChevronIcon)),
                h('strong', null, t(item.labelKey)), h('span', { className: 'dsht-secondary' }, t(item.labelKey + 'Hint'))))),
              deckList(course.deckIds, t('teacher.courseDecks')),
              course.materials.length ? h('details', { className: 'dsht-list' },
                h('summary', null, h(ChevronIcon), t('teacher.materials'), ' · ', course.materials.length),
                h('ul', null, course.materials.map(item => h('li', { key: item.id }, item.label)))) : null)
              : data ? h(React.Fragment, null,
                data.courses.length ? h('div', { className: 'dsht-grid' }, data.courses.map(courseCard))
                  : h('p', { className: 'dsht-empty' }, t('teacher.empty')),
                deckList(data.unassigned, t('teacher.unassigned'))) : null)))
    }
