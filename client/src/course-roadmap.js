// Adapt the examples to the same graph contract, in a completely separate
// catalogue. No example deck or ID is ever passed to Teacher's launch code.
function sampleRoadmaps(english) {
      const lang = english ? 1 : 0
      const decks = []
      const courses = ROADMAP_CATALOG.map(({ id, title, sections }) => {
        const deckIds = sections.map((section, i) => {
          const key = id + '-' + i
          decks.push({ id: key, courseId: id, title: section.title[lang], questions: [],
            knowledgeGraph: section.nodes.map(node => ({ ...node, label: node.label[lang] })) })
          return key
        })
        return { id, title: title[lang], deckIds }
      })
      return { courses, decks }
    }

    function CourseRoadmap({ t, course, courses, decks, sample, onCourse, onPoint, highlight }) {
      const tr = (key, params) => t('global.' + key, params)
      const [term, search] = useState('')
      const [revision, refresh] = useState(0)
      const [page, turn] = useState(null)
      useEffect(() => {
        if (sample) return
        const changed = e => {
          if (e.key === TUTORIAL_STORAGE_KEY || e.key === null) refresh(n => n + 1)
        }
        window.addEventListener?.('storage', changed)
        return () => window.removeEventListener?.('storage', changed)
      }, [sample])
      const scope = useMemo(() => memoryCourseDecks(course, decks), [course, decks])
      // Resolve names within this course only. A shared ID in another course
      // must not rename a local question, nor should competing declarations.
      const names = useMemo(() => {
        const result = new Map()
        if (!sample) {
          for (const row of buildKnowledgeGraph(scope).rows) {
            if (row.label && !row.issues.includes('conflict')) result.set(row.id, row.label)
          }
        }
        return result
      }, [scope, sample])
      const sections = useMemo(() => {
        if (!course) return []
        const items = courseTopicSections(course, scope, sample ? null : readTutorialStore())
        if (sample) return items
        // Match the host's title order while treating chapter numbers as numbers.
        // The saved tutorial is a separate appendix, always after the decks.
        const order = new Intl.Collator('zh', { numeric: true })
        return items.sort((a, b) => Number(a.id === null) - Number(b.id === null)
          || order.compare(a.title, b.title))
      }, [course, scope, sample, revision])
      const needle = term.trim().toLowerCase()
      const filtered = sections.map((section, n) => {
        const title = section.title || tr('session')
        const topics = !needle || title.toLowerCase().includes(needle) ? section.topics
          : section.topics.flatMap(item => {
            if (item.label.toLowerCase().includes(needle)) return [item]
            const ids = item.ids.filter(id => id.includes(needle) || names.get(id)?.toLowerCase().includes(needle))
            return ids.length ? [{ ...item, ids }] : []
          })
        return { title, n, topics }
      }).filter(section => section.topics.length)
      const pageSize = 12
      const hasHighlight = item => item.ids.includes(highlight)
      const max = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
      const selected = page === null && highlight ? filtered.findIndex(section => section.topics.some(hasHighlight)) : 0
      const current = Math.min(page ?? Math.floor(Math.max(selected, 0) / pageSize), max)
      function topic(item, i) {
        if (!item.ids.length) return h('span', { key: i, title: tr('legacy'), className: 'rm-text' },
          item.label, h('small', null, tr('plain')))
        return item.ids.map(id => {
          const name = names.get(id) || item.label
          const detail = [name !== item.label && item.label, item.ids.length > 1 && id].filter(Boolean).join(' · ')
          return h('button', { type: 'button', key: id, 'data-topic': id,
            title: [...new Set([name, item.label, id])].join(' · '), 'aria-current': id === highlight ? 'step' : undefined,
            onClick: () => onPoint(id) }, name, detail ? h('small', null, detail) : null)
        })
      }
      return h('div', { className: 'kg-view rm-view' },
        h('div', { className: 'kg-row kg-toolbar' },
          h('select', { name: 'roadCourse', 'aria-label': tr('course'), value: course?.id || '', disabled: !courses.length,
            onChange: e => onCourse(e.target.value) },
          courses.map(c => h('option', { key: c.id, value: c.id }, c.title + ' · ' + c.id))),
          h('input', { type: 'search', value: term, 'aria-label': tr('roadSearch'), placeholder: tr('roadSearch'),
            onChange: e => { search(e.target.value); turn(0) } })),
        h('div', { className: 'kg-row kg-legend' },
          h('span', null, tr('chapter', { n: filtered.length })), tr('roadHint')),
        !filtered.length ? h('p', { role: 'status' }, tr(needle ? 'noResults' : 'roadEmpty')) : null,
        h('div', { className: 'rm-track' }, filtered.slice(current * pageSize, (current + 1) * pageSize).map(({ title, n, topics }) =>
          h('section', { key: n, className: 'rm-section' },
            h('h3', null, h('span', null, String(n + 1).padStart(2, '0')), title),
            h('div', { className: 'rm-topics' }, topics.slice(0, 8).map(topic),
              topics.length > 8 ? h('details', { open: topics.slice(8).some(hasHighlight) },
                h('summary', null, tr('more'), ' +', topics.length - 8),
                h('div', { className: 'kg-row' }, topics.slice(8).map(topic))) : null)))),
        max ? h('div', { className: 'kg-row kg-caption' },
          h('button', { type: 'button', disabled: !current, onClick: () => turn(current - 1) }, t('graph.prev')),
          h('span', null, (current + 1) + ' / ' + (max + 1)),
          h('button', { type: 'button', disabled: current === max, onClick: () => turn(current + 1) }, t('graph.next'))) : null)
    }
