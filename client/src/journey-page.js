// The course home and the detailed teaching panel share routing and the
// same defaults. No extra activity history or inferred learner state.
function teachingDefaults(plan, preference) {
      return {
        mode: !preference ? 'balanced' : preference.style === 'direct' ? 'weakness' : 'diagnosis',
        minutes: Math.min(plan?.minutes ?? 0, preference?.minutes ?? 480),
      }
    }

    function teachingScopeCurrent(latest, course, decks) {
      const current = latest.courses.find(item => item.id === course.id)
      const catalogue = quizCourseSnapshot(latest, course)
      const byId = new Map(catalogue?.decks.map(deck => [deck.id, deck]))
      return !!catalogue && byId.size === decks.length && historyJsonEqual(current, course)
        && decks.every(deck => historyJsonEqual(byId.get(deck.id), deck))
    }

    function launchTeachingChoice(choice, onLaunch, onPlan) {
      const { action, target, reason, knowledgeId } = choice
      const objective = knowledgeId === choice.objective.knowledgeId ? choice.objective
        : { ...choice.objective, knowledgeId, title: knowledgeId, materialId: null }
      if (action === 'clarify') return onPlan()
      if (action === 'quiz' || action === 'review') return onLaunch('quiz', objective, target)
      if (action === 'experiment') return onLaunch('lab', objective)
      if (reason === 'material') return onLaunch('notes', objective)
      onLaunch('tutorial', objective, null, action)
    }

    function courseJourneySnapshot(course, decks, focus) {
      const stored = readCurriculum(course.id)
      const plan = stored.plan
      const objective = plan?.objectives.find(row => row.id === focus)
      if (!objective) return { stored }
      const { profile } = readAutonomy(course.id)
      const preference = profile?.enabled ? profile : null
      const defaults = teachingDefaults(plan, preference)
      const history = readHistory()
      const tutorial = readTutorialStore()
      const progress = readTeacherProgress()
      const { decision, memory, items, check } = projectTeaching({
        course, decks, plan, history, tutorial, progress, now: Date.now(), goalId: focus, ...defaults,
      })
      const skill = memory?.rows.find(row => row.knowledgeId === objective.knowledgeId)
      const item = items.find(row => row.objective.id === focus)
      const target = item?.target && !item.issues.includes('history') ? item.target : null
      const reliable = teacherEvidenceCurrent(history, progress, decks)
      return { stored, objective, preference, decision, target, check, skill: reliable ? skill : null, reliable }
    }

    function CourseJourney({ t, course, decks, focus, setFocus, onLaunch, onOpen }) {
      const tr = (key, params) => t('journey.' + key, params)
      const [revision, invalidate] = useState(0)
      const [problem, setProblem] = useState('')
      const [busy, setBusy] = useState(false)
      const pending = useRef(false)
      const alive = useRef(false)
      const snapshot = useMemo(() => courseJourneySnapshot(course, decks, focus), [course, decks, focus, revision])
      const { stored, objective, skill, decision, target, reliable, check, preference } = snapshot
      useEffect(() => {
        if (focus && !objective) setFocus('')
      }, [focus, objective])
      const choice = decision?.candidates[0]
      const selected = decision?.selected
      const goals = stored.plan?.objectives || []
      useEffect(() => {
        alive.current = true
        function refresh(event) {
          if (event.key == null || [HISTORY_KEY, AUTONOMY_STORAGE_KEY, CURRICULUM_STORAGE_KEY,
            TUTORIAL_STORAGE_KEY, STORAGE_KEY].includes(event.key)) invalidate(n => n + 1)
        }
        window.addEventListener?.('storage', refresh)
        window.addEventListener?.('focus', refresh)
        return () => {
          alive.current = false
          window.removeEventListener?.('storage', refresh)
          window.removeEventListener?.('focus', refresh)
        }
      }, [course.id])

      async function begin(verify) {
        if (pending.current) return
        setBusy(true)
        pending.current = true
        setProblem('')
        try {
          const latest = await teacherRequest('overview')
          if (!alive.current) return
          if (!teachingScopeCurrent(latest, course, decks)) return setProblem('catalogue')
          const fresh = courseJourneySnapshot(course, decks, focus)
          if (!historyJsonEqual(fresh, snapshot)) {
            invalidate(n => n + 1)
            return setProblem('stale')
          }
          if (verify && target) return onLaunch('quiz', objective, target)
          if (selected) launchTeachingChoice(selected, onLaunch, () => onOpen('curriculum'))
        } catch {
          if (alive.current) setProblem('offline')
        } finally {
          pending.current = false
          if (alive.current) setBusy(false)
        }
      }

      const button = (id, click, primary = false) =>
        h('button', { type: 'button', 'data-journey': id, disabled: busy, onClick: click,
          className: primary ? 'dsht-primary' : '' }, tr(id))
      const active = objective && !['skipped', 'paused', 'done'].includes(objective.state)
      const canVerify = active && reliable && target && choice && !['quiz', 'review'].includes(choice.action)
        && choice.knowledgeId === objective.knowledgeId && choice.reason !== 'prerequisite' && !choice.exclusions.some(key => ['unknown', 'material', 'relation',
          'cycle', 'conflict', 'missing'].includes(key))
      // A scratch answer is never submitted, saved or scored. Remount on
      // goal changes so another activity cannot inherit a draft or reveal.
      const exercise = check && reliable && choice?.knowledgeId === objective.knowledgeId
        && !['paused', 'skipped'].includes(objective.state) && (active || skill?.independentEvidenceCount > 0)
        && !choice.exclusions.some(key => ['unknown', 'relation', 'conflict', 'cycle', 'missing'].includes(key))
        ? h('details', { className: 'journey-check', key: JSON.stringify([course.id, objective.id,
          objective.knowledgeId, objective.title, check.step]), 'data-check': check.step },
          h('summary', null, tr('check.' + check.step)),
          h('label', null, tr('task.' + check.step, { goal: objective.title }),
            h('textarea', { rows: 3, maxLength: 1500, autoComplete: 'off', spellCheck: false,
              placeholder: tr('scratch') })),
          h('p', null, tr('temporary')),
          h('details', null, h('summary', null, tr('compare')),
            h('p', null, tr('criteria.' + check.step))))
        : null
      const overview = h('div', { className: 'journey-select' },
        h('div', null, h('div', { className: 'dsht-kicker' }, tr('focus')),
          goals.length ? h('select', { 'aria-label': tr('focus'), name: 'focus', value: objective?.id || '', disabled: busy,
            onChange: e => { setProblem(''); setFocus(e.target.value) } },
          h('option', { value: '' }, tr('choose')),
          goals.map(row => h('option', { key: row.id, value: row.id }, row.title + ' · ' + row.knowledgeId)))
            : h('p', null, stored.ok ? tr('empty') : tr('unavailable'))),
        button('plan', () => onOpen('curriculum')))
      return h('section', { className: 'dsht-journey', 'aria-busy': busy },
        overview,
        problem ? h('p', { role: 'alert' }, tr(problem)) : null,
        choice ? h('div', { className: 'journey-grid' },
          h('section', { className: 'journey-action' },
            h('div', { className: 'dsht-kicker' }, t('policy.recommended')),
            h('h2', null, selected ? t('policy.action.' + selected.action) : t('policy.noChoice')),
            h('div', { className: 'journey-meta' }, choice.knowledgeId, ' · ', choice.minutes, ' min'),
            h('p', null, t('policy.reason.' + choice.reason)),
            choice.available ? null : h('p', null, choice.exclusions.map(id => t('policy.exclude.' + id)).join(' · ')),
            h('div', { className: 'dsht-actions' },
              selected ? button('begin', () => begin(false), true) : null,
              canVerify ? button('verify', () => begin(true)) : null,
              button('policy', () => onOpen('policy'))), exercise),
          h('aside', { className: 'journey-evidence' },
            h('div', { className: 'dsht-kicker' }, tr('evidence'), ' · ', objective.knowledgeId),
            h('strong', null, reliable ? t('memory.' + (skill?.status || 'none')) : tr('incomplete')),
            reliable && skill && preference?.showProgress !== false ? h('p', null, t('curriculum.evidence', {
              n: skill.successfulEvidenceCount, total: skill.independentEvidenceCount })) : null,
            check && preference?.showProgress !== false ? h('div', { className: 'journey-counts' },
              h('span', null, tr('transferCount', { n: check.transfer })),
              h('span', null, tr('delayedCount', { n: check.delayed }))) : null,
            skill?.nextReviewAt != null ? h('p', null, t('memory.dueAt'), ' · ',
              new Date(skill.nextReviewAt).toLocaleDateString()) : null,
            button('record', () => onOpen('memory'))))
          : null)
    }
