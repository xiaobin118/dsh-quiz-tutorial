// A shortest chain explains how the starting point leads to the goal.
// The study order also includes foundations on every other required branch.
function knowledgePath(index, startId, goalId) {
  if (!index.byId.has(goalId) || (startId != null && !index.byId.has(startId))) {
    return { status: 'unknown', path: [], order: [], blocked: [] }
  }

  // Reverse BFS discovers only the goal's prerequisites. Keep private rows
  // for knowledgeGraphPostorder, which marks individual cycle members.
  const nodes = new Map()
  const queue = []
  function discover(id, distance) {
    if (!nodes.has(id)) {
      const point = index.byId.get(id)
      const row = { issues: point ? [...point.issues] : ['missing'], prerequisites: [], dependents: [] }
      const node = { id, distance, next: null, prerequisites: new Set(), row }
      nodes.set(id, node)
      queue.push(node)
    }
    return nodes.get(id)
  }
  discover(goalId, 0)
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]
    for (const { from, to, type } of index.links.get(current.id) ?? []) {
      if (type !== 'prerequisite' || to !== current.id || current.prerequisites.has(from)) continue
      current.prerequisites.add(from)
      const parent = discover(from, current.distance + 1)
      parent.row.dependents.push(current.id)
      // Break equal-distance ties at the next step from the start, even
      // when the reverse search happened to find another route first.
      if (parent.distance === current.distance + 1
        && (!parent.next || learningCoreCompareCodePoints(current.id, parent.next.id) < 0)) {
        parent.next = current
      }
    }
    current.row.prerequisites = [...current.prerequisites].sort(learningCoreCompareCodePoints)
  }

  const ordered = knowledgeGraphPostorder(nodes)
  const blocked = ordered.filter(node => node.row.issues.length)
    .map(node => node.id).sort(learningCoreCompareCodePoints)
  if (blocked.length) return { status: 'unsafe', path: [], order: [], blocked }

  const order = ordered.map(node => node.id)
  if (startId == null) return { status: 'ok', path: [], order, blocked }
  if (!nodes.has(startId)) return { status: 'unreachable', path: [], order, blocked }

  const path = []
  for (let node = nodes.get(startId); node; node = node.next) path.push(node.id)
  return { status: 'ok', path, order, blocked }
}
