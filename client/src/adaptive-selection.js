/**
 * @module adaptive-selection
 * Local ranking of independent tasks. Only metadata leaves this selector.
 * No grading, storage access or writes to the model or schedule.
 */

function adaptiveBinaryEntropy(p) {
  return p === 0 || p === 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p)
}

// I(mastery; answer) = H(answer) - E[H(answer | mastery)], in bits.
// This measures expected uncertainty reduction under BKT, not learning gain.
function bktInformationGain(p, parameters = {}) {
  bktProbability(p, 'p')
  const { g, s } = bktParameters(parameters)
  if (p === 0 || p === 1) return 0
  const correct = p * (1 - s) + (1 - p) * g
  const gain = adaptiveBinaryEntropy(correct)
    - p * adaptiveBinaryEntropy(s) - (1 - p) * adaptiveBinaryEntropy(g)
  return Math.min(1, Math.max(0, gain))
}

const ADAPTIVE_PRIORITIES = Object.freeze(['failure', 'overdue', 'due', 'diagnostic', 'new', 'upcoming'])

function adaptiveReason(row) {
  if (!row) return 'new'
  if (row.reviewReason === 'independent_failure') return 'failure'
  return ['overdue', 'due', 'upcoming'].includes(row.status) ? row.status : 'diagnostic'
}

function selectAdaptiveQuestions(options) {
  return rankIndependentQuestions(options).slice(0, 3)
}

function rankIndependentQuestions({
  decks = [], attempts = [], answers = {}, student, unresolvedIds = new Set(), excludedKeys = new Set(),
  subject = null, transferGaps = null,
} = {}) {
  if (!Array.isArray(decks)) return []
  const rows = new Map()
  for (const row of Array.isArray(student?.rows) ? student.rows : []) {
    if (row?.knowledgeId) rows.set(row.knowledgeId, row)
  }
  const blocked = new Set(excludedKeys)
  const families = new Set()
  function markFamily(item) {
    if (!item.variantFamilyId || !Array.isArray(item.knowledgeIds)) return
    for (const id of item.knowledgeIds) families.add(JSON.stringify([id, item.variantFamilyId]))
  }
  for (const attempt of Array.isArray(attempts) ? attempts : []) {
    if (!attempt?.deckId || !attempt.questionId) continue
    blocked.add(JSON.stringify([attempt.deckId, attempt.questionId]))
    markFamily(attempt)
  }
  // A saved answer may outlive a pruned event, and a deck revision may add
  // family metadata. Check exposure across all folders before filtering.
  for (const deck of decks) {
    if (!deck?.id || !Array.isArray(deck.questions)) continue
    for (const question of deck.questions) {
      if (!question?.id) continue
      const key = JSON.stringify([deck.id, question.id])
      if (blocked.has(key) || storedQuizAnswer(answers, deck.id, question.id) !== undefined) {
        blocked.add(key)
        markFamily(question)
      }
    }
  }

  const priorGain = bktInformationGain(bktParameters().p0)
  // Only Teacher supplies transfer gaps. Keep the tie-breaker private and
  // below skill ordering so it cannot displace a targeted diagnostic check.
  const preferred = new WeakSet()
  function compare(a, b) {
    return ADAPTIVE_PRIORITIES.indexOf(a.reason) - ADAPTIVE_PRIORITIES.indexOf(b.reason)
      || Number(!!b.verificationTarget) - Number(!!a.verificationTarget)
      || (b.informationGain ?? priorGain) - (a.informationGain ?? priorGain)
      || learningCoreCompareCodePoints(a.knowledgeId, b.knowledgeId)
      || Number(preferred.has(b)) - Number(preferred.has(a))
      || learningCoreCompareCodePoints(a.deckId, b.deckId)
      || learningCoreCompareCodePoints(a.questionId, b.questionId)
  }
  const best = new Map()
  for (const deck of decks) {
    if (typeof deck?.id !== 'string' || !deck.id.trim() || !Array.isArray(deck.questions)) continue
    const folder = folderKeyOf(deck)
    if (subject !== null && folder !== subject) continue
    for (const [questionIndex, question] of deck.questions.entries()) {
      if (typeof question?.id !== 'string' || !question.id.trim()) continue
      if (!Array.isArray(question.knowledgeIds) || question.knowledgeIds.length !== 1) continue
      const [knowledgeId] = question.knowledgeIds
      if (typeof knowledgeId !== 'string' || !HISTORY_STABLE_ID_PATTERN.test(knowledgeId)) continue
      if (blocked.has(JSON.stringify([deck.id, question.id]))) continue
      if (question.variantFamilyId && families.has(JSON.stringify([knowledgeId, question.variantFamilyId]))
        && !quizNovelVariant(question.variant?.type)) continue
      const targets = Array.isArray(question.verificationTargets) ? question.verificationTargets : []
      const verificationTarget = targets.filter(id => typeof id === 'string'
        && HISTORY_STABLE_ID_PATTERN.test(id) && unresolvedIds.has(id)).sort(learningCoreCompareCodePoints)[0] ?? null
      // The BKT observation model is skill-specific, not item-specific.
      // Reuse the score even when the prior candidate is replaced.
      const previous = best.get(knowledgeId)
      const row = rows.get(knowledgeId)
      const p = row?.masteryEstimate
      const candidate = {
        deckId: deck.id,
        questionId: question.id,
        questionIndex,
        deckTitle: typeof deck.title === 'string' ? deck.title : '',
        subject: folder,
        knowledgeId,
        reason: adaptiveReason(row),
        verificationTarget,
        informationGain: previous ? previous.informationGain
          : Number.isFinite(p) && p >= 0 && p <= 1 ? bktInformationGain(p) : null,
      }
      if (question.variant?.type === 'transfer' && transferGaps?.has(knowledgeId)) preferred.add(candidate)
      if (!previous || compare(candidate, previous) < 0) best.set(knowledgeId, candidate)
    }
  }
  return [...best.values()].sort(compare)
}
