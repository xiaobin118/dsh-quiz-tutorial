// Read-only projection of the selected courses. A reference to a prerequisite
// alone never makes its author an owner of that prerequisite.
function buildGlobalIndex(courses, decks, selectedIds = null) {
  const list = value => Array.isArray(value) ? value : []
  const valid = id => typeof id === 'string' && HISTORY_STABLE_ID_PATTERN.test(id)
  const selected = selectedIds == null ? null : new Set(
    typeof selectedIds === 'object' && typeof selectedIds[Symbol.iterator] === 'function' ? selectedIds : [])
  const byCourse = new Map()
  for (const course of list(courses)) {
    if (!tutorialCourseKey(course?.id) || (selected && !selected.has(course.id))) continue
    byCourse.set(course.id, byCourse.has(course.id) ? null : course)
  }

  // Look up assigned decks only, preserving the same ambiguity and course
  // ownership checks as a local graph without scanning every deck per course.
  const byDeck = new Map()
  for (const deck of list(decks)) {
    if (deck?.id) byDeck.set(deck.id, byDeck.has(deck.id) ? null : deck)
  }
  const scope = new Set()
  const courseTopics = new Map()
  const authors = new Map()
  for (const id of [...byCourse.keys()].sort(learningCoreCompareCodePoints)) {
    const course = byCourse.get(id)
    if (!Array.isArray(course?.deckIds)) continue
    const assigned = [...new Set(course.deckIds)].map(key => byDeck.get(key))
    const topics = new Set()
    for (const deck of memoryCourseDecks(course, assigned)) {
      scope.add(deck)
      for (const point of list(deck.knowledgeGraph)) {
        if (!valid(point?.id)) continue
        topics.add(point.id)
        // For conflict-free topics all explicit prerequisite sets agree.
        // A bare declaration or Quiz tag cannot claim another course's edges.
        if (list(point.prerequisites).some(valid)) {
          if (!authors.has(point.id)) authors.set(point.id, new Set())
          authors.get(point.id).add(id)
        }
      }
      for (const question of list(deck.questions)) {
        for (const key of list(question?.knowledgeIds)) if (valid(key)) topics.add(key)
      }
    }
    courseTopics.set(id, new Set([...topics].sort(learningCoreCompareCodePoints)))
  }

  const union = [...scope]
  const { rows } = buildKnowledgeGraph(union)
  const index = buildRelationIndex(rows, [], union)
  const owners = new Map()
  for (const node of index.nodes) {
    if (!node.issues.includes('missing')) owners.set(node.id, [])
  }
  for (const [id, topics] of courseTopics) {
    for (const key of topics) owners.get(key).push(id)
  }

  // Propagate diagnostics once, including bad sibling branches of an otherwise
  // sound path. Leave the original index intact for knowledgePath to explain.
  const blocked = new Set(index.nodes.filter(node => node.issues.length).map(node => node.id))
  for (const id of blocked) {
    for (const edge of index.links.get(id)) {
      if (edge.type === 'prerequisite' && edge.from === id) blocked.add(edge.to)
    }
  }

  function* candidates() {
    for (const [from, ids] of owners) {
      if (blocked.has(from)) continue
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          yield { type: 'shared', fromCourse: ids[i], toCourse: ids[j], from, to: from }
        }
      }
    }
    for (const { from, to, type } of index.edges) {
      if (type !== 'prerequisite' || blocked.has(to)) continue
      const sources = owners.get(from)
      // An overlapping third course cannot erase an author's cross-course dependency.
      for (const toCourse of authors.get(to)) {
        if (courseTopics.get(toCourse).has(from)) continue
        for (const fromCourse of sources) yield { type, fromCourse, toCourse, from, to }
      }
    }
  }

  // Stop at the first omitted pair. The searchable index stays complete.
  const bridges = []
  for (const bridge of candidates()) {
    if (bridges.length === 1000) return { index, owners, bridges, courseTopics, truncated: true }
    bridges.push(bridge)
  }
  return { index, owners, bridges, courseTopics, truncated: false }
}
