// The log contains learner choices and self-reported outcomes only. It never
// writes learning events, and deliberately omits target and objective content.
const POLICY_STORAGE_KEY = 'dsh-teacher:policy:v1'
const POLICY_MAX_COURSES = 32
const POLICY_MAX_ENTRIES = 32
const POLICY_MAX_BYTES = 256 * 1024
const POLICY_RESULTS = ['completed', 'skipped', 'blocked']
const POLICY_CANDIDATE_KEYS = ['action', 'knowledgeId', 'objectiveId', 'reason', 'evidenceType',
  'minutes', 'available', 'exclusions', 'refs']

function policyLogError(error) {
  return { ok: false, error }
}

function validPolicyCandidate(row) {
  return historyExactKeys(row, POLICY_CANDIDATE_KEYS)
    && TEACHING_ACTIONS.includes(row.action) && TEACHING_REASONS.includes(row.reason)
    && row.evidenceType === TEACHING_EXPECTED[row.action]
    && tutorialIds([row.knowledgeId], 1) && tutorialIds([row.objectiveId], 1)
    && row.minutes === TEACHING_COST[row.action]
    && tutorialList(row.exclusions, TEACHING_EXCLUSIONS.length, value => TEACHING_EXCLUSIONS.includes(value))
    && new Set(row.exclusions).size === row.exclusions.length
    && row.available === (row.exclusions.length === 0)
    && tutorialList(row.refs, 4, id => typeof id === 'string' && TEACHING_REF_PATTERN.test(id))
    && new Set(row.refs).size === row.refs.length
}

function validPolicyEntry(entry) {
  if (!historyExactKeys(entry, ['id', 'at', 'policyVersion', 'mode', 'goalId', 'candidates',
    'selected', 'choice', 'result', 'resultAt']) || entry.policyVersion !== 1
    || !tutorialTime(entry.at) || !TEACHING_MODES.includes(entry.mode)
    || !tutorialList(entry.candidates, CURRICULUM_MAX_OBJECTIVES, validPolicyCandidate)) return false
  const { candidates, goalId, choice, selected, result, resultAt } = entry
  const objectives = new Set(candidates.map(row => row.objectiveId))
  const available = index => Number.isInteger(index) && candidates[index]?.available === true
  return objectives.size === candidates.length && (goalId === null || (objectives.size === 1 && objectives.has(goalId)))
    && available(choice) && selected === candidates.findIndex(row => row.available)
    && (result === null ? resultAt === null
      : POLICY_RESULTS.includes(result) && tutorialTime(resultAt) && resultAt >= entry.at)
}

function validPolicyLog(log) {
  if (!historyExactKeys(log, ['courseId', 'revision', 'entries']) || !tutorialCourseKey(log.courseId)
    || !Number.isSafeInteger(log.revision) || log.revision < 0
    || !tutorialList(log.entries, POLICY_MAX_ENTRIES, validPolicyEntry)) return false
  if (!log.entries.length) return log.revision === 0
  let last = 0
  for (const entry of log.entries) {
    if (typeof entry.id !== 'string') return false
    const sequence = Number(entry.id.split(':', 1)[0])
    if (!Number.isSafeInteger(sequence) || sequence <= last || sequence > log.revision
      || entry.id !== `${sequence}:${entry.at}`) return false
    last = sequence
  }
  return true
}

function parsePolicyLogs(raw) {
  if (raw === null) return { ok: true, logs: [] }
  if (typeof raw !== 'string') return policyLogError('corrupt')
  if (raw.length > POLICY_MAX_BYTES || utf8ByteLength(raw) > POLICY_MAX_BYTES) return policyLogError('capacity')
  try {
    const data = JSON.parse(raw)
    if (Number.isInteger(data?.schemaVersion) && data.schemaVersion > 1) return policyLogError('unsupported')
    if (!historyExactKeys(data, ['schemaVersion', 'logs']) || data.schemaVersion !== 1
      || !Array.isArray(data.logs)) return policyLogError('corrupt')
    const seen = new Set()
    if (data.logs.length > POLICY_MAX_COURSES) return policyLogError('capacity')
    for (const log of data.logs) {
      if (Array.isArray(log?.entries)) {
        if (log.entries.length > POLICY_MAX_ENTRIES) return policyLogError('capacity')
        if (log.entries.some(entry => Number.isInteger(entry?.policyVersion) && entry.policyVersion > 1)) {
          return policyLogError('unsupported')
        }
      }
      if (!validPolicyLog(log) || !log.revision || seen.has(log.courseId)) return policyLogError('corrupt')
      seen.add(log.courseId)
    }
    return { ok: true, logs: data.logs }
  } catch {
    return policyLogError('corrupt')
  }
}

function readPolicyLog(courseId, storage = getHistoryStorage()) {
  if (!tutorialCourseKey(courseId)) return policyLogError('invalid')
  try {
    const data = parsePolicyLogs(storage.getItem(POLICY_STORAGE_KEY))
    if (!data.ok) return data
    const log = data.logs.find(row => row.courseId === courseId)
    return { ok: true, courseId, revision: log?.revision ?? 0, entries: log?.entries ?? [] }
  } catch {
    return policyLogError('unavailable')
  }
}

function policyChoiceEntry(courseId, action, now, revision) {
  const { decision, choice } = action
  if (!historyExactKeys(action, ['type', 'decision', 'choice'])
    || !historyExactKeys(decision, ['policyVersion', 'mode', 'courseId', 'goalId', 'candidates', 'selected'])
    || decision.courseId !== courseId) return null
  const { policyVersion, mode, goalId, candidates, selected } = decision
  if (!tutorialList(candidates, CURRICULUM_MAX_OBJECTIVES,
    row => historyExactKeys(row, [...POLICY_CANDIDATE_KEYS, 'target', 'objective']))) return null
  const entry = {
    id: `${revision}:${now}`, at: now, policyVersion, mode, goalId,
    candidates: candidates.map(({ action, knowledgeId, objectiveId, reason, evidenceType,
      minutes, available, exclusions, refs }) =>
      ({ action, knowledgeId, objectiveId, reason, evidenceType, minutes, available, exclusions, refs })),
    selected: selected === null ? null : candidates.indexOf(selected),
    choice: candidates.indexOf(choice), result: null, resultAt: null,
  }
  return validPolicyEntry(entry) ? historyCloneValue(entry) : null
}

function changePolicyLog(previous, action, now) {
  const { courseId, entries } = previous
  const revision = previous.revision + 1
  const invalid = policyLogError('invalid')
  if (action?.type === 'clear' && historyExactKeys(action, ['type']) && entries.length) {
    return { ok: true, courseId, revision: 0, entries: [] }
  }
  if (!Number.isSafeInteger(revision)) return policyLogError('capacity')
  if (action?.type === 'choose') {
    const entry = policyChoiceEntry(courseId, action, now, revision)
    if (!entry) return invalid
    if (entries.length >= POLICY_MAX_ENTRIES) return policyLogError('capacity')
    return { ok: true, courseId, revision, entries: [...entries, entry] }
  }
  if (action?.type !== 'result' || !historyExactKeys(action, ['type', 'id', 'result'])) return invalid
  const index = entries.findIndex(entry => entry.id === action.id)
  const entry = entries[index]
  const { result } = action
  if (!entry || now < (entry.resultAt ?? entry.at)) return invalid
  if (entry.result === null ? !POLICY_RESULTS.includes(result) : result !== null) return invalid
  const updated = entries.slice()
  updated[index] = { ...entry, result, resultAt: result === null ? null : now }
  return { ok: true, courseId, revision, entries: updated }
}

function commitPolicyLog(storage, expected, next, unlocked) {
  const original = storage.getItem(POLICY_STORAGE_KEY)
  const data = parsePolicyLogs(original)
  if (!data.ok) return data
  const { logs } = data
  const index = logs.findIndex(log => log.courseId === expected.courseId)
  // A cleared and recreated course can have the same revision as a stale tab.
  if (index < 0 ? expected.revision !== 0 : !historyJsonEqual(logs[index], expected)) {
    return policyLogError('conflict')
  }
  if (!next.revision) logs.splice(index, 1)
  else {
    const { courseId, revision, entries } = next
    const log = { courseId, revision, entries }
    if (index < 0) logs.push(log)
    else logs[index] = log
  }
  const raw = JSON.stringify({ schemaVersion: 1, logs })
  if (logs.length > POLICY_MAX_COURSES || utf8ByteLength(raw) > POLICY_MAX_BYTES) return policyLogError('capacity')
  // Without Web Locks, localStorage cannot atomically compare and swap.
  if (unlocked && storage.getItem(POLICY_STORAGE_KEY) !== original) return policyLogError('conflict')
  try {
    if (logs.length) storage.setItem(POLICY_STORAGE_KEY, raw)
    else storage.removeItem(POLICY_STORAGE_KEY)
    return next
  } catch (error) {
    return policyLogError(historyIsQuotaError(error) ? 'quota' : 'unavailable')
  }
}

async function writePolicyLog(courseId, previous, action, now, options = {}) {
  if (!tutorialTime(now) || !historyExactKeys(previous, ['ok', 'courseId', 'revision', 'entries'])
    || previous.ok !== true || previous.courseId !== courseId) return policyLogError('invalid')
  const { revision, entries } = previous
  const log = { courseId, revision, entries }
  if (!validPolicyLog(log)) return policyLogError('invalid')
  // Capture validated fields before awaiting a lock, without calling toJSON.
  const expected = historyCloneValue(log)
  const next = changePolicyLog(expected, action, now)
  if (!next.ok) return next
  try {
    const storage = options.storage === undefined ? getHistoryStorage() : options.storage
    const locks = options.locks === undefined ? globalThis.navigator?.locks : options.locks
    if (!locks?.request) return commitPolicyLog(storage, expected, next, true)
    return await locks.request(POLICY_STORAGE_KEY, () => commitPolicyLog(storage, expected, next, false))
  } catch {
    return policyLogError('unavailable')
  }
}
