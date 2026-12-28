// Only the user can move a session forward. Loading, previewing a
    // proposal and returning from Quiz are all read-only operations.
    function TutorialPage({ t, course, decks, objective, suggestedAction, graphEntry = false }) {
      const tr = (key, args) => t('tutorial.' + key, args)
      const [session, setSession] = useState(null)
      const [temporaryOnly, setTemporaryOnly] = useState(false)
      const [saved, setSaved] = useState(false)
      const [busy, setBusy] = useState(false)
      const [problem, setProblem] = useState(null)
      const [warning, setWarning] = useState(null)
      const [answer, setAnswer] = useState('')
      const [include, setInclude] = useState(false)
      const [profile, setProfile] = useState(() => readAutonomy(course.id).profile)
      const consentRevision = useRef(0)
      const [shareProfile, setShareProfile] = useState(false)
      const [proposal, setProposal] = useState('')
      const [edited, setEdited] = useState(null)
      const [preview, setPreview] = useState('')
      const [notice, setNotice] = useState(null)
      const [excerpt, setExcerpt] = useState(null)
      const [lab, setLab] = useState(false)
      const [afterLab, setAfterLab] = useState(false)
      const [quiz, setQuiz] = useState(null)
      const [materialId, setMaterial] = useState(objective?.materialId || '')
      const [context, setContext] = useState(null)
      const scope = useRef(decks)
      const pending = useRef(false)
      const alive = useRef(false)
      const skills = useMemo(() => [...new Set(decks.flatMap(d => d.questions.flatMap(q => q.knowledgeIds || [])))]
        .filter(id => tutorialIds([id], 1)).sort().slice(0, 200), [decks])

      function inspect(s) {
        return tutorialContext(scope.current, course, s.prerequisiteId || s.topicKnowledgeIds[0],
          readHistory(), readTeacherProgress(), Date.now())
      }
      function display(s, persisted, keepAnswer = false) {
        setAfterLab(false)
        setSession(s)
        setSaved(persisted)
        setContext(s ? inspect(s) : null)
        if (!keepAnswer) setAnswer('')
        setInclude(false)
        setShareProfile(false)
        setProposal('')
        setEdited(null)
        setPreview('')
        setNotice(null)
      }
      async function run(work) {
        if (pending.current) return
        pending.current = true
        setExcerpt(null)
        setBusy(true)
        setProblem(null)
        setNotice(null)
        try {
          await work()
        } catch {
          setPreview('')
          setProblem('unavailable')
        } finally {
          pending.current = false
          if (alive.current) setBusy(false)
        }
      }
      async function authorized(s, persisted = saved, reveal = false) {
        const ref = s.materialRefs[0]
        let lines = null
        // Only the explicit reader retains the excerpt, never the session or the request.
        async function read(action, body) {
          const result = await teacherRequest(action, body)
          if (typeof result.text === 'string' && utf8ByteLength(result.text) <= 64 * 1024) {
            lines = result.text.split(/\r?\n/)
          }
          return result
        }
        if (ref && (!await tutorialCitation(course, ref, reveal ? read : teacherRequest)
          || (reveal && lines?.length !== ref.endLine - ref.startLine + 1))) {
          setPreview('')
          setProblem('source')
          return false
        }
        if (persisted && !tutorialStillCurrent(s)) {
          setPreview('')
          setProblem('conflict')
          return false
        }
        if (reveal && alive.current) setExcerpt(lines)
        return alive.current
      }
      function load() {
        return run(async () => {
          const store = readTutorialStore()
          const found = store.ok && store.sessions.find(s => s.courseId === course.id)
          // Keep a graph-selected topic independent of any saved course session.
          const temporary = graphEntry && Boolean(found)
          setTemporaryOnly(temporary)
          display(temporary ? null : found || null, !temporary && Boolean(found))
          setWarning(store.ok ? null : store.error)
          if (found && !temporary) await authorized(found, true)
        })
      }
      useEffect(() => {
        alive.current = true
        load()
        function revoke(event) {
          if (event.key !== AUTONOMY_STORAGE_KEY && event.key !== null) return
          consentRevision.current++
          setShareProfile(false)
          setProfile(readAutonomy(course.id).profile)
          setPreview('')
          setNotice(null)
        }
        window.addEventListener?.('storage', revoke)
        return () => {
          alive.current = false
          window.removeEventListener?.('storage', revoke)
        }
      }, [course.id])

      async function accept(result, persist, keepAnswer) {
        if (!result.ok) return setProblem(result.error === 'stale' ? 'stale' : 'invalid')
        if (persist) {
          const commit = await commitTutorialSession(session, result)
          if (!commit.ok) return setProblem(commit.error)
          setWarning(commit.degraded ? 'degraded' : null)
        }
        display(result.session, persist, keepAnswer)
      }
      function start(event) {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const topic = fields.get('topic').trim()
        run(async () => {
          const materialRefs = []
          if (materialId) {
            const ref = await tutorialCitation(course, { materialId,
              startLine: Number(fields.get('startLine')), endLine: Number(fields.get('endLine')) })
            if (!ref) return setProblem('source')
            materialRefs.push(ref)
          }
          if (!alive.current) return
          const now = Date.now()
          const sessionId = 'tut-' + createAttemptId(now).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 76)
          await accept(startTutorial({ sessionId, courseId: course.id, goal: fields.get('goal').trim(),
            topicKnowledgeIds: topic ? [topic] : [], materialRefs }, now), !temporaryOnly && fields.has('save'))
        })
      }
      function step(type, fields = {}) {
        return run(async () => {
          if (type === 'respond' && !answer.trim()) return setProblem('invalid')
          if (!['pause', 'finish', 'cancel'].includes(type) && !await authorized(session)) return
          await accept(advanceTutorial(session, { type, revision: session.revision, ...fields }, Date.now()),
            saved, type === 'respond')
        })
      }
      function remove() {
        if (!window.confirm(tr(saved ? 'erase' : 'leave'))) return
        run(async () => {
          if (saved) {
            const result = await deleteTutorialSession(session)
            if (!result.ok) return setProblem(result.error)
          }
          display(null, false)
          setMaterial('')
        })
      }
      function download() {
        const store = readTutorialStore()
        const current = store.ok && store.sessions.find(s => s.sessionId === session.sessionId)
        if (!current || current.revision !== session.revision) return setProblem('conflict')
        const events = store.events.filter(e => tutorialKnownEvent(e) && e.payload.sessionId === session.sessionId)
        const data = JSON.stringify({ schemaVersion: 1, sessions: [current], events })
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
        a.download = 'tutorial-' + course.id + '.json'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      }
      function prepare(copy) {
        const revision = consentRevision.current
        run(async () => {
          const latest = quizCourseSnapshot(await teacherRequest('overview'), course)
          if (!latest) {
            setPreview('')
            return setProblem('stale')
          }
          if (!await authorized(session)) return
          scope.current = latest.decks
          const fresh = inspect(session)
          setContext(fresh)
          if (consentRevision.current !== revision) return
          const current = shareProfile ? readAutonomy(course.id).profile : null
          if (shareProfile && (!current?.enabled || !historyJsonEqual(current, profile))) {
            setShareProfile(false)
            setProfile(current)
            setPreview('')
            setNotice(null)
            return setProblem('preferencesChanged')
          }
          const text = tutorialRequest(session, fresh, include ? answer : '', tr('language') === 'en', current)
          if (!text) {
            setPreview('')
            return setProblem('invalid')
          }
          setPreview(text)
          if (copy && text === preview) {
            try {
              await navigator.clipboard.writeText(text)
              setNotice('copied')
            } catch {
              setNotice('manual')
            }
          }
        })
      }
      function openLab() {
        run(async () => {
          if (!await authorized(session)) return
          setPreview('')
          setLab(true)
        })
      }
      function backToLesson() {
        run(async () => {
          setLab(false)
          setAfterLab(false)
          // A deck may have moved to another course while the lab was open.
          // Withhold verification on failure, but leave the lesson accessible.
          scope.current = []
          setContext(inspect(session))
          if (!await authorized(session)) return
          const latest = quizCourseSnapshot(await teacherRequest('overview'), course)
          if (!alive.current) return
          if (!latest) return setProblem('stale')
          scope.current = latest.decks
          setContext(inspect(session))
          setAfterLab(true)
        })
      }
      function openQuiz() {
        run(async () => {
          if (!await authorized(session)) return
          const fresh = inspect(session)
          setContext(fresh)
          const item = scope.current.find(d => d.id === fresh.target?.deckId)?.questions.find(q => q.id === fresh.target.questionId)
          if (item) setQuiz({ ...fresh.target, version: questionVersion(item) })
        })
      }
      function button(id, onClick = () => step(id), primary = false, disabled = false, label = tr(id)) {
        return h('button', { type: 'button', key: id, 'data-action': id, onClick, disabled: busy || disabled,
          className: primary ? 'dsht-primary' : '' }, label,
        primary ? h(ChevronIcon) : null)
      }
      const actions = (...children) => h('div', { className: 'dsht-actions' }, ...children)
      const card = (...children) => h('section', { className: 'tut-card' }, ...children)
      const label = (name, input) => h('label', { key: name }, name, input)
      const check = (name, title, props) => h('label', null, h('input', { type: 'checkbox', name, ...props, disabled: busy || props.disabled }), tr(title))
      function form() {
        const materials = course.materials || []
        return h('form', { onSubmit: start, className: 'tut-card' },
          h('h1', null, tr('goal')),
          suggestedAction ? h('small', null, t('policy.recommended'), ' · ', t('policy.action.' + suggestedAction)) : null,
          h('input', { name: 'goal', defaultValue: objective?.title, disabled: busy, 'aria-label': tr('goal'), required: true, maxLength: 240,
            placeholder: tr('placeholder') }),
          label(tr('topic'), h('input', { name: 'topic', defaultValue: objective?.knowledgeId, disabled: busy, list: 'tut-skills', maxLength: 80 })),
          h('datalist', { id: 'tut-skills' }, skills.map(id => h('option', { key: id, value: id }))),
          materials.length ? label(t('source.material'), h('select', { name: 'materialId', disabled: busy, value: materialId,
            onChange: e => setMaterial(e.target.value) }, h('option', { value: '' }, tr('none')),
          materials.map(m => h('option', { key: m.id, value: m.id }, m.label || m.id)))) : null,
          materialId ? actions(...['start', 'end'].map(key => label(t('source.' + key),
            h('input', { name: key + 'Line', disabled: busy, type: 'number', min: 1, defaultValue: 1, required: true })))) : null,
          temporaryOnly ? h('small', { role: 'status' }, t('graph.temporaryLesson')) : null,
          check('save', 'save', { disabled: temporaryOnly || Boolean(warning && warning !== 'degraded') }),
          h('small', null, tr('privacy')),
          actions(h('button', { type: 'submit', disabled: busy, 'data-action': 'start',
            className: 'dsht-primary' }, tr('start'))))
      }
      function feedback() {
        const parsed = parseTutorialProposal(proposal, session)
        const draft = edited || parsed
        const change = (key, value) => setEdited({ ...draft, [key]: value })
        const decision = edited ? 'correct' : 'confirm'
        return h('div', { className: 'tut-stack' },
          label(tr('proposal'), h('textarea', { name: 'proposal', disabled: busy, maxLength: 8192, value: proposal,
            onChange: e => { setProposal(e.target.value); setEdited(null) } })),
          proposal && !parsed ? h('p', { role: 'alert' }, tr('invalidProposal')) : null,
          draft ? h('div', { className: 'tut-stack' },
            ...['claim', 'observed', 'missing', 'misconception', 'explanation'].map(key =>
              label(tr(key), h('input', { name: key, disabled: busy, maxLength: 240, value: draft[key],
                onChange: e => change(key, e.target.value) }))),
            check('inconclusive', 'inconclusive', { checked: draft.inconclusive,
              onChange: e => change('inconclusive', e.target.checked) }),
            h('small', null, draft.knowledgeIds.join(' · '), ' ', tr('record'))) : null,
          actions(draft ? button(decision, () => step('review', { decision, rubric: draft }),
            true, !validateTutorialRubric(draft, session)) : null,
          button('reject', () => step('review', { decision: 'reject' }))))
      }

      function request() {
        return h('div', { className: 'tut-stack tut-share' },
          h('strong', null, h(TeacherIcon, { name: 'tutorial' }), tr('share')),
          h('small', null, tr('bridge')),
          session.currentStep === 'respond' && answer ? check('include', 'include', {
            checked: include, onChange: e => { setInclude(e.target.checked); setPreview(''); setNotice(null) },
          }) : null,
          profile?.enabled ? check('preferences', 'preferences', {
            checked: shareProfile, onChange: e => { setShareProfile(e.target.checked); setPreview(''); setNotice(null) },
          }) : null,
          preview ? h('textarea', { readOnly: true, 'aria-label': tr('send'), value: preview, rows: 6,
            onFocus: e => e.target.select() }) : null,
          actions(preview ? button('copy', () => prepare(true)) : button('send', () => prepare(false)),
            notice ? h('span', { role: 'status' }, tr(notice)) : null))
      }
      function source(ref) {
        return h('div', { className: 'tut-stack' },
          actions(button('readSource', () => run(() => authorized(session, saved, true))),
            excerpt ? button('closeSource', () => setExcerpt(null)) : null),
          excerpt ? h('section', { className: 'tut-stack tut-source' },
            h('strong', null, tr('fromSource')),
            h('pre', { tabIndex: 0, dir: 'ltr' }, excerpt.map((line, i) =>
              h('span', { key: i, className: 'tut-line' },
                h('small', null, ref.startLine + i), h('bdi', null, line)))),
            h('p', null, tr('sourceQuestion'))) : null,
          h('small', null, tr('generalPrompt')))
      }
      function lesson() {
        const legal = tutorialActions(session)
        const suggested = suggestedAction === 'assess' ? 'verify' : suggestedAction
        const next = legal.includes(suggested) && suggested !== session.currentStep && session.revision === 1
          ? suggested : tutorialNext(session)
        const active = session.status === 'active'
        const current = session.currentStep
        const ref = session.materialRefs[0]
        const ids = context.prerequisites.filter(id => id !== session.prerequisiteId)
        const alternatives = ['ask', 'explain', 'example', 'counterexample', 'hint', 'selfExplain', 'verify', 'skip', 'summarize']
          .filter(id => legal.includes(id) && (id !== current || id === 'hint'))
        const primary = new Set([next, 'explain', 'hint', 'verify'])
        if (current === 'review') primary.add('counterexample')
        if (current === 'verify') primary.add('summarize')
        const choice = id => button(id, undefined, next === id)
        const extra = alternatives.filter(id => !primary.has(id))
        const summary = h('div', { className: 'tut-stack' },
          h('h2', null, tr('summary')),
          h('small', null, tr('steps', { n: session.revision }), ' · ', tr(saved ? 'saved' : 'temporary')),
          h('p', null, tr('evidence', { count: context.evidence.attempts, due: context.evidence.due })),
          session.review ? h('p', null, tr('reviewed'), ' · ', tr(session.review.decision)) : null,
          session.exposed ? h('small', null, tr('exposed')) : null,
          h('small', null, tr('limit')),
          h('details', null, h('summary', null, tr('recent')),
            h('p', null, session.checkpoints.map(key => tr(key)).join(' → '))))
        return h('div', { className: 'tut-layout', 'data-revision': session.revision, 'data-session-id': session.sessionId },
          h('div', { className: 'tut-stack' },
            card(h('div', { className: 'tut-hero' },
              h('div', { className: 'tut-meta' },
                h('span', { className: 'tut-status' }, tr(session.status)),
                h('small', null, session.prerequisiteId || session.topicKnowledgeIds[0])),
              h('h1', null, session.goal),
              ref ? h('small', null, h(TeacherIcon, { name: 'notes' }), ref.materialId + ' · L' + ref.startLine +
                '–' + ref.endLine + ' · ' + ref.sha256.slice(0, 12)) : null,
              h('svg', { className: 'tut-orbits', viewBox: '0 0 164 100', fill: 'none', 'aria-hidden': true },
                [0, 60, 120].map(deg => h('g', { key: deg, transform: 'rotate(' + deg + ' 82 50)' },
                  h('ellipse', { cx: 82, cy: 50, rx: 49, ry: 20, stroke: 'currentColor', strokeWidth: 1.4, opacity: .55 }),
                  h('circle', { cx: 131, cy: 50, r: 3.8, fill: 'currentColor' }))),
                h('circle', { cx: 82, cy: 50, r: 8, fill: 'currentColor' }))),
            active ? h('div', { className: 'tut-stack' },
              h('h2', { className: 'tut-step' }, h(TeacherIcon, { name: 'tutorial' }), tr(current), current === 'hint' ? ' ' + session.hintLevel + '/3' : ''),
              ref ? source(ref) : null,
              h('p', { className: 'tut-prompt' }, tutorialLesson(session, tr('language') === 'en')),
              !session.prerequisiteId && labForTopic(session.topicKnowledgeIds[0])
                ? actions(button('lab', openLab), afterLab ? h('small', { role: 'status' }, tr('afterLab')) : null) : null,
              current === 'verify' ? (context.target
                ? actions(button('quiz', openQuiz, true), h('small', null, tr('independent')))
                : h('small', null, tr('noQuiz'))) : null,
              legal.includes('respond') ? label(tr('answer'), h('textarea', { name: 'answer', disabled: busy, value: answer, rows: 4, placeholder: tr('placeholderAnswer'),
                maxLength: 2000, onChange: event => setAnswer(event.target.value) })) : null,
              current === 'respond' && answer ? h('details', null,
                h('summary', null, tr('yourResponse')), h('p', { className: 'tut-response' }, answer)) : null,
              current === 'respond' ? request() : null,
              current === 'respond' ? feedback() : null,
              actions(legal.includes('respond') ? button('respond', undefined, true, !answer.trim()) : null,
                ...alternatives.filter(id => primary.has(id)).map(choice),
                extra.length ? h('details', { className: 'tut-extra', key: session.revision },
                  h('summary', null, tr('more')), actions(...extra.map(choice))) : null),
              context.issue ? h('small', null, tr(context.issue === 'missing' ? 'missingGraph' : context.issue)) : null,
              legal.includes('prerequisite') && ids.length ? actions(...ids.map(id =>
                button('prerequisite-' + id, () => step('prerequisite', { knowledgeId: id }),
                  false, false, tr('prerequisite') + ' · ' + id))) : null,
              current !== 'respond' ? request() : null) : null,
            legal.length ? h('div', { className: 'tut-bottom' },
              next ? h('small', null, tr('next') + ' · ' + tr(next)) : null,
              actions(...['pause', 'resume', 'finish', 'cancel'].filter(id => legal.includes(id)).map(choice))) : null)),
          h('aside', { className: 'tut-stack' },
            card(h('h2', null, tr('plan')), h('ol', null, session.plannedObjectives.map(id =>
              h('li', { key: id, className: id === current ? 'tut-tag' : '',
                'aria-current': id === current ? 'step' : undefined }, tr(id))))),
            card(summary, actions(saved ? button('export', download) : null,
              button(saved ? 'delete' : 'restart', remove)))))
      }
      if (lab) return h('div', null,
        h('div', { className: 'dsht-controls tut-lab-return' }, button('backToLesson', backToLesson)),
        h(LabPage, { t, course, objective: {
          id: session.sessionId, title: session.goal, knowledgeId: session.topicKnowledgeIds[0],
        } }))
      if (quiz) return h(QuizPage, { course, initialTarget: quiz, verificationTopic: session.topicKnowledgeIds[0], t, onBack: () => {
        setQuiz(null)
        setContext(inspect(session))
        setPreview('')
        setNotice(null)
      } })
      return h('main', { className: 'dsht-controls dsht-tutorial tut-stack', 'aria-busy': busy },
        h('header', { className: 'tut-path' },
          h('span', null, h(TeacherIcon, { name: 'teacher' }), course.title, h(ChevronIcon), t('teacher.tutorial')),
          h('small', null, tr('local'))),
        warning ? h('p', { role: 'status' }, tr(warning)) : null,
        problem ? actions(h('p', { role: 'alert' }, tr(problem)),
          ['conflict', 'stale'].includes(problem) ? button('reload', load) : null) : null,
        session ? lesson() : h('div', { className: 'tut-layout' }, form(),
          card(h('h2', null, tr('plan')), h('ol', null, TUTORIAL_PLAN.map(id => h('li', { key: id }, tr(id)))),
            h('small', null, tr('limit')))))
    }
