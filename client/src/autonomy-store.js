// Only explicitly selected settings are retained. Never import free text from
// the memory profile, infer a preference from activity or keep a deleted copy.
const AUTONOMY_STORAGE_KEY = 'dsh-teacher:autonomy:v1'
const AUTONOMY_MAX_COURSES = 64
const AUTONOMY_MAX_BYTES = 32 * 1024
const AUTONOMY_FIELDS = ['enabled', 'style', 'challenge', 'scene', 'minutes', 'showProgress']

function autonomyError(error) {
  return { ok: false, error }
}

function validAutonomyProfile(row) {
  return historyExactKeys(row, ['courseId', ...AUTONOMY_FIELDS, 'revision', 'updatedAt'])
    && tutorialCourseKey(row.courseId) && Number.isSafeInteger(row.revision) && row.revision > 0
    && tutorialTime(row.updatedAt) && typeof row.enabled === 'boolean' && typeof row.showProgress === 'boolean'
    && ['direct', 'socratic'].includes(row.style) && ['gentle', 'standard', 'stretch'].includes(row.challenge)
    && ['plain', 'os', 'game', 'llm', 'math'].includes(row.scene)
    && Number.isInteger(row.minutes) && row.minutes >= 5 && row.minutes <= 480
}

function parseAutonomyProfiles(raw) {
  if (raw === null) return { ok: true, profiles: [] }
  if (typeof raw !== 'string') return autonomyError('corrupt')
  if (raw.length > AUTONOMY_MAX_BYTES || utf8ByteLength(raw) > AUTONOMY_MAX_BYTES) return autonomyError('capacity')
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return autonomyError('corrupt')
  }
  if (Number.isInteger(data?.schemaVersion) && data.schemaVersion > 1) return autonomyError('unsupported')
  if (!historyExactKeys(data, ['schemaVersion', 'profiles']) || data.schemaVersion !== 1
    || !Array.isArray(data.profiles)) return autonomyError('corrupt')
  const { profiles } = data
  if (profiles.length > AUTONOMY_MAX_COURSES) return autonomyError('capacity')
  if (!profiles.every(validAutonomyProfile) || new Set(profiles.map(row => row.courseId)).size !== profiles.length) {
    return autonomyError('corrupt')
  }
  return { ok: true, profiles }
}

function readAutonomyProfiles(storage = getHistoryStorage()) {
  try {
    return parseAutonomyProfiles(storage.getItem(AUTONOMY_STORAGE_KEY))
  } catch {
    return autonomyError('unavailable')
  }
}

function readAutonomy(courseId, storage = getHistoryStorage()) {
  if (!tutorialCourseKey(courseId)) return autonomyError('invalid')
  const state = readAutonomyProfiles(storage)
  if (!state.ok) return state
  return { ok: true, profile: state.profiles.find(row => row.courseId === courseId) ?? null }
}

function writeAutonomy(storage, courseId, previous, profile, degraded) {
  const original = storage.getItem(AUTONOMY_STORAGE_KEY)
  const state = parseAutonomyProfiles(original)
  if (!state.ok) return state
  const { profiles } = state
  const index = profiles.findIndex(row => row.courseId === courseId)
  if (!historyJsonEqual(profiles[index] ?? null, previous)) return autonomyError('conflict')
  if (profile === null) profiles.splice(index, 1)
  else if (index === -1) profiles.push(profile)
  else profiles[index] = profile
  const raw = JSON.stringify({ schemaVersion: 1, profiles })
  if (profiles.length > AUTONOMY_MAX_COURSES || utf8ByteLength(raw) > AUTONOMY_MAX_BYTES) {
    return autonomyError('capacity')
  }
  // A second read detects intervening changes, but does not make localStorage
  // writes atomic across tabs when the browser lacks Web Locks.
  if (degraded && storage.getItem(AUTONOMY_STORAGE_KEY) !== original) return autonomyError('conflict')
  try {
    if (profiles.length) storage.setItem(AUTONOMY_STORAGE_KEY, raw)
    else storage.removeItem(AUTONOMY_STORAGE_KEY)
  } catch (error) {
    return autonomyError(historyIsQuotaError(error) ? 'quota' : 'unavailable')
  }
  return degraded ? { ok: true, profile, degraded: true } : { ok: true, profile }
}

async function commitAutonomy(courseId, previous, fields, now, options = {}) {
  if (!tutorialCourseKey(courseId) || !tutorialTime(now)
    || (previous !== null && (!validAutonomyProfile(previous) || previous.courseId !== courseId))
    || (fields === null && previous === null)) return autonomyError('invalid')
  // Snapshot only scalar fields before waiting for the browser write lock.
  const expected = previous === null ? null : { ...previous }
  let profile = null
  if (fields !== null) {
    if (!historyExactKeys(fields, AUTONOMY_FIELDS)) return autonomyError('invalid')
    profile = { courseId, ...fields, revision: (expected?.revision ?? 0) + 1, updatedAt: now }
    if (!validAutonomyProfile(profile) || (expected && now < expected.updatedAt)) return autonomyError('invalid')
  }
  try {
    const storage = options.storage === undefined ? getHistoryStorage() : options.storage
    const locks = options.locks === undefined ? globalThis.navigator?.locks : options.locks
    const write = degraded => writeAutonomy(storage, courseId, expected, profile, degraded)
    if (!locks?.request) return write(true)
    return await locks.request(AUTONOMY_STORAGE_KEY, () => write(false))
  } catch {
    return autonomyError('unavailable')
  }
}
