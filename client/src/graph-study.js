// One course replay for all path steps. An unavailable projection offers no
// Quiz targets. Manual tutorials depend only on the course graph.
function courseGraphStudy(course, decks, history, progress, now) {
  const result = new Map()
  const scope = memoryCourseDecks(course, decks)
  const quiz = projectTutorialQuiz(scope, course, history, progress, now)?.quiz
  if (!quiz) return { byId: result, refreshAt: null }

  // Include tag-only and questionless topics, but never add a retired topic
  // from history or a missing prerequisite mentioned only by another node.
  const topics = new Set()
  const byDeck = new Map()
  for (const deck of quiz.scope) {
    byDeck.set(deck.id, deck)
    if (Array.isArray(deck.knowledgeGraph)) {
      for (const node of deck.knowledgeGraph) topics.add(node?.id)
    }
    for (const question of deck.questions) {
      if (Array.isArray(question.knowledgeIds)) for (const id of question.knowledgeIds) topics.add(id)
    }
  }
  const evidence = new Map(quiz.student.rows.map(row => [row.knowledgeId, row]))
  for (const id of topics) {
    if (typeof id !== 'string' || !HISTORY_STABLE_ID_PATTERN.test(id)) continue
    const row = evidence.get(id)
    const ref = quiz.targets.get(id)
    const question = ref && teacherTargetQuestion([byDeck.get(ref.deckId)], ref)
    const version = question && questionVersion(question)
    result.set(id, {
      independent: row?.independentEvidenceCount ?? 0,
      success: row?.successfulEvidenceCount ?? 0,
      due: row?.status === 'due' || row?.status === 'overdue',
      target: version ? { ...ref, version } : null,
    })
  }
  return { byId: result, refreshAt: quiz.student.refreshAt }
}
