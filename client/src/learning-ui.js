/**
 * @module learning-ui
 * v1.2 learning surfaces: the confidence picker shown inside a question card,
 * the learning dashboard (overview, topic performance, misconception review,
 * learning history, copy/clear actions), the matching aside, and the tiny stats
 * icon used by the rail and header.
 *
 * All storage access lives in history.js and all metric math in analytics.js;
 * these components only render the normalized attempts they are handed.
 *
 * Provides: StatsIcon, ConfidencePicker, LearningDashboard, LearningAside.
 * Requires: h + React hooks (factory prologue); MathText/CheckIcon/CrossIcon/
 * ChevronIcon (components.js); formatTime/lettersFor (state.js); statBox
 * (notebook.js); filterAttemptsByPeriod/summarizeAttempts/groupAttemptsByTopic/
 * sortTopicsByWeakness/sortTopicsByRecentError/summarizeMisconceptions/
 * formatPercent/buildLearningSummary/detectLanguage (analytics.js).
 */

    function StatsIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: false,
      },
      h('path', {
        d: 'M3 20h18', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M7 20v-6M12 20V6M17 20v-9',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round',
      }))
    }

    /**
     * Optional pre-answer confidence mark.  Native radios inside a fieldset;
     * the fieldset is disabled once the question is answered so the recorded
     * mark cannot drift after the fact.  Nothing is preselected.
     */
    function ConfidencePicker({ value, onChange, disabled, t }) {
      const levels = [1, 2, 3, 4]
      const selected = Number.isInteger(value) && value >= 1 && value <= 4 ? value : null
      const isDisabled = Boolean(disabled)
      return h('fieldset', {
        className: `dshq-confidence${isDisabled ? ' is-disabled' : ''}`,
        disabled: isDisabled,
      },
      h('legend', { className: 'dshq-confidence-legend' },
        h('span', { className: 'dshq-confidence-label' }, t('confidence.label')),
        h('span', { className: 'dshq-confidence-hint' }, t('confidence.hint'))),
      h('div', { className: 'dshq-confidence-options' }, levels.map((level) => h('label', {
        key: level,
        className: `dshq-confidence-option${selected === level ? ' is-selected' : ''}`,
      },
      h('input', {
        type: 'radio',
        name: 'dshq-confidence',
        value: String(level),
        checked: selected === level,
        onChange: () => {
          if (!isDisabled && typeof onChange === 'function') onChange(level)
        },
      }),
      h('span', { className: 'dshq-confidence-text' }, t(`confidence.${level}`))))),
      isDisabled
        ? h('div', { className: 'dshq-confidence-locked' }, t('confidence.locked'))
        : null)
    }

    /** A non-empty string, or the given fallback. */
    function learningTextOr(value, fallback) {
      return typeof value === 'string' && value.trim() !== '' ? value : fallback
    }

    /** Extract a human-readable message without relying on realm-bound Error. */
    function learningErrorMessage(error) {
      if (error !== null && typeof error === 'object' && typeof error.message === 'string') return error.message
      return typeof error === 'string' ? error : ''
    }

    /** Ratios from analytics are 0..1 or null; a zero denominator means "—". */
    function learningRatioText(value, sampleCount) {
      const zeroSample = Number.isFinite(sampleCount) && sampleCount <= 0
      return formatPercent(zeroSample ? null : value)
    }

    function learningSampleLabel(count, t) {
      return Number.isFinite(count) ? t('analytics.samples', { n: count }) : null
    }

    /** Same shape as notebook.js `statBox`, with an optional sample line. */
    function learningStat(key, value, label, sublabel, kind) {
      return h('div', { key, className: `dshq-stat${kind ? ` is-${kind}` : ''}` },
        h('div', { className: 'dshq-stat-value' }, String(value)),
        h('div', { className: 'dshq-stat-label' }, label),
        sublabel ? h('div', { className: 'dshq-stat-sub' }, sublabel) : null)
    }

    function learningMetric(key, label, value) {
      return h('span', { key, className: 'dshq-learning-metric' },
        h('span', { className: 'dshq-learning-metric-label' }, label),
        h('span', { className: 'dshq-learning-metric-value' }, String(value)))
    }

    function learningDeckById(decks, deckId) {
      if (!Array.isArray(decks) || typeof deckId !== 'string') return null
      return decks.find((deck) => deck !== null && typeof deck === 'object' && deck.id === deckId) ?? null
    }

    /** Resolve an attempt to its current deck title, falling back to its id. */
    function learningDeckTitle(attempt, decks) {
      const deck = learningDeckById(decks, attempt.deckId)
      if (deck !== null && typeof deck.title === 'string' && deck.title.trim() !== '') return deck.title
      return typeof attempt.deckId === 'string' ? attempt.deckId : ''
    }

    /** First questionRef that still resolves in the current decks, or null. */
    function learningOpenableRef(questionRefs, decks) {
      if (!Array.isArray(questionRefs) || !Array.isArray(decks)) return null
      for (const ref of questionRefs) {
        if (ref === null || typeof ref !== 'object') continue
        if (typeof ref.deckId !== 'string' || typeof ref.questionId !== 'string') continue
        const deck = learningDeckById(decks, ref.deckId)
        if (deck === null || !Array.isArray(deck.questions)) continue
        const exists = deck.questions.some((question) => question !== null && typeof question === 'object'
          && question.id === ref.questionId)
        if (exists) return { deckId: ref.deckId, questionId: ref.questionId }
      }
      return null
    }

    /** Newest first; ties broken by id descending so the order is stable. */
    function learningCompareAttempts(left, right) {
      const leftAt = Number.isFinite(left.submittedAt) ? left.submittedAt : 0
      const rightAt = Number.isFinite(right.submittedAt) ? right.submittedAt : 0
      if (leftAt !== rightAt) return rightAt - leftAt
      const leftId = typeof left.id === 'string' ? left.id : ''
      const rightId = typeof right.id === 'string' ? right.id : ''
      if (leftId === rightId) return 0
      return leftId < rightId ? 1 : -1
    }

    function learningConfidenceLabel(attempt, t) {
      const level = attempt.confidence
      if (Number.isInteger(level) && level >= 1 && level <= 4) return t(`confidence.${level}`)
      return t('confidence.none')
    }

    function learningModeLabel(attempt, t) {
      const modes = ['practice', 'retry', 'review', 'transfer']
      const mode = modes.includes(attempt.mode) ? attempt.mode : 'practice'
      return t(`analytics.mode.${mode}`)
    }

    /** analytics.js exposes detectLanguage(t); keep a local fallback. */
    function learningLanguage(t) {
      try {
        if (typeof detectLanguage === 'function') {
          const detected = detectLanguage(t)
          if (detected === 'zh' || detected === 'en') return detected
        }
      } catch {
        /* fall through to the title heuristic */
      }
      return /^[\u4e00-\u9fff]/.test(t('analytics.title')) ? 'zh' : 'en'
    }

    /**
     * Copy via the async clipboard API when it exists.  `navigator` is absent in
     * some test hosts and clipboard access can throw synchronously; both call
     * back with false so the dashboard can show the manual-copy preview.
     */
    function learningWriteClipboard(text, done) {
      let clipboard = null
      try {
        if (typeof navigator !== 'undefined' && navigator && navigator.clipboard
          && typeof navigator.clipboard.writeText === 'function') {
          clipboard = navigator.clipboard
        }
      } catch {
        clipboard = null
      }
      if (clipboard === null) {
        done(false)
        return
      }
      try {
        const pending = clipboard.writeText(text)
        if (pending !== null && typeof pending === 'object' && typeof pending.then === 'function') {
          pending.then(() => done(true), () => done(false))
        } else {
          done(true)
        }
      } catch {
        done(false)
      }
    }

    function learningTopicRow(row, t) {
      const subject = learningTextOr(row.subject, t('analytics.untaggedSubject'))
      const topic = learningTextOr(row.topic, t('analytics.untaggedTopic'))
      const key = `topic:${subject}:${topic}`
      return h('div', { key, className: 'dshq-learning-topic-row' },
        h('div', { className: 'dshq-learning-topic-head' },
          h('div', { className: 'dshq-tag' }, h(MathText, { text: subject, t, inline: true })),
          h('div', { className: 'dshq-learning-topic-name' }, h(MathText, { text: topic, t, inline: true }))),
        h('div', { className: 'dshq-learning-metrics' },
          learningMetric('attempts', t('analytics.topic.attempts'), row.totalAttempts),
          learningMetric('unique', t('analytics.topic.uniqueQuestions'), row.uniqueQuestions),
          learningMetric('first', t('analytics.topic.firstAccuracy'), learningRatioText(row.firstAttemptAccuracy, row.firstAttemptCount)),
          learningMetric('accuracy', t('analytics.topic.accuracy'), learningRatioText(row.accuracy, row.totalAttempts)),
          learningMetric('last', t('analytics.topic.lastPracticed'), formatTime(row.lastPracticedAt) || '—')))
    }

    function learningMisconceptionRow(entry, index, decks, t, onOpenQuestion) {
      const fallbackLabel = learningTextOr(entry.id, t('analytics.untaggedTopic'))
      const label = learningTextOr(entry.label, fallbackLabel)
      const openable = learningOpenableRef(entry.questionRefs, decks)
      const tags = [
        learningTextOr(entry.category, '')
          ? h('div', { key: 'category' }, h(MathText, { text: String(entry.category), t, inline: true }))
          : null,
        learningTextOr(entry.knowledgeId, '')
          ? h('div', { key: 'knowledge' }, h(MathText, { text: String(entry.knowledgeId), t, inline: true }))
          : null,
      ].filter(Boolean)
      const key = typeof entry.id === 'string' && entry.id !== '' ? `misconception:${entry.id}` : `misconception:${index}`
      return h('div', { key, className: 'dshq-learning-misconception' },
        h('div', { className: 'dshq-learning-misconception-body' },
          h('div', { className: 'dshq-learning-misconception-label' }, h(MathText, { text: label, t, inline: true })),
          tags.length > 0 ? h('div', { className: 'dshq-learning-misconception-tags' }, tags) : null,
          h('div', { className: 'dshq-learning-misconception-meta' },
            h('span', null, t('analytics.misconceptions.occurrences', { n: entry.occurrences })),
            h('span', null, t('analytics.misconceptions.questions', { n: entry.distinctQuestions })),
            h('span', null, t('analytics.misconceptions.decks', { n: entry.distinctDecks })),
            h('span', null, t('analytics.misconceptions.last', {
              time: formatTime(entry.lastOccurredAt) || '—',
            })))),
        openable !== null && typeof onOpenQuestion === 'function'
          ? h('button', {
            type: 'button',
            className: 'dshq-button',
            onClick: () => onOpenQuestion(openable.deckId, openable.questionId),
          }, t('analytics.misconceptions.open'))
          : null)
    }

    function learningHistoryRow(attempt, index, decks, t) {
      const good = attempt.isCorrect === true
      const deckTitle = learningDeckTitle(attempt, decks)
      const topic = learningTextOr(attempt.topic, t('analytics.untaggedTopic'))
      const selectedLetters = lettersFor(attempt.selected) || '—'
      const correctLetters = lettersFor(attempt.correctAnswers) || '—'
      const attemptNumber = Number.isInteger(attempt.attemptNumber) && attempt.attemptNumber > 0
        ? attempt.attemptNumber
        : null
      const key = typeof attempt.id === 'string' && attempt.id !== '' ? attempt.id : `history-row:${index}`
      return h('div', { key, className: 'dshq-learning-history-row' },
        h('div', { className: 'dshq-learning-history-top' },
          h('span', { className: 'dshq-learning-history-time' }, formatTime(attempt.submittedAt) || '—'),
          deckTitle
            ? h('div', { className: 'dshq-learning-history-deck' },
              h(MathText, { text: deckTitle, t, inline: true }))
            : null,
          h('div', { className: 'dshq-learning-history-topic' },
            h(MathText, { text: topic, t, inline: true })),
          h('span', { className: `dshq-learning-verdict${good ? ' is-good' : ' is-bad'}` },
            good ? h(CheckIcon, { size: 12 }) : h(CrossIcon, { size: 12 }),
            h('span', null, good ? t('analytics.correct') : t('analytics.wrong')))),
        h('div', { className: 'dshq-learning-history-answers' },
          h('span', null, `${t('analytics.history.selected')}: ${selectedLetters}`),
          h('span', null, `${t('analytics.history.answer')}: ${correctLetters}`)),
        h('div', { className: 'dshq-learning-history-meta' },
          h('span', { className: 'dshq-tag' },
            `${t('analytics.history.confidence')} ${learningConfidenceLabel(attempt, t)}`),
          h('span', { className: 'dshq-tag' },
            `${t('analytics.history.mode')} ${learningModeLabel(attempt, t)}`),
          attemptNumber !== null
            ? h('span', null, t('analytics.history.attempt', { n: attemptNumber }))
            : null))
    }

    /**
     * The learning dashboard.  Attempts are already normalized; this component
     * is pure presentation plus local view state (period, sort, pagination,
     * copy/clear status).  It never touches storage itself.
     */
    function LearningDashboard({ attempts, decks, t, historyError, historyNotice, canClear, onBack, onOpenQuestion, onClearHistory }) {
      const now = Date.now()
      const safeAttempts = Array.isArray(attempts) ? attempts : []
      const safeDecks = Array.isArray(decks) ? decks : []
      const [period, setPeriod] = useState('all')
      const [topicSort, setTopicSort] = useState('weakness')
      const [topicLimit, setTopicLimit] = useState(20)
      const [historyLimit, setHistoryLimit] = useState(30)
      const [copyStatus, setCopyStatus] = useState(null)
      const [summaryMarkdown, setSummaryMarkdown] = useState('')
      const [clearStatus, setClearStatus] = useState(null)

      useEffect(() => {
        setTopicLimit(20)
      }, [period, topicSort])

      useEffect(() => {
        setHistoryLimit(30)
      }, [period])

      const filteredRaw = filterAttemptsByPeriod(safeAttempts, period, now)
      const filtered = Array.isArray(filteredRaw) ? filteredRaw : []
      // The period narrows which events are counted, but "first attempt" is
      // still decided from the full local history.  Only first events that
      // fall inside the selected period are counted in it.
      const summary = summarizeAttempts(filtered, { firstSource: safeAttempts })
      const topicBase = groupAttemptsByTopic(filtered, { firstSource: safeAttempts })
      const topicRows = Array.isArray(topicBase) ? topicBase : []
      const topicsRaw = topicSort === 'recent'
        ? sortTopicsByRecentError(topicRows)
        : sortTopicsByWeakness(topicRows)
      const topics = Array.isArray(topicsRaw) ? topicsRaw : []
      const misconceptionsRaw = summarizeMisconceptions(filtered, safeDecks)
      const misconceptions = Array.isArray(misconceptionsRaw) ? misconceptionsRaw : []
      const historyRows = [...filtered].sort(learningCompareAttempts)
      const periodLabel = t(`analytics.period.${period}`)
      const periodNote = t('analytics.periodNote', { period: periodLabel })
      const isEmpty = safeAttempts.length === 0
      // A corrupt/partial store can have zero valid attempts yet still hold
      // data (or a backup) that the user must be able to clear.  The page
      // passes `canClear`; the default keeps the component usable alone.
      const hasStoredData = typeof canClear === 'boolean' ? canClear : !isEmpty

      function settleClear(result) {
        if (result !== null && typeof result === 'object' && result.cancelled === true) return
        if (result !== null && typeof result === 'object' && result.ok === true) {
          setClearStatus({ ok: true })
          return
        }
        const message = result !== null && typeof result === 'object'
          ? learningTextOr(result.message, learningTextOr(result.error, ''))
          : ''
        setClearStatus({ ok: false, message })
      }

      function handleCopy() {
        if (isEmpty) return
        const markdown = buildLearningSummary(safeAttempts, {
          now,
          language: learningLanguage(t),
          decks: safeDecks,
          period,
          periodLabel,
        })
        const text = typeof markdown === 'string' ? markdown : ''
        setSummaryMarkdown(text)
        learningWriteClipboard(text, (ok) => setCopyStatus(ok ? 'ok' : 'error'))
      }

      function handleClear() {
        if (!hasStoredData || typeof onClearHistory !== 'function') return
        let result
        try {
          result = onClearHistory()
        } catch (error) {
          setClearStatus({ ok: false, message: learningErrorMessage(error) })
          return
        }
        if (result !== null && typeof result === 'object' && typeof result.then === 'function') {
          result.then(settleClear, (error) => setClearStatus({
            ok: false,
            message: learningErrorMessage(error),
          }))
          return
        }
        settleClear(result)
      }

      const topbar = h('div', { className: 'dshq-notebook-head' },
        h('div', null,
          h('div', { className: 'dshq-kicker' }, t('analytics.kicker')),
          h('h2', { className: 'dshq-notebook-title' }, t('analytics.title')),
          h('p', { className: 'dshq-notebook-sub' }, t('analytics.sub'))),
        typeof onBack === 'function'
          ? h('button', { type: 'button', className: 'dshq-button', onClick: onBack },
            h(ChevronIcon, { direction: 'left' }), t('analytics.back'))
          : null)

      const warningText = historyError !== null && historyError !== undefined && historyError !== ''
        ? (typeof historyError === 'string' ? historyError : String(historyError))
        : ''
      const noticeText = historyNotice !== null && historyNotice !== undefined && historyNotice !== ''
        ? (typeof historyNotice === 'string' ? historyNotice : String(historyNotice))
        : ''
      const warnings = [
        warningText !== ''
          ? h('p', { key: 'history-error', className: 'dshq-learning-warning', role: 'alert' }, warningText)
          : null,
        noticeText !== ''
          ? h('p', { key: 'history-notice', className: 'dshq-learning-notice', role: 'status' }, noticeText)
          : null,
      ].filter(Boolean)

      const periodButtons = h('div', { className: 'dshq-filters dshq-learning-periods' },
        ['7d', '30d', 'all'].map((key) => h('button', {
          key,
          type: 'button',
          className: `dshq-filter${period === key ? ' is-active' : ''}`,
          'aria-pressed': period === key,
          onClick: () => setPeriod(key),
        }, t(`analytics.period.${key}`))))

      const emptyState = h('div', { className: 'dshq-empty' },
        h(StatsIcon, { size: 26 }),
        h('h2', null, t('analytics.empty')),
        h('p', null, t('analytics.emptyHint')),
        typeof onBack === 'function'
          ? h('button', { type: 'button', className: 'dshq-button', onClick: onBack },
            h(ChevronIcon, { direction: 'left' }), t('analytics.back'))
          : null)

      const overview = h('section', { className: 'dshq-learning-section', 'aria-label': t('analytics.overview') },
        h('div', { className: 'dshq-learning-section-head' },
          h('h3', { className: 'dshq-learning-section-title' }, t('analytics.overview')),
          h('span', { className: 'dshq-learning-period' }, periodNote)),
        h('div', { className: 'dshq-learning-stats' },
          learningStat('attempts', summary.totalAttempts, t('analytics.attempts')),
          learningStat('unique', summary.uniqueQuestions, t('analytics.uniqueQuestions')),
          learningStat('overall', learningRatioText(summary.overallAccuracy, summary.totalAttempts),
            t('analytics.overallAccuracy'), learningSampleLabel(summary.totalAttempts, t)),
          learningStat('first', learningRatioText(summary.firstAttemptAccuracy, summary.firstAttemptCount),
            t('analytics.firstAccuracy'), learningSampleLabel(summary.firstAttemptCount, t)),
          learningStat('retry', learningRatioText(summary.retryAccuracy, summary.retryAttempts),
            t('analytics.retryAccuracy'), learningSampleLabel(summary.retryAttempts, t)),
          learningStat('review', learningRatioText(summary.reviewAccuracy, summary.reviewAttempts),
            t('analytics.reviewAccuracy'), learningSampleLabel(summary.reviewAttempts, t)),
          learningStat('hce', summary.highConfidenceErrors, t('analytics.highConfidenceErrors')),
          learningStat('hce-rate', learningRatioText(summary.highConfidenceErrorRate, summary.highConfidenceAttempts),
            t('analytics.highConfidenceRate'), learningSampleLabel(summary.highConfidenceAttempts, t))),
        h('p', { className: 'dshq-learning-section-note' }, t('analytics.firstHint')))

      const topicSection = h('section', { className: 'dshq-learning-section', 'aria-label': t('analytics.topics') },
        h('div', { className: 'dshq-learning-section-head' },
          h('h3', { className: 'dshq-learning-section-title' }, t('analytics.topics')),
          h('div', { className: 'dshq-filters' },
            h('button', {
              type: 'button',
              className: `dshq-filter${topicSort === 'weakness' ? ' is-active' : ''}`,
              'aria-pressed': topicSort === 'weakness',
              onClick: () => setTopicSort('weakness'),
            }, t('analytics.sort.weakness')),
            h('button', {
              type: 'button',
              className: `dshq-filter${topicSort === 'recent' ? ' is-active' : ''}`,
              'aria-pressed': topicSort === 'recent',
              onClick: () => setTopicSort('recent'),
            }, t('analytics.sort.recent')))),
        topics.length === 0
          ? h('p', { className: 'dshq-learning-empty-note' }, t('analytics.topics.empty'))
          : h('div', { className: 'dshq-learning-list' },
            topics.slice(0, topicLimit).map((row) => learningTopicRow(row, t))),
        topics.length > topicLimit
          ? h('div', { className: 'dshq-learning-more' },
            h('button', {
              type: 'button',
              className: 'dshq-button',
              onClick: () => setTopicLimit((previous) => previous + 20),
            }, t('analytics.loadMore')))
          : null)

      const misconceptionSection = h('section', {
        className: 'dshq-learning-section', 'aria-label': t('analytics.misconceptions'),
      },
      h('div', { className: 'dshq-learning-section-head' },
        h('h3', { className: 'dshq-learning-section-title' }, t('analytics.misconceptions'))),
      misconceptions.length === 0
        ? h('div', { className: 'dshq-learning-empty-note' },
          h('div', null, t('analytics.misconceptions.empty')),
          h('div', { className: 'dshq-hint' }, t('analytics.misconceptions.emptyHint')))
        : h('div', { className: 'dshq-learning-list' },
          misconceptions.map((entry, index) => learningMisconceptionRow(entry, index, safeDecks, t, onOpenQuestion))))

      const historySection = h('section', { className: 'dshq-learning-section', 'aria-label': t('analytics.history') },
        h('div', { className: 'dshq-learning-section-head' },
          h('h3', { className: 'dshq-learning-section-title' }, t('analytics.history'))),
        historyRows.length === 0
          ? h('div', { className: 'dshq-learning-empty-note' },
            h('div', null, t('analytics.history.empty')),
            h('div', { className: 'dshq-hint' }, t('analytics.history.emptyHint')))
          : h('div', { className: 'dshq-learning-list' },
            historyRows.slice(0, historyLimit).map((attempt, index) => learningHistoryRow(attempt, index, safeDecks, t))),
        historyRows.length > 30
          ? h('div', { className: 'dshq-learning-more' },
            h('span', null, t('analytics.history.showing', {
              shown: Math.min(historyLimit, historyRows.length),
              total: historyRows.length,
            })),
            historyRows.length > historyLimit
              ? h('button', {
                type: 'button',
                className: 'dshq-button',
                onClick: () => setHistoryLimit((previous) => previous + 30),
              }, t('analytics.loadMore'))
              : null)
          : null)

      const actions = h('div', { className: 'dshq-learning-section' },
        h('div', { className: 'dshq-learning-actions' },
          h('button', {
            type: 'button',
            className: 'dshq-button is-primary',
            disabled: isEmpty,
            onClick: handleCopy,
          }, t('analytics.copy')),
          h('button', {
            type: 'button',
            className: 'dshq-button',
            disabled: !hasStoredData,
            onClick: handleClear,
          }, t('analytics.clearHistory', { n: safeAttempts.length }))),
        copyStatus === 'ok'
          ? h('p', { className: 'dshq-learning-status is-ok', role: 'status' }, t('analytics.copyDone'))
          : null,
        copyStatus === 'error'
          ? h('p', { className: 'dshq-learning-status is-error', role: 'alert' }, t('analytics.copyFailed'))
          : null,
        copyStatus === 'error'
          ? h('pre', { className: 'dshq-summary-preview', tabIndex: 0, readOnly: true }, summaryMarkdown)
          : null,
        clearStatus !== null && clearStatus.ok === true
          ? h('p', { className: 'dshq-learning-status is-ok', role: 'status' }, t('analytics.cleared'))
          : null,
        clearStatus !== null && clearStatus.ok !== true
          ? h('p', { className: 'dshq-learning-status is-error', role: 'alert' },
            clearStatus.message
              ? t('analytics.historyClearFailed', { message: clearStatus.message })
              : t('analytics.clearFailed'))
          : null)

      const footnotes = h('div', { className: 'dshq-learning-footnotes' },
        h('p', { className: 'dshq-learning-footnote' }, t('analytics.historyLimit')))

      return h('div', { className: 'dshq-notebook dshq-learning' },
        topbar,
        warnings,
        periodButtons,
        isEmpty
          ? emptyState
          : h(React.Fragment, null, overview, topicSection, misconceptionSection, historySection),
        actions,
        footnotes)
    }

    /**
     * The aside shown while the learning dashboard is open.  It mirrors the
     * notebook aside's card layout and deliberately has no copy/clear actions.
     */
    function LearningAside({ attempts, t }) {
      const safeAttempts = Array.isArray(attempts) ? attempts : []
      const summary = summarizeAttempts(safeAttempts)
      return h('div', { className: 'dshq-aside-body' },
        h('div', { className: 'dshq-card' },
          h('div', { className: 'dshq-section-title' }, t('analytics.asideTitle')),
          h('p', { className: 'dshq-hint', style: { margin: '0 0 8px' } }, t('analytics.asideAllTime')),
          h('div', { className: 'dshq-mistake-stats' },
            statBox('attempts', summary.totalAttempts, t('analytics.attempts')),
            statBox('first', learningRatioText(summary.firstAttemptAccuracy, summary.firstAttemptCount),
              t('analytics.firstAccuracyAll')),
            statBox('hce', summary.highConfidenceErrors, t('analytics.highConfidenceErrors'))),
          h('p', { className: 'dshq-hint', style: { margin: '8px 0 0' } }, t('analytics.asideExplain')),
          h('p', { className: 'dshq-hint', style: { margin: '6px 0 0' } }, t('analytics.privacyNote'))))
    }
