// Chapter labels describe this deck only. Only explicit IDs can link a
// question, declaration or saved tutorial to the course graph.
function courseTopicSections(course, decks, tutorialStore) {
  const list = value => Array.isArray(value) ? value : []
  const valid = id => typeof id === 'string' && HISTORY_STABLE_ID_PATTERN.test(id)
  const owned = new Set()
  const sections = memoryCourseDecks(course, decks).map(deck => {
    const groups = new Map()
    const shown = new Set()
    const unlabelled = new Set()
    for (const question of list(deck.questions)) {
      const label = historyTrimmed(question?.topic)
      if (label && !groups.has(label)) groups.set(label, new Set())
      for (const id of list(question?.knowledgeIds)) {
        if (!valid(id)) continue
        owned.add(id)
        if (label) {
          groups.get(label).add(id)
          shown.add(id)
        } else unlabelled.add(id)
      }
    }
    const topics = Array.from(groups, ([label, ids]) => ({ label, ids: [...ids] }))
    // Never turn a legacy topic into a link by matching a declaration's label.
    for (const point of list(deck.knowledgeGraph)) {
      const id = point?.id
      if (!valid(id) || shown.has(id)) continue
      owned.add(id)
      shown.add(id)
      topics.push({ label: historyTrimmed(point.label) || id, ids: [id] })
    }
    for (const id of unlabelled) {
      if (!shown.has(id)) topics.push({ label: id, ids: [id] })
    }
    return { id: deck.id, title: deck.title, topics }
  })

  // readTutorialStore has already validated the session and its replay.
  // Project just its topic IDs, without visiting events or personal fields.
  if (!owned.size || tutorialStore?.ok !== true) return sections
  const sessions = list(tutorialStore.sessions).filter(session => session?.courseId === course.id)
  const [session] = sessions
  if (sessions.length !== 1 || session.schemaVersion !== 1 || session.policyVersion !== 1
    || !tutorialIds(session.topicKnowledgeIds, 3)) return sections
  const topics = session.topicKnowledgeIds.filter(id => owned.has(id)).map(id => ({ label: id, ids: [id] }))
  if (topics.length) sections.push({ id: null, title: null, topics })
  return sections
}
