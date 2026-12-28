// Memory is a projection, never an alternate source of grades. A summary
// intentionally omits event IDs, goal text from Tutorial, and model prose.
function memorySummaryExport(courseId, summary, preferences, now) {
  const range = ({ available, count, from, to }) => ({ available, count, from, to })
  const { quiz, tutorial } = summary.coverage
  return {
    schemaVersion: 1, type: 'course-summary', courseId, exportedAt: now,
    coverage: { bounded: true, assignment: 'current-decks', quiz: range(quiz), tutorial: range(tutorial) },
    skills: summary.rows.map(({ knowledgeId, status, due, nextReviewAt, independentEvidenceCount,
      successfulEvidenceCount, failedEvidenceCount, tutorialCount, candidate, counterEvidence, retention }) =>
      ({ knowledgeId, status, due, nextReviewAt, independentEvidenceCount, successfulEvidenceCount,
        failedEvidenceCount, tutorialCount, candidate, counterEvidence,
        retention: retention && { success: retention.success, failure: retention.failure } })),
    ...(preferences?.courseId === courseId
      ? { preferences: { goal: preferences.goal, interests: preferences.interests } } : {}),
  }
}

// Runs inside the same lock as Quiz submissions. Do not repair, migrate or
// back up on a privacy action. A changed snapshot requires fresh consent.
function removeMemoryQuizEvents(course, expectedRaw, storage = getHistoryStorage()) {
  if (!tutorialCourseKey(course?.id) || !Array.isArray(course.deckIds)) return { ok: false, error: 'invalid' }
  const current = readHistory(storage)
  if (current.status === 'unavailable') return { ok: false, error: 'unavailable' }
  if (current.raw !== expectedRaw) return { ok: false, error: 'conflict' }
  if (current.status !== 'ok' || current.legacy || current.dropped || current.duplicates
    || !historyExactKeys(JSON.parse(current.raw), ['schemaVersion', 'events'])) {
    return { ok: false, error: 'unsupported' }
  }
  const ids = new Set(course.deckIds)
  const retained = current.events.filter(event => {
    const record = quizAttemptFromEvent(event) || qualityFeedbackFromEvent(event)
    return !record || !ids.has(record.deckId)
  })
  const removed = current.events.length - retained.length
  if (!removed) return { ok: false, error: 'unavailable' }
  try {
    const serialized = serializeLearningStore(retained)
    if (storage.getItem(HISTORY_KEY) !== expectedRaw) return { ok: false, error: 'conflict' }
    storage.setItem(HISTORY_KEY, serialized)
    return { ok: true, removed }
  } catch (error) {
    return { ok: false, error: historyIsQuotaError(error) ? 'quota' : 'unavailable' }
  }
}
