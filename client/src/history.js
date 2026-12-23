/**
 * @module history
 * Learning history: stable question fingerprints, per-attempt normalization,
 * the quiz `quiz.attempt` event adapter, and a guarded versioned localStorage
 * store.
 *
 * The current store is schema 2 (`{schemaVersion: 2, events: [...]}`) and holds
 * generic LearningEvent envelopes. Quiz attempts are encoded as the exact
 * `(source: 'quiz', type: 'quiz.attempt', schemaVersion: 1)` event. A legacy
 * schema-1 `{schemaVersion: 1, attempts: [...]}` value is read as quiz events
 * in memory and is only converted on the first write, after its exact raw
 * string has been copied to the backup key. Reads never write.
 *
 * Everything here is plain top-level script code (the build concatenates it
 * into one classic bundle): no imports/exports, no TextEncoder/BigInt/crypto
 * at load time, and every storage access is wrapped so a broken or full
 * localStorage can never throw into the UI.
 *
 * Provides: HISTORY_SCHEMA_VERSION, HISTORY_STORE_SCHEMA_VERSION,
 * QUIZ_EVENT_SOURCE, QUIZ_EVENT_TYPE, CONFIDENCE_LEVELS, LEARNING_MODES,
 * canonicalQuestionForVersion, questionVersion, createAttemptId,
 * misconceptionEvidence, buildLearningAttempt, normalizeAttempt,
 * toQuizAttemptEvent, quizAttemptFromEvent, attemptsFromEvents, emptyHistory,
 * parseHistory, serializeHistory, getHistoryStorage, readHistory, appendAttempt,
 * clearLearningHistory, purgeDeckHistory, subscribeHistory,
 * countQuestionAttempts, utf8ByteLength.
 * Requires: HISTORY_KEY, HISTORY_BACKUP_KEY, HISTORY_MAX_ATTEMPTS,
 * HISTORY_MAX_BYTES (base.js), correctIndexes / isMultiAnswer (state.js),
 * learning-core.js (envelope + store codec).
 */

const HISTORY_SCHEMA_VERSION = 1
// Current store envelope schema; schema 1 is the read-only legacy flat store.
const HISTORY_STORE_SCHEMA_VERSION = LEARNING_STORE_SCHEMA_VERSION
const QUIZ_EVENT_SOURCE = 'quiz'
const QUIZ_EVENT_TYPE = 'quiz.attempt'
const CONFIDENCE_LEVELS = Object.freeze([1, 2, 3, 4])
const LEARNING_MODES = Object.freeze(['practice', 'retry', 'review', 'transfer'])
const HISTORY_QUESTION_VERSION_PATTERN = /^qfv1:[0-9a-f]{16}$/
const HISTORY_ID_MAX = 128

/* Exact quiz-event shape.  Both the envelope and the payload are closed: an
 * extra/missing key quarantines the raw event instead of guessing. */
const HISTORY_QUIZ_EVENT_KEYS = ['id', 'schemaVersion', 'source', 'type', 'timestamp', 'subject', 'knowledgeIds', 'payload']
const HISTORY_QUIZ_PAYLOAD_REQUIRED_KEYS = [
  'deckId', 'questionId', 'questionVersion', 'topic', 'selected', 'correctAnswers',
  'isCorrect', 'confidence', 'mode', 'attemptNumber', 'explanationViewedBefore', 'misconceptionIds',
]
const HISTORY_QUIZ_PAYLOAD_OPTIONAL_KEYS = ['startedAt', 'activeDurationMs', 'variantFamilyId']

/* ---------------------------------------------------------------- helpers */

/** Own-property read; prototype-pollution-esque keys are never consulted. */
function historyOwn(value, key) {
  return value !== null && typeof value === 'object'
    && Object.prototype.hasOwnProperty.call(value, key)
}

function historyObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null
}

/** True when `object` owns exactly the keys in `keys` (no missing, no extra). */
function historyExactKeys(object, keys) {
  const source = historyObject(object)
  if (source === null) return false
  const actual = Object.keys(source)
  if (actual.length !== keys.length) return false
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) return false
  }
  return true
}

function historyTrimmed(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Semantic JSON equality (object key order is irrelevant). */
function historyJsonEqual(left, right) {
  if (left === right) return true
  if (left === null || right === null) return false
  if (typeof left !== typeof right) return false
  if (typeof left !== 'object') return false
  const leftIsArray = Array.isArray(left)
  const rightIsArray = Array.isArray(right)
  if (leftIsArray !== rightIsArray) return false
  if (leftIsArray) {
    if (left.length !== right.length) return false
    for (let index = 0; index < left.length; index += 1) {
      if (!historyJsonEqual(left[index], right[index])) return false
    }
    return true
  }
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) return false
  for (const key of leftKeys) {
    if (!historyOwn(right, key) || !historyJsonEqual(left[key], right[key])) return false
  }
  return true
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

/* ------------------------------------------------------ quiz event adapter */

/**
 * A known quiz v1 candidate is keyed by the trimmed `(source, type, version)`
 * triple.  The value-level match against the raw event (no padding, exact key
 * sets, valid payload) happens in `quizAttemptFromEvent`; a candidate that
 * fails it is quarantined, never projected.
 */
function historyIsQuizV1Candidate(validation) {
  return validation !== null
    && validation.kind === 'v1'
    && validation.schemaVersion === LEARNING_EVENT_SCHEMA_VERSION
    && validation.source === QUIZ_EVENT_SOURCE
    && validation.type === QUIZ_EVENT_TYPE
}

function historyQuizPayloadHasShape(payload) {
  const object = historyObject(payload)
  if (object === null) return false
  for (const key of HISTORY_QUIZ_PAYLOAD_REQUIRED_KEYS) {
    if (!historyOwn(object, key)) return false
  }
  for (const key of Object.keys(object)) {
    if (!HISTORY_QUIZ_PAYLOAD_REQUIRED_KEYS.includes(key)
      && !HISTORY_QUIZ_PAYLOAD_OPTIONAL_KEYS.includes(key)) {
      return false
    }
  }
  return true
}

/**
 * Encode one normalized flat attempt as a canonical `quiz.attempt` envelope.
 * Returns null for an invalid attempt.  Payload values are copied, never
 * aliased; optional fields appear only when the normalized attempt has them.
 */
function toQuizAttemptEvent(attempt) {
  const normalized = normalizeAttempt(attempt)
  if (normalized === null) return null
  const payload = {
    deckId: normalized.deckId,
    questionId: normalized.questionId,
    questionVersion: normalized.questionVersion,
    topic: normalized.topic,
    selected: normalized.selected.slice(),
    correctAnswers: normalized.correctAnswers.slice(),
    isCorrect: normalized.isCorrect,
    confidence: normalized.confidence,
    mode: normalized.mode,
    attemptNumber: normalized.attemptNumber,
    explanationViewedBefore: normalized.explanationViewedBefore,
    misconceptionIds: normalized.misconceptionIds.slice(),
  }
  if (historyOwn(normalized, 'startedAt')) payload.startedAt = normalized.startedAt
  if (historyOwn(normalized, 'activeDurationMs')) payload.activeDurationMs = normalized.activeDurationMs
  if (historyOwn(normalized, 'variantFamilyId')) payload.variantFamilyId = normalized.variantFamilyId
  return {
    id: normalized.id,
    schemaVersion: LEARNING_EVENT_SCHEMA_VERSION,
    source: QUIZ_EVENT_SOURCE,
    type: QUIZ_EVENT_TYPE,
    timestamp: normalized.submittedAt,
    subject: normalized.subject,
    knowledgeIds: normalizeLearningKnowledgeIds(normalized.knowledgeIds),
    payload,
  }
}

/**
 * Strict decoder for a known quiz v1 event.  The raw envelope must have exactly
 * the eight quiz fields with exact `source`/`type`/`version`, the payload must
 * have exactly the quiz field set, and the raw event must be value-identical to
 * the canonical event rebuilt from the normalized attempt (so grading
 * consistency, ids, versions, modes, index lists and every other field keep
 * their existing strictness).  Unknown/future events return null.
 */
function quizAttemptFromEvent(event) {
  const validation = validateLearningEnvelope(event)
  if (validation === null || !historyIsQuizV1Candidate(validation)) return null
  const raw = validation.event
  if (raw.source !== QUIZ_EVENT_SOURCE || raw.type !== QUIZ_EVENT_TYPE
    || raw.schemaVersion !== LEARNING_EVENT_SCHEMA_VERSION) {
    return null
  }
  if (!historyExactKeys(raw, HISTORY_QUIZ_EVENT_KEYS)) return null
  const payload = historyObject(raw.payload)
  if (!historyQuizPayloadHasShape(payload)) return null
  const candidate = {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    id: raw.id,
    deckId: payload.deckId,
    questionId: payload.questionId,
    questionVersion: payload.questionVersion,
    subject: raw.subject,
    topic: payload.topic,
    knowledgeIds: raw.knowledgeIds,
    selected: payload.selected,
    correctAnswers: payload.correctAnswers,
    isCorrect: payload.isCorrect,
    confidence: payload.confidence,
    submittedAt: raw.timestamp,
  }
  if (historyOwn(payload, 'startedAt')) candidate.startedAt = payload.startedAt
  if (historyOwn(payload, 'activeDurationMs')) candidate.activeDurationMs = payload.activeDurationMs
  candidate.attemptNumber = payload.attemptNumber
  candidate.mode = payload.mode
  candidate.explanationViewedBefore = payload.explanationViewedBefore
  candidate.misconceptionIds = payload.misconceptionIds
  if (historyOwn(payload, 'variantFamilyId')) candidate.variantFamilyId = payload.variantFamilyId
  const attempt = normalizeAttempt(candidate)
  if (attempt === null) return null
  // A stored known event must already be canonical.  Tolerant normalization is
  // for legacy flat migration and appended caller input only; if reading this
  // event would rewrite any value (coerced confidence/topic, deduped indexes,
  // clamped attemptNumber, trimmed ids, ...), quarantine the raw event instead.
  const canonical = toQuizAttemptEvent(attempt)
  if (canonical === null || !historyJsonEqual(validation.event, canonical)) return null
  return attempt
}

/** Flat-attempt projection of a retained event list, in event order. */
function attemptsFromEvents(events) {
  const attempts = []
  if (!Array.isArray(events)) return attempts
  for (const event of events) {
    const attempt = quizAttemptFromEvent(event)
    if (attempt !== null) attempts.push(attempt)
  }
  return attempts
}

function historyEventId(event) {
  const validation = validateLearningEnvelope(event)
  return validation === null ? '' : validation.id
}

/** The newest valid quiz event in retained order, or null. */
function historyLastValidQuizEvent(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (quizAttemptFromEvent(events[index]) !== null) return events[index]
  }
  return null
}

/**
 * Classify generic, base-valid envelope events into retained events plus the
 * flat quiz projection.  Valid quiz v1 events are canonicalized; invalid quiz
 * v1 and unknown/future events are retained raw (quarantine/opaque) and never
 * projected.  Counts are returned for diagnostics.
 */
function historyClassifyEvents(candidates) {
  const events = []
  const attempts = []
  let invalidQuizEvents = 0
  let unrecognizedEvents = 0
  for (const candidate of candidates) {
    const validation = validateLearningEnvelope(candidate)
    if (validation === null) continue
    if (historyIsQuizV1Candidate(validation)) {
      const attempt = quizAttemptFromEvent(candidate)
      const canonical = attempt !== null ? toQuizAttemptEvent(attempt) : null
      if (canonical === null) {
        invalidQuizEvents += 1
        events.push(candidate)
      } else {
        events.push(canonical)
        attempts.push(attempt)
      }
    } else {
      unrecognizedEvents += 1
      events.push(candidate)
    }
  }
  return { events, attempts, invalidQuizEvents, unrecognizedEvents }
}

/** Canonical form of an already base-valid envelope, or its raw form. */
function historyCanonicalEnvelope(validation) {
  if (historyIsQuizV1Candidate(validation)) {
    const attempt = quizAttemptFromEvent(validation.event)
    if (attempt !== null) {
      const canonical = toQuizAttemptEvent(attempt)
      if (canonical !== null) return canonical
    }
  }
  return validation.event
}

/* ---------------------------------------------------------- serialized form */

function emptyHistory() {
  return emptyLearningStore()
}

function historyEmptyParseResult() {
  return {
    status: 'empty',
    attempts: [],
    events: [],
    dropped: 0,
    duplicates: 0,
    invalidQuizEvents: 0,
    unrecognizedEvents: 0,
    legacy: false,
    error: null,
  }
}

function historyParseFailure(status, error, legacy = false) {
  return {
    status,
    attempts: [],
    events: [],
    dropped: 0,
    duplicates: 0,
    invalidQuizEvents: 0,
    unrecognizedEvents: 0,
    legacy: legacy === true,
    error,
  }
}

/**
 * Legacy schema-1 value `{schemaVersion:1, attempts:[flat]}`.  Flat attempts are
 * validated with the existing strict normalizer and converted to quiz events
 * in memory only.  A `schemaVersion: 1` value with a non-array `attempts` is
 * corrupt, not a legacy store to migrate: it keeps `legacy:false`, so a repair
 * write reports backup/recovery rather than migration.
 */
function historyParseLegacyStore(parsed) {
  if (!Array.isArray(parsed.attempts)) return historyParseFailure('corrupt', 'invalid-schema')
  const attempts = []
  const events = []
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
    const event = toQuizAttemptEvent(normalized)
    if (event === null) {
      dropped += 1
      continue
    }
    attempts.push(normalized)
    events.push(event)
  }
  return {
    status: 'ok',
    attempts,
    events,
    dropped,
    duplicates,
    invalidQuizEvents: 0,
    unrecognizedEvents: 0,
    legacy: true,
    error: null,
  }
}

/**
 * Current schema-2 store.  The Learning Core codec validates the store envelope,
 * base envelopes and global id uniqueness; quiz classification then splits the
 * base-valid events into canonical quiz events, quarantined quiz events and
 * opaque unknown/future events.
 */
function historyParseEventStore(parsed) {
  const store = parseLearningStoreValue(parsed)
  if (store.status !== 'ok') {
    const status = store.status === 'unsupported' ? 'unsupported' : 'corrupt'
    return historyParseFailure(status, store.error || (status === 'unsupported' ? 'unsupported-version' : 'invalid-schema'))
  }
  const classified = historyClassifyEvents(Array.isArray(store.events) ? store.events : [])
  return {
    status: 'ok',
    attempts: classified.attempts,
    events: classified.events,
    dropped: store.dropped,
    duplicates: store.duplicates,
    invalidQuizEvents: classified.invalidQuizEvents,
    unrecognizedEvents: classified.unrecognizedEvents,
    legacy: false,
    error: null,
  }
}

/**
 * Parse one raw HISTORY_KEY value.  `status: 'ok'` only describes the
 * top-level store: dropped/duplicates/invalidQuizEvents/unrecognizedEvents
 * describe retained-data diagnostics and must still be checked by callers.
 * Legacy v1 stores are read as quiz events in memory; reads never write.
 */
function parseHistory(raw) {
  if (raw === null || raw === undefined || raw === '') return historyEmptyParseResult()
  if (typeof raw !== 'string') return historyParseFailure('corrupt', 'invalid-json')
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return historyParseFailure('corrupt', 'invalid-json')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return historyParseFailure('corrupt', 'invalid-schema')
  }
  if (!Number.isInteger(parsed.schemaVersion)) return historyParseFailure('corrupt', 'invalid-schema')
  if (parsed.schemaVersion === HISTORY_SCHEMA_VERSION) return historyParseLegacyStore(parsed)
  if (parsed.schemaVersion === HISTORY_STORE_SCHEMA_VERSION) return historyParseEventStore(parsed)
  return historyParseFailure('unsupported', 'unsupported-version')
}

/**
 * Serialize a current schema-2 store.  Items may be flat attempts (converted to
 * canonical quiz events) or already-enveloped events: valid quiz events are
 * decoded and canonicalized, unknown/future and invalid quiz events are kept
 * raw, and base-invalid entries are skipped.  Duplicate ids are not removed
 * here; parsing applies first-wins dedupe.
 */
function serializeHistory(items) {
  const events = []
  if (Array.isArray(items)) {
    for (const item of items) {
      const validation = validateLearningEnvelope(item)
      if (validation !== null) {
        events.push(historyCanonicalEnvelope(validation))
        continue
      }
      const normalized = normalizeAttempt(item)
      if (normalized === null) continue
      const event = toQuizAttemptEvent(normalized)
      if (event !== null) events.push(event)
    }
  }
  return serializeLearningStore(events)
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
 * null) so callers can back up a corrupt/partial/legacy value before
 * overwriting it.  Reads never write, migrate or create a backup.
 */
function readHistory(storage = getHistoryStorage()) {
  const unavailable = {
    status: 'unavailable',
    attempts: [],
    events: [],
    dropped: 0,
    duplicates: 0,
    invalidQuizEvents: 0,
    unrecognizedEvents: 0,
    legacy: false,
    raw: null,
    error: 'unavailable',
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
    events: parsed.events,
    dropped: parsed.dropped,
    duplicates: parsed.duplicates,
    invalidQuizEvents: parsed.invalidQuizEvents,
    unrecognizedEvents: parsed.unrecognizedEvents,
    legacy: parsed.legacy,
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

/** Copy the exact raw store string to the backup key.  Never throws. */
function historyWriteBackup(storage, raw) {
  if (typeof raw !== 'string' || raw === '') return { ok: true, written: false }
  if (!storage || typeof storage.setItem !== 'function') return { ok: false, written: false }
  try {
    storage.setItem(HISTORY_BACKUP_KEY, raw)
    return { ok: true, written: true }
  } catch {
    return { ok: false, written: false }
  }
}

/**
 * True when an event is a known quiz v1 candidate whose readable payload
 * `deckId` matches exactly.  Unknown/future events never match; quarantined
 * quiz events still do (that is how a deck deletion removes them).
 */
function historyQuizEventMatchesDeck(event, wantedDeck) {
  if (wantedDeck === '') return false
  const validation = validateLearningEnvelope(event)
  if (validation === null || !historyIsQuizV1Candidate(validation)) return false
  const payload = historyObject(validation.event.payload)
  if (payload === null) return false
  const eventDeckId = historyTrimmed(payload.deckId)
  return eventDeckId !== '' && eventDeckId === wantedDeck
}

/**
 * Apply the count and UTF-8 byte caps to a candidate retained-event list.
 * Only valid quiz attempts are prunable, oldest first, and the protected
 * newest quiz event is never removed.  Unknown/future/invalid quiz events are
 * opaque: they count toward the caps but are never pruned.  A list that cannot
 * fit without touching them fails as too-large (no write).
 *
 * @returns {{ok:true, events:Object[], serialized:string, prunedByCount:number, prunedByBytes:number}|{ok:false}}
 */
function historyFitEvents(events, protectedEvent, maxAttempts, maxBytes) {
  const list = events.slice()
  const quizFlags = list.map((event) => quizAttemptFromEvent(event) !== null)
  let prunedByCount = 0
  let prunedByBytes = 0
  const removableIndex = () => {
    for (let index = 0; index < list.length; index += 1) {
      if (list[index] === protectedEvent) continue
      if (quizFlags[index]) return index
    }
    return -1
  }
  while (list.length > maxAttempts) {
    const index = removableIndex()
    if (index < 0) return { ok: false }
    list.splice(index, 1)
    quizFlags.splice(index, 1)
    prunedByCount += 1
  }
  let serialized = serializeLearningStore(list)
  while (utf8ByteLength(serialized) > maxBytes) {
    const index = removableIndex()
    if (index < 0) return { ok: false }
    list.splice(index, 1)
    quizFlags.splice(index, 1)
    prunedByBytes += 1
    serialized = serializeLearningStore(list)
  }
  if (list.length > maxAttempts || utf8ByteLength(serialized) > maxBytes) return { ok: false }
  return { ok: true, events: list, serialized, prunedByCount, prunedByBytes }
}

/**
 * Quota fallback candidate: keep every opaque event plus the newest
 * ceil(quizCount / 2) valid quiz attempts (which includes the protected
 * newest one).  Returns null when there is nothing a retry could prune.
 */
function historyQuotaRetryEvents(events) {
  const quizFlags = events.map((event) => quizAttemptFromEvent(event) !== null)
  let quizCount = 0
  for (const flag of quizFlags) {
    if (flag) quizCount += 1
  }
  if (quizCount <= 1) return null
  const keep = Math.ceil(quizCount / 2)
  const keepFlags = new Array(events.length).fill(false)
  let remaining = keep
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (!quizFlags[index]) {
      keepFlags[index] = true
      continue
    }
    if (remaining > 0) {
      keepFlags[index] = true
      remaining -= 1
    }
  }
  const next = []
  for (let index = 0; index < events.length; index += 1) {
    if (keepFlags[index]) next.push(events[index])
  }
  return { events: next, prunedByQuota: quizCount - keep }
}

/**
 * Append one validated attempt.  A corrupt/partial store is backed up first;
 * a newer schema is never overwritten; a clean legacy schema-1 store is backed
 * up and migrated to schema 2 only when this write actually changes it.  The
 * count/byte caps prune only valid quiz attempts (never opaque events or the
 * protected newest quiz attempt), and quota pressure retries once with all
 * opaque events plus the newest half of the quiz attempts.  Set-item failures
 * leave the previous value untouched.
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

  const corrupt = current.status === 'corrupt'
  const partial = corrupt || current.dropped > 0 || current.duplicates > 0
  const legacy = current.legacy === true
  const baseEvents = corrupt ? [] : current.events
  const newEvent = toQuizAttemptEvent(normalized)
  if (newEvent === null) return { ok: false, code: 'invalid-attempt', error: 'invalid-attempt' }
  const duplicate = baseEvents.some((event) => historyEventId(event) === normalized.id)

  // A clean duplicate is a no-op: no write, no backup, no migration and no
  // re-pruning.  A duplicate found in a corrupt/partial store still gets the
  // repair write below, so the active key stops carrying unusable entries.
  if (duplicate && !partial) {
    return {
      ok: true, duplicate: true, attempts: current.attempts, pruned: 0, backup: false, recovered: false, quotaRetry: false,
      ...(details ? { prunedBy: { count: 0, bytes: 0, quota: 0 } } : {}),
    }
  }

  let backup = false
  let recovered = false

  // Corrupt/partial repair keeps the existing backup-first semantics, even
  // for a legacy store whose partial entries are about to be dropped.
  if (partial) {
    const backupResult = historyWriteBackup(storage, current.raw)
    if (!backupResult.ok) return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
    backup = backupResult.written
    recovered = true
  }

  const events = duplicate ? baseEvents.slice() : [...baseEvents, newEvent]
  const protectedEvent = duplicate ? historyLastValidQuizEvent(baseEvents) : newEvent
  const fitted = historyFitEvents(events, protectedEvent, maxAttempts, maxBytes)
  if (!fitted.ok) return { ok: false, code: 'too-large' }

  // Clean legacy migration: copy the exact legacy raw value only once this
  // append has passed the caps and a write is actually going to be attempted.
  if (legacy && !partial) {
    const backupResult = historyWriteBackup(storage, current.raw)
    if (!backupResult.ok) return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
    backup = backupResult.written
  }
  const migrated = legacy
  const prunedBeforeWrite = fitted.prunedByCount + fitted.prunedByBytes

  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, code: 'storage', error: 'setItem-unavailable' }
  }

  const successResult = (finalEvents, pruned, quotaRetry, prunedByQuota) => ({
    ok: true,
    attempts: attemptsFromEvents(finalEvents),
    pruned,
    duplicate,
    backup,
    recovered,
    ...(migrated ? { migrated: true } : {}),
    quotaRetry,
    ...(details
      ? { prunedBy: { count: fitted.prunedByCount, bytes: fitted.prunedByBytes, quota: prunedByQuota } }
      : {}),
  })

  try {
    storage.setItem(HISTORY_KEY, fitted.serialized)
  } catch (error) {
    const retry = historyQuotaRetryEvents(fitted.events)
    if (retry !== null) {
      try {
        storage.setItem(HISTORY_KEY, serializeLearningStore(retry.events))
      } catch (retryError) {
        return {
          ok: false,
          code: historyIsQuotaError(retryError) ? 'quota' : 'storage',
          error: historyErrorText(retryError, 'storage'),
        }
      }
      return successResult(retry.events, prunedBeforeWrite + retry.prunedByQuota, true, retry.prunedByQuota)
    }
    return {
      ok: false,
      code: historyIsQuotaError(error) ? 'quota' : 'storage',
      error: historyErrorText(error, 'storage'),
    }
  }
  return successResult(fitted.events, prunedBeforeWrite, false, 0)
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
 * Remove exactly one deck's quiz attempts from the latest stored value.
 * Called by the page only after the backend deletion succeeded.  Only known
 * `quiz.attempt` v1 events with a readable matching payload `deckId` are
 * removed (valid or quarantined); unknown/future events are never touched.
 * A corrupt/partial store is backed up and rewritten.  A clean legacy store is
 * backed up and migrated to schema 2 only when something is actually removed;
 * a no-op purge leaves a legacy store in place.  A newer schema is never
 * overwritten.
 */
function purgeDeckHistory(deckId, storage = getHistoryStorage()) {
  const current = readHistory(storage)
  if (current.status === 'unavailable') return { ok: false, code: 'unavailable' }
  if (current.status === 'unsupported') return { ok: false, code: 'unsupported-version' }

  const wantedDeck = historyTrimmed(deckId)
  const corrupt = current.status === 'corrupt'
  const partial = corrupt || current.dropped > 0 || current.duplicates > 0
  const legacy = current.legacy === true
  let backup = false
  let recovered = false

  // Corrupt/partial repair keeps the existing backup-first semantics.
  if (partial) {
    const backupResult = historyWriteBackup(storage, current.raw)
    if (!backupResult.ok) return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
    backup = backupResult.written
    recovered = true
  }

  const baseEvents = corrupt ? [] : current.events
  const nextEvents = []
  let removed = 0
  for (const event of baseEvents) {
    if (historyQuizEventMatchesDeck(event, wantedDeck)) {
      removed += 1
      continue
    }
    nextEvents.push(event)
  }

  const mustWrite = partial || removed > 0
  if (!mustWrite) {
    return { ok: true, attempts: current.attempts, removed: 0, backup: false, recovered: false }
  }

  // Clean legacy removal: back up the exact legacy value before migrating.
  if (legacy && !partial) {
    const backupResult = historyWriteBackup(storage, current.raw)
    if (!backupResult.ok) return { ok: false, code: 'corrupt', error: 'corrupt-backup-failed' }
    backup = backupResult.written
  }
  const migrated = legacy

  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, code: 'storage' }
  }
  try {
    storage.setItem(HISTORY_KEY, serializeLearningStore(nextEvents))
  } catch (error) {
    return { ok: false, code: historyIsQuotaError(error) ? 'quota' : 'storage' }
  }
  return {
    ok: true,
    attempts: attemptsFromEvents(nextEvents),
    removed,
    backup,
    recovered,
    ...(migrated ? { migrated: true } : {}),
  }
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
