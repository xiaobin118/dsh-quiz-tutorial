function CurriculumPage({ t, course, decks, onLaunch }) {
      const tr = (key, args) => t('curriculum.' + key, args)
      const [data, setData] = useState(null)
      const [editor, setEditor] = useState(null)
      const [message, setMessage] = useState(null)
      const [busy, setBusy] = useState(false)
      const pending = useRef(false)
      const alive = useRef(false)
      const nodes = useMemo(() => {
        const { known, nodes } = curriculumGraph(memoryCourseDecks(course, decks), null, [])
        return new Map([...known].map(id => [id, nodes.get(id) || { id, label: '', prerequisites: [] }]))
      }, [course, decks])
      const graph = [...nodes.values()]
      const materials = course.materials || []

      function read() {
        const stored = readCurriculum(course.id)
        if (!stored.ok) return stored
        const history = readHistory()
        const now = Date.now()
        const memory = buildLearningMemory({ course, decks, history, tutorial: readTutorialStore(), now })
        const view = buildDailyCurriculum({ course, decks, plan: stored.plan, memory,
          history, progress: readTeacherProgress(), now })
        const profile = readAutonomy(course.id).profile
        return { ...stored, view, showProgress: !profile?.enabled || profile.showProgress, skills: new Map(memory.rows.map(row => [row.knowledgeId, row])) }
      }
      function refresh(notice = null) {
        const state = read()
        setData(state.ok ? state : null)
        setMessage(state.ok ? notice : state.error)
        setEditor(null)
      }
      useEffect(() => {
        alive.current = true
        refresh()
        const invalidate = event => {
          if (event.key === AUTONOMY_STORAGE_KEY) {
            const profile = readAutonomy(course.id).profile
            setData(previous => previous && { ...previous, showProgress: !profile?.enabled || profile.showProgress })
          }
          if (event.key === null || [CURRICULUM_STORAGE_KEY, HISTORY_KEY, TUTORIAL_STORAGE_KEY,
            STORAGE_KEY].includes(event.key)) {
            setData(null)
            setMessage('conflict')
          }
        }
        window.addEventListener?.('storage', invalidate)
        return () => {
          alive.current = false
          window.removeEventListener?.('storage', invalidate)
        }
      }, [course.id])

      async function run(work) {
        if (pending.current) return
        pending.current = true
        setBusy(true)
        setMessage(null)
        try {
          await work()
        } catch {
          if (alive.current) setMessage('unavailable')
        } finally {
          pending.current = false
          if (alive.current) setBusy(false)
        }
      }
      function save(type, fields = {}) {
        run(async () => {
          const action = type ? { type, revision: data.plan.revision, ...fields } : null
          const result = await commitCurriculum(data.plan, action, Date.now())
          if (!alive.current) return
          if (!result.ok) return setMessage(result.error)
          refresh(result.degraded ? 'degraded' : 'saved')
        })
      }
      function launch(row, scheduled, test = false) {
        run(async () => {
          const latest = await teacherRequest('overview')
          if (!alive.current) return
          const current = latest.courses.find(item => item.id === course.id)
          const snapshot = quizCourseSnapshot(latest, course)
          const byId = new Map(snapshot?.decks.map(d => [d.id, d]))
          if (!snapshot || byId.size !== decks.length || !historyJsonEqual(current, course)
            || decks.some(deck => !historyJsonEqual(byId.get(deck.id), deck))) return setMessage('stale')
          const fresh = read()
          if (!fresh.ok || !historyJsonEqual(fresh.plan, data.plan)) return setMessage('conflict')
          const list = scheduled ? fresh.view.daily : fresh.view.items
          if (!list.some(item => historyJsonEqual(item, row))) return setMessage('stale')
          const skill = scheduled ? row.nextKnowledgeId : row.objective.knowledgeId
          const objective = skill === row.objective.knowledgeId ? row.objective
            : { ...row.objective, title: skill, knowledgeId: skill, materialId: null }
          const activity = test ? 'quiz' : row.activity
          if (activity === 'tutorial') {
            const stored = readTutorialStore()
            const lesson = stored.ok && stored.sessions.find(s => s.courseId === course.id)
            if (lesson && (!['active', 'paused'].includes(lesson.status)
              || lesson.goal !== objective.title || !historyJsonEqual(lesson.topicKnowledgeIds, [skill])
              || (lesson.materialRefs[0]?.materialId ?? null) !== objective.materialId)) {
              return setMessage('activeLesson')
            }
          }
          const quiz = ['quiz', 'review'].includes(activity)
          onLaunch(quiz ? 'quiz' : activity, objective, quiz ? row.target : null)
        })
      }
      const button = (id, click, disabled = false, primary = false, label = tr(id)) =>
        h('button', { type: 'button', 'data-plan': id, onClick: click, disabled: busy || disabled,
          className: primary ? 'dsht-primary' : '' }, label)
      const actions = (...children) => h('div', { className: 'dsht-actions' }, ...children)
      const label = (key, input) => h('label', null, tr(key), input)
      const option = (key, text) => h('option', { key, value: key }, text)
      const select = (name, value, options, onChange) =>
        h('select', { name, ...(onChange ? { value } : { defaultValue: value }), disabled: busy, onChange }, options)
      const input = (name, value = '') => h('input', { name, required: true, disabled: busy,
        list: name === 'title' ? undefined : 'plan-topics', maxLength: name === 'title' ? 160 : 80, defaultValue: value })
      const heading = h('header', { className: 'dsht-heading' },
        h('div', null, h('small', null, course.title), h('h1', null, t('teacher.curriculum'))),
        button('refresh', () => refresh()))
      const notice = message && h('p', { role: message === 'saved' ? 'status' : 'alert' },
        ['conflict', 'invalid', 'stale', 'saved', 'unknown', 'relation', 'activeLesson'].includes(message)
          ? tr(message) : t('memory.' + message))
      const root = (...children) => h('main', { className: 'dsht-controls dsht-curriculum', 'aria-busy': busy },
        heading, notice, ...children)
      if (!data) return root()
      const { plan, view, skills } = data
      const card = (key, ...children) => h('section', { className: 'plan-card' }, h('h2', null, tr(key)), ...children)
      const activityLabel = name => name === 'review' ? tr('review') : t('teacher.' + name)
      function submitObjective(event) {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const existing = editor.id
        const objective = {
          id: existing || 'goal-' + createAttemptId().toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 75),
          title: fields.get('title').trim(), knowledgeId: fields.get('topic').trim(),
          materialId: fields.get('material') || null, activity: fields.get('activity'),
          state: editor.state || 'pending',
        }
        save(existing ? 'edit' : 'add', { objective })
      }
      function editForm() {
        return h('form', { key: editor.id || 'add', onSubmit: submitObjective, className: 'plan-form' },
          h('h3', null, tr(editor.id ? 'edit' : 'add')),
          label('title', input('title', editor.title)),
          label('topic', input('topic', editor.knowledgeId)),
          label('activity', select('activity', editor.activity || 'tutorial',
            CURRICULUM_ACTIVITIES.map(name => option(name, activityLabel(name))))),
          label('material', select('material', editor.materialId || '',
            [option('', tr('none')),
              ...(editor.materialId && !materials.some(m => m.id === editor.materialId)
                ? [option(editor.materialId, editor.materialId + ' · ' + tr('materialIssue'))] : []),
              ...materials.map(m => option(m.id, m.label || m.id))])),
          actions(h('button', { type: 'submit', className: 'dsht-primary', disabled: busy }, tr('save')),
            button('cancel', () => setEditor(null))))
      }
      function currentRelation({ from, to, type }) {
        return nodes.has(from) && nodes.has(to)
          && (type !== 'prerequisite' || nodes.get(to).prerequisites.includes(from))
      }
      function submitRelation(event) {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const relation = { from: fields.get('from').trim(), to: fields.get('to').trim(), type: fields.get('kind') }
        if (!nodes.has(relation.from) || !nodes.has(relation.to)) return setMessage('unknown')
        if (!currentRelation(relation)) {
          return setMessage('relation')
        }
        save('relation', { relation })
      }
      function relations() {
        const explicit = graph.filter(row => row.prerequisites.length && plan.objectives.some(o => o.knowledgeId === row.id))
        return h('details', { className: 'plan-card' }, h('summary', null, tr('relations')),
          h('small', null, tr('rule')),
          explicit.map(node => h('p', { key: node.id }, tr('explicit'), ' · ', node.prerequisites.join(', '), ' → ', node.id)),
          plan.relations.map(relation => h('div', { className: 'plan-line', key: curriculumRelationKey(relation) },
            h('span', null, relation.from, ' · ', tr(relation.type), ' · ', relation.to,
              currentRelation(relation) ? null : h('small', { className: 'plan-issues' }, ' · ', tr('relation'))),
            button('delete', () => save('unlink', { relation })))),
          h('form', { onSubmit: submitRelation, key: plan.revision },
            label('from', input('from')), label('to', input('to')),
            label('kind', select('kind', 'related', ['related', 'composition', 'prerequisite'].map(id => option(id, tr(id))))),
            h('button', { type: 'submit', disabled: busy }, tr('link'))))
      }
      function task(row, index, scheduled) {
        const { objective, reason, issues, nextKnowledgeId, activity, minutes } = row
        const { id, title, knowledgeId, state, materialId } = objective
        const skill = scheduled ? nextKnowledgeId : knowledgeId
        const evidence = skills.get(skill)
        const prerequisite = reason === 'prerequisite' && skill !== knowledgeId
        const name = prerequisite ? skill : title
        const issueLabels = { topic: 'labTopic', conflict: 'graphConflict', material: 'materialIssue' }
        const start = button('start', () => launch(row, scheduled), !row.available || !!editor, scheduled,
          tr('start') + ' · ' + activityLabel(activity))
        return h('article', { className: 'plan-task', key: id, 'data-skill': skill },
          h('div', { className: 'plan-line' }, h('strong', null, name),
            h('span', { className: 'plan-time' }, minutes, ' min')),
          h('small', null, prerequisite ? title : knowledgeId,
            materialId && !prerequisite ? ' · ' + materialId : '',
            evidence ? ' · ' + tr('evidence', { n: evidence.successfulEvidenceCount, total: evidence.independentEvidenceCount }) : ''),
          h('p', null, tr(reason), !scheduled && nextKnowledgeId !== skill ? ' · ' + nextKnowledgeId : ''),
          h('small', null, tr('condition'), ' · ', tr(row.completion)),
          issues.length ? h('p', { className: 'plan-issues' },
            issues.map(issue => tr(issueLabels[issue] || issue)).join(' · ')) : null,
          scheduled ? start : actions(start, row.canTestOut && !['quiz','review'].includes(activity)
            ? button('test', () => launch(row, false, true), !!editor || row.issues.some(key => ['material', 'unknown'].includes(key))) : null,
          label('state', select('state', state, CURRICULUM_STATES.map(key => option(key, tr(key))),
            event => save('state', { id, state: event.target.value })))),
          !scheduled ? actions(button('edit', () => setEditor(objective), !!editor),
            button('up', () => save('move', { id, delta: -1 }), !index || !!editor),
            button('down', () => save('move', { id, delta: 1 }), index === view.items.length - 1 || !!editor),
            button('delete', () => save('remove', { id }), !!editor)) : null)
      }
      function setBudget(event) {
        event.preventDefault()
        const minutes = Number(new FormData(event.currentTarget).get('minutes'))
        if (minutes !== plan.minutes) save('minutes', { minutes })
      }
      return root(
        h('datalist', { id: 'plan-topics' }, graph.slice(0, 300).map(node => option(node.id, node.label || node.id))),
        h('div', { className: 'plan-layout' },
          h('div', { className: 'plan-stack' },
            card('today',
              h('form', { onSubmit: setBudget, key: plan.revision, className: 'plan-budget' },
                label('budget', h('input', { name: 'minutes', defaultValue: plan.minutes, min: 5, max: 480,
                  required: true, type: 'number', disabled: busy || !!editor })),
                h('button', { type: 'submit', disabled: busy || !!editor }, tr('set'))),
              h('div', { className: 'plan-total' }, tr('total', { used: view.totalMinutes, max: plan.minutes }),
                data.showProgress && h('progress', { value: view.totalMinutes, max: plan.minutes, 'aria-label': tr('today') })),
              view.daily.length ? view.daily.map((row, index) => task(row, index, true))
                : h('p', null, tr(plan.objectives.length ? 'rest' : 'empty'))),
            h('small', null, tr('help'))),
          h('div', { className: 'plan-stack' },
            card('objectives', actions(button('add', () => setEditor({}), !!editor, true),
              button('undo', () => save('undo'), !plan.undo || !!editor)),
              editor ? editForm() : null,
              view.items.map((row, index) => task(row, index, false))),
            relations(),
            plan.revision ? button('clear', () => { if (window.confirm(tr('confirm'))) save(null) }, !!editor) : null)))
    }
