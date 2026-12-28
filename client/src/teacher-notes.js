    // The browser sends only stable IDs and a bounded line range. A citation
    // can identify a source revision, never establish support for a claim.
    function studyRequest(t, source, result, includeText) {
      const data = {
        courseId: source.courseId, materialId: source.materialId,
        startLine: result.startLine, endLine: result.endLine,
        sha256: result.sha256, stale: result.stale,
      }
      if (includeText) data.text = result.text
      const safe = JSON.stringify(data, null, 2).replace(/[\x60<>&\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
        char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))
      const fence = '```'
      return [t('source.request'), '', fence + 'json', safe, fence].join('\n')
    }

    function CitationReader({ t, courseId, materials, citation, title }) {
      const defaultEnd = item => String(Math.min(20, item.lineCount || 1))
      const [materialId, setMaterialId] = useState(citation?.materialId ?? materials[0]?.id)
      const [start, setStart] = useState(citation?.startLine ?? '1')
      const [end, setEnd] = useState(citation?.endLine ?? defaultEnd(materials[0]))
      const material = materials.find(item => item.id === materialId)
      const [result, setResult] = useState(null)
      const [status, setStatus] = useState(null)
      const [include, setInclude] = useState(false)
      const [copyState, setCopyState] = useState(null)
      const revision = useRef(0)
      useEffect(() => () => { revision.current++ }, [])

      function invalidate() {
        revision.current++
        setStatus(null)
        setResult(null)
        setInclude(false)
        setCopyState(null)
      }

      async function read(event) {
        event.preventDefault()
        invalidate()
        if (!courseId || !material) {
          setStatus('error')
          return
        }
        const tag = revision.current
        const startLine = Number(start)
        const endLine = Number(end)
        if (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine)
          || startLine < 1 || endLine < startLine || endLine - startLine >= 200) {
          setStatus('range')
          return
        }
        setStatus('loading')
        try {
          const response = await teacherRequest('citation', { courseId, materialId, startLine, endLine })
          if (tag !== revision.current) return
          if (response?.startLine !== startLine || response.endLine !== endLine
            || typeof response.text !== 'string' || typeof response.sha256 !== 'string'
            || typeof response.stale !== 'boolean' || !Number.isSafeInteger(response.totalLines)
            || response.totalLines < endLine) throw new Error('invalid-citation')
          const changed = citation?.sha256 !== undefined
            && citation.sha256.toLowerCase() !== response.sha256.toLowerCase()
          setResult({ ...response, stale: response.stale || changed })
          setStatus(null)
        } catch {
          if (tag === revision.current) setStatus('error')
        }
      }

      async function copy() {
        const tag = ++revision.current
        const text = studyRequest(t, { courseId, materialId }, result, include)
        setCopyState(null)
        try {
          await navigator.clipboard.writeText(text)
          if (tag === revision.current) setCopyState({ ok: true })
        } catch {
          if (tag === revision.current) setCopyState({ ok: false, text })
        }
      }

      const field = (name, value, set) => h('label', { className: 'dsht-field' },
        t('source.' + name), h('input', {
          type: 'number', min: 1, step: 1, value,
          onChange: event => { invalidate(); set(event.target.value) },
        }))
      return h('div', { className: 'dsht-stack' },
        citation ? h('div', { className: 'dsht-work-controls' },
          h('button', {
            type: 'button', className: 'dshq-button dsht-citation-toggle',
            'aria-expanded': Boolean(result || status === 'loading'),
            'aria-label': t(result || status === 'loading' ? 'source.close' : 'source.read')
              + ' · ' + t('source.forCard', { title }),
            onClick: result || status === 'loading' ? invalidate : read,
          }, t(result || status === 'loading' ? 'source.close' : 'source.read')),
          h('span', { className: 'dsht-help' }, t('source.reference', {
            label: material?.label || materialId, from: start, to: end,
          }))) : h('form', { className: 'dsht-work-controls', onSubmit: read, noValidate: true },
          h('label', { className: 'dsht-field is-wide' }, t('source.material'),
            h('select', {
              value: materialId,
              onChange: event => {
                const item = materials.find(entry => entry.id === event.target.value)
                if (!item) return
                invalidate()
                setMaterialId(item.id)
                setStart('1')
                setEnd(defaultEnd(item))
              },
            }, materials.map(item => h('option', { key: item.id, value: item.id }, item.label || item.id)))),
          field('start', start, setStart), field('end', end, setEnd),
          h('button', { className: 'dshq-button is-primary', type: 'submit', disabled: status === 'loading' },
            t('source.read'))),
        !citation || result ? h('p', { className: 'dsht-help' }, t('source.limit')) : null,
        status ? h('p', status === 'loading' ? { role: 'status' } : { role: 'alert', className: 'dsht-warn' },
          t('source.' + status)) : null,
        result ? h(React.Fragment, null,
          result.stale ? h('p', { role: 'alert', className: 'dsht-warn' }, t('source.stale')) : null,
          h('strong', null, t('source.lines', { from: result.startLine, to: result.endLine, total: result.totalLines })),
          h('pre', { tabIndex: 0, dir: 'ltr' }, result.text.split(/\r?\n/).map((line, index) =>
            h('span', { key: index, className: 'dsht-line' },
              h('span', null, result.startLine + index), h('bdi', null, line)))),
          h('label', null, h('input', {
            type: 'checkbox', checked: include,
            onChange: event => { revision.current++; setInclude(event.target.checked); setCopyState(null) },
          }), ' ', t('source.include')),
          h('div', null, h('button', { className: 'dshq-button', type: 'button', onClick: copy }, t('source.copy'))),
          copyState ? h('p', { role: 'status' }, t(copyState.ok ? 'source.copied' : 'source.manual')) : null,
          copyState?.text ? h('pre', { tabIndex: 0 }, copyState.text) : null) : null)
    }

    function NotesPage({ t, course, decks, objective }) {
      const listed = Array.isArray(course?.materials) ? course.materials : []
      const materials = objective?.materialId
        ? [...listed].sort((a, b) => Number(b.id === objective.materialId) - Number(a.id === objective.materialId))
        : listed
      const cards = (Array.isArray(decks) ? decks : []).filter(deck => Array.isArray(deck.notes) && deck.notes.length)
      function renderCards(notes) {
        if (!notes.some(note => note.citation)) return h(Notes, { notes, t })
        return notes.map((note, index) =>
          h('article', { key: index, className: 'dsht-study-card', 'aria-label': note.title },
            h(Notes, { notes: [note], t }),
            note.citation ? h(CitationReader, {
              key: JSON.stringify([course?.id, note.citation, materials.find(item => item.id === note.citation.materialId)]),
              t, courseId: course?.id, materials, citation: note.citation, title: note.title,
            }) : null))
      }
      return h('main', { className: 'dsht-workspace dsht-stack' },
        h('section', { className: 'dsht-stack dsht-surface' },
          h('h2', null, t('source.title')),
          materials.length ? h(CitationReader, {
            key: JSON.stringify([course.id, materials]), t, courseId: course.id, materials,
          }) : h('p', { className: 'dsht-help' }, t('source.empty'))),
        h('section', { className: 'dsht-stack' },
          h('h2', null, t('source.cards')),
          cards.length ? cards.map(deck => h('details', { key: deck.id, className: 'dsht-surface' },
            h('summary', null, deck.title || deck.id),
            h('div', { className: 'dsht-stack' }, renderCards(deck.notes))))
            : h('p', { className: 'dsht-help' }, t('source.noCards'))))
    }
