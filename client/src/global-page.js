// The global graph is a read-only projection. Launches go through a single
// owning course so evidence and question eligibility keep their normal scope.
function GlobalGraphPage({ t, courses: localCourses, decks: localDecks, onBack, onOpen, resume, initialCourse }) {
      const [sample, setSample] = useState(false)
      const [roadmap, setRoadmap] = useState(Boolean(resume?.roadmap))
      const [courseId, setCourse] = useState(resume?.courseId || initialCourse)
      const [exampleId, setExample] = useState('os')
      const english = t('tutorial.language') === 'en'
      const examples = useMemo(() => sample ? sampleRoadmaps(english) : null, [sample, english])
      const courses = examples?.courses ?? localCourses
      const decks = examples?.decks ?? localDecks
      const container = useRef(null)
      const goTop = () => container.current?.scrollTo?.(0, 0)
      const tr = (key, params) => t('global.' + key, params)
      const [stored, setStored] = useState(() => readGlobalViews())
      const [selection, update] = useState(resume?.selection ?? null)
      const [view, setView] = useState(resume?.view ?? '')
      const [name, setName] = useState('')
      const [message, report] = useState('')
      const [busy, setBusy] = useState(false)
      const [ask, confirm] = useState(false)
      const [page, turn] = useState(resume?.page ?? 0)
      const [focus, show] = useState(resume || null)
      const [generation, reset] = useState(0)
      const pending = useRef(false)
      const titles = useMemo(() => new Map(courses.map(c => [c.id, c.title])), [courses])
      const { index, owners, bridges: connections, courseTopics, truncated } = useMemo(
        () => buildGlobalIndex(courses, decks, sample ? null : selection), [courses, decks, selection, sample])
      const available = courses.filter(c => courseTopics.has(c.id))
      const course = available.find(c => c.id === (sample ? exampleId : courseId)) ?? available[0]
      // Lead with the selected course's connections while keeping other
      // courses reachable, including when the learner switches subjects.
      const bridges = useMemo(() => {
        if (!course) return connections
        const related = edge => edge.fromCourse === course.id || edge.toCourse === course.id
        return [...connections.filter(related), ...connections.filter(edge => !related(edge))]
      }, [connections, course])
      const active = [...courseTopics.keys()]
      const views = stored.ok ? stored.views : []
      const matches = views.find(item => item.name === view && historyJsonEqual(item.courseIds, selection))
      const missing = selection ? selection.filter(id => !titles.has(id)).length : 0
      const issues = index.nodes.filter(node => node.issues.length).length
      const pages = Math.ceil(bridges.length / 3)
      const offset = Math.max(0, Math.min(page, pages - 1))
      const button = (label, onClick, props) => h('button', { type: 'button', onClick, ...props }, label)

      useEffect(() => {
        function changed(event) {
          if (event.key !== GLOBAL_VIEWS_KEY && event.key !== null) return
          setStored(readGlobalViews())
          confirm(false)
          report('conflict')
        }
        window.addEventListener?.('storage', changed)
        return () => window.removeEventListener?.('storage', changed)
      }, [])

      function switchSource(next) {
        if (sample === next) return
        setSample(next)
        setRoadmap(true)
        confirm(false)
        report('')
        turn(0)
        locate(null)
        goTop()
      }
      function locate(point, destination = null) {
        show(point ? { point, destination } : null)
        reset(n => n + 1)
      }
      function choose(ids, viewName = '') {
        update(ids)
        setView(viewName)
        confirm(false)
        report('')
        turn(0)
        locate(null)
      }
      function toggle(id) {
        choose(courseTopics.has(id) ? active.filter(value => value !== id) : [...active, id])
      }
      async function persist(type) {
        if (pending.current || !stored.ok || (type === 'delete' && !matches)) return
        pending.current = true
        setBusy(true)
        try {
          const result = await commitGlobalViews(stored, type === 'save'
            ? { type, name, courseIds: active } : { type, name: view })
          if (!result.ok) {
            if (result.error === 'conflict') setStored(readGlobalViews())
            return report(result.error)
          }
          setStored(result)
          const item = type === 'save' && result.views.find(entry => entry.name === name.trim())
          update(item ? item.courseIds : active)
          setView(item ? item.name : '')
          setName('')
          report(item ? 'saved' : 'deleted')
        } catch {
          report('unavailable')
        } finally {
          confirm(false)
          pending.current = false
          setBusy(false)
        }
      }
      function toolbar() {
        return h('section', { className: 'kg-view gg-controls' },
          h('div', { className: 'kg-row' },
            h('label', { className: 'kg-row' }, tr('view'),
              h('select', { name: 'view', value: matches ? view : selection ? ' ' : '', disabled: busy,
                onChange: e => {
                  const value = e.target.value
                  if (!value) return choose(null)
                  const item = views.find(v => v.name === value)
                  if (item) choose(item.courseIds, item.name)
                } },
              h('option', { value: '' }, tr('all')),
              selection && !matches ? h('option', { value: ' ', disabled: true }, tr('custom')) : null,
              views.map(item => h('option', { key: item.name, value: item.name }, item.name)))),
            h('span', null, tr('scope', { n: active.length })),
            matches && !ask ? button(tr('remove'), () => confirm(true), { disabled: busy }) : null,
            matches && ask ? h(React.Fragment, null,
              button(tr('confirm'), () => persist('delete'), { disabled: busy }),
              button(tr('cancel'), () => confirm(false), { disabled: busy })) : null),
          h('details', null, h('summary', null, tr('courses')),
            h('div', { className: 'gg-choices' }, courses.map(c => h('label', { key: c.id },
              h('input', { type: 'checkbox', 'data-course': c.id, disabled: busy,
                checked: courseTopics.has(c.id), onChange: () => toggle(c.id) }), c.title, h('small', null, c.id)))),
            h('p', null, tr('privacy')),
            h('div', { className: 'kg-row' },
              h('input', { name: 'viewName', value: name, placeholder: tr('name'), 'aria-label': tr('name'),
                maxLength: GLOBAL_VIEW_NAME_MAX, disabled: busy || !stored.ok, onChange: e => setName(e.target.value) }),
              button(tr('save'), () => persist('save'), { disabled: busy || !stored.ok || !active.length || !name.trim() }))),
          missing ? h('p', { role: 'status' }, tr('missing', { n: missing })) : null,
          !stored.ok || message ? h('p', { role: 'status' }, tr(stored.ok ? message : 'unavailable')) : null)
      }
      function connection(edge) {
        const shared = edge.type === 'shared'
        const endpoint = (course, id) => h('span', null,
          h('small', null, titles.get(course)), h('strong', null, index.byId.get(id).label || id))
        return button(h(React.Fragment, null,
          h('span', { className: 'gg-kind' }, tr(edge.type)),
          h('span', { className: 'gg-pair' }, endpoint(edge.fromCourse, edge.from),
            h('b', { 'aria-hidden': true }, shared ? '↔' : '→'), endpoint(edge.toCourse, edge.to))),
        () => locate(edge.from, shared ? null : edge.to), {
          key: JSON.stringify(edge), 'data-bridge': edge.type, title: shared ? edge.from : edge.from + ' → ' + edge.to,
        })
      }
      const globalGraph = {
        owners, titles,
        remember: (point, destination) => show({ point, destination }),
        open(id, point, destination) {
          if (!sample) return onOpen(id, point, { point, destination, selection, view, courseId, page: offset })
          setExample(id)
          setRoadmap(true)
          locate(point, destination)
          goTop()
        },
      }
      function tab(label, selected, fn) {
        return button(label, fn, { 'aria-pressed': selected, disabled: busy })
      }
      return h('div', { className: 'dsht-shell' },
        h('nav', { className: 'dsht-bar dsht-controls' },
          button(tr('home'), onBack, { className: 'dsht-link' }),
          h('span', { className: 'dsht-brand' }, h(TeacherIcon, { name: 'graph' }), t('teacher.global'))),
        h('main', { className: 'dsht-module', ref: container },
          h('div', { className: 'kg-page gg-page' },
            h('header', null, h('div', { className: 'dsht-kicker' }, t('teacher.title')),
              h('h1', null, t(roadmap ? 'teacher.roadmap' : 'teacher.global')),
              h('p', null, tr(roadmap ? 'courseIntro' : 'intro'))),
            h('div', { className: 'kg-view gg-tabs' },
              h('div', { className: 'kg-row' }, tab(tr('mine'), !sample, () => switchSource(false)),
                tab(tr('samples'), sample, () => switchSource(true))),
              h('div', { className: 'kg-row' }, tab(t('teacher.roadmap'), roadmap, () => {
                const ids = owners.get(focus?.point)
                if (!roadmap && ids?.length && !ids.includes(course?.id)) {
                  if (sample) setExample(ids[0])
                  else setCourse(ids[0])
                }
                setRoadmap(true)
              }),
                tab(tr('linksTab'), !roadmap, () => setRoadmap(false)))),
            sample ? h('div', { className: 'gg-example' }, tr('example')) : toolbar(),
            roadmap ? h(CourseRoadmap, {
              key: JSON.stringify([sample, course?.id]), t, decks, courses: available, course, sample,
              highlight: focus?.point, onCourse: id => {
                if (sample) setExample(id)
                else setCourse(id)
                turn(0)
                locate(null)
              },
              onPoint: id => {
                locate(id, id)
                setRoadmap(false)
                goTop()
              },
            }) : !index.nodes.length ? h('p', { role: 'status' }, tr('empty')) : h(React.Fragment, null,
              h('section', { className: 'kg-view gg-links' },
                h('div', { className: 'kg-row' }, h('h2', null, tr('links'), ' · ', bridges.length, truncated ? '+' : ''),
                  pages > 1 ? h('div', { className: 'kg-row' },
                    button(t('graph.prev'), () => turn(offset - 1), { disabled: !offset }),
                    h('small', null, (offset + 1) + ' / ' + pages),
                    button(t('graph.next'), () => turn(offset + 1), { disabled: offset + 1 === pages })) : null),
                h('small', null, tr(bridges.length ? 'hint' : 'none')),
                truncated ? h('div', null, tr('limit')) : null,
                issues ? h('div', { role: 'status' }, tr('problems', { n: issues })) : null,
                bridges.length ? h('div', { className: 'gg-cards' }, bridges.slice(offset * 3, offset * 3 + 3).map(connection)) : null),
              h(RelationExplorer, { key: generation, t, index, globalGraph, resume: focus,
                goal: bridges[0]?.from })))))
    }
