function QuizDiagram({ rows, t }) {
      const index = useMemo(() => buildRelationIndex(rows), [rows])
      return h(RelationExplorer, { index, t })
    }

    function GraphPage({ course, decks, t, initialGoal }) {
      const [revision, refresh] = useState(0)
      const scope = useMemo(() => memoryCourseDecks(course, decks), [course, decks])
      const rows = useMemo(() => buildKnowledgeGraph(scope).rows, [scope])
      const stored = useMemo(() => readCurriculum(course.id), [course.id, revision])
      const index = useMemo(() => buildRelationIndex(rows, stored.plan?.relations, scope), [rows, scope, stored])
      const goal = stored.plan?.objectives.find(item => item.id === initialGoal)?.knowledgeId
      useEffect(() => {
        const changed = event => {
          if (event.key === null || event.key === CURRICULUM_STORAGE_KEY) refresh(n => n + 1)
        }
        window.addEventListener?.('storage', changed)
        return () => window.removeEventListener?.('storage', changed)
      }, [course.id])
      return h('div', { className: 'kg-page' },
        h('header', null, h('div', { className: 'dsht-kicker' }, course.title),
          h('h1', null, t('teacher.graph'))),
        !stored.ok ? h('p', { role: 'status' }, t('graph.unavailable')) : null,
        index.staleCount ? h('p', { role: 'status' }, t('graph.stale', { n: index.staleCount })) : null,
        index.nodes.length ? h(RelationExplorer, { index, t, goal, key: course.id })
          : h('p', null, t('graph.empty')))
    }

    function relationTitle(node) {
      return node.label ? node.label + ' · ' + node.id : node.id
    }

    function RelationExplorer({ index, t, goal }) {
      const tr = (key, args) => t('graph.' + key, args)
      const [query, search] = useState('')
      const [selected, select] = useState(goal || index.defaultId)
      const [trail, remember] = useState([])
      const [kind, filter] = useState('all')
      const [page, setPage] = useState(0)
      const term = query.trim().toLowerCase()
      const matches = useMemo(() => term
        ? index.nodes.filter(node => relationTitle(node).toLowerCase().includes(term))
        : index.nodes, [index, term])
      const current = matches.find(node => node.id === selected) || matches[0]
      const point = current?.id
      const links = index.links.get(point) ?? []
      const filtered = kind === 'all' ? links : links.filter(edge => edge.type === kind)
      const pages = Math.ceil(filtered.length / 8)
      const offset = Math.max(0, Math.min(page, pages - 1))
      const visible = filtered.slice(offset * 8, offset * 8 + 8)
      const previous = trail.find(id => index.byId.has(id) && id !== point)

      function choose(id, back = false) {
        if (!index.byId.has(id)) return
        if (back) remember(trail.slice(trail.indexOf(id) + 1))
        else if (point && point !== id) remember([point, ...trail].slice(0, 32))
        search('')
        select(id)
        setPage(0)
      }
      function updateQuery(value) {
        search(value)
        setPage(0)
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
          h('select', { name: 'point', value: point ?? '', 'aria-label': tr('point'), disabled: !current,
            onChange: e => choose(e.target.value) },
          matches.map(node => h('option', { key: node.id, value: node.id }, relationTitle(node)))),
          h('select', { 'aria-label': tr('filter'), name: 'relation', value: kind,
            onChange: e => { filter(e.target.value); setPage(0) } },
          ['all', 'prerequisite', 'composition', 'related'].map(key => h('option', { value: key, key }, tr(key)))),
          h('button', { type: 'button', disabled: !previous, onClick: () => choose(previous, true) }, '↶ ', tr('back'))),
        h('div', { className: 'kg-row kg-legend' },
          h('span', null, tr('count', { n: index.nodes.length, m: index.edges.length })),
          ['prerequisite', 'composition', 'related'].map(key => h('span', { key, className: 'kg-' + key },
            h('i', { 'aria-hidden': true }), tr(key)))),
        !current ? h('p', { role: 'status' }, t('map.empty')) : h(React.Fragment, null,
          h('div', { className: 'kg-board' }, arm(true),
            h('div', { className: 'kg-center', 'aria-live': 'polite' },
              h('span', { className: 'kg-kind' }, tr('center')), label(current),
              h('small', null, tr('links', { n: links.length }))), arm(false)),
          h('div', { className: 'kg-row kg-caption' },
            h('span', null, !links.length ? tr('single') : !visible.length ? tr('noLink') : tr('hint')),
            pages > 1 ? h('div', { className: 'kg-row' },
              h('button', { type: 'button', disabled: !offset, onClick: () => setPage(offset - 1) }, tr('prev')),
              h('span', null, (offset + 1) + ' / ' + pages),
              h('button', { type: 'button', disabled: offset + 1 >= pages, onClick: () => setPage(offset + 1) }, tr('next'))) : null),
          h('div', { className: 'kg-selection' },
            h('strong', null, relationTitle(current)),
            current.issues.length ? h('span', { className: 'kg-warning' }, issues(current)) : null)))
    }
