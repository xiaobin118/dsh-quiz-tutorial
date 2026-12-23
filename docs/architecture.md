# Architecture: Learning Core and the Quiz module

This document describes the **implemented** v1.2.0 architecture and the
**planned** path to DSH Teacher. The package, plugin identity, storage keys and
release version are intentionally unchanged by this architectural step.

## Status at a glance

**Implemented now**

- A general `LearningEvent` envelope in `client/src/learning-core.js`.
- A quiz-specific `QuizAttemptEvent` (`source: "quiz"`,
  `type: "quiz.attempt"`) whose payload owns deck, question, grading,
  confidence, misconception and timing data.
- A versioned local event store, still under the existing
  `dsh-quiz:history:v1` key. The current store envelope is schema version 2
  and stores `events`; a schema version 1 flat-attempt store is read as legacy.
- General learning primitives that never read `isCorrect`: event time
  filtering and a compact learning-activity summary (event counts, activity
  dates, knowledge exposure, sources).
- Quiz-specific analytics over the projected flat attempts: first/retry/review
  accuracy, grading, distractor selection, confidence errors, misconception
  evidence and the copyable learning summary.
- A quiz dashboard selector that feeds analytics results to the UI without
  giving the UI storage access.

**Planned, not implemented here**

- A standalone Learning Core package or module system outside this plugin.
- Quiz, Tutorial, Knowledge, Student Model, Review, Experiment and Teacher
  Agent modules as separate runtime modules.
- Knowledge tracing, spaced repetition, adaptive question selection, quality
  evaluation, a knowledge graph and v2.0 DSH Teacher migration.
- A generic event bus, plugin registry, IndexedDB/sync backend, or server-side
  learning data route.

No placeholder module or empty directory is created for the planned modules.

## Module map and dependency direction

| Module | Responsibility | May depend on |
| --- | --- | --- |
| `client/src/base.js` | Package addresses, storage keys and current caps. | none |
| `client/src/learning-core.js` | Generic event envelope validation, event store codec, knowledge-id normalization, period filtering and general learning activity analytics. No quiz fields, no React, no deck layout. | none of the quiz modules |
| `client/src/history.js` | Quiz adapter: question fingerprinting, attempt construction/grading, `quiz.attempt` payload validation, legacy v1 flat-store migration, and the local event store operations. | `learning-core.js`, `base.js`, quiz state helpers |
| `client/src/analytics.js` | Quiz-specific analytics and Markdown summary over projected attempts. | `learning-core.js` for generic period filtering |
| `client/src/learning-ui.js` | Presentation: confidence picker, dashboard, aside. Reads a prebuilt analytics view; never reads storage. | analytics selectors, React, presentation helpers |
| `client/src/page.js` | Quiz orchestration: deck navigation, answer submission, persistence calls, clear/delete flows, view state. | history, analytics selector, UI modules |
| `index.js` | Host deck validation and routes; validates optional `diagnosis`, `variantFamilyId` and `knowledgeIds`. | Node/DSH only; independent of browser modules |

The intended direction is:

```text
Quiz page / quiz analytics / quiz history adapter
                    |
                    v
              Learning Core
```

`client/src/learning-core.js` must not reference `deckId`, `questionId`,
`selected`, `correctAnswers`, `isCorrect`, `confidence`, deck objects, React or
question navigation. The build order puts `learning-core.js` before the quiz
modules. This is enforced by tests that feed non-quiz events through the core
and by source/import checks.

## Learning event contract

A v1 `LearningEvent` has this full envelope (future envelope versions have a
smaller required field set; see below):

```js
{
  id: "att-...",              // unique across all event types
  schemaVersion: 1,           // EVENT schema version
  source: "quiz",             // producing module
  type: "quiz.attempt",       // discriminated by (source, type, schemaVersion)
  timestamp: 1700000000000,   // epoch milliseconds
  subject: "机器学习",         // display grouping snapshot, may be ""
  knowledgeIds: ["ml.clustering.kmeans"], // stable ids, may be []
  payload: { /* source/type-specific data */ }
}
```

### Quiz attempt event

```json
{
  "id": "att-1",
  "schemaVersion": 1,
  "source": "quiz",
  "type": "quiz.attempt",
  "timestamp": 1000000,
  "subject": "机器学习",
  "knowledgeIds": [],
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
fields, preserving the compact legacy attempt shape. Timing is canonical:
timestamps are integer milliseconds, `startedAt` (when present) is at or before
the event timestamp, and a canonical event with `startedAt` also has
`activeDurationMs = timestamp - startedAt` (an event with `startedAt` alone is
non-canonical and quarantined; `activeDurationMs` may appear alone).
`confidence` is always present (`1..4` or `null`). `selected` and
`correctAnswers` are sorted, unique, non-empty index arrays; `isCorrect` must
equal their exact set equality.

Only the exact pair `source === "quiz"`, `type === "quiz.attempt"` with
`schemaVersion === 1` and a valid payload is projected as a quiz attempt.
An event with a quiz-shaped payload but another source/type is **not** an
attempt. A future envelope version (`schemaVersion > 1`) is preserved as an
opaque event and is never interpreted by v1 quiz code. A future version needs
only `id`, a positive integer `schemaVersion`, non-empty `source`/`type` and a
present `payload`; it may omit or redefine `timestamp`, `subject` and
`knowledgeIds`, and may carry extra fields. Such events round-trip but cannot
be counted or dated by general activity analytics unless they expose a finite
`timestamp` and non-empty `source`.

### Validation and unknown events

- For v1, envelope fields are validated (`id`, positive integer
  `schemaVersion`, non-empty `source`/`type`, finite `timestamp`, string
  `subject`, string array `knowledgeIds`, a present `payload`). Future versions
  require only the minimal common fields above.
- An event with a known `(source, type, schemaVersion)` must also pass its
  payload validation. Known quiz v1 events must already be in canonical form:
  a non-canonical value (for example out-of-range confidence, non-string topic,
  unsorted/duplicate answer indexes, invalid optional fields, unpadded subject
  vs. whitespace, or duplicate knowledge ids) is **not** silently normalized on
  read. It is quarantined raw, kept in the store, excluded from
  attempts/analytics, and counted as `invalidQuizEvents`. Tolerant
  normalization remains only for legacy flat-store migration and appended
  caller input.
- An event with an unknown type or a future envelope version is kept opaque,
  counted in `unrecognizedEvents`, and never treated as an attempt.
- Base-malformed entries are dropped and counted; duplicate ids are global
  (first occurrence wins) and counted. Unknown and invalid quiz events are not
  folded into `dropped`.
- Unknown events are not auto-pruned. The count/byte caps prune the oldest
  valid quiz events first; if opaque events alone prevent the store from
  fitting, the write fails as `too-large` rather than deleting them. Clearing
  history is the only operation that explicitly deletes unknown events.

## Knowledge identity

- `knowledgeIds` are stable identifiers from the deck/question authoring
  layer. They are separate from the human display label `topic` and from
  `deckId` / `questionId` / `questionVersion`.
- Examples: `os.concurrency.mutex`, `ml.clustering.kmeans`,
  `llm.attention.gqa`.
- A deck that only has a topic string is supported: its events carry
  `knowledgeIds: []` and analytics continue to group by the `topic` label.
  No id is synthesized from a translated string, topic text, question id or
  deck id.
- New deck saves validate each `knowledgeIds` entry against the stable id form
  `^[a-z0-9][a-z0-9._-]{0,79}$` (up to 20 entries, de-duplicated), matching the
  diagnosis/variant id convention. A deck with only a topic string is valid and
  needs no ids. Legacy deck files load leniently and preserve their old ids
  (still under the v1.2.0 length/control rules) so existing decks remain
  usable; only saves enforce the new pattern. Already-stored event snapshots
  are likewise kept readable even if an older producer wrote a non-conforming
  id, provided the event itself is otherwise canonical.
- No knowledge graph, prerequisite relation or mastery model is implemented in
  this release.

## General analytics vs quiz analytics

**Learning Core (`learning-core.js`)** reads only envelope-level fields:
timestamp, source/type, subject and knowledgeIds. It does not read `isCorrect`
or payload grading fields.

- `filterLearningEventsByPeriod(events, period, now)` — generic rolling
  `7d`/`30d`/`all` time filter.
- `summarizeLearningActivity(events)` — event count, UTC activity dates
  (`YYYY-MM-DD`), source counts, knowledge exposure and the count of
  knowledge-untagged events. It counts only events with a readable finite
  timestamp and non-empty source, so minimal future events without those fields
  are retained but not dated/counted.

**Quiz analytics (`analytics.js`)** consumes the quiz projection (flat
attempts) and may use `isCorrect`, grading, confidence, modes and
misconceptions:

- `filterAttemptsByPeriod` delegates time filtering to the generic filter.
- `summarizeAttempts`, `firstAttempts`, `summarizeConfidence`,
  `groupAttemptsByTopic`, topic sorts, `summarizeMisconceptions`.
- `buildLearningSummary` (quiz-specific Markdown output).
- `buildQuizDashboardView` / `buildQuizOverview` provide the stable data
  interface consumed by the dashboard, aside and header. The UI keeps only
  presentation state (selected period, sort, pagination, copy/clear status).

A future reading, explanation or experiment event can therefore be counted and
dated without pretending it has an `isCorrect` answer. It must add its own
source/type validator and quiz code must not parse its payload.

## Persistence boundaries

- Browser storage keys remain `dsh-quiz:history:v1` and
  `dsh-quiz:history:v1:backup`. No user storage path is migrated.
- The event store is a versioned JSON envelope:
  `{ "schemaVersion": 2, "events": [ ...LearningEvents ] }`.
  `schemaVersion` 2 versions the **store**, independent of the event
  `schemaVersion` 1.
- A legacy `{ "schemaVersion": 1, "attempts": [ ...flat attempts ] }` value is
  read as `quiz.attempt` events **in memory**. Reads never write, migrate or
  create a backup. The first successful append or deck purge that changes data
  writes schema 2; the exact legacy raw string is copied to the backup key
  first. If that backup or active write fails, the legacy value is left in
  place.
- A store schema version other than 1 or 2 is `unsupported`: read/append/purge/
  clear refuse it and never overwrite its raw bytes.
- A corrupt or partially valid store is backed up verbatim before a repair
  write, as in v1.2.0. `appendAttempt` quarantines a corrupt top level only by
  starting from an empty event list after the backup.
- Reading returns both the quiz projection (`attempts`) and the retained event
  list (`events`), plus dropped/duplicate and unrecognized/invalid-quiz
  diagnostics. Quiz analytics and the current UI only see the projection;
  unknown events never reach them.
- Capacity: the existing `HISTORY_MAX_ATTEMPTS = 2000` / `HISTORY_MAX_BYTES =
  512 KiB` constants and `maxAttempts` option are retained as the store's
  count and UTF-8 byte caps. They count all retained events; unknown/future
  events are preserved and not auto-pruned. "Oldest" and "newest" mean retained
  array order, matching v1.2.0, not timestamp order. Quota fallback keeps all
  opaque events and the newest half of the quiz attempts, and fails without a
  write if that cannot fit.
- `clearLearningHistory` deletes both keys (explicit user action, including
  unknown events) and refuses unavailable storage or an unsupported store
  schema. Deleting a deck removes only matching `quiz.attempt` events after
  the Host confirms the deck delete; it never touches other event types.
- `Learning Core` persistence codecs (`serializeLearningStore`,
  `parseLearningStoreValue`) are framework-free JSON helpers. Key names,
  backup policy, quotas and the legacy adapter remain in the quiz history
  adapter for this release.

## Compatibility guarantees

- Storage keys and the old `dsh-quiz:state:v1` answers/mistakes are untouched;
  legacy answers are never fabricated into events.
- Legacy v1 history stays readable. First write migrates it to v2 after
  backing up the raw v1 value. Previously stored events keep their fields;
  unknown/future events are preserved byte-for-value (modulo JSON whitespace)
  across append, purge and pruning.
- A downgrade to v1.2.0 code that only understands store schema 1 will refuse
  to read the v2 store rather than corrupt it; the v2 store remains in place.
- Existing deck JSON, grading, mistakes, retry/reset/delete, subject folders,
  shortcuts, Markdown/LaTeX/Mermaid, DSH tools, locale and UI labels remain
  behavior-compatible. The dashboard's periods, first-attempt rules and
  summary semantics are unchanged. A deck that only has a `topic` string stays
  valid. New deck saves validate supplied `knowledgeIds` against the stable id
  pattern and report a clear field error for non-conforming ids; legacy deck
  files remain loadable with their old ids. Already-stored event snapshots
  remain readable even if an older producer wrote a non-conforming knowledge
  id (as long as the quiz event is otherwise canonical).
- There is no package or plugin rename, no release version change, no new
  runtime dependency, no new Host route/tool, and no network/telemetry.

## Planned migration path (not implemented)

1. **v1.3.0** — misconception diagnosis and question variants build on the
   quiz payload and stable knowledge ids; no change to the Learning Core
   boundary.
2. **v1.4.0** — knowledge tracing and spaced repetition consume the generic
   event stream and add a student model; they must not add quiz grading fields
   to the core envelope.
3. **v1.5.0** — adaptive selection reads generic events/analytics and chooses
   quiz questions through a quiz-owned selector.
4. **v1.6.0** — question quality evaluation adds quiz-specific event
   validators and analytics; unknown event types remain opaque.
5. **v1.7.0** — knowledge graph/dependency metadata extends knowledge ids and
   relations; it is not assumed by v1.2.
6. **v2.0.0** — extract the quiz module from the plugin and introduce the
   other DSH Teacher modules. Only then should storage paths/packages be
   renamed or split.

Until then, Quiz may depend on Learning Core, never the reverse. A future module
adds a validated event type and a projection; it does not reinterpret existing
quiz events or read quiz analytics internals.

## Verification

The architecture is exercised by the normal `npm run verify` suite:
history store/legacy/event validation tests, analytics tests, UI/page
integration tests, docs checks and the generated-bundle freshness check.
`client.js` is always regenerated from `client/src`; it is never hand-edited.
