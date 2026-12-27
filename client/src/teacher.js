/** The shell sends only catalogue operations and explicit citation lookups. */
async function teacherRequest(action, input, signal) {
  const paths = {
    overview: '/dsh-teacher/courses',
    create: '/dsh-teacher/courses/create',
    citation: '/dsh-teacher/notes/citation',
  }
  if (!Object.hasOwn(paths, action)) throw new Error('Unknown action')
  const response = await fetch(APP_BASE + paths[action], {
    credentials: 'same-origin', cache: 'no-store', ...(signal ? { signal } : {}),
    ...(action === 'overview' ? {} : {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  })
  const result = await response.json()
  if (!response.ok || result?.ok !== true) throw new Error(result?.code || 'unavailable')
  return result
}

// A deterministic, inspectable teaching policy. No module can submit a grade
// or transmit learner history by asking for a suggested action.
function planTeacherAction(decks, course, retained, progress, now) {
  const ids = new Set(decks.map(deck => deck.id))
  const attempts = course ? retained.attempts.filter(row => ids.has(row.deckId)) : retained.attempts
  const { student, exposures, unresolvedIds } = buildQuizStudyContext(attempts, now)
  const excludedKeys = new Set()
  for (const key of Object.keys(progress?.mistakes ?? {})) {
    const pair = splitMistakeKey(key)
    if (pair) excludedKeys.add(JSON.stringify(pair))
  }
  for (const event of retained.events) {
    const rating = qualityFeedbackFromEvent(event)
    if (rating) excludedKeys.add(JSON.stringify([rating.deckId, rating.questionId]))
  }
  const candidates = rankIndependentQuestions({
    decks, attempts: exposures, answers: progress?.answers, student, unresolvedIds, excludedKeys,
  })
  const tags = new Set()
  for (const deck of decks) {
    for (const question of deck.questions) {
      for (const id of question.knowledgeIds ?? []) tags.add(id)
    }
  }
  const dueCount = student.rows.filter(row => tags.has(row.knowledgeId)
    && ['due', 'overdue'].includes(row.status)).length
  let item = candidates[0]
  if (!item) {
    const reading = course && (course.materials?.length || decks.some(deck => deck.notes?.length))
    return { action: reading ? 'read' : 'explore', knowledgeId: null, dueCount, target: null }
  }
  // Respect urgent reviews. For a fresh topic, prefer an eligible prerequisite.
  if (item.reason === 'new') {
    const graph = buildKnowledgeGraph(decks, student, candidates)
    const next = graph.rows.find(row => row.id === item.knowledgeId)?.nextId
    item = candidates.find(row => row.knowledgeId === next) ?? item
  }
  return {
    action: ['failure', 'overdue', 'due'].includes(item.reason) ? 'review' : 'practice',
    knowledgeId: item.knowledgeId, dueCount,
    target: { deckId: item.deckId, questionId: item.questionId },
  }
}

// Opaque non-Quiz observations cannot affect the availability of an item.
// A future attempt or rating, in contrast, may be its only exposure record.
function teacherUnknownQuizEvent(event) {
  const envelope = validateLearningEnvelope(event)
  return envelope?.source === QUIZ_EVENT_SOURCE && [QUIZ_EVENT_TYPE, QUIZ_QUALITY_TYPE].includes(envelope.type)
    && !historyQuizCandidateVersion(envelope) && !historyQualityCandidate(envelope)
}

function teacherEvidenceCurrent(history, progress, decks) {
  if (![undefined, 'empty', 'ok'].includes(history?.status)
    || !Array.isArray(history?.events) || !Array.isArray(history.attempts)
    || history.dropped || history.duplicates || history.invalidQuizEvents
    || (history.unrecognizedEvents && history.events.some(teacherUnknownQuizEvent))) return false
  if (progress?.v > 2 || [progress, progress?.answers, progress?.mistakes]
    .some(value => value != null && !historyObject(value))) return false
  return decks.every(deck => !progress?.answers || !Object.hasOwn(progress.answers, deck.id)
    || historyObject(progress.answers[deck.id]))
}

// The dashboard can fall back to manual browsing or reading. A failed
// projection must never make a previously seen question appear to be new.
function teacherPlan(decks, course) {
  const history = readHistory()
  const progress = readTeacherProgress()
  const scope = course ? memoryCourseDecks(course, decks) : decks
  const fallback = () => {
    const reading = course && (course.materials?.length || scope.some(deck => deck.notes?.length))
    return { action: reading ? 'read' : 'explore', knowledgeId: null, dueCount: 0, target: null }
  }
  if (!teacherEvidenceCurrent(history, progress, scope)) return fallback()
  const plan = planTeacherAction(scope, course, history, progress, Date.now())
  if (!plan.target) return plan
  const question = teacherTargetQuestion(scope, plan.target)
  if (!question) return fallback()
  return { ...plan, target: { ...plan.target, version: questionVersion(question) } }
}

// Resolving the first matching ID is unsafe when a catalogue is ambiguous.
function teacherTargetQuestion(decks, target) {
  const matches = decks.filter(deck => deck.id === target.deckId)
  if (matches.length !== 1 || !Array.isArray(matches[0].questions)) return null
  const questions = matches[0].questions.filter(question => question.id === target.questionId)
  return questions.length === 1 ? questions[0] : null
}

function teacherTargetCurrent(decks, target) {
  const question = teacherTargetQuestion(decks, target)
  return !!question && !!target.version && questionVersion(question) === target.version
}

// Resolve both assignment and content from a single Host response. Intersect
// with the opened scope: new assignments become visible on course refresh.
function quizCourseSnapshot(data, course, target) {
  const current = data.courses.find(item => item.id === course.id)
  if (!current) return null
  const allowed = new Set(current.deckIds)
  const ids = new Set(course.deckIds.filter(id => allowed.has(id)))
  const decks = data.decks.filter(deck => ids.has(deck.id)
    && (deck.courseId === undefined || deck.courseId === course.id))
  if (target && !teacherTargetCurrent(decks, target)) return null
  return { decks, errors: data.errors }
}
