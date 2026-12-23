# Learning model and local history

This is the reference for the v1.2.0 learning-history feature: how an attempt
is defined, how the derived statistics are computed, and how the local store is
kept. The feature is intentionally local-only: the browser's `localStorage` is
the only place attempts live, there is no host route, no upload and no sync.

This document is the **quiz event and storage reference**. For the broader
Learning Core / Quiz boundary and the planned DSH Teacher migration, see
[architecture.md](architecture.md).

Code map:

- `client/src/base.js` — storage keys and the 2000/512 KiB caps.
- `client/src/learning-core.js` — generic `LearningEvent` validation, the event
  store codec, period filtering and the general learning-activity summary.
- `client/src/history.js` — the quiz adapter: attempt construction,
  fingerprinting, `quiz.attempt` payload validation, legacy store migration,
  and append/clear/deck-purge operations.
- `client/src/analytics.js` — pure quiz analytics over the flat attempt
  projection, the Markdown learning summary and UI-facing view selectors.
- `client/src/page.js` — records one attempt per submission.
- `client/src/learning-ui.js` — confidence picker and the learning dashboard.

## Event envelope and quiz projection

Every stored record is a `LearningEvent` envelope. Quiz submissions use the
exact pair `source: "quiz"`, `type: "quiz.attempt"`; everything quiz-specific
lives in `payload`. Other event types may use the same envelope later.

```json
{
  "schemaVersion": 1,
  "id": "att-1",
  "source": "quiz",
  "type": "quiz.attempt",
  "timestamp": 1000000,
  "subject": "机器学习",
  "knowledgeIds": ["ml.clustering.kmeans"],
  "payload": {
    "deckId": "deck-a",
    "questionId": "q1",
    "questionVersion": "qfv1:0123456789abcdef",
    "topic": "梯度下降",
    "selected": [0],
    "correctAnswers": [0],
    "isCorrect": true,
    "confidence": null,
    "mode": "practice",
    "attemptNumber": 1,
    "explanationViewedBefore": false,
    "misconceptionIds": []
  }
}
```

`startedAt`, `activeDurationMs` and `variantFamilyId` are optional payload
fields. In a stored known quiz v1 event, timing is canonical: the envelope
`timestamp` is an integer millisecond value, `startedAt` (when present) is at or
before it, and a canonical event with `startedAt` also carries
`activeDurationMs = timestamp - startedAt` (an event with `startedAt` alone is
quarantined; `activeDurationMs` may appear alone). The flat attempt object used
by quiz analytics and the UI is derived from a valid quiz event; `submittedAt`
is the envelope `timestamp`, and
`id`/`schemaVersion`/`subject`/`knowledgeIds` are lifted from the envelope.
That projection is deliberately still available so v1.2.0 analytics and UI
behavior does not change. It is **not** the storage format anymore.

Only `source === "quiz" && type === "quiz.attempt" && schemaVersion === 1` with
a valid canonical payload is projected as an attempt. Unknown types and future
envelope versions are preserved opaquely, never interpreted as attempts. A
malformed or non-canonical known quiz event is preserved in quarantine and
excluded from the projection; stored known events are never silently rewritten
on read. Future envelope versions require only `id`, `schemaVersion`, `source`,
`type` and `payload`; they may omit `timestamp`/`subject`/`knowledgeIds` and
remain stored, though general activity analytics can only count/date events
that expose a finite timestamp and source.
An event with a quiz-shaped payload under another source/type is not an
attempt. Base-malformed entries are dropped; duplicate ids are first-wins
globally; `parseHistory` reports `dropped`, `duplicates`, `invalidQuizEvents`
and `unrecognizedEvents`, and `readHistory` keeps the raw store for backups.

The current store envelope is:

```json
{ "schemaVersion": 2, "events": [ /* LearningEvent[] */ ] }
```

`schemaVersion: 2` versions the store, independently of the event
`schemaVersion: 1`. See [Local storage](#local-storage) for migration.

## Attempt model

One submitted answer is one **immutable** quiz event. At the intent level the
store is append-only: normal writes only add an event; the only removals are
cap pruning of the oldest **valid quiz** events, an explicit clear, and
deletion of one deck's quiz attempts after the deck itself has been deleted.
Unknown/future and quarantined events are never auto-pruned; whole-store
rewrites for migration, pruning or repair never edit a valid quiz event's
fields.

The **flat attempt projection** used by quiz analytics and the current UI has
this shape:

```json
{
  "schemaVersion": 1,
  "id": "att-1",
  "deckId": "deck-a",
  "questionId": "q1",
  "questionVersion": "qfv1:0123456789abcdef",
  "subject": "机器学习",
  "topic": "梯度下降",
  "knowledgeIds": [],
  "selected": [0],
  "correctAnswers": [0],
  "isCorrect": true,
  "confidence": null,
  "submittedAt": 1000000,
  "attemptNumber": 1,
  "mode": "practice",
  "explanationViewedBefore": false,
  "misconceptionIds": []
}
```

Optional fields: `startedAt`, `activeDurationMs` and `variantFamilyId`.
The table below describes the fields of this projection; storage places all
except `schemaVersion`/`id`/`subject`/`knowledgeIds` in the event payload and
uses the envelope `id`/`subject`/`knowledgeIds`/`timestamp`. This projection
(and legacy flat input) is tolerant: it floors clocks and derives
`activeDurationMs`, whereas stored known quiz events must already satisfy the
canonical timing invariant above or they are quarantined raw.

| Field | Meaning |
| --- | --- |
| `schemaVersion` | In the flat projection/attempt builder this is `1`. In storage, the **event** schema is `1` and the **store** schema is `2`; any store schema other than `1`/`2` is left untouched as `unsupported`. |
| `id` | Attempt id (trimmed, 1–128 chars). Ids are unique; a duplicate id is dropped on read and ignored on a clean append (a partial store is still rewritten). |
| `deckId`, `questionId` | Identity of the source deck and question. |
| `questionVersion` | Fingerprint of the answer semantics (see below), `qfv1:` + 16 lowercase hex chars. Stored attempts with any other version shape are dropped by the strict reader. |
| `subject`, `topic` | Snapshot of `deck.subject` and `question.topic` at submission time, trimmed; empty strings are legitimate (shown as untagged in the dashboard). Historical rows keep the snapshot even if the deck is edited later. |
| `knowledgeIds` | Stable knowledge ids from the question, in first-seen order (envelope-level, separate from the display `topic`). A topic-only question has `[]`; no id is synthesized from the topic, deck id or question id. New saves require the stable id form; legacy deck files load with their old ids preserved. |
| `selected` | Sorted, unique, non-negative option indexes the learner chose; must be non-empty. |
| `correctAnswers` | Sorted, unique, non-negative correct indexes from the question; must be non-empty. |
| `isCorrect` | Exact set equality of `selected` and `correctAnswers`; on read the stored flag must agree with the recomputed equality or the attempt is rejected. |
| `confidence` | One of `1..4`, or `null` when the learner did not mark confidence. |
| `submittedAt` | Flat-projection alias for the event envelope `timestamp` (client-clock epoch milliseconds, floored). Required and finite. |
| `startedAt` | Optional client-clock epoch milliseconds when the question was shown. |
| `activeDurationMs` | Optional, derived as `submittedAt - startedAt` when that is non-negative, else the stored value. It is not currently used in any ratio. |
| `attemptNumber` | 1 + the number of stored attempts for the same identity at submission time. Informational; analytics never rely on it. |
| `mode` | `practice`, `retry`, `review` or `transfer` (see below). |
| `explanationViewedBefore` | Whether the solution/explanation had been revealed for this question before this submission; a retry keeps it `true`. |
| `misconceptionIds` | Diagnosis ids reachable from the learner's wrong picks (see misconception attribution). |
| `variantFamilyId` | Optional variant/transfer family id from the question or recording input; not part of the identity tuple. |

### Identity and first attempts

A question's identity is the tuple `(deckId, questionId, questionVersion)`,
compared with JSON tuple keys (never string concatenation). A different
`questionVersion` is a different question for every statistic. The **first
attempt** of an identity is the single earliest stored event by
`(submittedAt ascending, id ascending by Unicode code point, original index)`.
Mode is not filtered: if the earliest stored event for an identity came from a
retry, review or transfer, that event is still its first attempt. The "first"
attempt is therefore the first locally recorded one, not necessarily the
learner's first-ever encounter — history before v1.2.0 was never backfilled,
and pruning can remove old first attempts. First-attempt identity is always
decided from the full local history; a period view only counts the first event
when that first attempt itself falls inside the selected window.

### Modes

- `practice` — a normal deck run.
- `retry` — the question was retried after a wrong answer in the same run.
- `review` — answered from the mistake review queue.
- `transfer` — a normal run of a question carrying a `variantFamilyId`.

Mode is assigned with precedence `review` > `retry` > `transfer` > `practice`.
It is only used to report retry and review accuracy; it never changes which
event counts as first.

### Question version: what is included

`questionVersion` is a deterministic fingerprint (two 32-bit hashes of the
canonical answer semantics). The canonical object includes:

- `prompt` and `conditions`;
- `inputs` in their original order, each with `label` plus its scalar or matrix value;
- `options` in their original order, each with its `kind` and text or matrix;
- single vs multi answer kind;
- the sorted correct answer indexes.

Deliberately **excluded** (changing these does not create a new version):

- deck id, title, subject, description, notes and other deck metadata;
- question id, topic, level, `knowledgeIds`, `variantFamilyId`;
- `formula`, `steps`, `pitfall` and other explanation text;
- option `note` and option `diagnosis` metadata.

Option order and input order are preserved because recorded indexes depend on
them. Editing an answer, prompt, condition, option text or correct index does
produce a new version, and old and new attempts are then counted separately.

### Confidence

Confidence is marked before answering and locked once the answer is submitted;
an unmarked question stores `null`. The four levels are:

| Value | Meaning |
| --- | --- |
| `1` | Guessing (猜测) |
| `2` | Unsure (不确定) |
| `3` | Fairly confident (比较确定) |
| `4` | Very confident (非常确定) |
| `null` | No mark / unlabeled |

A **high-confidence attempt** is confidence `3` or `4`. A **high-confidence
error** is a high-confidence attempt with `isCorrect === false`. Its rate uses
**all high-confidence attempts** as the denominator (not all attempts), and is
`null` when that denominator is zero. There is no average-confidence score.

### Multi-select false positives and negatives

A question is multi-select when `correctAnswers.length >= 2`. For wrong
multi-select attempts only:

- false positives = `|selected \ correctAnswers|` (picked but not correct);
- false negatives = `|correctAnswers \ selected|` (correct but not picked).

A wrong single-choice attempt contributes `0` to both, and a correct attempt
always contributes `0`. `isCorrect` itself remains exact set equality, so an
extra pick makes the attempt wrong.

## Misconception attribution and diagnosis

Misconception ids are recorded at submission time from the **selected wrong
options**: for each false-positive option index, the id at
`deck.questions[].options[].diagnosis.id` (if present) is added once. Correct
options, false negatives, option notes, question text and explanation text are
never mined for ids.

The dashboard can scan deck data for diagnosis metadata to display a label,
category and knowledge id:

```js
{ id, label, category, knowledgeId }
```

`summarizeMisconceptions(attempts, decks)` groups **wrong** attempts by id:

- one attempt contributes at most once per id, even if the id is repeated;
- `occurrences` counts those wrong attempts;
- `distinctQuestions` counts distinct `(deckId, questionId)` pairs, ignoring
  `questionVersion`;
- `distinctDecks` counts distinct `deckId`s;
- `lastOccurredAt` is the latest `submittedAt`;
- `questionRefs` holds the unique `{ deckId, questionId }` pairs, sorted by
  deck then question;
- `label` comes from the diagnosis metadata, falling back to the id; `category`
  and `knowledgeId` fall back to `null`;
- ids that only appear in deck metadata, never on a wrong attempt, are omitted;
- entries sort by `occurrences` desc, `lastOccurredAt` desc, then id code point.

The diagnosis scan is defensive: malformed decks/questions/options and
non-string ids are ignored. A diagnosis may be an object or an array of
objects; the first non-empty value for each field wins.

## General analytics (`client/src/learning-core.js`)

These functions use only envelope-level fields and never read `isCorrect` or
quiz payload grading fields. They are the reusable layer for future modules.

- `filterLearningEventsByPeriod(events, period, now = Date.now(), getTimestamp)`
  — the generic rolling `7d`/`30d` window over `event.timestamp` (or the
  supplied getter); `'all'`/unknown periods return a shallow copy. The quiz
  `filterAttemptsByPeriod` delegates here using `submittedAt`.
- `summarizeLearningActivity(events)` — `{ eventCount, activeDates, sources,
  knowledgeExposure, untaggedEventCount }`. It counts every event with a
  finite timestamp and non-empty `source`, regardless of type (unknown/future
  types included) and dates it in UTC (`YYYY-MM-DD`); a reading or experiment
  event with no `isCorrect` is countable. `knowledgeExposure` counts unique
  stable `knowledgeIds` per event (sorted count desc, id asc); events without
  ids increment `untaggedEventCount`.

## Quiz analytics (`client/src/analytics.js`)

All functions are pure, never mutate their input, and work on normalized
attempt objects (the quiz projection) directly. Entries without a string
`deckId`/`questionId`, a finite `submittedAt`, or a boolean `isCorrect` are
ignored so malformed/non-quiz data cannot produce `NaN`. Unknown event types
never reach these functions. Ratios are raw `0..1` numbers, or `null` whenever
the denominator is zero. A negative lookup is never reported as `0%`: render
`null` as unavailable.

- `filterAttemptsByPeriod(attempts, period, now = Date.now())` — delegates to
  the generic filter with `submittedAt`: `'7d'`/`'30d'` keep
  `now - days * 86400000 <= submittedAt <= now` (both edges inclusive, future
  timestamps excluded). `'all'` and unknown periods return a shallow copy.
- `firstAttempts(attempts)` — one first event per identity tuple, as defined
  above, returned sorted by `(submittedAt, id)`.
- `summarizeAttempts(attempts, options = {})` — overall, first-attempt,
  retry, review, high-confidence, multi-select FP/FN and last-practiced
  statistics. By default first attempts are chosen from `attempts`; pass
  `{ firstSource }` (the full history) to choose identity globally while
  counting only first events present in `attempts`.
- `summarizeConfidence(attempts)` — total/labeled/unlabeled counts, one row per
  level `1..4`, and the high-confidence error rate.
- `groupAttemptsByTopic(attempts, options = {})` — rows keyed by
  `(subject, topic)`. Subjects
  are never merged across one another, and empty strings remain their own
  untagged row. Per-row unique questions use the identity tuple. First-attempt
  fields are assigned from the **global** first-attempt set to each first
  event's own `(subject, topic)` snapshot; they are never recomputed inside a
  row (so a row can have attempts but zero first attempts, giving a `null`
  first accuracy). `{ firstSource }` has the same global-identity meaning as
  in `summarizeAttempts`. Base order: attempts desc, subject asc, topic asc.
- `sortTopicsByWeakness(rows)` — copy sorted by accuracy asc (null last), first
  accuracy asc (null last), attempts desc, subject, topic.
- `sortTopicsByRecentError(rows)` — copy sorted by `lastWrongAt` desc (null
  last), attempts desc, subject, topic.
- `summarizeMisconceptions(attempts, decks = [])` — see the misconception
  attribution section above.
- `formatPercent(value)` — `'—'` for missing/non-number/non-finite values,
  otherwise `(value * 100).toFixed(1) + '%'` (for example `50.0%`).
- `buildQuizDashboardView(attempts, options = {})` — the UI-facing selector.
  With `{ now, period = 'all', topicSort = 'weakness', decks = [] }` it returns
  `{ attempts, filtered, period, summary, topics, misconceptions, historyRows,
  isEmpty }`; `summary` is period-scoped with global first-attempt identities,
  `topics` is sorted by weakness or recent error, and `historyRows` is newest
  first (ties by id descending). The dashboard calls this one function instead
  of assembling analytics primitives itself.
- `buildQuizOverview(attempts)` — all-time `{ attempts, summary, isEmpty }` for
  the page header and aside.
- `buildLearningSummary(attempts, options = {})` — pure Markdown, with
  `options` `{ now = Date.now(), language = 'zh', decks = [], period = 'all',
  periodLabel = '' }`. `period` narrows the counted events with the same
  rolling-window rule; first-attempt identities are still chosen from the full
  `attempts` list. When a non-empty `periodLabel` is supplied, the summary
  prints it and the empty-period branch says there are no records in that
  period. The page passes the selected period and its localized label.

The summary contains:

- title `# 个人学习摘要` / `# Personal learning summary`, a deterministic UTC
  timestamp (`YYYY-MM-DD HH:MM UTC`) from `now`, and the unique subject list
  (empty subject → untagged);
- practice-overview bullets: total attempts, unique questions, overall
  accuracy, first-attempt accuracy, retry and review accuracy (unavailable
  when there are no retry/review attempts), and high-confidence errors plus
  their rate, all with `correct/total` and a formatted percentage;
- up to five weak topics from `sortTopicsByWeakness`, keeping only topics with
  at least one wrong attempt (`totalAttempts > correctAttempts`); each bullet
  names the sanitized subject/topic, attempts, correct count, first-attempt
  accuracy and overall accuracy. With no such topic it prints a neutral line
  and never claims mastery;
- up to five repeated misconceptions with label, occurrences, distinct
  questions and distinct decks, or a neutral empty line;
- a next-practice request asking the agent for new variant/transfer questions
  from the weak topics and misconceptions, explicitly avoiding simple number
  substitution and asking for changed conditions, counterexamples or a new
  context.

Subject and topic text in the summary has control characters/newlines replaced
by spaces and is truncated to about 100 characters; raw prompts, options and
solutions are never included. With no valid attempts the summary is only the
title and an honest "no local learning records" sentence (or "no records in the
selected period" when a period label is supplied), with no metrics or table. Output is capped at `MAX_LEARNING_SUMMARY_CHARS = 4000` characters; when
it overflows, the text is cut at the last newline before the limit and a
language-specific truncation note is appended (so no table row or inline
expression is sliced in half).

`detectLanguage(t)` is a small UI helper: it returns `'zh'` when the translated
`analytics.title` starts with a CJK character, else `'en'`.

## Local storage

Constants live in `client/src/base.js`:

- active key: `dsh-quiz:history:v1` (`HISTORY_KEY`);
- backup key: `dsh-quiz:history:v1:backup` (`HISTORY_BACKUP_KEY`);
- caps: `HISTORY_MAX_ATTEMPTS = 2000` and `HISTORY_MAX_BYTES = 512 * 1024`.

The current active value is `{ schemaVersion: 2, events: [...] }`. Reads are
defensive and never write:

- empty value → empty history (`status: "empty"`);
- invalid JSON, a non-object, or a wrong top-level shape → `corrupt`;
- store `schemaVersion` other than `1` or `2` (including `0` or a newer
  version) → `unsupported`, and the raw store is never overwritten;
- schema `1` is the legacy `{ schemaVersion: 1, attempts: [...] }` flat store,
  read in memory and reported with `legacy: true`;
- schema `2` is parsed by the generic Learning Core codec, then each base-valid
  event is classified by the quiz adapter;
- base-malformed events are dropped; duplicate event ids are dropped
  (first-valid occurrence wins); base validation is independent of quiz
  payload validation. Counts are reported as `dropped` / `duplicates`;
- a malformed known quiz v1 event is retained quarantined and excluded from
  `attempts`; unknown types/future envelope versions are retained opaque and
  excluded from `attempts`. Counts are `invalidQuizEvents` /
  `unrecognizedEvents`;
- a status of `ok` can still carry a positive count, so a partial store is
  never mistaken for a clean one.

`readHistory()` returns the read plus `raw`; `parseHistory(raw)` is the pure
parser used by tests. Both include `attempts` (flat projection), `events`
(retained store events in order), the diagnostic counts and `legacy`.
`events` includes canonical quiz events and preserved opaque/quarantined raw
events.

### Appending, pruning and quota fallback

`appendAttempt(attempt, options = {})` normalizes the flat attempt, converts it
with `toQuizAttemptEvent`, and works on the retained event list. A duplicate
event id in a clean store is a no-op (success with `duplicate: true`, no active
write; a clean legacy store stays legacy). Unknown/future/quarantined events are
carried through every write.

Caps count **all retained events** and the UTF-8 byte size of the serialized
store; `maxAttempts`/`maxBytes` options override the constants for tests and
recovery tools. "Oldest"/"newest" refer to retained array order (same as
v1.2.0), not timestamp order. Pruning removes the **oldest valid quiz events
only**. Unknown,
future and quarantined events are never auto-pruned, and the newly appended
(or newest) quiz event is protected. If pruning all eligible quiz events still
cannot fit the opaque events, the append fails with `too-large` without a
write. If a write fails (for example quota pressure), it retries once keeping
all opaque events plus the newest `ceil(n / 2)` quiz events; if that also fails
the previous stored value is left intact and the caller gets a `quota` or
`storage` failure. A write failure never silently truncates the existing
value. Passing `{ details: true }` adds `prunedBy: {count, bytes, quota}` to a
success result, including quota-fallback removals.

When a legacy v1 store, a corrupt store or a partially valid store must be
written, the exact raw active string is copied verbatim to the backup key
first. A corrupt top level starts from an empty event list; a partially valid
store is rewritten from its usable events (including when the incoming id was
already present: the repair write still happens with `duplicate: true`). A
valid legacy store is migrated to schema 2 on the first successful append or
deck purge that needs a write: the raw legacy string is backed up, the value is
converted to quiz events, and the result carries `migrated: true` (conditional;
omitted otherwise). If backup or the active write fails, the legacy value is
left untouched. The backup key is a forensic copy only — there is no restore
button or API; it is refreshed automatically on the next append/purge that
encounters a corrupt, partial or legacy value needing a write.

`purgeDeckHistory` removes exact `quiz.attempt` events whose readable
`payload.deckId` matches (including quarantined quiz events), never unknown or
future events. It writes when something was removed, when a partial store
needs repair, or when a legacy store is migrated; a clean no-op leaves the
store untouched.

### Other operations

- `clearLearningHistory()` — removes both active and backup keys, including
  for empty, corrupt, partial or legacy stores and any retained unknown events
  (this is the user's recovery path). It refuses unavailable storage and any
  store schema other than `1`/`2`, and clears **only** learning history: decks,
  current answers/solutions and the mistake book are untouched.
- `hasHistoryData(storage?)` — true when either key holds a non-empty raw
  string; the page uses it to keep Clear enabled for corrupt/partial/
  backup-only/opaque-only stores even when zero valid quiz attempts load.
- `subscribeHistory(listener)` — listens for `storage` events on the active key
  so another tab's append/clear/backup can refresh the dashboard; events for
  the backup key or other keys are ignored.
- `countQuestionAttempts(attempts, deckId, questionId, questionVersion)` —
  provider of `attemptNumber` over flat attempts; informational only.
- `getHistoryStorage(storage?)` and `utf8ByteLength(text)` remain the storage
  and size helpers.

History is an append-only, immutable log at the intent level. Whole-store
rewrites happen for migration, appending, cap pruning, repair, clearing and
deck deletion; no operation edits a valid stored quiz event's recorded fields.

## Legacy compatibility

v1.2.0 is the first release that writes attempts. Its store format is the
legacy `{ schemaVersion: 1, attempts: [...] }` shape: reads convert it in
memory to `quiz.attempt` events, and the first write that changes data migrates
to `{ schemaVersion: 2, events: [...] }` after backing up the exact raw value.
A read alone never migrates or creates a backup. Old v1.2.0 code that only
understands store schema 1 refuses a schema 2 store rather than overwriting it;
the v2 data stays in place. Unknown/future types are preserved by v2 code and
never reinterpreted as quiz attempts.

Older releases before v1.2.0 stored only
per-question progress and mistakes under `dsh-quiz:state:v1`; those records have
no timestamps, version, mode, confidence or selection set in attempt form.
They are **never backfilled** into history. There is no synthetic first
attempt, no guessed confidence and no imported accuracy: the history starts
empty, and an old answer or mistake from before v1.2.0 does not appear in any
learning statistic. The legacy state remains owned by the existing progress UI
and is not modified by history writes, clears or pruning. The two stores are
deliberately independent so a history failure cannot corrupt progress and a
progress reset cannot erase history.

## Limitations

- **Local browser only.** Attempts live in this browser profile/origin's
  `localStorage`; there is no host route, account, upload, cross-device sync
  or server-side backup. Clearing browser data, using another browser/device,
  or a private/inaccessible storage removes or hides the records. The history
  and analytics modules make no network requests.
- **Caps.** At most 2000 retained events and 512 KiB (UTF-8, serialized
  envelope). Only valid quiz attempt events are pruned, oldest first; unknown,
  future and quarantined events are preserved and count toward both caps, so
  they can cause an append to fail as `too-large` rather than being deleted.
  Pruning can remove a question's first attempt, after which "first attempt"
  statistics use the earliest surviving record, and old history is gone for
  good.
- **Multi-tab race.** A `storage` event refreshes the dashboard, and one
  submission is protected against double clicks, but appending is a
  read-modify-write on `localStorage` with no cross-tab lock. Two tabs that
  submit at nearly the same time can lose one tab's append (last writer wins);
  a tab holding a stale list can also overwrite a prune or clear made in
  another tab.
- **Client clock.** `submittedAt`/`startedAt` come from the browser clock.
  Clock changes or skew affect the rolling 7d/30d windows and tie-breaking;
  there is no trusted server time.
- **Best-effort storage.** If `localStorage` is unavailable, blocked or full,
  recording returns a failure/notice and the attempt is not saved; the
  in-memory list then holds whatever storage returned.
- **Malformed data.** The reader drops base-malformed entries, quarantines
  malformed known quiz events and preserves unknown/future events; it reports
  `dropped`, `duplicates`, `invalidQuizEvents` and `unrecognizedEvents`. A raw
  backup is kept on the next write, but there is no restore flow. Unknown and
  quarantined events do not appear in quiz analytics or the dashboard.
- **Summary is data, not an assessment.** It reports only counts and ratios
  derived from stored attempts; it never infers mastery, diagnoses a learner,
  or fabricates metrics for missing data. The 4000-character cap can truncate
  it, and `now` in tests/exports should be passed explicitly for deterministic
  output.
