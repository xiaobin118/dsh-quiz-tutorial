/**
 * @module page
 * The full-page practice surface: deck rail, question card, answer aside, the
 * review queue, keyboard handling, and all persisted progress.  This is the
 * only stateful component in the plugin.
 *
 * Provides: QuizPage.
 * Requires: h + React hooks (factory prologue); every other module.
 */

    function QuizPage(props) {
      const { t, onBack } = props
      const [initial] = useState(readStored)
      const [snapshot, setSnapshot] = useState({ status: 'loading', decks: [], errors: [] })
      const [deckId, setDeckId] = useState(() => (typeof initial?.deckId === 'string' ? initial.deckId : null))
      const [qi, setQi] = useState(() => (Number.isInteger(initial?.qi) && initial.qi >= 0 ? initial.qi : 0))
      const [answers, setAnswers] = useState(() => (initial?.answers && typeof initial.answers === 'object' ? initial.answers : {}))
      const [draft, setDraft] = useState({ key: null, picks: [] })
      const [mistakes, setMistakes] = useState(() => normalizeMistakes(initial?.mistakes))
      const [tab, setTab] = useState(() => (initial?.tab === 'notes' ? 'notes' : 'quiz'))
      const [view, setView] = useState(() => (initial?.view === 'mistakes'
        ? 'mistakes'
        : initial?.view === 'analytics' ? 'analytics' : 'practice'))
      const [confidence, setConfidence] = useState(null)
      const [historyRead] = useState(() => readHistory())
      const [history, setHistory] = useState(() => (Array.isArray(historyRead?.attempts) ? historyRead.attempts : []))
      const [historyError, setHistoryError] = useState(() => {
        if (historyRead?.status === 'unavailable') return t('analytics.historyUnavailable')
        if (historyRead?.status === 'corrupt') return t('analytics.historyCorrupt')
        if (historyRead?.status === 'unsupported') return t('analytics.historyNewer')
        return null
      })
      const [historyNotice, setHistoryNotice] = useState(() => {
        const dropped = (historyRead?.dropped ?? 0) + (historyRead?.duplicates ?? 0)
        return dropped > 0 ? t('analytics.historyPartial', { n: dropped }) : null
      })
      const [collapsedFolders, setCollapsedFolders] = useState(() => {
        try {
          return normalizeCollapsedFolders(JSON.parse(window.localStorage.getItem(FOLDER_STORAGE_KEY) ?? '[]'))
        } catch {
          return []
        }
      })
      const [filter, setFilter] = useState('open')
      const [queue, setQueue] = useState(null)
      const [refreshing, setRefreshing] = useState(false)
      const [removing, setRemoving] = useState(null)
      const [actionError, setActionError] = useState(null)
      const [refreshReport, setRefreshReport] = useState(null)
      const [lastRefreshAt, setLastRefreshAt] = useState(null)
      const mainRef = useRef(null)
      const asideRef = useRef(null)
      // Last loaded deck list, so a refresh can report what actually changed
      // without reading state inside an updater.
      const decksRef = useRef([])
      // Submission and history bookkeeping.  The refs guard against a double
      // click/Enter in the same render and let the submit handler work from the
      // latest stored history without waiting for a re-render.
      const historyRef = useRef(history)
      historyRef.current = history
      const submittedRef = useRef(null)
      if (!submittedRef.current) submittedRef.current = new Set()
      const retryKeysRef = useRef(null)
      if (!retryKeysRef.current) retryKeysRef.current = new Set()
      const explanationSeenRef = useRef(null)
      if (!explanationSeenRef.current) explanationSeenRef.current = new Set()
      const questionStartedAtRef = useRef(null)
      if (questionStartedAtRef.current === null) questionStartedAtRef.current = Date.now()

      const load = useCallback(async (signal, options = {}) => {
        const announce = options.announce === true
        setRefreshing(true)
        try {
          const data = await fetchDecks(signal)
          const ordered = [...data.decks].sort((left, right) => String(left.id).localeCompare(String(right.id)))
          const report = refreshSummary(decksRef.current, ordered)
          decksRef.current = ordered
          setSnapshot({ status: 'ready', decks: ordered, errors: Array.isArray(data.errors) ? data.errors : [] })
          setLastRefreshAt(report.at)
          if (announce) setRefreshReport(report)
          if (Array.isArray(data.errors) && data.errors.length === 0) setActionError(null)
        } catch (error) {
          if (error && error.name === 'AbortError') return
          const message = error instanceof Error ? error.message : String(error)
          setSnapshot((previous) => (previous.decks.length > 0
            ? { ...previous, errors: [message] }
            : { status: 'error', decks: [], errors: [message], message }))
          if (announce) setActionError(`${t('refresh.failed')}: ${message}`)
        } finally {
          setRefreshing(false)
        }
      }, [t])

      useEffect(() => {
        const controller = new AbortController()
        load(controller.signal)
        return () => controller.abort()
      }, [load])

      useEffect(() => {
        decksRef.current = snapshot.decks
      }, [snapshot.decks])

      // The success line is transient; the "last refreshed" time stays visible.
      useEffect(() => {
        if (refreshReport === null) return undefined
        const timer = setTimeout(() => setRefreshReport(null), 6000)
        return () => clearTimeout(timer)
      }, [refreshReport])

      const decks = snapshot.decks
      const currentDeck = useMemo(() => {
        if (decks.length === 0) return null
        return decks.find((deck) => deck.id === deckId) ?? decks[0]
      }, [decks, deckId])

      useEffect(() => {
        if (!currentDeck) return
        if (currentDeck.id !== deckId) setDeckId(currentDeck.id)
        if (qi >= currentDeck.questions.length) setQi(0)
      }, [currentDeck, deckId, qi])

      useEffect(() => {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            v: 2, deckId, qi, answers, mistakes, tab, view,
          }))
        } catch {
          /* storage may be unavailable */
        }
      }, [deckId, qi, answers, mistakes, tab, view])

      useEffect(() => {
        try {
          window.localStorage.setItem(FOLDER_STORAGE_KEY, JSON.stringify(collapsedFolders))
        } catch {
          /* storage may be unavailable */
        }
      }, [collapsedFolders])

      // Drop collapse entries for folders that disappeared.  Guard the loading
      // state: the initial empty deck list must not erase saved preferences.
      useEffect(() => {
        if (snapshot.status !== 'ready' || decks.length === 0) return
        const keys = new Set(groupDecks(decks).map((group) => group.key))
        setCollapsedFolders((previous) => {
          const next = previous.filter((key) => keys.has(key))
          return next.length === previous.length ? previous : next
        })
      }, [decks, snapshot.status])

      const folderGroups = useMemo(() => groupDecks(decks).map((group) => {
        let done = 0
        let total = 0
        for (const deck of group.decks) {
          const state = answers[deck.id] ?? {}
          for (const item of deck.questions) {
            total += 1
            if (state[item.id] !== undefined) done += 1
          }
        }
        return { ...group, done, total }
      }), [decks, answers])

      const rows = useMemo(() => mistakeRows(decks, mistakes), [decks, mistakes])
      const counts = useMemo(() => {
        let open = 0
        let mastered = 0
        let openResolved = 0
        for (const row of rows) {
          if (row.rec.masteredAt === null) {
            open += 1
            if (row.question) openResolved += 1
          } else {
            mastered += 1
          }
        }
        return { open, mastered, openResolved, total: rows.length }
      }, [rows])

      const queueItems = queue ? queue.items : []
      const queueItem = queue && queueItems.length > 0
        ? queueItems[Math.min(queue.index, queueItems.length - 1)]
        : null
      const queueResolved = queueItem ? resolveQueueItem(decks, queueItem) : null
      const practiceDeck = queue ? (queueResolved ? queueResolved.deck : null) : currentDeck
      const question = queue
        ? (queueResolved ? queueResolved.question : null)
        : (currentDeck && currentDeck.questions.length > 0
          ? currentDeck.questions[Math.min(qi, currentDeck.questions.length - 1)]
          : null)
      const displayIndex = queue ? queue.index : qi
      const displayTotal = queue ? queueItems.length : (currentDeck ? currentDeck.questions.length : 0)
      const deckAnswers = currentDeck ? (answers[currentDeck.id] ?? {}) : {}
      const activeAnswers = practiceDeck ? (answers[practiceDeck.id] ?? {}) : {}
      const picked = question && activeAnswers[question.id] !== undefined ? activeAnswers[question.id] : null
      const multi = question ? isMultiAnswer(question) : false
      const questionKey = question && practiceDeck ? `${practiceDeck.id}::${question.id}` : null
      const draftPicks = multi && picked === null && draft.key === questionKey ? draft.picks : []

      const deckStats = currentDeck
        ? currentDeck.questions.reduce((stats, item) => {
          const value = deckAnswers[item.id]
          if (value !== undefined) {
            stats.answered += 1
            if (isCorrectAnswer(item, value)) stats.correct += 1
          }
          return stats
        }, { answered: 0, correct: 0 })
        : { answered: 0, correct: 0 }

      const queueStats = queue
        ? queue.items.reduce((stats, item) => {
          const resolved = resolveQueueItem(decks, item)
          if (!resolved) return stats
          const value = answers[resolved.deck.id]?.[item.qid]
          if (value === undefined) return stats
          stats.answered += 1
          if (isCorrectAnswer(resolved.question, value)) stats.correct += 1
          return stats
        }, { answered: 0, correct: 0 })
        : null

      const analyticsSummary = useMemo(() => buildQuizOverview(history).summary, [history])
      const headerMode = view === 'analytics'
        ? 'analytics'
        : view === 'mistakes' ? 'notebook' : queue ? 'review' : 'practice'
      const activeAnswered = headerMode === 'review'
        ? queueStats.answered
        : headerMode === 'notebook'
          ? counts.open + counts.mastered
          : headerMode === 'analytics'
            ? analyticsSummary.totalAttempts
            : deckStats.answered
      const activeCorrect = headerMode === 'review'
        ? queueStats.correct
        : headerMode === 'notebook'
          ? counts.mastered
          : headerMode === 'analytics'
            ? analyticsSummary.correctAttempts
            : deckStats.correct
      const activeWrong = activeAnswered - activeCorrect
      const activeAccuracy = activeAnswered > 0 ? Math.round((activeCorrect / activeAnswered) * 100) : 0
      const answeredCount = headerMode === 'review'
        ? queueStats.answered
        : headerMode === 'notebook'
          ? counts.open + counts.mastered
          : headerMode === 'analytics'
            ? analyticsSummary.totalAttempts
            : deckStats.answered
      const correctCount = headerMode === 'review'
        ? queueStats.correct
        : headerMode === 'notebook'
          ? counts.mastered
          : headerMode === 'analytics'
            ? analyticsSummary.correctAttempts
            : deckStats.correct
      const accuracy = activeAnswered > 0 ? activeAccuracy : 0
      const allDone = displayTotal > 0 && answeredCount >= displayTotal
        && headerMode !== 'notebook' && headerMode !== 'analytics'

      function recordAnswer(deck, item, value) {
        if (!deck || !item || !questionKey) return
        // One submission intent = one attempt.  The ref catches double clicks
        // and repeat Enter presses before React re-renders the disabled state.
        if (submittedRef.current.has(questionKey)) return
        submittedRef.current.add(questionKey)
        const stored = Array.isArray(value)
          ? [...value].sort((left, right) => left - right)
          : value
        const submittedAt = Date.now()
        const mode = queue
          ? 'review'
          : retryKeysRef.current.has(questionKey)
            ? 'retry'
            : (typeof item.variantFamilyId === 'string' && item.variantFamilyId.trim() !== ''
              ? 'transfer'
              : 'practice')
        const attempt = buildLearningAttempt({
          id: createAttemptId(submittedAt),
          deck,
          question: item,
          selected: stored,
          confidence,
          submittedAt,
          startedAt: questionStartedAtRef.current,
          mode,
          explanationViewedBefore: explanationSeenRef.current.has(questionKey),
          attemptNumber: 1 + countQuestionAttempts(historyRef.current, deck.id, item.id, questionVersion(item)),
        })
        const appended = attempt
          ? appendAttempt(attempt, { details: true })
          : { ok: false, code: 'invalid-attempt', error: 'invalid-attempt' }
        if (appended.ok) {
          historyRef.current = appended.attempts
          setHistory(appended.attempts)
          retryKeysRef.current.delete(questionKey)
          const notices = []
          if (appended.migrated) notices.push(t('analytics.historyMigrated'))
          if (appended.recovered || (!appended.migrated && appended.backup)) {
            notices.push(t('analytics.historyBackedUp'))
          }
          const prunedBy = appended.prunedBy
          if (prunedBy) {
            if (prunedBy.count > 0) notices.push(t('analytics.historyPruned', { n: prunedBy.count }))
            if (prunedBy.bytes > 0) notices.push(t('analytics.historyPrunedBytes', { n: prunedBy.bytes }))
          } else if (appended.pruned > 0 && !appended.quotaRetry) {
            notices.push(t('analytics.historyPruned', { n: appended.pruned }))
          }
          if (appended.quotaRetry) {
            // The quota message describes how many attempts survived, not how
            // many were dropped (the old code passed the dropped count).
            notices.push(t('analytics.historyQuota', { n: appended.attempts.length }))
          }
          // Always replace the old notice: a clean append must not keep a
          // stale prune/corruption warning from an earlier submission.
          setHistoryNotice(notices.length > 0 ? notices.join(' ') : null)
          setHistoryError(null)
        } else {
          // The answer and mistake book still work; just tell the truth about
          // the history write instead of pretending it was persisted.
          if (appended.code === 'unavailable') setHistoryError(t('analytics.historyUnavailable'))
          else if (appended.code === 'unsupported-version') setHistoryError(t('analytics.historyNewer'))
          else {
            setHistoryError(t('analytics.historySaveFailed', {
              message: appended.error || appended.code || 'unknown',
            }))
          }
        }
        setAnswers((previous) => {
          const deckState = { ...(previous[deck.id] ?? {}) }
          deckState[item.id] = stored
          return { ...previous, [deck.id]: deckState }
        })
        setMistakes((previous) => {
          const key = mistakeKey(deck.id, item.id)
          const current = previous[key]
          if (!isCorrectAnswer(item, stored)) {
            return {
              ...previous,
              [key]: {
                wrong: (current?.wrong ?? 0) + 1,
                lastAt: submittedAt,
                masteredAt: null,
                lastPick: stored,
              },
            }
          }
          if (current && current.masteredAt === null) {
            return { ...previous, [key]: { ...current, masteredAt: submittedAt } }
          }
          return previous
        })
      }

      function pick(index) {
        if (!question || !practiceDeck || picked !== null) return
        if (multi) {
          setDraft((previous) => {
            const base = previous.key === questionKey ? previous.picks : []
            return { key: questionKey, picks: togglePickIndex(base, index) }
          })
          return
        }
        recordAnswer(practiceDeck, question, index)
      }

      function submitPicks() {
        if (!multi || picked !== null || draftPicks.length < 2) return
        if (!practiceDeck || !question) return
        recordAnswer(practiceDeck, question, draftPicks)
      }

      function retryQuestion() {
        if (!practiceDeck || !question) return
        if (questionKey) {
          submittedRef.current.delete(questionKey)
          retryKeysRef.current.add(questionKey)
        }
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setAnswers((previous) => {
          const deckState = { ...(previous[practiceDeck.id] ?? {}) }
          delete deckState[question.id]
          return { ...previous, [practiceDeck.id]: deckState }
        })
        setTab('quiz')
      }

      function selectDeck(id) {
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setDeckId(id)
        setQi(0)
        setQueue(null)
        setView('practice')
        setTab('quiz')
      }

      function navigateTo(next) {
        if (queue) {
          setQueue((previous) => (previous
            ? { ...previous, index: Math.max(0, Math.min(previous.items.length - 1, next)) }
            : previous))
          return
        }
        if (!currentDeck) return
        setQi(Math.max(0, Math.min(currentDeck.questions.length - 1, next)))
      }

      function resetDeck() {
        if (!currentDeck) return
        for (const item of currentDeck.questions) {
          const key = mistakeKey(currentDeck.id, item.id)
          submittedRef.current.delete(key)
          retryKeysRef.current.delete(key)
        }
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setAnswers((previous) => ({ ...previous, [currentDeck.id]: {} }))
        setQi(0)
        setTab('quiz')
      }

      function startReview() {
        const target = rows.filter((row) => row.question && row.rec.masteredAt === null)
        if (target.length === 0) return
        for (const row of target) {
          const key = mistakeKey(row.deckId, row.qid)
          submittedRef.current.delete(key)
          retryKeysRef.current.delete(key)
        }
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setAnswers((previous) => {
          const next = { ...previous }
          for (const row of target) {
            const deckState = { ...(next[row.deckId] ?? {}) }
            delete deckState[row.qid]
            next[row.deckId] = deckState
          }
          return next
        })
        setQueue({ items: target.map((row) => ({ deckId: row.deckId, qid: row.qid })), index: 0 })
        setView('practice')
        setTab('quiz')
      }

      function exitReview() {
        setDraft({ key: null, picks: [] })
        setQueue(null)
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setView('mistakes')
      }

      function openRow(row, redo) {
        if (!row.deck || !row.question) return
        const key = mistakeKey(row.deckId, row.qid)
        if (redo) {
          submittedRef.current.delete(key)
          retryKeysRef.current.add(key)
        } else {
          retryKeysRef.current.delete(key)
        }
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        if (redo) {
          setAnswers((previous) => {
            const deckState = { ...(previous[row.deckId] ?? {}) }
            delete deckState[row.qid]
            return { ...previous, [row.deckId]: deckState }
          })
        }
        const index = row.deck.questions.findIndex((item) => item.id === row.qid)
        setDeckId(row.deckId)
        setQi(index >= 0 ? index : 0)
        setQueue(null)
        setView('practice')
        setTab('quiz')
      }

      function toggleMastered(row) {
        setMistakes((previous) => {
          const current = previous[row.key]
          if (!current) return previous
          return {
            ...previous,
            [row.key]: { ...current, masteredAt: current.masteredAt === null ? Date.now() : null },
          }
        })
      }

      function removeMistake(row) {
        setMistakes((previous) => {
          if (previous[row.key] === undefined) return previous
          const next = { ...previous }
          delete next[row.key]
          return next
        })
      }

      function clearMastered() {
        if (counts.mastered === 0) return
        try {
          if (typeof window.confirm !== 'function') return
          if (!window.confirm(t('mistakes.clearConfirm', { n: counts.mastered }))) return
        } catch {
          return
        }
        setMistakes((previous) => {
          const next = {}
          for (const [key, record] of Object.entries(previous)) {
            if (record.masteredAt === null) next[key] = record
          }
          return next
        })
      }

      function skipQueue() {
        if (!queue) return
        navigateTo(Math.min(queue.index + 1, queue.items.length - 1))
      }

      function clearHistory() {
        const current = readHistory()
        if (current.status === 'unavailable') {
          setHistoryError(t('analytics.historyUnavailable'))
          return { ok: false, message: t('analytics.historyUnavailable') }
        }
        if (current.status === 'unsupported') {
          setHistoryError(t('analytics.historyNewer'))
          return { ok: false, message: t('analytics.historyNewer') }
        }
        try {
          if (typeof window.confirm !== 'function') return { ok: false, cancelled: true }
          if (!window.confirm(t('analytics.clearConfirm'))) return { ok: false, cancelled: true }
        } catch {
          return { ok: false, cancelled: true }
        }
        const cleared = clearLearningHistory()
        if (!cleared.ok) {
          if (cleared.code === 'unavailable') {
            setHistoryError(t('analytics.historyUnavailable'))
            return { ok: false, message: t('analytics.historyUnavailable') }
          }
          if (cleared.code === 'unsupported-version') {
            setHistoryError(t('analytics.historyNewer'))
            return { ok: false, message: t('analytics.historyNewer') }
          }
          setHistoryError(t('analytics.historyClearFailed', {
            message: cleared.error || cleared.code || 'unknown',
          }))
          return { ok: false }
        }
        historyRef.current = []
        setHistory([])
        setHistoryError(null)
        setHistoryNotice(null)
        return { ok: true }
      }

      function openQuestion(deckId, questionId) {
        const deck = decks.find((candidate) => candidate.id === deckId)
        if (!deck) return
        const index = deck.questions.findIndex((item) => item.id === questionId)
        if (index < 0) return
        setDraft({ key: null, picks: [] })
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
        setDeckId(deckId)
        setQi(index)
        setQueue(null)
        setView('practice')
        setTab('quiz')
      }

      const refresh = () => { load(undefined, { announce: true }) }

      async function removeDeck(deck) {
        if (!deck || removing !== null) return
        let confirmed = false
        try {
          if (typeof window.confirm === 'function') confirmed = window.confirm(t('deck.removeConfirm', { title: deck.title }))
        } catch {
          confirmed = false
        }
        if (!confirmed) return
        setRemoving(deck.id)
        try {
          const response = await fetch(DELETE_ENDPOINT, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ id: deck.id }),
            credentials: 'same-origin',
          })
          const data = await response.json().catch(() => ({}))
          if (!response.ok || data?.ok !== true) {
            // 405 (or a body-less 404) means an older Host without the route;
            // any other 404 carries the Host's own "deck not found" message.
            if (response.status === 405 || (response.status === 404 && !data?.message)) {
              throw new Error(t('deck.restartRequired'))
            }
            throw new Error(data?.message || data?.error || `HTTP ${response.status}`)
          }
          // The deck's answers, mistakes and learning history belong to that
          // deck.  Backend success above is the gate: a failed or ambiguous
          // delete request must never remove local history.
          for (const key of [...submittedRef.current]) {
            if (key.startsWith(`${deck.id}::`)) submittedRef.current.delete(key)
          }
          for (const key of [...retryKeysRef.current]) {
            if (key.startsWith(`${deck.id}::`)) retryKeysRef.current.delete(key)
          }
          for (const key of [...explanationSeenRef.current]) {
            if (key.startsWith(`${deck.id}::`)) explanationSeenRef.current.delete(key)
          }
          const purged = purgeDeckHistory(deck.id)
          if (purged.ok) {
            historyRef.current = purged.attempts
            setHistory(purged.attempts)
            const notices = []
            if (purged.migrated) notices.push(t('analytics.historyMigrated'))
            if (purged.recovered || (!purged.migrated && purged.backup)) {
              notices.push(t('analytics.historyBackedUp'))
            }
            if (purged.removed > 0) notices.push(t('analytics.historyDeckRemoved', { n: purged.removed }))
            setHistoryNotice(notices.length > 0 ? notices.join(' ') : null)
            setHistoryError(null)
          } else if (purged.code === 'unavailable') {
            setHistoryError(t('analytics.historyUnavailable'))
          } else if (purged.code === 'unsupported-version') {
            setHistoryError(t('analytics.historyNewer'))
          } else {
            setHistoryError(t('analytics.historyPurgeFailed', {
              message: purged.error || purged.code || 'unknown',
            }))
          }
          setAnswers((previous) => withoutDeckAnswers(previous, deck.id))
          setMistakes((previous) => withoutDeckMistakes(previous, deck.id))
          await load()
          setDeckId((previous) => (previous === deck.id ? null : previous))
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          setSnapshot((previous) => ({ ...previous, errors: [`${t('deck.removeFailed')}: ${message}`] }))
          setActionError(`${t('deck.removeFailed')}: ${message}`)
        } finally {
          setRemoving(null)
        }
      }

      useEffect(() => {
        setDraft({ key: questionKey, picks: [] })
      }, [questionKey, picked])

      // A new question always starts with no confidence mark and a fresh timer.
      // Submitting an answer changes `picked`, not `questionKey`, so the
      // selected mark stays visible (locked) after submission.
      useEffect(() => {
        setConfidence(null)
        questionStartedAtRef.current = Date.now()
      }, [questionKey])

      // Leaving practice (analytics, mistake notebook) should not count as
      // active time on the current question when the user comes back.
      useEffect(() => {
        if (view === 'practice') questionStartedAtRef.current = Date.now()
      }, [view])

      // Seeing the solution after an answer is the honest signal for
      // `explanationViewedBefore`; retrying keeps it true.
      useEffect(() => {
        if (questionKey && picked !== null) explanationSeenRef.current.add(questionKey)
      }, [questionKey, picked])

      // Another tab may append or clear history; mirror the latest persisted
      // value instead of keeping this tab's stale snapshot.
      useEffect(() => {
        const unsubscribe = subscribeHistory((result) => {
          if (result.status === 'ok' || result.status === 'empty') {
            historyRef.current = result.attempts
            setHistory(result.attempts)
            const dropped = (result.dropped ?? 0) + (result.duplicates ?? 0)
            setHistoryNotice(dropped > 0 ? t('analytics.historyPartial', { n: dropped }) : null)
            setHistoryError(null)
          } else if (result.status === 'corrupt') {
            historyRef.current = []
            setHistory([])
            setHistoryNotice(null)
            setHistoryError(t('analytics.historyCorrupt'))
          } else if (result.status === 'unsupported') {
            historyRef.current = []
            setHistory([])
            setHistoryNotice(null)
            setHistoryError(t('analytics.historyNewer'))
          } else if (result.status === 'unavailable') {
            historyRef.current = []
            setHistory([])
            setHistoryNotice(null)
            setHistoryError(t('analytics.historyUnavailable'))
          }
        })
        return typeof unsubscribe === 'function' ? unsubscribe : undefined
      }, [t])

      useEffect(() => {
        const main = mainRef.current
        const aside = asideRef.current
        if (main) main.scrollTop = 0
        if (aside) aside.scrollTop = 0
      }, [displayIndex, practiceDeck?.id, tab, view])

      useEffect(() => {
        function onKeyDown(event) {
          if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
          const target = event.target
          const targetTag = target && typeof target.tagName === 'string' ? target.tagName : ''
          const isRadio = targetTag === 'INPUT' && target.type === 'radio'
          // Text fields keep their keys.  A focused confidence radio should not
          // swallow the A–F / 1–6 answer shortcuts, but arrows and Enter still
          // belong to the native radio group.
          if (target && (targetTag === 'TEXTAREA' || targetTag === 'SELECT'
            || (targetTag === 'INPUT' && !isRadio) || target.isContentEditable)) return
          if (view !== 'practice' || !question) return
          const key = event.key
          if (isRadio && (key === 'ArrowLeft' || key === 'ArrowRight')) return
          if (key === 'ArrowLeft') {
            event.preventDefault()
            navigateTo(displayIndex - 1)
            return
          }
          if (key === 'ArrowRight') {
            event.preventDefault()
            navigateTo(displayIndex + 1)
            return
          }
          if (multi && picked === null && key === 'Enter') {
            if (draftPicks.length >= 2) {
              event.preventDefault()
              submitPicks()
            }
            return
          }
          const lower = key.toLowerCase()
          let index = -1
          if (lower.length === 1 && lower >= 'a' && lower <= 'f') index = lower.charCodeAt(0) - 97
          else if (lower.length === 1 && lower >= '1' && lower <= '6') index = Number(lower) - 1
          if (index < 0 || index >= question.options.length) return
          if (picked !== null) return
          event.preventDefault()
          pick(index)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      })

      const headerTitle = headerMode === 'analytics'
        ? t('analytics.title')
        : headerMode === 'notebook'
          ? t('mistakes.title')
          : headerMode === 'review'
            ? t('review.title')
            : currentDeck
              ? currentDeck.title
              : t('app.title')
      const headerKicker = headerMode === 'analytics'
        ? `${t('app.title')} · ${t('analytics.kicker')}`
        : headerMode === 'notebook'
          ? `${t('app.title')} · ${t('app.notebook')}`
          : headerMode === 'review'
            ? `${t('app.title')} · ${t('review.title')}`
            : currentDeck
              ? `${t('app.title')} · ${currentDeck.subject}`
              : t('app.title')
      const headerSub = headerMode === 'analytics'
        ? t('analytics.sub')
        : headerMode === 'notebook'
          ? t('mistakes.sub')
          : headerMode === 'review'
            ? t('review.sub')
            : currentDeck && currentDeck.description
              ? currentDeck.description
              : t('app.subtitle')

      const headerKickerNodes = headerMode === 'practice' && currentDeck
        ? [t('app.title'), ' · ', h(MathText, { key: 'subject', text: currentDeck.subject, t, inline: true })]
        : [headerKicker]

      const header = h('header', { className: 'dshq-topbar' },
        h('div', { className: 'dshq-heading' },
          h('div', { className: 'dshq-logo' }, h(GridIcon, { size: 20 })),
          h('div', { style: { minWidth: 0 } },
            h('div', { className: 'dshq-kicker' }, headerKickerNodes),
            h('div', { className: 'dshq-title', role: 'heading', 'aria-level': 1 },
              h(MathText, { text: headerTitle, t })),
            h('div', { className: 'dshq-sub' }, h(MathText, { text: headerSub, t })))),
        h('div', { className: 'dshq-head-actions' },
          h('button', { type: 'button', className: 'dshq-button', onClick: onBack },
            h(ChevronIcon, { direction: 'left' }), t('app.back')),
          h('div', { className: 'dshq-score' },
            headerMode === 'notebook'
              ? [
                scoreChip('open', 'is-bad', h(CrossIcon, { size: 12 }), `${t('mistakes.open')} ${counts.open}`),
                scoreChip('mastered', 'is-good', h(CheckIcon, { size: 12 }), `${t('mistakes.mastered')} ${counts.mastered}`),
                scoreChip('total', '', null, `${t('mistakes.total')} ${counts.total}`),
              ]
              : headerMode === 'analytics'
                ? [
                  scoreChip('attempts', '', h(StatsIcon, { size: 12 }), `${t('analytics.attemptsAll')} ${analyticsSummary.totalAttempts}`),
                  scoreChip('first', '', null, `${t('analytics.firstAccuracyAll')} ${formatPercent(analyticsSummary.firstAttemptAccuracy)}`),
                  scoreChip('hce', 'is-bad', h(CrossIcon, { size: 12 }), `${t('analytics.highConfidenceErrorsAll')} ${analyticsSummary.highConfidenceErrors}`),
                ]
                : [
                  scoreChip('correct', 'is-good', h(CheckIcon, { size: 12 }), `${activeCorrect}`),
                  scoreChip('wrong', 'is-bad', h(CrossIcon, { size: 12 }), `${activeWrong}`),
                  scoreChip('rate', '', null, `${t('stats.rate')} ${activeAccuracy}%`),
                ],
            lastRefreshAt
              ? h('span', { className: 'dshq-last-refresh' }, t('refresh.lastAt', { time: formatTime(lastRefreshAt) }))
              : null),
          h('button', {
            type: 'button',
            className: 'dshq-button',
            onClick: refresh,
            disabled: refreshing,
            'aria-busy': refreshing ? 'true' : undefined,
          }, h(RefreshIcon), refreshing ? t('app.refreshing') : t('app.refresh'))))

      // The dashboard is local-only, so it is also reachable when the deck list
      // is empty (its components handle the empty state themselves).
      const canClearHistory = history.length > 0
        || historyError !== null
        || historyNotice !== null
        || hasHistoryData()
      const analyticsMain = h('main', { className: 'dshq-main', ref: mainRef },
        h(LearningDashboard, {
          attempts: history,
          decks,
          t,
          historyError,
          historyNotice,
          canClear: canClearHistory,
          onBack: () => setView('practice'),
          onOpenQuestion: openQuestion,
          onClearHistory: clearHistory,
        }))
      const analyticsAside = h('aside', { className: 'dshq-aside', ref: asideRef },
        h('div', { className: 'dshq-aside-head' },
          h('div', { className: 'dshq-section-title', style: { margin: 0 } }, t('app.analytics'))),
        h(LearningAside, { attempts: history, t }))

      if (snapshot.status === 'loading') {
        return h('div', { className: 'dshq-page' }, header,
          h('div', { className: 'dshq-loader' },
            h('span', { className: 'dshq-loader-dot' }),
            h('span', { className: 'dshq-loader-dot' }),
            h('span', { className: 'dshq-loader-dot' }),
            h('span', null, t('app.loading'))))
      }
      if (snapshot.status === 'error') {
        return h('div', { className: 'dshq-page' }, header,
          h('div', { className: 'dshq-empty', style: { flex: 1 } },
            h('h2', null, t('app.error')),
            h('p', null, snapshot.message || ''),
            h('button', { type: 'button', className: 'dshq-button is-primary', onClick: refresh }, h(RefreshIcon), t('app.retry'))))
      }
      if (!currentDeck) {
        if (view === 'analytics') {
          return h('div', { className: 'dshq-page' }, header,
            h('div', { className: 'dshq-layout' }, analyticsMain, analyticsAside))
        }
        return h('div', { className: 'dshq-page' }, header,
          h('div', { className: 'dshq-empty', style: { flex: 1 } },
            h('h2', null, t('app.empty')),
            h('p', null, t('app.emptyHint')),
            h('button', { type: 'button', className: 'dshq-button', onClick: refresh }, h(RefreshIcon), t('app.refresh'))))
      }

      const renderDeckRow = (deck) => {
        const state = answers[deck.id] ?? {}
        const done = deck.questions.reduce((count, item) => (state[item.id] !== undefined ? count + 1 : count), 0)
        return h('div', { key: deck.id, className: 'dshq-deck-row' },
          h('button', {
            type: 'button',
            className: `dshq-deck${view === 'practice' && !queue && deck.id === currentDeck.id ? ' is-active' : ''}`,
            onClick: () => selectDeck(deck.id),
            'aria-current': view === 'practice' && !queue && deck.id === currentDeck.id ? 'page' : undefined,
          },
          h('div', { className: 'dshq-deck-title' }, h(MathText, { text: deck.title, t, inline: true })),
          h('span', { className: 'dshq-deck-meta' }, t('deck.count', { n: deck.questions.length }),
            ' · ', t('deck.done', { done, n: deck.questions.length }))),
          h('button', {
            type: 'button',
            className: 'dshq-deck-remove',
            title: t('deck.remove'),
            'aria-label': `${t('deck.remove')} ${deck.title}`,
            disabled: removing === deck.id,
            onClick: () => removeDeck(deck),
          }, h(CrossIcon, { size: 11 })))
      }

      const rail = h('nav', { className: 'dshq-rail', 'aria-label': t('rail.title') },
        h('button', {
          type: 'button',
          className: `dshq-rail-note${view === 'mistakes' ? ' is-active' : ''}`,
          onClick: () => { setQueue(null); setView('mistakes') },
          'aria-current': view === 'mistakes' ? 'page' : undefined,
        },
        h('span', { className: 'dshq-rail-note-icon' }, h(NotebookIcon, { size: 17 })),
        h('span', { className: 'dshq-rail-note-body' },
          h('span', { className: 'dshq-rail-note-title' }, t('app.notebook')),
          h('span', { className: 'dshq-rail-note-meta' }, t('mistakes.openCount', { n: counts.open }))),
        counts.open > 0 ? h('span', { className: 'dshq-rail-badge' }, counts.open) : null),
        h('button', {
          type: 'button',
          className: `dshq-rail-note${view === 'analytics' ? ' is-active' : ''}`,
          onClick: () => { setQueue(null); setView('analytics') },
          'aria-current': view === 'analytics' ? 'page' : undefined,
        },
        h('span', { className: 'dshq-rail-note-icon' }, h(StatsIcon, { size: 17 })),
        h('span', { className: 'dshq-rail-note-body' },
          h('span', { className: 'dshq-rail-note-title' }, t('app.analytics')),
          h('span', { className: 'dshq-rail-note-meta' }, t('analytics.railMeta', { n: history.length })))),
        h('div', { className: 'dshq-rail-title' }, t('rail.title')),
        folderGroups.map((group, groupIndex) => {
          const collapsed = collapsedFolders.includes(group.key)
          const active = group.decks.some((deck) => view === 'practice' && !queue && deck.id === currentDeck.id)
          const label = group.key === '' ? t('folder.uncategorized') : group.key
          const bodyId = `dshq-folder-body-${groupIndex}`
          return h('div', { key: `folder:${group.key}`, className: `dshq-folder${collapsed ? ' is-collapsed' : ''}` },
            h('button', {
              type: 'button',
              className: `dshq-folder-head${active ? ' is-active' : ''}`,
              onClick: () => setCollapsedFolders((previous) => toggleCollapsedFolder(previous, group.key)),
              'aria-expanded': !collapsed,
              'aria-controls': bodyId,
              title: `${collapsed ? t('folder.expand') : t('folder.collapse')} ${label}`,
            },
            h('span', { className: 'dshq-folder-chevron' },
              h(ChevronIcon, { direction: collapsed ? 'right' : 'down', size: 12 })),
            h('span', { className: 'dshq-folder-name' }, h(MathText, { text: label, t, inline: true })),
            h('span', { className: 'dshq-folder-count' }, `${group.done}/${group.total}`),
            active ? h('span', { className: 'dshq-folder-dot', 'aria-hidden': true }) : null),
            h('div', { id: bodyId, className: 'dshq-folder-body', hidden: collapsed },
              group.decks.map(renderDeckRow)))
        }),
        h('div', { className: 'dshq-rail-hint' }, t('rail.hint')))

      const notebookMain = h('main', { className: 'dshq-main', ref: mainRef },
        h(NotebookMain, {
          rows,
          filter,
          setFilter,
          counts,
          t,
          onBack: () => setView('practice'),
          onView: (row) => openRow(row, false),
          onRedo: (row) => openRow(row, true),
          onToggle: toggleMastered,
          onRemove: removeMistake,
        }))

      const pagerEntries = queue
        ? queueItems.map((item) => {
          const resolved = resolveQueueItem(decks, item)
          return {
            key: mistakeKey(item.deckId, item.qid),
            question: resolved ? resolved.question : null,
            value: resolved ? answers[resolved.deck.id]?.[item.qid] : undefined,
          }
        })
        : currentDeck.questions.map((item) => ({ key: item.id, question: item, value: deckAnswers[item.id] }))

      const practiceMain = h('main', { className: 'dshq-main', ref: mainRef },
        h('div', { className: 'dshq-main-inner' },
          queue
            ? h('div', { className: 'dshq-review-bar' },
              h('span', { className: 'dshq-review-title' },
                h(NotebookIcon, { size: 14 }),
                `${t('review.title')} · ${t('review.progress', { n: displayIndex + 1, m: displayTotal })}`),
              h('span', { className: 'dshq-hint' }, t('review.autoMaster')),
              h('button', { type: 'button', className: 'dshq-button', onClick: exitReview }, t('review.exit')))
            : null,
          h('div', {
            className: 'dshq-progress', role: 'progressbar',
            'aria-valuenow': answeredCount, 'aria-valuemin': 0, 'aria-valuemax': displayTotal,
          },
          h('div', {
            className: 'dshq-progress-fill',
            style: { width: `${displayTotal > 0 ? Math.round((answeredCount / displayTotal) * 100) : 0}%` },
          })),
          question
            ? h('div', { className: 'dshq-question-card' },
              h('div', { className: 'dshq-qhead' },
                h('span', { className: 'dshq-qindex' }, t('quiz.index', { n: displayIndex + 1 })),
                h('span', { className: 'dshq-qof' }, t('quiz.of', { m: displayTotal })),
                question.level
                  ? h('div', { className: 'dshq-tag' }, h(MathText, { text: question.level, t, inline: true }))
                  : null,
                multi
                  ? h('div', { className: 'dshq-tag is-multi' }, t('quiz.multi'))
                  : null,
                question.topic
                  ? h('div', { className: 'dshq-topic' }, h(MathText, { text: question.topic, t, inline: true }))
                  : null,
                queue && practiceDeck
                  ? h('div', { className: 'dshq-mistake-deck' }, h(MathText, { text: practiceDeck.title, t, inline: true }))
                  : null),
              h('div', { className: 'dshq-stem' }, h(MathText, { text: question.prompt, t })),
              Array.isArray(question.inputs) && question.inputs.length > 0
                ? h(Inputs, { inputs: question.inputs, t })
                : null,
              question.conditions
                ? h('div', { className: 'dshq-conditions' },
                  h('span', { className: 'dshq-cond-label' }, t('quiz.conditions')),
                  h('div', { className: 'dshq-cond-value' }, h(MathText, { text: question.conditions, t })))
                : null,
              h(ConfidencePicker, {
                value: confidence,
                onChange: setConfidence,
                disabled: picked !== null,
                t,
              }),
              h('div', { className: 'dshq-options' }, question.options.map((option, index) => h(OptionButton, {
                key: index,
                option,
                index,
                state: optionState(question, picked, index),
                selected: multi && picked === null && draftPicks.includes(index),
                multi,
                disabled: picked !== null,
                onPick: pick,
                t,
              }))),
              multi && picked === null
                ? h('div', { className: 'dshq-submit-row' },
                  h('span', { className: 'dshq-hint' }, t('quiz.multiHint', { n: draftPicks.length })),
                  h('button', {
                    type: 'button',
                    className: 'dshq-button is-primary',
                    disabled: draftPicks.length < 2,
                    onClick: submitPicks,
                  }, t('quiz.submit')))
                : null,
              allDone
                ? h('div', { className: 'dshq-summary' },
                  h('span', null, queue
                    ? t('review.done', { c: correctCount, n: displayTotal })
                    : t('quiz.summary', { c: correctCount, n: displayTotal, p: accuracy })),
                  h('div', { className: 'dshq-summary-actions' },
                    queue ? h('button', { type: 'button', className: 'dshq-button', onClick: exitReview }, t('review.exit')) : null,
                    queue && counts.openResolved > 0
                      ? h('button', { type: 'button', className: 'dshq-button', onClick: startReview }, t('review.again'))
                      : null,
                    !queue ? h('button', { type: 'button', className: 'dshq-button', onClick: resetDeck }, t('quiz.reset')) : null))
                : null)
            : h('div', { className: 'dshq-card' },
              h('p', { className: 'dshq-step-body', style: { margin: 0 } }, t('mistakes.missingDeck')),
              queue ? h('button', { type: 'button', className: 'dshq-button', style: { marginTop: '10px' }, onClick: skipQueue }, t('review.skip')) : null),
          question
            ? h('div', { className: 'dshq-pager' },
              h('button', {
                type: 'button', className: 'dshq-button', onClick: () => navigateTo(displayIndex - 1), disabled: displayIndex <= 0,
              }, h(ChevronIcon, { direction: 'left' }), t('quiz.prev')),
              h('div', { className: 'dshq-dots' }, pagerEntries.map((entry, index) => {
                const dotClass = ['dshq-dot']
                if (index === displayIndex) dotClass.push('is-current')
                if (entry.value !== undefined) dotClass.push(entry.question && isCorrectAnswer(entry.question, entry.value) ? 'is-good' : 'is-bad')
                return h('button', {
                  key: entry.key,
                  type: 'button',
                  className: dotClass.join(' '),
                  onClick: () => navigateTo(index),
                  'aria-label': t('quiz.index', { n: index + 1 }),
                  'aria-current': index === displayIndex ? 'step' : undefined,
                }, index + 1)
              })),
              h('button', {
                type: 'button', className: 'dshq-button', onClick: () => navigateTo(displayIndex + 1), disabled: displayIndex >= displayTotal - 1,
              }, t('quiz.next'), h(ChevronIcon, { direction: 'right' })))
            : null))

      const main = view === 'analytics'
        ? analyticsMain
        : view === 'mistakes' ? notebookMain : practiceMain

      const aside = view === 'analytics'
        ? analyticsAside
        : view === 'mistakes'
          ? h('aside', { className: 'dshq-aside', ref: asideRef },
            h('div', { className: 'dshq-aside-head' },
              h('div', { className: 'dshq-section-title', style: { margin: 0 } }, t('app.notebook'))),
            h(NotebookAside, {
              counts,
              t,
              onReviewAll: startReview,
              onClearMastered: clearMastered,
            }))
          : h('aside', { className: 'dshq-aside', ref: asideRef },
          h('div', { className: 'dshq-aside-head' },
            h('div', { className: 'dshq-tabs', role: 'tablist' },
              h('button', {
                type: 'button', role: 'tab', 'aria-selected': tab === 'quiz',
                className: `dshq-tab${tab === 'quiz' ? ' is-active' : ''}`,
                onClick: () => setTab('quiz'),
              }, t('quiz.asideTab')),
              h('button', {
                type: 'button', role: 'tab', 'aria-selected': tab === 'notes',
                className: `dshq-tab${tab === 'notes' ? ' is-active' : ''}`,
                onClick: () => setTab('notes'),
              }, t('quiz.notesTab')))),
          h('div', { className: 'dshq-aside-body' },
            tab === 'notes'
              ? h(Notes, { notes: practiceDeck ? practiceDeck.notes : [], t })
              : question
                ? h(Solution, { question, picked, t, onRetry: retryQuestion })
                : h('div', { className: 'dshq-card' }, t('mistakes.missingDeck')),
            h('div', { className: 'dshq-kbd-hint' },
              h('span', { className: 'dshq-hint' }, t(multi ? 'quiz.keyboardHintMulti' : 'quiz.keyboardHint')))))

      // Host diagnostics and failed refreshes/deletes are visible, not a
      // hover-only chip: one alert region with a retry action.
      const problemLines = [
        ...(actionError ? [actionError] : []),
        ...snapshot.errors,
      ].filter((line) => typeof line === 'string' && line !== '')
      const alertBanner = problemLines.length > 0
        ? h('div', { className: 'dshq-alert', role: 'alert', 'aria-live': 'assertive' },
          h('div', { className: 'dshq-alert-body' },
            h('strong', { className: 'dshq-alert-title' }, t('refresh.failed')),
            problemLines.slice(0, 3).map((line, index) => h('div', {
              key: `e${index}`, className: 'dshq-alert-line',
            }, line)),
            problemLines.length > 3
              ? h('div', { className: 'dshq-alert-line' }, `…+${problemLines.length - 3}`)
              : null),
          h('button', {
            type: 'button', className: 'dshq-button', onClick: refresh, disabled: refreshing,
          }, t('refresh.retry')))
        : null

      // History storage warnings stay visible outside the dashboard too, but
      // the dashboard already renders the same props, so avoid duplicating them.
      const historyAlert = historyError && view !== 'analytics'
        ? h('div', { className: 'dshq-alert', role: 'alert', 'aria-live': 'assertive' },
          h('div', { className: 'dshq-alert-body' },
            h('strong', { className: 'dshq-alert-title' }, t('app.analytics')),
            h('div', { className: 'dshq-alert-line' }, historyError)))
        : null
      const historyStatus = historyNotice && view !== 'analytics'
        ? h('div', { className: 'dshq-refresh-status', role: 'status', 'aria-live': 'polite' }, historyNotice)
        : null

      // Honest refresh feedback: totals + what changed since the previous load.
      const refreshStatus = refreshReport
        ? h('div', { className: 'dshq-refresh-status', role: 'status', 'aria-live': 'polite' },
          refreshReport.changed === 0
            ? `${t('refresh.noChange')} · ${t('refresh.lastAt', { time: formatTime(refreshReport.at) })}`
            : [
              t('refresh.result', { total: refreshReport.total }),
              refreshReport.added.length > 0 ? t('refresh.added', { n: refreshReport.added.length }) : null,
              refreshReport.updated.length > 0 ? t('refresh.updated', { n: refreshReport.updated.length }) : null,
              refreshReport.removed.length > 0 ? t('refresh.removed', { n: refreshReport.removed.length }) : null,
              t('refresh.lastAt', { time: formatTime(refreshReport.at) }),
            ].filter(Boolean).join(' · '))
        : null

      return h('div', { className: 'dshq-page' }, header, alertBanner, historyAlert, historyStatus, refreshStatus,
        h('div', { className: 'dshq-layout' }, rail, main, aside))
    }

