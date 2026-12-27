// A view is a named course filter. It has no copy of the catalogue, learner
// profile or evidence, and removing it touches only this browser key.
const GLOBAL_VIEWS_KEY = 'dsh-teacher:global-views:v1'
const GLOBAL_VIEW_NAME_MAX = 48
const GLOBAL_VIEW_COURSES_MAX = 128
const GLOBAL_VIEWS_MAX = 32
const GLOBAL_VIEWS_MAX_BYTES = 256 * 1024

function globalViewsError(error) {
  return { ok: false, error }
}

function validGlobalViewName(name) {
  return memoryProfileText(name) && name.length > 0 && name.length <= GLOBAL_VIEW_NAME_MAX
    && name === name.trim() && !/[\u2028-\u202e\u2066-\u2069]/.test(name)
}

function validGlobalViews(views) {
  if (!Array.isArray(views) || views.length > GLOBAL_VIEWS_MAX) return false
  const names = new Set()
  for (const view of views) {
    if (!historyExactKeys(view, ['name', 'courseIds']) || !validGlobalViewName(view.name)
      || names.has(view.name)) return false
    names.add(view.name)
    const ids = view.courseIds
    if (!Array.isArray(ids) || !ids.length || ids.length > GLOBAL_VIEW_COURSES_MAX
      || new Set(ids).size !== ids.length || ![...ids].every(tutorialCourseKey)) return false
  }
  return true
}

function parseGlobalViews(raw) {
  if (raw === null) return { ok: true, views: [] }
  if (typeof raw !== 'string') return globalViewsError('invalid')
  if (raw.length > GLOBAL_VIEWS_MAX_BYTES || utf8ByteLength(raw) > GLOBAL_VIEWS_MAX_BYTES) {
    return globalViewsError('capacity')
  }
  try {
    const data = JSON.parse(raw)
    if (!historyExactKeys(data, ['schemaVersion', 'views']) || data.schemaVersion !== 1
      || !validGlobalViews(data.views)) return globalViewsError('invalid')
    return { ok: true, views: data.views }
  } catch {
    return globalViewsError('invalid')
  }
}

function readGlobalViews(storage = getHistoryStorage()) {
  try {
    return parseGlobalViews(storage.getItem(GLOBAL_VIEWS_KEY))
  } catch {
    return globalViewsError('unavailable')
  }
}

function writeGlobalViews(storage, previous, name, courseIds, degraded) {
  const original = storage.getItem(GLOBAL_VIEWS_KEY)
  const state = parseGlobalViews(original)
  if (!state.ok) return state
  const { views } = state
  if (!historyJsonEqual(views, previous)) return globalViewsError('conflict')
  const index = views.findIndex(view => view.name === name)
  if (courseIds === null) {
    if (index < 0) return globalViewsError('invalid')
    views.splice(index, 1)
  } else {
    if (index >= 0) return globalViewsError('duplicate')
    if (views.length >= GLOBAL_VIEWS_MAX) return globalViewsError('capacity')
    views.push({ name, courseIds })
  }
  const raw = JSON.stringify({ schemaVersion: 1, views })
  if (utf8ByteLength(raw) > GLOBAL_VIEWS_MAX_BYTES) return globalViewsError('capacity')
  // A second read narrows the race window when Web Locks are unavailable.
  if (degraded && storage.getItem(GLOBAL_VIEWS_KEY) !== original) return globalViewsError('conflict')
  try {
    if (views.length) storage.setItem(GLOBAL_VIEWS_KEY, raw)
    else storage.removeItem(GLOBAL_VIEWS_KEY)
  } catch (error) {
    return globalViewsError(historyIsQuotaError(error) ? 'capacity' : 'unavailable')
  }
  return state
}

async function commitGlobalViews(expected, action, options = {}) {
  if (expected?.ok !== true || !validGlobalViews(expected.views)) return globalViewsError('invalid')
  const name = historyTrimmed(action?.name)
  if (!validGlobalViewName(name)) return globalViewsError('invalid')
  let courseIds = null
  if (action.type === 'save') {
    if (!historyExactKeys(action, ['type', 'name', 'courseIds']) || !Array.isArray(action.courseIds)
      || !action.courseIds.length) return globalViewsError('invalid')
    if (action.courseIds.length > GLOBAL_VIEW_COURSES_MAX) return globalViewsError('capacity')
    courseIds = [...new Set(action.courseIds)]
    if (!courseIds.every(tutorialCourseKey)) return globalViewsError('invalid')
  } else if (action.type !== 'delete' || !historyExactKeys(action, ['type', 'name'])) {
    return globalViewsError('invalid')
  }
  // Copy the submitted snapshot before an asynchronous lock wait.
  const previous = expected.views.map(view => ({ name: view.name, courseIds: [...view.courseIds] }))
  try {
    const storage = options.storage === undefined ? getHistoryStorage() : options.storage
    const locks = options.locks === undefined ? globalThis.navigator?.locks : options.locks
    const write = degraded => writeGlobalViews(storage, previous, name, courseIds, degraded)
    if (!locks?.request) return write(true)
    return await locks.request(GLOBAL_VIEWS_KEY, () => write(false))
  } catch {
    return globalViewsError('unavailable')
  }
}
