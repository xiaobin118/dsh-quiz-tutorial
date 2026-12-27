    function GraphEdit({ t, index, course, decks, point, stored, onRefresh }) {
      const [to, setTo] = useState('')
      const [query, setQuery] = useState('')
      const [kind, setKind] = useState('related')
      const [undo, setUndo] = useState(null)
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState(null)
      const active = useRef(null)
      const pending = useRef(null)
      const plan = stored.ok && stored.plan.courseId === course.id ? stored.plan : null
      const valid = id => index.byId.has(id) && !index.byId.get(id).issues.includes('missing')
      const term = query.trim().toLowerCase()
      const matches = node => node.id !== point && !node.issues.includes('missing')
        && (!term || node.id.includes(term) || node.label.toLowerCase().includes(term))
      const selected = valid(to) && matches(index.byId.get(to))
      const editable = row => ['related', 'composition'].includes(row.type)
        && (row.from === point || row.to === point) && valid(row.from) && valid(row.to)
      const manual = plan ? plan.relations.filter(editable) : []
      const candidate = { type: kind, from: point, to }
      const duplicate = manual.some(row => curriculumRelationKey(row) === curriculumRelationKey(candidate))
      const canAdd = selected && editable(candidate) && !duplicate
      const canUndo = !!plan?.undo && !!undo && historyJsonEqual(plan, undo.plan) && editable(undo.relation)

      // Invalidate pending work synchronously when the committed view changes,
      // including while the browser is waiting for another tab's write lock.
      const useCommitEffect = React.useLayoutEffect || useEffect
      useCommitEffect(() => {
        setTo('')
        setQuery('')
        setKind('related')
        setMessage(null)
        setUndo(null)
        return () => {
          active.current = null
          pending.current = null
        }
      }, [course.id, point])
      useCommitEffect(() => {
        const previousPlan = active.current?.plan
        active.current = { course, decks, point, plan, to, kind, editable, query, canAdd }
        if (pending.current && !pending.current()) {
          if (!historyJsonEqual(previousPlan, plan)) setMessage('curriculum.conflict')
          pending.current = null
        }
        if (!pending.current && busy) setBusy(false)
        if (to && !selected) setTo('')
      })

      async function save(type, relation) {
        if (!plan || pending.current || (type === 'relation' && !canAdd) || (type === 'undo' && !canUndo)) return
        const current = () => {
          const view = active.current
          return view && view.point === point && view.to === to && view.kind === kind
            && (type !== 'relation' || (view.query === query && view.canAdd))
            && view.editable(relation) && historyJsonEqual(view.plan, plan)
            && historyJsonEqual(view.course, course) && historyJsonEqual(view.decks, decks)
        }
        if (!current()) return
        pending.current = current
        setBusy(true)
        setMessage(null)
        const live = () => pending.current === current
        try {
          const latest = await teacherRequest('overview')
          if (!live()) return
          if (!teachingScopeCurrent(latest, course, decks)) return setMessage('curriculum.stale')
          const action = { type, revision: plan.revision }
          if (type !== 'undo') action.relation = relation
          const locks = globalThis.navigator?.locks
          const options = locks?.request ? { locks: {
            request: (key, write) => locks.request(key, () => live() ? write() : curriculumStoreError('conflict')),
          } } : {}
          const result = await commitCurriculum(plan, action, Date.now(), options)
          if (!live()) return
          if (!result.ok) {
            const prefix = result.error === 'capacity' ? 'graph.'
              : ['invalid', 'conflict'].includes(result.error) ? 'curriculum.' : 'memory.'
            return setMessage(prefix + result.error)
          }
          setUndo(type === 'undo' ? null : { plan: result.plan, relation })
          setTo('')
          setMessage(result.degraded ? 'memory.degraded' : 'curriculum.saved')
          onRefresh()
        } catch {
          if (live()) setMessage('memory.unavailable')
        } finally {
          if (live()) {
            pending.current = null
            setBusy(false)
          }
        }
      }

      if (!plan || !valid(point)) return null
      const name = id => {
        const label = index.byId.get(id)?.label
        return label && label !== id ? label + ' (' + id + ')' : id
      }
      // Exact IDs remain reachable even when many earlier labels match.
      const targets = []
      const exact = index.byId.get(term)
      if (exact && matches(exact)) targets.push(exact)
      for (const node of index.nodes) {
        if (node !== exact && matches(node)) targets.push(node)
        if (targets.length > 75) break
      }
      const limited = targets.length > 75
      if (limited) targets.pop()
      if (selected && !targets.includes(index.byId.get(to))) targets.push(index.byId.get(to))
      function search(value) {
        pending.current = null
        setBusy(false)
        setMessage(null)
        setQuery(value)
        setTo('')
      }
      const option = (value, text) => h('option', { key: value, value }, text)
      const button = (key, action, disabled = false, label) => h('button', {
        type: 'button', onClick: action, disabled: busy || disabled, 'aria-label': label,
      }, t('curriculum.' + key))
      const saved = message === 'curriculum.saved' || message === 'memory.degraded'
      return h('details', { className: 'kg-edit', 'aria-busy': busy },
        h('summary', null, t('graph.edit')),
        h('p', null, t('graph.editRule')),
        targets.length || query ? h('div', { className: 'kg-row' },
          h('strong', null, name(point)),
          h('select', { name: 'kind', 'aria-label': t('curriculum.kind'), value: kind, disabled: busy,
            onChange: event => setKind(event.target.value) },
          option('related', t('graph.related')), option('composition', t('graph.composition'))),
          h('input', { type: 'search', name: 'targetSearch', value: query, 'aria-label': t('graph.targetSearch'),
            placeholder: t('graph.targetSearch'), onChange: event => search(event.target.value) }),
          h('select', { name: 'to', 'aria-label': t('graph.choose'), value: selected ? to : '', disabled: busy || !targets.length,
            onChange: event => setTo(event.target.value) },
          option('', t('graph.choose')), targets.map(node => option(node.id, name(node.id)))),
          button('link', () => save('relation', candidate), !canAdd))
          : h('p', null, t('graph.noTarget')),
        limited && h('small', { role: 'status' }, t('graph.targetLimit')),
        query && !targets.length && h('small', { role: 'status' }, t('graph.targetEmpty')),
        duplicate && h('small', { role: 'status' }, t('graph.duplicate')),
        manual.map(row => {
          const text = [name(row.from), t('graph.' + row.type), name(row.to)].join(' · ')
          return h('div', { key: curriculumRelationKey(row), className: 'kg-row' },
            h('span', null, text),
            button('delete', () => save('unlink', row), false, t('curriculum.delete') + ' ' + text))
        }),
        canUndo && button('undo', () => save('undo', undo.relation)),
        message && h('p', { role: saved ? 'status' : 'alert' },
          message === 'memory.degraded' ? t('curriculum.saved') + ' · ' : '', t(message)))
    }
