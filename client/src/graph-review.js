    function GraphReview({ t, index, study, point, onChoose, showProgress }) {
      const [filter, setFilter] = useState('due')
      const [page, setPage] = useState(1)
      // Absence from the course projection is different from a valid zero count.
      const groups = useMemo(() => {
        if (!showProgress || !index.nodes.length || !study?.size) return null
        const result = { due: [], errors: [], unseen: [], skipped: 0 }
        for (const node of index.nodes) {
          const row = study.get(node.id)
          if (node.issues.length || !Number.isSafeInteger(row?.independent)
            || !Number.isSafeInteger(row.success) || row.success < 0 || row.success > row.independent
            || typeof row.due !== 'boolean' || (row.due && !row.success)) {
            result.skipped++
            continue
          }
          if (row.due) result.due.push(node)
          if (row.independent > row.success) result.errors.push(node)
          if (!row.independent) result.unseen.push(node)
        }
        return result
      }, [index, study, showProgress])
      if (!showProgress || !index.nodes.length) return null
      const summary = h('summary', null, t('graphReview.title'))
      if (!groups) return h('details', { className: 'kg-review' }, summary, h('p', null, t('graphReview.unavailable')))
      const topics = groups[filter]
      const pageSize = 5
      const total = Math.max(1, Math.ceil(topics.length / pageSize))
      const current = Math.min(page, total)
      const visible = topics.slice((current - 1) * pageSize, current * pageSize)
      return h('details', { className: 'kg-review' },
        summary,
        h('label', { className: 'kg-row' }, t('graphReview.filter'),
          h('select', { name: 'review', value: filter, onChange: e => {
            setFilter(e.target.value)
            setPage(1)
          } },
            ['due', 'errors', 'unseen'].map(key => h('option', { key, value: key },
              t('graphReview.' + key), ' (', groups[key].length, ')')))),
        h('p', null, t('graphReview.hint')),
        groups.skipped > 0 && h('p', null, t('graphReview.skipped', { n: groups.skipped })),
        !topics.length ? h('p', { role: 'status' }, t('graphReview.empty')) : h('ul', null, visible.map(node => {
          const row = study.get(node.id)
          return h('li', { key: node.id, className: 'kg-row' },
            h('button', { type: 'button', onClick: () => onChoose(node.id),
              'aria-current': point === node.id ? 'true' : undefined }, relationTitle(node)),
            h('span', null, t('graphReview.evidence', { n: row.independent, m: row.success }), ' · ',
              t(row.target ? 'graphReview.fresh' : 'graphReview.exhausted')))
        })),
        total > 1 && h('div', { className: 'kg-row' },
          h('button', { type: 'button', disabled: current <= 1, onClick: () => setPage(current - 1) }, t('review.prev')),
          h('span', { role: 'status' }, t('review.page', { n: current, total })),
          h('button', { type: 'button', disabled: current >= total, onClick: () => setPage(current + 1) }, t('review.more'))))
    }
