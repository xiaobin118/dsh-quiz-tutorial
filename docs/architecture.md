# DSH Teacher, Learning Core and Quiz

The v3.5.0 release packages the Teacher workspace and interactive tutorial as one
compatible milestone. The package version is `3.5.0`. The [Teacher workspace](teacher.md)
keeps the package, plugin, panel slot ID, Quiz data directory and all existing storage keys.
The selected course preference is stored separately in `dsh-teacher:activeCourse`.

## Status at a glance

**Implemented now**

- One course workspace with Quiz, cited notes, a page replacement lab and an [interactive tutorial](tutorial.md).
  The static descriptor registry drives both Host activation and client assembly.
  Next-step suggestions run in the browser from the selected course's evidence.
- [Knowledge map](knowledge-graph.md) over explicit cross-deck prerequisite edges.
- [Question quality review](item-quality.md) by current item version, with independent local feedback.
- [Adaptive question selection](adaptive-selection.md) over existing local decks.
  A pure Quiz selector ranks fresh single-skill tasks using the schedule,
  unresolved verification targets and expected information gain.

- A [student model and review queue](student-model.md) derived from retained
  observations. Both consumers replay the same evidence independently. The
  scheduler never changes model probabilities or writes back to history.

- A general `LearningEvent` envelope in `client/src/learning-core.js`.
- A quiz-specific `QuizAttemptEvent` (`source: "quiz"`,
  `type: "quiz.attempt"`) whose payload owns deck, question, grading,
  confidence, misconception and timing data. Event schema version 1 is frozen;
  version 2 (v1.3.0) adds submission-time misconception snapshots and optional
  `variant` / `verificationTargets` metadata while keeping the envelope generic.
- A versioned local event store, still under the existing
  `dsh-quiz:history:v1` key. The current store envelope is schema version 2
  and stores `events`; a schema version 1 flat-attempt store is read as legacy.
- General learning primitives that never read `isCorrect`: event time
  filtering and a compact learning-activity summary (event counts, activity
  dates, knowledge exposure, sources).
- Quiz-specific analytics over the projected flat attempts: first/retry/review
  accuracy, grading, distractor selection, confidence errors, misconception
  evidence and the copyable learning summary.
- v1.3.0 cognitive-diagnosis helpers (`client/src/diagnosis.js`): evidence
  derivation, deterministic aggregation, the suspected/repeated/
  needs_verification/improving/needs_reassessment review states, a review plan,
  current-deck related questions and a localized targeted variant-generation
  request. This is local heuristic evidence, not a student model.
- A quiz dashboard selector that feeds analytics, the legacy misconception
  summary and the diagnosis view to the UI without giving the UI storage access.
- Diagnosis evidence also appears in the mistake notebook, which reuses the
  same pure view and on-demand variant-request copy action.

**Planned, not implemented here**

- A standalone Learning Core package or module system outside this plugin.
- Autonomous Teacher Agent, arbitrary program execution, or an open-ended tutorial engine.
- IRT/DKT/VAE/RL models, fitted item parameters and learned multi-step policies.
- A generic event bus, runtime third-party plugin registry, IndexedDB/sync backend, or server-side
  learning data route.

No placeholder module or empty directory is created for the planned modules.

## Module map and dependency direction

| Module | Responsibility | May depend on |
| --- | --- | --- |
| `client/src/base.js` | Package addresses, storage keys and current caps. | none |
| `client/src/learning-core.js` | Generic event envelope validation, event store codec, knowledge-id normalization, period filtering and general learning activity analytics. No quiz fields, no React, no deck layout. | none of the quiz modules |
| `client/src/history.js` | Quiz adapter: question fingerprinting, attempt construction/grading, `quiz.attempt` payload validation, legacy v1 flat-store migration, and the local event store operations. | `learning-core.js`, `base.js`, quiz state helpers |
| `client/src/quiz-evidence.js` | Validate flat attempts, assign independent observations and exclusion reasons. | History adapter, Learning Core |
| `client/src/student-model.js` | Weighted BKT replay over knowledge evidence. | Learning Core |
| `client/src/review-scheduler.js` | Derive elapsed-day review windows from evidence and an explicit clock. | Learning Core |
| `client/src/adaptive-selection.js` | Check exposure and novelty, rank independent questions and return metadata only. | Quiz state, evidence and BKT helpers |
| `client/src/knowledge-graph.js` | Combine explicit prerequisite declarations and identify safe practice candidates. | Learning Core and quiz IDs |
| `client/src/item-quality.js` | Per-version item feedback and distractor analysis. | Quiz evidence and history |
| `client/src/analytics.js` | Assemble period diagnostics, all-time student rows and recommendations. | Learning Core, diagnosis, evidence adapter, model, scheduler, adaptive selection |
| `client/src/review-request.js` | Format selected summaries for manual copy. | Diagnosis text sanitization |
| `client/src/diagnosis.js` | Quiz-only evidence derivation, aggregation, review states/plan, related questions and variant-generation request Markdown. Pure; no storage/DOM/network/React. | `history.js` (`questionVersion` for related questions) |
| `client/src/learning-ui.js` | Presentation: confidence picker, dashboard with diagnosis evidence/copy request, aside. Reads a prebuilt view; never reads storage. | analytics selectors, presentation helpers, React |
| `client/src/notebook.js` | Mistake notebook; v1.3.0 adds a per-mistake diagnosis panel using the same prebuilt evidence view, helpers and on-demand copy request. | presentation helpers from learning-ui.js, React |
| `client/src/page.js` | Quiz orchestration: deck navigation, answer submission (v2 event), persistence calls, clear/delete flows, view state. | history, analytics selector, UI modules |
| `index.js`, `modules/registry.js` | Host composition, route fences and static client descriptors. | DSH, Quiz Host and shared services |
| `modules/quiz/host.js` | Deck validation, legacy tools, skill and route handlers. | Node and shared services |
| `shared/host/` | DSH admission, directory checks, course attribution, bounded material reads. | Node |
| `client/src/teacher*.js` | Local policy, course navigation, line citations and page replacement lab. | Quiz selectors, common presentation helpers and React |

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

Quiz event version 2 keeps the same eight envelope keys and the same v1
required payload keys, then adds a required, ordered `misconceptionSnapshots`
array (one entry per `misconceptionIds` id, containing only selected tagged
wrong option indexes plus frozen `knowledgeId`/`label`/`category`) and optional
`variant` (`{ type, source? }`) / `verificationTargets` fields. See
[docs/learning-model.md](learning-model.md#event-envelope-and-quiz-projection)
for the full v2 shape and validation rules.

Only the exact pair `source === "quiz"`, `type === "quiz.attempt"` with
`schemaVersion` 1 or 2 and a valid canonical payload is projected as a quiz
attempt. An event with a quiz-shaped payload but another source/type is
**not** an attempt. Learning Core still treats schema 2 as an opaque future
envelope; the quiz adapter owns the v2 payload validator. Quiz schemaVersion 3+
is preserved as an opaque event and is never interpreted by v1.3 code. A future
envelope version needs only `id`, a positive integer `schemaVersion`, non-empty
`source`/`type` and a present `payload`; it may omit or redefine `timestamp`,
`subject` and `knowledgeIds`, and may carry extra fields. Such events
round-trip but cannot be counted or dated by general activity analytics unless
they expose a finite `timestamp` and non-empty `source`.

### Validation and unknown events

- For v1, envelope fields are validated (`id`, positive integer
  `schemaVersion`, non-empty `source`/`type`, finite `timestamp`, string
  `subject`, string array `knowledgeIds`, a present `payload`). Future versions
  require only the minimal common fields above.
- An event with a known `(source, type, schemaVersion)` must also pass its
  payload validation. Known quiz v1 and v2 events must already be in canonical
  form: a non-canonical value (for example out-of-range confidence, non-string
  topic, unsorted/duplicate answer indexes, invalid optional fields, unpadded
  subject vs. whitespace, duplicate knowledge ids, missing/mismatched v2
  snapshots, snapshots pointing at correct/unselected options, invalid variant
  type/provenance, empty or duplicate verification targets, or extra snapshot
  keys) is **not** silently normalized on read. It is quarantined raw, kept in
  the store, excluded from attempts/analytics, and counted as
  `invalidQuizEvents`. Tolerant normalization remains only for legacy flat-store
  migration and appended caller input.
- An event with an unknown type or a future envelope version (including quiz
  schemaVersion 3+) is kept opaque, counted in `unrecognizedEvents`, and never
  treated as an attempt.
- Base-malformed entries are dropped and counted; duplicate ids are global
  (first occurrence wins) and counted. Unknown and invalid quiz events are not
  folded into `dropped`.
- Unknown events are not auto-pruned. The count/byte caps prune the oldest
  valid feedback first, then valid attempts for attempt writes only.
  Feedback writes cannot evict attempts. When opaque events alone prevent the store from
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
- Question-level `variant` and `verificationTargets` are additive metadata,
  not knowledge-graph edges or a mastery model. A source ref is provenance only
  and may dangle after the source deck is deleted; Host validation never
  resolves it. `variantFamilyId` only groups questions and does not imply a
  variant type or `transfer` mode in v1.3.0. These metadata fields are excluded
  from the question fingerprint.
- Knowledge IDs index independent estimates. They imply no prerequisites or graph edges.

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
- `buildLearningSummary` (quiz-specific Markdown output; kept stable from
  v1.2).
- `buildQuizDashboardView` / `buildQuizOverview` provide the stable data
  interface consumed by the dashboard, aside and header. The dashboard view
  additionally includes `diagnosis` from `client/src/diagnosis.js` (evidence,
  aggregates, review plan); `diagnosisPolicy` may override positive integer
  thresholds. `buildMisconceptionDiagnosisView` and
  `buildVariantGenerationRequest` are pure/local and make no external request.
  The UI keeps only presentation state (selected period, sort, pagination,
  copy/clear status, per-target request preview).

A future reading, explanation or experiment event can therefore be counted and
dated without pretending it has an `isCorrect` answer. It must add its own
source/type validator and quiz code must not parse its payload.

## Persistence boundaries

- Browser storage keys remain `dsh-quiz:history:v1` and
  `dsh-quiz:history:v1:backup`. No user storage path is migrated.
- The event store is a versioned JSON envelope:
  `{ "schemaVersion": 2, "events": [ ...LearningEvents ] }`.
  `schemaVersion` 2 versions the **store**, independent of the event
  `schemaVersion` (quiz events may be 1 or 2; unknown types may use others).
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
  diagnostics. Grading and modeling only see the attempt projection.
  The item-quality selector also reads validated feedback.
- Capacity: the existing `HISTORY_MAX_ATTEMPTS = 2000` / `HISTORY_MAX_BYTES =
  512 KiB` constants and `maxAttempts` option are retained as the store's
  count and UTF-8 byte caps. They count all retained events; unknown/future
  events are preserved and not auto-pruned. "Oldest" and "newest" mean retained
  array order, matching v1.2.0, not timestamp order. Quota fallback first drops prior valid feedback. Only an
  attempt append can then retry with the newest half of attempts. Opaque
  records are always protected.
- `clearLearningHistory` deletes both keys (explicit user action, including
  unknown events) and refuses unavailable storage or an unsupported store
  schema. Deleting a deck removes only matching known `quiz.attempt` v1/v2 and `quiz.quality` v1
  events after the Host confirms the deck delete; it never touches other event
  types or unknown/future versions.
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
- v1.3.0 code coexists v1 and v2 quiz events in the same schema-2 store; v1
  events are never rewritten and new page submissions emit v2. A downgrade to
  v1.2.0 code understands store schema 2 but recognizes only quiz event v1:
  it preserves v2 events raw as unrecognized/future opaque data, does not
  project/count them, keeps them out of summary/analytics, will not prune them,
  and its deck deletion will not remove them (upgraded code will recognize and
  purge them, or the user can clear history). v1.2.0 code that also refuses
  store schema 2 never overwrites it. The full downgrade contract is documented
  in [docs/learning-model.md](learning-model.md#legacy-compatibility).
- Existing deck JSON, grading, mistakes, retry/reset/delete, subject folders,
  shortcuts, Markdown/LaTeX/Mermaid, DSH tools, locale and UI labels remain
  behavior-compatible. The dashboard's periods, first-attempt rules and
  summary semantics are unchanged. A deck that only has a `topic` string stays
  valid. New deck saves validate supplied `knowledgeIds` against the stable id
  pattern and report a clear field error for non-conforming ids; legacy deck
  files remain loadable with their old ids. Already-stored event snapshots
  remain readable even if an older producer wrote a non-conforming knowledge
  id (as long as the quiz event is otherwise canonical).
- There is no package or plugin rename; v3.5.0 changes the package version and release metadata only; no new
  runtime dependency and no telemetry. The shell adds three local, authenticated
  routes for course listing, creation and citation. Quiz tools are unchanged.

## Migration path and module boundaries

1. **v1.3.0 (historical release baseline)** — misconception evidence/diagnosis
   states, quiz event v2 snapshots, explicit variant/verification metadata and
   the local targeted-generation request; no change to the Learning Core
   boundary and no release/version bump yet.
2. **v1.4.0 (historical milestone, included in v3.5.0)** — the Quiz adapter converts projected
   events to observations for knowledge tracing and spaced repetition.
   A future tutorial adapter can supply the same observation contract.
3. **v1.5.0 (historical milestone, included in v3.5.0)** — the Quiz selector joins generic
   estimates and review windows with quiz-specific exposure and deck metadata.
   Selecting a recommendation opens normal practice. Only submission writes an event.
4. **v1.6.0 (historical milestone, included in v3.5.0)** — question quality evaluation adds quiz-specific event
   validators and analytics; unknown event types remain opaque.
5. **v1.7.0 (historical milestone, included in v3.5.0)** — explicit knowledge relations and
   cross-deck prerequisites can guide independent practice.
6. **v2.0.0 (historical milestone, included in v3.5.0)** — the Teacher shell composes Quiz,
   Notes and Lab. In that milestone only Quiz produced learning events. Reading a citation or
   completing the lab never changes a grade or a knowledge estimate.

Quiz may depend on Learning Core, never the reverse. Future event producers
must own their validator and projection and preserve unknown records.

## Verification

The architecture is exercised by the normal `npm run verify` suite:
history store/legacy/v1-v2 event validation tests, diagnosis state/evidence
tests, analytics tests, Host variant validation tests, UI/page integration
tests, docs checks, the bilingual locale-key parity check and the
generated-bundle freshness check. `client.js` is always regenerated from
`client/src`; it is never hand-edited.

## v3.5.0 tutorial boundary and roadmap review

The [roadmap](https://github.com/xiaobin118/dsh-quiz-tutorial/issues/13) proposes one conceptual learning core. The implementation shares validation conventions and keeps independent event stores. A common write queue that prunes every module together would let tutorial activity displace grades. A direct model channel would also require a Host API and access to browser state that the plugin does not have.

```mermaid
flowchart LR
  subgraph Host
    C[Course catalogue and assignments]
    N[Authorized material reader]
    D[DSH Teacher skill]
  end
  subgraph Browser
    C --> W[Course workspace]
    W --> T[Tutorial session]
    N -->|validated locator| T
    T -->|approved activity| A[Bounded tutorial store]
    T -->|fresh target| Q[Quiz UI]
    Q -->|submission| H[Quiz events]
    H --> S[Quiz evidence and schedule]
    S -->|scoped summary| T
    S -->|suggestions| W
  end
  T -->|learner copies preview| D
  D -->|learner pastes JSON| V[Strict candidate validation]
  V -->|learner reviews| T
```

- The registry activates the skill and includes the panel. Tutorial uses the existing authenticated routes. The Host cannot read browser history. A locator carries no new permission.
- The pure reducer owns transitions. The store replays the full known event chain before replacing one browser value. The request adapter emits allowlisted fields. Model text remains a proposal until the learner acts.
- Course Quiz loads assignment and content from one catalogue response. Tutorial verification checks the selected question version and replays the full course before testing freshness. No automatic mastery updates are made by Tutorial.
- Stage 2 adds a [read-only projection](learning-memory.md) over both sources with distinct event identities, deletion semantics and provenance. Policy consumes a point-in-time snapshot. Its decision must not become evidence for that same decision. See the [engineering plan](superpowers/plans/2026-12-27-teacher.md).

## Personalized curriculum (v2.3)

[The curriculum](curriculum.md) keeps a versioned learner plan per course. Its pure selector joins the current catalogue, explicit graph, course-local evidence and a minute budget. Manual goals retain their chosen activity when a due review is added. A shared Quiz ranking pass filters previously exposed variants. Only the learner changes activity state. Launch checks the live catalogue and passes a versioned target to Quiz.

### Teaching options

The [teaching policy](policy.md) consumes a read-only projection of the curriculum and source-specific evidence. It ranks feasible steps with deterministic rules. The page refreshes the catalogue and validates the decision before launch. Its optional, bounded decision log is independent of scoring. The log never becomes an input to the student model.

### Guided experiments

The [Lab module](guided-labs.md) selects a versioned descriptor by explicit skill mapping. The curriculum and teaching policy use the same mapping. The TLB engine is a pure trace generator. Lab inputs and self-reports never enter the event stores. The coding exercise displays static source and a command without an execution bridge.

### Learner autonomy

[Course preferences](autonomy.md) use an independent, optional declaration. Policy defaults derive only the order and budget. Existing quizzes, storage formats and review estimates stay unchanged. Scene comparisons share a question and answer state and emit no events. Request generation projects four approved fields only after opt-in.

### Manual question review

[Peer review](peer-review.md) uses the existing teaching skill with bounded, explicit role transitions. The client sends no automatic requests. The independent solver receives the numerical problem only. A response must echo its exact problem, including option order. Replaying a checkpoint revalidates every transition and local calculation. The learner has final approval over a temporary exercise. No Quiz tool, evidence or permissions are added.

### Integrated course journey

[Course home](integrated-teacher.md) keeps an ephemeral goal ID. Both home and the policy panel call `projectTeaching` with the same course scope and defaults. Launches check a fresh catalogue and snapshot. A tutorial may preview an authorized line range and open an in-memory lab. Verification returns through the existing Quiz path with a versioned target. Only the original evidence producers write records. No new activity store or background service is required. See [deployment and recovery](teacher-operations.md).

### Local learning checks

One course replay supplies the teaching decision, memory and curriculum. Its lifetime ends with the projection. The history decoder checks each envelope once, preserves opaque events, and keeps normalized attempts separate from canonical payloads. A failed workspace save can be retried independently of the history append.

The focused goal uses a chronological observation stream for optional recall, error repair, transfer, delayed retrieval and extension prompts. Only eligible Quiz evidence contributes successes. The last independent error resets the current transfer and delay checks without erasing historical totals. The Teacher selector uses a transfer preference only to break otherwise equal choices within one skill. Targeted misconception checks retain priority. Neither the prompt nor the scratchpad creates evidence. Quiz-only ranking is unchanged.

### Course graph (v3.1–v3.5)

The [course graph](knowledge-graph.md) projects course-scoped decks and the current curriculum revision into a stable ID index. The Quiz diagram uses the existing Quiz map rows without reading course annotations. HTML controls carry the full relationship text. SVG supplies decorative connectors.

Reverse breadth-first search follows incoming prerequisites only. A deterministic iterative postorder includes parallel branches. Unsafe ancestry suppresses both the chain and study order. Manual link writes use the normal curriculum transaction, recheck the catalogue and current revision, and invalidate pending edits after a context change.

One course replay supplies all graph study rows and the next refresh boundary. The panel refreshes on that boundary, focus and cross-tab evidence changes. A practice launch checks the current catalogue and replays evidence again before passing a versioned target to Quiz. Quiz resolves the target before displaying the ready catalogue. Saved tutorials retain their normal entry point and temporary graph lessons cannot replace them. The graph owns no persistent store or evidence event.

### Whole-course navigation and global scope

The global graph builds a union of valid decks from the selected courses, then indexes topic ownership separately from authorship of prerequisites. Ambiguous IDs and invalid dependencies remain visible for inspection. The connection list stops at 1,000 pairs. Node search and the underlying graph retain all selected topics. Real evidence stays inside the existing course entry points. The sample catalogue runs through the same dependency resolver with a separate data source and no practice launcher.

Named topic groups live at `dsh-teacher:global-views:v1`. Each record contains only a name and course IDs. Limits are 32 groups and 128 IDs per group. Unknown formats are preserved. Web Locks serialize edits when supported. The fallback rereads storage immediately before writing and cannot guarantee atomicity between tabs. Old clients can ignore the key.

### Model input budget

Graph exploration, course outlines and path planning execute locally. The optional `quiz_list_decks({"id":"os-100"})` preflight checks one path using file metadata. An unreadable file, directory or dangling link still occupies the ID. A lookup cannot reserve an ID against subsequent writes. A failed lookup must stop a save. Calling with no arguments still lists the whole catalogue. Use that mode for explicit browsing only.

We compared synthetic strings against commit `07f849d` with the [DeepSeek-V3 tokenizer](https://huggingface.co/deepseek-ai/DeepSeek-V3/blob/main/tokenizer.json), SHA-256 `621ac2e32d0dba658404412318818aaa8ce8cda492e59830109d8da6b517fb41`, using Python tokenizers 0.22.2 with special tokens disabled.

| Input measured separately | Baseline tokens | Current tokens |
| --- | ---: | ---: |
| Three tool definitions, compact JSON | 1,736 | 960 |
| Complete Quiz skill | 7,638 | 3,626 |
| Lookup response for an unused ID in a 100-deck library | 1,908 | 8 |
| Five review targets, Chinese | 555 | 390 |
| Five review targets, English | 539 | 374 |
| Tutorial feedback prompt | 299 | 289 |

Run `node tools/measure_context.mjs` to measure characters and bytes. Use `--fixtures` to emit the exact strings for offline tokenization. To reproduce the baseline, copy that same script to the baseline checkout's tools directory and run it there. Both runs create temporary synthetic data and remove it on exit. The review JSON arrays and tutorial payload are unchanged. These samples apply at different call sites and should not be added together. Actual usage depends on the model, host formatting, cache and response length. No inference, billing or student outcome was measured.
