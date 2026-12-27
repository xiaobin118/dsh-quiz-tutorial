// Course-local display projection. Reuse merged graph diagnostics and plan
// identity rules. No annotation can create a prerequisite or affect grading.
function buildRelationIndex(rows, relations = [], decks = []) {
  const list = value => Array.isArray(value) ? value : []
  const validId = id => typeof id === 'string' && HISTORY_STABLE_ID_PATTERN.test(id)
  const points = new Map()
  for (const row of list(rows)) {
    if (!validId(row?.id)) continue
    points.set(row.id, { id: row.id, label: typeof row.label === 'string' ? row.label : '',
      issues: [...list(row.issues)] })
  }

  // The existing Quiz graph intentionally returns no rows for tag-only
  // catalogues. In a course these tags can still have learner annotations.
  if (!points.size) {
    for (const deck of list(decks)) {
      for (const question of list(deck?.questions)) {
        for (const id of list(question?.knowledgeIds)) {
          if (validId(id) && !points.has(id)) points.set(id, { id, label: '', issues: [] })
        }
      }
    }
  }

  const unique = new Map()
  for (const row of list(rows)) {
    if (!points.has(row?.id)) continue
    for (const from of list(row.prerequisites)) {
      if (!points.has(from)) continue
      const edge = { from, to: row.id, type: 'prerequisite' }
      unique.set(curriculumRelationKey(edge), edge)
    }
  }

  const stale = new Set()
  const defined = id => points.has(id) && !points.get(id).issues.includes('missing')
  for (const relation of list(relations)) {
    if (!validCurriculumRelation(relation)) continue
    const key = curriculumRelationKey(relation)
    const { from, to, type } = relation
    if (!defined(from) || !defined(to) || (type === 'prerequisite' && !unique.has(key))) {
      stale.add(key)
      continue
    }
    if (type === 'related' && from > to) unique.set(key, { from: to, to: from, type })
    else unique.set(key, { from, to, type })
  }

  const nodes = [...points.values()].sort((a, b) => learningCoreCompareCodePoints(a.id, b.id))
  const byId = new Map(nodes.map(node => [node.id, node]))
  const links = new Map(nodes.map(node => [node.id, []]))
  const order = { prerequisite: 0, composition: 1, related: 2 }
  const edges = [...unique.values()].sort((a, b) => order[a.type] - order[b.type]
    || learningCoreCompareCodePoints(a.from, b.from) || learningCoreCompareCodePoints(a.to, b.to))
  for (const edge of edges) {
    links.get(edge.from).push(edge)
    if (edge.from !== edge.to) links.get(edge.to).push(edge)
  }

  // Prefer a healthy hub. Retain a deterministic entry for all-issue graphs.
  const healthy = nodes.some(node => !node.issues.length)
  let defaultId = null
  for (const node of nodes) {
    if (healthy && node.issues.length) continue
    if (defaultId === null || links.get(node.id).length > links.get(defaultId).length) defaultId = node.id
  }
  return { nodes, edges, byId, links, defaultId, staleCount: stale.size }
}
