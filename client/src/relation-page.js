function QuizDiagram({ rows, t }) {
      const index = useMemo(() => buildRelationIndex(rows), [rows])
      return h(RelationExplorer, { index, t, quizOnly: true })
    }

    function GraphPage({ course, decks, t, initialGoal, onLaunch, resume }) {
      const [revision, refresh] = useState(0)
      const scope = useMemo(() => memoryCourseDecks(course, decks), [course, decks])
      const rows = useMemo(() => buildKnowledgeGraph(scope).rows, [scope])
      const stored = useMemo(() => readCurriculum(course.id), [course.id, revision])
      const index = useMemo(() => buildRelationIndex(rows, stored.plan?.relations, scope), [rows, scope, stored])
      const study = useMemo(() => courseGraphStudy(course, scope, readHistory(), readTeacherProgress(), Date.now()),
        [course, scope, revision])
      const preferences = useMemo(() => readAutonomy(course.id), [course.id, revision])
      const showProgress = preferences.ok && (!preferences.profile?.enabled || preferences.profile.showProgress)
      const goal = stored.plan?.objectives.find(item => item.id === initialGoal)?.knowledgeId
      useEffect(() => {
        const changed = event => {
          if (event.key === null || [CURRICULUM_STORAGE_KEY, STORAGE_KEY, HISTORY_KEY, AUTONOMY_STORAGE_KEY].includes(event.key)) refresh(n => n + 1)
        }
        window.addEventListener?.('storage', changed)
        return () => window.removeEventListener?.('storage', changed)
      }, [course.id])
      return h('div', { className: 'kg-page' },
        h('header', null, h('div', { className: 'dsht-kicker' }, course.title),
          h('h1', null, t('teacher.graph'))),
        !stored.ok ? h('p', { role: 'status' }, t('graph.unavailable')) : null,
        initialGoal && !index.byId.has(goal) ? h('p', { role: 'status' }, t('graph.unknown')) : null,
        index.staleCount ? h('p', { role: 'status' }, t('graph.stale', { n: index.staleCount })) : null,
        index.nodes.length ? h(RelationExplorer, {
          index, t, goal, key: course.id, course, decks: scope, study, showProgress, onLaunch, resume,
          stored, onRefresh: () => refresh(n => n + 1),
        })
          : h('p', null, t('graph.empty')))
    }

    function relationTitle(node) {
      return node.label ? node.label + ' · ' + node.id : node.id
    }

    function RelationExplorer({ index, t, goal, quizOnly = false, course, decks, study, showProgress,
      onLaunch, resume, stored, onRefresh }) {
      const tr = (key, args) => t('graph.' + key, args)
      const [query, search] = useState('')
      const [selected, select] = useState(index.byId.has(resume?.point) ? resume.point : index.byId.has(goal) ? goal : index.defaultId)
      const [trail, remember] = useState([])
      const [kind, filter] = useState('all')
      const [page, setPage] = useState(0)
      const term = query.trim().toLowerCase()
      const matches = useMemo(() => term
        ? index.nodes.filter(node => relationTitle(node).toLowerCase().includes(term))
        : index.nodes, [index, term])
      const current = term ? index.byId.get(term) ?? matches[0] : index.byId.get(selected) ?? index.byId.get(index.defaultId)
      const point = current?.id
      const options = matches.slice(0, 75)
      if (current && !options.includes(current)) options.push(current)
      const [destination, setDestination] = useState(resume?.destination || null)
      const [segment, setSegment] = useState({})
      const route = useMemo(() => point && destination
        ? knowledgePath(index, point === destination ? null : point, destination) : null, [index, point, destination])
      const selector = useRef(null)
      const types = quizOnly ? ['prerequisite'] : ['prerequisite', 'composition', 'related']
      const links = index.links.get(point) ?? []
      const filtered = kind === 'all' ? links : links.filter(edge => edge.type === kind)
      const pages = Math.ceil(filtered.length / 8)
      const offset = Math.max(0, Math.min(page, pages - 1))
      const visible = filtered.slice(offset * 8, offset * 8 + 8)
      const previous = trail.find(id => index.byId.has(id) && id !== point)

      const stat = study?.get(point)
      const pending = useRef(null)
      const [busy, setBusy] = useState(false)
      const [problem, setProblem] = useState('')
      const useCommitEffect = React.useLayoutEffect || useEffect
      useCommitEffect(() => () => { pending.current = null }, [])
      function cancelLaunch() {
        pending.current = null
        setBusy(false)
        setProblem('')
      }
      async function launch(id) {
        if (pending.current || !onLaunch || !current || current.issues.length) return
        const target = id === 'quiz' ? stat?.target : null
        if (id === 'quiz' && !target) return
        const token = {}
        pending.current = token
        setBusy(true)
        setProblem('')
        try {
          const latest = await teacherRequest('overview')
          if (pending.current !== token) return
          if (!teachingScopeCurrent(latest, course, decks)) return setProblem('policy.stale')
          if (target) {
            const fresh = courseGraphStudy(course, decks, readHistory(), readTeacherProgress(), Date.now())
            if (!historyJsonEqual(fresh.get(point)?.target, target)) {
              onRefresh()
              return setProblem('policy.stale')
            }
          } else {
            const store = readTutorialStore()
            if (!store.ok) return setProblem('memory.unavailable')
            if (store.sessions.some(session => session.courseId === course.id)) return setProblem('graph.resumeLesson')
          }
          onLaunch(id, { title: current.label || point, knowledgeId: point, materialId: null },
            target, null, { point, destination })
        } catch {
          if (pending.current === token) setProblem('memory.unavailable')
        } finally {
          if (pending.current === token) {
            pending.current = null
            setBusy(false)
          }
        }
      }
      function studyPanel() {
        if (quizOnly || current.issues.length) return null
        return h('div', { className: 'kg-row kg-study', 'aria-busy': busy },
          showProgress ? h('span', null, stat
            ? t('curriculum.evidence', { n: stat.success, total: stat.independent }) + (stat.due ? ' · ' + tr('reviewDue') : '')
            : tr('noEvidence')) : null,
          stat?.target ? h('button', { type: 'button', disabled: busy, 'data-graph': 'practice',
            onClick: () => launch('quiz') }, tr('practice')) : stat && showProgress ? h('small', null, tr('noPractice')) : null,
          h('button', { type: 'button', disabled: busy, 'data-graph': 'lesson',
            onClick: () => launch('tutorial') }, tr('lesson')),
          problem ? h('span', { role: 'status' }, t(problem)) : null)
      }
      function choose(id, back = false) {
        cancelLaunch()
        if (!index.byId.has(id)) return
        if (term && selected !== id) remember([selected, ...trail].slice(0, 32))
        else if (back) remember(trail.slice(trail.indexOf(id) + 1))
        else if (point && point !== id) remember([point, ...trail].slice(0, 32))
        search('')
        select(id)
        setSegment({})
        setPage(0)
        selector.current?.focus({ preventScroll: true })
      }
      function updateQuery(value) {
        cancelLaunch()
        search(value)
        setSegment({})
        setPage(0)
      }
      function steps(key) {
        const ids = route[key]
        if (!ids.length) return null
        const start = (segment[key] || 0) * 10
        const turn = delta => setSegment(old => ({ ...old, [key]: (old[key] || 0) + delta }))
        return h('div', { className: 'kg-steps' },
          h('small', null, tr(key), ' · ', ids.length),
          h('div', { className: 'kg-row' },
            start ? h('button', { type: 'button', onClick: () => turn(-1) }, tr('earlier')) : null,
            ids.slice(start, start + 10).map((id, i) => {
              const node = index.byId.get(id)
              return h('button', { type: 'button', 'data-route': key, 'data-step': id, key: id,
                'aria-current': point === id ? 'step' : undefined, onClick: () => choose(id),
                title: relationTitle(node) }, h('span', null, start + i + 1), node.label || id)
            }),
            start + 10 < ids.length ? h('button', { type: 'button', onClick: () => turn(1) }, tr('more')) : null))
      }
      function pathPanel() {
        if (!route) return null
        return h('section', { className: 'kg-route' },
          h('div', { className: 'kg-row' },
            h('strong', null, tr('destination'), ' · ', index.byId.get(destination)?.label || destination),
            h('button', { type: 'button', onClick: () => { cancelLaunch(); setDestination(null) } }, tr('unpin'))),
          route.status !== 'ok' ? h('p', { role: 'status' }, tr(route.status)) :
            point === destination ? h('p', null, tr('origin')) : null,
          steps('path'), steps('order'), steps('blocked'))
      }
      function label(node) {
        return h('span', { className: 'kg-name' },
          h('strong', null, node.label || node.id), node.label ? h('small', null, node.id) : null)
      }
      function issues(node) {
        return node.issues.map(key => t('map.issue.' + key)).join(' · ')
      }
      function arm(incoming) {
        const group = visible.filter(edge => (edge.to === point) === incoming)
        const height = group.length * 88
        return h('div', { className: 'kg-arm ' + (incoming ? 'kg-in' : 'kg-out') },
          group.length ? h('svg', { viewBox: '0 0 100 ' + height, preserveAspectRatio: 'none',
            'aria-hidden': true, focusable: false },
          group.map((edge, i) => {
            const a = incoming ? i * 88 + 44 : height / 2
            const b = incoming ? height / 2 : i * 88 + 44
            return h('g', { key: curriculumRelationKey(edge), className: 'kg-' + edge.type },
              h('path', { 'data-edge': edge.type, d: 'M0 ' + a + ' C46 ' + a + ' 54 ' + b + ' 98 ' + b,
                fill: 'none', stroke: 'currentColor', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }),
              edge.type !== 'related' ? h('polygon', { points: '89,' + (b-5) + ' 100,' + b + ' 89,' + (b+5),
                fill: 'currentColor' }) : null)
          })) : null,
          group.map(edge => {
            const node = index.byId.get(incoming ? edge.from : edge.to)
            const type = edge.type === 'related' ? 'related' : edge.type === 'composition'
              ? incoming ? 'partIn' : 'partOut' : incoming ? 'incoming' : 'outgoing'
            const info = tr(type) + ' · ' + relationTitle(node) + (issues(node) ? ' · ' + issues(node) : '')
            return h('button', { type: 'button', key: curriculumRelationKey(edge), className: 'kg-node kg-' + edge.type,
              'data-node': node.id, 'aria-label': info, title: info, onClick: () => choose(node.id) },
            h('span', { className: 'kg-kind' }, node.issues.length ? '⚠ ' : '', tr(type)), label(node))
          }))
      }
      return h('section', { className: 'kg-view', 'aria-label': t('teacher.graph') },
        h('div', { className: 'kg-row kg-toolbar' },
          h('input', { type: 'search', 'aria-label': tr('search'), placeholder: tr('search'), value: query,
            onChange: e => updateQuery(e.target.value) }),
          h('select', { ref: selector, name: 'point', value: point ?? '', 'aria-label': tr('point'), disabled: !current,
            onChange: e => choose(e.target.value) },
          options.map(node => h('option', { key: node.id, value: node.id }, relationTitle(node)))),
          quizOnly ? null : h('select', { 'aria-label': tr('filter'), name: 'relation', value: kind,
            onChange: e => { filter(e.target.value); setPage(0) } },
          ['all', ...types].map(key => h('option', { value: key, key }, tr(key)))),
          h('button', { type: 'button', 'data-graph': 'back', disabled: !term && !previous, onClick: () => term ? updateQuery('') : choose(previous, true) }, '↶ ', tr('back'))),
        matches.length > 75 ? h('p', null, tr('limit', { n: matches.length })) : null,
        h('div', { className: 'kg-row kg-legend' },
          h('span', null, tr('count', { n: index.nodes.length, m: index.edges.length })),
          types.map(key => h('span', { key, className: 'kg-' + key },
            h('i', { 'aria-hidden': true }), tr(key)))),
        !current ? h('p', { role: 'status' }, t('map.empty')) : h(React.Fragment, null,
          h('div', { className: 'kg-board' }, arm(true),
            h('div', { className: 'kg-center', 'aria-live': 'polite' },
              h('span', { className: 'kg-kind' }, tr('center')), label(current),
              h('small', null, tr('links', { n: links.length }))), arm(false)),
          h('div', { className: 'kg-row kg-caption' },
            h('span', null, quizOnly ? tr('quiz') : !links.length ? tr('single') : !visible.length ? tr('noLink') : tr('hint')),
            pages > 1 ? h('div', { className: 'kg-row' },
              h('button', { type: 'button', disabled: !offset, onClick: () => setPage(offset - 1) }, tr('prev')),
              h('span', null, (offset + 1) + ' / ' + pages),
              h('button', { type: 'button', disabled: offset + 1 >= pages, onClick: () => setPage(offset + 1) }, tr('next'))) : null),
          h('div', { className: 'kg-selection' },
            h('div', { className: 'kg-row' }, h('strong', null, relationTitle(current)),
              destination !== point ? h('button', { type: 'button', onClick: () => {
                cancelLaunch(); setDestination(point); setSegment({})
              } }, tr('pin')) : null),
            current.issues.length ? h('span', { className: 'kg-warning' }, issues(current)) : null, studyPanel()),
          pathPanel(),
          quizOnly ? null : h(GraphReview, { t, index, study, point, onChoose: choose, showProgress }),
          quizOnly ? null : h(GraphEdit, { t, index, course, decks, point, stored, onRefresh })))
    }
