// Version 1 ranks one next step per curriculum objective. The ordering is
// ordinal: it makes no prediction about learning gains or diagnostic accuracy.
const TEACHING_MODES = Object.freeze(['balanced', 'weakness', 'diagnosis', 'due', 'manual'])
const TEACHING_ACTIONS = Object.freeze(['explain', 'ask', 'hint', 'counterexample', 'review', 'quiz',
  'experiment', 'assess', 'finish', 'pause', 'clarify'])
const TEACHING_REASONS = Object.freeze(['prerequisite', 'due', 'weak', 'uncertain', 'new', 'familiar',
  'verify', 'practice', 'material', 'experiment', 'misconception', 'missing', 'assessment', 'session',
  'paused', 'completed', 'clarify'])
const TEACHING_EVIDENCE = Object.freeze(['independent', 'diagnostic', 'activity', 'rubric', 'none'])
const TEACHING_EXCLUSIONS = Object.freeze(['permission', 'budget', 'paused', 'skipped', 'completed',
  'unknown', 'cycle', 'conflict', 'missing', 'relation', 'material', 'history', 'practice', 'session', 'topic'])
const TEACHING_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/

const TEACHING_PRIORITY = {
  balanced: ['prerequisite', 'due', 'weak', 'uncertain', 'new'],
  weakness: ['weak', 'prerequisite', 'due', 'uncertain', 'new'],
  diagnosis: ['uncertain', 'new', 'prerequisite', 'due', 'weak'],
  due: ['due', 'prerequisite', 'weak', 'uncertain', 'new'],
  manual: [],
}
const TEACHING_COST = {
  explain: 10, ask: 2, hint: 2, counterexample: 5, review: 5, quiz: 5,
  experiment: 15, assess: 5, finish: 1, pause: 0, clarify: 0,
}
const TEACHING_EXPECTED = {
  explain: 'activity', ask: 'diagnostic', hint: 'activity', counterexample: 'diagnostic',
  review: 'independent', quiz: 'independent', experiment: 'activity', assess: 'rubric',
  finish: 'activity', pause: 'none', clarify: 'none',
}

function teachingLessonStep(session) {
  if (session.status === 'paused') return ['pause', 'paused']
  const next = tutorialNext(session)
  if (next === 'review' || next === 'verify' || session.currentStep === 'verify') return ['assess', 'assessment']
  if (next === 'counterexample') return [next, 'misconception']
  if (next === 'hint' || next === 'explain') return [next, 'missing']
  if (next === 'finish' || next === 'summarize') return ['finish', 'session']
  return ['ask', 'session']
}

function teachingAction(item, skill, target, session) {
  const { objective, activity, reason } = item
  if (['paused', 'skipped'].includes(objective.state)) return ['pause', 'paused']
  if (reason === 'due' && target) return ['review', 'due']
  if (objective.state === 'done') return ['pause', 'completed']
  if (session) return teachingLessonStep(session)
  if (reason === 'prerequisite') {
    if (!target) return ['ask', reason]
    return [skill?.due ? 'review' : 'quiz', reason]
  }
  if (activity === 'quiz' || activity === 'review') {
    return [activity, objective.state === 'verify' ? 'verify' : 'practice']
  }
  if (activity === 'lab') return ['experiment', 'experiment']
  if (activity === 'notes') return ['explain', 'material']
  if (item.issues.includes('history')) return ['clarify', 'clarify']
  if (skill?.status === 'weak' && skill.failedEvidenceCount >= 2) return ['explain', 'weak']
  if (skill?.failedEvidenceCount || skill?.status === 'candidate' || skill?.status === 'unknown') {
    return ['ask', 'uncertain']
  }
  if (skill?.successfulEvidenceCount) return ['assess', 'familiar']
  return ['ask', 'new']
}

function teachingReferences(observations, session, events) {
  const refs = session ? events.filter(event => event?.source === 'tutorial'
    && event.payload?.sessionId === session.sessionId && event.payload.revision === session.revision
    && validateTutorialEvent(event)).map(event => event.id)
    : observations.filter(row => row.independent).reverse().map(row => row.eventId)
  return [...new Set(refs.filter(ref => TEACHING_REF_PATTERN.test(ref)))].slice(0, 4)
}

function decideTeaching(input) {
  return projectTeaching(input).decision
}

function projectTeaching({ course, decks, plan, history, progress, tutorial, now, mode = 'balanced',
  allowed = TEACHING_ACTIONS, minutes = plan?.minutes, goalId = null } = {}) {
  const courseId = tutorialCourseKey(course?.id) ? course.id : null
  const result = { policyVersion: 1, mode, courseId, goalId: null, candidates: [], selected: null }
  if (!TEACHING_MODES.includes(mode) || !validCurriculum(plan) || courseId !== plan.courseId
    || !tutorialTime(now) || !Number.isSafeInteger(minutes) || minutes < 0 || minutes > 480
    || !Array.isArray(allowed) || ![...allowed].every(action => TEACHING_ACTIONS.includes(action))
    || !Array.isArray(course.deckIds) || (course.materials != null && (!Array.isArray(course.materials)
      || course.materials.some(item => !item)))
    || (goalId !== null && !plan.objectives.some(row => row.id === goalId))) return { decision: result, memory: null, items: [] }
  result.goalId = goalId
  const scope = memoryCourseDecks(course, decks).filter(deck => Array.isArray(deck.questions))
  if (!plan.objectives.length) {
    const memory = buildLearningMemory({ course, decks: scope, history, tutorial, now })
    return { decision: result, memory, items: [] }
  }
  // All three views use the same assigned decks and timestamp. Keep the
  // replay within this call so a launch always revalidates current history.
  const { quiz, replay } = projectTutorialQuiz(scope, course, history, progress, now) ?? {}
  const { memory, groups } = projectLearningMemory({ course, decks: scope, history, tutorial, now }, replay)
  const { items } = curriculumFromQuiz(course, scope, plan, memory, quiz)
  const skills = new Map(memory.rows.map(row => [row.knowledgeId, row]))
  const lesson = memory.coverage.tutorial.available && tutorial.sessions.find(row => row?.courseId === courseId)
  const blockedLesson = tutorial !== undefined && (!memory.coverage.tutorial.available || lesson?.updatedAt > now)
  const active = new Set(plan.objectives.filter(row => ['pending', 'started', 'verify'].includes(row.state))
    .map(row => row.knowledgeId))
  const excluded = new Map(plan.objectives.filter(row => !active.has(row.knowledgeId))
    .map(row => [row.knowledgeId, row.state]))
  const priority = TEACHING_PRIORITY[mode]
  const ranks = new Map()
  for (const item of items) {
    const { objective } = item
    if (goalId !== null && objective.id !== goalId) continue
    const prerequisite = item.reason === 'prerequisite' && !['paused', 'skipped'].includes(objective.state)
    const knowledgeId = prerequisite ? item.nextKnowledgeId : objective.knowledgeId
    const skill = skills.get(knowledgeId)
    const exclusions = item.issues.filter(issue => !['practice', 'history', 'topic'].includes(issue))
    const state = prerequisite ? excluded.get(knowledgeId) : objective.state
    if (['skipped', 'paused'].includes(state)) exclusions.push(state)
    let target = item.target
    if (prerequisite) {
      // A dependent's own question is never a check of its foundation.
      const ref = quiz?.targets.get(knowledgeId)
      const question = ref && scope.find(deck => deck.id === ref.deckId).questions.find(q => q.id === ref.questionId)
      target = question ? { ...ref, version: questionVersion(question) } : null
    }
    const tutorialTask = prerequisite || item.activity === 'tutorial'
    const matches = lesson && lesson.goal === (prerequisite ? knowledgeId : objective.title)
      && historyJsonEqual(lesson.topicKnowledgeIds, [knowledgeId]) && !lesson.prerequisiteId
      && (lesson.materialRefs[0]?.materialId ?? null) === (prerequisite ? null : objective.materialId)
    const session = tutorialTask && matches && !blockedLesson && ['active', 'paused'].includes(lesson.status)
      ? lesson : null
    const [action, reason] = teachingAction(item, skill, target, session)
    const evidenceType = TEACHING_EXPECTED[action]
    const independent = evidenceType === 'independent'
    if (state === 'done' && (!independent || !prerequisite && action !== 'review')) exclusions.push('completed')
    if (independent && !target) exclusions.push('practice')
    if ((independent || prerequisite) && item.issues.includes('history')) exclusions.push('history')
    if (action === 'experiment' && !labForTopic(knowledgeId)) exclusions.push('topic')
    if (tutorialTask && !independent && (blockedLesson || lesson && !session)) exclusions.push('session')
    if (session?.status === 'paused' && !exclusions.includes('paused')) exclusions.push('paused')
    if (!allowed.includes(action)) exclusions.push('permission')
    if (TEACHING_COST[action] > minutes) exclusions.push('budget')
    const candidate = {
      action, knowledgeId, objectiveId: objective.id, reason, evidenceType, minutes: TEACHING_COST[action],
      available: !exclusions.length, exclusions,
      refs: teachingReferences(groups.get(knowledgeId) || [], independent ? null : session, tutorial?.events),
      target: independent ? target : null, objective,
    }
    const tier = priority.indexOf(reason)
    ranks.set(candidate, session && mode !== 'manual' ? -1 : tier < 0 ? priority.length : tier)
    result.candidates.push(candidate)
  }
  result.candidates.sort((a, b) => ranks.get(a) - ranks.get(b))
  result.selected = result.candidates.find(row => row.available) ?? null
  const focus = goalId && plan.objectives.find(row => row.id === goalId)
  const check = focus && quiz && memory.coverage.quiz.available && memory.coverage.tutorial.available
    ? learningCheck(groups.get(focus.knowledgeId), now) : null
  return { decision: result, memory, items, check }
}
