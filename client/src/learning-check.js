// Input is one course skill's chronological observations from projectLearningMemory.
// These counts describe recorded tasks. They never update mastery or the review clock.
function learningCheckEvidence(observations = [], now = Infinity) {
  const retention = { success: 0, failure: 0 }
  let independent = 0
  let transfer = 0
  let anchor = null
  let failed = false
  let delayedSinceFailure = false
  let transferSinceFailure = false
  for (const item of observations) {
    if (!Number.isFinite(item.timestamp) || item.timestamp > now) continue
    if (item.source === 'tutorial' && item.outcome === 'rejected') continue
    // A hint, repeated item or guided response interrupts the gap even when
    // it contributes no score. The next independent success starts a new gap.
    if (item.source !== 'quiz' || item.independent !== true || item.exposed
      || (item.outcome !== 'success' && item.outcome !== 'failure')) {
      anchor = null
      continue
    }
    const delayed = anchor !== null && item.timestamp - anchor >= REVIEW_DAY_MS
    if (delayed) retention[item.outcome]++
    failed = item.outcome === 'failure'
    if (failed) {
      anchor = null
      delayedSinceFailure = false
      transferSinceFailure = false
      continue
    }
    independent++
    anchor = item.timestamp
    if (delayed) delayedSinceFailure = true
    if (item.dimension === 'transfer') {
      transfer++
      transferSinceFailure = true
    }
  }
  return { retention, independent, transfer, anchor, failed, delayedSinceFailure, transferSinceFailure }
}

function learningCheck(observations, now) {
  const { retention, independent, transfer, anchor, failed, delayedSinceFailure, transferSinceFailure } =
    learningCheckEvidence(observations, now)
  // Preserve the cumulative counts while choosing the next task from the
  // evidence since the last error. Old wins cannot mask a new difficulty.
  let step = 'recall'
  if (failed) step = 'repair'
  else if (anchor !== null) {
    if (!delayedSinceFailure && now - anchor >= REVIEW_DAY_MS) step = 'delayed'
    else if (!transferSinceFailure) step = 'transfer'
    else step = delayedSinceFailure ? 'extend' : 'wait'
  }
  return { step, independent, delayed: retention.success, transfer }
}
