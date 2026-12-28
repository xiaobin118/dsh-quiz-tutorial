/**
 * @module state
 * Pure progress/queue helpers over the persisted shape:
 * `{ deckId, qi, answers, mistakes, tab, view }`.
 *
 * Every function here is pure and side-effect free; the page component owns the
 * React state.
 *
 * Provides: folderKeyOf, groupDecks, normalizeCollapsedFolders,
 * toggleCollapsedFolder, storedQuizAnswer, withoutDeckAnswers, withoutDeckMistakes, validQuizProgress, readStored, MISTAKE_SEP,
 * mistakeKey, splitMistakeKey, normalizeMistakes, resolveQueueItem, mistakeRows,
 * isMultiAnswer, correctIndexes, toPickIndexes, togglePickIndex, isCorrectAnswer, lettersFor,
 * optionState,
 * formatTime, deckFingerprint, diffDecks, refreshSummary, fetchDecks.
 * Requires: STORAGE_KEY (base.js).
 */

/** Folder key is the deck's trimmed subject; an empty subject is uncategorized. */
function folderKeyOf(deck) {
  return deck !== null && typeof deck === 'object' && typeof deck.subject === 'string'
    ? deck.subject.trim()
    : ''
}

/**
 * Group decks into course folders without changing their per-folder order.
 * The uncategorized group (`''`) always sorts last.
 */
function groupDecks(decks) {
  const groups = new Map()
  for (const deck of Array.isArray(decks) ? decks : []) {
    const key = folderKeyOf(deck)
    if (!groups.has(key)) groups.set(key, { key, decks: [] })
    groups.get(key).decks.push(deck)
  }
  return [...groups.values()].sort((left, right) => {
    if (left.key === '') return 1
    if (right.key === '') return -1
    return left.key.localeCompare(right.key, 'zh')
  })
}

/** Accept only unique folder-name strings; `''` is the uncategorized folder. */
function normalizeCollapsedFolders(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const key = item.trim()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

/** Toggle one folder key; returns a fresh normalized array. */
function toggleCollapsedFolder(collapsed, key) {
  const current = normalizeCollapsedFolders(collapsed)
  if (typeof key !== 'string') return current
  const normalized = key.trim()
  return current.includes(normalized)
    ? current.filter((item) => item !== normalized)
    : [...current, normalized]
}

// IDs can coincide with inherited object properties.
function storedQuizAnswer(answers, deckId, questionId) {
  const state = answers && Object.hasOwn(answers, deckId) ? answers[deckId] : null
  return state && Object.hasOwn(state, questionId) ? state[questionId] : undefined
}

function withoutDeckAnswers(answers, deckId) {
  const next = { ...answers }
  delete next[deckId]
  return next
}

function withoutDeckMistakes(mistakes, deckId) {
  const next = {}
  for (const [key, record] of Object.entries(mistakes)) {
    const parts = splitMistakeKey(key)
    if (parts !== null && parts[0] === deckId) continue
    next[key] = record
  }
  return next
}

// Progress writes must not replay another tab's old answers on navigation.
// Rebase only the records edited since the last successful local write.
// A simultaneous edit of the same record still follows last-writer-wins.
function mergeProgressRecords(latest, previous, next, nested = false) {
  const entries = new Map(Object.entries(latest ?? {}))
  if (previous === next) return Object.fromEntries(entries)
  const keys = new Set([...Object.keys(previous ?? {}), ...Object.keys(next ?? {})])
  for (const key of keys) {
    const before = previous && Object.hasOwn(previous, key) ? previous[key] : undefined
    const after = next && Object.hasOwn(next, key) ? next[key] : undefined
    if (before === after) continue
    if (after === undefined) entries.delete(key)
    else entries.set(key, nested ? mergeProgressRecords(entries.get(key), before, after) : after)
  }
  return Object.fromEntries(entries)
}

// A write rebases the entire record, while a scoped recommendation only
// needs answers from its own decks. Missing fields occur in older records.
function validQuizProgress(value, decks) {
  const record = item => item !== null && typeof item === 'object' && !Array.isArray(item)
  if (!record(value) || ![undefined, 1, 2].includes(value.v)
    || (value.mistakes !== undefined && !record(value.mistakes))) return false
  if (value.answers === undefined) return true
  if (!record(value.answers)) return false
  const index = pick => Number.isInteger(pick) && pick >= 0
  const answer = pick => index(pick) || (Array.isArray(pick) && pick.length > 0
    && pick.every(index) && new Set(pick).size === pick.length)
  const deckAnswers = entries => record(entries) && Object.values(entries).every(answer)
  return decks ? decks.every(deck => !Object.hasOwn(value.answers, deck.id) || deckAnswers(value.answers[deck.id]))
    : Object.values(value.answers).every(deckAnswers)
}

// Teacher needs to distinguish absent progress from an unreadable record.
// Quiz keeps its historical null fallback when restoring the workspace.
function readTeacherProgress() {
  return readStored(false)
}

function readStored(invalid = null) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return null
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return invalid
    return parsed
  } catch {
    return invalid
  }
}

const MISTAKE_SEP = '::'

function mistakeKey(deckId, qid) {
  return `${deckId}${MISTAKE_SEP}${qid}`
}

function splitMistakeKey(key) {
  const at = key.indexOf(MISTAKE_SEP)
  if (at <= 0 || at + MISTAKE_SEP.length >= key.length) return null
  return [key.slice(0, at), key.slice(at + MISTAKE_SEP.length)]
}

function normalizeMistakes(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out = {}
  for (const [key, record] of Object.entries(raw)) {
    if (record === null || typeof record !== 'object' || Array.isArray(record)) continue
    const wrong = Number.isFinite(record.wrong) && record.wrong > 0 ? Math.floor(record.wrong) : 1
    const lastAt = Number.isFinite(record.lastAt) ? record.lastAt : Date.now()
    const masteredAt = Number.isFinite(record.masteredAt) ? record.masteredAt : null
    const rawPick = Array.isArray(record.lastPick)
      ? record.lastPick.filter((entry) => Number.isInteger(entry)).sort((left, right) => left - right)
      : record.lastPick
    const lastPick = Array.isArray(rawPick)
      ? (rawPick.length > 0 ? rawPick : null)
      : (Number.isInteger(rawPick) ? rawPick : null)
    out[key] = { wrong, lastAt, masteredAt, lastPick }
  }
  return out
}

/** True for a deck question that carries `answers` instead of `answer`. */
function isMultiAnswer(question) {
  return question !== null && typeof question === 'object' && Array.isArray(question.answers)
}

/** The correct option indexes for either question shape. */
function correctIndexes(question) {
  if (isMultiAnswer(question)) return question.answers
  return question && Number.isInteger(question.answer) ? [question.answer] : []
}

/** Normalize a stored answer (number, array, or junk) to an index list. */
function toPickIndexes(value) {
  if (Array.isArray(value)) return value.filter((entry) => Number.isInteger(entry))
  return Number.isInteger(value) ? [value] : []
}

/** Toggle one index in a sorted multi-select list. */
function togglePickIndex(picks, index) {
  const current = toPickIndexes(picks)
  return current.includes(index)
    ? current.filter((entry) => entry !== index)
    : [...current, index].sort((left, right) => left - right)
}

/** Exact set match: multi-select has no partial credit. */
function isCorrectAnswer(question, value) {
  const correct = [...correctIndexes(question)].sort((left, right) => left - right)
  const picks = [...toPickIndexes(value)].sort((left, right) => left - right)
  if (picks.length !== correct.length) return false
  return picks.every((pick, index) => pick === correct[index])
}

/** "A, C" for a value; used by verdict cards and the mistake log. */
function lettersFor(value) {
  return [...toPickIndexes(value)].sort((left, right) => left - right).map(letterOf).join(', ')
}

/**
 * Visual state of one option after (or before) answering.  `selected` is the
 * pre-submit draft state for multi-select and is handled by the component; this
 * function only describes the graded states.
 */
function optionState(question, picked, index) {
  if (picked === null || picked === undefined) return 'idle'
  if (isMultiAnswer(question)) {
    const picks = new Set(toPickIndexes(picked))
    const correct = new Set(correctIndexes(question))
    if (picks.has(index)) return correct.has(index) ? 'picked-correct' : 'picked-wrong'
    return correct.has(index) ? 'reveal-correct' : 'dim'
  }
  if (picked === question.answer) return index === picked ? 'picked-correct' : 'dim'
  if (index === picked) return 'picked-wrong'
  if (index === question.answer) return 'reveal-correct'
  return 'dim'
}

function resolveQueueItem(decks, item) {
  const deck = decks.find((entry) => entry.id === item.deckId)
  if (!deck) return null
  const question = deck.questions.find((entry) => entry.id === item.qid)
  if (!question) return null
  return { deck, question }
}

function mistakeRows(decks, mistakes) {
  const rows = []
  for (const [key, rec] of Object.entries(mistakes)) {
    const parts = splitMistakeKey(key)
    if (!parts) continue
    const [deckId, qid] = parts
    const deck = decks.find((entry) => entry.id === deckId) ?? null
    const question = deck ? (deck.questions.find((entry) => entry.id === qid) ?? null) : null
    rows.push({ key, deckId, qid, deck, question, rec })
  }
  rows.sort((left, right) => {
    const leftOpen = left.rec.masteredAt === null ? 0 : 1
    const rightOpen = right.rec.masteredAt === null ? 0 : 1
    if (leftOpen !== rightOpen) return leftOpen - rightOpen
    return (right.rec.lastAt || 0) - (left.rec.lastAt || 0)
  })
  return rows
}

function formatTime(ts) {
  if (!Number.isFinite(ts)) return ''
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    })
  } catch {
    return ''
  }
}

/**
 * Fingerprint one deck for change detection.  The Host sends whole decks, so a
 * stable JSON string is enough to tell "same deck" from "same id, new content"
 * (a `quiz_save_deck` overwrite) without a version field.
 */
function deckFingerprint(deck) {
  return JSON.stringify(deck)
}

/**
 * Compare two deck lists by id + content.
 * @returns {{added: string[], updated: string[], removed: string[]}}
 */
function diffDecks(previous, next) {
  const before = new Map((previous ?? []).map((deck) => [deck.id, deckFingerprint(deck)]))
  const after = new Map((next ?? []).map((deck) => [deck.id, deckFingerprint(deck)]))
  const added = [...after.keys()].filter((id) => !before.has(id))
  const updated = [...after.keys()].filter((id) => before.has(id) && before.get(id) !== after.get(id))
  const removed = [...before.keys()].filter((id) => !after.has(id))
  return { added, updated, removed }
}

/** What the refresh status line reports: totals plus the delta since last load. */
function refreshSummary(previous, next, at = Date.now()) {
  const diff = diffDecks(previous, next)
  const list = next ?? []
  return {
    at,
    total: list.length,
    userCount: list.length,
    added: diff.added,
    updated: diff.updated,
    removed: diff.removed,
    changed: diff.added.length + diff.updated.length + diff.removed.length,
  }
}

async function fetchDecks(signal) {
  const response = await fetch(`${ENDPOINT}?ts=${Date.now()}`, {
    signal,
    headers: { accept: 'application/json' },
    cache: 'no-store',
    credentials: 'same-origin',
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = await response.json()
  if (data === null || typeof data !== 'object' || !Array.isArray(data.decks)) {
    throw new Error('unexpected payload')
  }
  return data
}
