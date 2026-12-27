/**
 * Course-local, read-only projections of the two retained stores. Never pass
 * tutorial observations to Quiz scoring, diagnosis, BKT or review scheduling.
 * No cache: clearing either source removes its inferences on the next replay.
 */

function memoryRange(available, events, field = 'timestamp') {
  // Both adapters return validated events in chronological order.
  return { available, count: events.length, from: events[0]?.[field] ?? null, to: events.at(-1)?.[field] ?? null }
}

function memoryCourseDecks(course, decks) {
  if (!tutorialCourseKey(course?.id) || !Array.isArray(course.deckIds) || !Array.isArray(decks)) return []
  const assigned = new Set(course.deckIds)
  const unique = new Map()
  for (const deck of decks) {
    if (typeof deck?.id !== 'string' || !HISTORY_DECK_ID_PATTERN.test(deck.id) || !assigned.has(deck.id)) continue
    unique.set(deck.id, unique.has(deck.id) ? null : deck)
  }
  return [...unique.values()].filter(deck => deck && (deck.courseId === undefined || deck.courseId === course.id))
}

// These are task proxies, not measured abilities. Do not infer demand or
// difficulty from prose, a current deck revision or the old "transfer" mode.
function memoryQuizDimension(item) {
  if (item.reason === 'multi-knowledge') return 'integration'
  if (!item.independent) return null
  if (item.variantType === 'transfer') return 'transfer'
  return !item.variantType || item.variantType === 'original' ? 'recall' : 'application'
}

function memoryQuizAdapter({ courseId, decks, history, now }, replay) {
  const available = ['empty', 'ok'].includes(history?.status) && Array.isArray(history.attempts)
  // Tutorial also accepts legacy inputs with no status. Memory requires an
  // explicit status, even if the recommendation has a valid replay.
  if (!available || !replay) {
    const assigned = new Set(decks.map(deck => deck.id))
    const attempts = available ? history.attempts.filter(item => assigned.has(item?.deckId)) : []
    replay = replayQuizStudy(attempts, now)
  }
  const { evidence, retained, models, schedule } = replay
  const byId = new Map(retained.map(item => [item.id, item]))
  const observations = evidence.map(item => {
    const attempt = byId.get(item.eventId)
    return {
      source: 'quiz', courseId, eventId: item.eventId, knowledgeId: item.knowledgeId,
      timestamp: item.timestamp, method: 'exact-set', taskType: item.variantType ?? 'choice',
      schemaVersion: attempt.eventSchemaVersion ?? 1, referenceVersion: attempt.questionVersion,
      difficulty: null, dimension: memoryQuizDimension(item), independent: item.independent,
      outcome: item.outcome, confirmation: null, exposed: attempt.explanationViewedBefore,
      uncertainty: item.independent ? 'uncalibrated' : item.reason,
    }
  })
  return {
    observations, coverage: memoryRange(available, retained, 'submittedAt'),
    model: models,
    schedule: new Map(schedule.map(row => [row.knowledgeId, row])),
  }
}

function memoryTutorialAdapter({ courseId, tutorial, now }) {
  const empty = available => ({ observations: [], goal: null, coverage: memoryRange(available, []) })
  if (tutorial?.ok !== true || !Array.isArray(tutorial.sessions) || !Array.isArray(tutorial.events)) return empty(false)
  const matches = tutorial.sessions.filter(session => session?.courseId === courseId)
  if (!matches.length) return empty(true)
  const [session] = matches
  if (matches.length !== 1 || !validateTutorialSession(session)) return empty(false)
  // A detached assessment, conflicting revision, or forged session is not a
  // valid source. Unknown envelope kinds stay in their store, never projected.
  const timeline = tutorial.events.filter(event => event && tutorialKnownEvent(event)
    && event.payload?.sessionId === session.sessionId)
  if (!validateTutorialReplay(session, timeline)) return empty(false)
  const events = timeline.filter(event => event.timestamp <= now)
  const observations = []
  let prompt = 'ask'
  for (const event of events) {
    const { action, step, review, exposed } = event.payload
    if (step !== 'respond' && step !== 'review') prompt = step
    // A response is practice even if no review follows or the learner
    // rejects the assessment. Use it only to interrupt a retention gap.
    const practice = TUTORIAL_EXPOSURES.includes(action) || action === 'respond'
    if (!practice && !review) continue
    const multiple = event.knowledgeIds.length > 1
    const outcome = practice ? 'practice' : review.decision === 'reject' ? 'rejected'
      : multiple || review.inconclusive ? 'inconclusive'
        : review.hasMissing || review.hasMisconception ? 'candidate' : 'reviewed'
    for (const knowledgeId of event.knowledgeIds) {
      observations.push({
        source: 'tutorial', courseId, eventId: event.id, knowledgeId, timestamp: event.timestamp,
        method: practice ? 'activity' : 'rubric', taskType: prompt, schemaVersion: event.schemaVersion,
        referenceVersion: session.policyVersion, difficulty: null, independent: false, exposed,
        confirmation: review?.decision ?? null, outcome,
        hasMissing: review?.hasMissing ?? false, hasMisconception: review?.hasMisconception ?? false,
        dimension: practice || outcome === 'rejected' ? null : multiple ? 'integration' : 'explanation',
        uncertainty: multiple ? 'multi-knowledge' : 'unverified',
      })
    }
  }
  const active = events.length && !['finish', 'cancel'].includes(events.at(-1).payload.action)
  return { observations, goal: active ? session.goal : null, coverage: memoryRange(true, events) }
}

function memoryCompareObservations(a, b) {
  return a.timestamp - b.timestamp || learningCoreCompareCodePoints(a.source, b.source)
    || learningCoreCompareCodePoints(a.eventId, b.eventId) || learningCoreCompareCodePoints(a.knowledgeId, b.knowledgeId)
}

function memorySkillRow(knowledgeId, observations, model, review) {
  const dimensions = { recall: 0, explanation: 0, application: 0, integration: 0, transfer: 0 }
  const retention = { success: 0, failure: 0 }
  let lastCandidate = null
  let tutorialCount = 0
  let anchor = null
  for (const item of observations) {
    if (item.dimension) dimensions[item.dimension]++
    if (item.source === 'tutorial') {
      if (item.outcome === 'rejected') continue
      if (item.outcome !== 'practice') tutorialCount++
      if (item.outcome === 'candidate') lastCandidate = item.timestamp
    }
    // Delayed verification is separate from the review schedule. The previous
    // observation must be independent success. Intervening practice or hints
    // break the gap even when they cannot change BKT or a review deadline.
    if (item.independent && anchor !== null && item.timestamp - anchor >= REVIEW_DAY_MS) {
      retention[item.outcome]++
    }
    anchor = item.independent && item.outcome === 'success' ? item.timestamp : null
  }
  const successfulEvidenceCount = model?.successfulEvidenceCount ?? 0
  const failedEvidenceCount = model?.failedEvidenceCount ?? 0
  // A later success challenges a skill-level gap. It cannot resolve any
  // specific misconception without the existing targeted Quiz diagnosis.
  const candidate = lastCandidate !== null
  const counterEvidence = candidate && successfulEvidenceCount > 0 && model.lastIndependentSuccessAt > lastCandidate
  let status = model || tutorialCount ? 'unknown' : 'none'
  if (successfulEvidenceCount && (failedEvidenceCount || (candidate && !counterEvidence))) status = 'unstable'
  else if (failedEvidenceCount) status = 'weak'
  else if (counterEvidence) status = 'countered'
  else if (candidate) status = 'candidate'
  else if (successfulEvidenceCount) status = 'supported'
  return {
    knowledgeId, status, candidate, counterEvidence, dimensions, retention, tutorialCount,
    due: ['due', 'overdue'].includes(review?.status), nextReviewAt: review?.nextReviewAt ?? null,
    independentEvidenceCount: model?.independentEvidenceCount ?? 0, successfulEvidenceCount, failedEvidenceCount,
    masteryEstimate: model?.masteryEstimate ?? null,
  }
}

function buildLearningMemory(input) {
  return projectLearningMemory(input).memory
}

// Keep the per-skill evidence independent of the activity feed's display limit.
function projectLearningMemory({ course, decks, history, tutorial, now }, replay) {
  if (!tutorialTime(now)) throw new RangeError('Memory replay requires an epoch time')
  const courseId = tutorialCourseKey(course?.id) ? course.id : null
  const assigned = memoryCourseDecks(course, decks)
  const quiz = memoryQuizAdapter({ courseId, decks: assigned, history, now }, replay)
  const tutor = memoryTutorialAdapter({ courseId, tutorial, now })
  const groups = new Map()
  const include = id => {
    if (typeof id === 'string' && HISTORY_STABLE_ID_PATTERN.test(id)) groups.set(id, [])
  }
  for (const deck of assigned) {
    if (Array.isArray(deck.knowledgeGraph)) {
      for (const node of deck.knowledgeGraph) include(node?.id)
    }
    if (!Array.isArray(deck.questions)) continue
    for (const question of deck.questions) {
      if (Array.isArray(question?.knowledgeIds)) question.knowledgeIds.forEach(include)
    }
  }
  const observations = [...quiz.observations, ...tutor.observations].sort(memoryCompareObservations)
  for (const item of observations) {
    if (!groups.has(item.knowledgeId)) groups.set(item.knowledgeId, [])
    groups.get(item.knowledgeId).push(item)
  }
  const rows = [...groups.keys()].sort(learningCoreCompareCodePoints).map(id =>
    memorySkillRow(id, groups.get(id), quiz.model.get(id), quiz.schedule.get(id)))
  const recent = observations.filter(item => item.outcome !== 'practice').slice(-12).reverse()
  const memory = { rows, recent, coverage: { bounded: true, quiz: quiz.coverage, tutorial: tutor.coverage }, goal: tutor.goal }
  return { memory, groups }
}
