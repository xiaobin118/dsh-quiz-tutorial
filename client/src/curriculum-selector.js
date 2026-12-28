// Estimated activity costs. Progress and mastery are never written here.
const CURRICULUM_MINUTES = { tutorial: 10, quiz: 5, notes: 5, lab: 15, review: 5 }

function curriculumGraph(scope, student, relations) {
  const graph = buildKnowledgeGraph(scope, student)
  const nodes = new Map(graph.rows.map(row => [row.id, row]))
  // Legacy decks can define a topic by tag without declaring any edges.
  const known = new Set(graph.rows.filter(row => !row.issues.includes('missing')).map(row => row.id))
  if (!nodes.size) {
    for (const deck of scope) {
      for (const q of deck.questions) {
        if (Array.isArray(q?.knowledgeIds)) for (const id of q.knowledgeIds) known.add(id)
      }
    }
  }
  const stale = new Set()
  for (const { from, to, type } of relations) {
    if (!known.has(from) || !known.has(to)
      || (type === 'prerequisite' && !nodes.get(to)?.prerequisites.includes(from))) {
      stale.add(from)
      stale.add(to)
    }
  }
  return { known, nodes, stale }
}

// Only walk the requested goal's actual prerequisites. Reuse the graph's
// deepest practice suggestion, including its two-observation readiness rule.
// Graph-only topics may have no Quiz question at all but allow a tutorial.
function curriculumPrerequisite(id, nodes, evidence, issues) {
  const root = nodes.get(id)
  if (!root) return null
  const reachable = new Set([id])
  for (const key of reachable) {
    const row = nodes.get(key)
    for (const issue of row.issues) issues.add(issue)
    for (const parent of row.prerequisites) reachable.add(parent)
  }
  if (issues.size) return null
  // Visit ancestors of the suggested check in postorder. A graph shortcut
  // must not let a missing foundation be skipped in favor of its dependent.
  const start = root.nextId ?? id
  const stack = [{ key: start, index: 0 }]
  const visited = new Set([start])
  while (stack.length) {
    const frame = stack.at(-1)
    const parents = nodes.get(frame.key).prerequisites
    if (frame.index === parents.length) {
      stack.pop()
      const row = evidence.get(frame.key)
      if (frame.key !== id && (!row || row.independentEvidenceCount < 2 || row.status !== 'upcoming')) return frame.key
    } else {
      const key = parents[frame.index++]
      if (visited.has(key)) continue
      visited.add(key)
      stack.push({ key, index: 0 })
    }
  }
  return null
}

function buildDailyCurriculum({ course, decks, plan, memory, history, progress, now }) {
  const empty = { items: [], daily: [], totalMinutes: 0 }
  if (!validCurriculum(plan) || course?.id !== plan.courseId || !plan.objectives.length || !tutorialTime(now)) return empty
  const scope = memoryCourseDecks(course, decks).filter(deck => Array.isArray(deck.questions))
  const quiz = tutorialQuizContext(scope, course, history, progress, now)
  return curriculumFromQuiz(course, scope, plan, memory, quiz)
}

function curriculumFromQuiz(course, scope, plan, memory, quiz) {
  const evidence = new Map(quiz?.student.rows.map(row => [row.knowledgeId, row]))
  const summaries = new Map(memory?.rows?.map(row => [row.knowledgeId, row]))
  const { nodes, known, stale } = curriculumGraph(scope, quiz?.student, plan.relations)
  const materials = new Set(course.materials?.map(item => item.id))
  const hasNotes = materials.size || scope.some(deck => deck.notes?.length)
  const targets = new Map()
  function targetFor(id) {
    if (!targets.has(id)) {
      const target = quiz?.targets.get(id)
      const deck = target && scope.find(item => item.id === target.deckId)
      const question = deck?.questions.find(item => item.id === target.questionId)
      targets.set(id, question ? { ...target, version: questionVersion(question) } : null)
    }
    return targets.get(id)
  }

  function task(objective, id, activity, reason, issues, nextKnowledgeId = id) {
    const target = targetFor(id)
    const independent = activity === 'quiz' || activity === 'review'
    if (activity === 'lab' && !labForTopic(id)) issues.add('topic')
    else issues.delete('topic')
    if (!target) issues.add('practice')
    if (!quiz && scope.length) issues.add('history')
    const available = known.has(id) && !issues.has('topic') && !issues.has('material') && (!independent || !!target)
    return {
      objective, nextKnowledgeId, activity, reason, target, available, issues: [...issues],
      completion: independent ? 'independent' : activity, minutes: CURRICULUM_MINUTES[activity],
      canTestOut: !!target && evidence.get(id)?.successfulEvidenceCount > 0,
    }
  }

  const items = plan.objectives.map(objective => {
    const { knowledgeId: id, state, materialId } = objective
    const issues = new Set()
    if (!known.has(id)) issues.add('unknown')
    const row = evidence.get(id)
    const due = ['due', 'overdue'].includes(row?.status)
    // A previously completed activity may have a new due review. Never
    // reopen it, attach a different prerequisite to it or infer mastery.
    const gap = curriculumPrerequisite(id, nodes, evidence, issues)
    const next = state === 'done' ? null : gap
    const activity = state === 'verify' ? 'quiz' : objective.activity
    if (stale.has(id)) issues.add('relation')
    if ((materialId && !materials.has(materialId)) || (activity === 'notes' && !hasNotes)) issues.add('material')
    // Memory is a display projection with no course identity. Never let a
    // stale summary or candidate tutorial assessment supply a Quiz failure.
    const summary = summaries.get(id)
    const current = row && summary?.successfulEvidenceCount === row.successfulEvidenceCount
      && summary.failedEvidenceCount === row.failedEvidenceCount && summary.nextReviewAt === row.nextReviewAt
    const weak = row?.failedEvidenceCount > 0 && (!current || ['weak', 'unstable'].includes(summary.status))
    const reason = next ? 'prerequisite' : due ? 'due' : weak ? 'weak' : state === 'verify' ? 'verify'
      : row?.successfulEvidenceCount ? 'familiar' : 'new'
    return task(objective, id, activity, reason, issues, next ?? id)
  })

  // Stable buckets retain manual order within each tier. Deduplicate shared
  // prerequisite checks and never reintroduce paused or skipped topics.
  const buckets = [[], [], [], []]
  const active = items.filter(({ objective, reason }) => !['paused', 'skipped'].includes(objective.state)
    && (objective.state !== 'done' || reason === 'due'))
  const excluded = new Set(items.filter(item => ['paused', 'skipped'].includes(item.objective.state))
    .map(item => item.objective.knowledgeId))
  const completed = new Set(items.filter(item => item.objective.state === 'done').map(item => item.objective.knowledgeId))
  for (const { objective } of active) {
    excluded.delete(objective.knowledgeId)
    completed.delete(objective.knowledgeId)
  }
  for (const item of active) {
    const { objective, nextKnowledgeId: id, reason, issues } = item
    if (issues.some(issue => ['cycle', 'conflict', 'missing', 'unknown', 'material'].includes(issue))) continue
    if (reason === 'prerequisite') {
      if (excluded.has(id) || (completed.has(id) && !targetFor(id))) continue
      const due = ['due', 'overdue'].includes(evidence.get(id)?.status)
      const activity = targetFor(id) ? (due ? 'review' : 'quiz') : 'tutorial'
      buckets[0].push(task(objective, id, activity, reason, new Set()))
    } else if (reason === 'due' && item.target) {
      buckets[1].push(task(objective, id, 'review', reason, new Set(issues)))
    } else if (item.available && objective.state !== 'done') {
      buckets[reason === 'weak' ? 2 : 3].push(item)
    }
  }
  const daily = []
  const prerequisites = new Set()
  const checks = new Set()
  let totalMinutes = 0
  for (const item of buckets.flat()) {
    const { nextKnowledgeId: id, completion, reason } = item
    if (prerequisites.has(id) || totalMinutes + item.minutes > plan.minutes) continue
    if (completion === 'independent' && checks.has(id)) continue
    if (completion === 'independent') checks.add(id)
    if (reason === 'prerequisite') prerequisites.add(id)
    daily.push(item)
    totalMinutes += item.minutes
  }
  return { items, daily, totalMinutes }
}
