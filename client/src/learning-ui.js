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
 * (notebook.js); buildQuizDashboardView/buildQuizOverview/formatPercent/
 * buildLearningSummary/detectLanguage (analytics.js); buildVariantGenerationRequest
 * (diagnosis.js) for the per-row targeted verification request.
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

    /** Optional feedback about a submitted question, separate from grading. */
    function ItemFeedback({ t, rating, onRate }) {
      return h('fieldset', { className: 'dshq-feedback' },
        h('legend', null, t('quality.prompt')),
        h('div', { className: 'dshq-learning-actions' },
          ['clear', 'unclear', 'incorrect', 'ambiguous'].map(value => h('button', {
            key: value, type: 'button', className: 'dshq-button',
            'aria-pressed': rating === value,
            onClick: () => { if (value !== rating) onRate(value) },
          }, t('quality.' + value))),
          h('button', {
            type: 'button', className: 'dshq-button', disabled: !rating,
            onClick: () => onRate('reset'),
          }, t('quality.reset'))),
        h('p', { className: 'dshq-learning-section-note' }, t('quality.local')))
    }

    function learningPage(rows, page, setPage, t) {
      const pageSize = 5
      const pages = Math.ceil(rows.length / pageSize)
      const current = Math.max(0, Math.min(page, pages - 1))
      const shown = rows.slice(current * pageSize, (current + 1) * pageSize)
      const pager = pages > 1 ? h('div', { className: 'dshq-learning-more' },
          h('button', { type: 'button', className: 'dshq-button', disabled: current === 0,
            onClick: () => setPage(current - 1) }, t('review.prev')),
          h('span', { role: 'status' }, t('review.page', { n: current + 1, total: pages })),
          h('button', { type: 'button', className: 'dshq-button', disabled: current + 1 >= pages,
            onClick: () => setPage(current + 1) }, t('review.more'))) : null
      return { shown, pager }
    }

    // Only show the largest repeated count. Revealing the distractor text
    // or option index here would give away answers on a subsequent retry.
    function ItemQualityPanel({ t, quality }) {
      const [page, setPage] = useState(0)
      const { flaggedCount, ratedCount } = quality
      const rows = useMemo(() => quality.rows.filter(row => row.attemptCount || row.rating), [quality])
      const { shown, pager } = learningPage(rows, page, setPage, t)
      return h('details', { className: 'dshq-quality' },
        h('summary', null, t('quality.title'), ' · ',
          t('quality.counts', { rated: ratedCount, flagged: flaggedCount })),
        h('p', { className: 'dshq-learning-section-note' }, t('quality.limits')),
        rows.length === 0 ? h('p', { className: 'dshq-learning-empty-note' }, t('quality.empty')) :
          h('ul', null, shown.map(row => h('li', { key: JSON.stringify([row.deckId, row.number]) },
            h('div', { className: 'dshq-quality-head' },
              h(MathText, { text: row.deckTitle || row.deckId, t, inline: true }),
              h('span', null, t('quality.question', { n: row.number })),
              h('span', { className: 'dshq-tag' }, t('quality.' + (row.rating || 'unrated')))),
            h('div', null, t('quality.attempts', {
              total: row.attemptCount, independent: row.independentCount, correct: row.correctCount,
            })),
            row.flags.includes('repeated-distractor')
              ? h('div', { className: 'dshq-quality-repeat' }, t('quality.repeated', {
                n: Math.max(...row.distractors.map(item => item.count)),
              })) : null))),
        pager)
    }

    // Search and pagination never replay history. Only the selector chooses
    // eligible questions. Keep question contents out of the navigation UI.
    function KnowledgeMap({ graph, questions, onOpenQuestion, t }) {
      const [query, setQuery] = useState('')
      const [page, setPage] = useState(0)
      const [issuesOnly, setIssuesOnly] = useState(false)
      const { rows, issueCount } = graph
      const names = useMemo(() => new Map(rows.map(row => [
        row.id, row.label ? row.label + ' (' + row.id + ')' : row.id,
      ])), [rows])
      const candidates = useMemo(() => new Map(questions.map(item => [item.knowledgeId, item])), [questions])
      const term = query.trim().toLowerCase()
      const matches = useMemo(() => rows.filter(row =>
        (!issuesOnly || row.issues.length) && names.get(row.id).toLowerCase().includes(term)),
      [rows, names, issuesOnly, term])
      const { shown, pager } = learningPage(matches, page, setPage, t)

      function links(ids) {
        if (!ids.length) return t('map.none')
        const list = ids.map(id => names.get(id) || id).join(' · ')
        if (ids.length <= 5) return list
        return h('details', null,
          h('summary', null, t('map.expand', { n: ids.length })), list)
      }

      function start(id, prerequisite) {
        const item = candidates.get(id)
        if (!item || typeof onOpenQuestion !== 'function') return null
        return h('button', {
          type: 'button', className: 'dshq-button' + (prerequisite ? ' is-primary' : ''),
          onClick: () => onOpenQuestion(item.deckId, item.questionId),
        }, t(prerequisite ? 'map.practiceFirst' : 'map.practice'), ' ', names.get(id) || id)
      }

      return h('details', { className: 'dshq-map' },
        h('summary', null, t('map.title'), ' · ', t('map.counts', { n: rows.length, issues: issueCount })),
        h('p', { className: 'dshq-learning-section-note' }, t('map.limit')),
        h(QuizDiagram, { rows, t }),
        h('div', { className: 'dshq-map-tools' },
          h('label', null, t('map.search'),
            h('input', { type: 'search', value: query,
              onChange: event => { setQuery(event.target.value); setPage(0) } })),
          h('label', null, h('input', { type: 'checkbox', checked: issuesOnly,
            onChange: event => { setIssuesOnly(event.target.checked); setPage(0) } }), t('map.issuesOnly'))),
        !shown.length ? h('p', { role: 'status' }, t('map.empty')) :
          h('ul', null, shown.map(row => h('li', { key: row.id },
            h('strong', null, names.get(row.id)),
            row.issues.length ? h('div', { className: 'dshq-map-issues' },
              row.issues.map(issue => t('map.issue.' + issue)).join(' · ')) : null,
            h('dl', null,
              h('dt', null, t('map.prerequisites')), h('dd', null, links(row.prerequisites)),
              h('dt', null, t('map.dependents')), h('dd', null, links(row.dependents))),
            !candidates.has(row.id) ? h('span', null, t('map.noQuestion')) : null,
            h('div', { className: 'dshq-learning-actions' },
              row.nextId ? start(row.nextId, true) : null, start(row.id, false))))),
        pager)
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

    const LEARNING_DIAGNOSIS_STATES = ['suspected', 'repeated', 'needs_verification', 'improving', 'needs_reassessment']
    const LEARNING_DIAGNOSIS_EVIDENCE_TYPES = ['supporting', 'counterevidence', 'inconclusive']
    const LEARNING_DIAGNOSIS_VARIANT_TYPES = ['original', 'parameter', 'structural', 'counterexample', 'inverse', 'transfer']
    const LEARNING_DIAGNOSIS_RELATIONS = ['same_misconception', 'same_family', 'shared_knowledge']
    const LEARNING_DIAGNOSIS_EVIDENCE_LIMIT = 20
    const LEARNING_DIAGNOSIS_LIST_LIMIT = 10

    function learningDiagnosisArray(value) {
      return Array.isArray(value) ? value : []
    }

    function learningDiagnosisCount(value, fallback = 0) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.floor(value)
      return fallback
    }

    function learningDiagnosisSupportingCount(target) {
      if (target === null || typeof target !== 'object') return 0
      if (typeof target.supportingEvidenceCount === 'number' && Number.isFinite(target.supportingEvidenceCount)) {
        return Math.max(0, Math.floor(target.supportingEvidenceCount))
      }
      if (typeof target.occurrences === 'number' && Number.isFinite(target.occurrences)) {
        return Math.max(0, Math.floor(target.occurrences))
      }
      let count = 0
      for (const record of learningDiagnosisArray(target.evidence)) {
        if (record !== null && typeof record === 'object' && record.evidenceType === 'supporting') count++
      }
      return count
    }

    function learningDiagnosisStateKey(value) {
      return LEARNING_DIAGNOSIS_STATES.includes(value) ? value : 'unknown'
    }

    function learningDiagnosisStateLabel(value, t) {
      return t(`analytics.diagnosis.state.${learningDiagnosisStateKey(value)}`)
    }

    function learningDiagnosisEvidenceTypeLabel(value, t) {
      const type = LEARNING_DIAGNOSIS_EVIDENCE_TYPES.includes(value) ? value : 'unknown'
      return t(`analytics.diagnosis.evidenceType.${type}`)
    }

    function learningDiagnosisVariantLabel(value, t) {
      const type = LEARNING_DIAGNOSIS_VARIANT_TYPES.includes(value) ? value : 'unknown'
      return t(`analytics.diagnosis.variantType.${type}`)
    }

    function learningDiagnosisRelationLabel(value, t) {
      const relation = LEARNING_DIAGNOSIS_RELATIONS.includes(value) ? value : 'unknown'
      return t(`analytics.diagnosis.relation.${relation}`)
    }

    function learningDiagnosisConfidenceLabel(value, t) {
      return Number.isInteger(value) && value >= 1 && value <= 4 ? t(`confidence.${value}`) : t('confidence.none')
    }

    function learningDiagnosisModeLabel(value, t) {
      const modes = ['practice', 'retry', 'review', 'transfer']
      return modes.includes(value) ? t(`analytics.mode.${value}`) : t('analytics.diagnosis.unknownValue')
    }

    function learningDiagnosisReasonLabel(value, t) {
      const keys = {
        'retry': 'retry',
        'explanation-viewed': 'explanationViewed',
        'same-question': 'sameQuestion',
        'not-independent': 'notIndependent',
        'repeated-verification': 'repeatedVerification',
        'verification-incorrect': 'verificationIncorrect',
      }
      const key = typeof value === 'string' && Object.prototype.hasOwnProperty.call(keys, value)
        ? keys[value]
        : null
      return key === null ? null : t(`analytics.diagnosis.reason.${key}`)
    }

    function learningDiagnosisQuestion(deckId, questionId, questionVersion, decks) {
      const deck = learningDeckById(decks, deckId)
      if (deck === null || typeof questionId !== 'string') {
        return { available: false, deck: null, question: null, deckId, questionId, questionVersion }
      }
      const questions = Array.isArray(deck.questions) ? deck.questions : []
      const question = questions.find((item) => item !== null && typeof item === 'object' && item.id === questionId) ?? null
      return {
        available: question !== null,
        deck,
        question,
        deckId,
        questionId,
        questionVersion,
      }
    }

    function learningDiagnosisDeckTitle(deck) {
      return deck !== null && deck !== undefined && typeof deck.title === 'string' && deck.title.trim() !== ''
        ? deck.title
        : ''
    }

    function learningDiagnosisRefText(deckId, questionId, questionVersion) {
      const parts = []
      for (const value of [deckId, questionId, questionVersion]) {
        if (typeof value === 'string' && value !== '') parts.push(value)
      }
      return parts.join(' / ')
    }

    function learningDiagnosisQuestionLine(identity, decks, t) {
      const ref = identity !== null && typeof identity === 'object' ? identity : {}
      const resolved = learningDiagnosisQuestion(ref.deckId, ref.questionId, ref.questionVersion, decks)
      const refText = learningDiagnosisRefText(ref.deckId, ref.questionId, ref.questionVersion)
      const title = resolved.available ? learningDiagnosisDeckTitle(resolved.deck) : ''
      if (title !== '') {
        return h('div', { className: 'dshq-learning-diagnosis-question' },
          h(MathText, { text: title, t, inline: true }),
          h('span', null, ` · ${refText}`))
      }
      return h('div', { className: 'dshq-learning-diagnosis-question' },
        h('span', null, refText !== '' ? refText : '—'),
        resolved.available
          ? null
          : h('span', { className: 'dshq-learning-diagnosis-unavailable' }, t('analytics.diagnosis.evidence.unresolved')))
    }

    function learningDiagnosisEvidenceItem(record, index, decks, t) {
      const item = record !== null && typeof record === 'object' ? record : {}
      const identity = item.questionIdentity !== null && typeof item.questionIdentity === 'object'
        ? item.questionIdentity
        : {}
      const type = LEARNING_DIAGNOSIS_EVIDENCE_TYPES.includes(item.evidenceType) ? item.evidenceType : 'unknown'
      const eventId = learningTextOr(item.eventId, '')
      const options = lettersFor(item.optionIndexes)
      const explanation = t(`analytics.diagnosis.flag.${item.explanationViewedBefore === true ? 'yes' : 'no'}`)
      const reason = learningDiagnosisReasonLabel(item.reason, t)
      const key = eventId !== '' ? `evidence:${eventId}:${index}` : `evidence:${index}`
      return h('li', { key, className: 'dshq-learning-diagnosis-evidence' },
        h('div', { className: 'dshq-learning-diagnosis-evidence-head' },
          h('span', { className: `dshq-learning-diagnosis-type is-${type}` },
            learningDiagnosisEvidenceTypeLabel(item.evidenceType, t)),
          h('span', { className: 'dshq-learning-diagnosis-time' }, formatTime(item.timestamp) || '—'),
          eventId !== ''
            ? h('span', { className: 'dshq-learning-diagnosis-event' },
              t('analytics.diagnosis.evidence.event', { id: eventId }))
            : null),
        learningDiagnosisQuestionLine(identity, decks, t),
        h('div', { className: 'dshq-learning-diagnosis-evidence-meta' },
          h('span', null, t('analytics.diagnosis.evidence.variant', {
            variant: learningDiagnosisVariantLabel(item.variantType, t),
          })),
          h('span', null, t('analytics.diagnosis.evidence.confidence', {
            confidence: learningDiagnosisConfidenceLabel(item.confidence, t),
          })),
          h('span', null, t('analytics.diagnosis.evidence.mode', {
            mode: learningDiagnosisModeLabel(item.mode, t),
          })),
          h('span', null, t('analytics.diagnosis.evidence.explanation', { value: explanation })),
          reason !== null
            ? h('span', { className: 'dshq-learning-diagnosis-reason' },
              `${t('analytics.diagnosis.reason.label')} ${reason}`)
            : null,
          h('span', null, t('analytics.diagnosis.evidence.options', {
            letters: options !== '' ? options : '—',
          }))))
    }

    function learningDiagnosisEvidenceList(target, decks, t) {
      const evidence = learningDiagnosisArray(target.evidence)
      const shown = evidence.slice(0, LEARNING_DIAGNOSIS_EVIDENCE_LIMIT)
      return h('details', { className: 'dshq-learning-diagnosis-details' },
        h('summary', { className: 'dshq-learning-diagnosis-summary' },
          `${t('analytics.diagnosis.details')} · ${t('analytics.diagnosis.evidence.total', { n: evidence.length })}`),
        evidence.length === 0
          ? h('p', { className: 'dshq-learning-diagnosis-note' }, t('analytics.diagnosis.evidence.empty'))
          : h('ul', { className: 'dshq-learning-diagnosis-evidence-list' },
            shown.map((record, index) => learningDiagnosisEvidenceItem(record, index, decks, t))),
        evidence.length > shown.length
          ? h('p', { className: 'dshq-learning-diagnosis-more' },
            t('analytics.diagnosis.evidence.more', { n: evidence.length - shown.length }))
          : null)
    }

    function learningDiagnosisSources(target, decks, t) {
      const refs = learningDiagnosisArray(target.questionRefs)
        .filter((ref) => ref !== null && typeof ref === 'object')
      if (refs.length === 0) return null
      const shown = refs.slice(0, LEARNING_DIAGNOSIS_LIST_LIMIT)
      return h('div', { className: 'dshq-learning-diagnosis-sources' },
        h('div', { className: 'dshq-learning-diagnosis-mini-title' }, t('analytics.diagnosis.sources.title')),
        h('ul', { className: 'dshq-learning-diagnosis-sources-list' },
          shown.map((ref, index) => h('li', {
            key: `source:${index}`,
            className: 'dshq-learning-diagnosis-source',
          }, learningDiagnosisQuestionLine(ref, decks, t)))),
        refs.length > shown.length
          ? h('p', { className: 'dshq-learning-diagnosis-more' },
            t('analytics.diagnosis.sources.more', { n: refs.length - shown.length }))
          : null)
    }

    function learningDiagnosisRelatedItem(item, index, decks, t, onOpenQuestion) {
      const resolved = learningDiagnosisQuestion(item.deckId, item.questionId, item.questionVersion, decks)
      const openable = learningOpenableRef([{
        deckId: item.deckId,
        questionId: item.questionId,
      }], decks)
      const title = (resolved.available ? learningDiagnosisDeckTitle(resolved.deck) : '')
        || learningTextOr(item.deckTitle, '')
      const refText = learningDiagnosisRefText(item.deckId, item.questionId, item.questionVersion)
      const relation = learningDiagnosisRelationLabel(item.relation, t)
      const variant = learningDiagnosisVariantLabel(item.variantType, t)
      const family = learningTextOr(item.variantFamilyId, '')
      const meta = [
        h('span', { key: 'relation' },
          t('analytics.diagnosis.related.relation', { relation })),
        h('span', { key: 'variant' },
          t('analytics.diagnosis.related.variant', { variant })),
        family !== ''
          ? h('span', { key: 'family' }, t('analytics.diagnosis.related.family', { family }))
          : null,
        h('span', { key: 'version' },
          t('analytics.diagnosis.evidence.version', { version: item.questionVersion || '—' })),
      ].filter(Boolean)
      return h('li', { key: `related:${index}`, className: 'dshq-learning-diagnosis-related-row' },
        h('div', { className: 'dshq-learning-diagnosis-related-info' },
          title !== ''
            ? h('div', { className: 'dshq-learning-diagnosis-question' },
              h(MathText, { text: title, t, inline: true }),
              h('span', null, ` · ${refText}`))
            : h('div', { className: 'dshq-learning-diagnosis-question' },
              refText !== '' ? refText : '—'),
          resolved.available
            ? null
            : h('div', { className: 'dshq-learning-diagnosis-unavailable' },
              t('analytics.diagnosis.related.unavailable')),
          h('div', { className: 'dshq-learning-diagnosis-related-meta' }, meta)),
        openable !== null && typeof onOpenQuestion === 'function'
          ? h('button', {
            type: 'button',
            className: 'dshq-button',
            onClick: () => onOpenQuestion(openable.deckId, openable.questionId),
          }, t('analytics.diagnosis.related.open'))
          : null)
    }

    function learningDiagnosisRelated(target, decks, t, onOpenQuestion) {
      const related = learningDiagnosisArray(target.relatedQuestions)
        .filter((item) => item !== null && typeof item === 'object')
      const shown = related.slice(0, LEARNING_DIAGNOSIS_LIST_LIMIT)
      const children = []
      children.push(h('div', { key: 'title', className: 'dshq-learning-diagnosis-mini-title' },
        t('analytics.diagnosis.related.title')))
      if (related.length === 0) {
        children.push(h('p', { key: 'empty', className: 'dshq-learning-diagnosis-note' },
          t('analytics.diagnosis.related.empty')))
      } else {
        children.push(h('ul', { key: 'list', className: 'dshq-learning-diagnosis-related-list' },
          shown.map((item, index) => learningDiagnosisRelatedItem(item, index, decks, t, onOpenQuestion))))
      }
      if (related.length > shown.length) {
        children.push(h('p', { key: 'more', className: 'dshq-learning-diagnosis-more' },
          t('analytics.diagnosis.related.more', { n: related.length - shown.length })))
      }
      return h('div', { className: 'dshq-learning-diagnosis-related' }, children)
    }

    function learningDiagnosisVerificationResults(target, t) {
      const results = learningDiagnosisArray(target.recentIndependentVerificationResults)
        .filter((result) => result !== null && typeof result === 'object')
      if (results.length === 0) {
        return h('p', { className: 'dshq-learning-diagnosis-note' },
          t('analytics.diagnosis.verificationResults.empty'))
      }
      let correct = 0
      let wrong = 0
      for (const result of results) {
        if (result.correct === true) correct++
        else if (result.correct === false) wrong++
      }
      return h('div', { className: 'dshq-learning-diagnosis-verification-results' },
        h('span', { className: 'dshq-learning-diagnosis-mini-title' },
          t('analytics.diagnosis.verificationResults.title')),
        h('span', { className: 'dshq-learning-diagnosis-note' },
          t('analytics.diagnosis.verificationResults.summary', {
            n: results.length,
            correct,
            wrong,
          })))
    }

    function learningDiagnosisVerification(target, t, requestState, onCopyRequest) {
      const canRequest = learningDiagnosisSupportingCount(target) > 0
        && typeof onCopyRequest === 'function'
        && typeof buildVariantGenerationRequest === 'function'
      const id = typeof target.id === 'string' ? target.id : ''
      const state = requestState !== null && typeof requestState === 'object'
        && id !== '' && requestState.id === id
        ? requestState
        : null
      return h('div', { className: 'dshq-learning-diagnosis-verification' },
        h('div', { className: 'dshq-learning-diagnosis-mini-title' },
          t('analytics.diagnosis.verification.title')),
        h('p', { className: 'dshq-learning-diagnosis-note' },
          t('analytics.diagnosis.verification.hint')),
        h('button', {
          type: 'button',
          className: 'dshq-button is-primary',
          disabled: !canRequest,
          onClick: () => {
            if (canRequest) onCopyRequest(target)
          },
        }, t('analytics.diagnosis.verification.copy')),
        canRequest
          ? null
          : h('p', { className: 'dshq-learning-diagnosis-note' },
            t('analytics.diagnosis.verification.disabled')),
        state !== null && state.ok === true
          ? h('p', { className: 'dshq-learning-status is-ok', role: 'status' },
            t('analytics.diagnosis.verification.copied'))
          : null,
        state !== null && state.ok === false
          ? h('p', { className: 'dshq-learning-status is-error', role: 'alert' },
            t('analytics.diagnosis.verification.copyFailed'))
          : null,
        state !== null && state.ok === false
          ? h('pre', { className: 'dshq-summary-preview', tabIndex: 0, readOnly: true },
            state.text || '')
          : null)
    }

    function learningDiagnosisTargetRow(target, index, decks, t, onOpenQuestion, onCopyRequest, requestState) {
      const item = target !== null && typeof target === 'object' ? target : {}
      const fallback = learningTextOr(item.id, t('analytics.untaggedTopic'))
      const label = learningTextOr(item.label, fallback)
      const key = typeof item.id === 'string' && item.id !== '' ? `diagnosis:${item.id}` : `diagnosis:${index}`
      const stateKey = learningDiagnosisStateKey(item.state)
      const category = learningTextOr(item.category, '')
      const knowledgeIds = []
      for (const value of [...learningDiagnosisArray(item.knowledgeIds), item.knowledgeId]) {
        if (typeof value === 'string' && value.trim() !== '' && !knowledgeIds.includes(value)) knowledgeIds.push(value)
      }
      const tags = []
      if (category !== '') {
        tags.push(h('div', { key: 'category' }, h(MathText, { text: category, t, inline: true })))
      }
      knowledgeIds.forEach((value, idIndex) => {
        tags.push(h('div', { key: `knowledge:${idIndex}` },
          h(MathText, { text: value, t, inline: true })))
      })
      const supporting = learningDiagnosisSupportingCount(item)
      const counter = learningDiagnosisCount(item.counterevidenceCount)
      const inconclusive = learningDiagnosisCount(item.inconclusiveCount)
      const questions = learningDiagnosisCount(item.distinctQuestions)
      const familyIds = []
      for (const value of learningDiagnosisArray(item.familyIds)) {
        if (typeof value === 'string' && value.trim() !== '' && !familyIds.includes(value)) familyIds.push(value)
      }
      const families = learningDiagnosisCount(item.distinctFamilies, familyIds.length)
      const hce = learningDiagnosisCount(item.highConfidenceErrors)
      const variantKeys = []
      for (const value of learningDiagnosisArray(item.variantTypes)) {
        if (typeof value === 'string' && LEARNING_DIAGNOSIS_VARIANT_TYPES.includes(value)
          && !variantKeys.includes(value)) variantKeys.push(value)
      }
      const variantText = variantKeys.length > 0
        ? variantKeys.map((value) => t(`analytics.diagnosis.variantType.${value}`)).join(' / ')
        : (familyIds.length > 0
          ? t('analytics.diagnosis.variantUnknown')
          : t('analytics.diagnosis.variantType.none'))
      return h('div', { key, className: 'dshq-learning-misconception dshq-learning-diagnosis' },
        h('div', { className: 'dshq-learning-misconception-body dshq-learning-diagnosis-body' },
          h('div', { className: 'dshq-learning-diagnosis-head' },
            h('div', { className: 'dshq-learning-misconception-label' },
              h(MathText, { text: label, t, inline: true })),
            h('span', { className: `dshq-learning-diagnosis-state is-${stateKey}` },
              learningDiagnosisStateLabel(item.state, t))),
          tags.length > 0
            ? h('div', { className: 'dshq-learning-misconception-tags' }, tags)
            : null,
          h('div', { className: 'dshq-learning-misconception-meta dshq-learning-diagnosis-meta' },
            h('span', null, t('analytics.diagnosis.supporting', { n: supporting })),
            h('span', null, t('analytics.diagnosis.counterevidence', { n: counter })),
            h('span', null, t('analytics.diagnosis.inconclusive', { n: inconclusive })),
            h('span', null, t('analytics.diagnosis.questions', { n: questions })),
            h('span', null, t('analytics.diagnosis.families', { n: families })),
            h('span', null, t('analytics.diagnosis.highConfidenceErrors', { n: hce }))),
          h('div', { className: 'dshq-learning-diagnosis-variants' },
            h('span', { className: 'dshq-learning-diagnosis-variant-label' },
              t('analytics.diagnosis.familiesLabel')),
            familyIds.length > 0
              ? h('span', null, h(MathText, { text: familyIds.join(', '), t, inline: true }))
              : h('span', { className: 'dshq-learning-diagnosis-unknown' },
                t('analytics.diagnosis.familyNone')),
            h('span', { className: 'dshq-learning-diagnosis-variant-label' },
              t('analytics.diagnosis.variantLabel')),
            h('span', {
              className: variantKeys.length > 0 ? undefined : 'dshq-learning-diagnosis-unknown',
            }, variantText)),
          learningDiagnosisEvidenceList(item, decks, t),
          learningDiagnosisVerificationResults(item, t),
          learningDiagnosisSources(item, decks, t),
          learningDiagnosisRelated(item, decks, t, onOpenQuestion),
          learningDiagnosisVerification(item, t, requestState, onCopyRequest)))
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

    // Tie previews to the data they describe. A late clipboard promise must
    // never replace a newer copy result or resurrect a discarded preview.
    function useLearningCopy(data, decks, language, period) {
      const [entry, setEntry] = useState(null)
      const current = entry && entry.data === data && entry.decks === decks
        && entry.language === language && entry.period === period ? entry : null
      useEffect(() => {
        if (entry && !current) setEntry(previous => previous === entry ? null : previous)
      }, [entry, current])

      function copy(text, id) {
        if (typeof text !== 'string' || !text) return
        const pending = { data, decks, language, period, id, text, ok: null }
        setEntry(pending)
        learningWriteClipboard(text, ok => {
          setEntry(previous => previous === pending ? { ...pending, ok } : previous)
        })
      }

      function copyRequest(target) {
        if (!target || !target.id || learningDiagnosisSupportingCount(target) <= 0) return
        if (typeof buildVariantGenerationRequest !== 'function') return
        copy(buildVariantGenerationRequest([target], {
          language,
          targetIds: [target.id],
          includeSourceRefs: true,
        }), target.id)
      }

      return { current, copy, copyRequest, reset: () => setEntry(null) }
    }

    // Rotating a suggestion stays local to this card. It neither replays the
    // history nor records an attempt. Do not render the target misconception,
    // question text, choices or answers before practice.
    function LearningRecommendation({ items, canRequest, onOpenQuestion, t }) {
      const [index, setIndex] = useState(0)
      if (!items.length) {
        return h('p', { className: 'dshq-learning-section-note', role: 'status' },
          t(canRequest ? 'recommend.request' : 'recommend.manual'))
      }
      const item = items[index]
      const gain = Number.isFinite(item.informationGain)
        ? t('recommend.gain', { bits: item.informationGain.toFixed(2) })
        : t('recommend.noGain')
      return h(React.Fragment, null,
        h('div', { className: 'dshq-recommend-body', 'aria-live': 'polite', 'aria-atomic': true },
          h('div', { className: 'dshq-recommend-name' },
            h(MathText, { text: item.deckTitle || item.deckId, t, inline: true }),
            h('span', { className: 'dshq-tag' }, t('recommend.question', { n: item.questionIndex + 1 })),
            h('span', { className: 'dshq-learning-section-note' },
              t('recommend.position', { n: index + 1, total: items.length }))),
          h('div', { className: 'dshq-recommend-meta' },
            item.subject ? h('span', null, item.subject) : null,
            h('span', null, t('recommend.skill'), ' ', item.knowledgeId),
            h('span', null, t(item.verificationTarget ? 'recommend.targeted' : 'recommend.general'))),
          h('p', null, t('recommend.reason.' + item.reason))),
        h('div', { className: 'dshq-learning-actions' },
          h('button', {
            type: 'button', className: 'dshq-button is-primary',
            disabled: typeof onOpenQuestion !== 'function',
            onClick: () => onOpenQuestion(item.deckId, item.questionId),
          }, t('recommend.start')),
          items.length > 1 ? h('button', {
            type: 'button', className: 'dshq-button',
            onClick: () => setIndex(previous => (previous + 1) % items.length),
          }, t('recommend.another')) : null),
        h('details', { className: 'dshq-recommend-details' },
          h('summary', null, t('recommend.details')),
          h('p', null, gain, ' ', t('recommend.limits'))))
    }

    function learningReviewRow(row, selected, onToggle, t) {
      const id = row.knowledgeId
      const checked = selected.has(id)
      const percent = Math.round(row.masteryEstimate * 100)
      const estimate = !Number.isFinite(row.masteryEstimate) ? null
        : percent === 100 ? '>99%' : percent === 0 ? '<1%' : percent + '%'
      const status = row.evidenceStatus === 'estimated' ? '' : t('review.' + row.evidenceStatus)
      const time = value => formatTime(value) || t('review.none')
      return h('li', { key: id },
        h('label', { className: 'dshq-review-row' },
          h('input', {
            type: 'checkbox', checked, disabled: !checked && selected.size >= REVIEW_REQUEST_LIMIT,
            onChange: () => onToggle(id),
          }),
          h('span', { className: 'dshq-review-data' },
            h('span', { className: 'dshq-review-head' },
              h('strong', null, id),
              row.subject ? h('span', null, row.subject) : null,
              h('span', { className: 'dshq-tag is-' + row.status }, t('review.' + row.status))),
            h('span', { className: 'dshq-review-head' },
              learningMetric('estimate', t('review.estimate'), [estimate, status].filter(Boolean).join(' · ')),
              learningMetric('evidence', t('review.independent'), row.independentEvidenceCount),
              learningMetric('last', t('review.last'), time(row.lastObservedAt)),
              learningMetric('success', t('review.success'), time(row.lastIndependentSuccessAt))),
            row.misconceptionReferences.length
              ? h('span', null, t('review.misconceptions'), ' ', row.misconceptionReferences.join(', ')) : null,
            h('span', null, t('review.next', { time: time(row.nextReviewAt) }),
              ' · ', t('review.reason.' + row.reviewReason, { stage: row.stage })))))
    }

    // Keep selection and pagination local. Selecting a row must not replay
    // history or change the dashboard's independent 7/30-day statistics.
    function LearningReview({ student, attempts, decks, t }) {
      const { rows, counts } = student
      const [filter, setFilter] = useState('all')
      const [page, setPage] = useState(0)
      const [selection, setSelection] = useState(null)
      useEffect(() => {
        if (selection && selection.data !== attempts) setSelection(null)
      }, [selection, attempts])
      const selected = selection?.data === attempts ? selection.ids : new Set()
      const chosen = rows.filter(row => selected.has(row.knowledgeId))
      const language = learningLanguage(t)
      // A newly eligible observation can change the request counts even
      // when the selected skills stay in the same review queue.
      const copy = useLearningCopy(attempts, decks, language,
        student.refreshAt + ':' + chosen.map(row => row.knowledgeId + ':' + row.status).join(','))
      const filtered = filter === 'all' ? rows : rows.filter(row => row.status === filter)
      const { shown, pager } = learningPage(filtered, page, setPage, t)

      function toggle(id) {
        const ids = new Set(selected)
        if (ids.has(id)) ids.delete(id)
        else if (ids.size < REVIEW_REQUEST_LIMIT) ids.add(id)
        copy.reset()
        setSelection({ data: attempts, ids })
      }

      return h('section', { className: 'dshq-learning-section dshq-review' },
        h('h3', { className: 'dshq-learning-section-title' }, t('review.dashboardTitle')),
        h('p', { className: 'dshq-learning-section-note' }, t('review.limits')),
        h('p', { className: 'dshq-learning-section-note' }, t('review.exclusions', counts)),
        counts.future ? h('p', { className: 'dshq-learning-section-note' },
          t('review.future', { n: counts.future })) : null,
        counts.multi ? h('p', { className: 'dshq-learning-section-note' }, t('review.multi')) : null,
        rows.length === 0 ? h('p', { className: 'dshq-learning-empty-note' }, t('review.noIds')) :
          h(React.Fragment, null,
            h('div', { className: 'dshq-filters' },
              ['all', 'overdue', 'due', 'upcoming', 'diagnostic'].map(key => h('button', {
                key, type: 'button', 'aria-pressed': filter === key,
                className: 'dshq-filter' + (filter === key ? ' is-active' : ''),
                onClick: () => { setFilter(key); setPage(0) },
              }, t('review.' + key), ' · ', String(key === 'all' ? rows.length
                : rows.filter(row => row.status === key).length)))),
            shown.length ? h('ul', { className: 'dshq-review-list' },
              shown.map(row => learningReviewRow(row, selected, toggle, t)))
              : h('p', { className: 'dshq-learning-empty-note' }, t('review.empty')),
            pager,
            h('p', { className: 'dshq-learning-section-note' }, t('review.hint', { n: REVIEW_REQUEST_LIMIT })),
            chosen.length ? h('p', { className: 'dshq-learning-section-note' },
              t('review.selected'), ' ', chosen.map(row => row.knowledgeId).join(', ')) : null,
            h('div', { className: 'dshq-learning-actions' },
              h('button', {
                type: 'button', className: 'dshq-button is-primary', disabled: !chosen.length,
                onClick: () => copy.copy(buildReviewGenerationRequest(chosen, { language })),
              }, t('review.copy')),
              chosen.length ? h('button', { type: 'button', className: 'dshq-button',
                onClick: () => { copy.reset(); setSelection(null) } }, t('review.clear')) : null),
            copy.current?.ok === true
              ? h('p', { className: 'dshq-learning-status is-ok', role: 'status' }, t('review.copied')) : null,
            copy.current?.ok === false ? h(React.Fragment, null,
              h('p', { className: 'dshq-learning-status is-error', role: 'alert' }, t('review.failed')),
              h('pre', { className: 'dshq-summary-preview', tabIndex: 0, readOnly: true }, copy.current.text)) : null))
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

    // Ask the selector for a fresh view at its next boundary or on return
    // from a suspended tab. Re-arm after a capped timeout or a clock change.
    function useReviewRefresh(refreshAt) {
      const [revision, setRevision] = useState(0)
      useRefreshAt(refreshAt, revision, setRevision)
    }

    function useRefreshAt(refreshAt, revision, setRevision) {
      useEffect(() => {
        const refresh = () => setRevision(previous => previous + 1)
        const timer = Number.isFinite(refreshAt)
          ? window.setTimeout(refresh, Math.min(2147483647, Math.max(0, Math.ceil(refreshAt - Date.now()))))
          : null
        window.addEventListener?.('focus', refresh)
        return () => {
          if (timer !== null) window.clearTimeout(timer)
          window.removeEventListener?.('focus', refresh)
        }
      }, [refreshAt, revision])
    }

    /**
     * The learning dashboard.  Attempts are already normalized; this component
     * is pure presentation plus local view state (period, sort, pagination,
     * copy/clear status).  It never touches storage itself.
     */
    function LearningDashboard({ attempts, decks, answers, excludedKeys, quality, t, historyError, historyNotice, canClear, onBack, onOpenQuestion, onClearHistory }) {
      const now = Date.now()
      const safeAttempts = Array.isArray(attempts) ? attempts : []
      const safeDecks = Array.isArray(decks) ? decks : []
      const [period, setPeriod] = useState('all')
      const subjects = useMemo(() => groupDecks(safeDecks).map(group => group.key), [safeDecks])
      const [selectedSubject, setSelectedSubject] = useState(null)
      const recommendationSubject = subjects.length > 1 && subjects.includes(selectedSubject)
        ? selectedSubject : null
      useEffect(() => {
        if (recommendationSubject !== selectedSubject) setSelectedSubject(null)
      }, [recommendationSubject, selectedSubject])
      const [topicSort, setTopicSort] = useState('weakness')
      const [topicLimit, setTopicLimit] = useState(20)
      const [historyLimit, setHistoryLimit] = useState(30)
      const [clearStatus, setClearStatus] = useState(null)
      const language = learningLanguage(t)
      const summaryCopy = useLearningCopy(attempts, decks, language, period)
      const requestCopy = useLearningCopy(attempts, decks, language, period)

      function resetCopies() {
        summaryCopy.reset()
        requestCopy.reset()
      }

      useEffect(() => {
        setTopicLimit(20)
      }, [period, topicSort])

      useEffect(() => {
        setHistoryLimit(30)
      }, [period])

      // The selector owns period filtering, global first-attempt identity,
      // topic sorting, misconception evidence and newest-first history rows.
      const view = buildQuizDashboardView(safeAttempts, {
        now,
        period,
        topicSort,
        decks: safeDecks,
        answers,
        excludedKeys,
        recommendationSubject,
      })
      useReviewRefresh(view.student.refreshAt)
      const suggestions = view.recommendations.slice(0, 3)
      const summary = view.summary
      const topics = Array.isArray(view.topics) ? view.topics : []
      const misconceptions = Array.isArray(view.misconceptions) ? view.misconceptions : []
      const diagnosis = view.diagnosis !== null && typeof view.diagnosis === 'object'
        ? view.diagnosis
        : null
      const diagnosisTargets = diagnosis !== null
        && diagnosis.plan !== null && typeof diagnosis.plan === 'object'
        && Array.isArray(diagnosis.plan.targets)
        ? diagnosis.plan.targets
        : null
      const historyRows = Array.isArray(view.historyRows) ? view.historyRows : []
      const attemptCount = Array.isArray(view.attempts) ? view.attempts.length : safeAttempts.length
      const periodLabel = t(`analytics.period.${period}`)
      const periodNote = t('analytics.periodNote', { period: periodLabel })
      const isEmpty = view.isEmpty === true
      // A corrupt/partial store can have zero valid attempts yet still hold
      // data (or a backup) that the user must be able to clear.  The page
      // passes `canClear`; the default keeps the component usable alone.
      const hasStoredData = typeof canClear === 'boolean' ? canClear : !isEmpty

      function settleClear(result) {
        if (result !== null && typeof result === 'object' && result.cancelled === true) return
        if (result !== null && typeof result === 'object' && result.ok === true) {
          resetCopies()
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
        summaryCopy.copy(markdown)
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
          onClick: () => {
            if (key !== period) resetCopies()
            setPeriod(key)
          },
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

      const misconceptionEmpty = h('div', { className: 'dshq-learning-empty-note' },
        h('div', null, t('analytics.misconceptions.empty')),
        h('div', { className: 'dshq-hint' }, t('analytics.misconceptions.emptyHint')))
      const misconceptionList = diagnosisTargets !== null
        ? (diagnosisTargets.length === 0
          ? misconceptionEmpty
          : h('div', { className: 'dshq-learning-list' },
            diagnosisTargets.map((target, index) => learningDiagnosisTargetRow(
              target, index, safeDecks, t, onOpenQuestion, requestCopy.copyRequest, requestCopy.current))))
        : (misconceptions.length === 0
          ? misconceptionEmpty
          : h('div', { className: 'dshq-learning-list' },
            misconceptions.map((entry, index) => learningMisconceptionRow(entry, index, safeDecks, t, onOpenQuestion))))
      const misconceptionSection = h('section', {
        className: 'dshq-learning-section', 'aria-label': t('analytics.misconceptions'),
      },
      h('div', { className: 'dshq-learning-section-head' },
        h('h3', { className: 'dshq-learning-section-title' }, t('analytics.misconceptions'))),
      diagnosisTargets !== null && diagnosisTargets.length > 0
        ? h('div', { className: 'dshq-learning-diagnosis-limits' },
          h('div', { className: 'dshq-learning-diagnosis-limits-title' },
            t('analytics.diagnosis.limitations.title')),
          h('p', { className: 'dshq-learning-diagnosis-limits-body' },
            t('analytics.diagnosis.limitations.body')))
        : null,
      misconceptionList)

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
          }, t('analytics.clearHistory', { n: attemptCount }))),
        summaryCopy.current?.ok === true
          ? h('p', { className: 'dshq-learning-status is-ok', role: 'status' }, t('analytics.copyDone'))
          : null,
        summaryCopy.current?.ok === false
          ? h('p', { className: 'dshq-learning-status is-error', role: 'alert' }, t('analytics.copyFailed'))
          : null,
        summaryCopy.current?.ok === false
          ? h('pre', { className: 'dshq-summary-preview', tabIndex: 0, readOnly: true }, summaryCopy.current.text)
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
        h('section', { className: 'dshq-learning-section dshq-recommend' },
          h('div', { className: 'dshq-learning-section-head' },
            h('h3', { className: 'dshq-learning-section-title' }, t('recommend.title')),
            subjects.length > 1 ? h('label', { className: 'dshq-recommend-subject' },
              t('recommend.subject'),
              h('select', {
                // Use indices so an empty subject stays distinct from "all".
                value: recommendationSubject === null ? '' : String(subjects.indexOf(recommendationSubject)),
                onChange: event => setSelectedSubject(subjects[event.target.value] ?? null),
              }, h('option', { value: '' }, t('recommend.all')),
              subjects.map((subject, i) => h('option', { key: subject, value: String(i) },
                subject || t('folder.uncategorized'))))) : null),
          h(LearningRecommendation, {
            key: JSON.stringify([recommendationSubject, suggestions.map(item => [item.deckId, item.questionId])]),
            items: suggestions, canRequest: view.student.rows.length > 0, onOpenQuestion, t,
          })),
        view.knowledgeGraph.rows.length ? h(KnowledgeMap, {
          graph: view.knowledgeGraph, questions: view.knowledgeQuestions, onOpenQuestion, t,
        }) : null,
        !isEmpty && view.student ? h(LearningReview, { student: view.student, attempts, decks, t }) : null,
        quality ? h(ItemQualityPanel, { quality, t }) : null,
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
      const view = buildQuizOverview(safeAttempts)
      const summary = view.summary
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
