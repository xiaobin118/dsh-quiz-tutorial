/**
 * @module learning-core
 * Framework-free Learning Core: generic LearningEvent envelopes, the versioned
 * event-store JSON codec, knowledge-id normalization, period filtering and
 * activity summaries over envelope fields only.
 *
 * Boundary: this module never interprets a source/type-specific payload and
 * has no browser, framework, persistence or module dependencies. Source
 * producers own payload validation and event projection; source-specific
 * analytics consume their own projected records. Keys, backups, caps, legacy
 * adapters and UI concerns stay outside this file.
 *
 * Everything is a top-level declaration because the build concatenates this
 * file before its consumers; there are no imports or exports.
 *
 * Provides: LEARNING_EVENT_SCHEMA_VERSION, LEARNING_STORE_SCHEMA_VERSION,
 * LEARNING_EVENT_ID_MAX, validateLearningEnvelope,
 * normalizeLearningKnowledgeIds, emptyLearningStore, serializeLearningStore,
 * parseLearningStoreValue, parseLearningStore,
 * filterLearningEventsByPeriod, summarizeLearningActivity.
 * Requires: none.
 */

const LEARNING_EVENT_SCHEMA_VERSION = 1
const LEARNING_STORE_SCHEMA_VERSION = 2
const LEARNING_EVENT_ID_MAX = 128
const LEARNING_CORE_CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/* ------------------------------------------------------- generic helpers */

/** Own-property read that never consults the prototype chain. */
function learningCoreOwn(value, key) {
  return value !== null && typeof value === 'object'
    && Object.prototype.hasOwnProperty.call(value, key)
}

/** Trimmed string, or '' for any non-string. */
function learningCoreString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * A JSON value, as accepted by JSON.stringify: null, string, finite number,
 * boolean, or a plain object/array whose nested values are all JSON values.
 * Rejects cycles and non-plain objects (dates, maps, functions, undefined).
 */
function learningCoreIsJsonValue(value, ancestors) {
  if (value === null) return true
  const type = typeof value
  if (type === 'string' || type === 'boolean') return true
  if (type === 'number') return Number.isFinite(value)
  if (type !== 'object') return false
  if (ancestors.has(value)) return false
  ancestors.add(value)
  let valid = true
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!learningCoreIsJsonValue(value[index], ancestors)) {
        valid = false
        break
      }
    }
  } else if (Object.prototype.toString.call(value) !== '[object Object]') {
    valid = false
  } else {
    const keys = Object.keys(value)
    for (let index = 0; index < keys.length; index += 1) {
      if (!learningCoreIsJsonValue(value[keys[index]], ancestors)) {
        valid = false
        break
      }
    }
  }
  ancestors.delete(value)
  return valid
}

/** Compare strings by Unicode code point, not UTF-16 code unit or locale. */
function learningCoreCompareCodePoints(left, right) {
  const a = String(left)
  const b = String(right)
  if (a === b) return 0
  const leftChars = Array.from(a)
  const rightChars = Array.from(b)
  const shared = Math.min(leftChars.length, rightChars.length)
  for (let index = 0; index < shared; index += 1) {
    const x = leftChars[index].codePointAt(0)
    const y = rightChars[index].codePointAt(0)
    if (x !== y) return x < y ? -1 : 1
  }
  if (leftChars.length === rightChars.length) return 0
  return leftChars.length < rightChars.length ? -1 : 1
}

/** UTC calendar day for an epoch millisecond, or null when out of Date range. */
function learningCoreUtcDate(timestamp) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().slice(0, 10)
}

/* --------------------------------------------------------- envelope API */

/**
 * Validate only the generic envelope. No payload field is interpreted.
 *
 * v1 requires id (trimmed, 1..128), source/type (trimmed, nonempty, no control
 * characters), finite timestamp, string subject, an array of trimmed nonempty
 * string knowledgeIds, and an own JSON-value payload. Future envelope versions
 * (integer > 1) require only id, version, source, type and an own payload so
 * their extra fields and payloads can round-trip without this version
 * understanding them. The input object is never mutated and is returned as
 * `event`; unknown fields and payload values are preserved as-is.
 *
 * @param {*} raw candidate event
 * @returns {null|{kind:'v1'|'future', event:Object, id:string, source:string, type:string, schemaVersion:number}}
 */
function validateLearningEnvelope(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const version = raw.schemaVersion
  if (!Number.isInteger(version) || version < 1) return null

  const id = learningCoreString(raw.id)
  if (id === '' || id.length > LEARNING_EVENT_ID_MAX) return null

  const source = learningCoreString(raw.source)
  const type = learningCoreString(raw.type)
  if (source === '' || LEARNING_CORE_CONTROL_CHARS.test(source)) return null
  if (type === '' || LEARNING_CORE_CONTROL_CHARS.test(type)) return null

  if (!learningCoreOwn(raw, 'payload')) return null
  if (!learningCoreIsJsonValue(raw.payload, new Set())) return null

  if (version === LEARNING_EVENT_SCHEMA_VERSION) {
    if (!Number.isFinite(raw.timestamp)) return null
    if (typeof raw.subject !== 'string') return null
    if (!Array.isArray(raw.knowledgeIds)) return null
    for (let index = 0; index < raw.knowledgeIds.length; index += 1) {
      const knowledgeId = raw.knowledgeIds[index]
      if (typeof knowledgeId !== 'string' || knowledgeId.trim() === '') return null
    }
  }

  return {
    kind: version === LEARNING_EVENT_SCHEMA_VERSION ? 'v1' : 'future',
    event: raw,
    id,
    source,
    type,
    schemaVersion: version,
  }
}

/**
 * Normalize knowledge ids for producers: trimmed nonempty strings, unique in
 * first-seen order. Non-arrays and invalid entries contribute nothing. No
 * syntax rule, length cap or count cap is imposed here; the Host owns the
 * authoring-time acceptance policy.
 *
 * @param {*} value candidate knowledge-id list
 * @returns {string[]}
 */
function normalizeLearningKnowledgeIds(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const id = entry.trim()
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/* ------------------------------------------------------------ store API */

/** A new empty schema-2 event store. */
function emptyLearningStore() {
  return { schemaVersion: LEARNING_STORE_SCHEMA_VERSION, events: [] }
}

/**
 * Serialize a schema-2 store. Only base-valid envelopes are included; valid
 * unknown/future events are written as the same objects, in input order,
 * without normalization or id de-duplication. Malformed entries are skipped
 * and nothing in the input is mutated.
 *
 * @param {*} events candidate events
 * @returns {string} JSON for `{schemaVersion: 2, events: [...]}`
 */
function serializeLearningStore(events) {
  const retained = []
  if (Array.isArray(events)) {
    for (const candidate of events) {
      const validated = validateLearningEnvelope(candidate)
      if (validated !== null) retained.push(validated.event)
    }
  }
  return JSON.stringify({
    schemaVersion: LEARNING_STORE_SCHEMA_VERSION,
    events: retained,
  })
}

/** Corrupt/unsupported parse result with the common shape. */
function learningCoreStoreFailure(status, error) {
  return { status, events: [], dropped: 0, duplicates: 0, error }
}

/**
 * Parse an already-JSON-parsed schema-2 store. Only the generic store envelope
 * is checked; payloads are opaque. Malformed base envelopes are dropped and
 * counted. Ids are unique across all types (first occurrence wins), so a
 * duplicate is counted and omitted, never rewritten. Valid unknown/future
 * events are included as the original objects. No source/type classification is
 * attempted here.
 *
 * @param {*} parsed decoded JSON value
 * @returns {{status:'ok'|'corrupt'|'unsupported', events:Object[], dropped:number, duplicates:number, error:string|null}}
 */
function parseLearningStoreValue(parsed) {
  return learningCoreCollectStore(parsed, validation => validation.event)
}

// Let a domain decoder reuse the validation for this exact snapshot. The
// generic API still returns the original events and knows no Quiz types.
function learningCoreCollectStore(parsed, project) {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return learningCoreStoreFailure('corrupt', 'invalid-schema')
  }
  if (parsed.schemaVersion !== LEARNING_STORE_SCHEMA_VERSION) {
    return learningCoreStoreFailure('unsupported', 'unsupported-version')
  }
  if (!Array.isArray(parsed.events)) {
    return learningCoreStoreFailure('corrupt', 'invalid-schema')
  }

  const events = []
  const seen = new Set()
  let dropped = 0
  let duplicates = 0
  for (const candidate of parsed.events) {
    const validated = validateLearningEnvelope(candidate)
    if (validated === null) {
      dropped += 1
      continue
    }
    if (seen.has(validated.id)) {
      duplicates += 1
      continue
    }
    seen.add(validated.id)
    events.push(project(validated))
  }
  return { status: 'ok', events, dropped, duplicates, error: null }
}

/**
 * Parse a raw stored string. Null and '' mean an empty store; bad JSON or any
 * other non-string value is corrupt; otherwise the parsed value goes through
 * parseLearningStoreValue. Never mutates anything.
 *
 * @param {*} raw stored JSON text (or missing value)
 * @returns {{status:'ok'|'empty'|'corrupt'|'unsupported', events:Object[], dropped:number, duplicates:number, error:string|null}}
 */
function parseLearningStore(raw) {
  if (raw === null || raw === '') {
    return { status: 'empty', events: [], dropped: 0, duplicates: 0, error: null }
  }
  if (typeof raw !== 'string') return learningCoreStoreFailure('corrupt', 'invalid-json')
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return learningCoreStoreFailure('corrupt', 'invalid-json')
  }
  return parseLearningStoreValue(parsed)
}

/* ----------------------------------------------------- generic analytics */

/**
 * Rolling-window filter over envelope timestamps. Mirrors the existing
 * period-filter semantics: non-array input -> []; 'all' and any unknown period
 * return a shallow copy of every entry; '7d' and '30d' keep entries whose
 * timestamp (read with getTimestamp, default event.timestamp) falls in the
 * inclusive UTC-epoch window. Non-object entries and non-finite timestamps are
 * skipped in windowed modes. Input is never mutated.
 *
 * @param {*} events candidate events
 * @param {*} period '7d' | '30d' | anything else for no window
 * @param {number} [now] window end in epoch milliseconds
 * @param {function(Object):number} [getTimestamp] envelope timestamp reader
 * @returns {Array}
 */
function filterLearningEventsByPeriod(
  events,
  period,
  now = Date.now(),
  getTimestamp = (event) => event.timestamp,
) {
  if (!Array.isArray(events)) return []
  if (period !== '7d' && period !== '30d') return events.slice()
  const days = period === '7d' ? 7 : 30
  const cutoff = now - days * 86400000
  const readTimestamp = typeof getTimestamp === 'function'
    ? getTimestamp
    : (event) => event.timestamp
  const inWindow = []
  for (const event of events) {
    if (!event || typeof event !== 'object') continue
    const timestamp = readTimestamp(event)
    if (!Number.isFinite(timestamp)) continue
    if (timestamp >= cutoff && timestamp <= now) inWindow.push(event)
  }
  return inWindow
}

/**
 * Summarize general learning activity using envelope fields only. An event is
 * counted when it is a non-array object with a finite timestamp and a trimmed
 * nonempty string source. It contributes to eventCount, its source, its UTC
 * activity day (timestamp floored), and its knowledge ids. Events with no
 * valid knowledge ids still count everywhere else and also increment
 * untaggedEventCount. Knowledge ids are unique per event. Payload is never
 * read, so reading/experiment-style and unknown event types participate
 * without needing any source-specific field.
 *
 * Rows: activeDates sorted by date ascending; sources and knowledgeExposure
 * sorted by eventCount descending, then code-point ascending.
 *
 * @param {*} events candidate events
 * @returns {{eventCount:number, activeDates:Array, sources:Array, knowledgeExposure:Array, untaggedEventCount:number}}
 */
function summarizeLearningActivity(events) {
  const summary = {
    eventCount: 0,
    activeDates: [],
    sources: [],
    knowledgeExposure: [],
    untaggedEventCount: 0,
  }
  if (!Array.isArray(events)) return summary

  const dates = new Map()
  const sources = new Map()
  const knowledge = new Map()

  for (const event of events) {
    if (event === null || typeof event !== 'object' || Array.isArray(event)) continue
    if (!Number.isFinite(event.timestamp)) continue
    const source = learningCoreString(event.source)
    if (source === '') continue

    summary.eventCount += 1
    sources.set(source, (sources.get(source) || 0) + 1)

    const day = learningCoreUtcDate(Math.floor(event.timestamp))
    if (day !== null) dates.set(day, (dates.get(day) || 0) + 1)

    const ids = normalizeLearningKnowledgeIds(event.knowledgeIds)
    if (ids.length === 0) {
      summary.untaggedEventCount += 1
    } else {
      for (const id of ids) knowledge.set(id, (knowledge.get(id) || 0) + 1)
    }
  }

  summary.activeDates = Array.from(dates, ([date, eventCount]) => ({ date, eventCount }))
    .sort((left, right) => (
      left.date < right.date ? -1 : left.date > right.date ? 1 : 0
    ))
  summary.sources = Array.from(sources, ([source, eventCount]) => ({ source, eventCount }))
    .sort((left, right) => (
      (right.eventCount - left.eventCount)
      || learningCoreCompareCodePoints(left.source, right.source)
    ))
  summary.knowledgeExposure = Array.from(knowledge, ([knowledgeId, eventCount]) => ({
    knowledgeId,
    eventCount,
  })).sort((left, right) => (
    (right.eventCount - left.eventCount)
    || learningCoreCompareCodePoints(left.knowledgeId, right.knowledgeId)
  ))

  return summary
}
