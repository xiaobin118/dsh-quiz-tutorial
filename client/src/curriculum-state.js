// Learner-owned plans. Activity state never writes evidence. The caller checks
// approved relations against the current course graph before submitting them.
const CURRICULUM_MAX_OBJECTIVES = 24
const CURRICULUM_MAX_RELATIONS = 48
const CURRICULUM_ACTIVITIES = ['tutorial', 'quiz', 'notes', 'lab', 'review']
const CURRICULUM_STATES = ['pending', 'started', 'verify', 'done', 'paused', 'skipped']
const CURRICULUM_FIELDS = ['minutes', 'objectives', 'relations']
const CURRICULUM_ACTIONS = {
  add: ['objective'], edit: ['objective'], state: ['id', 'state'], move: ['id', 'delta'],
  minutes: ['minutes'], relation: ['relation'], unlink: ['relation'], remove: ['id'], undo: [],
}

function emptyCurriculum(courseId) {
  if (!tutorialCourseKey(courseId)) return null
  return { schemaVersion: 1, courseId, revision: 0, updatedAt: 0,
    minutes: 30, objectives: [], relations: [], undo: null }
}

function validCurriculumObjective(row) {
  return historyExactKeys(row, ['id', 'title', 'knowledgeId', 'materialId', 'activity', 'state'])
    && tutorialIds([row.id], 1) && tutorialIds([row.knowledgeId], 1)
    && (row.materialId === null || tutorialCourseKey(row.materialId))
    && memoryProfileText(row.title) && row.title.length > 0 && row.title.length <= 160
    && row.title.trim() === row.title
    && CURRICULUM_ACTIVITIES.includes(row.activity) && CURRICULUM_STATES.includes(row.state)
}

function validCurriculumRelation(row) {
  return historyExactKeys(row, ['from', 'to', 'type']) && tutorialIds([row.from, row.to], 2)
    && ['related', 'composition', 'prerequisite'].includes(row.type)
}

function curriculumRelationKey({ type, from, to }) {
  const pair = type === 'related' && from > to ? [to, from] : [from, to]
  return [type, ...pair].join(':')
}

function validCurriculumContents({ minutes, objectives, relations }) {
  return Number.isInteger(minutes) && minutes >= 5 && minutes <= 480
    && tutorialList(objectives, CURRICULUM_MAX_OBJECTIVES, validCurriculumObjective)
    && new Set(objectives.map(row => row.id)).size === objectives.length
    && tutorialList(relations, CURRICULUM_MAX_RELATIONS, validCurriculumRelation)
    && new Set(relations.map(curriculumRelationKey)).size === relations.length
}

function validCurriculum(plan) {
  if (!historyExactKeys(plan, ['schemaVersion', 'courseId', 'revision', 'updatedAt', ...CURRICULUM_FIELDS, 'undo'])
    || plan.schemaVersion !== 1 || !tutorialCourseKey(plan.courseId) || !tutorialTime(plan.updatedAt)
    || !Number.isSafeInteger(plan.revision) || plan.revision < 0 || !validCurriculumContents(plan)) return false
  if (plan.revision === 0) return historyJsonEqual(plan, emptyCurriculum(plan.courseId))
  return plan.undo === null
    || (historyExactKeys(plan.undo, CURRICULUM_FIELDS) && validCurriculumContents(plan.undo))
}

function curriculumSnapshot({ minutes, objectives, relations }) {
  return { minutes, objectives: objectives.map(row => ({ ...row })), relations: relations.map(row => ({ ...row })) }
}

function changeCurriculum(plan, action, now) {
  const invalid = { ok: false, error: 'invalid' }
  const capacity = { ok: false, error: 'capacity' }
  if (!validCurriculum(plan) || typeof action?.type !== 'string' || !historyOwn(CURRICULUM_ACTIONS, action.type)
    || !historyExactKeys(action, ['type', 'revision', ...CURRICULUM_ACTIONS[action.type]])
    || !Number.isSafeInteger(action.revision) || action.revision < 0) return invalid
  if (action.revision !== plan.revision) return { ok: false, error: 'conflict' }
  if (!tutorialTime(now) || now < plan.updatedAt) return invalid
  if (plan.revision === Number.MAX_SAFE_INTEGER) return capacity

  const { type, objective, relation, delta } = action
  if (type === 'undo' && !plan.undo) return invalid
  const next = curriculumSnapshot(type === 'undo' ? plan.undo : plan)
  const { objectives, relations } = next
  if (type === 'add' || type === 'edit') {
    if (!validCurriculumObjective(objective)) return invalid
    const index = objectives.findIndex(row => row.id === objective.id)
    if (type === 'add') {
      if (index !== -1 || objective.state !== 'pending') return invalid
      if (objectives.length === CURRICULUM_MAX_OBJECTIVES) return capacity
      objectives.push({ ...objective })
    } else {
      const previous = objectives[index]
      if (!previous || previous.state !== objective.state) return invalid
      // A different task cannot inherit completion of the old one.
      const sameTask = previous.knowledgeId === objective.knowledgeId && previous.activity === objective.activity
        && previous.materialId === objective.materialId
      objectives[index] = { ...objective, state: sameTask ? previous.state : 'pending' }
    }
  } else if (type === 'state' || type === 'move' || type === 'remove') {
    const index = objectives.findIndex(row => row.id === action.id)
    if (index === -1) return invalid
    if (type === 'remove') objectives.splice(index, 1)
    if (type === 'state') objectives[index].state = action.state
    if (type === 'move') {
      if (![1, -1].includes(delta) || !objectives[index + delta]) return invalid
      const [moved] = objectives.splice(index, 1)
      objectives.splice(index + delta, 0, moved)
    }
  } else if (type === 'relation' || type === 'unlink') {
    if (!validCurriculumRelation(relation)) return invalid
    const key = curriculumRelationKey(relation)
    const index = relations.findIndex(row => curriculumRelationKey(row) === key)
    if (type === 'relation') {
      if (index !== -1) return invalid
      if (relations.length === CURRICULUM_MAX_RELATIONS) return capacity
      relations.push({ ...relation })
    } else {
      if (index === -1) return invalid
      relations.splice(index, 1)
    }
  } else if (type === 'minutes') next.minutes = action.minutes

  const previous = curriculumSnapshot(plan)
  if (!validCurriculumContents(next) || historyJsonEqual(next, previous)) return invalid
  return { ok: true, plan: { ...plan, ...next, updatedAt: now, revision: plan.revision + 1,
    undo: type === 'undo' ? null : previous } }
}
