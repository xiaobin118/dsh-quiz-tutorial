// One browser value for all course plans and their single-step undo snapshots.
// Revision zero is virtual. Clearing a course removes its entire stored row.
const CURRICULUM_STORAGE_KEY = 'dsh-teacher:curriculum:v1'
const CURRICULUM_MAX_COURSES = 32
const CURRICULUM_MAX_BYTES = 256 * 1024

function curriculumStoreError(error) {
  return { ok: false, error }
}

function parseCurriculumStore(raw) {
  if (raw === null) return { ok: true, plans: [] }
  if (typeof raw !== 'string') return curriculumStoreError('corrupt')
  if (raw.length > CURRICULUM_MAX_BYTES || utf8ByteLength(raw) > CURRICULUM_MAX_BYTES) {
    return curriculumStoreError('capacity')
  }
  try {
    const data = JSON.parse(raw)
    if (Number.isInteger(data?.schemaVersion) && data.schemaVersion > 1) return curriculumStoreError('unsupported')
    if (!historyExactKeys(data, ['schemaVersion', 'plans']) || data.schemaVersion !== 1
      || !Array.isArray(data.plans)) return curriculumStoreError('corrupt')
    const { plans } = data
    if (plans.length > CURRICULUM_MAX_COURSES) return curriculumStoreError('capacity')
    const seen = new Set()
    for (const plan of plans) {
      if (Number.isInteger(plan?.schemaVersion) && plan.schemaVersion > 1) return curriculumStoreError('unsupported')
      if (!validCurriculum(plan) || !plan.revision || seen.has(plan.courseId)) return curriculumStoreError('corrupt')
      seen.add(plan.courseId)
    }
    return { ok: true, plans }
  } catch {
    return curriculumStoreError('corrupt')
  }
}

function readCurriculum(courseId, storage = getHistoryStorage()) {
  if (!tutorialCourseKey(courseId)) return curriculumStoreError('invalid')
  try {
    const state = parseCurriculumStore(storage.getItem(CURRICULUM_STORAGE_KEY))
    if (!state.ok) return state
    return { ok: true, plan: state.plans.find(row => row.courseId === courseId) ?? emptyCurriculum(courseId) }
  } catch {
    return curriculumStoreError('unavailable')
  }
}

function writeCurriculum(storage, expected, plan, degraded) {
  const original = storage.getItem(CURRICULUM_STORAGE_KEY)
  const state = parseCurriculumStore(original)
  if (!state.ok) return state
  const { plans } = state
  const index = plans.findIndex(row => row.courseId === expected.courseId)
  // A course may have been cleared and recreated with the same revision.
  if (index < 0 ? expected.revision !== 0 || plan === null : !historyJsonEqual(plans[index], expected)) {
    return curriculumStoreError('conflict')
  }
  if (plan === null) plans.splice(index, 1)
  else if (index < 0) plans.push(plan)
  else plans[index] = plan
  const raw = JSON.stringify({ schemaVersion: 1, plans })
  if (plans.length > CURRICULUM_MAX_COURSES || utf8ByteLength(raw) > CURRICULUM_MAX_BYTES) {
    return curriculumStoreError('capacity')
  }
  // The fallback catches intervening edits but localStorage offers no atomic
  // compare-and-swap between this last check and the single write.
  if (degraded && storage.getItem(CURRICULUM_STORAGE_KEY) !== original) return curriculumStoreError('conflict')
  try {
    if (plans.length) storage.setItem(CURRICULUM_STORAGE_KEY, raw)
    else storage.removeItem(CURRICULUM_STORAGE_KEY)
  } catch (error) {
    return curriculumStoreError(historyIsQuotaError(error) ? 'quota' : 'unavailable')
  }
  const result = { ok: true, plan: plan ?? emptyCurriculum(expected.courseId) }
  if (degraded) result.degraded = true
  return result
}

async function commitCurriculum(previous, action, now, options = {}) {
  if (!validCurriculum(previous) || !tutorialTime(now) || (action === null && previous.revision === 0)) {
    return curriculumStoreError('invalid')
  }
  // Capture both nested snapshots before waiting for the lock, without
  // invoking a caller's toJSON hook to decide which course to update.
  const expected = { ...previous, ...curriculumSnapshot(previous),
    undo: previous.undo === null ? null : curriculumSnapshot(previous.undo) }
  const next = action === null ? { ok: true, plan: null } : changeCurriculum(expected, action, now)
  if (!next.ok) return next
  try {
    const storage = options.storage === undefined ? getHistoryStorage() : options.storage
    const locks = options.locks === undefined ? globalThis.navigator?.locks : options.locks
    const write = degraded => writeCurriculum(storage, expected, next.plan, degraded)
    if (!locks?.request) return write(true)
    return await locks.request(CURRICULUM_STORAGE_KEY, () => write(false))
  } catch {
    // A denied lock must not silently downgrade to an unlocked write.
    return curriculumStoreError('unavailable')
  }
}
