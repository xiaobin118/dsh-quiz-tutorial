/**
 * @module history
 * Append-only learning history: stable question fingerprints, per-attempt
 * normalization, and a guarded versioned localStorage store.
 *
 * Everything here is plain top-level script code (the build concatenates it
 * into one classic bundle): no imports/exports, no TextEncoder/BigInt/crypto
 * at load time, and every storage access is wrapped so a broken or full
 * localStorage can never throw into the UI.
 *
 * Provides: HISTORY_SCHEMA_VERSION, CONFIDENCE_LEVELS, LEARNING_MODES,
 * canonicalQuestionForVersion, questionVersion, createAttemptId,
 * misconceptionEvidence, buildLearningAttempt, normalizeAttempt, emptyHistory,
 * parseHistory, serializeHistory, getHistoryStorage, readHistory, appendAttempt,
 * clearLearningHistory, purgeDeckHistory, subscribeHistory,
 * countQuestionAttempts, utf8ByteLength.
 * Requires: HISTORY_KEY, HISTORY_BACKUP_KEY, HISTORY_MAX_ATTEMPTS,
 * HISTORY_MAX_BYTES (base.js), correctIndexes / isMultiAnswer (state.js).
 */

const HISTORY_SCHEMA_VERSION = 1
const CONFIDENCE_LEVELS = Object.freeze([1, 2, 3, 4])
const LEARNING_MODES = Object.freeze(['practice', 'retry', 'review', 'transfer'])
const HISTORY_QUESTION_VERSION_PATTERN = /^qfv1:[0-9a-f]{16}$/
const HISTORY_ID_MAX = 128

/* ---------------------------------------------------------------- helpers */

/** Own-property read; prototype-pollution-esque keys are never consulted. */
function historyOwn(value, key) {
  return value !== null && typeof value === 'object'
    && Object.prototype.hasOwnProperty.call(value, key)
}

function historyObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null
}

function historyTrimmed(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Trimmed id of 1..128 chars, or '' when missing/blank/too long. */
function historyIdValue(value) {
  const text = historyTrimmed(value)
  return text.length >= 1 && text.length <= HISTORY_ID_MAX ? text : ''
}

/** Unique trimmed nonempty strings, in first-seen order. */
function historyStringList(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const text = entry.trim()
    if (text === '' || seen.has(text)) continue
    seen.add(text)
    out.push(text)
  }
  return out
}

/**
 * Sort/dedupe a selection value (number or array), dropping anything that is
 * not a nonnegative integer index.  Empty means "nothing usable selected".
 */
function historyIndexList(value) {
  if (!Array.isArray(value) && !Number.isInteger(value)) return []
  const seen = new Set()
  for (const entry of Array.isArray(value) ? value : [value]) {
    if (!Number.isInteger(entry) || entry < 0) continue
    seen.add(entry)
  }
  return [...seen].sort((left, right) => left - right)
}

/** Strict index list for stored records/build input: any invalid entry rejects it. */
function historyStrictIndexList(value) {
  if (!Array.isArray(value) || value.length === 0) return null
  const seen = new Set()
  for (const entry of value) {
    if (!Number.isInteger(entry) || entry < 0) return null
    seen.add(entry)
  }
  return [...seen].sort((left, right) => left - right)
}

/** A single selection value: a nonnegative integer or a non-empty list of them. */
function historyStrictSelection(value) {
  if (Number.isInteger(value) && value >= 0) return [value]
  return historyStrictIndexList(value)
}

function historyCloneValue(value) {
  if (Array.isArray(value)) {
    const out = []
    for (let index = 0; index < value.length; index += 1) {
      out.push(historyCloneValue(value[index]))
    }
    return out
  }
  const object = historyObject(value)
  if (object !== null) {
    const out = {}
    for (const key of Object.keys(object)) out[key] = historyCloneValue(object[key])
    return out
  }
  return value
}

/* ------------------------------------------- canonical question fingerprint */

function historyCanonicalInput(entry) {
  const object = historyObject(entry)
  const label = object !== null && typeof object.label === 'string' ? object.label : ''
  if (object !== null && historyOwn(object, 'matrix')) {
    return { label, matrix: historyCloneValue(object.matrix) }
  }
  return { label, scalar: object !== null ? historyCloneValue(object.scalar) : null }
}

function historyCanonicalOption(entry) {
  const object = historyObject(entry) || {}
  const rawKind = typeof object.kind === 'string' ? object.kind : ''
  const hasMatrix = historyOwn(object, 'matrix')
  const text = typeof object.text === 'string' ? object.text : ''
  if (rawKind === 'matrix' || (rawKind !== 'text' && hasMatrix)) {
    return { kind: 'matrix', matrix: historyCloneValue(object.matrix) }
  }
  return { kind: rawKind === '' ? 'text' : rawKind, text }
}

/**
 * The canonical answer-semantics object for a question.  Display/editorial
 * fields (id, topic, level, formula, steps, pitfall, option note/diagnosis,
 * deck metadata, knowledge ids, variant family) are deliberately excluded;
 * option order and input order are preserved because they are part of what a
 * recorded answer index means.
 */
function canonicalQuestionForVersion(question) {
  const object = historyObject(question)
  if (object === null) return null
  const prompt = typeof object.prompt === 'string' ? object.prompt : ''
  const conditions = typeof object.conditions === 'string' ? object.conditions : ''
  const inputs = Array.isArray(object.inputs)
    ? object.inputs.map((entry) => historyCanonicalInput(entry))
    : []
  const options = Array.isArray(object.options)
    ? object.options.map((entry) => historyCanonicalOption(entry))
    : []
  const kind = isMultiAnswer(object) ? 'multi' : 'single'
  return {
    prompt,
    conditions,
    inputs,
    options,
    kind,
    answers: historyIndexList(correctIndexes(object)),
  }
}

/**
 * Deterministic canonical text: object keys are emitted in sorted order and
 * only primitives go through JSON.stringify, so the hash can never depend on
 * object insertion order.
 */
function historyCanonicalText(value) {
  if (value === null || value === undefined) return 'null'
  const type = typeof value
  if (type === 'string') return JSON.stringify(value)
  if (type === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null'
  if (type === 'boolean') return value ? 'true' : 'false'
  if (Array.isArray(value)) {
    const parts = []
    for (let index = 0; index < value.length; index += 1) {
      parts.push(historyCanonicalText(value[index]))
    }
    return `[${parts.join(',')}]`
  }
  if (type === 'object') {
    const keys = Object.keys(value).sort()
    const parts = []
    for (const key of keys) {
      parts.push(`${JSON.stringify(key)}:${historyCanonicalText(value[key])}`)
    }
    return `{${parts.join(',')}}`
  }
  return 'null'
}

/** One 32-bit FNV-1a-style channel over UTF-16 code units, with avalanche. */
function historyHash32(text, basis, prime) {
  let hash = basis >>> 0
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, prime)
  }
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x85ebca6b)
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0xc2b2ae35)
  hash ^= hash >>> 16
  return hash >>> 0
}

function historyHex8(value) {
  return (value >>> 0).toString(16).padStart(8, '0')
}

/** `qfv1:` + 16 lowercase hex chars, or null for a non-object question. */
function questionVersion(question) {
  const canonical = canonicalQuestionForVersion(question)
  if (canonical === null) return null
  const text = historyCanonicalText(canonical)
  const first = historyHash32(text, 0x811c9dc5, 0x01000193)
  const second = historyHash32(text, 0x9e3779b9, 0x85ebca6b)
  return `qfv1:${historyHex8(first)}${historyHex8(second)}`
}

/* ------------------------------------------------------------- identifiers */

let historyAttemptSequence = 0

/**
 * Unique attempt id.  Prefers crypto.randomUUID when the environment exposes
 * it; otherwise timestamp + random + a process-local monotonic sequence, so
 * even identical (now, random) arguments still yield distinct ids.
 */
function createAttemptId(now = Date.now(), random = Math.random) {
  historyAttemptSequence += 1
  const sequence = historyAttemptSequence
  try {
    const root = typeof globalThis !== 'undefined' ? globalThis : null
    const cryptoObject = root !== null ? root.crypto : null
    if (cryptoObject && typeof cryptoObject.randomUUID === 'function') {
      const generated = cryptoObject.randomUUID()
      if (typeof generated === 'string' && generated !== '' && generated.length <= HISTORY_ID_MAX) {
        return generated
      }
    }
  } catch {
    /* fall through to the deterministic-ish fallback */
  }
  const time = Number.isFinite(now) ? Math.floor(now) : Date.now()
  let fraction = 0
  try {
    const raw = typeof random === 'function' ? random() : Math.random()
    if (Number.isFinite(raw)) {
      const whole = Math.floor(raw)
      fraction = Math.floor((raw - whole) * 0x100000000) >>> 0
    }
  } catch {
    fraction = 0
  }
  const id = `att-${time.toString(36)}-${fraction.toString(36)}-${sequence.toString(36)}`
  if (id.length <= HISTORY_ID_MAX) return id
  return `att-${sequence.toString(36)}-${fraction.toString(36)}`
}

/* ------------------------------------------------------- misconception data */

/**
 * Set-difference evidence for one selection.  Misconception ids come only
 * from `option.diagnosis.id` on the WRONG options the user selected; free-form
 * notes and the question text are never mined for ids.
 */
function misconceptionEvidence(question, selected) {
  const picks = historyIndexList(selected)
  const correct = historyIndexList(correctIndexes(question))
  const correctSet = new Set(correct)
  const pickedSet = new Set(picks)
  const falsePositiveIndexes = picks.filter((index) => !correctSet.has(index))
  const falseNegativeIndexes = correct.filter((index) => !pickedSet.has(index))
  const options = question !== null && typeof question === 'object' && Array.isArray(question.options)
    ? question.options
    : []
  const misconceptionIds = []
  const seen = new Set()
  for (const index of falsePositiveIndexes) {
    const option = historyObject(options[index])
    const diagnosis = option !== null ? historyObject(option.diagnosis) : null
    const id = diagnosis !== null ? historyTrimmed(diagnosis.id) : ''
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    misconceptionIds.push(id)
  }
  return { falsePositiveIndexes, falseNegativeIndexes, misconceptionIds }
}

/* ------------------------------------------------------------ attempt shape */

/**
 * Pure constructor for one submitted attempt.  Returns null when the deck or
 * question identity is missing, the question has no valid fingerprint or
 * answer, or nothing usable was selected.
 */
function buildLearningAttempt(input = {}) {
  const source = historyObject(input) || {}
  const deck = historyObject(source.deck)
  const question = historyObject(source.question)
  if (deck === null || question === null) return null
  const deckId = historyIdValue(deck.id)
  const questionId = historyIdValue(question.id)
  if (deckId === '' || questionId === '') return null
  const version = questionVersion(question)
  if (version === null) return null
  const selected = historyStrictSelection(source.selected)
  if (selected === null) return null
  const correctAnswers = historyIndexList(correctIndexes(question))
  if (correctAnswers.length === 0) return null

  const submittedRaw = source.submittedAt === undefined ? Date.now() : source.submittedAt
  if (!Number.isFinite(submittedRaw)) return null
  const submittedAt = Math.floor(submittedRaw)

  const providedId = historyTrimmed(source.id)
  const id = providedId === '' ? createAttemptId(submittedAt) : providedId
  if (id.length > HISTORY_ID_MAX) return null

  const startedRaw = source.startedAt
  const startedAt = Number.isFinite(startedRaw) ? Math.floor(startedRaw) : null
  const activeDurationMs = startedAt !== null && startedAt <= submittedAt
    ? submittedAt - startedAt
    : null

  const confidence = Number.isInteger(source.confidence) && CONFIDENCE_LEVELS.includes(source.confidence)
    ? source.confidence
    : null
  const mode = typeof source.mode === 'string' && LEARNING_MODES.includes(source.mode)
    ? source.mode
    : 'practice'
  const attemptNumber = Number.isInteger(source.attemptNumber) && source.attemptNumber > 0
    ? source.attemptNumber
    : 1
  const isCorrect = selected.length === correctAnswers.length
    && selected.every((index, position) => index === correctAnswers[position])
  const misconceptionIds = misconceptionEvidence(question, selected).misconceptionIds

  let variantFamilyId = historyTrimmed(source.variantFamilyId)
  if (variantFamilyId === '') variantFamilyId = historyTrimmed(question.variantFamilyId)

  const attempt = {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    id,
    deckId,
    questionId,
    questionVersion: version,
    subject: historyTrimmed(deck.subject),
    topic: historyTrimmed(question.topic),
    knowledgeIds: historyStringList(question.knowledgeIds),
    selected,
    correctAnswers,
    isCorrect,
    confidence,
    submittedAt,
  }
  if (startedAt !== null) attempt.startedAt = startedAt
  if (activeDurationMs !== null) attempt.activeDurationMs = activeDurationMs
  attempt.attemptNumber = attemptNumber
  attempt.mode = mode
  attempt.explanationViewedBefore = source.explanationViewedBefore === true
  attempt.misconceptionIds = misconceptionIds
  if (variantFamilyId !== '') attempt.variantFamilyId = variantFamilyId
  return attempt
}

/**
 * Strict whitelist rebuild of a stored attempt.  Accepts unsorted/duplicate
 * index lists (dedupes and sorts) and missing optional fields, but rejects
 * mismatched isCorrect, bad ids/versions and an unknown mode.  Idempotent.
 */
function normalizeAttempt(raw) {
  const source = historyObject(raw)
  if (source === null) return null
  if (!historyOwn(source, 'schemaVersion') || source.schemaVersion !== HISTORY_SCHEMA_VERSION) return null
  const id = historyIdValue(source.id)
  const deckId = historyIdValue(source.deckId)
  const questionId = historyIdValue(source.questionId)
  if (id === '' || deckId === '' || questionId === '') return null
  const version = historyOwn(source, 'questionVersion') ? source.questionVersion : ''
  if (typeof version !== 'string' || !HISTORY_QUESTION_VERSION_PATTERN.test(version)) return null
  const selected = historyStrictIndexList(source.selected)
  const correctAnswers = historyStrictIndexList(source.correctAnswers)
  if (selected === null || correctAnswers === null) return null
  if (typeof source.isCorrect !== 'boolean') return null
  const isCorrect = selected.length === correctAnswers.length
    && selected.every((index, position) => index === correctAnswers[position])
  if (source.isCorrect !== isCorrect) return null
  if (!historyOwn(source, 'submittedAt') || !Number.isFinite(source.submittedAt)) return null
  const submittedAt = Math.floor(source.submittedAt)
  const mode = typeof source.mode === 'string' && LEARNING_MODES.includes(source.mode) ? source.mode : null
  if (mode === null) return null
  const confidence = Number.isInteger(source.confidence) && CONFIDENCE_LEVELS.includes(source.confidence)
    ? source.confidence
    : null
  const attemptNumber = Number.isInteger(source.attemptNumber) && source.attemptNumber > 0
    ? source.attemptNumber
    : 1

  let startedAt = null
  if (Number.isFinite(source.startedAt) && source.startedAt >= 0) {
    const candidate = Math.floor(source.startedAt)
    if (candidate <= submittedAt) startedAt = candidate
  }
  let activeDurationMs = null
  if (startedAt !== null) {
    activeDurationMs = submittedAt - startedAt
  } else if (Number.isFinite(source.activeDurationMs) && source.activeDurationMs >= 0) {
    activeDurationMs = Math.floor(source.activeDurationMs)
  }

  const variantFamilyId = historyTrimmed(source.variantFamilyId)
  const attempt = {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    id,
    deckId,
    questionId,
    questionVersion: version,
    subject: historyTrimmed(source.subject),
    topic: historyTrimmed(source.topic),
    knowledgeIds: historyStringList(source.knowledgeIds),
    selected,
    correctAnswers,
    isCorrect,
    confidence,
    submittedAt,
  }
  if (startedAt !== null) attempt.startedAt = startedAt
  if (activeDurationMs !== null) attempt.activeDurationMs = activeDurationMs
  attempt.attemptNumber = attemptNumber
  attempt.mode = mode
  attempt.explanationViewedBefore = source.explanationViewedBefore === true
  attempt.misconceptionIds = historyStringList(source.misconceptionIds)
  if (variantFamilyId !== '') attempt.variantFamilyId = variantFamilyId
  return attempt
}

/* ---------------------------------------------------------- serialized form */

function emptyHistory() {
  return { schemaVersion: HISTORY_SCHEMA_VERSION, attempts: [] }
}

/**
 * Parse one raw HISTORY_KEY value.  `status: 'ok'` only describes the
 * top-level envelope: dropped/duplicates must still be checked by callers.
 */
function parseHistory(raw) {
  const empty = { status: 'empty', attempts: [], dropped: 0, duplicates: 0, error: null }
  if (raw === null || raw === undefined || raw === '') return empty
  const corrupt = (error) => ({ status: 'corrupt', attempts: [], dropped: 0, duplicates: 0, error })
  if (typeof raw !== 'string') return corrupt('invalid-json')
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return corrupt('invalid-json')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return corrupt('invalid-schema')
  }
  if (!Number.isInteger(parsed.schemaVersion)) return corrupt('invalid-schema')
  if (parsed.schemaVersion !== HISTORY_SCHEMA_VERSION) {
    return { status: 'unsupported', attempts: [], dropped: 0, duplicates: 0, error: 'unsupported-version' }
  }
  if (!Array.isArray(parsed.attempts)) return corrupt('invalid-schema')
  const attempts = []
  const seen = new Set()
  let dropped = 0
  let duplicates = 0
  for (const entry of parsed.attempts) {
    const normalized = normalizeAttempt(entry)
    if (normalized === null) {
      dropped += 1
      continue
    }
    if (seen.has(normalized.id)) {
      duplicates += 1
      continue
    }
    seen.add(normalized.id)
    attempts.push(normalized)
  }
  return { status: 'ok', attempts, dropped, duplicates, error: null }
}

/** Serialize the store with normalized entries and no extra fields. */
function serializeHistory(attempts) {
  const list = []
  if (Array.isArray(attempts)) {
    for (const entry of attempts) {
      const normalized = normalizeAttempt(entry)
      if (normalized !== null) list.push(normalized)
    }
  }
  return JSON.stringify({ schemaVersion: HISTORY_SCHEMA_VERSION, attempts: list })
}

/* ------------------------------------------------------------------ storage */

/** Safely resolve window.localStorage; null when absent or blocked. */
function getHistoryStorage() {
  try {
    if (typeof window === 'undefined' || window === null) return null
    const storage = window.localStorage
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return null
    }
    return storage
  } catch {
    return null
  }
}

/**
 * Read + parse the active store.  `raw` is always the exact string read (or
 * null) so callers can back up a corrupt/partial value before overwriting it.
 */
function readHistory(storage = getHistoryStorage()) {
  const unavailable = {
    status: 'unavailable', attempts: [], dropped: 0, duplicates: 0, raw: null, error: 'unavailable',
  }
  if (!storage || typeof storage.getItem !== 'function') return unavailable
  let raw
  try {
    raw = storage.getItem(HISTORY_KEY)
  } catch {
    return unavailable
  }
  if (raw === undefined) raw = null
  const parsed = parseHistory(raw)
  return {
    status: parsed.status,
    attempts: parsed.attempts,
    dropped: parsed.dropped,
    duplicates: parsed.duplicates,
    raw: typeof raw === 'string' ? raw : null,
    error: parsed.error,
  }
}

function historyIsQuotaError(error) {
  try {
    if (error === null || error === undefined) return false
    const name = typeof error.name === 'string' ? error.name : ''
    const message = typeof error.message === 'string' ? error.message : String(error)
    if (error.code === 22 || error.code === 1014) return true
    if (name === 'NS_ERROR_DOM_QUOTA_REACHED') return true
    return /quota/i.test(name) || /quota/i.test(message)
  } catch {
    return false
  }
}

function historyErrorText(error, fallback) {
  try {
    if (error && typeof error === 'object' && typeof error.message === 'string' && error.message !== '') {
      return error.message
    }
    if (typeof error === 'string' && error !== '') return error
  } catch {
    /* fall through */
  }
  return fallback
}

/** UTF-8 byte length without TextEncoder (surrogate pairs counted as 4). */
function utf8ByteLength(value) {
  const text = typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value)
  let bytes = 0
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code < 0x80) {
      bytes += 1
    } else if (code < 0x800) {
      bytes += 2
    } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        index += 1
      } else {
        bytes += 3
      }
    } else {
      bytes += 3
    }
  }
  return bytes
}

/**
 * Append one validated attempt.  A corrupt/partial store is backed up first;
 * a newer schema is never overwritten; quota pressure retries once with the
 * newest half.  Set-item failures leave the previous value untouched.
 */
function appendAttempt(attempt, options = {}) {
  const normalized = normalizeAttempt(attempt)
  if (normalized === null) return { ok: false, code: 'invalid-attempt', error: 'invalid-attempt' }
  const opts = historyObject(options) || {}
  const details = opts.details === true
  const storage = historyOwn(opts, 'storage') ? opts.storage : getHistoryStorage()
  const maxAttempts = Number.isInteger(opts.maxAttempts) && opts.maxAttempts > 0
    ? opts.maxAttempts
    : HISTORY_MAX_ATTEMPTS
  const maxBytes = Number.isInteger(opts.maxBytes) && opts.maxBytes > 0
    ? opts.maxBytes
    : HISTORY_MAX_BYTES

  const current = readHistory(storage)
  if (current.status === 'unavailable') return { ok: false, code: 'unavailable' }
  if (current.status === 'unsupported') return { ok: false, code: 'unsupported-version' }

  let backup = false
  let recovered = false
  let baseAttempts = current.attempts
  const corrupt = current.status === 'corrupt'
  const partial = corrupt || current.dropped > 0 || current.duplicates > 0
  if (partial) {
    if (corrupt) recovered = true
    const raw = current.raw
    if (typeof raw === 'string' && raw !== '') {
      if (!storage || typeof storage.setItem !== 'function') {
        return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
      }
      try {
        storage.setItem(HISTORY_BACKUP_KEY, raw)
        backup = true
      } catch {
        return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
      }
    }
    if (!corrupt) recovered = true
    baseAttempts = current.attempts
  }

  const duplicate = baseAttempts.some((entry) => entry.id === normalized.id)
  // A clean duplicate is a no-op: no write, no re-pruning.  A duplicate found
  // in a corrupt/partial store still gets the normalized repair write below,
  // so the active key stops carrying unusable entries.
  if (duplicate && !partial) {
    return {
      ok: true, duplicate: true, attempts: baseAttempts, pruned: 0, backup: false, recovered: false, quotaRetry: false,
      ...(details ? { prunedBy: { count: 0, bytes: 0, quota: 0 } } : {}),
    }
  }

  const attempts = duplicate ? [...baseAttempts] : [...baseAttempts, normalized]
  let prunedByCount = 0
  let prunedByBytes = 0
  let prunedByQuota = 0
  while (attempts.length > maxAttempts) {
    attempts.shift()
    prunedByCount += 1
  }
  while (attempts.length > 1 && utf8ByteLength(serializeHistory(attempts)) > maxBytes) {
    attempts.shift()
    prunedByBytes += 1
  }
  if (utf8ByteLength(serializeHistory(attempts)) > maxBytes) return { ok: false, code: 'too-large' }
  const prunedBeforeWrite = prunedByCount + prunedByBytes

  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, code: 'storage', error: 'setItem-unavailable' }
  }

  try {
    storage.setItem(HISTORY_KEY, serializeHistory(attempts))
  } catch (error) {
    if (attempts.length > 1) {
      const keep = Math.max(1, Math.ceil(attempts.length / 2))
      const retryAttempts = attempts.slice(-keep)
      prunedByQuota = attempts.length - keep
      try {
        storage.setItem(HISTORY_KEY, serializeHistory(retryAttempts))
      } catch (retryError) {
        return {
          ok: false,
          code: historyIsQuotaError(retryError) ? 'quota' : 'storage',
          error: historyErrorText(retryError, 'storage'),
        }
      }
      return {
        ok: true,
        attempts: retryAttempts,
        pruned: prunedBeforeWrite + prunedByQuota,
        duplicate,
        backup,
        recovered,
        quotaRetry: true,
        ...(details ? { prunedBy: { count: prunedByCount, bytes: prunedByBytes, quota: prunedByQuota } } : {}),
      }
    }
    return {
      ok: false,
      code: historyIsQuotaError(error) ? 'quota' : 'storage',
      error: historyErrorText(error, 'storage'),
    }
  }
  return {
    ok: true,
    attempts,
    pruned: prunedBeforeWrite,
    duplicate,
    backup,
    recovered,
    quotaRetry: false,
    ...(details ? { prunedBy: { count: prunedByCount, bytes: prunedByBytes, quota: 0 } } : {}),
  }
}

/**
 * True when either the active or backup key holds any raw string.  The page
 * uses this to keep Clear available for corrupt/partial/backup-only stores
 * even when there are zero valid attempts in memory.
 */
function hasHistoryData(storage = getHistoryStorage()) {
  if (!storage || typeof storage.getItem !== 'function') return false
  try {
    const active = storage.getItem(HISTORY_KEY)
    if (typeof active === 'string' && active !== '') return true
    const backup = storage.getItem(HISTORY_BACKUP_KEY)
    return typeof backup === 'string' && backup !== ''
  } catch {
    return false
  }
}

/**
 * Remove the active and backup history keys (fallback: write '' when no
 * removeItem).  Clearing is allowed for empty/corrupt/partial stores (that is
 * how a user recovers from a bad local value), but never for unavailable
 * storage or a schema version this code does not understand.
 */
function clearLearningHistory(storage = getHistoryStorage()) {
  if (!storage || (typeof storage.removeItem !== 'function' && typeof storage.setItem !== 'function')) {
    return { ok: false, code: 'unavailable' }
  }
  if (typeof storage.getItem === 'function') {
    let current
    try {
      current = readHistory(storage)
    } catch {
      return { ok: false, code: 'unavailable' }
    }
    if (current.status === 'unavailable') return { ok: false, code: 'unavailable' }
    if (current.status === 'unsupported') return { ok: false, code: 'unsupported-version' }
  }
  try {
    if (typeof storage.removeItem === 'function') {
      storage.removeItem(HISTORY_KEY)
      storage.removeItem(HISTORY_BACKUP_KEY)
      return { ok: true }
    }
    storage.setItem(HISTORY_KEY, '')
    storage.setItem(HISTORY_BACKUP_KEY, '')
    return { ok: true }
  } catch {
    return { ok: false, code: 'storage' }
  }
}

/**
 * Remove exactly one deck's attempts from the latest stored value.  Called by
 * the page only after the backend deletion succeeded.  A corrupt/partial store
 * is backed up and rewritten; a newer schema is never overwritten.
 */
function purgeDeckHistory(deckId, storage = getHistoryStorage()) {
  const current = readHistory(storage)
  if (current.status === 'unavailable') return { ok: false, code: 'unavailable' }
  if (current.status === 'unsupported') return { ok: false, code: 'unsupported-version' }

  const corrupt = current.status === 'corrupt'
  const partial = corrupt || current.dropped > 0 || current.duplicates > 0
  let backup = false
  let recovered = false
  if (partial) {
    const raw = current.raw
    if (typeof raw === 'string' && raw !== '') {
      if (!storage || typeof storage.setItem !== 'function') {
        return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
      }
      try {
        storage.setItem(HISTORY_BACKUP_KEY, raw)
        backup = true
      } catch {
        return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
      }
    }
    recovered = true
  }

  const sourceAttempts = corrupt ? [] : current.attempts
  const next = sourceAttempts.filter((entry) => entry.deckId !== deckId)
  const removed = sourceAttempts.length - next.length
  if (!partial && removed === 0) {
    return { ok: true, attempts: current.attempts, removed: 0, backup: false, recovered: false }
  }
  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, code: 'storage' }
  }
  try {
    storage.setItem(HISTORY_KEY, serializeHistory(next))
  } catch (error) {
    return { ok: false, code: historyIsQuotaError(error) ? 'quota' : 'storage' }
  }
  return { ok: true, attempts: next, removed, backup, recovered }
}

/**
 * Listen for cross-tab history changes.  Safe no-op where the target has no
 * addEventListener (e.g. a test vm or a minimal window shim).
 */
function subscribeHistory(listener, targetWindow = typeof window !== 'undefined' ? window : null) {
  if (typeof listener !== 'function') return () => {}
  if (!targetWindow || typeof targetWindow.addEventListener !== 'function') return () => {}
  const handler = (event) => {
    let key
    try {
      key = event !== null && typeof event === 'object' ? event.key : undefined
    } catch {
      return
    }
    if (key === HISTORY_KEY || key === null) listener(readHistory())
  }
  try {
    targetWindow.addEventListener('storage', handler)
  } catch {
    return () => {}
  }
  return () => {
    try {
      if (typeof targetWindow.removeEventListener === 'function') {
        targetWindow.removeEventListener('storage', handler)
      }
    } catch {
      /* unsubscribe must never throw */
    }
  }
}

/** Number of stored attempts for (deckId, questionId, questionVersion). */
function countQuestionAttempts(attempts, deckId, questionId, questionVersion) {
  if (!Array.isArray(attempts)) return 0
  const wantedDeck = historyTrimmed(deckId)
  const wantedQuestion = historyTrimmed(questionId)
  if (wantedDeck === '' || wantedQuestion === '' || typeof questionVersion !== 'string') return 0
  let count = 0
  for (const entry of attempts) {
    const normalized = normalizeAttempt(entry)
    if (normalized === null) continue
    if (normalized.deckId === wantedDeck
      && normalized.questionId === wantedQuestion
      && normalized.questionVersion === questionVersion) {
      count += 1
    }
  }
  return count
}
