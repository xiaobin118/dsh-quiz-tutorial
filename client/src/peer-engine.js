// Pure, bounded proposal review. Only validated, explicitly supplied actions
// advance a session. A local check cannot establish who performed a review.
const PEER_WINDOW_MS = 60 * 60 * 1000
const PEER_TRACE_LIMIT = 7 // start, draft, review, revise, draft, review, decision
const PEER_CHECKPOINT_LIMIT = 32 * 1024

function peerStart(courseId, id, now) {
  if (!tutorialCourseKey(courseId) || !validPeerId(id)
    || !tutorialTime(now) || !tutorialTime(now + PEER_WINDOW_MS)) return null
  return {
    schemaVersion: 1, courseId, id, round: 1, phase: 'draft', draft: null, review: null,
    previous: null, issues: [], expiresAt: now + PEER_WINDOW_MS, trace: [{ type: 'start', at: now }],
  }
}

function peerExpected(draft) {
  return 16 * draft.pfn + draft.address % 16
}

function peerIssues(draft, review) {
  const expected = peerExpected(draft)
  const issues = []
  if (draft.answer !== expected) issues.push('draft')
  if (review.answer !== expected) issues.push('review')
  if (review.quality === 'reject') issues.push('quality')
  if (!draft.options.includes(expected)) issues.push('missing')
  return issues
}

// The caller must start from a freshly constructed or replayed state.
function peerApply(state, action, now) {
  const { phase, trace, draft, review, issues } = state
  if (!tutorialTime(now) || now < trace.at(-1).at || trace.length >= PEER_TRACE_LIMIT
    || !['draft', 'review', 'decision'].includes(phase)) return null
  const type = action?.type
  if (type !== 'cancel' && now >= state.expiresAt) return null
  const event = { type, at: now }
  const next = { ...state, trace: [...trace, event] }
  if (type === 'draft' || type === 'review') {
    if (type !== phase || !historyExactKeys(action, ['type', 'payload'])
      || !validPeerPayload(action.payload, state.id, state.round, type)) return null
    // A restored checkpoint can fork. A response must match this branch's exact item.
    if (type === 'review' && (action.payload.address !== draft.address || action.payload.pfn !== draft.pfn
      || !historyJsonEqual(action.payload.options, draft.options))) return null
    event.payload = historyCloneValue(action.payload)
    next[type] = historyCloneValue(event.payload)
    next.phase = type === 'draft' ? 'review' : 'decision'
    if (type === 'review') next.issues = peerIssues(draft, next.review)
    return next
  }
  if (!historyExactKeys(action, ['type'])) return null
  if (type === 'cancel') return { ...next, phase: 'cancelled' }
  if (phase !== 'decision') return null
  if (type === 'reject') return { ...next, phase: 'rejected' }
  if (type === 'accept' && !issues.length) return { ...next, phase: 'accepted' }
  if (type === 'revise' && state.round === 1) {
    return { ...next, phase: 'draft', round: 2, draft: null, review: null, issues: [],
      previous: { draft, review, issues } }
  }
  return null
}

// Never trust a checkpoint's cached verdict, deadline or previous proposal.
// Rebuild all of them from the bounded action history before using the state.
function peerReplay(state) {
  const trace = state?.trace
  if (state?.schemaVersion !== 1 || !Array.isArray(trace) || !trace.length
    || trace.length > PEER_TRACE_LIMIT || trace[0]?.type !== 'start') return null
  let replay = peerStart(state.courseId, state.id, trace[0].at)
  if (!replay) return null
  for (const event of trace.slice(1)) {
    if (!event || typeof event !== 'object') return null
    const { at, ...action } = event
    replay = peerApply(replay, action, at)
    if (!replay) return null
  }
  return historyJsonEqual(replay, state) ? replay : null
}

function peerAdvance(state, action, now) {
  const replay = peerReplay(state)
  return replay && peerApply(replay, action, now)
}

function peerRestore(text, courseId, now) {
  if (typeof text !== 'string' || text.length > PEER_CHECKPOINT_LIMIT || !tutorialTime(now)) return null
  try {
    const state = peerReplay(JSON.parse(text))
    if (!state || state.courseId !== courseId || now < state.trace.at(-1).at || now >= state.expiresAt) return null
    // Only the compact, exact export is accepted. Duplicate JSON keys, which
    // JSON.parse would silently collapse, cannot survive this round trip.
    return JSON.stringify(state) === text.trim() ? state : null
  } catch {
    return null
  }
}
