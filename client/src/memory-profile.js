/**
 * One optional declaration per course. Evidence and inferred conclusions
 * stay in the replay projection, never in this local value or a backup.
 */
const MEMORY_PROFILE_STORAGE_KEY = 'dsh-teacher:memory:v1'
const MEMORY_PROFILE_MAX_COURSES = 64
const MEMORY_PROFILE_MAX_BYTES = 64 * 1024

function memoryProfileError(error) {
  return { ok: false, error }
}

// Guard against common accidental credential pastes, not arbitrary secrets.
function memoryProfileText(value) {
  return tutorialText(value)
    && !/(?:api[_ -]?key|password|secret|token|密码|密钥)["']?\s*[:=：]|\bbearer\s+\S+|\b(?:sk-|gh[pousr]_|github_pat_)[\w-]{10,}|-----BEGIN [\w ]*PRIVATE KEY-----/i.test(value)
}

function validMemoryProfile(row) {
  return historyExactKeys(row, ['courseId', 'goal', 'interests', 'revision', 'updatedAt'])
    && tutorialCourseKey(row.courseId) && Number.isSafeInteger(row.revision) && row.revision > 0
    && tutorialTime(row.updatedAt) && memoryProfileText(row.goal) && memoryProfileText(row.interests)
    && row.goal === row.goal.trim() && row.interests === row.interests.trim() && !!(row.goal || row.interests)
}

function parseMemoryProfiles(raw) {
  if (raw === null) return { ok: true, profiles: [] }
  if (typeof raw !== 'string') return memoryProfileError('corrupt')
  if (raw.length > MEMORY_PROFILE_MAX_BYTES || utf8ByteLength(raw) > MEMORY_PROFILE_MAX_BYTES) {
    return memoryProfileError('capacity')
  }
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return memoryProfileError('corrupt')
  }
  if (Number.isInteger(data?.schemaVersion) && data.schemaVersion > 1) return memoryProfileError('unsupported')
  if (!historyExactKeys(data, ['schemaVersion', 'profiles']) || data.schemaVersion !== 1
    || !Array.isArray(data.profiles)) return memoryProfileError('corrupt')
  const { profiles } = data
  if (profiles.length > MEMORY_PROFILE_MAX_COURSES) return memoryProfileError('capacity')
  if (!profiles.every(validMemoryProfile) || new Set(profiles.map(row => row.courseId)).size !== profiles.length) {
    return memoryProfileError('corrupt')
  }
  return { ok: true, profiles }
}

function readMemoryProfile(courseId, storage = getHistoryStorage()) {
  if (!tutorialCourseKey(courseId)) return memoryProfileError('invalid')
  try {
    const state = parseMemoryProfiles(storage.getItem(MEMORY_PROFILE_STORAGE_KEY))
    if (!state.ok) return state
    return { ok: true, profile: state.profiles.find(row => row.courseId === courseId) ?? null }
  } catch {
    return memoryProfileError('unavailable')
  }
}

function writeMemoryProfile(storage, courseId, previous, profile, degraded) {
  const original = storage.getItem(MEMORY_PROFILE_STORAGE_KEY)
  const state = parseMemoryProfiles(original)
  if (!state.ok) return state
  const { profiles } = state
  const index = profiles.findIndex(row => row.courseId === courseId)
  if (!historyJsonEqual(profiles[index] ?? null, previous)) return memoryProfileError('conflict')
  if (profile === null) profiles.splice(index, 1)
  else if (index === -1) profiles.push(profile)
  else profiles[index] = profile
  const raw = JSON.stringify({ schemaVersion: 1, profiles })
  if (profiles.length > MEMORY_PROFILE_MAX_COURSES || utf8ByteLength(raw) > MEMORY_PROFILE_MAX_BYTES) {
    return memoryProfileError('capacity')
  }
  // Without Web Locks this detects intervening changes, but cannot make
  // localStorage compare-and-swap atomic across browsing contexts.
  if (degraded && storage.getItem(MEMORY_PROFILE_STORAGE_KEY) !== original) return memoryProfileError('conflict')
  try {
    if (profiles.length) storage.setItem(MEMORY_PROFILE_STORAGE_KEY, raw)
    else storage.removeItem(MEMORY_PROFILE_STORAGE_KEY)
  } catch (error) {
    return memoryProfileError(historyIsQuotaError(error) ? 'quota' : 'unavailable')
  }
  return degraded ? { ok: true, profile, degraded: true } : { ok: true, profile }
}

async function saveMemoryProfile(courseId, previous, input, now, options = {}) {
  if (!tutorialCourseKey(courseId) || !tutorialTime(now)
    || (previous !== null && (!validMemoryProfile(previous) || previous.courseId !== courseId))
    || (input === null && previous === null)) return memoryProfileError('invalid')
  // Snapshot the declaration the learner submitted before waiting for a lock.
  const expected = previous === null ? null : { ...previous }
  let profile = null
  if (input !== null) {
    if (!historyExactKeys(input, ['goal', 'interests'])) return memoryProfileError('invalid')
    const { goal, interests } = input
    if (!memoryProfileText(goal) || !memoryProfileText(interests)) return memoryProfileError('invalid')
    profile = {
      courseId, goal: goal.trim(), interests: interests.trim(),
      revision: (expected?.revision ?? 0) + 1, updatedAt: now,
    }
    if (!validMemoryProfile(profile) || (expected && now < expected.updatedAt)) return memoryProfileError('invalid')
  }
  try {
    const storage = options.storage === undefined ? getHistoryStorage() : options.storage
    const locks = options.locks === undefined ? globalThis.navigator?.locks : options.locks
    const write = degraded => writeMemoryProfile(storage, courseId, expected, profile, degraded)
    if (!locks?.request) return write(true)
    return await locks.request(MEMORY_PROFILE_STORAGE_KEY, () => write(false))
  } catch {
    return memoryProfileError('unavailable')
  }
}
